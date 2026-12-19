import {
  addEdge,
  type Connection,
  type EdgeChangeset,
  type NodeChangeset,
} from '@xyflow/react';
import { create } from 'zustand';
import {
  ApiError,
  BUILTIN_API_BASE,
  getDefaultApiBaseUrl,
  getRunHistory,
  getWorkflow,
  listWorkflows,
  listWorkspaceFiles,
  persistApiBaseUrl,
  resetWorkspaceFiles,
  saveWorkflow,
  sendRunDecision,
  startRun,
  subscribeRunEvents,
  validateWorkflow,
  validateWorkflowLocally,
  type WorkspaceFileItem,
} from '../api/agentflowApi';
import { createDefaultNodeData, DEMO_WORKFLOW } from '../data/demoWorkflow';
import type {
  ActiveGraphNode,
  AgentFlowEdge,
  AgentFlowNode,
  AgentNodeData,
  ApprovalMode,
  BlockNodeData,
  BlockType,
  ConnectionState,
  ConversationMessage,
  InterruptPayload,
  RunHistoryItem,
  RunStatus,
  TraceEvent,
  ValidationErrorItem,
  VisualFlowStage,
  WorkflowPayload,
  WorkflowSummary,
} from '../types/workflow';

function makeId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function payloadToFlow(wf: WorkflowPayload): {
  nodes: AgentFlowNode[];
  edges: AgentFlowEdge[];
} {
  const nodes: AgentFlowNode[] = wf.nodes.map((n) => ({
    id: n.id,
    type: n.type,
    position: { x: n.position.x, y: n.position.y },
    data: { ...createDefaultNodeData(n.type), ...(n.data ?? {}) } as BlockNodeData,
  }));

  const edges: AgentFlowEdge[] = wf.edges.map((e, idx) => ({
    id: `e-${e.source}-${e.target}-${e.targetHandle ?? 'default'}-${idx}`,
    source: e.source,
    target: e.target,
    targetHandle: e.targetHandle ?? undefined,
    type: 'default',
  }));

  return { nodes, edges };
}

function flowToPayload(
  id: string,
  name: string,
  nodes: AgentFlowNode[],
  edges: AgentFlowEdge[]
): WorkflowPayload {
  return {
    id,
    name,
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.type as BlockType,
      position: {
        x: Math.round(n.position.x),
        y: Math.round(n.position.y),
      },
      data: n.data,
    })),
    edges: edges.map((e) => {
      const edge: { source: string; target: string; targetHandle?: string } = {
        source: e.source,
        target: e.target,
      };
      if (e.targetHandle) {
        edge.targetHandle = e.targetHandle;
      }
      return edge;
    }),
  };
}

let activeEventSourceCleanup: (() => void) | null = null;

interface VisualStepItem {
  stage: VisualFlowStage;
  toolName: string | null;
  minMs: number;
  hold?: boolean;
}

let visualQueue: VisualStepItem[] = [];
let visualTimer: number | null = null;
let visualHolding = false;

export interface ToastNotice {
  type: 'success' | 'error' | 'info';
  message: string;
}

interface WorkflowStoreState {
  apiBaseUrl: string;
  connectionState: ConnectionState;
  workflows: WorkflowSummary[];
  workspaceFiles: WorkspaceFileItem[];

  workflowId: string;
  workflowName: string;
  nodes: AgentFlowNode[];
  edges: AgentFlowEdge[];
  isDirty: boolean;

  selectedNodeId: string | null;
  leftPanelOpen: boolean;
  rightPanel: 'inspector' | 'chat' | null;
  chatTab: 'live' | 'history';

  validationErrors: ValidationErrorItem[];
  validationStatus: 'idle' | 'valid' | 'invalid';
  isValidating: boolean;
  isSaving: boolean;

  runStatus: RunStatus;
  activeRunId: string | null;
  activeGraphNode: ActiveGraphNode;
  activeToolName: string | null;
  visualFlowStage: VisualFlowStage;
  visualToolName: string | null;
  threadId: string;
  conversationHistory: ConversationMessage[];
  currentRunStartIndex: number;
  allowOffTopic: boolean;
  approvalMode: ApprovalMode;
  lastUserPrompt: string | null;
  traceEvents: TraceEvent[];
  pendingInterrupt: InterruptPayload | null;
  finalOutput: string | null;
  runError: string | null;
  isSubmittingDecision: boolean;

  runHistory: RunHistoryItem[];
  isLoadingHistory: boolean;

  notice: ToastNotice | null;

