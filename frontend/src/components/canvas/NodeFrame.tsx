import { useMemo, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { useWorkflowStore } from '../../store/useWorkflowStore';

interface NodeFrameProps {
  id: string;
  title: string;
  subtitle?: string;
  icon: ReactNode;
  iconToneClass: string;
  emphasis?: 'core' | 'standard';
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
  emphasis = 'standard',
  selected = false,
  liveState = 'idle',
  liveLabel,
  widthClass = 'w-[236px]',
  children,
}: NodeFrameProps) {
  const validationErrors = useWorkflowStore((s) => s.validationErrors);
  const errors = useMemo(
    () => validationErrors.filter((e) => e.node_id === id),
    [validationErrors, id]
  );
  const hasError = errors.length > 0;

  let containerStyle =
    emphasis === 'core'
      ? 'bg-white border-white/95 ring-1 ring-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,1),0_26px_54px_-16px_rgba(0,0,0,0.78)]'
      : 'bg-white border-white/85 ring-1 ring-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,1),0_20px_44px_-14px_rgba(0,0,0,0.68)]';

  if (liveState === 'waiting') {
    containerStyle =
      'bg-white border-amber-400 ring-4 ring-amber-400/35 shadow-[0_24px_50px_-12px_rgba(217,119,6,0.45)]';
  } else if (liveState === 'active') {
    containerStyle =
      'bg-white border-emerald-400 ring-4 ring-emerald-400/30 shadow-[0_24px_50px_-12px_rgba(5,150,105,0.42)]';
  } else if (hasError) {
    containerStyle =
      'bg-white border-red-400 ring-4 ring-red-400/30 shadow-[0_20px_44px_-12px_rgba(220,38,38,0.38)]';
  } else if (selected) {
    containerStyle =
      'bg-white border-emerald-500 ring-4 ring-emerald-500/25 shadow-[0_28px_56px_-14px_rgba(0,0,0,0.8)]';
  }

  return (
    <div
      className={`${widthClass} rounded-2xl border transition-all duration-200 overflow-hidden ${containerStyle}`}
    >
      {/* Pure White Header */}
      <div className="px-4 py-3.5 bg-white">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconToneClass}`}
          >
            {icon}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-semibold tracking-tight text-zinc-950 leading-tight truncate">
              {title}
            </div>
            {subtitle && (
              <div className="font-mono text-[10.5px] text-zinc-500 truncate mt-0.5">
                {subtitle}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Body / Technical Specs */}
      {children && (
        <div className="px-4 py-2.5 border-t border-zinc-100 bg-zinc-50/55">
          {children}
        </div>
      )}

      {/* Live Execution / HITL Status Bar */}
      {liveState !== 'idle' && liveLabel && (
        <div
          className={`flex items-center gap-1.5 px-4 py-2 text-[11.5px] font-medium border-t ${
            liveState === 'waiting'
              ? 'bg-amber-50 text-amber-900 border-amber-200'
              : 'bg-emerald-50 text-emerald-900 border-emerald-200'
          }`}
        >
          {liveState === 'waiting' ? (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-700" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
          )}
          <span className="truncate">{liveLabel}</span>
        </div>
      )}

      {/* Validation Errors */}
      {hasError && (
        <div className="px-4 py-2 bg-red-50 border-t border-red-200 space-y-1">
          {errors.map((err, idx) => (
            <div
              key={`${err.node_id}-${idx}`}
              className="flex items-start gap-1.5 text-[11px] text-red-700 leading-snug"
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
