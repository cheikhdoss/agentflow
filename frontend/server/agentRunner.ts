import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type, type Content, type FunctionDeclaration, type Part } from '@google/genai';
import {
  buildExcelTools,
  buildFsTools,
  type CompiledTool,
  type ExcelConfig,
  type FsConfig,
} from './tools';

export interface ServerWorkflowNode {
  id: string;
  type: 'input' | 'output' | 'agent' | 'excel_tool' | 'fs_tool';
  position: { x: number; y: number };
  data: Record<string, unknown>;
}

export interface ServerWorkflowEdge {
  source: string;
  target: string;
  targetHandle?: string | null;
}

export interface ServerWorkflow {
  id: string;
  name: string;
  nodes: ServerWorkflowNode[];
  edges: ServerWorkflowEdge[];
}

export interface RunRecord {
  id: string;
  workflow_id: string;
  message: string;
  status: 'running' | 'waiting_approval' | 'completed' | 'error';
  created_at: string;
  output: string | null;
}

export interface RunEventRecord {
  event: string;
  data: Record<string, unknown>;
}

interface ActiveRunState {
  record: RunRecord;
  events: RunEventRecord[];
  listeners: Set<(ev: RunEventRecord) => void>;
  pendingDecisionResolver: ((approved: boolean) => void) | null;
}

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface RunOptions {
  threadId?: string;
  history?: ConversationTurn[];
  allowOffTopic?: boolean;
}

const RUNS = new Map<string, ActiveRunState>();
const THREAD_HISTORY = new Map<string, ConversationTurn[]>();
const MAX_THREAD_TURNS = 20;
const GEMINI_4_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-4-carbon',
]);

const NVIDIA_NIM_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Clé GEMINI_API_KEY non configurée sur le serveur. Ajoutez-la dans Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('429')
  );
}

async function withBackoffRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isTransientError(err) || attempt === maxAttempts - 1) {
        throw err;
      }
      const delayMs = 1200 * Math.pow(2, attempt) + Math.floor(Math.random() * 400);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
}

function buildScopedSystemPrompt(
  basePrompt: string,
  wf: ServerWorkflow,
  compiledTools: CompiledTool[],
  allowOffTopic: boolean
): string {
  const toolList =
    compiledTools.length > 0
      ? compiledTools.map((t) => t.declaration.name).join(', ')
      : 'aucun outil externe';

  if (allowOffTopic) {
    return [
      basePrompt,
      '',
      '=== MODE HORS CONTEXTE AUTORISÉ ===',
      "L'utilisateur a explicitement activé le bouton « Hors contexte » dans le chat.",
      `Tu es autorisé à répondre librement aux questions générales même en dehors du workflow « ${wf.name} ».`,
      `Si la question porte sur les fichiers du dossier workspace/ ou le workflow, utilise tes outils disponibles (${toolList}).`,
    ].join('\n');
  }

  return [
    basePrompt,
    '',
    '=== RÈGLE STRICTE DE PÉRIMÈTRE DU WORKFLOW ===',
    `Tu opères exclusivement dans le cadre du workflow « ${wf.name} » (outils connectés : ${toolList}).`,
    '1. Tu dois répondre UNIQUEMENT aux demandes liées à ce workflow, à sa mission définie ci-dessus, aux données/fichiers du dossier workspace/ ou au suivi des résultats déjà obtenus dans cette conversation.',
    "2. EXCEPTIONS AUTORISÉES : une courte salutation (ex: bonjour) à laquelle tu réponds brièvement en rappelant ton rôle dans ce workflow, ou une question sur ce que ce workflow et ses outils peuvent faire.",
    "3. TOUTE AUTRE QUESTION HORS CONTEXTE (culture générale, sport, cuisine, météo, politique, programmation sans lien avec le workflow, blagues, etc.) DOIT ÊTRE REFUSÉE sans appeler aucun outil et sans y répondre.",
    `4. En cas de refus hors contexte, commence OBLIGATOIREMENT ta réponse exactement par la balise [HORS_CONTEXTE] suivie d'une courte explication polie en français indiquant que cette demande sort du périmètre du workflow « ${wf.name} » et qu'il faut activer le bouton « Hors contexte » dans le chat pour autoriser une réponse générale.`,
  ].join('\n');
}

