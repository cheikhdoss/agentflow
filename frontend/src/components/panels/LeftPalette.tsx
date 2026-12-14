import type { DragEvent } from 'react';
import {
  Cpu,
  FileJson,
  FileOutput,
  FileSpreadsheet,
  FolderOpen,
  MessageSquareText,
  Plus,
  Server,
} from 'lucide-react';
import { BUILTIN_API_BASE } from '../../api/agentflowApi';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import type { BlockType } from '../../types/workflow';

interface LeftPaletteProps {
  onOpenApiSettings: () => void;
}

const SIMPLE_BLOCKS: Array<{
  type: BlockType;
  label: string;
  hint: string;
  tone: string;
}> = [
  {
    type: 'input',
    label: 'Entrée',
    hint: 'Message de départ',
    tone: 'bg-sky-50 text-sky-700',
  },
  {
    type: 'agent',
    label: 'Agent IA',
    hint: 'NVIDIA NIM · Gemini',
    tone: 'bg-neutral-900 text-white',
  },
  {
    type: 'excel_tool',
    label: 'Excel',
    hint: 'Classeurs .xlsx',
    tone: 'bg-emerald-50 text-emerald-700',
  },
  {
    type: 'fs_tool',
    label: 'Fichiers',
    hint: 'Dossiers & classement',
    tone: 'bg-amber-50 text-amber-700',
  },
  {
    type: 'output',
    label: 'Sortie',
    hint: 'Réponse finale',
    tone: 'bg-neutral-100 text-neutral-700',
  },
];

function renderBlockIcon(type: BlockType) {
  switch (type) {
    case 'input':
      return <MessageSquareText className="w-4 h-4" />;
    case 'agent':
      return <Cpu className="w-4 h-4" />;
    case 'excel_tool':
      return <FileSpreadsheet className="w-4 h-4" />;
    case 'fs_tool':
      return <FolderOpen className="w-4 h-4" />;
    case 'output':
      return <FileOutput className="w-4 h-4" />;
  }
}

export function LeftPalette({ onOpenApiSettings }: LeftPaletteProps) {
  const apiBaseUrl = useWorkflowStore((s) => s.apiBaseUrl);
  const connectionState = useWorkflowStore((s) => s.connectionState);
  const workflows = useWorkflowStore((s) => s.workflows);
  const workflowId = useWorkflowStore((s) => s.workflowId);
  const nodes = useWorkflowStore((s) => s.nodes);

  const loadWorkflowById = useWorkflowStore((s) => s.loadWorkflowById);
  const createNewWorkflow = useWorkflowStore((s) => s.createNewWorkflow);
  const addNodeAtPosition = useWorkflowStore((s) => s.addNodeAtPosition);

  const onDragStart = (event: DragEvent<HTMLButtonElement>, type: BlockType) => {
    event.dataTransfer.setData('application/agentflow-node', type);
    event.dataTransfer.effectAllowed = 'move';
  };

  const handleClickAdd = (type: BlockType) => {
    const offset = (nodes.length % 5) * 30;
    addNodeAtPosition(type, { x: 260 + offset, y: 180 + offset });
  };

  const isBuiltin = apiBaseUrl === BUILTIN_API_BASE;

  return (
    <aside className="w-[232px] bg-white border-r border-neutral-200/80 flex flex-col shrink-0">
      {/* Workflow JSON files list */}
      <div className="px-4 pt-4 pb-3 border-b border-neutral-100 space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="font-display text-xs font-semibold text-neutral-900">
            Fichiers workflow
          </span>
          <button
            type="button"
            onClick={createNewWorkflow}
            title="Nouveau fichier workflow"
            className="p-1 text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 rounded-md transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-1 max-h-32 overflow-y-auto">
          {workflows.map((wf) => {
            const active = wf.id === workflowId;
            return (
              <button
                key={wf.id}
                type="button"
                onClick={() => void loadWorkflowById(wf.id)}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                  active
                    ? 'bg-neutral-100 text-neutral-900 font-medium'
                    : 'text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900'
                }`}
              >
                <FileJson className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] truncate leading-tight">
                    {wf.name}
                  </div>
                  <div className="font-mono text-[10px] text-neutral-400 truncate">
                    {wf.id}.json
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Draggable & clickable 5 blocks */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        <div className="px-1">
          <h2 className="font-display text-xs font-semibold text-neutral-900">
            Blocs
          </h2>
          <p className="text-[11.5px] text-neutral-400 mt-0.5">
            Glisser ou cliquer pour ajouter
          </p>
        </div>

        <div className="space-y-1.5">
          {SIMPLE_BLOCKS.map((item) => (
            <button
              key={item.type}
              type="button"
              draggable
              onDragStart={(e) => onDragStart(e, item.type)}
              onClick={() => handleClickAdd(item.type)}
              className="w-full flex items-center gap-3 px-2.5 py-2.5 rounded-xl border border-transparent hover:border-neutral-200 hover:bg-neutral-50 text-left cursor-grab active:cursor-grabbing transition-colors"
            >
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${item.tone}`}
              >
                {renderBlockIcon(item.type)}
              </div>
              <div className="min-w-0">
                <div className="font-display text-[13px] font-medium text-neutral-900 leading-tight truncate">
                  {item.label}
                </div>
                <div className="text-[11px] text-neutral-400 truncate mt-0.5">
                  {item.hint}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Quiet single-line Engine trigger */}
      <div className="px-4 py-3 border-t border-neutral-100">
        <button
          type="button"
          onClick={onOpenApiSettings}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[11.5px] text-neutral-600 hover:text-neutral-900 hover:bg-neutral-50 transition-colors"
        >
          <span className="flex items-center gap-2 truncate">
            <Server className="w-3.5 h-3.5 shrink-0 text-neutral-500" />
            <span className="truncate">
              {connectionState === 'checking'
                ? 'Connexion…'
                : isBuiltin
                  ? 'Serveur intégré · LLM'
                  : connectionState === 'connected'
                    ? 'FastAPI connecté'
                    : 'Backend hors ligne'}
            </span>
          </span>
          <span className="text-[11px] text-neutral-400 shrink-0">Régler</span>
        </button>
      </div>
    </aside>
  );
}
