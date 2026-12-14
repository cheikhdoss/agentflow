import { useMemo, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { useWorkflowStore } from '../../store/useWorkflowStore';

interface NodeFrameProps {
  id: string;
  title: string;
  subtitle?: string;
  icon: ReactNode;
  iconToneClass: string;
  selected?: boolean;
  liveState?: 'idle' | 'active' | 'waiting';
  liveLabel?: string;
  widthClass?: string;
  children?: ReactNode;
}

export function NodeFrame({
  id,
  title,
  subtitle,
  icon,
  iconToneClass,
  selected = false,
  liveState = 'idle',
  liveLabel,
  widthClass = 'w-[228px]',
  children,
}: NodeFrameProps) {
  const validationErrors = useWorkflowStore((s) => s.validationErrors);
  const errors = useMemo(
    () => validationErrors.filter((e) => e.node_id === id),
    [validationErrors, id]
  );
  const hasError = errors.length > 0;

  let containerStyle =
    'bg-white border-neutral-200/90 hover:border-neutral-300 shadow-[0_2px_8px_rgba(17,24,39,0.04)]';

  if (liveState === 'waiting') {
    containerStyle =
      'bg-amber-50/80 border-amber-500 ring-4 ring-amber-500/15 shadow-[0_6px_20px_rgba(217,119,6,0.12)]';
  } else if (liveState === 'active') {
    containerStyle =
      'bg-emerald-50/40 border-emerald-600 ring-4 ring-emerald-600/15 shadow-[0_6px_20px_rgba(22,163,74,0.10)]';
  } else if (hasError) {
    containerStyle =
      'bg-red-50/40 border-red-500 ring-4 ring-red-500/10 shadow-[0_4px_14px_rgba(220,38,38,0.08)]';
  } else if (selected) {
    containerStyle =
      'bg-white border-neutral-900 ring-4 ring-neutral-900/8 shadow-[0_6px_18px_rgba(17,24,39,0.08)]';
  }

  return (
    <div
      className={`${widthClass} rounded-2xl border transition-all duration-150 ${containerStyle}`}
    >
      <div className="px-4 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconToneClass}`}
          >
            {icon}
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-display text-[13.5px] font-semibold text-neutral-900 leading-tight truncate">
              {title}
            </div>
            {subtitle && (
              <div className="text-[11.5px] text-neutral-500 truncate mt-0.5">
                {subtitle}
              </div>
            )}
          </div>
        </div>

        {children && <div className="mt-3 pt-2.5 border-t border-neutral-100">{children}</div>}
      </div>

      {liveState !== 'idle' && liveLabel && (
        <div
          className={`flex items-center gap-1.5 px-4 py-2 text-[11.5px] font-medium border-t rounded-b-2xl ${
            liveState === 'waiting'
              ? 'bg-amber-100/80 text-amber-900 border-amber-200'
              : 'bg-emerald-50 text-emerald-800 border-emerald-200/70'
          }`}
        >
          {liveState === 'waiting' ? (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-700" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
          )}
          <span className="truncate">{liveLabel}</span>
        </div>
      )}

      {hasError && (
        <div className="px-4 py-2.5 bg-red-50 border-t border-red-200 rounded-b-2xl space-y-1">
          {errors.map((err, idx) => (
            <div
              key={`${err.node_id}-${idx}`}
              className="flex items-start gap-1.5 text-[11.5px] text-red-700 leading-snug"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
              <span>{err.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
