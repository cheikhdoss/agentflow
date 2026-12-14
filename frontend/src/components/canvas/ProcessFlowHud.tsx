import { useMemo } from 'react';
import {
  Check,
  Cpu,
  FileOutput,
  Loader2,
  MessageSquareText,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { useWorkflowStore } from '../../store/useWorkflowStore';

type StageKey = 'input' | 'modele' | 'validation' | 'outils' | 'output';

export function ProcessFlowHud() {
  const runStatus = useWorkflowStore((s) => s.runStatus);
  const visualFlowStage = useWorkflowStore((s) => s.visualFlowStage);
  const visualToolName = useWorkflowStore((s) => s.visualToolName);
  const traceEvents = useWorkflowStore((s) => s.traceEvents);
  const currentRunStartIndex = useWorkflowStore((s) => s.currentRunStartIndex);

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
      if (hasTools && (visualFlowStage === 'agent_to_output' || isFinished || visualFlowStage === 'agent_thinking')) {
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
    <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 pointer-events-auto max-w-[94%]">
      <div className="bg-white/95 backdrop-blur-xs border border-neutral-200/90 rounded-2xl px-3.5 py-2 shadow-[0_4px_20px_rgba(17,24,39,0.06)] flex items-center gap-1.5 overflow-x-auto">
        {stages.map((stage, idx) => {
          const state = getStageState(stage.key);
          const Icon = stage.icon;

          const itemStyle =
            state === 'waiting'
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : state === 'active'
                ? 'bg-neutral-900 border-neutral-900 text-white'
                : state === 'done'
                  ? 'bg-emerald-50/70 border-emerald-200/80 text-emerald-900'
                  : 'bg-transparent border-transparent text-neutral-400';

          return (
            <div key={stage.key} className="flex items-center gap-1.5 shrink-0">
              <div
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11.5px] font-medium transition-all duration-150 whitespace-nowrap ${itemStyle}`}
              >
                {state === 'active' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : state === 'done' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{stage.label}</span>
                {stage.detail && (
                  <span className="font-mono text-[10.5px] opacity-80 max-w-[130px] truncate">
                    · {stage.detail}
                  </span>
                )}
              </div>

              {idx < stages.length - 1 && (
                <div
                  className={`w-3 h-px ${
                    state === 'done' ? 'bg-emerald-300' : 'bg-neutral-200'
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
