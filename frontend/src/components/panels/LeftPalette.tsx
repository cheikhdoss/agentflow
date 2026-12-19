import { useRef, type ChangeEvent, type DragEvent, type TouchEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Cpu,
  FileJson,
  FileOutput,
  FileSpreadsheet,
  FolderOpen,
  GripVertical,
  MessageSquareText,
  Plus,
  Server,
  Upload,
  X,
} from 'lucide-react';
import { BUILTIN_API_BASE } from '../../api/agentflowApi';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import type { BlockType } from '../../types/workflow';

interface LeftPaletteProps {
  onOpenApiSettings: () => void;
}

interface PaletteItem {
  type: BlockType;
  label: string;
  hint: string;
  iconTone: string;
}

const CORE_BLOCKS: PaletteItem[] = [
  {
    type: 'input',
    label: 'Entrée',
    hint: 'Instruction initiale',
    iconTone: 'bg-zinc-100 text-zinc-800 border border-zinc-200/80',
  },
  {
    type: 'agent',
    label: 'Agent IA',
    hint: 'Orchestrateur LLM',
    iconTone: 'bg-zinc-950 text-white border border-zinc-900',
  },
  {
    type: 'output',
    label: 'Sortie',
    hint: 'Rendu Markdown / texte',
    iconTone: 'bg-zinc-100 text-zinc-700 border border-zinc-200/80',
  },
];

const TOOL_BLOCKS: PaletteItem[] = [
  {
    type: 'excel_tool',
    label: 'Excel',
    hint: 'Lecture & écriture .xlsx',
    iconTone: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80',
  },
  {
    type: 'fs_tool',
    label: 'Fichiers',
    hint: 'Dossiers & classement',
    iconTone: 'bg-amber-50 text-amber-800 border border-amber-200/80',
  },
];

function renderBlockIcon(type: BlockType) {
  switch (type) {
    case 'input':
      return <MessageSquareText className="w-3.5 h-3.5" />;
    case 'agent':
      return <Cpu className="w-3.5 h-3.5" />;
    case 'excel_tool':
      return <FileSpreadsheet className="w-3.5 h-3.5" />;
    case 'fs_tool':
      return <FolderOpen className="w-3.5 h-3.5" />;
    case 'output':
      return <FileOutput className="w-3.5 h-3.5" />;
  }
}

const SLIDE_SPRING = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 34,
  mass: 0.85,
};

