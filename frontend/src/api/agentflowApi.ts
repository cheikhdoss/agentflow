import type {
  AgentNodeData,
  ApprovalMode,
  ExcelToolNodeData,
  FsToolNodeData,
  InterruptPayload,
  RunHistoryItem,
  RunStartResponse,
  ToolCallPayload,
  ToolResultPayload,
  ValidationErrorItem,
  ValidationResult,
  WorkflowPayload,
  WorkflowSummary,
} from '../types/workflow';

export interface WorkspaceFileItem {
  name: string;
  relativePath: string;
  type: 'file' | 'directory';
  size: number;
  updatedAt: string;
}

export const BUILTIN_API_BASE = '/api';
export const FASTAPI_LOCAL_URL = 'http://localhost:8000';

const ENV_API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ||
  FASTAPI_LOCAL_URL;

export function getDefaultApiBaseUrl(): string {
  try {
    const saved = window.localStorage.getItem('agentflow_api_base_url');
    if (saved && saved.trim()) {
      return saved.trim().replace(/\/+$/, '');
    }
  } catch {
    // Ignore storage failures
  }
  return ENV_API_BASE_URL;
}

export function persistApiBaseUrl(url: string): string {
  const normalized = url.trim().replace(/\/+$/, '') || BUILTIN_API_BASE;
  try {
    window.localStorage.setItem('agentflow_api_base_url', normalized);
  } catch {
    // Ignore storage failures
  }
  return normalized;
}

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

async function requestJson<T>(
  baseUrl: string,
  path: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = await response.text().catch(() => null);
    }
    const detail =
      payload && typeof payload === 'object' && 'detail' in payload
        ? (payload as { detail: unknown }).detail
        : payload;
    const message =
      typeof detail === 'string'
        ? detail
        : `Erreur HTTP ${response.status} sur ${path}`;
    throw new ApiError(message, response.status, detail);
  }

  return (await response.json()) as T;
}

export async function listWorkflows(baseUrl: string): Promise<WorkflowSummary[]> {
  return requestJson<WorkflowSummary[]>(baseUrl, '/workflows');
}

export async function getWorkflow(baseUrl: string, id: string): Promise<WorkflowPayload> {
  return requestJson<WorkflowPayload>(baseUrl, `/workflows/${encodeURIComponent(id)}`);
}

