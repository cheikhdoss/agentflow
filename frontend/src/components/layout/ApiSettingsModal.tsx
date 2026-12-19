import { useState } from 'react';
import { Check, Copy, Cpu, RefreshCw, Server, X } from 'lucide-react';
import { BUILTIN_API_BASE, FASTAPI_LOCAL_URL } from '../../api/agentflowApi';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import { GlassButton } from '../liquid-glass/glass-button';

interface ApiSettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const UVICORN_CMD = 'python -m uvicorn app.main:app --reload --port 8000';

export function ApiSettingsModal({ open, onClose }: ApiSettingsModalProps) {
  const apiBaseUrl = useWorkflowStore((s) => s.apiBaseUrl);
  const setApiBaseUrl = useWorkflowStore((s) => s.setApiBaseUrl);

  const [mode, setMode] = useState<'builtin' | 'fastapi'>(
    apiBaseUrl === BUILTIN_API_BASE ? 'builtin' : 'fastapi'
  );
  const [customUrl, setCustomUrl] = useState(
    apiBaseUrl === BUILTIN_API_BASE ? FASTAPI_LOCAL_URL : apiBaseUrl
  );
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleSave = async () => {
    const target = mode === 'builtin' ? BUILTIN_API_BASE : customUrl;
    await setApiBaseUrl(target);
    onClose();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(UVICORN_CMD);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/35 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white border border-zinc-200 rounded-3xl shadow-[0_24px_60px_-15px_rgba(0,0,0,0.2)] p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold tracking-tight text-zinc-950">
              Moteur d’exécution IA
            </h2>
            <p className="text-xs text-zinc-500 mt-1">
              Choisissez le moteur qui exécute vos workflows et outils.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-1.5 text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 rounded-xl transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => setMode('builtin')}
            className={`w-full p-3.5 rounded-2xl border text-left transition-all flex items-start gap-3 ${
              mode === 'builtin'
                ? 'border-zinc-950 bg-zinc-50'
                : 'border-zinc-200 hover:border-zinc-300 bg-white'
            }`}
          >
            <div className="w-8 h-8 rounded-xl bg-zinc-950 text-white flex items-center justify-center shrink-0 mt-0.5">
              <Cpu className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-zinc-950">
                Moteur intégré · Gemini réel
              </div>
              <p className="text-[11.5px] text-zinc-500 mt-0.5 leading-relaxed">
                Appelle directement l’API côté serveur avec les outils Excel (.xlsx), Fichiers et pause HITL sur{' '}
                <span className="font-mono text-zinc-800">workspace/</span>.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMode('fastapi')}
            className={`w-full p-3.5 rounded-2xl border text-left transition-all flex items-start gap-3 ${
              mode === 'fastapi'
                ? 'border-zinc-950 bg-zinc-50'
                : 'border-zinc-200 hover:border-zinc-300 bg-white'
            }`}
          >
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center justify-center shrink-0 mt-0.5">
              <Server className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-zinc-950">
                Backend Python FastAPI externe
              </div>
              <p className="text-[11.5px] text-zinc-500 mt-0.5 leading-relaxed">
                Connecte le studio à votre serveur{' '}
                <span className="font-mono text-zinc-800">agentflow-backend</span>{' '}
                (LangGraph + SQLite + NVIDIA NIM / Ollama / Gemini).
              </p>
            </div>
          </button>
        </div>

        {mode === 'fastapi' && (
          <div className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <label
                htmlFor="modal_api_url"
                className="block text-xs font-medium text-zinc-700"
              >
                URL FastAPI
              </label>
              <input
                id="modal_api_url"
                type="url"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="http://localhost:8000"
                className="w-full font-mono text-xs text-zinc-950 bg-zinc-50 border border-zinc-200 rounded-xl px-3.5 py-2.5 focus:bg-white focus:outline-none focus:border-zinc-950"
              />
            </div>

            <div className="bg-zinc-50 border border-zinc-200/80 rounded-xl p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-zinc-500">
                  Commande locale
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-700 hover:text-zinc-950"
                >
                  {copied ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600" />
                      Copié
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copier
                    </>
                  )}
                </button>
              </div>
              <code className="block font-mono text-[11px] text-zinc-800 break-all">
                {UVICORN_CMD}
              </code>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 rounded-xl transition-colors"
          >
            Annuler
          </button>
          <GlassButton
            material="tinted"
            size="sm"
            tempo="quick"
            icon={<RefreshCw className="w-3.5 h-3.5" />}
            iconPosition="start"
            onClick={() => void handleSave()}
            className="bg-zinc-950 text-white"
          >
            Appliquer
          </GlassButton>
        </div>
      </div>
    </div>
  );
}