  // Backend & workspace
  setApiBaseUrl: (url: string) => Promise<void>;
  checkBackendAndLoad: () => Promise<void>;
  refreshWorkflows: () => Promise<void>;
  refreshWorkspaceFiles: () => Promise<void>;
  resetWorkspace: () => Promise<void>;
  loadWorkflowById: (id: string) => Promise<void>;
  createNewWorkflow: () => void;
  loadDemoWorkflow: () => void;

  // Canvas
  setWorkflowName: (name: string) => void;
  onNodesChange: (changes: NodeChangeset<AgentFlowNode>) => void;
  onEdgesChange: (changes: EdgeChangeset<AgentFlowEdge>) => void;
  onConnect: (connection: Connection) => void;
  addNodeAtPosition: (type: BlockType, position: { x: number; y: number }) => void;
  updateNodeData: (nodeId: string, patch: Partial<BlockNodeData>) => void;
  deleteNode: (nodeId: string) => void;

  // UI
  selectNode: (nodeId: string | null) => void;
  setLeftPanelOpen: (open: boolean) => void;
  toggleLeftPanel: () => void;
  setRightPanel: (panel: 'inspector' | 'chat' | null) => void;
  toggleChatPanel: () => void;
  setChatTab: (tab: 'live' | 'history') => void;
  clearNotice: () => void;
  showNotice: (notice: ToastNotice) => void;

  // Persistence & Validation
  serializeWorkflow: () => WorkflowPayload;
  saveCurrentWorkflow: () => Promise<boolean>;
  validateCurrentWorkflow: () => Promise<boolean>;
  importWorkflowJson: (jsonText: string) => boolean;
  exportWorkflowJson: () => string;

  // Real LLM Execution, SSE, HITL, History
  runWorkflow: (message: string) => Promise<void>;
  toggleAllowOffTopic: () => void;
  setApprovalMode: (mode: ApprovalMode) => void;
  allowOffTopicAndRetry: () => Promise<void>;
  submitDecision: (approved: boolean) => Promise<void>;
  stopActiveRun: () => void;
  clearTrace: () => void;
  fetchHistory: () => Promise<void>;
}

export function getConnectionError(
  nodes: AgentFlowNode[],
  edges: AgentFlowEdge[],
  connection: {
    source?: string | null;
    target?: string | null;
    targetHandle?: string | null;
  }
): string | null {
  const { source, target, targetHandle } = connection;
  if (!source || !target) return 'Connexion incomplète.';
  if (source === target) {
    return 'Un bloc ne peut pas être relié à lui-même.';
  }

  const sourceNode = nodes.find((n) => n.id === source);
  const targetNode = nodes.find((n) => n.id === target);
  if (!sourceNode || !targetNode) return 'Bloc source ou cible introuvable.';

  const srcType = sourceNode.type;
  const tgtType = targetNode.type;

  const isTool = (t?: string) => t === 'excel_tool' || t === 'fs_tool';

  if (srcType === 'input') {
    if (tgtType !== 'agent') {
      return "Un bloc Entrée ne peut être relié qu'à l'Agent IA (jamais directement à la Sortie ou à un outil).";
    }
    if (targetHandle === 'tools') {
      return "Le bloc Entrée doit être relié à l'entrée gauche de l'Agent IA, pas à sa poignée Outils.";
    }
  } else if (srcType === 'agent') {
    if (tgtType !== 'output') {
      return "La sortie de l'Agent IA ne peut être reliée qu'à un bloc Sortie.";
    }
  } else if (isTool(srcType)) {
    if (tgtType !== 'agent') {
      return "Un bloc Outil (Excel / Fichiers) doit être relié uniquement à la poignée Outils de l'Agent IA.";
    }
    if (targetHandle && targetHandle !== 'tools') {
      return "Branchez cet outil sur la poignée Outils (en bas de l'Agent IA).";
    }
  } else if (srcType === 'output') {
    return 'Un bloc Sortie est terminal et ne peut pas avoir de lien sortant.';
  }

  // Verify DAG (acyclic): check if target can already reach source
  const visited = new Set<string>();
  const stack = [target];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === source) {
      return 'Boucle interdite : le graphe visuel doit rester acyclique (DAG).';
    }
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const e of edges) {
      if (e.source === cur) stack.push(e.target);
    }
  }

  return null;
}

const initialFlow = payloadToFlow(DEMO_WORKFLOW);

