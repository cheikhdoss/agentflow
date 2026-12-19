import operator
from pathlib import Path
from typing import Annotated, Any, Literal, TypedDict

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, AnyMessage, SystemMessage, ToolMessage
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages
from langgraph.prebuilt import ToolNode
from langgraph.types import interrupt

from app.schemas import AgentConfig, Workflow
from app.tools.excel_tool import fabrique_excel
from app.tools.fs_tool import fabrique_fs

FABRIQUES = {
    "excel_tool": fabrique_excel,
    "fs_tool": fabrique_fs,
}

OUTILS_ECRITURE = {
    "excel_ecrire_cellules",
    "excel_ajouter_feuille",
    "excel_creer_classeur",
    "fs_ecrire_texte",
    "fs_creer_dossier",
    "fs_deplacer",
    "fs_supprimer",
}


class Etat(TypedDict):
    messages: Annotated[list[AnyMessage], add_messages]
    iterations: Annotated[int, operator.add]
    decision_refusee: bool


def valider_workflow(wf: Workflow) -> list[dict[str, str]]:
    """Verifie la coherence du workflow et renvoie la liste des erreurs par bloc."""
    erreurs: list[dict[str, str]] = []
    agents = [n for n in wf.nodes if n.type == "agent"]

    if len(agents) == 0:
        erreurs.append({"node_id": "global", "message": "Aucun bloc Agent dans le workflow."})
        return erreurs
    if len(agents) > 1:
        for a in agents[1:]:
            erreurs.append({"node_id": a.id, "message": "Un seul bloc Agent est autorise."})

    agent = agents[0]
    agent_cfg: AgentConfig = agent.data
    if not agent_cfg.model.strip():
        erreurs.append({"node_id": agent.id, "message": "Aucun modele selectionne sur l'Agent."})

    outils_relies = {n.id for n in wf.relies_a(agent.id, poignee="tools")}
    for n in wf.nodes:
        if n.type in FABRIQUES:
            if n.id not in outils_relies:
                erreurs.append(
                    {
                        "node_id": n.id,
                        "message": "Outil non relie a la poignee 'tools' de l'Agent.",
                    }
                )
            racine = Path(n.data.root)
            if not racine.exists() or not racine.is_dir():
                erreurs.append(
                    {
                        "node_id": n.id,
                        "message": f"Dossier racine inexistant : {n.data.root}",
                    }
                )

    entrees = [n for n in wf.nodes if n.type == "input"]
    if len(entrees) > 1:
        for e_node in entrees[1:]:
            erreurs.append({"node_id": e_node.id, "message": "Un seul bloc Entree est autorise."})

    sorties = [n for n in wf.nodes if n.type == "output"]
    if len(sorties) > 1:
        for s_node in sorties[1:]:
            erreurs.append({"node_id": s_node.id, "message": "Un seul bloc Sortie est autorise."})

    noeuds_par_id = {n.id: n for n in wf.nodes}
    for edge in wf.edges:
        src = noeuds_par_id.get(edge.source)
        tgt = noeuds_par_id.get(edge.target)
        if not src or not tgt:
            erreurs.append({"node_id": "global", "message": f"Lien invalide : {edge.source} -> {edge.target}."})
            continue
        if edge.source == edge.target:
            erreurs.append({"node_id": src.id, "message": "Un bloc ne peut pas etre relie a lui-meme."})
            continue
        if src.type == "input" and (tgt.type != "agent" or edge.targetHandle == "tools"):
            erreurs.append(
                {
                    "node_id": src.id,
                    "message": "Un bloc Entree ne peut etre relie qu'a l'entree principale de l'Agent (pas a la Sortie ni a un outil).",
                }
            )
        elif src.type == "agent" and tgt.type != "output":
            erreurs.append(
                {
                    "node_id": src.id,
                    "message": "La sortie de l'Agent ne peut etre reliee qu'a un bloc Sortie.",
                }
            )
        elif src.type in FABRIQUES and (tgt.type != "agent" or edge.targetHandle != "tools"):
            erreurs.append(
                {
                    "node_id": src.id,
                    "message": "Un outil ne peut etre relie qu'a la poignee 'tools' de l'Agent.",
                }
            )
        elif src.type == "output":
            erreurs.append(
                {
                    "node_id": src.id,
                    "message": "Un bloc Sortie est terminal et ne peut pas avoir de lien sortant.",
                }
            )

    entrees_reliees = {
        e.source for e in wf.edges if e.target == agent.id and e.targetHandle != "tools"
    }
    for n in entrees:
        if n.id not in entrees_reliees:
            erreurs.append({"node_id": n.id, "message": "Bloc Entree non relie a l'Agent."})

    sorties_reliees = {e.target for e in wf.edges if e.source == agent.id}
    for n in sorties:
        if n.id not in sorties_reliees:
            erreurs.append({"node_id": n.id, "message": "Bloc Sortie non relie a l'Agent."})

    return erreurs


