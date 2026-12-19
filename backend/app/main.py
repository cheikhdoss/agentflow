import asyncio
import base64
import json
import logging
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.types import Command
from pydantic import BaseModel

from app.compiler import compiler, valider_workflow
from app.schemas import EXTENSIONS_DOCUMENTS_DEFAUT, Workflow
from app.tools.sandbox import (
    WORKSPACE_LOCK,
    chemin_sur,
    extraire_texte_document,
    verifier_extension,
)

DB_PATH = Path("agentflow.db")
CHECKPOINT_DB_PATH = Path("agentflow_checkpoints.db")

app = FastAPI(title="AgentFlow API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Permet d'injecter un modele simule dans les tests sans reseau
app.state.llm_override = None
app.state.db_path = DB_PATH
app.state.checkpoint_db_path = CHECKPOINT_DB_PATH

RUN_EVENTS: dict[str, list[dict[str, Any]]] = {}
RUN_LOCK = threading.Lock()
RUN_GRAPHS: dict[str, Any] = {}


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(app.state.db_path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS workflows (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            data TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS runs (
            id TEXT PRIMARY KEY,
            workflow_id TEXT NOT NULL,
            message TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            output TEXT
        )
        """
    )
    conn.commit()
    return conn


def push_event(run_id: str, event_type: str, data: dict[str, Any]) -> None:
    with RUN_LOCK:
        RUN_EVENTS.setdefault(run_id, []).append({"event": event_type, "data": data})


def update_run_status(run_id: str, status: str, output: str | None = None) -> None:
    conn = get_conn()
    try:
        conn.execute(
            "UPDATE runs SET status = ?, output = COALESCE(?, output) WHERE id = ?",
            (status, output, run_id),
        )
        conn.commit()
    finally:
        conn.close()


def executer_graphe_en_flux(run_id: str, graphe: Any, entree: Any) -> None:
    config = {"configurable": {"thread_id": run_id}}
    interrompu = False
    dernier_message = ""
    try:
        for chunk in graphe.stream(entree, config=config, stream_mode="updates"):
            if "__interrupt__" in chunk:
                interrompu = True
                val = chunk["__interrupt__"][0].value
                update_run_status(run_id, "waiting_approval")
                push_event(run_id, "interrupt", val)
                break

            for noeud, maj in chunk.items():
                push_event(run_id, "node_start", {"node": noeud})
                if not isinstance(maj, dict):
                    continue
                for msg in maj.get("messages", []):
                    if isinstance(msg, AIMessage):
                        if msg.tool_calls:
                            for tc in msg.tool_calls:
                                push_event(
                                    run_id,
                                    "tool_call",
                                    {
                                        "id": tc["id"],
                                        "name": tc["name"],
                                        "args": tc["args"],
                                    },
                                )
                        elif msg.content:
                            dernier_message = str(msg.content)
                            push_event(run_id, "message", {"content": dernier_message})
                    elif isinstance(msg, ToolMessage):
                        push_event(
                            run_id,
                            "tool_result",
                            {
                                "tool_call_id": msg.tool_call_id,
                                "name": msg.name,
                                "content": str(msg.content),
                            },
                        )

        if not interrompu:
            update_run_status(run_id, "completed", dernier_message)
            push_event(run_id, "end", {"status": "completed", "output": dernier_message})
    except Exception as erreur:
        update_run_status(run_id, "error", str(erreur))
        push_event(run_id, "end", {"status": "error", "error": str(erreur)})


class RunRequest(BaseModel):
    message: str
    allow_off_topic: bool = False
    approval_mode: Literal["turbo", "write", "all"] = "write"
    history: list[dict[str, str]] | None = None


class DecisionRequest(BaseModel):
    approved: bool


class UploadFileRequest(BaseModel):
    filename: str
    content_base64: str


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/workflows")
def lister_workflows():
    conn = get_conn()
    try:
        rows = conn.execute(
            "SELECT id, name, updated_at FROM workflows ORDER BY updated_at DESC"
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


@app.post("/workflows")
def creer_workflow(wf: Workflow):
    conn = get_conn()
    try:
        now = datetime.now(timezone.utc).isoformat()
        conn.execute(
            "INSERT OR REPLACE INTO workflows (id, name, data, updated_at) VALUES (?, ?, ?, ?)",
            (wf.id, wf.name, wf.model_dump_json(), now),
        )
        conn.commit()
        return wf.model_dump()
    finally:
        conn.close()


@app.get("/workflows/{wf_id}")
def charger_workflow(wf_id: str):
    conn = get_conn()
    try:
        row = conn.execute("SELECT data FROM workflows WHERE id = ?", (wf_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Workflow introuvable")
        return json.loads(row["data"])
    finally:
        conn.close()


@app.put("/workflows/{wf_id}")
def enregistrer_workflow(wf_id: str, wf: Workflow):
    if wf.id != wf_id:
        wf.id = wf_id
    return creer_workflow(wf)


@app.post("/workflows/{wf_id}/validate")
def valider_workflow_route(wf_id: str, wf: Workflow | None = None):
    if wf is None:
        data = charger_workflow(wf_id)
        wf = Workflow.model_validate(data)
    erreurs = valider_workflow(wf)
    return {"valid": len(erreurs) == 0, "errors": erreurs}


@app.post("/workflows/{wf_id}/runs")
def demarrer_run(wf_id: str, body: RunRequest):
    data = charger_workflow(wf_id)
    wf = Workflow.model_validate(data)
    erreurs = valider_workflow(wf)
    if erreurs:
        raise HTTPException(status_code=400, detail={"errors": erreurs})

    run_id = uuid.uuid4().hex[:12]
    conn = get_conn()
    try:
        now = datetime.now(timezone.utc).isoformat()
        conn.execute(
            "INSERT INTO runs (id, workflow_id, message, status, created_at) VALUES (?, ?, ?, ?, ?)",
            (run_id, wf_id, body.message, "running", now),
        )
        conn.commit()
    finally:
        conn.close()

    with RUN_LOCK:
        RUN_EVENTS[run_id] = []

    cp_conn = sqlite3.connect(app.state.checkpoint_db_path, check_same_thread=False)
    saver = SqliteSaver(cp_conn)
    graphe = compiler(
        wf,
        checkpointer=saver,
        llm=app.state.llm_override,
        allow_off_topic=body.allow_off_topic,
        approval_mode=body.approval_mode,
    )
    RUN_GRAPHS[run_id] = graphe

    messages_init = []
    if body.history:
        for h in body.history[-10:]:
            role = h.get("role")
            content = h.get("content", "")
            if not content:
                continue
            if role == "assistant":
                messages_init.append(AIMessage(content=content))
            else:
                messages_init.append(HumanMessage(content=content))
    messages_init.append(HumanMessage(content=body.message))

    thread = threading.Thread(
        target=executer_graphe_en_flux,
        args=(run_id, graphe, {"messages": messages_init}),
        daemon=True,
    )
    thread.start()
    return {"run_id": run_id, "status": "running"}


@app.post("/runs/{run_id}/decision")
def envoyer_decision(run_id: str, body: DecisionRequest):
    graphe = RUN_GRAPHS.get(run_id)
    if graphe is None:
        raise HTTPException(status_code=404, detail="Execution introuvable")

    update_run_status(run_id, "running")
    thread = threading.Thread(
        target=executer_graphe_en_flux,
        args=(run_id, graphe, Command(resume={"approved": body.approved})),
        daemon=True,
    )
    thread.start()
    return {"run_id": run_id, "approved": body.approved}


@app.get("/runs/{run_id}/events")
async def flux_sse(run_id: str):
    if run_id not in RUN_EVENTS:
        raise HTTPException(status_code=404, detail="Execution introuvable")

    async def generer():
        index = 0
        while True:
            with RUN_LOCK:
                events = RUN_EVENTS[run_id]
                events_a_envoyer = events[index:] if index < len(events) else []
                index = len(events)

            if not events_a_envoyer:
                await asyncio.sleep(0.05)
                continue

            for ev in events_a_envoyer:
                yield f"event: {ev['event']}\ndata: {json.dumps(ev['data'], ensure_ascii=False)}\n\n"
                if ev["event"] == "end":
                    return

    return StreamingResponse(generer(), media_type="text/event-stream")


@app.get("/workflows/{wf_id}/runs")
def historique_runs(wf_id: str):
    conn = get_conn()
    try:
        rows = conn.execute(
            "SELECT id, workflow_id, message, status, created_at, output FROM runs WHERE workflow_id = ? ORDER BY created_at DESC",
            (wf_id,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def _lister_workspace(racine: Path = Path("workspace")) -> dict[str, Any]:
    racine.mkdir(parents=True, exist_ok=True)
    files: list[dict[str, Any]] = []
    for item in sorted(racine.rglob("*")):
        rel = item.relative_to(racine).as_posix()
        stat = item.stat()
        files.append(
            {
                "name": item.name,
                "relativePath": rel,
                "type": "directory" if item.is_dir() else "file",
                "size": 0 if item.is_dir() else stat.st_size,
                "updatedAt": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
            }
        )
    return {"root": str(racine), "files": files}


@app.get("/workspace")
def lister_workspace():
    return _lister_workspace()


@app.post("/workspace/reset")
def reinitialiser_workspace():
    from seed_demo import main as seed_main

    seed_main()
    return _lister_workspace()


@app.post("/workspace/upload")
def televerser_workspace(body: UploadFileRequest):
    racine = Path("workspace")
    racine.mkdir(parents=True, exist_ok=True)
    try:
        nom_propre = Path(body.filename).name
        cible = chemin_sur(racine, nom_propre)
        verifier_extension(cible, EXTENSIONS_DOCUMENTS_DEFAUT)
        donnees = base64.b64decode(body.content_base64)
        if len(donnees) > 15 * 1024 * 1024:
            raise ValueError("Fichier trop volumineux (max 15 Mo).")
        with WORKSPACE_LOCK:
            cible.write_bytes(donnees)
    except Exception as erreur:
        raise HTTPException(status_code=400, detail=str(erreur))
    return _lister_workspace(racine)


def _cell_to_json(val: Any) -> Any:
    if val is None or isinstance(val, (str, int, float, bool)):
        return val
    return str(val)


@app.get("/workspace/preview")
def previsualiser_workspace(path: str = Query(..., min_length=1)):
    import csv
    from openpyxl import load_workbook

    racine = Path("workspace")
    try:
        cible = chemin_sur(racine, path)
    except Exception as erreur:
        raise HTTPException(status_code=400, detail=str(erreur))

    if not cible.exists() or not cible.is_file():
        raise HTTPException(status_code=404, detail="Fichier introuvable dans workspace/.")

    rel = cible.resolve().relative_to(racine.resolve()).as_posix()
    ext = cible.suffix.lower()

    if ext == ".xlsx":
        try:
            with WORKSPACE_LOCK:
                wb = load_workbook(cible, data_only=True, read_only=True)
                sheets = []
                for nom in wb.sheetnames:
                    ws = wb[nom]
                    rows = []
                    truncated = False
                    for idx, row in enumerate(ws.iter_rows(values_only=True)):
                        if idx >= 200:
                            truncated = True
                            break
                        rows.append([_cell_to_json(v) for v in row[:30]])
                    sheets.append({"name": nom, "rows": rows, "truncated": truncated})
                wb.close()
            return {"path": rel, "name": cible.name, "kind": "excel", "sheets": sheets}
        except Exception as erreur:
            raise HTTPException(status_code=400, detail=f"Impossible de lire le classeur Excel : {erreur}")

    if ext == ".csv":
        try:
            raw = cible.read_text(encoding="utf-8", errors="replace")
            rows = []
            truncated = False
            for idx, row in enumerate(csv.reader(raw.splitlines())):
                if idx >= 200:
                    truncated = True
                    break
                rows.append(row[:30])
            return {"path": rel, "name": cible.name, "kind": "csv", "rows": rows, "truncated": truncated}
        except Exception as erreur:
            raise HTTPException(status_code=400, detail=f"Impossible de lire le CSV : {erreur}")

    if ext == ".pdf":
        try:
            with WORKSPACE_LOCK:
                contenu, truncated, meta = extraire_texte_document(cible, 40 * 1024)
            return {
                "path": rel,
                "name": cible.name,
                "kind": "pdf",
                "pageCount": meta.get("pageCount", 0),
                "content": contenu,
                "truncated": truncated,
            }
        except Exception as erreur:
            raise HTTPException(status_code=400, detail=f"Impossible de lire le PDF : {erreur}")

    try:
        max_bytes = 40 * 1024
        with WORKSPACE_LOCK:
            contenu, truncated, _ = extraire_texte_document(cible, max_bytes)
        return {"path": rel, "name": cible.name, "kind": "text", "content": contenu, "truncated": truncated}
    except Exception as erreur:
        raise HTTPException(status_code=400, detail=f"Impossible de lire le fichier : {erreur}")


@app.get("/workspace/raw")
def afficher_brut_workspace(path: str = Query(..., min_length=1)):
    racine = Path("workspace")
    try:
        cible = chemin_sur(racine, path)
    except Exception as erreur:
        raise HTTPException(status_code=400, detail=str(erreur))

    if not cible.exists() or not cible.is_file():
        raise HTTPException(status_code=404, detail="Fichier introuvable dans workspace/.")

    media_type = "application/pdf" if cible.suffix.lower() == ".pdf" else "text/plain; charset=utf-8"
    return FileResponse(
        cible,
        media_type=media_type,
        headers={"Content-Disposition": f'inline; filename="{cible.name}"'},
    )


@app.get("/workspace/download")
def telecharger_workspace(path: str = Query(..., min_length=1)):
    racine = Path("workspace")
    try:
        cible = chemin_sur(racine, path)
    except Exception as erreur:
        raise HTTPException(status_code=400, detail=str(erreur))

    if not cible.exists() or not cible.is_file():
        raise HTTPException(status_code=404, detail="Fichier introuvable dans workspace/.")

    return FileResponse(cible, filename=cible.name, media_type="application/octet-stream")


@app.delete("/workspace/file")
def supprimer_fichier_workspace(path: str = Query(..., min_length=1)):
    racine = Path("workspace")
    try:
        cible = chemin_sur(racine, path)
    except Exception as erreur:
        raise HTTPException(status_code=400, detail=str(erreur))

    if cible.resolve() == racine.resolve():
        raise HTTPException(status_code=400, detail="Impossible de supprimer la racine workspace/.")
    if not cible.exists() or not cible.is_file():
        raise HTTPException(status_code=404, detail="Fichier introuvable dans workspace/.")

    cible.unlink()
    return _lister_workspace(racine)
