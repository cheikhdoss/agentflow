import { useMemo } from 'react';
import {
  Check,
  Cpu,
  FileOutput,
  Loader2,
  MessageSquareText,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import { GlassButton } from '../liquid-glass/glass-button';

type StageKey = 'input' | 'modele' | 'validation' | 'outils' | 'output';

export function ProcessFlowHud() {
  const runStatus = useWorkflowStore((s) => s.runStatus);
  const visualFlowStage = useWorkflowStore((s) => s.visualFlowStage);
  const visualToolName = useWorkflowStore((s) => s.visualToolName);
  const traceEvents = useWorkflowStore((s) => s.traceEvents);
  const currentRunStartIndex = useWorkflowStore((s) => s.currentRunStartIndex);
  const pendingInterrupt = useWorkflowStore((s) => s.pendingInterrupt);
  const isSubmittingDecision = useWorkflowStore((s) => s.isSubmittingDecision);
  const submitDecision = useWorkflowStore((s) => s.submitDecision);

  const currentTurnEvents = useMemo(
    () => traceEvents.slice(currentRunStartIndex),
    [traceEvents, currentRunStartIndex]
  );

  if (runStatus === 'idle' && traceEvents.length === 0) return null;

  const isToolStage =
    visualFlowStage === 'tool_excel_call' ||
    visualFlowStage === 'tool_excel_return' ||
    visualFlowStage === 'tool_fs_call' ||
    visualFlowStage === 'tool_fs_return';

  const hasTools = currentTurnEvents.some(
    (e) => e.kind === 'tool_call' || e.kind === 'tool_result'
  );
  const hasValidation = currentTurnEvents.some(
    (e) => e.kind === 'interrupt' || e.kind === 'decision'
  );
  const isFinished =
    runStatus === 'completed' && visualFlowStage === 'idle';

  const getStageState = (
    key: StageKey
  ): 'active' | 'waiting' | 'done' | 'idle' => {
    if (key === 'input') {
      return visualFlowStage === 'input_to_agent' ? 'active' : 'done';
    }
    if (key === 'modele') {
      if (visualFlowStage === 'agent_thinking') return 'active';
      if (visualFlowStage === 'input_to_agent') return 'idle';
      if (
        isFinished ||
        isToolStage ||
        visualFlowStage === 'waiting_approval' ||
        visualFlowStage === 'agent_to_output'
      ) {
        return 'done';
      }
      return 'idle';
    }
    if (key === 'validation') {
      if (visualFlowStage === 'waiting_approval') return 'waiting';
      if (hasValidation) return 'done';
      return 'idle';
    }
    if (key === 'outils') {
      if (isToolStage) return 'active';
      if (
        hasTools &&
        (visualFlowStage === 'agent_to_output' ||
          isFinished ||
          visualFlowStage === 'agent_thinking')
      ) {
        return 'done';
      }
      return 'idle';
    }
    if (key === 'output') {
      if (visualFlowStage === 'agent_to_output') return 'active';
      if (isFinished) return 'done';
      return 'idle';
    }
    return 'idle';
  };

  const stages: Array<{
    key: StageKey;
    label: string;
    detail?: string;
    icon: typeof Cpu;
  }> = [
    { key: 'input', label: 'Entrée', icon: MessageSquareText },
    { key: 'modele', label: 'Agent LLM', icon: Cpu },
    { key: 'validation', label: 'Validation', icon: ShieldAlert },
    {
      key: 'outils',
      label: 'Outils',
      detail: isToolStage && visualToolName ? visualToolName : undefined,
      icon: Wrench,
    },
    { key: 'output', label: 'Réponse', icon: FileOutput },
  ];

  return (
    <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 pointer-events-auto max-w-[94%] flex flex-col items-center gap-2.5">
      {/* Crisp floating white stepper matching the node visual language (no scrollbars, no nested pill clutter) */}
      <nav
        aria-label="Progression de l'exécution"
        className="bg-white/95 backdrop-blur-md border border-white/85 rounded-2xl px-2.5 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,1),0_18px_40px_-10px_rgba(0,0,0,0.65),0_0_0_1px_rgba(255,255,255,0.14)] flex items-center gap-1"
      >
        {stages.map((stage, idx) => {
          const state = getStageState(stage.key);
          const Icon = stage.icon;

          const stepClass =
            state === 'waiting'
              ? 'bg-amber-50 text-amber-950 border border-amber-300/90 px-2.5 py-1 rounded-xl font-semibold'
              : state === 'active'
                ? 'bg-zinc-950 text-white border border-zinc-950 px-2.5 py-1 rounded-xl font-medium shadow-xs'
                : state === 'done'
                  ? 'text-zinc-900 px-2 py-1 rounded-xl font-medium'
                  : 'text-zinc-400 px-2 py-1 rounded-xl font-normal';

          return (
            <div key={stage.key} className="flex items-center gap-1 shrink-0">
              <div
                aria-current={state === 'active' || state === 'waiting' ? 'step' : undefined}
                className={`flex items-center gap-1.5 text-[11.5px] leading-none transition-all duration-200 whitespace-nowrap ${stepClass}`}
              >
                {state === 'active' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-emerald-400" />
                ) : state === 'waiting' ? (
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                ) : state === 'done' ? (
                  <span className="w-4 h-4 rounded-full bg-emerald-50 border border-emerald-200/80 flex items-center justify-center shrink-0">
                    <Check className="w-2.5 h-2.5 text-emerald-600 stroke-[2.5]" />
                  </span>
                ) : (
                  <Icon className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                )}

                <span>{stage.label}</span>

                {stage.detail && (
                  <span className="font-mono text-[10.5px] text-emerald-300 max-w-[120px] truncate">
                    · {stage.detail}
                  </span>
                )}
              </div>

              {idx < stages.length - 1 && (
                <div
                  aria-hidden="true"
                  className={`w-3.5 h-px transition-colors duration-200 ${
                    state === 'done' ? 'bg-emerald-400' : 'bg-zinc-200'
                  }`}
                />
              )}
            </div>
          );
        })}
      </nav>

      {/* Pure White Floating HITL Approval Bar */}
      {pendingInterrupt && (
        <div className="bg-white border border-amber-300 rounded-2xl px-4 py-3 shadow-[0_24px_56px_-12px_rgba(0,0,0,0.72)] flex flex-wrap items-center gap-3.5 max-w-[660px]">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <div className="w-7 h-7 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldAlert className="w-4 h-4 text-amber-700" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-950">
                {pendingInterrupt.tool_calls.some(
                  (tc) =>
                    tc.operation === 'write' ||
                    tc.name.includes('ecrire') ||
                    tc.name.includes('creer') ||
                    tc.name.includes('ajouter') ||
                    tc.name.includes('deplacer') ||
                    tc.name.includes('supprimer')
                )
                  ? 'Approbation humaine requise · Écriture'
                  : 'Approbation humaine requise · Lecture'}
              </div>
              <div className="font-mono text-[11px] text-amber-800 truncate mt-0.5">
                {pendingInterrupt.tool_calls
                  .map((tc) => `${tc.name}(${Object.values(tc.args).slice(0, 2).join(', ')})`)
                  .join(' · ')}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <GlassButton
              material="tinted"
              size="sm"
              tempo="quick"
              disabled={isSubmittingDecision}
              onClick={() => void submitDecision(true)}
              icon={
                isSubmittingDecision ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )
              }
              iconPosition="start"
              className="bg-emerald-600 text-white"
            >
              Approuver
            </GlassButton>
            <button
              type="button"
              disabled={isSubmittingDecision}
              onClick={() => void submitDecision(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-full transition-colors active:scale-[0.98] disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" />
              Refuser
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
