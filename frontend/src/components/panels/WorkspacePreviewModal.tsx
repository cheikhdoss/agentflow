import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  getWorkspaceDownloadUrl,
  getWorkspaceRawUrl,
  previewWorkspaceFile,
  type WorkspacePreview,
} from '../../api/agentflowApi';
import { GlassButton } from '../liquid-glass/glass-button';

interface WorkspacePreviewModalProps {
  apiBaseUrl: string;
  filePath: string | null;
  onClose: () => void;
}

export function WorkspacePreviewModal({
  apiBaseUrl,
  filePath,
  onClose,
}: WorkspacePreviewModalProps) {
  const [data, setData] = useState<WorkspacePreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [pdfView, setPdfView] = useState<'embed' | 'text'>('embed');

  const load = useCallback(async () => {
    if (!filePath) return;
    setLoading(true);
    setError(null);
    try {
      const res = await previewWorkspaceFile(apiBaseUrl, filePath);
      setData(res);
      setSheetIdx(0);
      setPdfView('embed');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de prévisualiser ce fichier.'
      );
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, filePath]);

  useEffect(() => {
    if (!filePath) return;
    void load();
  }, [filePath, load]);

  useEffect(() => {
    if (!filePath) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filePath, onClose]);

  const activeSheet =
    data?.kind === 'excel' ? data.sheets[sheetIdx] ?? data.sheets[0] : null;
  const tableRows =
    data?.kind === 'excel'
      ? activeSheet?.rows ?? []
      : data?.kind === 'csv'
        ? data.rows
        : [];
  const headerRow = tableRows[0] ?? [];
  const bodyRows = tableRows.slice(1);
  const isTruncated =
    data?.kind === 'excel'
      ? Boolean(activeSheet?.truncated)
      : Boolean(data?.truncated);

  const downloadUrl = filePath
    ? getWorkspaceDownloadUrl(apiBaseUrl, filePath)
    : '#';

  return (
    <AnimatePresence>
      {filePath && (
        <motion.div
          key="preview-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 backdrop-blur-[3px] p-4 sm:p-6"
        >
          <motion.div
            key="preview-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={`Aperçu de ${filePath}`}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[84dvh] bg-white border border-zinc-200 rounded-3xl shadow-[0_28px_70px_-15px_rgba(0,0,0,0.35)] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-3.5 border-b border-zinc-100 flex items-center justify-between gap-3 shrink-0 bg-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                    filePath.toLowerCase().endsWith('.xlsx')
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                      : filePath.toLowerCase().endsWith('.pdf')
                        ? 'bg-red-50 text-red-700 border-red-200/80'
                        : 'bg-zinc-100 text-zinc-700 border-zinc-200/80'
                  }`}
                >
                  {filePath.toLowerCase().endsWith('.xlsx') ? (
                    <FileSpreadsheet className="w-4 h-4" />
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold tracking-tight text-zinc-950 truncate">
                    {filePath.split('/').pop()}
                  </div>
                  <div className="font-mono text-[11px] text-zinc-500 truncate">
                    workspace/{filePath}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void load()}
                  disabled={loading}
                  title="Actualiser l'aperçu en direct"
                  className="p-2 text-zinc-600 hover:text-zinc-950 bg-white border border-zinc-200 hover:bg-zinc-50 rounded-xl transition-colors disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                  />
                </button>

                <GlassButton
                  asChild
                  material="tinted"
                  size="sm"
                  tempo="quick"
                  icon={<Download className="w-3.5 h-3.5" />}
                  iconPosition="start"
                  className="bg-zinc-950 text-white"
                >
                  <a href={downloadUrl} download={filePath.split('/').pop()}>
                    Télécharger
                  </a>
                </GlassButton>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fermer l'aperçu"
                  className="p-2 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded-xl transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* PDF view tabs */}
            {data?.kind === 'pdf' && (
              <div className="px-5 border-b border-zinc-100 flex items-center justify-between gap-4 bg-zinc-50/60 shrink-0">
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => setPdfView('embed')}
                    className={`py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap -mb-px ${
                      pdfView === 'embed'
                        ? 'border-zinc-950 text-zinc-950'
                        : 'border-transparent text-zinc-500 hover:text-zinc-900'
                    }`}
                  >
                    Document PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setPdfView('text')}
                    className={`py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap -mb-px ${
                      pdfView === 'text'
                        ? 'border-zinc-950 text-zinc-950'
                        : 'border-transparent text-zinc-500 hover:text-zinc-900'
                    }`}
                  >
                    Texte extrait (lu par l’agent)
                  </button>
                </div>
                <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                  {data.pageCount} page{data.pageCount > 1 ? 's' : ''}
                </span>
              </div>
            )}

            {/* Excel sheet tabs */}
            {data?.kind === 'excel' && data.sheets.length > 0 && (
              <div className="px-5 border-b border-zinc-100 flex items-center gap-4 overflow-x-auto bg-zinc-50/60 shrink-0">
                {data.sheets.map((sheet, idx) => (
                  <button
                    key={sheet.name}
                    type="button"
                    onClick={() => setSheetIdx(idx)}
                    className={`py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap -mb-px ${
                      idx === sheetIdx
                        ? 'border-zinc-950 text-zinc-950'
                        : 'border-transparent text-zinc-500 hover:text-zinc-900'
                    }`}
                  >
                    {sheet.name}
                    <span className="ml-1.5 font-mono text-[10px] text-zinc-400 tabular-nums">
                      {sheet.rows.length}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Body */}
            <div className="flex-1 overflow-auto p-5 bg-white">
              {loading ? (
                <div className="space-y-2.5">
                  <div className="h-8 rounded-lg bg-zinc-100 animate-pulse" />
                  <div className="h-8 rounded-lg bg-zinc-50 animate-pulse" />
                  <div className="h-8 rounded-lg bg-zinc-100/70 animate-pulse" />
                  <div className="h-8 rounded-lg bg-zinc-50 animate-pulse" />
                </div>
              ) : error ? (
                <div className="border border-red-200 bg-red-50 rounded-2xl p-4 flex items-start gap-2.5 text-xs text-red-800">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              ) : data?.kind === 'pdf' ? (
                pdfView === 'embed' ? (
                  <iframe
                    title={`Aperçu PDF ${data.name}`}
                    src={getWorkspaceRawUrl(apiBaseUrl, data.path)}
                    className="w-full h-[64dvh] rounded-2xl border border-zinc-200 bg-zinc-50"
                  />
                ) : (
                  <pre className="font-mono text-[12px] text-zinc-800 bg-zinc-50 border border-zinc-200/80 rounded-2xl p-4 whitespace-pre-wrap break-words leading-relaxed">
                    {data.content || '(Aucun texte extractible dans ce PDF)'}
                  </pre>
                )
              ) : data?.kind === 'text' ? (
                <pre className="font-mono text-[12px] text-zinc-800 bg-zinc-50 border border-zinc-200/80 rounded-2xl p-4 whitespace-pre-wrap break-words leading-relaxed">
                  {data.content || '(Fichier vide)'}
                </pre>
              ) : data && (data.kind === 'excel' || data.kind === 'csv') ? (
                tableRows.length === 0 ? (
                  <div className="py-12 text-center text-xs text-zinc-500">
                    Feuille vide.
                  </div>
                ) : (
                  <div className="border border-zinc-200/90 rounded-2xl overflow-auto">
                    <table className="w-full border-collapse text-xs">
                      <thead className="bg-zinc-50 sticky top-0">
                        <tr>
                          <th className="px-3 py-2 text-left font-mono text-[10.5px] font-medium text-zinc-400 border-b border-zinc-200 w-10">
                            #
                          </th>
                          {headerRow.map((cell, cIdx) => (
                            <th
                              key={cIdx}
                              className="px-3 py-2 text-left font-semibold text-zinc-900 border-b border-zinc-200 whitespace-nowrap"
                            >
                              {cell === null || cell === undefined ? '' : String(cell)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {bodyRows.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-zinc-50/80 transition-colors">
                            <td className="px-3 py-2 font-mono text-[10.5px] text-zinc-400 tabular-nums">
                              {rIdx + 2}
                            </td>
                            {headerRow.map((_, cIdx) => {
                              const val = row[cIdx];
                              const isNum = typeof val === 'number';
                              return (
                                <td
                                  key={cIdx}
                                  className={`px-3 py-2 text-zinc-800 whitespace-nowrap ${
                                    isNum ? 'font-mono tabular-nums text-zinc-950' : ''
                                  }`}
                                >
                                  {val === null || val === undefined ? '' : String(val)}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : null}

              {isTruncated && (
                <p className="mt-3 text-[11px] text-zinc-500">
                  Aperçu limité pour la rapidité. Cliquez sur{' '}
                  <span className="font-medium text-zinc-900">Télécharger</span>{' '}
                  pour obtenir le fichier complet.
                </p>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
