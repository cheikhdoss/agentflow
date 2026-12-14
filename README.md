# AgentFlow — Plateforme Visuelle de Création d'Agents IA

**AgentFlow** est une plateforme no-code/low-code dans l'esprit de n8n ou Langflow (projet M2GL — Ingénierie Logicielle AI-Native 2).  
Elle permet de **dessiner un agent IA sur un canevas visuel** (React Flow), de **compiler automatiquement ce graphe JSON en agent exécutable** (LangGraph + LangChain), puis de **l'exécuter en temps réel** avec des outils sécurisés et une **validation humaine avant toute écriture**.

---

## But du projet

* **Comprendre ce qu'un framework cache** en construisant soi-même le compilateur JSON → `StateGraph` LangGraph, le streaming SSE et la boucle ReAct.
* **Sécuriser l'accès aux fichiers** grâce à un bac à sable strict (`chemin_sur`), une liste blanche d'extensions, des plafonds de lecture et une interruption LangGraph (`interrupt()`) avant toute modification de fichier.
* **Relier un front-end React Flow (`frontend/`) à un moteur Python FastAPI (`backend/`)** via un contrat JSON unique validé par Pydantic.

---

## Les différentes étapes du flux AgentFlow

### 1. Dessiner le workflow sur le canevas (`Entrée` → `Agent IA` → `Sortie` + `Outils`)
L'utilisateur glisse les blocs depuis la palette de gauche sur le canevas React Flow et connecte les outils (`Tool01 — Excel` et `Tool02 — Fichiers`) sur la poignée **`Outils`** de l'Agent IA.

![Canevas React Flow AgentFlow](docs/screenshots/01-canvas.png)

### 2. Configurer chaque bloc dans l'inspecteur latéral
En cliquant sur un bloc, l'utilisateur configure son comportement : modèle IA (`NVIDIA NIM`, `Gemini` ou `Ollama`), prompt système, température, nombre maximal d'itérations, dossier racine du bac à sable et droits d'écriture / validation humaine.

![Inspecteur de configuration du bloc Agent IA](docs/screenshots/03-inspector.png)

### 3. Valider le workflow et le compiler en `StateGraph` LangGraph
Avant l'exécution, le bouton **Valider** (`POST /workflows/{id}/validate`) vérifie côté serveur qu'il n'y a qu'un seul Agent, que les outils sont reliés à la poignée `tools` et que les dossiers racines existent. Le compilateur (`backend/app/compiler.py`) génère alors le graphe exécutable.

![Validation du workflow sur le canevas](docs/screenshots/02-validation.png)

### 4. Exécuter en direct (SSE) avec validation humaine (HITL)
1. Le front-end sauvegarde le JSON (`PUT /workflows/{id}`) puis lance l'exécution (`POST /workflows/{id}/runs`).
2. Le serveur diffuse les événements en temps réel via **SSE** (`GET /runs/{run_id}/events`) : `node_start`, `tool_call`, `tool_result`, `interrupt`, `message`, `end`.
3. Avant toute écriture (`excel_ecrire_cellules`, `excel_creer_classeur`, `fs_deplacer`, etc.), le graphe se met en pause via un **checkpointer SQLite** (`interrupt()`). L'utilisateur approuve ou refuse l'action (`POST /runs/{run_id}/decision`) pour reprendre l'exécution.

---

## Architecture du dépôt

```text
agentflow/
├── backend/                  # Moteur Python : FastAPI, LangChain, LangGraph, SQLite
│   ├── app/
│   │   ├── main.py           # API REST, flux SSE, /workspace, checkpointer SQLite
│   │   ├── compiler.py       # Validation & compilateur JSON -> StateGraph
│   │   ├── schemas.py        # Contrat JSON Pydantic
│   │   └── tools/            # Tool01 (Excel openpyxl), Tool02 (Fichiers), bac à sable
│   ├── tests/                # 12 tests pytest (outils, bac à sable, compilateur, API SSE)
│   ├── workspace/            # Dossier de travail (contient notes_M2GL.xlsx)
│   └── CONTEXT.md            # Spécification complète API & JSON
├── frontend/                 # Interface React 19 + Vite + @xyflow/react + Zustand + Tailwind
│   ├── src/api/agentflowApi.ts
│   └── .env.example
└── docs/screenshots/         # Captures d'écran de l'interface
```

---

## Installation et lancement

### 1. Back-end (port `8000`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt langgraph-checkpoint-sqlite httpx
# Optionnel selon le modèle utilisé :
# $env:GOOGLE_API_KEY="votre_cle_gemini"
# $env:NVIDIA_API_KEY="votre_cle_nvidia_nim"
.\.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```

Lancer les tests unitaires et d'intégration (sans réseau, avec modèle simulé) :
```powershell
cd backend
.\.venv\Scripts\python -m pytest -v
```

### 2. Front-end React Flow (port `5173`)
```powershell
cd frontend
npm install --legacy-peer-deps
npx vite --port 5173
```

Ouvrir ensuite **http://localhost:5173** dans le navigateur.