export async function saveWorkflow(
  baseUrl: string,
  id: string,
  workflow: WorkflowPayload
): Promise<WorkflowPayload> {
  return requestJson<WorkflowPayload>(baseUrl, `/workflows/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(workflow),
  });
}

export async function validateWorkflow(
  baseUrl: string,
  id: string,
  workflow?: WorkflowPayload
): Promise<ValidationResult> {
  return requestJson<ValidationResult>(
    baseUrl,
    `/workflows/${encodeURIComponent(id)}/validate`,
    {
      method: 'POST',
      body: workflow ? JSON.stringify(workflow) : undefined,
    }
  );
}

export async function startRun(
  baseUrl: string,
  workflowId: string,
  message: string,
  options?: {
    threadId?: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    allowOffTopic?: boolean;
    approvalMode?: ApprovalMode;
  }
): Promise<RunStartResponse> {
  const body: Record<string, unknown> = {
    message,
    allow_off_topic: Boolean(options?.allowOffTopic),
    approval_mode: options?.approvalMode ?? 'write',
  };
  if (options?.threadId) {
    body.thread_id = options.threadId;
    if (options.history && options.history.length > 0) {
      body.history = options.history;
    }
  }
  return requestJson<RunStartResponse>(
    baseUrl,
    `/workflows/${encodeURIComponent(workflowId)}/runs`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
}

export async function sendRunDecision(
  baseUrl: string,
  runId: string,
  approved: boolean
): Promise<{ run_id: string; approved: boolean }> {
  return requestJson<{ run_id: string; approved: boolean }>(
    baseUrl,
    `/runs/${encodeURIComponent(runId)}/decision`,
    {
      method: 'POST',
      body: JSON.stringify({ approved }),
    }
  );
}

export async function getRunHistory(
  baseUrl: string,
  workflowId: string
): Promise<RunHistoryItem[]> {
  return requestJson<RunHistoryItem[]>(
    baseUrl,
    `/workflows/${encodeURIComponent(workflowId)}/runs`
  );
}

export async function listWorkspaceFiles(
  baseUrl: string
): Promise<{ root: string; files: WorkspaceFileItem[] }> {
  return requestJson<{ root: string; files: WorkspaceFileItem[] }>(
    baseUrl,
    '/workspace'
  );
}

export async function resetWorkspaceFiles(
  baseUrl: string
): Promise<{ root: string; files: WorkspaceFileItem[] }> {
  return requestJson<{ root: string; files: WorkspaceFileItem[] }>(
    baseUrl,
    '/workspace/reset',
    { method: 'POST' }
  );
}

export async function uploadWorkspaceFile(
  baseUrl: string,
  file: File
): Promise<{ root: string; files: WorkspaceFileItem[] }> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const content_base64 = window.btoa(binary);
  return requestJson<{ root: string; files: WorkspaceFileItem[] }>(
    baseUrl,
    '/workspace/upload',
    {
      method: 'POST',
      body: JSON.stringify({ filename: file.name, content_base64 }),
    }
  );
}

export interface WorkspaceExcelSheet {
  name: string;
  rows: Array<Array<string | number | boolean | null>>;
  truncated: boolean;
}

export type WorkspacePreview =
  | {
      path: string;
      name: string;
      kind: 'excel';
      sheets: WorkspaceExcelSheet[];
    }
  | {
      path: string;
      name: string;
      kind: 'csv';
      rows: Array<Array<string>>;
      truncated: boolean;
    }
  | {
      path: string;
      name: string;
      kind: 'pdf';
      pageCount: number;
      content: string;
      truncated: boolean;
    }
  | {
      path: string;
      name: string;
      kind: 'text';
      content: string;
      truncated: boolean;
    };

export async function previewWorkspaceFile(
  baseUrl: string,
  relativePath: string
): Promise<WorkspacePreview> {
  return requestJson<WorkspacePreview>(
    baseUrl,
    `/workspace/preview?path=${encodeURIComponent(relativePath)}`
  );
}

export function getWorkspaceDownloadUrl(
  baseUrl: string,
  relativePath: string
): string {
  return `${baseUrl}/workspace/download?path=${encodeURIComponent(relativePath)}`;
}

export function getWorkspaceRawUrl(
  baseUrl: string,
  relativePath: string
): string {
  return `${baseUrl}/workspace/raw?path=${encodeURIComponent(relativePath)}`;
}

export async function deleteWorkspaceFile(
  baseUrl: string,
  relativePath: string
): Promise<{ root: string; files: WorkspaceFileItem[] }> {
  return requestJson<{ root: string; files: WorkspaceFileItem[] }>(
    baseUrl,
    `/workspace/file?path=${encodeURIComponent(relativePath)}`,
    { method: 'DELETE' }
  );
}

export interface RunEventHandlers {
  onNodeStart: (data: { node: string }) => void;
  onToolCall: (data: ToolCallPayload) => void;
  onToolResult: (data: ToolResultPayload) => void;
  onInterrupt: (data: InterruptPayload) => void;
  onMessage: (data: { content: string }) => void;
  onEnd: (data: { status: string; output?: string; error?: string }) => void;
  onConnectionError: () => void;
}

export function subscribeRunEvents(
  baseUrl: string,
  runId: string,
  handlers: RunEventHandlers
): () => void {
  const url = `${baseUrl}/runs/${encodeURIComponent(runId)}/events`;
  const source = new EventSource(url);
  let closed = false;

  const parse = <T,>(raw: string): T | null => {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  };

  source.addEventListener('node_start', (ev) => {
    const parsed = parse<{ node: string }>((ev as MessageEvent).data);
    if (parsed) handlers.onNodeStart(parsed);
  });

  source.addEventListener('tool_call', (ev) => {
    const parsed = parse<ToolCallPayload>((ev as MessageEvent).data);
    if (parsed) handlers.onToolCall(parsed);
  });

  source.addEventListener('tool_result', (ev) => {
    const parsed = parse<ToolResultPayload>((ev as MessageEvent).data);
    if (parsed) handlers.onToolResult(parsed);
  });

  source.addEventListener('interrupt', (ev) => {
    const parsed = parse<InterruptPayload>((ev as MessageEvent).data);
    if (parsed) handlers.onInterrupt(parsed);
  });

  source.addEventListener('message', (ev) => {
    const parsed = parse<{ content: string }>((ev as MessageEvent).data);
    if (parsed) handlers.onMessage(parsed);
  });

  source.addEventListener('end', (ev) => {
    const parsed = parse<{ status: string; output?: string; error?: string }>(
      (ev as MessageEvent).data
    );
    closed = true;
    source.close();
    if (parsed) handlers.onEnd(parsed);
  });

  source.onerror = () => {
    if (!closed) {
      closed = true;
      source.close();
      handlers.onConnectionError();
    }
  };

  return () => {
    closed = true;
    source.close();
  };
}

export function validateWorkflowLocally(wf: WorkflowPayload): ValidationResult {
  const errors: ValidationErrorItem[] = [];
  const agents = wf.nodes.filter((n) => n.type === 'agent');

  if (agents.length === 0) {
    errors.push({
      node_id: 'global',
      message: 'Aucun bloc Agent dans le workflow.',
    });
    return { valid: false, errors };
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
  const agentData = agent.data as AgentNodeData;
  if (!agentData.model || !agentData.model.trim()) {
    errors.push({
      node_id: agent.id,
      message: "Aucun modèle sélectionné sur l'Agent.",
    });
  }

  const toolTargets = new Set(
    wf.edges
      .filter((e) => e.target === agent.id && e.targetHandle === 'tools')
      .map((e) => e.source)
  );

  for (const node of wf.nodes) {
    if (node.type === 'excel_tool' || node.type === 'fs_tool') {
      if (!toolTargets.has(node.id)) {
        errors.push({
          node_id: node.id,
          message: "Outil non relié à la poignée 'tools' de l'Agent.",
        });
      }
      const rootVal = (node.data as ExcelToolNodeData | FsToolNodeData).root;
      if (!rootVal || !rootVal.trim()) {
        errors.push({
          node_id: node.id,
          message: 'Dossier racine requis.',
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

  return { valid: errors.length === 0, errors };
}