function formatAgentException(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('NVIDIA_API_KEY') || raw.includes('GEMINI_API_KEY')) {
    return `[EXCEPTION_CLE_API] ${raw}`;
  }
  if (raw.includes('HTTP 410') || raw.includes('end of life') || raw.includes('HTTP 404')) {
    return `[EXCEPTION_MODELE] Modèle indisponible ou introuvable. Sélectionnez un modèle actif dans les paramètres du bloc Agent. (${raw.slice(0, 140)})`;
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('429')) {
    return `[EXCEPTION_QUOTA_SERVEUR] Le fournisseur IA est momentanément saturé (503/429). Réessayez ou basculez sur un autre modèle Nemotron/Gemini.`;
  }
  if (raw.includes('ollama:')) {
    return `[EXCEPTION_BACKEND] ${raw}`;
  }
  return `[EXCEPTION_EXECUTION] ${raw}`;
}

export function validateServerWorkflow(
  wf: ServerWorkflow
): Array<{ node_id: string; message: string }> {
  const errors: Array<{ node_id: string; message: string }> = [];
  const agents = wf.nodes.filter((n) => n.type === 'agent');

  if (agents.length === 0) {
    errors.push({
      node_id: 'global',
      message: 'Aucun bloc Agent dans le workflow.',
    });
    return errors;
  }

  if (agents.length > 1) {
    for (const extra of agents.slice(1)) {
      errors.push({
        node_id: extra.id,
        message: 'Un seul bloc Agent est autorisé.',
      });
    }
  }

  const agent = agents[0];
  const model = String(agent.data?.model ?? '').trim();
  if (!model) {
    errors.push({
      node_id: agent.id,
      message: "Aucun modèle sélectionné sur l'Agent.",
    });
  }

  const linkedToolIds = new Set(
    wf.edges
      .filter((e) => e.target === agent.id && e.targetHandle === 'tools')
      .map((e) => e.source)
  );

  for (const node of wf.nodes) {
    if (node.type === 'excel_tool' || node.type === 'fs_tool') {
      if (!linkedToolIds.has(node.id)) {
        errors.push({
          node_id: node.id,
          message: "Outil non relié à la poignée 'tools' de l'Agent.",
        });
      }
      const rootStr = String(node.data?.root ?? '').trim();
      const absRoot = rootStr ? path.resolve(process.cwd(), rootStr) : '';
      if (!rootStr || !fs.existsSync(absRoot) || !fs.statSync(absRoot).isDirectory()) {
        errors.push({
          node_id: node.id,
          message: `Dossier racine inexistant : ${rootStr || '(vide)'}`,
        });
      }
    }
  }

  const linkedInputs = new Set(
    wf.edges.filter((e) => e.target === agent.id).map((e) => e.source)
  );
  for (const node of wf.nodes) {
    if (node.type === 'input' && !linkedInputs.has(node.id)) {
      errors.push({
        node_id: node.id,
        message: "Bloc Entrée non relié à l'Agent.",
      });
    }
  }

  const linkedOutputs = new Set(
    wf.edges.filter((e) => e.source === agent.id).map((e) => e.target)
  );
  for (const node of wf.nodes) {
    if (node.type === 'output' && !linkedOutputs.has(node.id)) {
      errors.push({
        node_id: node.id,
        message: "Bloc Sortie non relié à l'Agent.",
      });
    }
  }

  return errors;
}

function pushEvent(run: ActiveRunState, event: string, data: Record<string, unknown>) {
  const rec: RunEventRecord = { event, data };
  run.events.push(rec);
  for (const listener of run.listeners) {
    listener(rec);
  }
}

export function getRunState(runId: string): ActiveRunState | undefined {
  return RUNS.get(runId);
}