export const useWorkflowStore = create<WorkflowStoreState>((set, get) => ({
  apiBaseUrl: getDefaultApiBaseUrl(),
  connectionState: 'checking',
  workflows: [],
  workspaceFiles: [],

  workflowId: DEMO_WORKFLOW.id,
  workflowName: DEMO_WORKFLOW.name,
  nodes: initialFlow.nodes,
  edges: initialFlow.edges,
  isDirty: false,

  selectedNodeId: null,
  leftPanelOpen: typeof window !== 'undefined' ? window.innerWidth >= 900 : true,
  rightPanel: typeof window !== 'undefined' ? (window.innerWidth >= 900 ? 'chat' : null) : 'chat',
  chatTab: 'live',

  validationErrors: [],
  validationStatus: 'idle',
  isValidating: false,
  isSaving: false,

  runStatus: 'idle',
  activeRunId: null,
  activeGraphNode: null,
  activeToolName: null,
  visualFlowStage: 'idle',
  visualToolName: null,
  threadId: makeId('thread'),
  conversationHistory: [],
  currentRunStartIndex: 0,
  allowOffTopic: false,
  approvalMode: 'write',
  lastUserPrompt: null,
  traceEvents: [],
  pendingInterrupt: null,
  finalOutput: null,
  runError: null,
  isSubmittingDecision: false,

  runHistory: [],
  isLoadingHistory: false,

  notice: null,

  showNotice: (notice) => set({ notice }),
  clearNotice: () => set({ notice: null }),
  setLeftPanelOpen: (open) => set({ leftPanelOpen: open }),
  toggleLeftPanel: () => set((state) => ({ leftPanelOpen: !state.leftPanelOpen })),
  toggleAllowOffTopic: () =>
    set((state) => ({ allowOffTopic: !state.allowOffTopic })),
  setApprovalMode: (mode) => set({ approvalMode: mode }),
  allowOffTopicAndRetry: async () => {
    const lastPrompt = get().lastUserPrompt;
    set({ allowOffTopic: true });
    if (lastPrompt) {
      await get().runWorkflow(lastPrompt);
    }
  },

  setApiBaseUrl: async (url) => {
    const normalized = persistApiBaseUrl(url);
    set({ apiBaseUrl: normalized, connectionState: 'checking' });
    await get().checkBackendAndLoad();
  },

  checkBackendAndLoad: async () => {
    let { apiBaseUrl } = get();
    set({ connectionState: 'checking' });

    try {
      const summaries = await listWorkflows(apiBaseUrl);
      set({ workflows: summaries, connectionState: 'connected' });
      void get().refreshWorkspaceFiles();
      if (summaries.length > 0) {
        const preferred =
          summaries.find((w) => w.id === 'wf-notes') ?? summaries[0];
        await get().loadWorkflowById(preferred.id);
      } else {
        get().loadDemoWorkflow();
      }
      return;
    } catch {
      // If previously saved URL was localhost:8000 and is unreachable, auto-switch to built-in /api real Gemini server
      if (apiBaseUrl !== BUILTIN_API_BASE) {
        try {
          const summaries = await listWorkflows(BUILTIN_API_BASE);
          apiBaseUrl = persistApiBaseUrl(BUILTIN_API_BASE);
          set({
            apiBaseUrl,
            workflows: summaries,
            connectionState: 'connected',
          });
          void get().refreshWorkspaceFiles();
          if (summaries.length > 0) {
            const preferred =
              summaries.find((w) => w.id === 'wf-notes') ?? summaries[0];
            await get().loadWorkflowById(preferred.id);
          }
          return;
        } catch {
          // Both unreachable
        }
      }
      set({ connectionState: 'offline' });
    }
  },

  refreshWorkflows: async () => {
    const { apiBaseUrl } = get();
    try {
      const summaries = await listWorkflows(apiBaseUrl);
      set({ workflows: summaries, connectionState: 'connected' });
    } catch {
      set({ connectionState: 'offline' });
    }
  },

  refreshWorkspaceFiles: async () => {
    const { apiBaseUrl } = get();
    try {
      const res = await listWorkspaceFiles(apiBaseUrl);
      set({ workspaceFiles: res.files });
    } catch {
      // Optional endpoint (built-in engine only)
    }
  },

  resetWorkspace: async () => {
    const { apiBaseUrl } = get();
    try {
      const res = await resetWorkspaceFiles(apiBaseUrl);
      set({
        workspaceFiles: res.files,
        notice: {
          type: 'success',
          message: 'Dossier workspace réinitialisé avec notes_M2GL.xlsx.',
        },
      });
    } catch {
      set({
        notice: {
          type: 'error',
          message: 'Impossible de réinitialiser le dossier workspace.',
        },
      });
    }
  },

  loadWorkflowById: async (id) => {
    const { apiBaseUrl } = get();
    get().stopActiveRun();
    try {
      const wf = await getWorkflow(apiBaseUrl, id);
      const { nodes, edges } = payloadToFlow(wf);
      set({
        workflowId: wf.id,
        workflowName: wf.name,
        nodes,
        edges,
        isDirty: false,
        selectedNodeId: null,
        validationErrors: [],
        validationStatus: 'idle',
        traceEvents: [],
        conversationHistory: [],
        threadId: makeId('thread'),
        currentRunStartIndex: 0,
        finalOutput: null,
        pendingInterrupt: null,
        runStatus: 'idle',
        activeGraphNode: null,
        activeToolName: null,
        visualFlowStage: 'idle',
        visualToolName: null,
        runError: null,
        connectionState: 'connected',
      });
      await get().fetchHistory();
    } catch (err) {
      set({
        notice: {
          type: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Impossible de charger le workflow.',
        },
      });
    }
  },

  createNewWorkflow: () => {
    get().stopActiveRun();
    const newId = `wf-${Math.random().toString(36).slice(2, 8)}`;
    const starter: WorkflowPayload = {
      id: newId,
      name: 'Nouveau workflow',
      nodes: [
        {
          id: 'in',
          type: 'input',
          position: { x: 60, y: 170 },
          data: createDefaultNodeData('input'),
        },
        {
          id: 'agent',
          type: 'agent',
          position: { x: 350, y: 130 },
          data: createDefaultNodeData('agent'),
        },
        {
          id: 'out',
          type: 'output',
          position: { x: 700, y: 170 },
          data: createDefaultNodeData('output'),
        },
      ],
      edges: [
        { source: 'in', target: 'agent' },
        { source: 'agent', target: 'out' },
      ],
    };
    const { nodes, edges } = payloadToFlow(starter);
    set({
      workflowId: starter.id,
      workflowName: starter.name,
      nodes,
      edges,
      isDirty: true,
      selectedNodeId: null,
      validationErrors: [],
      validationStatus: 'idle',
      traceEvents: [],
      finalOutput: null,
      pendingInterrupt: null,
      runHistory: [],
      runStatus: 'idle',
      runError: null,
      notice: {
        type: 'info',
        message: 'Nouveau workflow prêt. Cliquez sur Sauvegarder pour créer le fichier.',
      },
    });
  },

  loadDemoWorkflow: () => {
    get().stopActiveRun();
    const { nodes, edges } = payloadToFlow(DEMO_WORKFLOW);
    set({
      workflowId: DEMO_WORKFLOW.id,
      workflowName: DEMO_WORKFLOW.name,
      nodes,
      edges,
      isDirty: false,
      selectedNodeId: null,
      validationErrors: [],
      validationStatus: 'idle',
      traceEvents: [],
      finalOutput: null,
      pendingInterrupt: null,
      runStatus: 'idle',
      activeGraphNode: null,
      activeToolName: null,
      runError: null,
    });
  },

  setWorkflowName: (name) => set({ workflowName: name, isDirty: true }),

  onNodesChange: (changes) => {
    const list = changes.toArray();
    set((state) => ({
      nodes: changes.applyTo(state.nodes),
      isDirty:
        state.isDirty ||
        list.some((c) => c.type === 'position' || c.type === 'remove'),
    }));
  },

  onEdgesChange: (changes) => {
    const list = changes.toArray();
    set((state) => ({
      edges: changes.applyTo(state.edges),
      isDirty: state.isDirty || list.some((c) => c.type === 'remove'),
    }));
  },

  onConnect: (connection) => {
    set((state) => {
      const sourceNode = state.nodes.find((n) => n.id === connection.source);
      const targetNode = state.nodes.find((n) => n.id === connection.target);

      const normalizedConnection: Connection = {
        ...connection,
        targetHandle:
          connection.targetHandle ??
          (targetNode?.type === 'agent' &&
          (sourceNode?.type === 'excel_tool' || sourceNode?.type === 'fs_tool')
            ? 'tools'
            : null),
      };

      const err = getConnectionError(state.nodes, state.edges, normalizedConnection);
      if (err) {
        return {
          notice: { type: 'error', message: err },
        };
      }

      const exists = state.edges.some(
        (e) =>
          e.source === normalizedConnection.source &&
          e.target === normalizedConnection.target &&
          (e.targetHandle ?? null) === (normalizedConnection.targetHandle ?? null)
      );
      if (exists) return state;

      return {
        edges: addEdge(
          {
            ...normalizedConnection,
            type: 'default',
          },
          state.edges
        ),
        isDirty: true,
        validationStatus: 'idle',
      };
    });
  },

  addNodeAtPosition: (type, position) => {
    const existingNodes = get().nodes;
    if (
      (type === 'input' || type === 'agent' || type === 'output') &&
      existingNodes.some((n) => n.type === type)
    ) {
      const label =
        type === 'input' ? 'Entrée' : type === 'agent' ? 'Agent IA' : 'Sortie';
      set({
        notice: {
          type: 'error',
          message: `Un seul bloc ${label} est autorisé dans un workflow.`,
        },
      });
      return;
    }

    const idPrefix =
      type === 'excel_tool'
        ? 'excel'
        : type === 'fs_tool'
          ? 'fs'
          : type === 'input'
            ? 'in'
            : type === 'output'
              ? 'out'
              : 'agent';
    const existingIds = new Set(get().nodes.map((n) => n.id));
    let newId = idPrefix;
    let counter = 2;
    while (existingIds.has(newId)) {
      newId = `${idPrefix}_${counter}`;
      counter += 1;
    }

    const newNode: AgentFlowNode = {
      id: newId,
      type,
      position,
      data: createDefaultNodeData(type),
    };

    set((state) => ({
      nodes: [...state.nodes, newNode],
      selectedNodeId: newId,
      rightPanel: 'inspector',
      isDirty: true,
      validationStatus: 'idle',
    }));
  },

  updateNodeData: (nodeId, patch) => {
    set((state) => ({
      nodes: state.nodes.map((n) =>
        n.id === nodeId
          ? { ...n, data: { ...n.data, ...patch } as BlockNodeData }
          : n
      ),
      isDirty: true,
      validationStatus: 'idle',
    }));
  },

  deleteNode: (nodeId) => {
    set((state) => ({
      nodes: state.nodes.filter((n) => n.id !== nodeId),
      edges: state.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
      selectedNodeId: state.selectedNodeId === nodeId ? null : state.selectedNodeId,
      validationErrors: state.validationErrors.filter((e) => e.node_id !== nodeId),
      isDirty: true,
    }));
  },

  selectNode: (nodeId) => {
    set((state) => ({
      selectedNodeId: nodeId,
      rightPanel: nodeId
        ? 'inspector'
        : state.rightPanel === 'inspector'
          ? null
          : state.rightPanel,
    }));
  },

  setRightPanel: (panel) => set({ rightPanel: panel }),

  toggleChatPanel: () => {
    set((state) => ({
      rightPanel: state.rightPanel === 'chat' ? null : 'chat',
    }));
  },

  setChatTab: (tab) => {
    set({ chatTab: tab });
    if (tab === 'history') {
      void get().fetchHistory();
    }
  },

  serializeWorkflow: () => {
    const { workflowId, workflowName, nodes, edges } = get();
    return flowToPayload(workflowId, workflowName.trim() || 'Sans titre', nodes, edges);
  },

  saveCurrentWorkflow: async () => {
    const { apiBaseUrl, workflowId, serializeWorkflow } = get();
    const payload = serializeWorkflow();
    set({ isSaving: true });
    try {
      await saveWorkflow(apiBaseUrl, workflowId, payload);
      set({
        isSaving: false,
        isDirty: false,
        connectionState: 'connected',
        notice: {
          type: 'success',
          message: `Fichier ${payload.id}.json sauvegardé.`,
        },
      });
      await get().refreshWorkflows();
      return true;
    } catch (err) {
      set({
        isSaving: false,
        connectionState: err instanceof ApiError ? 'connected' : 'offline',
        notice: {
          type: 'error',
          message:
            err instanceof Error
              ? err.message
              : `Impossible de joindre le backend (${apiBaseUrl}).`,
        },
      });
      return false;
    }
  },

  validateCurrentWorkflow: async () => {
    const { apiBaseUrl, workflowId, serializeWorkflow } = get();
    const payload = serializeWorkflow();
    set({ isValidating: true });
    try {
      const result = await validateWorkflow(apiBaseUrl, workflowId, payload);
      set({
        isValidating: false,
        connectionState: 'connected',
        validationErrors: result.errors,
        validationStatus: result.valid ? 'valid' : 'invalid',
        notice: result.valid
          ? { type: 'success', message: 'Workflow valide et prêt.' }
          : {
              type: 'error',
              message: `${result.errors.length} point${result.errors.length > 1 ? 's' : ''} à corriger.`,
            },
      });
      return result.valid;
    } catch (err) {
      if (err instanceof ApiError) {
        set({
          isValidating: false,
          notice: { type: 'error', message: err.message },
        });
        return false;
      }
      const localResult = validateWorkflowLocally(payload);
      set({
        isValidating: false,
        connectionState: 'offline',
        validationErrors: localResult.errors,
        validationStatus: localResult.valid ? 'valid' : 'invalid',
        notice: localResult.valid
          ? { type: 'success', message: 'Structure du workflow valide.' }
          : {
              type: 'error',
              message: `${localResult.errors.length} point${localResult.errors.length > 1 ? 's' : ''} à corriger.`,
            },
      });
      return localResult.valid;
    }
  },

  importWorkflowJson: (jsonText) => {
    try {
      const parsed = JSON.parse(jsonText) as Partial<WorkflowPayload>;
      if (
        !parsed ||
        typeof parsed.id !== 'string' ||
        typeof parsed.name !== 'string' ||
        !Array.isArray(parsed.nodes) ||
        !Array.isArray(parsed.edges)
      ) {
        set({
          notice: {
            type: 'error',
            message: 'JSON invalide : champs id, name, nodes et edges requis.',
          },
        });
        return false;
      }
      const validTypes = new Set<string>([
        'input',
        'agent',
        'excel_tool',
        'fs_tool',
        'output',
      ]);
      for (const n of parsed.nodes) {
        if (!validTypes.has(n.type)) {
          set({
            notice: {
              type: 'error',
              message: `Type de bloc inconnu : "${String(n.type)}".`,
            },
          });
          return false;
        }
      }
      get().stopActiveRun();
      const { nodes, edges } = payloadToFlow(parsed as WorkflowPayload);
      set({
        workflowId: parsed.id,
        workflowName: parsed.name,
        nodes,
        edges,
        isDirty: true,
        selectedNodeId: null,
        validationErrors: [],
        validationStatus: 'idle',
        traceEvents: [],
        finalOutput: null,
        pendingInterrupt: null,
        runStatus: 'idle',
        runError: null,
        notice: {
          type: 'success',
          message: `« ${parsed.name} » importé.`,
        },
      });
      return true;
    } catch {
      set({
        notice: {
          type: 'error',
          message: 'Impossible de lire le fichier JSON.',
        },
      });
      return false;
    }
  },

  exportWorkflowJson: () => {
    return JSON.stringify(get().serializeWorkflow(), null, 2);
  },

  stopActiveRun: () => {
    if (activeEventSourceCleanup) {
      activeEventSourceCleanup();
      activeEventSourceCleanup = null;
    }
    if (visualTimer !== null) {
      window.clearTimeout(visualTimer);
      visualTimer = null;
    }
    visualQueue = [];
    visualHolding = false;
    set({
      activeGraphNode: null,
      activeToolName: null,
      visualFlowStage: 'idle',
      visualToolName: null,
      pendingInterrupt: null,
      runStatus:
        get().runStatus === 'running' || get().runStatus === 'waiting_approval'
          ? 'idle'
          : get().runStatus,
    });
  },

  clearTrace: () => {
    get().stopActiveRun();
    set({
      traceEvents: [],
      conversationHistory: [],
      threadId: makeId('thread'),
      currentRunStartIndex: 0,
      finalOutput: null,
      runError: null,
      activeRunId: null,
      runStatus: 'idle',
      activeGraphNode: null,
      activeToolName: null,
      visualFlowStage: 'idle',
      visualToolName: null,
      pendingInterrupt: null,
    });
  },

  runWorkflow: async (message) => {
    const trimmed = message.trim();
    if (!trimmed) return;

    const resetVisualPipeline = () => {
      if (visualTimer !== null) {
        window.clearTimeout(visualTimer);
        visualTimer = null;
      }
      visualQueue = [];
      visualHolding = false;
    };

    const advanceVisualQueue = () => {
      visualTimer = null;
      if (visualQueue.length === 0) {
        visualHolding = false;
        return;
      }
      const next = visualQueue.shift()!;
      set({
        visualFlowStage: next.stage,
        visualToolName: next.toolName,
      });

      if (next.hold) {
        if (visualQueue.length > 0) {
          visualHolding = false;
          visualTimer = window.setTimeout(advanceVisualQueue, Math.max(120, next.minMs));
        } else {
          visualHolding = true;
        }
        return;
      }

      visualHolding = false;
      visualTimer = window.setTimeout(advanceVisualQueue, next.minMs);
    };

    const enqueueVisualStep = (step: VisualStepItem) => {
      visualQueue.push(step);
      if (visualTimer === null && (visualHolding || visualQueue.length === 1)) {
        visualHolding = false;
        advanceVisualQueue();
      }
    };

    get().stopActiveRun();
    resetVisualPipeline();

    const {
      apiBaseUrl,
      workflowId,
      serializeWorkflow,
      nodes,
      threadId,
      conversationHistory,
      allowOffTopic,
      approvalMode,
      traceEvents: existingTrace,
    } = get();
    const payload = serializeWorkflow();
    const agentNode = nodes.find((n) => n.type === 'agent');
    const memoryEnabled = (agentNode?.data as AgentNodeData | undefined)?.memory !== false;
    const baseTrace = memoryEnabled ? existingTrace : [];
    const runStartIndex = baseTrace.length;

    set({
      rightPanel: 'chat',
      chatTab: 'live',
      runStatus: 'running',
      activeRunId: null,
      activeGraphNode: 'modele',
      activeToolName: null,
      pendingInterrupt: null,
      finalOutput: null,
      runError: null,
      lastUserPrompt: trimmed,
      currentRunStartIndex: runStartIndex,
      traceEvents: [
        ...baseTrace,
        {
          id: makeId('ev'),
          timestamp: nowTimeLabel(),
          kind: 'user_prompt',
          content: trimmed,
        },
      ],
    });

    // Step 1: Visible current pulse Entrée -> Agent IA, then hold on Agent thinking
    enqueueVisualStep({ stage: 'input_to_agent', toolName: null, minMs: 700 });
    enqueueVisualStep({ stage: 'agent_thinking', toolName: null, minMs: 320, hold: true });

    try {
      await saveWorkflow(apiBaseUrl, workflowId, payload);
      set({ isDirty: false, connectionState: 'connected' });
      void get().refreshWorkflows();

      const { run_id } = await startRun(apiBaseUrl, workflowId, trimmed, {
        threadId: memoryEnabled ? threadId : undefined,
        history: memoryEnabled ? conversationHistory : undefined,
        allowOffTopic,
        approvalMode,
      });
      set({
        activeRunId: run_id,
        validationErrors: [],
        validationStatus: 'valid',
      });

      let latestOutputText = '';

      activeEventSourceCleanup = subscribeRunEvents(apiBaseUrl, run_id, {
        onNodeStart: ({ node }) => {
          const mappedNode: ActiveGraphNode =
            node === 'modele' || node === 'validation' || node === 'outils'
              ? node
              : null;
          if (node === 'modele') {
            enqueueVisualStep({
              stage: 'agent_thinking',
              toolName: null,
              minMs: 320,
              hold: true,
            });
          }
          set((state) => ({
            activeGraphNode: mappedNode,
            activeToolName: node === 'outils' ? state.activeToolName : null,
            traceEvents: [
              ...state.traceEvents,
              {
                id: makeId('ev'),
                timestamp: nowTimeLabel(),
                kind: 'node_start',
                node,
              },
            ],
          }));
        },
        onToolCall: (toolCall) => {
          const isFs = toolCall.name.startsWith('fs_');
          enqueueVisualStep({
            stage: isFs ? 'tool_fs_call' : 'tool_excel_call',
            toolName: toolCall.name,
            minMs: 750,
          });
          set((state) => ({
            activeToolName: toolCall.name,
            traceEvents: [
              ...state.traceEvents,
              {
                id: makeId('ev'),
                timestamp: nowTimeLabel(),
                kind: 'tool_call',
                toolCall,
              },
            ],
          }));
        },
        onToolResult: (toolResult) => {
          const isFs = toolResult.name.startsWith('fs_');
          enqueueVisualStep({
            stage: isFs ? 'tool_fs_return' : 'tool_excel_return',
            toolName: toolResult.name,
            minMs: 680,
          });
          set((state) => ({
            traceEvents: [
              ...state.traceEvents,
              {
                id: makeId('ev'),
                timestamp: nowTimeLabel(),
                kind: 'tool_result',
                toolResult,
              },
            ],
          }));
          void get().refreshWorkspaceFiles();
        },
        onInterrupt: (interrupt) => {
          enqueueVisualStep({
            stage: 'waiting_approval',
            toolName: interrupt.tool_calls[0]?.name ?? null,
            minMs: 0,
            hold: true,
          });
          set((state) => ({
            runStatus: 'waiting_approval',
            activeGraphNode: 'validation',
            pendingInterrupt: interrupt,
            traceEvents: [
              ...state.traceEvents,
              {
                id: makeId('ev'),
                timestamp: nowTimeLabel(),
                kind: 'interrupt',
                interrupt,
              },
            ],
          }));
        },
        onMessage: ({ content }) => {
          latestOutputText = content;
          set((state) => ({
            finalOutput: content,
            traceEvents: [
              ...state.traceEvents,
              {
                id: makeId('ev'),
                timestamp: nowTimeLabel(),
                kind: 'message',
                content,
              },
            ],
          }));
        },
        onEnd: ({ status, output, error }) => {
          activeEventSourceCleanup = null;
          const finalText = output ?? latestOutputText;

          if (status === 'error') {
            resetVisualPipeline();
            set({ visualFlowStage: 'idle', visualToolName: null });
          } else {
            // Visible pulse Agent IA -> Sortie, then cleanly stop to 'idle'
            enqueueVisualStep({ stage: 'agent_to_output', toolName: null, minMs: 1250 });
            enqueueVisualStep({ stage: 'idle', toolName: null, minMs: 0, hold: true });
          }

          set((state) => ({
            runStatus: status === 'error' ? 'error' : 'completed',
            activeGraphNode: null,
            activeToolName: null,
            pendingInterrupt: null,
            finalOutput: finalText || state.finalOutput,
            runError: error ?? null,
            conversationHistory:
              status !== 'error' &&
              memoryEnabled &&
              finalText &&
              !finalText.trimStart().startsWith('[HORS_CONTEXTE]')
                ? [
                    ...state.conversationHistory,
                    { role: 'user' as const, content: trimmed },
                    { role: 'assistant' as const, content: finalText },
                  ].slice(-20)
                : state.conversationHistory,
            traceEvents: [
              ...state.traceEvents,
              {
                id: makeId('ev'),
                timestamp: nowTimeLabel(),
                kind: 'end',
                status,
                output,
                error,
              },
            ],
          }));
          void get().fetchHistory();
          void get().refreshWorkspaceFiles();
        },
        onConnectionError: () => {
          activeEventSourceCleanup = null;
          resetVisualPipeline();
          set((state) => ({
            runStatus: 'error',
            activeGraphNode: null,
            activeToolName: null,
            visualFlowStage: 'idle',
            visualToolName: null,
            runError: 'Flux SSE interrompu avec le serveur.',
            traceEvents: [
              ...state.traceEvents,
              {
                id: makeId('ev'),
                timestamp: nowTimeLabel(),
                kind: 'end',
                status: 'error',
                error: 'Flux SSE interrompu.',
              },
            ],
          }));
        },
      });
    } catch (err) {
      resetVisualPipeline();
      if (err instanceof ApiError) {
        const detailObj = err.detail as { errors?: ValidationErrorItem[] } | null;
        const errors = Array.isArray(detailObj?.errors) ? detailObj.errors : [];
        set({
          runStatus: 'error',
          activeGraphNode: null,
          visualFlowStage: 'idle',
          visualToolName: null,
          validationErrors: errors.length > 0 ? errors : get().validationErrors,
          validationStatus: errors.length > 0 ? 'invalid' : get().validationStatus,
          runError:
            errors.length > 0
              ? `Validation requise : ${errors.map((e) => e.message).join(' · ')}`
              : err.message,
        });
      } else {
        set({
          connectionState: 'offline',
          runStatus: 'error',
          activeGraphNode: null,
          visualFlowStage: 'idle',
          visualToolName: null,
          runError: `Impossible de contacter le backend sur ${apiBaseUrl}.`,
        });
      }
    }
  },

  submitDecision: async (approved) => {
    const { apiBaseUrl, activeRunId } = get();
    if (!activeRunId) return;

    set({ isSubmittingDecision: true });
    try {
      await sendRunDecision(apiBaseUrl, activeRunId, approved);
      set((state) => ({
        isSubmittingDecision: false,
        pendingInterrupt: null,
        runStatus: 'running',
        traceEvents: [
          ...state.traceEvents,
          {
            id: makeId('ev'),
            timestamp: nowTimeLabel(),
            kind: 'decision',
            approved,
          },
        ],
      }));
    } catch (err) {
      set({
        isSubmittingDecision: false,
        notice: {
          type: 'error',
          message:
            err instanceof Error
              ? err.message
              : "Impossible d'envoyer la décision.",
        },
      });
    }
  },

  fetchHistory: async () => {
    const { apiBaseUrl, workflowId } = get();
    set({ isLoadingHistory: true });
    try {
      const history = await getRunHistory(apiBaseUrl, workflowId);
      set({ runHistory: history, isLoadingHistory: false, connectionState: 'connected' });
    } catch {
      set({ isLoadingHistory: false });
    }
  },
}));
