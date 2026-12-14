# AgentFlow

Visual no-code AI agent builder (React + React Flow + Zustand + Tailwind CSS frontend paired with a Python FastAPI + LangChain + LangGraph backend with SSE streaming and Human-in-the-Loop approvals).

## Structure

- [`frontend/`](./frontend) — React 19, TypeScript, Vite, `@xyflow/react`, Zustand, Express runner (`cheikhdoss/agent-flow`)
- [`backend/`](./backend) — FastAPI, Pydantic, LangChain, LangGraph, SQLite checkpointer, Excel & filesystem sandbox tools (`cheikhdoss/agentflow-backend`)

## Quick Start

### 1. Backend (`http://localhost:8000`)

```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (`http://localhost:3000`)

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Set `VITE_API_BASE_URL="http://localhost:8000"` in `frontend/.env` to connect to the FastAPI backend.
