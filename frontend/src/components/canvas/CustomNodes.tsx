import { Handle, Position, type NodeProps, type NodeTypes } from '@xyflow/react';
import {
  Cpu,
  FileOutput,
  FileSpreadsheet,
  FolderOpen,
  MessageSquareText,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import type {
  AgentNodeData,
  ExcelToolNodeData,
  FsToolNodeData,
  InputNodeData,
  OutputNodeData,
} from '../../types/workflow';
import { NodeFrame } from './NodeFrame';

const handleClass =
  '!w-3 !h-3 !bg-white !border-2 !border-zinc-900 hover:!border-emerald-500 hover:!bg-emerald-500';

const toolHandleClass =
  '!w-3 !h-3 !bg-emerald-500 !border-2 !border-white shadow-xs';

export function InputNode({ id, data, selected }: NodeProps) {
  const cfg = data as InputNodeData;
  const visualFlowStage = useWorkflowStore((s) => s.visualFlowStage);
  const isSending = visualFlowStage === 'input_to_agent';

  return (
    <div className="relative">
      <NodeFrame
        id={id}
        title="Entrée"
        subtitle="Message utilisateur"
        icon={<MessageSquareText className="w-4 h-4" />}
        iconToneClass="bg-zinc-100 text-zinc-800 border border-zinc-200/80"
        selected={selected}
        liveState={isSending ? 'active' : 'idle'}
        liveLabel={isSending ? 'Transmission vers Agent…' : undefined}
        widthClass="w-[224px]"
      >
        <p className="text-[11.5px] text-zinc-600 line-clamp-2 leading-relaxed">
          {cfg.welcome_message?.trim() || 'Démarre la conversation'}
        </p>
      </NodeFrame>

      <Handle
        type="source"
        position={Position.Right}
        className={handleClass}
        style={{ top: '50%' }}
        title="Relier à l'Agent"
      />
    </div>
  );
}

export function AgentNode({ id, data, selected }: NodeProps) {
  const cfg = data as AgentNodeData;
  const visualFlowStage = useWorkflowStore((s) => s.visualFlowStage);

  let liveState: 'idle' | 'active' | 'waiting' = 'idle';
  let liveLabel: string | undefined;

  if (visualFlowStage === 'waiting_approval') {
    liveState = 'waiting';
    liveLabel = 'Pause · Approbation requise';
  } else if (visualFlowStage === 'agent_thinking') {
    liveState = 'active';
    liveLabel = 'Réflexion LLM…';
  } else if (
    visualFlowStage === 'tool_excel_call' ||
    visualFlowStage === 'tool_fs_call'
  ) {
    liveState = 'active';
    liveLabel = 'Appel outil en cours…';
  } else if (
    visualFlowStage === 'tool_excel_return' ||
    visualFlowStage === 'tool_fs_return'
  ) {
    liveState = 'active';
    liveLabel = 'Analyse du résultat…';
  } else if (visualFlowStage === 'agent_to_output') {
    liveState = 'active';
    liveLabel = 'Rédaction réponse…';
  }

  return (
    <div className="relative">
      <Handle
        type="target"
        position={Position.Left}
        className={handleClass}
        style={{ top: '50%' }}
        title="Depuis l'Entrée"
      />

      <NodeFrame
        id={id}
        title="Agent IA"
        subtitle={cfg.model || 'Modèle non défini'}
        emphasis="core"
        icon={<Cpu className="w-4 h-4" />}
        iconToneClass="bg-zinc-950 text-white"
        selected={selected}
        liveState={liveState}
        liveLabel={liveLabel}
        widthClass="w-[274px]"
      >
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2 font-mono text-[11px] tabular-nums">
            <div className="px-2.5 py-1 rounded-lg bg-white border border-zinc-200/80 text-zinc-700">
              temp {Number(cfg.temperature ?? 0).toFixed(1)}
            </div>
            <div className="px-2.5 py-1 rounded-lg bg-white border border-zinc-200/80 text-zinc-700">
              max {cfg.max_iterations ?? 10} étapes
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-0.5">
            <span>{cfg.memory !== false ? 'Mémoire active' : 'Sans mémoire'}</span>
            <span className="font-mono text-[10.5px] text-emerald-700 font-medium">
              Outils ↓
            </span>
          </div>
        </div>
      </NodeFrame>

      <Handle
        type="source"
        position={Position.Right}
        className={handleClass}
        style={{ top: '50%' }}
        title="Vers la Sortie"
      />

      {/* Critical required target handle id="tools" */}
      <Handle
        id="tools"
        type="target"
        position={Position.Bottom}
        className={toolHandleClass}
        style={{ left: '50%' }}
        title="Connectez vos outils (Excel, Fichiers) ici"
      />
    </div>
  );
}

export function ExcelToolNode({ id, data, selected }: NodeProps) {
  const cfg = data as ExcelToolNodeData;
  const visualFlowStage = useWorkflowStore((s) => s.visualFlowStage);
  const visualToolName = useWorkflowStore((s) => s.visualToolName);
  const approvalMode = useWorkflowStore((s) => s.approvalMode);

  const isCalling = visualFlowStage === 'tool_excel_call';
  const isReturning = visualFlowStage === 'tool_excel_return';
  const isRunning = isCalling || isReturning;

  return (
    <div className="relative">
      <Handle
        type="source"
        position={Position.Top}
        className={toolHandleClass}
        style={{ left: '50%' }}
        title="Relier à Outils sur l'Agent"
      />

      <NodeFrame
        id={id}
        title="Excel"
        subtitle={cfg.root ? `${cfg.root}/` : 'Dossier requis'}
        icon={<FileSpreadsheet className="w-4 h-4" />}
        iconToneClass="bg-emerald-50 text-emerald-700 border border-emerald-200/80"
        selected={selected}
        liveState={isRunning ? 'active' : 'idle'}
        liveLabel={
          isCalling
            ? visualToolName || 'Traitement Excel…'
            : isReturning
              ? 'Données retournées'
              : undefined
        }
        widthClass="w-[224px]"
      >
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-zinc-700 font-medium">
            {cfg.allow_write ? 'Lecture + Écriture' : 'Lecture seule'}
          </span>
          {approvalMode === 'turbo' ? (
            <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-medium text-emerald-700">
              <Zap className="w-3 h-3" />
              Turbo
            </span>
          ) : approvalMode === 'all' ? (
            <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-medium text-amber-700">
              <ShieldAlert className="w-3 h-3" />
              HITL L+É
            </span>
          ) : cfg.human_review ? (
            <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-medium text-amber-700">
              <ShieldCheck className="w-3 h-3" />
              HITL
            </span>
          ) : (
            <span className="font-mono text-[10.5px] text-zinc-500">Auto</span>
          )}
        </div>
      </NodeFrame>
    </div>
  );
}

export function FsToolNode({ id, data, selected }: NodeProps) {
  const cfg = data as FsToolNodeData;
  const visualFlowStage = useWorkflowStore((s) => s.visualFlowStage);
  const visualToolName = useWorkflowStore((s) => s.visualToolName);
  const approvalMode = useWorkflowStore((s) => s.approvalMode);

  const isCalling = visualFlowStage === 'tool_fs_call';
  const isReturning = visualFlowStage === 'tool_fs_return';
  const isRunning = isCalling || isReturning;

  return (
    <div className="relative">
      <Handle
        type="source"
        position={Position.Top}
        className={toolHandleClass}
        style={{ left: '50%' }}
        title="Relier à Outils sur l'Agent"
      />

      <NodeFrame
        id={id}
        title="Fichiers"
        subtitle={cfg.root ? `${cfg.root}/` : 'Dossier requis'}
        icon={<FolderOpen className="w-4 h-4" />}
        iconToneClass="bg-amber-50 text-amber-800 border border-amber-200/80"
        selected={selected}
        liveState={isRunning ? 'active' : 'idle'}
        liveLabel={
          isCalling
            ? visualToolName || 'Accès fichiers…'
            : isReturning
              ? 'Résultat retourné'
              : undefined
        }
        widthClass="w-[224px]"
      >
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-zinc-700 font-medium">
            {cfg.allow_write ? 'Lecture + Écriture' : 'Lecture seule'}
          </span>
          {approvalMode === 'turbo' ? (
            <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-medium text-emerald-700">
              <Zap className="w-3 h-3" />
              Turbo
            </span>
          ) : approvalMode === 'all' ? (
            <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-medium text-amber-700">
              <ShieldAlert className="w-3 h-3" />
              HITL L+É
            </span>
          ) : cfg.human_review ? (
            <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-medium text-amber-700">
              <ShieldCheck className="w-3 h-3" />
              HITL
            </span>
          ) : (
            <span className="font-mono text-[10.5px] text-zinc-500">Auto</span>
          )}
        </div>
      </NodeFrame>
    </div>
  );
}

export function OutputNode({ id, data, selected }: NodeProps) {
  const cfg = data as OutputNodeData;
  const visualFlowStage = useWorkflowStore((s) => s.visualFlowStage);
  const runStatus = useWorkflowStore((s) => s.runStatus);

  const isReceiving = visualFlowStage === 'agent_to_output';
  const isDone = !isReceiving && runStatus === 'completed';

  return (
    <div className="relative">
      <Handle
        type="target"
        position={Position.Left}
        className={handleClass}
        style={{ top: '50%' }}
        title="Depuis l'Agent"
      />

      <NodeFrame
        id={id}
        title="Sortie"
        subtitle={cfg.format === 'text' ? 'Texte brut' : 'Markdown structuré'}
        icon={<FileOutput className="w-4 h-4" />}
        iconToneClass="bg-zinc-100 text-zinc-700 border border-zinc-200/80"
        selected={selected}
        liveState={isReceiving ? 'active' : 'idle'}
        liveLabel={
          isReceiving
            ? 'Réception de la réponse…'
            : isDone
              ? 'Réponse prête'
              : undefined
        }
        widthClass="w-[210px]"
      />
    </div>
  );
}

export const nodeTypes: NodeTypes = {
  input: InputNode,
  agent: AgentNode,
  excel_tool: ExcelToolNode,
  fs_tool: FsToolNode,
  output: OutputNode,
};