export function LeftPalette({ onOpenApiSettings }: LeftPaletteProps) {
  const apiBaseUrl = useWorkflowStore((s) => s.apiBaseUrl);
  const connectionState = useWorkflowStore((s) => s.connectionState);
  const workflows = useWorkflowStore((s) => s.workflows);
  const workflowId = useWorkflowStore((s) => s.workflowId);
  const nodes = useWorkflowStore((s) => s.nodes);
  const leftPanelOpen = useWorkflowStore((s) => s.leftPanelOpen);
  const setLeftPanelOpen = useWorkflowStore((s) => s.setLeftPanelOpen);

  const loadWorkflowById = useWorkflowStore((s) => s.loadWorkflowById);
  const createNewWorkflow = useWorkflowStore((s) => s.createNewWorkflow);
  const importWorkflowJson = useWorkflowStore((s) => s.importWorkflowJson);
  const addNodeAtPosition = useWorkflowStore((s) => s.addNodeAtPosition);
  const importInputRef = useRef<HTMLInputElement>(null);

  // Tactile horizontal swipe-left-to-close support
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const handleTouchStart = (e: TouchEvent<HTMLElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartX.current = touch.clientX;
    touchStartY.current = touch.clientY;
  };

  const handleTouchEnd = (e: TouchEvent<HTMLElement>) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartX.current;
    const dy = Math.abs(touch.clientY - touchStartY.current);
    touchStartX.current = null;
    touchStartY.current = null;
    if (dx < -55 && dy < 70) {
      setLeftPanelOpen(false);
    }
  };

  const handleImportJson = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        importWorkflowJson(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const onDragStart = (event: DragEvent<HTMLButtonElement>, type: BlockType) => {
    event.dataTransfer.setData('application/agentflow-node', type);
    event.dataTransfer.effectAllowed = 'move';
  };

  const handleClickAdd = (type: BlockType) => {
    const offset = (nodes.length % 5) * 30;
    addNodeAtPosition(type, { x: 260 + offset, y: 180 + offset });
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setLeftPanelOpen(false);
    }
  };

  const isBuiltin = apiBaseUrl === BUILTIN_API_BASE;

  const renderTile = (item: PaletteItem) => (
    <button
      key={item.type}
      type="button"
      draggable
      onDragStart={(e) => onDragStart(e, item.type)}
      onClick={() => handleClickAdd(item.type)}
      className="group w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-2xl bg-white border border-zinc-200/80 shadow-[0_4px_16px_-10px_rgba(0,0,0,0.06)] hover:border-zinc-900/40 hover:bg-zinc-50/70 active:scale-[0.98] text-left cursor-grab active:cursor-grabbing transition-all duration-200"
    >
      <div
        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${item.iconTone}`}
      >
        {renderBlockIcon(item.type)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-medium text-zinc-950 leading-tight truncate">
          {item.label}
        </div>
        <div className="text-[11px] text-zinc-500 truncate mt-0.5">
          {item.hint}
        </div>
      </div>
      <GripVertical className="w-3.5 h-3.5 text-zinc-300 group-hover:text-zinc-500 shrink-0 transition-colors" />
    </button>
  );

  return (
    <AnimatePresence initial={false}>
      {leftPanelOpen && (
        <>
          {/* Mobile / Tablet touch backdrop */}
          <motion.div
            key="left-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setLeftPanelOpen(false)}
            className="fixed inset-0 top-14 bg-zinc-950/40 backdrop-blur-[2px] z-20 lg:hidden"
            aria-hidden="true"
          />

          <motion.aside
            key="left-drawer"
            initial={{ x: -260, width: 0, opacity: 0 }}
            animate={{ x: 0, width: 256, opacity: 1 }}
            exit={{ x: -260, width: 0, opacity: 0 }}
            transition={SLIDE_SPRING}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="fixed lg:relative left-0 top-14 bottom-0 lg:top-auto lg:bottom-auto z-30 lg:z-20 bg-white border-r border-zinc-200/80 flex flex-col shrink-0 overflow-hidden shadow-[12px_0_32px_-12px_rgba(0,0,0,0.25)] lg:shadow-none"
          >
            <div className="w-[256px] flex-1 flex flex-col min-h-0">
              {/* Saved Workflows */}
              <div className="px-4 pt-4 pb-3.5 border-b border-zinc-100 space-y-2.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[12px] font-semibold tracking-tight text-zinc-900">
                    Workflows enregistrés
                  </span>
                  <div className="flex items-center gap-1">
                    <input
                      ref={importInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handleImportJson}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      title="Importer un workflow (.json)"
                      className="p-1 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded-lg transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={createNewWorkflow}
                      title="Nouveau workflow"
                      className="p-1 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded-lg transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLeftPanelOpen(false)}
                      title="Fermer le panneau"
                      aria-label="Fermer le panneau gauche"
                      className="p-1 text-zinc-400 hover:text-zinc-950 hover:bg-zinc-100 rounded-lg transition-colors lg:hidden"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {workflows.map((wf) => {
                    const active = wf.id === workflowId;
                    return (
                      <button
                        key={wf.id}
                        type="button"
                        onClick={() => void loadWorkflowById(wf.id)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left border transition-all ${
                          active
                            ? 'bg-zinc-950 border-zinc-950 text-white shadow-[0_10px_24px_-12px_rgba(9,9,11,0.45)]'
                            : 'bg-white border-transparent text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950'
                        }`}
                      >
                        <FileJson
                          className={`w-3.5 h-3.5 shrink-0 ${
                            active ? 'text-emerald-400' : 'text-zinc-400'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[12px] font-medium truncate leading-tight">
                            {wf.name}
                          </div>
                          <div
                            className={`font-mono text-[10px] truncate mt-0.5 ${
                              active ? 'text-zinc-400' : 'text-zinc-500'
                            }`}
                          >
                            {wf.id}.json
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Block Library */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between px-0.5">
                    <h2 className="text-[12px] font-semibold tracking-tight text-zinc-900">
                      Flux principal
                    </h2>
                    <span className="text-[10.5px] text-zinc-500">Glisser / cliquer</span>
                  </div>
                  <div className="space-y-2">{CORE_BLOCKS.map(renderTile)}</div>
                </div>

                <div className="space-y-2 pt-3 border-t border-zinc-100">
                  <div className="flex items-baseline justify-between px-0.5">
                    <h2 className="text-[12px] font-semibold tracking-tight text-zinc-900">
                      Outils sandbox
                    </h2>
                    <span className="font-mono text-[10.5px] text-zinc-500">workspace/</span>
                  </div>
                  <div className="space-y-2">{TOOL_BLOCKS.map(renderTile)}</div>
                </div>
              </div>

              {/* Engine Status Strip */}
              <div className="px-4 py-3 border-t border-zinc-100 bg-zinc-50/70">
                <button
                  type="button"
                  onClick={onOpenApiSettings}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[11.5px] text-zinc-700 hover:bg-white hover:shadow-xs transition-all"
                >
                  <span className="flex items-center gap-2 truncate">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        connectionState === 'connected' || isBuiltin
                          ? 'bg-emerald-500'
                          : connectionState === 'checking'
                            ? 'bg-amber-500'
                            : 'bg-red-500'
                      }`}
                      aria-hidden="true"
                    />
                    <Server className="w-3.5 h-3.5 shrink-0 text-zinc-500" />
                    <span className="font-medium truncate">
                      {connectionState === 'checking'
                        ? 'Connexion…'
                        : isBuiltin
                          ? 'Serveur intégré'
                          : connectionState === 'connected'
                            ? 'FastAPI · :8000'
                            : 'Backend hors ligne'}
                    </span>
                  </span>
                  <span className="text-[11px] font-medium text-zinc-500 hover:text-zinc-950 shrink-0">
                    Régler
                  </span>
                </button>
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
