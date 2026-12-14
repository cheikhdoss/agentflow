import { Handle, Position, type NodeProps, type NodeTypes } from '@xyflow/react';
import {
  Cpu,
  FileOutput,
  FileSpreadsheet,
  FolderOpen,
  MessageSquareText,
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
  '!w-3 !h-3 !bg-white !border-2 !border-neutral-400 hover:!border-neutral-900';

const toolHandleClass =
  '!w-3 !h-3 !bg-neutral-900 !border-2 !border-white shadow-xs';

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
        iconToneClass="bg-sky-50 text-sky-700"
        selected={selected}
        liveState={isSending ? 'active' : 'idle'}
        liveLabel={isSending ? 'Envoi vers l’Agent…' : undefined}
        widthClass="w-[216px]"
      >
        <p className="text-[12px] text-neutral-500 line-clamp-2 leading-relaxed">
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
    liveLabel = 'En attente de validation';
  } else if (visualFlowStage === 'agent_thinking') {
    liveState = 'active';
    liveLabel = 'Réflexion en cours…';
  } else if (
    visualFlowStage === 'tool_excel_call' ||
    visualFlowStage === 'tool_fs_call'
  ) {
    liveState = 'active';
    liveLabel = 'Appel d’un outil…';
  } else if (
    visualFlowStage === 'tool_excel_return' ||
    visualFlowStage === 'tool_fs_return'
  ) {
    liveState = 'active';
    liveLabel = 'Réception des données…';
  } else if (visualFlowStage === 'agent_to_output') {
    liveState = 'active';
    liveLabel = 'Envoi de la réponse…';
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
        icon={<Cpu className="w-4 h-4" />}
        iconToneClass="bg-neutral-900 text-white"
        selected={selected}
        liveState={liveState}
        liveLabel={liveLabel}
        widthClass="w-[264px]"
      >
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-[11.5px] text-neutral-500 font-mono tabular-nums">
            <span>temp {Number(cfg.temperature ?? 0).toFixed(1)}</span>
            <span aria-hidden="true">·</span>
            <span>{cfg.max_iterations ?? 10} étapes max</span>
          </div>
          <div className="flex justify-center pt-1">
            <span className="text-[11px] font-medium text-neutral-400">
              Outils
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
        subtitle={cfg.root ? `Dossier ${cfg.root}` : 'Dossier requis'}
        icon={<FileSpreadsheet className="w-4 h-4" />}
        iconToneClass="bg-emerald-50 text-emerald-700"
        selected={selected}
        liveState={isRunning ? 'active' : 'idle'}
        liveLabel={
          isCalling
            ? visualToolName || 'Lecture Excel…'
            : isReturning
              ? 'Résultat envoyé à l’Agent'
              : undefined
        }
        widthClass="w-[216px]"
      >
        <div className="flex items-center gap-2 text-[11.5px] text-neutral-500">
          <span>{cfg.allow_write ? 'Écriture' : 'Lecture seule'}</span>
          <span aria-hidden="true">·</span>
          <span>{cfg.human_review ? 'Validation' : 'Auto'}</span>
        </div>
      </NodeFrame>
    </div>
  );
}

export function FsToolNode({ id, data, selected }: NodeProps) {
  const cfg = data as FsToolNodeData;
  const visualFlowStage = useWorkflowStore((s) => s.visualFlowStage);
  const visualToolName = useWorkflowStore((s) => s.visualToolName);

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
        subtitle={cfg.root ? `Dossier ${cfg.root}` : 'Dossier requis'}
        icon={<FolderOpen className="w-4 h-4" />}
        iconToneClass="bg-amber-50 text-amber-700"
        selected={selected}
        liveState={isRunning ? 'active' : 'idle'}
        liveLabel={
          isCalling
            ? visualToolName || 'Lecture fichiers…'
            : isReturning
              ? 'Résultat envoyé à l’Agent'
              : undefined
        }
        widthClass="w-[216px]"
      >
        <div className="flex items-center gap-2 text-[11.5px] text-neutral-500">
          <span>{cfg.allow_write ? 'Écriture' : 'Lecture seule'}</span>
          <span aria-hidden="true">·</span>
          <span>{cfg.human_review ? 'Validation' : 'Auto'}</span>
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
        subtitle={cfg.format === 'text' ? 'Texte brut' : 'Format Markdown'}
        icon={<FileOutput className="w-4 h-4" />}
        iconToneClass="bg-neutral-100 text-neutral-700"
        selected={selected}
        liveState={isReceiving ? 'active' : 'idle'}
        liveLabel={
          isReceiving
            ? 'Réception de la réponse…'
            : isDone
              ? 'Réponse prête'
              : undefined
        }
        widthClass="w-[204px]"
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
