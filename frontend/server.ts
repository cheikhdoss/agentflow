import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  getRunState,
  getWorkflowRunHistory,
  resolveRunDecision,
  startRealGeminiRun,
  validateServerWorkflow,
  type ServerWorkflow,
} from './server/agentRunner';
import {
  ensureSeedWorkspace,
  listWorkspaceRecursive,
  resetSeedWorkspace,
} from './server/tools';

const WORKFLOWS_DIR = path.resolve(process.cwd(), 'workflows');

function ensureWorkflowsDir() {
  fs.mkdirSync(WORKFLOWS_DIR, { recursive: true });
}

function safeWorkflowFilePath(id: string): string {
  const sanitized = id.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!sanitized) {
    throw new Error('Identifiant de workflow invalide.');
  }
  return path.join(WORKFLOWS_DIR, `${sanitized}.json`);
}

function readAllWorkflows(): Array<{ id: string; name: string; updated_at: string }> {
  ensureWorkflowsDir();
  const files = fs.readdirSync(WORKFLOWS_DIR).filter((f) => f.endsWith('.json'));
  const summaries: Array<{ id: string; name: string; updated_at: string }> = [];

  for (const file of files) {
    const fullPath = path.join(WORKFLOWS_DIR, file);
    try {
      const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf-8')) as ServerWorkflow;
      const stat = fs.statSync(fullPath);
      summaries.push({
        id: parsed.id || file.replace(/\.json$/, ''),
        name: parsed.name || file,
        updated_at: stat.mtime.toISOString(),
      });
    } catch {
      // Skip malformed JSON files
    }
  }

  return summaries.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

function readWorkflowById(id: string): ServerWorkflow | null {
  ensureWorkflowsDir();
  const filePath = safeWorkflowFilePath(id);
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as ServerWorkflow;
}

function writeWorkflowFile(wf: ServerWorkflow): ServerWorkflow {
  ensureWorkflowsDir();
  const filePath = safeWorkflowFilePath(wf.id);
  fs.writeFileSync(filePath, JSON.stringify(wf, null, 2), 'utf-8');
  return wf;
}

async function startServer() {
  ensureSeedWorkspace('workspace');
  ensureWorkflowsDir();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // --- Workflow CRUD & Validation (mirrors agentflow-backend FastAPI contract) ---
  app.get('/api/workflows', (_req, res) => {
    res.json(readAllWorkflows());
  });

  app.post('/api/workflows', (req, res) => {
    try {
      const wf = req.body as ServerWorkflow;
      if (!wf?.id || !wf?.name) {
        res.status(400).json({ detail: 'Champs id et name requis.' });
        return;
      }
      res.json(writeWorkflowFile(wf));
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Erreur lors de la création.',
      });
    }
  });

  app.get('/api/workflows/:id', (req, res) => {
    try {
      const wf = readWorkflowById(req.params.id);
      if (!wf) {
        res.status(404).json({ detail: 'Workflow introuvable' });
        return;
      }
      res.json(wf);
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Identifiant invalide.',
      });
    }
  });

  app.put('/api/workflows/:id', (req, res) => {
    try {
      const wf = { ...(req.body as ServerWorkflow), id: req.params.id };
      res.json(writeWorkflowFile(wf));
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.',
      });
    }
  });

  app.post('/api/workflows/:id/validate', (req, res) => {
    try {
      const bodyWf =
        req.body && Array.isArray(req.body.nodes)
          ? (req.body as ServerWorkflow)
          : readWorkflowById(req.params.id);
      if (!bodyWf) {
        res.status(404).json({ detail: 'Workflow introuvable' });
        return;
      }
      const errors = validateServerWorkflow(bodyWf);
      res.json({ valid: errors.length === 0, errors });
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Erreur de validation.',
      });
    }
  });

  // --- Execution, SSE Streaming & HITL Decision ---
  app.post('/api/workflows/:id/runs', (req, res) => {
    try {
      const wf = readWorkflowById(req.params.id);
      if (!wf) {
        res.status(404).json({ detail: 'Workflow introuvable' });
        return;
      }
      const errors = validateServerWorkflow(wf);
      if (errors.length > 0) {
        res.status(400).json({ detail: { errors } });
        return;
      }
      const message = String(req.body?.message ?? '').trim();
      if (!message) {
        res.status(400).json({ detail: 'Exception [MESSAGE_VIDE] : le message ne peut pas être vide.' });
        return;
      }
      if (message.length > 8000) {
        res.status(400).json({
          detail: 'Exception [MESSAGE_TROP_LONG] : limite maximale de 8 000 caractères dépassée.',
        });
        return;
      }
      const threadId =
        typeof req.body?.thread_id === 'string' && req.body.thread_id.trim()
          ? req.body.thread_id.trim()
          : undefined;
      const history = Array.isArray(req.body?.history)
        ? req.body.history
        : undefined;
      const allowOffTopic = Boolean(req.body?.allow_off_topic);
      const record = startRealGeminiRun(wf, message, {
        threadId,
        history,
        allowOffTopic,
      });
      res.json({ run_id: record.id, status: record.status });
    } catch (err) {
      res.status(500).json({
        detail: err instanceof Error ? err.message : "Erreur au démarrage de l'exécution.",
      });
    }
  });

  app.get('/api/runs/:runId/events', (req, res) => {
    const run = getRunState(req.params.runId);
    if (!run) {
      res.status(404).json({ detail: 'Exécution introuvable' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const send = (ev: { event: string; data: Record<string, unknown> }) => {
      res.write(`event: ${ev.event}\ndata: ${JSON.stringify(ev.data)}\n\n`);
      if (ev.event === 'end') {
        cleanup();
        res.end();
      }
    };

    const cleanup = () => {
      run.listeners.delete(send);
    };

    // Replay any buffered events before subscribing to live events
    let alreadyEnded = false;
    for (const ev of run.events) {
      res.write(`event: ${ev.event}\ndata: ${JSON.stringify(ev.data)}\n\n`);
      if (ev.event === 'end') {
        alreadyEnded = true;
      }
    }

    if (alreadyEnded) {
      res.end();
      return;
    }

    run.listeners.add(send);
    req.on('close', cleanup);
  });

  app.post('/api/runs/:runId/decision', (req, res) => {
    const approved = Boolean(req.body?.approved);
    const ok = resolveRunDecision(req.params.runId, approved);
    if (!ok) {
      res.status(404).json({ detail: 'Aucune validation en attente pour cette exécution.' });
      return;
    }
    res.json({ run_id: req.params.runId, approved });
  });

  app.get('/api/workflows/:id/runs', (req, res) => {
    res.json(getWorkflowRunHistory(req.params.id));
  });

  // --- Sandbox Workspace Inspection & Reset ---
  app.get('/api/workspace', (_req, res) => {
    ensureSeedWorkspace('workspace');
    res.json({
      root: 'workspace',
      files: listWorkspaceRecursive('workspace'),
    });
  });

  app.post('/api/workspace/reset', (_req, res) => {
    resetSeedWorkspace('workspace');
    res.json({
      root: 'workspace',
      files: listWorkspaceRecursive('workspace'),
    });
  });

  // --- Vite Dev Middleware / Static Production Assets ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AgentFlow full-stack server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AgentFlow server:', err);
  process.exit(1);
});
