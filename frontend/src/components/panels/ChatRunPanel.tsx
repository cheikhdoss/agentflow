import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Square,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { BUILTIN_API_BASE } from '../../api/agentflowApi';
import { DEMO_PROMPT } from '../../data/demoWorkflow';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import type {
  AgentNodeData,
  InputNodeData,
  OutputNodeData,
  RunHistoryItem,
  TraceEvent,
} from '../../types/workflow';

interface ChatRunPanelProps {
  onOpenApiSettings: () => void;
}

const TOOL_HUMAN_LABELS: Record<string, string> = {
  excel_lister_feuilles: 'Lister les feuilles Excel',
  excel_lire_plage: 'Lire des cellules Excel',
  excel_ecrire_cellules: 'Écrire dans un classeur Excel',
  excel_ajouter_feuille: 'Ajouter une feuille Excel',
  excel_creer_classeur: 'Créer un classeur Excel',
  fs_lister: 'Explorer le dossier',
  fs_lire_texte: 'Lire un fichier texte',
  fs_ecrire_texte: 'Écrire un fichier texte',
  fs_creer_dossier: 'Créer un dossier',
  fs_deplacer: 'Déplacer un fichier',
  fs_supprimer: 'Supprimer un fichier',
};

function summarizeArgs(args: Record<string, unknown>): string {
  const keys = Object.keys(args);
  if (keys.length === 0) return '';
  const parts: string[] = [];
  for (const key of keys.slice(0, 2)) {
    const val = args[key];
    if (typeof val === 'string') {
      const clipped = val.length > 36 ? `${val.slice(0, 36)}…` : val;
      parts.push(`${key}: ${clipped}`);
    } else if (typeof val === 'number' || typeof val === 'boolean') {
      parts.push(`${key}: ${String(val)}`);
    }
  }
  return parts.join(' · ');
}

