import { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useWorkflowStore } from '../../store/useWorkflowStore';

export function ToastBanner() {
  const notice = useWorkflowStore((s) => s.notice);
  const clearNotice = useWorkflowStore((s) => s.clearNotice);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => {
      clearNotice();
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [notice, clearNotice]);

  if (!notice) return null;

  const styles =
    notice.type === 'success'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
      : notice.type === 'error'
        ? 'bg-red-50 border-red-200 text-red-900'
        : 'bg-slate-900 border-slate-800 text-white';

  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-md w-[90%] pointer-events-none">
      <div
        role="status"
        className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border shadow-md text-xs font-medium ${styles}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          ) : notice.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-slate-300 shrink-0" />
          )}
          <span className="leading-snug">{notice.message}</span>
        </div>
        <button
          type="button"
          onClick={clearNotice}
          aria-label="Fermer la notification"
          className="p-0.5 opacity-70 hover:opacity-100 transition-opacity shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
