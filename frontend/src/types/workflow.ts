import type { Edge, Node } from '@xyflow/react';

export type BlockType = 'input' | 'agent' | 'excel_tool' | 'fs_tool' | 'output';

export interface InputNodeData extends Record<string, unknown> {
  welcome_message: string;
}

export interface AgentNodeData extends Record<string, unknown> {
  model: string;
  temperature: number;
  system_prompt: string;
  max_iterations: number;
  memory: boolean;
}

export interface ExcelToolNodeData extends Record<string, unknown> {
  root: string;
  allow_write: boolean;
  human_review: boolean;
}

export interface FsToolNodeData extends Record<string, unknown> {
  root: string;
  extensions: string[];
  allow_write: boolean;
  allow_delete: boolean;
  human_review: boolean;
}

export interface OutputNodeData extends Record<string, unknown> {
  format: 'markdown' | 'text';
}

export type BlockNodeData =
  | InputNodeData
  | AgentNodeData
  | ExcelToolNodeData
  | FsToolNodeData
  | OutputNodeData;

export type AgentFlowNode = Node<BlockNodeData, BlockType>;
export type AgentFlowEdge = Edge;

export interface WorkflowNodePayload {
  id: string;
  type: BlockType;
  position: { x: number; y: number };
  data: BlockNodeData;
}

export interface WorkflowEdgePayload {
  source: string;
  target: string;
  targetHandle?: string | null;
}

export interface WorkflowPayload {
  id: string;
  name: string;
  nodes: WorkflowNodePayload[];
  edges: WorkflowEdgePayload[];
}

export interface WorkflowSummary {
  id: string;
  name: string;
  updated_at: string;
}

export interface ValidationErrorItem {
  node_id: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationErrorItem[];
}

export interface RunStartResponse {
  run_id: string;
  status: string;
}

export interface RunHistoryItem {
  id: string;
  workflow_id: string;
  message: string;
  status: 'running' | 'waiting_approval' | 'completed' | 'error' | string;
  created_at: string;
  output: string | null;
}

export type ActiveGraphNode = 'modele' | 'validation' | 'outils' | null;

export type VisualFlowStage =
  | 'idle'
  | 'input_to_agent'
  | 'agent_thinking'
  | 'tool_excel_call'
  | 'tool_excel_return'
  | 'tool_fs_call'
  | 'tool_fs_return'
  | 'waiting_approval'
  | 'agent_to_output';

export interface ConversationMessage {
  role: 'user' | 'assistant';
  content: string;
}

export type ApprovalMode = 'turbo' | 'write' | 'all';

export interface ToolCallPayload {
  id: string;
  name: string;
  args: Record<string, unknown>;
  operation?: 'read' | 'write';
}

export interface ToolResultPayload {
  tool_call_id: string;
  name: string;
  content: string;
}

export interface InterruptPayload {
  type: 'human_review' | string;
  mode?: ApprovalMode;
  tool_calls: ToolCallPayload[];
}

export type TraceEvent =
  | {
      id: string;
      timestamp: string;
      kind: 'user_prompt';
      content: string;
    }
  | {
      id: string;
      timestamp: string;
      kind: 'node_start';
      node: 'modele' | 'validation' | 'outils' | string;
    }
  | {
      id: string;
      timestamp: string;
      kind: 'tool_call';
      toolCall: ToolCallPayload;
    }
  | {
      id: string;
      timestamp: string;
      kind: 'tool_result';
      toolResult: ToolResultPayload;
    }
  | {
      id: string;
      timestamp: string;
      kind: 'interrupt';
      interrupt: InterruptPayload;
    }
  | {
      id: string;
      timestamp: string;
      kind: 'decision';
      approved: boolean;
    }
  | {
      id: string;
      timestamp: string;
      kind: 'message';
      content: string;
    }
  | {
      id: string;
      timestamp: string;
      kind: 'end';
      status: 'completed' | 'error' | string;
      output?: string;
      error?: string;
    };

export type RunStatus = 'idle' | 'running' | 'waiting_approval' | 'completed' | 'error';

export type ConnectionState = 'checking' | 'connected' | 'offline';