export function getWorkflowRunHistory(workflowId: string): RunRecord[] {
  const list: RunRecord[] = [];
  for (const state of RUNS.values()) {
    if (state.record.workflow_id === workflowId) {
      list.push(state.record);
    }
  }
  return list.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function resolveRunDecision(runId: string, approved: boolean): boolean {
  const run = RUNS.get(runId);
  if (!run || !run.pendingDecisionResolver) return false;
  const resolver = run.pendingDecisionResolver;
  run.pendingDecisionResolver = null;
  run.record.status = 'running';
  resolver(approved);
  return true;
}

export function startRealGeminiRun(
  wf: ServerWorkflow,
  message: string,
  options?: RunOptions
): RunRecord {
  const runId = crypto.randomBytes(6).toString('hex');
  const record: RunRecord = {
    id: runId,
    workflow_id: wf.id,
    message,
    status: 'running',
    created_at: new Date().toISOString(),
    output: null,
  };

  const runState: ActiveRunState = {
    record,
    events: [],
    listeners: new Set(),
    pendingDecisionResolver: null,
  };
  RUNS.set(runId, runState);

  void executeAgentLoop(runState, wf, message, options);
  return record;
}

function mapSchemaType(t?: Type): string {
  switch (t) {
    case Type.NUMBER:
      return 'number';
    case Type.INTEGER:
      return 'integer';
    case Type.BOOLEAN:
      return 'boolean';
    case Type.ARRAY:
      return 'array';
    case Type.OBJECT:
      return 'object';
    default:
      return 'string';
  }
}

function declarationToOpenAiTool(decl: FunctionDeclaration) {
  const props: Record<string, unknown> = {};
  const rawProps = decl.parameters?.properties ?? {};
  for (const [k, v] of Object.entries(rawProps)) {
    const schemaObj: Record<string, unknown> = {
      type: mapSchemaType(v.type),
    };
    if (v.description) schemaObj.description = v.description;
    if (v.type === Type.ARRAY && v.items) {
      schemaObj.items = { type: mapSchemaType(v.items.type) };
    }
    props[k] = schemaObj;
  }

  return {
    type: 'function',
    function: {
      name: decl.name,
      description: decl.description ?? '',
      parameters: {
        type: 'object',
        properties: props,
        required: decl.parameters?.required ?? [],
      },
    },
  };
}

async function runToolBatchWithHitl(
  run: ActiveRunState,
  normalizedCalls: Array<{ id: string; name: string; args: Record<string, unknown> }>,
  toolByName: Map<string, CompiledTool>
): Promise<Array<{ id: string; name: string; content: string }>> {
  for (const tc of normalizedCalls) {
    pushEvent(run, 'tool_call', {
      id: tc.id,
      name: tc.name,
      args: tc.args,
    });
  }

  const sensitiveCalls = normalizedCalls.filter((tc) => {
    const compiled = toolByName.get(tc.name);
    return Boolean(compiled?.isWrite && compiled?.requiresHumanReview);
  });

  let approved = true;
  if (sensitiveCalls.length > 0) {
    pushEvent(run, 'node_start', { node: 'validation' });
    run.record.status = 'waiting_approval';
    pushEvent(run, 'interrupt', {
      type: 'human_review',
      tool_calls: sensitiveCalls,
    });

    approved = await new Promise<boolean>((resolve) => {
      run.pendingDecisionResolver = resolve;
    });
  }

  const results: Array<{ id: string; name: string; content: string }> = [];

  if (!approved) {
    for (const tc of normalizedCalls) {
      const content = `Action '${tc.name}' refusée par l'utilisateur.`;
      pushEvent(run, 'tool_result', {
        tool_call_id: tc.id,
        name: tc.name,
        content,
      });
      results.push({ id: tc.id, name: tc.name, content });
    }
    return results;
  }

  pushEvent(run, 'node_start', { node: 'outils' });

  for (const tc of normalizedCalls) {
    const compiled = toolByName.get(tc.name);
    let resultText: string;
    if (!compiled) {
      resultText = `Erreur : outil '${tc.name}' non autorisé ou introuvable.`;
    } else {
      try {
        resultText = await compiled.execute(tc.args);
      } catch (toolErr) {
        resultText = `Erreur : ${toolErr instanceof Error ? toolErr.message : String(toolErr)}`;
      }
    }

    pushEvent(run, 'tool_result', {
      tool_call_id: tc.id,
      name: tc.name,
      content: resultText,
    });
    results.push({ id: tc.id, name: tc.name, content: resultText });
  }

  return results;
}

async function executeNvidiaNimLoop(
  run: ActiveRunState,
  modelId: string,
  systemPrompt: string,
  temperature: number,
  maxIterations: number,
  priorTurns: ConversationTurn[],
  userMessage: string,
  compiledTools: CompiledTool[],
  toolByName: Map<string, CompiledTool>
): Promise<string> {
  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Clé NVIDIA_API_KEY manquante. Ajoutez NVIDIA_API_KEY dans Settings > Secrets.'
    );
  }

  const openAiTools = compiledTools.map((t) => declarationToOpenAiTool(t.declaration));
  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: systemPrompt },
    ...priorTurns.map((t) => ({ role: t.role, content: t.content })),
    { role: 'user', content: userMessage },
  ];

  let finalAnswer = '';

  for (let iter = 0; iter < maxIterations; iter += 1) {
    pushEvent(run, 'node_start', { node: 'modele' });

    const payload: Record<string, unknown> = {
      model: modelId,
      messages,
      temperature,
      max_tokens: 4096,
    };
    if (openAiTools.length > 0) {
      payload.tools = openAiTools;
      payload.tool_choice = 'auto';
    }

    const data = await withBackoffRetry(async () => {
      const resp = await fetch(NVIDIA_NIM_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });

      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        throw new Error(`NVIDIA NIM HTTP ${resp.status}: ${text || resp.statusText}`);
      }
      return (await resp.json()) as {
        choices?: Array<{
          message?: {
            role?: string;
            content?: string | null;
            tool_calls?: Array<{
              id?: string;
              type?: string;
              function: { name: string; arguments: string };
            }>;
          };
        }>;
      };
    });

    const msg = data.choices?.[0]?.message;
    if (!msg) {
      throw new Error('Réponse vide renvoyée par NVIDIA NIM.');
    }

    const toolCalls = msg.tool_calls;
    if (!toolCalls || toolCalls.length === 0) {
      messages.push({
        role: 'assistant',
        content: msg.content ?? '',
      });
      finalAnswer = (msg.content ?? '').trim() || 'Traitement terminé.';
      pushEvent(run, 'message', { content: finalAnswer });
      break;
    }

    const normalizedCalls = toolCalls.map((tc, idx) => {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>;
      } catch {
        parsedArgs = {};
      }
      const callId =
        tc.id || `tc_${iter}_${idx}_${crypto.randomBytes(3).toString('hex')}`;
      return {
        id: callId,
        name: tc.function.name,
        args: parsedArgs,
        rawArguments: tc.function.arguments || '{}',
      };
    });

    messages.push({
      role: 'assistant',
      content: msg.content ?? '',
      tool_calls: normalizedCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: {
          name: tc.name,
          arguments: tc.rawArguments,
        },
      })),
    });

    const results = await runToolBatchWithHitl(run, normalizedCalls, toolByName);
    for (const r of results) {
      messages.push({
        role: 'tool',
        tool_call_id: r.id,
        name: r.name,
        content: r.content,
      });
    }
  }

  return finalAnswer;
}