function formatJson(value: unknown): string {
  try {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (
        (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
        (trimmed.startsWith('[') && trimmed.endsWith(']'))
      ) {
        return JSON.stringify(JSON.parse(trimmed), null, 2);
      }
      return value;
    }
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function formatRunDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  return `${(bytes / 1024).toFixed(1)} Ko`;
}

function statusLabel(status: string): { text: string; tone: string } {
  switch (status) {
    case 'completed':
      return { text: 'Terminé', tone: 'text-emerald-700' };
    case 'waiting_approval':
      return { text: 'Validation HITL', tone: 'text-amber-700' };
    case 'running':
      return { text: 'En cours', tone: 'text-neutral-700' };
    case 'error':
      return { text: 'Erreur', tone: 'text-red-700' };
    default:
      return { text: status, tone: 'text-neutral-500' };
  }
}

function TimelineStep({
  event,
  isLast,
  outputFormat,
  onAllowOffTopicAndRetry,
  canRetryOffTopic,
}: {
  event: TraceEvent;
  isLast: boolean;
  outputFormat: 'markdown' | 'text';
  onAllowOffTopicAndRetry?: () => void;
  canRetryOffTopic?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);

  if (event.kind === 'user_prompt') {
    return (
      <div className="mb-4">
        <div className="ml-6 bg-neutral-900 text-white rounded-2xl rounded-tr-sm px-4 py-3 text-[12.5px] leading-relaxed shadow-xs">
          <div className="flex items-center justify-between text-[10.5px] text-neutral-400 mb-1">
            <span>Votre demande</span>
            <span className="font-mono tabular-nums">{event.timestamp}</span>
          </div>
          <p className="whitespace-pre-wrap">{event.content}</p>
        </div>
      </div>
    );
  }

  // Illustrated vertical process timeline items
  if (event.kind === 'node_start') {
    const meta =
      event.node === 'modele'
        ? {
            title: 'Réflexion du modèle LLM',
            sub: 'noeud modele',
            icon: <Cpu className="w-3.5 h-3.5" />,
            iconTone: 'bg-neutral-900 text-white',
          }
        : event.node === 'validation'
          ? {
              title: 'Contrôle de sécurité HITL',
              sub: 'noeud validation',
              icon: <ShieldAlert className="w-3.5 h-3.5" />,
              iconTone: 'bg-amber-100 text-amber-800',
            }
          : {
              title: 'Exécution des outils',
              sub: 'noeud outils',
              icon: <Wrench className="w-3.5 h-3.5" />,
              iconTone: 'bg-emerald-100 text-emerald-800',
            };

    return (
      <div className="relative flex gap-3 pb-3">
        {!isLast && (
          <div className="absolute left-[13px] top-7 bottom-0 w-px bg-neutral-200" />
        )}
        <div
          className={`relative z-10 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${meta.iconTone}`}
        >
          {meta.icon}
        </div>
        <div className="flex-1 min-w-0 pt-1 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="font-display text-[12px] font-semibold text-neutral-800">
              {meta.title}
            </span>
            <span className="ml-2 font-mono text-[10.5px] text-neutral-400">
              {meta.sub}
            </span>
          </div>
          <span className="font-mono text-[10.5px] text-neutral-400 tabular-nums shrink-0">
            {event.timestamp}
          </span>
        </div>
      </div>
    );
  }

  if (event.kind === 'tool_call') {
    const isExcel = event.toolCall.name.startsWith('excel_');
    const isFs = event.toolCall.name.startsWith('fs_');
    const humanTitle =
      TOOL_HUMAN_LABELS[event.toolCall.name] ?? event.toolCall.name;
    const summary = summarizeArgs(event.toolCall.args);

    return (
      <div className="relative flex gap-3 pb-3">
        {!isLast && (
          <div className="absolute left-[13px] top-7 bottom-0 w-px bg-neutral-200" />
        )}
        <div
          className={`relative z-10 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
            isExcel
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
              : isFs
                ? 'bg-amber-50 text-amber-700 border border-amber-200/80'
                : 'bg-neutral-100 text-neutral-700'
          }`}
        >
          {isExcel ? (
            <FileSpreadsheet className="w-3.5 h-3.5" />
          ) : isFs ? (
            <FolderOpen className="w-3.5 h-3.5" />
          ) : (
            <Wrench className="w-3.5 h-3.5" />
          )}
        </div>

        <div className="flex-1 min-w-0 bg-white border border-neutral-200/90 rounded-xl overflow-hidden shadow-[0_1px_3px_rgba(17,24,39,0.03)]">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="w-full px-3 py-2.5 text-left hover:bg-neutral-50/80 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-[12px] font-semibold text-neutral-900 truncate">
                {humanTitle}
              </span>
              {expanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              )}
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-neutral-500 font-mono truncate">
              <span>{event.toolCall.name}</span>
              {summary && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate text-neutral-400">{summary}</span>
                </>
              )}
            </div>
          </button>

          {expanded && (
            <pre className="px-3 py-2.5 bg-neutral-50 border-t border-neutral-100 font-mono text-[10.5px] text-neutral-700 overflow-x-auto leading-relaxed">
              {formatJson(event.toolCall.args)}
            </pre>
          )}
        </div>
      </div>
    );
  }

  if (event.kind === 'tool_result') {
    const isErr = event.toolResult.content.startsWith('Erreur');
    const preview =
      event.toolResult.content.length > 84
        ? `${event.toolResult.content.slice(0, 84)}…`
        : event.toolResult.content;

    return (
      <div className="relative flex gap-3 pb-3">
        {!isLast && (
          <div className="absolute left-[13px] top-7 bottom-0 w-px bg-neutral-200" />
        )}
        <div
          className={`relative z-10 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
            isErr
              ? 'bg-red-50 text-red-600 border border-red-200'
              : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
          }`}
        >
          {isErr ? (
            <AlertCircle className="w-3.5 h-3.5" />
          ) : (
            <Check className="w-3.5 h-3.5" />
          )}
        </div>

        <div className="flex-1 min-w-0 bg-neutral-50/80 border border-neutral-200/70 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="w-full px-3 py-2 text-left hover:bg-neutral-100/60 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-medium text-neutral-700 truncate">
                Retour · <span className="font-mono">{event.toolResult.name}</span>
              </span>
              {expanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              )}
            </div>
            {!expanded && (
              <p className="font-mono text-[10.5px] text-neutral-500 truncate mt-0.5">
                {preview}
              </p>
            )}
          </button>

          {expanded && (
            <pre className="px-3 py-2.5 bg-white border-t border-neutral-100 font-mono text-[10.5px] text-neutral-700 overflow-x-auto whitespace-pre-wrap break-words leading-relaxed">
              {formatJson(event.toolResult.content)}
            </pre>
          )}
        </div>
      </div>
    );
  }

  if (event.kind === 'interrupt') {
    return (
      <div className="relative flex gap-3 pb-3">
        {!isLast && (
          <div className="absolute left-[13px] top-7 bottom-0 w-px bg-amber-200" />
        )}
        <div className="relative z-10 w-7 h-7 rounded-lg bg-amber-100 text-amber-800 border border-amber-300 flex items-center justify-center shrink-0">
          <ShieldAlert className="w-3.5 h-3.5" />
        </div>
        <div className="flex-1 min-w-0 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 text-xs text-amber-950">
          <div className="font-display font-semibold text-[12px]">
            Pause validation humaine
          </div>
          <p className="text-[11.5px] text-amber-800 mt-0.5">
            {event.interrupt.tool_calls.length} opération
            {event.interrupt.tool_calls.length > 1 ? 's' : ''} d’écriture en
            attente de confirmation.
          </p>
        </div>
      </div>
    );
  }

  if (event.kind === 'decision') {
    return (
      <div className="relative flex gap-3 pb-3">
        {!isLast && (
          <div className="absolute left-[13px] top-7 bottom-0 w-px bg-neutral-200" />
        )}
        <div
          className={`relative z-10 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
            event.approved
              ? 'bg-emerald-600 text-white'
              : 'bg-red-600 text-white'
          }`}
        >
          {event.approved ? (
            <Check className="w-3.5 h-3.5" />
          ) : (
            <X className="w-3.5 h-3.5" />
          )}
        </div>
        <div className="flex-1 pt-1.5 text-xs font-medium text-neutral-800 flex items-center justify-between">
          <span>
            {event.approved
              ? 'Validation accordée — reprise des outils'
              : 'Action refusée — retour au modèle'}
          </span>
          <span className="font-mono text-[10.5px] text-neutral-400 tabular-nums">
            {event.timestamp}
          </span>
        </div>
      </div>
    );
  }

  if (event.kind === 'message') {
    const trimmedContent = event.content.trimStart();
    const isOffTopicRefusal = trimmedContent.startsWith('[HORS_CONTEXTE]');
    const displayContent = isOffTopicRefusal
      ? trimmedContent.replace(/^\[HORS_CONTEXTE\]\s*/i, '')
      : event.content;

    if (isOffTopicRefusal) {
      return (
        <div className="mt-2 mb-3 bg-amber-50/90 border border-amber-200 rounded-2xl px-4 py-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] text-amber-800 pb-2 border-b border-amber-200/70">
            <span className="inline-flex items-center gap-1.5 font-display font-semibold text-amber-950">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
              Hors contexte du workflow
            </span>
            <span className="font-mono tabular-nums opacity-75">
              {event.timestamp}
            </span>
          </div>
          <p className="text-[12.5px] text-amber-950 leading-relaxed whitespace-pre-wrap">
            {displayContent}
          </p>
          {canRetryOffTopic && onAllowOffTopicAndRetry && (
            <button
              type="button"
              onClick={onAllowOffTopicAndRetry}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium text-amber-950 bg-white border border-amber-300 hover:bg-amber-100/70 rounded-lg transition-colors"
            >
              <ShieldOff className="w-3.5 h-3.5 text-amber-700" />
              Autoriser hors contexte et relancer
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="mt-2 mb-3 bg-white border border-neutral-200 rounded-2xl px-4 py-3.5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
        <div className="flex items-center justify-between text-[11px] text-neutral-400 mb-2 pb-2 border-b border-neutral-100">
          <span className="font-display font-semibold text-neutral-800">
            Réponse finale
          </span>
          <span className="font-mono tabular-nums">{event.timestamp}</span>
        </div>
        {outputFormat === 'text' ? (
          <pre className="text-[12.5px] text-neutral-800 whitespace-pre-wrap font-sans leading-relaxed">
            {displayContent}
          </pre>
        ) : (
          <div className="af-markdown text-[12.5px] text-neutral-800">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {displayContent}
            </ReactMarkdown>
          </div>
        )}
      </div>
    );
  }

  if (event.kind === 'end') {
    const isErr = event.status === 'error';
    return (
      <div
        className={`flex items-center justify-between text-[11.5px] px-3 py-2 rounded-xl border ${
          isErr
            ? 'bg-red-50 border-red-200 text-red-800'
            : 'bg-emerald-50/70 border-emerald-200/80 text-emerald-900'
        }`}
      >
        <div className="flex items-center gap-1.5 font-medium">
          {isErr ? (
            <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          )}
          <span>{isErr ? event.error || 'Exécution échouée' : 'Processus terminé'}</span>
        </div>
        <span className="font-mono text-[10.5px] opacity-75 tabular-nums">
          {event.timestamp}
        </span>
      </div>
    );
  }

  return null;
}

function HistoryRow({
  item,
  outputFormat,
}: {
  item: RunHistoryItem;
  outputFormat: 'markdown' | 'text';
}) {
  const [open, setOpen] = useState(false);
  const st = statusLabel(item.status);

  return (
    <div className="border border-neutral-200/80 rounded-xl bg-white overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3.5 py-3 text-left hover:bg-neutral-50 transition-colors space-y-1"
      >
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className={`font-medium ${st.tone}`}>{st.text}</span>
          <span className="font-mono text-neutral-400 tabular-nums">
            {formatRunDate(item.created_at)}
          </span>
        </div>
        <p className="text-xs text-neutral-800 line-clamp-2 leading-snug">
          {item.message}
        </p>
      </button>

      {open && (
        <div className="px-3.5 py-3 border-t border-neutral-100 bg-neutral-50/60">
          {item.output ? (
            outputFormat === 'text' ? (
              <pre className="text-xs text-neutral-700 whitespace-pre-wrap font-sans leading-relaxed">
                {item.output}
              </pre>
            ) : (
              <div className="af-markdown text-xs text-neutral-700">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {item.output}
                </ReactMarkdown>
              </div>
            )
          ) : (
            <p className="text-xs text-neutral-400">Aucune sortie enregistrée.</p>
          )}
        </div>
      )}
    </div>
  );
}

export function ChatRunPanel({ onOpenApiSettings }: ChatRunPanelProps) {
  const nodes = useWorkflowStore((s) => s.nodes);
  const apiBaseUrl = useWorkflowStore((s) => s.apiBaseUrl);
  const chatTab = useWorkflowStore((s) => s.chatTab);
  const runStatus = useWorkflowStore((s) => s.runStatus);
  const traceEvents = useWorkflowStore((s) => s.traceEvents);
  const pendingInterrupt = useWorkflowStore((s) => s.pendingInterrupt);
  const runError = useWorkflowStore((s) => s.runError);
  const isSubmittingDecision = useWorkflowStore((s) => s.isSubmittingDecision);
  const runHistory = useWorkflowStore((s) => s.runHistory);
  const isLoadingHistory = useWorkflowStore((s) => s.isLoadingHistory);
  const workspaceFiles = useWorkflowStore((s) => s.workspaceFiles);
  const conversationHistory = useWorkflowStore((s) => s.conversationHistory);
  const allowOffTopic = useWorkflowStore((s) => s.allowOffTopic);

  const setChatTab = useWorkflowStore((s) => s.setChatTab);
  const runWorkflow = useWorkflowStore((s) => s.runWorkflow);
  const toggleAllowOffTopic = useWorkflowStore((s) => s.toggleAllowOffTopic);
  const allowOffTopicAndRetry = useWorkflowStore((s) => s.allowOffTopicAndRetry);
  const submitDecision = useWorkflowStore((s) => s.submitDecision);
  const stopActiveRun = useWorkflowStore((s) => s.stopActiveRun);
  const clearTrace = useWorkflowStore((s) => s.clearTrace);
  const fetchHistory = useWorkflowStore((s) => s.fetchHistory);
  const refreshWorkspaceFiles = useWorkflowStore((s) => s.refreshWorkspaceFiles);
  const resetWorkspace = useWorkflowStore((s) => s.resetWorkspace);

  const [prompt, setPrompt] = useState(DEMO_PROMPT);
  const [showFilesTab, setShowFilesTab] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  const inputWelcome = useMemo(() => {
    const inputNode = nodes.find((n) => n.type === 'input');
    return (inputNode?.data as InputNodeData | undefined)?.welcome_message ?? '';
  }, [nodes]);

  const memoryEnabled = useMemo(() => {
    const agentNode = nodes.find((n) => n.type === 'agent');
    return (agentNode?.data as AgentNodeData | undefined)?.memory !== false;
  }, [nodes]);

  const outputFormat = useMemo<'markdown' | 'text'>(() => {
    const outputNode = nodes.find((n) => n.type === 'output');
    return (outputNode?.data as OutputNodeData | undefined)?.format === 'text'
      ? 'text'
      : 'markdown';
  }, [nodes]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [traceEvents.length, pendingInterrupt]);

  const isRunning = runStatus === 'running' || runStatus === 'waiting_approval';
  const isBuiltinEngine = apiBaseUrl === BUILTIN_API_BASE;
  const turnCount = Math.floor(conversationHistory.length / 2);

  const handleRun = () => {
    if (!prompt.trim() || isRunning) return;
    const textToSend = prompt;
    setPrompt('');
    setShowFilesTab(false);
    void runWorkflow(textToSend);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleRun();
    }
  };

  const activeSubView = showFilesTab
    ? 'files'
    : chatTab === 'history'
      ? 'history'
      : 'live';

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Clean 3-tab selector */}
      <div className="px-4 py-2.5 border-b border-neutral-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-0.5 bg-neutral-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setShowFilesTab(false);
              setChatTab('live');
            }}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeSubView === 'live'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            Processus
          </button>

          {isBuiltinEngine && (
            <button
              type="button"
              onClick={() => {
                setShowFilesTab(true);
                void refreshWorkspaceFiles();
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeSubView === 'files'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-500 hover:text-neutral-900'
              }`}
            >
              Fichiers
              {workspaceFiles.length > 0 && (
                <span className="ml-1 font-mono text-[10.5px] text-neutral-400 tabular-nums">
                  {workspaceFiles.length}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setShowFilesTab(false);
              setChatTab('history');
            }}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeSubView === 'history'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            Historique
            {runHistory.length > 0 && (
              <span className="ml-1 font-mono text-[10.5px] text-neutral-400 tabular-nums">
                {runHistory.length}
              </span>
            )}
          </button>
        </div>

        {activeSubView === 'live' && traceEvents.length > 0 && (
          <button
            type="button"
            onClick={clearTrace}
            title="Effacer la trace"
            className="p-1.5 text-neutral-400 hover:text-neutral-800 hover:bg-neutral-100 rounded-lg transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}

        {activeSubView === 'files' && (
          <button
            type="button"
            onClick={() => void resetWorkspace()}
            title="Réinitialiser workspace avec notes_M2GL.xlsx"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 rounded-lg transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            Réinit.
          </button>
        )}

        {activeSubView === 'history' && (
          <button
            type="button"
            onClick={() => void fetchHistory()}
            disabled={isLoadingHistory}
            title="Rafraîchir"
            className="p-1.5 text-neutral-400 hover:text-neutral-800 hover:bg-neutral-100 rounded-lg transition-colors"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoadingHistory ? 'animate-spin' : ''}`}
            />
          </button>
        )}
      </div>

      {/* LIVE ILLUSTRATED PROCESS TIMELINE */}
      {activeSubView === 'live' && (
        <>
          <div className="flex-1 overflow-y-auto px-4 py-4">
            {traceEvents.length === 0 && (
              <div className="py-10 px-4 text-center space-y-2.5">
                <p className="font-display text-sm font-semibold text-neutral-900">
                  Exécution en direct
                </p>
                <p className="text-xs text-neutral-500 leading-relaxed max-w-[270px] mx-auto">
                  {inputWelcome ||
                    'Envoyez une demande pour suivre en temps réel la réflexion du LLM, les appels Excel/Fichiers et la validation humaine.'}
                </p>
              </div>
            )}

            <div>
              {traceEvents.map((ev, index) => (
                <TimelineStep
                  key={ev.id}
                  event={ev}
                  isLast={index === traceEvents.length - 1}
                  outputFormat={outputFormat}
                  canRetryOffTopic={!isRunning && !allowOffTopic && index >= traceEvents.length - 2}
                  onAllowOffTopicAndRetry={() => void allowOffTopicAndRetry()}
                />
              ))}
            </div>

            {runStatus === 'running' && (
              <div className="flex items-center gap-2 text-xs text-neutral-500 pl-1 pt-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-neutral-800" />
                <span>Le modèle LLM traite l’étape en cours…</span>
              </div>
            )}

            {runError && (
              <div className="mt-2 border border-red-200 bg-red-50 rounded-xl p-3 flex items-start gap-2 text-xs text-red-700 leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{runError}</span>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* HUMAN-IN-THE-LOOP APPROVAL CARD */}
          {pendingInterrupt && (
            <div className="mx-4 mb-3 border border-amber-300 bg-amber-50/95 rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-display text-xs font-semibold text-amber-950">
                    Confirmer les modifications ?
                  </div>
                  <p className="text-[11.5px] text-amber-800 mt-0.5">
                    L’agent demande votre autorisation avant d’écrire dans{' '}
                    <span className="font-mono">workspace/</span>.
                  </p>
                </div>
              </div>

              <div className="max-h-36 overflow-y-auto space-y-1.5">
                {pendingInterrupt.tool_calls.map((tc) => (
                  <div
                    key={tc.id}
                    className="bg-white border border-amber-200/90 rounded-xl p-2.5"
                  >
                    <div className="font-display text-[11.5px] font-semibold text-neutral-900">
                      {TOOL_HUMAN_LABELS[tc.name] ?? tc.name}
                    </div>
                    <div className="font-mono text-[10.5px] text-neutral-400">
                      {tc.name}
                    </div>
                    <pre className="mt-1.5 font-mono text-[10.5px] text-neutral-600 overflow-x-auto leading-relaxed">
                      {formatJson(tc.args)}
                    </pre>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isSubmittingDecision}
                  onClick={() => void submitDecision(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors disabled:opacity-60"
                >
                  {isSubmittingDecision ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  Approuver
                </button>
                <button
                  type="button"
                  disabled={isSubmittingDecision}
                  onClick={() => void submitDecision(false)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 hover:bg-neutral-50 rounded-xl transition-colors disabled:opacity-60"
                >
                  <X className="w-3.5 h-3.5" />
                  Refuser
                </button>
              </div>
            </div>
          )}

          {/* Prompt Composer */}
          <div className="p-4 border-t border-neutral-100 bg-white space-y-2">
            <div className="flex items-center justify-between text-[11px] text-neutral-400 px-0.5">
              <span className="truncate">
                {isBuiltinEngine ? 'Serveur intégré · LLM réel' : apiBaseUrl}
                {memoryEnabled && turnCount > 0
                  ? ` · Mémoire (${turnCount} échange${turnCount > 1 ? 's' : ''})`
                  : memoryEnabled
                    ? ' · Mémoire active'
                    : ''}
              </span>
              <button
                type="button"
                onClick={onOpenApiSettings}
                className="text-neutral-500 hover:text-neutral-900 transition-colors shrink-0 ml-2"
              >
                Changer
              </button>
            </div>

            <div className="bg-neutral-50 border border-neutral-200 rounded-2xl focus-within:bg-white focus-within:border-neutral-900 transition-colors p-2.5">
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isRunning}
                aria-label="Votre instruction"
                placeholder="Demandez n'importe quoi à l'agent sur workspace/…"
                className="w-full text-xs text-neutral-900 bg-transparent focus:outline-none resize-none leading-relaxed disabled:opacity-60"
              />

              <div className="flex items-center justify-between gap-2 pt-1.5 mt-1 border-t border-neutral-100">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={toggleAllowOffTopic}
                    aria-pressed={allowOffTopic}
                    title={
                      allowOffTopic
                        ? 'Hors contexte autorisé : le LLM peut répondre à des questions en dehors du workflow.'
                        : 'Mode strict : le LLM refuse toute question en dehors du workflow. Cliquez pour autoriser.'
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      allowOffTopic
                        ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100/70'
                        : 'bg-white border-neutral-200 text-neutral-600 hover:border-neutral-400 hover:text-neutral-900'
                    }`}
                  >
                    {allowOffTopic ? (
                      <ShieldOff className="w-3 h-3 text-amber-700 shrink-0" />
                    ) : (
                      <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                    )}
                    <span>
                      {allowOffTopic ? 'Hors contexte : ON' : 'Hors contexte : OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPrompt(DEMO_PROMPT)}
                    className="text-[11px] text-neutral-400 hover:text-neutral-800 transition-colors whitespace-nowrap"
                  >
                    Exemple
                  </button>
                </div>

                {isRunning ? (
                  <button
                    type="button"
                    onClick={stopActiveRun}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors shrink-0"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    Arrêter
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleRun}
                    disabled={!prompt.trim()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-neutral-900 hover:bg-neutral-800 rounded-lg transition-colors disabled:opacity-40 shrink-0"
                  >
                    <span>Exécuter</span>
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* LIVE SANDBOX WORKSPACE FILES VIEW */}
      {activeSubView === 'files' && (
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
          <div className="text-[11.5px] text-neutral-500 leading-relaxed">
            Fichiers réels du dossier <span className="font-mono text-neutral-800">workspace/</span> manipulés par les outils Excel et Fichiers.
          </div>

          {workspaceFiles.length === 0 ? (
            <div className="py-10 text-center text-xs text-neutral-400">
              Dossier vide.
            </div>
          ) : (
            <div className="divide-y divide-neutral-100 border border-neutral-200/80 rounded-xl bg-white overflow-hidden">
              {workspaceFiles.map((file) => {
                const isXlsx = file.name.endsWith('.xlsx');
                return (
                  <div
                    key={file.relativePath}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {file.type === 'directory' ? (
                        <Folder className="w-4 h-4 text-amber-600 shrink-0" />
                      ) : isXlsx ? (
                        <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-neutral-400 shrink-0" />
                      )}
                      <span className="font-mono text-[11.5px] text-neutral-800 truncate">
                        {file.relativePath}
                      </span>
                    </div>
                    {file.type === 'file' && (
                      <span className="font-mono text-[10.5px] text-neutral-400 tabular-nums shrink-0">
                        {formatBytes(file.size)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* HISTORY VIEW */}
      {activeSubView === 'history' && (
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5">
          {isLoadingHistory ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-16 rounded-xl border border-neutral-200 bg-neutral-100/70 animate-pulse"
                />
              ))}
            </div>
          ) : runHistory.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <Clock className="w-5 h-5 text-neutral-300 mx-auto" />
              <div className="font-display text-xs font-semibold text-neutral-700">
                Aucune exécution
              </div>
              <p className="text-[11.5px] text-neutral-400">
                Vos lancements apparaîtront ici.
              </p>
            </div>
          ) : (
            runHistory.map((item) => (
              <HistoryRow
                key={item.id}
                item={item}
                outputFormat={outputFormat}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}
