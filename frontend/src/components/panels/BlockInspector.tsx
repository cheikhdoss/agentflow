import { useState, type KeyboardEvent } from 'react';
import { AlertCircle, Plus, Trash2, X } from 'lucide-react';
import { MODEL_PRESETS } from '../../data/demoWorkflow';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import type {
  AgentNodeData,
  ExcelToolNodeData,
  FsToolNodeData,
  InputNodeData,
  OutputNodeData,
} from '../../types/workflow';

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-4 py-2.5 cursor-pointer">
      <div className="min-w-0">
        <div className="text-[12.5px] font-medium text-neutral-800">{label}</div>
        {hint && (
          <div className="text-[11.5px] text-neutral-400 leading-snug mt-0.5">
            {hint}
          </div>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-neutral-900' : 'bg-neutral-200'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transform transition-transform mt-0.5 ${
            checked ? 'translate-x-4.5' : 'translate-x-0.5'
          }`}
        />
      </button>
    </label>
  );
}

export function BlockInspector() {
  const selectedNodeId = useWorkflowStore((s) => s.selectedNodeId);
  const nodes = useWorkflowStore((s) => s.nodes);
  const validationErrors = useWorkflowStore((s) => s.validationErrors);
  const updateNodeData = useWorkflowStore((s) => s.updateNodeData);
  const deleteNode = useWorkflowStore((s) => s.deleteNode);

  const [extInput, setExtInput] = useState('');

  const node = nodes.find((n) => n.id === selectedNodeId);

  if (!node) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-8 text-center">
        <p className="font-display text-sm font-medium text-neutral-800">
          Sélectionnez un bloc
        </p>
        <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed">
          Cliquez sur un bloc du canevas pour régler ses paramètres.
        </p>
      </div>
    );
  }

  const nodeErrors = validationErrors.filter((e) => e.node_id === node.id);

  const titleMap: Record<string, string> = {
    input: 'Entrée',
    agent: 'Agent IA',
    excel_tool: 'Outil Excel',
    fs_tool: 'Outil Fichiers',
    output: 'Sortie',
  };

  const handleAddExtension = (current: string[]) => {
    const raw = extInput.trim();
    if (!raw) return;
    const normalized = raw.startsWith('.') ? raw.toLowerCase() : `.${raw.toLowerCase()}`;
    if (!current.includes(normalized)) {
      updateNodeData(node.id, { extensions: [...current, normalized] });
    }
    setExtInput('');
  };

  const handleExtKeyDown = (
    e: KeyboardEvent<HTMLInputElement>,
    current: string[]
  ) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddExtension(current);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
        <div>
          <h3 className="font-display text-sm font-semibold text-neutral-900">
            {titleMap[node.type ?? ''] ?? node.type}
          </h3>
          <p className="font-mono text-[11px] text-neutral-400 mt-0.5">
            {node.id}
          </p>
        </div>

        {nodeErrors.length > 0 && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-1.5">
            {nodeErrors.map((err, i) => (
              <div
                key={i}
                className="flex items-start gap-2 text-xs text-red-700 leading-snug"
              >
                <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                <span>{err.message}</span>
              </div>
            ))}
          </div>
        )}

        {node.type === 'input' && (
          <div className="space-y-1.5">
            <label
              htmlFor="welcome_message"
              className="block text-xs font-medium text-neutral-700"
            >
              Message d’accueil
            </label>
            <textarea
              id="welcome_message"
              rows={3}
              value={(node.data as InputNodeData).welcome_message ?? ''}
              onChange={(e) =>
                updateNodeData(node.id, { welcome_message: e.target.value })
              }
              placeholder="Ex : Prêt pour traiter notes_M2GL.xlsx"
              className="w-full text-xs text-neutral-900 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2.5 focus:bg-white focus:outline-none focus:border-neutral-900 transition-colors resize-y"
            />
          </div>
        )}

        {node.type === 'agent' && (() => {
          const data = node.data as AgentNodeData;
          return (
            <div className="space-y-5">
              <div className="space-y-2">
                <label
                  htmlFor="agent_model"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Modèle IA
                </label>
                <input
                  id="agent_model"
                  type="text"
                  value={data.model ?? ''}
                  onChange={(e) =>
                    updateNodeData(node.id, { model: e.target.value })
                  }
                  placeholder="nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b"
                  className="w-full font-mono text-xs text-neutral-900 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2 focus:bg-white focus:outline-none focus:border-neutral-900 transition-colors"
                />
                <div className="flex flex-wrap gap-1.5">
                  {MODEL_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => updateNodeData(node.id, { model: preset })}
                      className={`px-2 py-1 font-mono text-[11px] rounded-lg border transition-colors ${
                        data.model === preset
                          ? 'bg-neutral-900 border-neutral-900 text-white'
                          : 'bg-white border-neutral-200 text-neutral-600 hover:border-neutral-400'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="agent_prompt"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Instructions système
                </label>
                <textarea
                  id="agent_prompt"
                  rows={5}
                  value={data.system_prompt ?? ''}
                  onChange={(e) =>
                    updateNodeData(node.id, { system_prompt: e.target.value })
                  }
                  className="w-full text-xs text-neutral-900 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2.5 leading-relaxed focus:bg-white focus:outline-none focus:border-neutral-900 transition-colors resize-y"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="agent_temp"
                    className="text-xs font-medium text-neutral-700"
                  >
                    Température
                  </label>
                  <span className="font-mono text-xs text-neutral-600 tabular-nums">
                    {Number(data.temperature ?? 0).toFixed(1)}
                  </span>
                </div>
                <input
                  id="agent_temp"
                  type="range"
                  min={0}
                  max={2}
                  step={0.1}
                  value={data.temperature ?? 0}
                  onChange={(e) =>
                    updateNodeData(node.id, {
                      temperature: parseFloat(e.target.value),
                    })
                  }
                  className="w-full accent-neutral-900"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="agent_max_iter"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Étapes maximales
                </label>
                <input
                  id="agent_max_iter"
                  type="number"
                  min={1}
                  max={50}
                  value={data.max_iterations ?? 10}
                  onChange={(e) => {
                    const parsed = parseInt(e.target.value, 10);
                    if (!Number.isNaN(parsed)) {
                      updateNodeData(node.id, {
                        max_iterations: Math.min(50, Math.max(1, parsed)),
                      });
                    }
                  }}
                  className="w-full font-mono text-xs tabular-nums text-neutral-900 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2 focus:bg-white focus:outline-none focus:border-neutral-900"
                />
              </div>

              <div className="border-t border-neutral-100 pt-2">
                <ToggleRow
                  label="Mémoire"
                  hint="Garde l’historique durant l’exécution."
                  checked={Boolean(data.memory)}
                  onChange={(val) => updateNodeData(node.id, { memory: val })}
                />
              </div>
            </div>
          );
        })()}

        {node.type === 'excel_tool' && (() => {
          const data = node.data as ExcelToolNodeData;
          return (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="excel_root"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Dossier de travail
                </label>
                <input
                  id="excel_root"
                  type="text"
                  value={data.root ?? ''}
                  onChange={(e) =>
                    updateNodeData(node.id, { root: e.target.value })
                  }
                  placeholder="workspace"
                  className="w-full font-mono text-xs text-neutral-900 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2 focus:bg-white focus:outline-none focus:border-neutral-900"
                />
              </div>

              <div className="divide-y divide-neutral-100 border-t border-neutral-100 pt-1">
                <ToggleRow
                  label="Autoriser l’écriture"
                  hint="Créer ou modifier des classeurs Excel."
                  checked={Boolean(data.allow_write)}
                  onChange={(val) =>
                    updateNodeData(node.id, { allow_write: val })
                  }
                />
                <ToggleRow
                  label="Demander ma validation"
                  hint="Pause avant chaque modification de fichier."
                  checked={Boolean(data.human_review)}
                  onChange={(val) =>
                    updateNodeData(node.id, { human_review: val })
                  }
                />
              </div>
            </div>
          );
        })()}

        {node.type === 'fs_tool' && (() => {
          const data = node.data as FsToolNodeData;
          const extensions = Array.isArray(data.extensions)
            ? data.extensions
            : [];
          return (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="fs_root"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Dossier de travail
                </label>
                <input
                  id="fs_root"
                  type="text"
                  value={data.root ?? ''}
                  onChange={(e) =>
                    updateNodeData(node.id, { root: e.target.value })
                  }
                  placeholder="workspace"
                  className="w-full font-mono text-xs text-neutral-900 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2 focus:bg-white focus:outline-none focus:border-neutral-900"
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="fs_ext"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Extensions autorisées
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="fs_ext"
                    type="text"
                    value={extInput}
                    onChange={(e) => setExtInput(e.target.value)}
                    onKeyDown={(e) => handleExtKeyDown(e, extensions)}
                    placeholder=".xlsx"
                    className="flex-1 font-mono text-xs text-neutral-900 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-1.5 focus:bg-white focus:outline-none focus:border-neutral-900"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddExtension(extensions)}
                    className="p-2 text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors"
                    aria-label="Ajouter l'extension"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {extensions.length > 0 && (
                  <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl overflow-hidden">
                    {extensions.map((ext) => (
                      <div
                        key={ext}
                        className="flex items-center justify-between px-3 py-1.5 text-xs bg-white"
                      >
                        <span className="font-mono text-neutral-700">{ext}</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateNodeData(node.id, {
                              extensions: extensions.filter((x) => x !== ext),
                            })
                          }
                          aria-label={`Retirer ${ext}`}
                          className="text-neutral-400 hover:text-red-600 p-0.5 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="divide-y divide-neutral-100 border-t border-neutral-100 pt-1">
                <ToggleRow
                  label="Autoriser l’écriture"
                  hint="Créer des dossiers ou déplacer des fichiers."
                  checked={Boolean(data.allow_write)}
                  onChange={(val) =>
                    updateNodeData(node.id, { allow_write: val })
                  }
                />
                <ToggleRow
                  label="Autoriser la suppression"
                  hint="Permettre d’effacer des fichiers."
                  checked={Boolean(data.allow_delete)}
                  onChange={(val) =>
                    updateNodeData(node.id, { allow_delete: val })
                  }
                />
                <ToggleRow
                  label="Demander ma validation"
                  hint="Pause avant chaque modification."
                  checked={Boolean(data.human_review)}
                  onChange={(val) =>
                    updateNodeData(node.id, { human_review: val })
                  }
                />
              </div>
            </div>
          );
        })()}

        {node.type === 'output' && (() => {
          const data = node.data as OutputNodeData;
          return (
            <div className="space-y-2">
              <div className="text-xs font-medium text-neutral-700">
                Format de la réponse
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 bg-neutral-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => updateNodeData(node.id, { format: 'markdown' })}
                  className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
                    data.format !== 'text'
                      ? 'bg-white text-neutral-900 shadow-xs'
                      : 'text-neutral-500 hover:text-neutral-900'
                  }`}
                >
                  Markdown
                </button>
                <button
                  type="button"
                  onClick={() => updateNodeData(node.id, { format: 'text' })}
                  className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
                    data.format === 'text'
                      ? 'bg-white text-neutral-900 shadow-xs'
                      : 'text-neutral-500 hover:text-neutral-900'
                  }`}
                >
                  Texte brut
                </button>
              </div>
            </div>
          );
        })()}
      </div>

      <div className="px-5 py-3.5 border-t border-neutral-100">
        <button
          type="button"
          onClick={() => deleteNode(node.id)}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 rounded-xl transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Supprimer ce bloc
        </button>
      </div>
    </div>
  );
}
