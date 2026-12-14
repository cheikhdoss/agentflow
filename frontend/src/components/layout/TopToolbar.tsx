import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Save,
  Server,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useWorkflowStore } from '../../store/useWorkflowStore';

interface TopToolbarProps {
  onOpenApiSettings: () => void;
}

export function TopToolbar({ onOpenApiSettings }: TopToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const workflowId = useWorkflowStore((s) => s.workflowId);
  const workflowName = useWorkflowStore((s) => s.workflowName);
  const isDirty = useWorkflowStore((s) => s.isDirty);
  const isValidating = useWorkflowStore((s) => s.isValidating);
  const isSaving = useWorkflowStore((s) => s.isSaving);
  const validationStatus = useWorkflowStore((s) => s.validationStatus);
  const validationErrors = useWorkflowStore((s) => s.validationErrors);
  const rightPanel = useWorkflowStore((s) => s.rightPanel);
  const runStatus = useWorkflowStore((s) => s.runStatus);

  const setWorkflowName = useWorkflowStore((s) => s.setWorkflowName);
  const validateCurrentWorkflow = useWorkflowStore(
    (s) => s.validateCurrentWorkflow
  );
  const saveCurrentWorkflow = useWorkflowStore((s) => s.saveCurrentWorkflow);
  const exportWorkflowJson = useWorkflowStore((s) => s.exportWorkflowJson);
  const importWorkflowJson = useWorkflowStore((s) => s.importWorkflowJson);
  const createNewWorkflow = useWorkflowStore((s) => s.createNewWorkflow);
  const loadDemoWorkflow = useWorkflowStore((s) => s.loadDemoWorkflow);
  const toggleChatPanel = useWorkflowStore((s) => s.toggleChatPanel);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [menuOpen]);

  const handleExport = () => {
    setMenuOpen(false);
    const json = exportWorkflowJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${workflowId || 'workflow'}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        importWorkflowJson(reader.result);
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  return (
    <header className="h-14 bg-white border-b border-neutral-200/80 px-5 flex items-center justify-between gap-6 shrink-0 z-30">
      {/* Brand + Editable Workflow Name */}
      <div className="flex items-center gap-3 min-w-0">
        <span className="font-display text-[16px] font-bold tracking-tight text-neutral-900 whitespace-nowrap shrink-0">
          AgentFlow
        </span>
        <span className="text-neutral-300 select-none" aria-hidden="true">
          /
        </span>
        <div className="flex items-center gap-2 min-w-0">
          <input
            type="text"
            value={workflowName}
            onChange={(e) => setWorkflowName(e.target.value)}
            aria-label="Nom du workflow"
            placeholder="Sans titre"
            className="font-display text-sm font-medium text-neutral-800 bg-transparent border border-transparent hover:border-neutral-200 focus:border-neutral-900 focus:bg-neutral-50 focus:outline-none rounded-lg px-2 py-1 w-44 sm:w-60 truncate transition-colors"
          />
          {isDirty && (
            <span className="text-[11px] text-neutral-400 whitespace-nowrap shrink-0">
              Non enregistré
            </span>
          )}
        </div>
      </div>

      {/* Minimalist Action Controls */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => void validateCurrentWorkflow()}
          disabled={isValidating}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
            validationStatus === 'invalid'
              ? 'text-red-700 bg-red-50 hover:bg-red-100'
              : validationStatus === 'valid'
                ? 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100'
          }`}
        >
          {isValidating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : validationStatus === 'invalid' ? (
            <AlertCircle className="w-3.5 h-3.5 text-red-600" />
          ) : validationStatus === 'valid' ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <ShieldCheck className="w-3.5 h-3.5" />
          )}
          <span>
            {validationStatus === 'invalid'
              ? `Valider (${validationErrors.length})`
              : 'Valider'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void saveCurrentWorkflow()}
          disabled={isSaving}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {isSaving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Save className="w-3.5 h-3.5" />
          )}
          <span>Sauvegarder</span>
        </button>

        {/* Discreet More Menu for Import / Export / New / Demo / API */}
        <div ref={menuRef} className="relative">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Plus d'options"
            aria-expanded={menuOpen}
            className="p-2 text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 rounded-lg transition-colors"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-1.5 w-52 bg-white border border-neutral-200 rounded-xl shadow-lg py-1.5 z-40">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  fileInputRef.current?.click();
                }}
                className="w-full px-3.5 py-2 text-left text-xs text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 flex items-center gap-2.5"
              >
                <Upload className="w-3.5 h-3.5 text-neutral-400" />
                Importer JSON
              </button>
              <button
                type="button"
                onClick={handleExport}
                className="w-full px-3.5 py-2 text-left text-xs text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 flex items-center gap-2.5"
              >
                <Download className="w-3.5 h-3.5 text-neutral-400" />
                Exporter JSON
              </button>
              <div className="my-1 border-t border-neutral-100" />
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  createNewWorkflow();
                }}
                className="w-full px-3.5 py-2 text-left text-xs text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 flex items-center gap-2.5"
              >
                <Plus className="w-3.5 h-3.5 text-neutral-400" />
                Nouveau workflow
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  loadDemoWorkflow();
                }}
                className="w-full px-3.5 py-2 text-left text-xs text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 flex items-center gap-2.5"
              >
                <RotateCcw className="w-3.5 h-3.5 text-neutral-400" />
                Démo M2GL
              </button>
              <div className="my-1 border-t border-neutral-100" />
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenApiSettings();
                }}
                className="w-full px-3.5 py-2 text-left text-xs text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 flex items-center gap-2.5"
              >
                <Server className="w-3.5 h-3.5 text-neutral-400" />
                Connexion FastAPI…
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={toggleChatPanel}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
            runStatus === 'waiting_approval'
              ? 'bg-amber-600 text-white hover:bg-amber-700'
              : rightPanel === 'chat'
                ? 'bg-neutral-900 text-white hover:bg-neutral-800'
                : 'bg-neutral-900 text-white hover:bg-neutral-800'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>
            {runStatus === 'waiting_approval'
              ? 'Valider'
              : rightPanel === 'chat'
                ? 'Fermer le chat'
                : 'Tester'}
          </span>
        </button>
      </div>
    </header>
  );
}
