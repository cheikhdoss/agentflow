import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  MoreHorizontal,
  Play,
  Plus,
  RotateCcw,
  Save,
  Server,
  ShieldAlert,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import { GlassButton } from '../liquid-glass/glass-button';

interface TopToolbarProps {
  onOpenApiSettings: () => void;
}

function BurgerIcon({ open }: { open: boolean }) {
  return (
    <span className="relative w-4 h-3.5 flex flex-col justify-between items-center" aria-hidden="true">
      <motion.span
        animate={open ? { rotate: 45, y: 6 } : { rotate: 0, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        className="block w-4 h-[1.6px] rounded-full bg-current origin-center"
      />
      <motion.span
        animate={open ? { opacity: 0, scaleX: 0.3 } : { opacity: 1, scaleX: 1 }}
        transition={{ duration: 0.14 }}
        className="block w-4 h-[1.6px] rounded-full bg-current origin-center"
      />
      <motion.span
        animate={open ? { rotate: -45, y: -6 } : { rotate: 0, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        className="block w-4 h-[1.6px] rounded-full bg-current origin-center"
      />
    </span>
  );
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
  const leftPanelOpen = useWorkflowStore((s) => s.leftPanelOpen);
  const rightPanel = useWorkflowStore((s) => s.rightPanel);
  const runStatus = useWorkflowStore((s) => s.runStatus);

  const setWorkflowName = useWorkflowStore((s) => s.setWorkflowName);
  const toggleLeftPanel = useWorkflowStore((s) => s.toggleLeftPanel);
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
    <header className="h-14 bg-white border-b border-zinc-200/80 px-3.5 sm:px-5 flex items-center justify-between gap-3 sm:gap-6 shrink-0 z-40">
      {/* Left Lateral Burger + Studio Brand + Active Workflow Scope */}
      <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          onClick={toggleLeftPanel}
          aria-label={leftPanelOpen ? 'Fermer le panneau gauche' : 'Ouvrir le panneau gauche'}
          aria-expanded={leftPanelOpen}
          title={leftPanelOpen ? 'Masquer les blocs' : 'Afficher les blocs'}
          className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
            leftPanelOpen
              ? 'bg-zinc-950 border-zinc-950 text-white'
              : 'bg-white border-zinc-200/90 text-zinc-700 hover:text-zinc-950 hover:bg-zinc-50 hover:border-zinc-300'
          }`}
        >
          <BurgerIcon open={leftPanelOpen} />
        </motion.button>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-7 h-7 rounded-xl bg-zinc-950 flex items-center justify-center shadow-[0_6px_16px_-6px_rgba(9,9,11,0.35)]">
            <svg
              width="15"
              height="15"
              viewBox="0 0 22 22"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="5.5" cy="6" r="2.8" fill="#FFFFFF" />
              <circle cx="16.5" cy="16" r="2.8" fill="#10B981" />
              <path
                d="M8.5 6H12.5C14.7 6 16.5 7.8 16.5 10V13.2"
                stroke="#A1A1AA"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <span className="font-display text-[15px] font-semibold tracking-tight text-zinc-950 whitespace-nowrap">
            AgentFlow
          </span>
        </div>

        <span className="h-4 w-px bg-zinc-200 shrink-0" aria-hidden="true" />

        <div className="flex items-center gap-2.5 min-w-0">
          <input
            type="text"
            value={workflowName}
            onChange={(e) => setWorkflowName(e.target.value)}
            aria-label="Nom du workflow"
            placeholder="Sans titre"
            className="text-[13.5px] font-medium text-zinc-900 bg-transparent border border-transparent hover:border-zinc-200 focus:border-zinc-900 focus:bg-zinc-50 focus:outline-none rounded-lg px-2.5 py-1 w-44 sm:w-64 truncate transition-colors"
          />
          <span className="hidden md:inline-block font-mono text-[11px] text-zinc-500 bg-zinc-100/80 border border-zinc-200/70 rounded-md px-2 py-0.5 shrink-0">
            {workflowId}.json
          </span>
          {isDirty && (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-amber-700 font-medium whitespace-nowrap shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              Modifié
            </span>
          )}
        </div>
      </div>

      {/* Pure White Controls + Yombal Liquid Glass Primary Action */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => void validateCurrentWorkflow()}
          disabled={isValidating}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border transition-all active:scale-[0.98] whitespace-nowrap shrink-0 ${
            validationStatus === 'invalid'
              ? 'text-red-700 bg-red-50 border-red-200 hover:bg-red-100/70'
              : validationStatus === 'valid'
                ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100/70'
                : 'text-zinc-700 bg-white border-zinc-200/90 hover:text-zinc-950 hover:bg-zinc-50 hover:border-zinc-300'
          }`}
        >
          {isValidating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : validationStatus === 'invalid' ? (
            <AlertCircle className="w-3.5 h-3.5 text-red-600" />
          ) : validationStatus === 'valid' ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <ShieldCheck className="w-3.5 h-3.5 text-zinc-500" />
          )}
          <span>
            {validationStatus === 'invalid'
              ? `Erreurs (${validationErrors.length})`
              : validationStatus === 'valid'
                ? 'Valide'
                : 'Valider'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void saveCurrentWorkflow()}
          disabled={isSaving}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-200/90 hover:text-zinc-950 hover:bg-zinc-50 hover:border-zinc-300 rounded-xl transition-all active:scale-[0.98] whitespace-nowrap shrink-0"
        >
          {isSaving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Save className="w-3.5 h-3.5 text-zinc-500" />
          )}
          <span>Sauvegarder</span>
        </button>

        {/* Overflow Menu */}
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
            className="p-2 text-zinc-600 hover:text-zinc-950 bg-white border border-zinc-200/90 hover:bg-zinc-50 hover:border-zinc-300 rounded-xl transition-all active:scale-[0.98]"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-2 w-56 bg-white border border-zinc-200 rounded-2xl shadow-[0_20px_40px_-15px_rgba(0,0,0,0.12)] py-1.5 z-40">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  fileInputRef.current?.click();
                }}
                className="w-full px-3.5 py-2 text-left text-xs text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 flex items-center gap-2.5 transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-zinc-400" />
                Importer un workflow (.json)
              </button>
              <button
                type="button"
                onClick={handleExport}
                className="w-full px-3.5 py-2 text-left text-xs text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 flex items-center gap-2.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-zinc-400" />
                Exporter en JSON
              </button>
              <div className="my-1.5 border-t border-zinc-100" />
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  createNewWorkflow();
                }}
                className="w-full px-3.5 py-2 text-left text-xs text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 flex items-center gap-2.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-zinc-400" />
                Nouveau workflow vierge
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  loadDemoWorkflow();
                }}
                className="w-full px-3.5 py-2 text-left text-xs text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 flex items-center gap-2.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 text-zinc-400" />
                Recharger la démo M2GL
              </button>
              <div className="my-1.5 border-t border-zinc-100" />
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenApiSettings();
                }}
                className="w-full px-3.5 py-2 text-left text-xs text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 flex items-center gap-2.5 transition-colors"
              >
                <Server className="w-3.5 h-3.5 text-zinc-400" />
                Connexion FastAPI…
              </button>
            </div>
          )}
        </div>

        <div className="pl-1 flex items-center gap-2">
          {runStatus === 'waiting_approval' ? (
            <GlassButton
              material="tinted"
              size="sm"
              tempo="quick"
              icon={<ShieldAlert className="w-3.5 h-3.5" />}
              iconPosition="start"
              onClick={toggleChatPanel}
              className="bg-amber-500 text-zinc-950"
            >
              Approbation requise
            </GlassButton>
          ) : rightPanel === 'chat' ? (
            <GlassButton
              material="clear"
              size="sm"
              tempo="quick"
              tint={0.22}
              icon={<X className="w-3.5 h-3.5" />}
              iconPosition="start"
              onClick={toggleChatPanel}
              className="hidden sm:inline-flex text-zinc-900"
            >
              Masquer le chat
            </GlassButton>
          ) : (
            <GlassButton
              material="tinted"
              size="sm"
              tempo="quick"
              icon={<Play className="w-3.5 h-3.5 fill-current" />}
              iconPosition="start"
              onClick={toggleChatPanel}
              className="hidden sm:inline-flex bg-zinc-950 text-white"
            >
              Tester le flux
            </GlassButton>
          )}

          {/* Right Lateral Burger */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={toggleChatPanel}
            aria-label={rightPanel ? 'Fermer le panneau droit' : 'Ouvrir le panneau droit'}
            aria-expanded={Boolean(rightPanel)}
            title={rightPanel ? 'Masquer la console' : 'Ouvrir la console'}
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              rightPanel
                ? 'bg-zinc-950 border-zinc-950 text-white'
                : 'bg-white border-zinc-200/90 text-zinc-700 hover:text-zinc-950 hover:bg-zinc-50 hover:border-zinc-300'
            }`}
          >
            <BurgerIcon open={Boolean(rightPanel)} />
          </motion.button>
        </div>
      </div>
    </header>
  );
}
