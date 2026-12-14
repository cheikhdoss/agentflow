# AgentFlow — Plateforme Visuelle de Création d'Agents IA

**AgentFlow** est une plateforme no-code/low-code dans l'esprit de n8n ou Langflow (projet ISI M2GL — Ingénierie Logicielle AI-Native 2).  
Elle permet de **dessiner un agent IA sur un canevas visuel** (React Flow), de **compiler ce graphe JSON en agent LangGraph exécutable** côté Python (FastAPI), puis de **l'exécuter en direct** avec des outils sécurisés par bac à sable et validation humaine.

---

## But du projet

* **Comprendre ce qu'un framework d'agents cache** en construisant le compilateur JSON → `StateGraph` LangGraph, la boucle ReAct et le flux temps réel SSE.
* **Sécuriser les outils agissant sur des fichiers** : bac à sable strict (`chemin_sur`), liste blanche d'extensions, plafonds de lecture et interruption humaine (`interrupt()`) avant toute écriture.
* **Relier un éditeur visuel React Flow (`frontend/`) à un moteur Python (`backend/`)** autour d'un contrat JSON unique validé par Pydantic.

---

## Découverte de l'interface et étapes du flux AgentFlow

### 1. La barre d'outils supérieure
La barre d'outils permet de renommer le workflow, de lancer la **validation côté serveur** (`POST /workflows/{id}/validate`), de **sauvegarder** en base SQLite (`PUT /workflows/{id}`), d'**exporter / importer** le workflow au format JSON et d'ouvrir ou fermer le panneau de chat.

![Barre d'outils AgentFlow](docs/screenshots/part-toolbar.png)

---

### 2. La palette et les 5 blocs du workflow
Depuis la colonne de gauche, l'utilisateur gère ses fichiers workflow, règle l'URL de connexion API (`http://localhost:8000`) et glisse-dépose les **5 blocs** sur le canevas :

![Palette des 5 blocs AgentFlow](docs/screenshots/part-palette.png)

| Bloc | Type JSON | Rôle | Fonctions / Paramètres clés |
| :--- | :--- | :--- | :--- |
| **Entrée** | `input` | Point d'entrée utilisateur | Message d'accueil affiché au démarrage |
| **Agent IA** | `agent` | Cerveau ReAct (LangGraph) | Modèle (`NVIDIA NIM`, `Gemini`, `Ollama`), prompt système, température, max itérations, mémoire |
| **Excel (`Tool01`)** | `excel_tool` | Manipule les `.xlsx` (`openpyxl`) | 5 fonctions : `excel_lister_feuilles`, `excel_lire_plage` (max 500 lignes, `data_only=True`), `excel_ecrire_cellules`, `excel_ajouter_feuille`, `excel_creer_classeur` |
| **Fichiers (`Tool02`)** | `fs_tool` | Gère le dossier de travail | 6 fonctions : `fs_lister`, `fs_lire_texte` (max 20 Ko), `fs_ecrire_texte`, `fs_creer_dossier`, `fs_deplacer`, `fs_supprimer` (désactivé par défaut) |
| **Sortie** | `output` | Affiche la réponse finale | Format `markdown` ou `text` |

---

### 3. Le canevas React Flow et le câblage des poignées
Sur le canevas central, l'utilisateur relie **Entrée → Agent IA → Sortie**, et connecte **Excel** et **Fichiers** sur la poignée dédiée **`Outils`** en bas de l'Agent IA. Les contrôles de zoom et la MiniMap facilitent la navigation ; pendant l'exécution, le bloc actif s'illumine en direct.

![Canevas React Flow avec les 5 blocs reliés](docs/screenshots/part-canvas.png)

---

### 4. L'inspecteur latéral — Configuration des blocs

#### Configuration du bloc Agent IA
En cliquant sur le bloc **Agent IA**, l'inspecteur droit permet de choisir le fournisseur/modèle (NVIDIA NIM, Gemini, Ollama), de rédiger les instructions système, d'ajuster la température, le nombre d'étapes maximales et d'activer la mémoire (checkpointer SQLite).

![Inspecteur du bloc Agent IA](docs/screenshots/part-inspector-agent.png)

#### Configuration des outils et règles de sécurité (Bac à sable)
En cliquant sur **Excel** (ou **Fichiers**), l'inspecteur configure le **dossier racine** (`workspace`) dans lequel l'outil est enfermé. Toute tentative de sortie (`../` ou chemin absolu) est bloquée par `chemin_sur()`. Les cases à cocher contrôlent les droits d'écriture et la **validation humaine avant écriture**.

![Inspecteur du bloc Tool01 Excel](docs/screenshots/part-inspector-excel.png)

---

### 5. Exécution en direct (SSE), Trace et Validation humaine (HITL)
Le panneau **Tester le workflow** permet d'envoyer une instruction (par exemple sur `workspace/notes_M2GL.xlsx`), de suivre en temps réel chaque étape via **SSE** (`GET /runs/{run_id}/events` : `node_start`, `tool_call`, `tool_result`, `interrupt`, `message`, `end`) et de consulter l'**Historique** des exécutions (`GET /workflows/{id}/runs`).

Lorsqu'un outil d'écriture est appelé avec `human_review = true`, LangGraph met le graphe en pause (`interrupt()`). L'utilisateur approuve ou refuse l'action (`POST /runs/{run_id}/decision`) pour reprendre l'exécution.

![Panneau Chat et exécution en direct](docs/screenshots/part-chat.png)

---

## Architecture du dépôt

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
└── docs/screenshots/         # Captures d'écran recadrées par fonctionnalité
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