def creer_modele(config: AgentConfig) -> BaseChatModel:
    """Instancie le LLM decrit par le bloc Agent (NVIDIA NIM, Ollama ou Gemini)."""
    nom = config.model.strip()
    if nom.startswith("nvidia:"):
        import os
        from langchain_openai import ChatOpenAI

        return ChatOpenAI(
            model=nom.removeprefix("nvidia:"),
            temperature=config.temperature,
            base_url="https://integrate.api.nvidia.com/v1",
            api_key=os.getenv("NVIDIA_API_KEY", ""),
        )
    if nom.startswith("ollama:"):
        from langchain_ollama import ChatOllama

        return ChatOllama(
            model=nom.removeprefix("ollama:"),
            temperature=config.temperature,
        )

    from langchain_google_genai import ChatGoogleGenerativeAI

    return ChatGoogleGenerativeAI(
        model=nom,
        temperature=config.temperature,
    )


GARDE_FOU_HORS_CONTEXTE = (
    "\n\nREGLE DE GARDE-FOU STRICT (Hors contexte = OFF) :\n"
    "Tu ne dois repondre QU'AUX demandes liees aux fichiers, classeurs Excel, notes, "
    "dossiers ou outils configures dans ce workflow (dossier workspace/).\n"
    "Si la demande est hors sujet (culture generale, blague, meteo, sport, politique, "
    "recette, ou toute question sans lien avec les fichiers du workflow), "
    "tu DOIS refuser immediatement SANS appeler aucun outil et commencer ta reponse "
    "EXACTEMENT par le prefixe [HORS_CONTEXTE] suivi d'une phrase polie expliquant "
    "que cette demande sort du cadre du workflow."
)


def compiler(
    wf: Workflow,
    checkpointer: Any = None,
    llm: BaseChatModel | None = None,
    allow_off_topic: bool = False,
    approval_mode: Literal["turbo", "write", "all"] = "write",
):
    """Compile un Workflow JSON valide en StateGraph LangGraph executable."""
    agent = wf.noeud_unique("agent")
    agent_cfg: AgentConfig = agent.data

    blocs_outils = wf.relies_a(agent.id, poignee="tools")
    outils = []
    outils_avec_validation: set[str] = set()

    for bloc in blocs_outils:
        outils_bloc = FABRIQUES[bloc.type](bloc.data)
        outils.extend(outils_bloc)
        if approval_mode == "all":
            for outil in outils_bloc:
                outils_avec_validation.add(outil.name)
        elif approval_mode == "write" and getattr(bloc.data, "human_review", False):
            for outil in outils_bloc:
                if outil.name in OUTILS_ECRITURE:
                    outils_avec_validation.add(outil.name)
        # approval_mode == "turbo" -> aucune pause HITL

    modele_base = llm if llm is not None else creer_modele(agent_cfg)
    modele = modele_base.bind_tools(outils) if outils else modele_base

    prompt_systeme = agent_cfg.system_prompt or ""
    if not allow_off_topic:
        prompt_systeme = f"{prompt_systeme}{GARDE_FOU_HORS_CONTEXTE}".strip()

    def appeler_modele(state: Etat) -> dict[str, Any]:
        messages = state["messages"]
        if prompt_systeme:
            messages = [SystemMessage(content=prompt_systeme)] + list(messages)
        reponse = modele.invoke(messages)
        return {"messages": [reponse], "iterations": 1, "decision_refusee": False}

    def aiguiller(state: Etat) -> Literal["validation", "__end__"]:
        dernier = state["messages"][-1]
        if (
            isinstance(dernier, AIMessage)
            and dernier.tool_calls
            and state.get("iterations", 0) < agent_cfg.max_iterations
        ):
            return "validation"
        return END

    def valider_ecritures(state: Etat) -> dict[str, Any]:
        dernier = state["messages"][-1]
        if not isinstance(dernier, AIMessage) or not dernier.tool_calls:
            return {"decision_refusee": False}

        appels_sensibles = [
            tc for tc in dernier.tool_calls if tc["name"] in outils_avec_validation
        ]
        if not appels_sensibles:
            return {"decision_refusee": False}

        decision = interrupt(
            {
                "type": "human_review",
                "mode": approval_mode,
                "tool_calls": [
                    {
                        "id": tc["id"],
                        "name": tc["name"],
                        "args": tc["args"],
                        "operation": "write" if tc["name"] in OUTILS_ECRITURE else "read",
                    }
                    for tc in appels_sensibles
                ],
            }
        )
        approuve = bool(decision.get("approved", False)) if isinstance(decision, dict) else bool(decision)
        if approuve:
            return {"decision_refusee": False}

        messages_refus = [
            ToolMessage(
                tool_call_id=tc["id"],
                content=f"Action '{tc['name']}' refusee par l'utilisateur.",
            )
            for tc in dernier.tool_calls
        ]
        return {"messages": messages_refus, "decision_refusee": True}

    def apres_validation(state: Etat) -> Literal["outils", "modele"]:
        if state.get("decision_refusee"):
            return "modele"
        return "outils"

    graphe = StateGraph(Etat)
    graphe.add_node("modele", appeler_modele)
    graphe.add_node("validation", valider_ecritures)
    graphe.add_node("outils", ToolNode(outils))

    graphe.add_edge(START, "modele")
    graphe.add_conditional_edges("modele", aiguiller, ["validation", END])
    graphe.add_conditional_edges("validation", apres_validation, ["outils", "modele"])
    graphe.add_edge("outils", "modele")

    return graphe.compile(checkpointer=checkpointer)
