import json
from pathlib import Path

from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
from openpyxl import Workbook

from app.main import app
from tests.test_compiler import ModeleSimule


def creer_notes(dossier: Path) -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = "Maths"
    ws.append(["Nom", "Note"])
    ws.append(["Awa", 16])
    wb.save(dossier / "notes_M2GL.xlsx")
    wb.close()


def test_api_workflow_run_sse_et_decision(tmp_path: Path):
    creer_notes(tmp_path)
    app.state.db_path = tmp_path / "test.db"
    app.state.checkpoint_db_path = tmp_path / "checkpoints.db"
    app.state.llm_override = ModeleSimule(
        reponses=[
            AIMessage(
                content="",
                tool_calls=[
                    {
                        "id": "tc1",
                        "name": "fs_ecrire_texte",
                        "args": {"fichier": "bilan.txt", "contenu": "Fait"},
                    }
                ],
            ),
            AIMessage(content="Termine."),
        ]
    )

    client = TestClient(app)
    wf_payload = {
        "id": "wf-api",
        "name": "Test API",
        "nodes": [
            {"id": "in", "type": "input", "position": {"x": 0, "y": 0}, "data": {}},
            {"id": "agent", "type": "agent", "position": {"x": 200, "y": 0}, "data": {}},
            {
                "id": "fs",
                "type": "fs_tool",
                "position": {"x": 200, "y": 200},
                "data": {
                    "root": str(tmp_path),
                    "extensions": [".xlsx", ".txt"],
                    "allow_write": True,
                    "human_review": True,
                },
            },
            {"id": "out", "type": "output", "position": {"x": 400, "y": 0}, "data": {}},
        ],
        "edges": [
            {"source": "in", "target": "agent"},
            {"source": "fs", "target": "agent", "targetHandle": "tools"},
            {"source": "agent", "target": "out"},
        ],
    }

    r_create = client.post("/workflows", json=wf_payload)
    assert r_create.status_code == 200

    r_val = client.post("/workflows/wf-api/validate")
    assert r_val.json()["valid"] is True

    r_run = client.post("/workflows/wf-api/runs", json={"message": "Ecris bilan.txt"})
    assert r_run.status_code == 200
    run_id = r_run.json()["run_id"]

    # On attend que l'interruption arrive puis on approuve
    import time

    for _ in range(30):
        runs = client.get("/workflows/wf-api/runs").json()
        if runs[0]["status"] == "waiting_approval":
            break
        time.sleep(0.05)

    r_dec = client.post(f"/runs/{run_id}/decision", json={"approved": True})
    assert r_dec.status_code == 200

    # Lire le flux SSE complet jusqu'a 'end'
    with client.stream("GET", f"/runs/{run_id}/events") as resp:
        lignes = [ligne for ligne in resp.iter_lines() if ligne]

    texte_sse = "\n".join(lignes)
    assert "event: interrupt" in texte_sse
    assert "event: tool_result" in texte_sse
    assert "event: end" in texte_sse
    assert (tmp_path / "bilan.txt").read_text(encoding="utf-8") == "Fait"


def test_workspace_preview_et_download_securises(tmp_path: Path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    ws_dir = tmp_path / "workspace"
    ws_dir.mkdir()
    creer_notes(ws_dir)
    (ws_dir / "resume.txt").write_text("Synthese M2GL OK", encoding="utf-8")

    client = TestClient(app)

    r_xlsx = client.get("/workspace/preview", params={"path": "notes_M2GL.xlsx"})
    assert r_xlsx.status_code == 200
    body_xlsx = r_xlsx.json()
    assert body_xlsx["kind"] == "excel"
    assert body_xlsx["sheets"][0]["name"] == "Maths"
    assert body_xlsx["sheets"][0]["rows"][1] == ["Awa", 16]

    r_txt = client.get("/workspace/preview", params={"path": "resume.txt"})
    assert r_txt.status_code == 200
    assert r_txt.json()["kind"] == "text"
    assert r_txt.json()["content"] == "Synthese M2GL OK"

    r_dl = client.get("/workspace/download", params={"path": "resume.txt"})
    assert r_dl.status_code == 200
    assert r_dl.content == b"Synthese M2GL OK"
    assert "attachment" in r_dl.headers.get("content-disposition", "")

    r_bad = client.get("/workspace/preview", params={"path": "../secret.txt"})
    assert r_bad.status_code == 400


def test_workspace_suppression_fichier_securisee(tmp_path: Path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    ws_dir = tmp_path / "workspace"
    ws_dir.mkdir()
    (ws_dir / "source_temp.txt").write_text("temporaire", encoding="utf-8")

    client = TestClient(app)

    r_bad = client.delete("/workspace/file", params={"path": "../secret.txt"})
    assert r_bad.status_code == 400

    r_ok = client.delete("/workspace/file", params={"path": "source_temp.txt"})
    assert r_ok.status_code == 200
    assert all(f["relativePath"] != "source_temp.txt" for f in r_ok.json()["files"])
    assert not (ws_dir / "source_temp.txt").exists()

    r_missing = client.delete("/workspace/file", params={"path": "source_temp.txt"})
    assert r_missing.status_code == 404


def test_workspace_upload_et_preview_pdf(tmp_path: Path, monkeypatch):
    import base64

    monkeypatch.chdir(tmp_path)
    (tmp_path / "workspace").mkdir()
    pdf_bytes = (
        b"%PDF-1.4\n"
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n"
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] "
        b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n"
        b"4 0 obj << /Length 44 >> stream\n"
        b"BT /F1 12 Tf 20 80 Td (Cours AgentFlow!) Tj ET\n"
        b"endstream endobj\n"
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n"
        b"xref\n0 6\n"
        b"0000000000 65535 f \n"
        b"0000000009 00000 n \n"
        b"0000000058 00000 n \n"
        b"0000000115 00000 n \n"
        b"0000000241 00000 n \n"
        b"0000000335 00000 n \n"
        b"trailer << /Size 6 /Root 1 0 R >>\nstartxref\n405\n%%EOF\n"
    )
    client = TestClient(app)

    r_up = client.post(
        "/workspace/upload",
        json={"filename": "cours.pdf", "content_base64": base64.b64encode(pdf_bytes).decode()},
    )
    assert r_up.status_code == 200
    assert any(f["name"] == "cours.pdf" for f in r_up.json()["files"])

    r_prev = client.get("/workspace/preview", params={"path": "cours.pdf"})
    assert r_prev.status_code == 200
    body = r_prev.json()
    assert body["kind"] == "pdf"
    assert body["pageCount"] == 1
    assert "Cours AgentFlow!" in body["content"]

    r_raw = client.get("/workspace/raw", params={"path": "cours.pdf"})
    assert r_raw.status_code == 200
    assert r_raw.headers["content-type"].startswith("application/pdf")

    r_bad_ext = client.post(
        "/workspace/upload",
        json={"filename": "virus.exe", "content_base64": base64.b64encode(b"MZ").decode()},
    )
    assert r_bad_ext.status_code == 400
