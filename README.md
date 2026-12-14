# AgentFlow — Plateforme Visuelle de Création d'Agents IA

**AgentFlow** est une plateforme no-code/low-code dans l'esprit de n8n ou Langflow (projet ISI M2GL — Ingénierie Logicielle AI-Native 2).  
Elle permet de **dessiner un agent IA sur un canevas visuel** (React Flow), de **compiler ce graphe JSON en agent LangGraph exécutable** côté Python (FastAPI), puis de **l'exécuter en direct** avec des outils sécurisés par bac à sable et validation humaine.

---

## But du projet

* **Comprendre ce qu'un framework d'agents cache** en construisant le compilateur JSON → `StateGraph` LangGraph, la boucle ReAct et le flux temps réel SSE.
* **Sécuriser les outils agissant sur des fichiers** : bac à sable strict (`chemin_sur`), liste blanche d'extensions, plafonds de lecture et interruption humaine (`interrupt()`) avant toute écriture.
* **Relier un éditeur visuel React Flow (`frontend/`) à un moteur Python (`backend/`)** autour d'un contrat JSON unique validé par Pydantic.

---

## Architecture complète du système

![Architecture complète AgentFlow](docs/architecture-agentflow.png)

---

## Les 5 blocs du workflow et les outils

| Bloc | Type JSON | Rôle | Configuration & Fonctions |
| :--- | :--- | :--- | :--- |
| **Entrée** | `input` | Reçoit le message de l'utilisateur | Message d'accueil |
| **Agent IA** | `agent` | Raisonne en boucle ReAct (LangGraph) | Modèle (`NVIDIA NIM`, `Gemini`, `Ollama`), prompt système, température, max itérations, mémoire (`SqliteSaver`) |
| **Tool01 — Excel** | `excel_tool` | Lit et écrit des classeurs `.xlsx` (`openpyxl`) | `excel_lister_feuilles`, `excel_lire_plage` (max 500 lignes, `data_only=True`), `excel_ecrire_cellules`, `excel_ajouter_feuille`, `excel_creer_classeur` |
| **Tool02 — Fichiers** | `fs_tool` | Gère les fichiers dans le dossier de travail | `fs_lister`, `fs_lire_texte` (max 20 Ko), `fs_ecrire_texte`, `fs_creer_dossier`, `fs_deplacer`, `fs_supprimer` (désactivé par défaut) |
| **Sortie** | `output` | Affiche la réponse finale | Format `markdown` ou `text` |

### Règles de sécurité obligatoires
* **Bac à sable (`chemin_sur`)** : tout chemin est résolu et vérifié sous la racine du bloc ; toute tentative de sortie (`../` ou chemin absolu) est bloquée.
* **Liste blanche d'extensions & plafonds** : lecture Excel plafonnée à 500 lignes, lecture texte plafonnée à 20 Ko.
* **Erreurs lisibles** : aucune exception ne fait planter l'agent ; les erreurs deviennent des messages exploitables par le modèle.
* **Validation humaine (HITL)** : si `human_review = true`, toute fonction d'écriture déclenche une pause `interrupt()` sauvegardée dans SQLite jusqu'à approbation ou refus.

---

## Les étapes d'exécution (de l'UI au graphe LangGraph)

1. **Édition & Câblage** : l'utilisateur glisse les blocs sur le canevas React Flow, relie `Entrée → Agent IA → Sortie`, et connecte `Excel` et `Fichiers` sur la poignée **`tools`** de l'Agent.
2. **Validation & Sauvegarde** : le bouton **Valider** appelle `POST /workflows/{id}/validate` (validation Pydantic + vérification des liens et dossiers racines) et `PUT /workflows/{id}` enregistre le JSON dans SQLite.
3. **Compilation & Exécution SSE** : `POST /workflows/{id}/runs` compile le JSON en `StateGraph` (`modele` ↔ `outils` via `validation`), puis `GET /runs/{run_id}/events` diffuse les événements en direct (`node_start`, `tool_call`, `tool_result`, `interrupt`, `message`, `end`).
4. **Pause & Reprise (HITL)** : sur un événement `interrupt`, l'utilisateur approuve ou refuse l'écriture (`POST /runs/{run_id}/decision`) et le checkpointer SQLite reprend l'exécution sur le même `thread_id`.

---

## Structure du dépôt

```text
agentflow/
├── backend/                  # Moteur Python : FastAPI, LangChain, LangGraph, SQLite
│   ├── app/
│   │   ├── main.py           # API REST, flux SSE, /workspace, checkpointer SQLite
│   │   ├── compiler.py       # Validation & compilateur JSON -> StateGraph
│   │   ├── schemas.py        # Contrat JSON Pydantic
│   │   └── tools/            # Tool01 (Excel), Tool02 (Fichiers), bac à sable
│   ├── tests/                # 12 tests pytest (outils, bac à sable, compilateur, API SSE)
│   ├── workspace/            # Dossier de travail (contient notes_M2GL.xlsx)
│   └── CONTEXT.md            # Spécification API & JSON
├── frontend/                 # Interface React 19 + Vite + @xyflow/react + Zustand + Tailwind
│   ├── src/api/agentflowApi.ts
│   └── .env.example
└── docs/
    └── architecture-agentflow.png  # Diagramme d'architecture complet (Koboyo)
```

---

## Installation et lancement

### 1. Back-end (port `8000`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt langgraph-checkpoint-sqlite httpx
# Selon le modèle choisi :
# $env:GOOGLE_API_KEY="votre_cle_gemini"
# $env:NVIDIA_API_KEY="votre_cle_nvidia_nim"
.\.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```

Lancer les 12 tests (sans réseau, avec modèle simulé) :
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

Ouvrir **http://localhost:5173** dans le navigateur.