async function executeAgentLoop(
  run: ActiveRunState,
  wf: ServerWorkflow,
  userMessage: string,
  options?: RunOptions
): Promise<void> {
  try {
    const agentNode = wf.nodes.find((n) => n.type === 'agent');
    if (!agentNode) {
      throw new Error('Aucun bloc Agent dans le workflow.');
    }

    const requestedModel = String(
      agentNode.data?.model ?? 'nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b'
    ).trim();
    if (requestedModel.startsWith('ollama:')) {
      throw new Error(
        `Le modèle '${requestedModel}' nécessite votre backend Python FastAPI local avec Ollama. Choisissez un modèle Gemini ou NVIDIA NIM pour le moteur intégré.`
      );
    }

    const baseSystemPrompt = String(
      agentNode.data?.system_prompt ?? 'Tu es un assistant utile.'
    );
    const allowOffTopic = Boolean(options?.allowOffTopic);
    const maxIterations = Math.min(
      50,
      Math.max(1, Number(agentNode.data?.max_iterations ?? 12))
    );
    const temperature = Number(agentNode.data?.temperature ?? 0);
    const memoryEnabled = agentNode.data?.memory !== false;
    const threadKey = options?.threadId ? `${wf.id}:${options.threadId}` : null;

    let priorTurns: ConversationTurn[] = [];
    if (memoryEnabled) {
      const serverStored = threadKey ? THREAD_HISTORY.get(threadKey) : undefined;
      if (serverStored && serverStored.length > 0) {
        priorTurns = serverStored.slice(-MAX_THREAD_TURNS);
      } else if (Array.isArray(options?.history) && options.history.length > 0) {
        priorTurns = options.history
          .filter(
            (m): m is ConversationTurn =>
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.content === 'string' &&
              m.content.trim().length > 0
          )
          .slice(-MAX_THREAD_TURNS);
      }
    }

    const saveThreadTurn = (answer: string) => {
      if (!memoryEnabled || !threadKey) return;
      if (answer.trimStart().startsWith('[HORS_CONTEXTE]')) return;
      const updated: ConversationTurn[] = [
        ...priorTurns,
        { role: 'user' as const, content: userMessage },
        { role: 'assistant' as const, content: answer },
      ].slice(-MAX_THREAD_TURNS);
      THREAD_HISTORY.set(threadKey, updated);
    };

    const linkedToolIds = new Set(
      wf.edges
        .filter((e) => e.target === agentNode.id && e.targetHandle === 'tools')
        .map((e) => e.source)
    );

    const compiledTools: CompiledTool[] = [];
    for (const node of wf.nodes) {
      if (!linkedToolIds.has(node.id)) continue;
      if (node.type === 'excel_tool') {
        compiledTools.push(...buildExcelTools(node.data as unknown as ExcelConfig));
      } else if (node.type === 'fs_tool') {
        compiledTools.push(...buildFsTools(node.data as unknown as FsConfig));
      }
    }

    const toolByName = new Map<string, CompiledTool>(
      compiledTools.map((t) => [t.declaration.name!, t])
    );

    const systemPrompt = buildScopedSystemPrompt(
      baseSystemPrompt,
      wf,
      compiledTools,
      allowOffTopic
    );

    // Route NVIDIA NIM models (nvidia:<model>) directly to NVIDIA NIM endpoint
    if (requestedModel.startsWith('nvidia:')) {
      const nvidiaModelId = requestedModel.slice('nvidia:'.length).trim();
      const finalAnswer = await executeNvidiaNimLoop(
        run,
        nvidiaModelId || 'nvidia/nemotron-3.5-super-vl-120b-a12b',
        systemPrompt,
        temperature,
        maxIterations,
        priorTurns,
        userMessage,
        compiledTools,
        toolByName
      );
      saveThreadTurn(finalAnswer);
      run.record.status = 'completed';
      run.record.output = finalAnswer;
      pushEvent(run, 'end', { status: 'completed', output: finalAnswer });
      return;
    }

    const modelName =
      requestedModel === 'gemini-2.0-flash' ? 'gemini-4-hydrogen' : requestedModel;

    const ai = getGeminiClient();
    const contents: Content[] = [
      ...priorTurns.map((t) => ({
        role: t.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: t.content }],
      })),
      { role: 'user', parts: [{ text: userMessage }] },
    ];

    let finalAnswer = '';

    for (let iter = 0; iter < maxIterations; iter += 1) {
      pushEvent(run, 'node_start', { node: 'modele' });

      const config: Record<string, unknown> = {
        systemInstruction: systemPrompt,
      };

      if (!GEMINI_4_MODELS.has(modelName)) {
        config.temperature = temperature;
      }

      if (compiledTools.length > 0) {
        config.tools = [
          {
            functionDeclarations: compiledTools.map((t) => t.declaration),
          },
        ];
      }

      const response = await withBackoffRetry(() =>
        ai.models.generateContent({
          model: modelName,
          contents,
          config,
        })
      );

      const modelContent = response.candidates?.[0]?.content;
      const functionCalls = response.functionCalls;

      if (modelContent) {
        contents.push(modelContent);
      }

      if (!functionCalls || functionCalls.length === 0) {
        finalAnswer = (response.text ?? '').trim() || 'Traitement terminé.';
        pushEvent(run, 'message', { content: finalAnswer });
        break;
      }

      const normalizedCalls = functionCalls.map((fc, idx) => ({
        id: fc.id || `tc_${iter}_${idx}_${crypto.randomBytes(3).toString('hex')}`,
        name: fc.name ?? 'unknown_tool',
        args: (fc.args ?? {}) as Record<string, unknown>,
      }));

      const results = await runToolBatchWithHitl(run, normalizedCalls, toolByName);
      const responseParts: Part[] = results.map((r) => ({
        functionResponse: {
          id: r.id,
          name: r.name,
          response: { result: r.content },
        },
      }));

      contents.push({ role: 'user', parts: responseParts });
    }

    saveThreadTurn(finalAnswer);
    run.record.status = 'completed';
    run.record.output = finalAnswer;
    pushEvent(run, 'end', { status: 'completed', output: finalAnswer });
  } catch (err) {
    const errMsg = formatAgentException(err);
    run.record.status = 'error';
    run.record.output = errMsg;
    pushEvent(run, 'end', { status: 'error', error: errMsg });
  }
}
