import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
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
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  Loader2,
  Paperclip,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Square,
  Trash2,
  Upload,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  BUILTIN_API_BASE,
  deleteWorkspaceFile,
  getWorkspaceDownloadUrl,
  uploadWorkspaceFile,
} from '../../api/agentflowApi';
import { DEMO_PROMPT } from '../../data/demoWorkflow';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import type {
  AgentNodeData,
  ApprovalMode,
  InputNodeData,
  OutputNodeData,
  RunHistoryItem,
  TraceEvent,
} from '../../types/workflow';
import { GlassButton } from '../liquid-glass/glass-button';
import { WorkspacePreviewModal } from './WorkspacePreviewModal';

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

const WRITE_TOOLS = new Set([
  'excel_ecrire_cellules',
  'excel_ajouter_feuille',
  'excel_creer_classeur',
  'fs_ecrire_texte',
  'fs_creer_dossier',
  'fs_deplacer',
  'fs_supprimer',
]);

function isWriteCall(tc: { name: string; operation?: 'read' | 'write' }): boolean {
  if (tc.operation) return tc.operation === 'write';
  return WRITE_TOOLS.has(tc.name);
}

const APPROVAL_MODE_OPTIONS: Array<{
  id: ApprovalMode;
  label: string;
  hint: string;
}> = [
  {
    id: 'turbo',
    label: 'Turbo',
    hint: 'Aucune pause — exécution automatique lecture & écriture',
  },
  {
    id: 'write',
    label: 'Écritures',
    hint: 'Approbation humaine avant chaque écriture ou déplacement',
  },
  {
    id: 'all',
    label: 'Chaque action',
    hint: 'Approbation humaine à chaque lecture et écriture de fichier',
  },
];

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
      return { text: 'En cours', tone: 'text-zinc-900' };
    case 'error':
      return { text: 'Erreur', tone: 'text-red-700' };
    default:
      return { text: status, tone: 'text-zinc-500' };
  }
}

function TimelineStep({
  event,
  isLast,
  outputFormat,
  apiBaseUrl,
  generatedFilePath,
  onPreviewFile,
  onAllowOffTopicAndRetry,
  canRetryOffTopic,
}: {
  event: TraceEvent;
  isLast: boolean;
  outputFormat: 'markdown' | 'text';
  apiBaseUrl: string;
  generatedFilePath?: string | null;
  onPreviewFile?: (path: string) => void;
  onAllowOffTopicAndRetry?: () => void;
  canRetryOffTopic?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);

  if (event.kind === 'user_prompt') {
    return (
      <div className="mb-4">
        <div className="ml-6 bg-zinc-950 text-white rounded-2xl rounded-tr-sm px-4 py-3 text-[12.5px] leading-relaxed shadow-[0_10px_28px_-12px_rgba(9,9,11,0.4)]">
          <div className="flex items-center justify-between text-[10.5px] text-zinc-400 mb-1">
            <span>Votre demande</span>
            <span className="font-mono tabular-nums">{event.timestamp}</span>
          </div>
          <p className="whitespace-pre-wrap">{event.content}</p>
        </div>
      </div>
    );
  }

  if (event.kind === 'node_start') {
    const meta =
      event.node === 'modele'
        ? {
            title: 'Réflexion du modèle LLM',
            sub: 'noeud modele',
            icon: <Cpu className="w-3.5 h-3.5" />,
            iconTone: 'bg-zinc-950 text-white',
          }
        : event.node === 'validation'
          ? {
              title: 'Contrôle de sécurité HITL',
              sub: 'noeud validation',
              icon: <ShieldAlert className="w-3.5 h-3.5" />,
              iconTone: 'bg-amber-100 text-amber-800 border border-amber-200',
            }
          : {
              title: 'Exécution des outils',
              sub: 'noeud outils',
              icon: <Wrench className="w-3.5 h-3.5" />,
              iconTone: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
            };

    return (
      <div className="relative flex gap-3 pb-3">
        {!isLast && (
          <div className="absolute left-[13px] top-7 bottom-0 w-px bg-zinc-200" />
        )}
        <div
          className={`relative z-10 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${meta.iconTone}`}
        >
          {meta.icon}
        </div>
        <div className="flex-1 min-w-0 pt-1 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[12px] font-semibold text-zinc-900">
              {meta.title}
            </span>
            <span className="ml-2 font-mono text-[10.5px] text-zinc-500">
              {meta.sub}
            </span>
          </div>
          <span className="font-mono text-[10.5px] text-zinc-400 tabular-nums shrink-0">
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
          <div className="absolute left-[13px] top-7 bottom-0 w-px bg-zinc-200" />
        )}
        <div
          className={`relative z-10 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
            isExcel
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : isFs
                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                : 'bg-zinc-100 text-zinc-700 border border-zinc-200'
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

        <div className="flex-1 min-w-0 bg-white border border-zinc-200/90 rounded-2xl overflow-hidden shadow-[0_6px_18px_-12px_rgba(0,0,0,0.08)]">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="w-full px-3 py-2.5 text-left hover:bg-zinc-50 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-zinc-950 truncate">
                {humanTitle}
              </span>
              {expanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              )}
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-zinc-500 font-mono truncate">
              <span className="text-zinc-700">{event.toolCall.name}</span>
              {summary && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{summary}</span>
                </>
              )}
            </div>
          </button>

          {expanded && (
            <pre className="px-3 py-2.5 bg-zinc-50 border-t border-zinc-100 font-mono text-[10.5px] text-zinc-700 overflow-x-auto leading-relaxed">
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
          <div className="absolute left-[13px] top-7 bottom-0 w-px bg-zinc-200" />
        )}
        <div
          className={`relative z-10 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
            isErr
              ? 'bg-red-50 text-red-600 border border-red-200'
              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
          }`}
        >
          {isErr ? (
            <AlertCircle className="w-3.5 h-3.5" />
          ) : (
            <Check className="w-3.5 h-3.5" />
          )}
        </div>

        <div className="flex-1 min-w-0 bg-zinc-50/80 border border-zinc-200/80 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="w-full px-3 py-2 text-left hover:bg-zinc-100/70 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-medium text-zinc-800 truncate">
                Retour · <span className="font-mono text-zinc-600">{event.toolResult.name}</span>
              </span>
              {expanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              )}
            </div>
            {!expanded && (
              <p className="font-mono text-[10.5px] text-zinc-500 truncate mt-0.5">
                {preview}
              </p>
            )}
          </button>

          {expanded && (
            <pre className="px-3 py-2.5 bg-white border-t border-zinc-100 font-mono text-[10.5px] text-zinc-700 overflow-x-auto whitespace-pre-wrap break-words leading-relaxed">
              {formatJson(event.toolResult.content)}
            </pre>
          )}

          {!isErr && generatedFilePath && onPreviewFile && (
            <div className="px-3 py-2 bg-white border-t border-zinc-100 flex items-center justify-between gap-2">
              <span className="font-mono text-[10.5px] text-zinc-700 truncate">
                {generatedFilePath}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onPreviewFile(generatedFilePath)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-zinc-800 bg-zinc-100 hover:bg-zinc-200 rounded-lg transition-colors"
                >
                  <Eye className="w-3 h-3" />
                  Aperçu
                </button>
                <a
                  href={getWorkspaceDownloadUrl(apiBaseUrl, generatedFilePath)}
                  download={generatedFilePath.split('/').pop()}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-white bg-zinc-950 hover:bg-zinc-800 rounded-lg transition-colors"
                >
                  <Download className="w-3 h-3" />
                  Télécharger
                </a>
              </div>
            </div>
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
        <div className="flex-1 min-w-0 bg-amber-50 border border-amber-200 rounded-2xl px-3 py-2.5 text-xs text-amber-950">
          <div className="font-semibold text-[12px]">
            Pause validation humaine
          </div>
          <p className="text-[11.5px] text-amber-800 mt-0.5">
            {event.interrupt.tool_calls.length} action
            {event.interrupt.tool_calls.length > 1 ? 's' : ''} (
            {event.interrupt.tool_calls.some(isWriteCall)
              ? event.interrupt.tool_calls.every(isWriteCall)
                ? 'écriture'
                : 'lecture + écriture'
              : 'lecture'}
            ) en attente de confirmation.
          </p>
        </div>
      </div>
    );
  }

  if (event.kind === 'decision') {
    return (
      <div className="relative flex gap-3 pb-3">
        {!isLast && (
          <div className="absolute left-[13px] top-7 bottom-0 w-px bg-zinc-200" />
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
        <div className="flex-1 pt-1.5 text-xs font-medium text-zinc-900 flex items-center justify-between">
          <span>
            {event.approved
              ? 'Validation accordée — reprise des outils'
              : 'Action refusée — retour au modèle'}
          </span>
          <span className="font-mono text-[10.5px] text-zinc-400 tabular-nums">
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
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-950">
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium text-amber-950 bg-white border border-amber-300 hover:bg-amber-100/70 rounded-xl transition-colors"
            >
              <ShieldOff className="w-3.5 h-3.5 text-amber-700" />
              Autoriser hors contexte et relancer
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="mt-2 mb-3 bg-white border border-zinc-200 rounded-2xl px-4 py-3.5 shadow-[0_12px_30px_-16px_rgba(0,0,0,0.08)]">
        <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-2 pb-2 border-b border-zinc-100">
          <span className="font-semibold text-zinc-900">Réponse finale</span>
          <span className="font-mono tabular-nums">{event.timestamp}</span>
        </div>
        {outputFormat === 'text' ? (
          <pre className="text-[12.5px] text-zinc-800 whitespace-pre-wrap font-sans leading-relaxed">
            {displayContent}
          </pre>
        ) : (
          <div className="af-markdown text-[12.5px] text-zinc-800">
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
            : 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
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
    <div className="border border-zinc-200/80 rounded-2xl bg-white overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3.5 py-3 text-left hover:bg-zinc-50 transition-colors space-y-1"
      >
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className={`font-medium ${st.tone}`}>{st.text}</span>
          <span className="font-mono text-zinc-400 tabular-nums">
            {formatRunDate(item.created_at)}
          </span>
        </div>
        <p className="text-xs text-zinc-800 line-clamp-2 leading-snug">
          {item.message}
        </p>
      </button>

      {open && (
        <div className="px-3.5 py-3 border-t border-zinc-100 bg-zinc-50/70">
          {item.output ? (
            outputFormat === 'text' ? (
              <pre className="text-xs text-zinc-700 whitespace-pre-wrap font-sans leading-relaxed">
                {item.output}
              </pre>
            ) : (
              <div className="af-markdown text-xs text-zinc-700">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {item.output}
                </ReactMarkdown>
              </div>
            )
          ) : (
            <p className="text-xs text-zinc-400">Aucune sortie enregistrée.</p>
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
  const approvalMode = useWorkflowStore((s) => s.approvalMode);

  const setChatTab = useWorkflowStore((s) => s.setChatTab);
  const runWorkflow = useWorkflowStore((s) => s.runWorkflow);
  const toggleAllowOffTopic = useWorkflowStore((s) => s.toggleAllowOffTopic);
  const setApprovalMode = useWorkflowStore((s) => s.setApprovalMode);
  const allowOffTopicAndRetry = useWorkflowStore((s) => s.allowOffTopicAndRetry);
  const submitDecision = useWorkflowStore((s) => s.submitDecision);
  const stopActiveRun = useWorkflowStore((s) => s.stopActiveRun);
  const clearTrace = useWorkflowStore((s) => s.clearTrace);
  const fetchHistory = useWorkflowStore((s) => s.fetchHistory);
  const refreshWorkspaceFiles = useWorkflowStore((s) => s.refreshWorkspaceFiles);
  const resetWorkspace = useWorkflowStore((s) => s.resetWorkspace);

  const [prompt, setPrompt] = useState(DEMO_PROMPT);
  const [showFilesTab, setShowFilesTab] = useState(false);
  const [previewFilePath, setPreviewFilePath] = useState<string | null>(null);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [attachedFileName, setAttachedFileName] = useState<string | null>(null);
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);
  const [deletingPath, setDeletingPath] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const workspaceFileInputRef = useRef<HTMLInputElement>(null);
  const chatAttachInputRef = useRef<HTMLInputElement>(null);

  const handleUploadWorkspaceFile = async (
    e: ChangeEvent<HTMLInputElement>,
    attachToPrompt = false
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingFile(true);
    setUploadError(null);
    try {
      await uploadWorkspaceFile(apiBaseUrl, file);
      await refreshWorkspaceFiles();
      if (attachToPrompt) {
        setAttachedFileName(file.name);
        setPrompt((prev) =>
          prev.includes(file.name)
            ? prev
            : prev.trim()
              ? `${prev.trim()} (fichier : ${file.name})`
              : `Analyse le fichier ${file.name} dans workspace/.`
        );
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Échec de l'import du fichier."
      );
    } finally {
      setIsUploadingFile(false);
    }
  };

  const handleDeleteWorkspaceFile = async (relativePath: string, fileName: string) => {
    setDeletingPath(relativePath);
    setUploadError(null);
    try {
      await deleteWorkspaceFile(apiBaseUrl, relativePath);
      if (previewFilePath === relativePath) setPreviewFilePath(null);
      if (attachedFileName === fileName) setAttachedFileName(null);
      setConfirmDeletePath(null);
      await refreshWorkspaceFiles();
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Échec de la suppression du fichier.'
      );
    } finally {
      setDeletingPath(null);
    }
  };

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

  const workflowSummary = useMemo(() => {
    const agentNode = nodes.find((n) => n.type === 'agent');
    const excelNode = nodes.find((n) => n.type === 'excel_tool');
    const fsNode = nodes.find((n) => n.type === 'fs_tool');
    const agentData = agentNode?.data as AgentNodeData | undefined;
    const hitlActive = Boolean(
      (excelNode?.data as { human_review?: boolean } | undefined)?.human_review ||
        (fsNode?.data as { human_review?: boolean } | undefined)?.human_review
    );
    return {
      model: agentData?.model || 'Non configuré',
      hasExcel: Boolean(excelNode),
      hasFs: Boolean(fsNode),
      hitlActive,
    };
  }, [nodes]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [traceEvents.length, pendingInterrupt]);

  useEffect(() => {
    if (runStatus === 'completed') {
      void refreshWorkspaceFiles();
    }
  }, [runStatus, refreshWorkspaceFiles]);

  const toolCallArgsById = useMemo(() => {
    const map = new Map<string, { name: string; args: Record<string, unknown> }>();
    for (const ev of traceEvents) {
      if (ev.kind === 'tool_call') {
        map.set(ev.toolCall.id, { name: ev.toolCall.name, args: ev.toolCall.args });
      }
    }
    return map;
  }, [traceEvents]);

  const getGeneratedFilePath = (ev: TraceEvent): string | null => {
    if (ev.kind !== 'tool_result') return null;
    if (!WRITE_TOOLS.has(ev.toolResult.name)) return null;
    if (ev.toolResult.name === 'fs_creer_dossier' || ev.toolResult.name === 'fs_supprimer') {
      return null;
    }
    const call = toolCallArgsById.get(ev.toolResult.tool_call_id);
    if (!call) return null;
    const raw =
      call.args.destination ??
      call.args.fichier ??
      call.args.classeur ??
      call.args.chemin ??
      call.args.path;
    return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
  };

  const isRunning = runStatus === 'running' || runStatus === 'waiting_approval';
  const isBuiltinEngine = apiBaseUrl === BUILTIN_API_BASE;
  const turnCount = Math.floor(conversationHistory.length / 2);

  const handleRun = () => {
    if (!prompt.trim() || isRunning) return;
    const textToSend = prompt;
    setPrompt('');
    setAttachedFileName(null);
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
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      {/* Gallery underline tabs */}
      <div className="px-4 border-b border-zinc-200/80 bg-white flex items-center justify-between gap-2">
        <div role="tablist" className="flex items-center gap-5">
          <button
            type="button"
            role="tab"
            aria-selected={activeSubView === 'live'}
            onClick={() => {
              setShowFilesTab(false);
              setChatTab('live');
            }}
            className={`py-2.5 text-[12.5px] font-medium border-b-2 transition-colors whitespace-nowrap -mb-px ${
              activeSubView === 'live'
                ? 'border-zinc-950 text-zinc-950'
                : 'border-transparent text-zinc-500 hover:text-zinc-950'
            }`}
          >
            Processus
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSubView === 'files'}
            onClick={() => {
              setShowFilesTab(true);
              void refreshWorkspaceFiles();
            }}
            className={`py-2.5 text-[12.5px] font-medium border-b-2 transition-colors whitespace-nowrap -mb-px ${
              activeSubView === 'files'
                ? 'border-zinc-950 text-zinc-950'
                : 'border-transparent text-zinc-500 hover:text-zinc-950'
            }`}
          >
            Fichiers
            {workspaceFiles.length > 0 && (
              <span className="ml-1.5 font-mono text-[10.5px] text-zinc-500 tabular-nums">
                {workspaceFiles.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSubView === 'history'}
            onClick={() => {
              setShowFilesTab(false);
              setChatTab('history');
            }}
            className={`py-2.5 text-[12.5px] font-medium border-b-2 transition-colors whitespace-nowrap -mb-px ${
              activeSubView === 'history'
                ? 'border-zinc-950 text-zinc-950'
                : 'border-transparent text-zinc-500 hover:text-zinc-950'
            }`}
          >
            Historique
            {runHistory.length > 0 && (
              <span className="ml-1.5 font-mono text-[10.5px] text-zinc-500 tabular-nums">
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
            className="p-1.5 text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}

        {activeSubView === 'files' && (
          <div className="flex items-center gap-1">
            <input
              ref={workspaceFileInputRef}
              type="file"
              accept=".xlsx,.csv,.txt,.pdf,.docx,.md,.json"
              onChange={(e) => void handleUploadWorkspaceFile(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={isUploadingFile}
              onClick={() => workspaceFileInputRef.current?.click()}
              title="Importer un document (.xlsx, .csv, .txt, .pdf, .docx, .md, .json) dans workspace/"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100/70 rounded-lg transition-colors disabled:opacity-50"
            >
              {isUploadingFile ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Upload className="w-3 h-3" />
              )}
              Importer
            </button>
            <button
              type="button"
              onClick={() => void resetWorkspace()}
              title="Réinitialiser workspace avec notes_M2GL.xlsx"
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded-lg transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              Réinit.
            </button>
          </div>
        )}

        {activeSubView === 'history' && (
          <button
            type="button"
            onClick={() => void fetchHistory()}
            disabled={isLoadingHistory}
            title="Rafraîchir"
            className="p-1.5 text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-colors"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoadingHistory ? 'animate-spin' : ''}`}
            />
          </button>
        )}
      </div>

      {/* LIVE PROCESS TIMELINE */}
      {activeSubView === 'live' && (
        <>
          <div className="flex-1 overflow-y-auto px-4 py-4">
            {traceEvents.length === 0 && (
              <div className="bg-zinc-50/75 border border-zinc-200/80 rounded-2xl p-4 space-y-3 shadow-[0_12px_30px_-18px_rgba(0,0,0,0.06)]">
                <div>
                  <p className="text-[13.5px] font-semibold tracking-tight text-zinc-950">
                    Prêt pour l’exécution
                  </p>
                  <p className="text-[12px] text-zinc-600 leading-relaxed mt-0.5">
                    {inputWelcome ||
                      'Lancez une instruction pour observer les appels d’outils et la validation humaine en direct.'}
                  </p>
                </div>

                <div className="pt-2.5 border-t border-zinc-200/70 space-y-2 text-[11.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-500">Modèle actif</span>
                    <span className="font-mono text-[11px] text-zinc-900 truncate max-w-[215px]">
                      {workflowSummary.model}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-500">Outils branchés</span>
                    <span className="font-mono text-[11px] text-emerald-700 font-medium">
                      {[
                        workflowSummary.hasExcel ? 'Excel' : null,
                        workflowSummary.hasFs ? 'Fichiers' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Aucun'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-500">Mode d’approbation</span>
                    <span
                      className={`font-mono text-[11px] font-medium ${
                        approvalMode === 'turbo'
                          ? 'text-emerald-700'
                          : approvalMode === 'all'
                            ? 'text-amber-700'
                            : workflowSummary.hitlActive
                              ? 'text-amber-700'
                              : 'text-zinc-500'
                      }`}
                    >
                      {approvalMode === 'turbo'
                        ? 'Turbo (auto)'
                        : approvalMode === 'all'
                          ? 'Chaque action (L+É)'
                          : workflowSummary.hitlActive
                            ? 'Écritures uniquement'
                            : 'Désactivée'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div>
              {traceEvents.map((ev, index) => (
                <TimelineStep
                  key={ev.id}
                  event={ev}
                  isLast={index === traceEvents.length - 1}
                  outputFormat={outputFormat}
                  apiBaseUrl={apiBaseUrl}
                  generatedFilePath={getGeneratedFilePath(ev)}
                  onPreviewFile={(path) => setPreviewFilePath(path)}
                  canRetryOffTopic={
                    !isRunning && !allowOffTopic && index >= traceEvents.length - 2
                  }
                  onAllowOffTopicAndRetry={() => void allowOffTopicAndRetry()}
                />
              ))}
            </div>

            {runStatus === 'running' && (
              <div className="flex items-center gap-2 text-xs text-zinc-500 pl-1 pt-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                <span>Le modèle LLM traite l’étape en cours…</span>
              </div>
            )}

            {runError && (
              <div className="mt-2 border border-red-200 bg-red-50 rounded-xl p-3 flex items-start gap-2 text-xs text-red-700 leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{runError}</span>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* HUMAN-IN-THE-LOOP APPROVAL CARD */}
          {pendingInterrupt && (
            <div className="mx-4 mb-3 border border-amber-300 bg-amber-50/90 rounded-2xl p-3.5 space-y-3 shadow-[0_14px_30px_-14px_rgba(180,83,9,0.2)]">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-amber-950">
                    {pendingInterrupt.tool_calls.some(isWriteCall)
                      ? 'Approbation requise avant écriture'
                      : 'Approbation requise avant lecture'}
                  </div>
                  <p className="text-[11.5px] text-amber-800 mt-0.5">
                    Confirmez cette action sur{' '}
                    <span className="font-mono font-medium">workspace/</span>.
                  </p>
                </div>
              </div>

              <div className="max-h-36 overflow-y-auto space-y-1.5">
                {pendingInterrupt.tool_calls.map((tc) => {
                  const writeOp = isWriteCall(tc);
                  return (
                    <div
                      key={tc.id}
                      className="bg-white border border-amber-200 rounded-xl p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[11.5px] font-semibold text-zinc-950 truncate">
                          {TOOL_HUMAN_LABELS[tc.name] ?? tc.name}
                        </div>
                        <span
                          className={`font-mono text-[10px] px-1.5 py-0.5 rounded-md shrink-0 ${
                            writeOp
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-zinc-100 text-zinc-700'
                          }`}
                        >
                          {writeOp ? 'Écriture' : 'Lecture'}
                        </span>
                      </div>
                      <div className="font-mono text-[10.5px] text-zinc-500">
                        {tc.name}
                      </div>
                      <pre className="mt-1.5 font-mono text-[10.5px] text-zinc-700 overflow-x-auto leading-relaxed">
                        {formatJson(tc.args)}
                      </pre>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2">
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
                  className="w-full bg-emerald-600 text-white"
                >
                  Approuver
                </GlassButton>
                <button
                  type="button"
                  disabled={isSubmittingDecision}
                  onClick={() => void submitDecision(false)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-full transition-colors disabled:opacity-60"
                >
                  <X className="w-3.5 h-3.5" />
                  Refuser
                </button>
              </div>
            </div>
          )}

          {/* Prompt Composer */}
          <div className="p-4 border-t border-zinc-100 bg-white space-y-2.5">
            {/* 3-way Execution & HITL Approval Mode selector */}
            <div className="flex items-center justify-between gap-2">
              <div
                role="radiogroup"
                aria-label="Mode d'approbation humaine"
                className="flex-1 grid grid-cols-3 gap-1 p-0.5 bg-zinc-100/90 border border-zinc-200/70 rounded-xl"
              >
                {APPROVAL_MODE_OPTIONS.map((opt) => {
                  const active = approvalMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={isRunning}
                      title={opt.hint}
                      onClick={() => setApprovalMode(opt.id)}
                      className={`inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium rounded-lg transition-all whitespace-nowrap disabled:opacity-50 ${
                        active
                          ? opt.id === 'turbo'
                            ? 'bg-zinc-950 text-white shadow-xs'
                            : opt.id === 'all'
                              ? 'bg-amber-600 text-white shadow-xs'
                              : 'bg-white text-zinc-950 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-950'
                      }`}
                    >
                      {opt.id === 'turbo' ? (
                        <Zap className="w-3 h-3 shrink-0" />
                      ) : opt.id === 'all' ? (
                        <ShieldAlert className="w-3 h-3 shrink-0" />
                      ) : (
                        <ShieldCheck className="w-3 h-3 shrink-0" />
                      )}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-zinc-500 px-0.5">
              <span className="font-mono text-[10.5px] truncate">
                {isBuiltinEngine ? 'Serveur intégré' : apiBaseUrl}
                {memoryEnabled && turnCount > 0
                  ? ` · Mémoire (${turnCount})`
                  : memoryEnabled
                    ? ' · Mémoire active'
                    : ''}
              </span>
              <button
                type="button"
                onClick={onOpenApiSettings}
                className="text-zinc-600 hover:text-zinc-950 transition-colors shrink-0 ml-2"
              >
                Changer
              </button>
            </div>

            <div className="bg-zinc-50/70 border border-zinc-200 rounded-2xl focus-within:bg-white focus-within:border-zinc-950 transition-all p-2.5 shadow-[0_8px_24px_-16px_rgba(0,0,0,0.08)]">
              {attachedFileName && (
                <div className="mb-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900">
                  <FileSpreadsheet className="w-3 h-3 shrink-0 text-emerald-600" />
                  <span className="font-mono truncate max-w-[200px]">
                    {attachedFileName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAttachedFileName(null)}
                    className="text-emerald-600 hover:text-emerald-950"
                    title="Retirer le badge"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
              {uploadError && activeSubView === 'live' && (
                <div className="mb-1.5 text-[11px] text-red-600">{uploadError}</div>
              )}
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isRunning}
                aria-label="Votre instruction"
                placeholder="Décrivez la tâche à exécuter sur workspace/…"
                className="w-full text-[12.5px] text-zinc-950 placeholder:text-zinc-400 bg-transparent focus:outline-none resize-none leading-relaxed disabled:opacity-60"
              />

              <div className="flex items-center justify-between gap-2 pt-2 mt-1.5 border-t border-zinc-200/70">
                <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                  <input
                    ref={chatAttachInputRef}
                    type="file"
                    accept=".xlsx,.csv,.txt,.pdf,.docx,.md,.json"
                    onChange={(e) => void handleUploadWorkspaceFile(e, true)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isRunning || isUploadingFile}
                    onClick={() => chatAttachInputRef.current?.click()}
                    title="Joindre un document source (.xlsx, .csv, .txt, .pdf, .docx, .md, .json)"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 hover:text-zinc-950 transition-colors disabled:opacity-50 shrink-0"
                  >
                    {isUploadingFile ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Paperclip className="w-3 h-3 text-zinc-500" />
                    )}
                    <span>Fichier</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleAllowOffTopic}
                    aria-pressed={allowOffTopic}
                    title={
                      allowOffTopic
                        ? 'Hors contexte autorisé : le LLM peut répondre à des questions en dehors du workflow.'
                        : 'Mode strict : le LLM refuse toute question en dehors du workflow. Cliquez pour autoriser.'
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      allowOffTopic
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-white border-zinc-200 text-zinc-700 hover:border-zinc-400 hover:text-zinc-950'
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
                    className="text-[11px] text-zinc-500 hover:text-zinc-950 transition-colors whitespace-nowrap px-1"
                  >
                    Exemple
                  </button>
                </div>

                {isRunning ? (
                  <button
                    type="button"
                    onClick={stopActiveRun}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-full transition-colors shrink-0"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    Arrêter
                  </button>
                ) : (
                  <GlassButton
                    material="tinted"
                    size="sm"
                    tempo="quick"
                    onClick={handleRun}
                    disabled={!prompt.trim()}
                    icon={<ArrowUp className="w-3.5 h-3.5" />}
                    iconPosition="end"
                    className="bg-zinc-950 text-white"
                  >
                    Exécuter
                  </GlassButton>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* LIVE SANDBOX WORKSPACE FILES VIEW */}
      {activeSubView === 'files' && (
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
          <div className="text-[11.5px] text-zinc-600 leading-relaxed">
            Fichiers réels du dossier{' '}
            <span className="font-mono text-zinc-900">workspace/</span> manipulés
            par les outils Excel et Fichiers. Cliquez sur{' '}
            <span className="font-medium text-emerald-700">Importer</span> pour ajouter
            votre propre document (.xlsx, .csv, .txt, .pdf, .docx, .md, .json).
          </div>
          {uploadError && (
            <div className="border border-red-200 bg-red-50 rounded-xl p-2.5 text-xs text-red-700">
              {uploadError}
            </div>
          )}

          {workspaceFiles.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-400">
              Dossier vide.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 border border-zinc-200/80 rounded-2xl bg-white overflow-hidden">
              {workspaceFiles.map((file) => {
                const lowerName = file.name.toLowerCase();
                const isXlsx = lowerName.endsWith('.xlsx');
                const isPdf = lowerName.endsWith('.pdf');
                const isFile = file.type === 'file';
                return (
                  <div
                    key={file.relativePath}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-zinc-50 transition-colors"
                  >
                    <button
                      type="button"
                      disabled={!isFile}
                      onClick={() => isFile && setPreviewFilePath(file.relativePath)}
                      className={`flex items-center gap-2.5 min-w-0 flex-1 text-left ${
                        isFile ? 'cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      {!isFile ? (
                        <Folder className="w-4 h-4 text-amber-600 shrink-0" />
                      ) : isXlsx ? (
                        <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : isPdf ? (
                        <FileText className="w-4 h-4 text-red-600 shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-zinc-500 shrink-0" />
                      )}
                      <span className="font-mono text-[11.5px] text-zinc-900 truncate">
                        {file.relativePath}
                      </span>
                    </button>

                    {isFile && (
                      <div className="flex items-center gap-1 shrink-0">
                        {confirmDeletePath === file.relativePath ? (
                          <>
                            <button
                              type="button"
                              disabled={deletingPath === file.relativePath}
                              onClick={() =>
                                void handleDeleteWorkspaceFile(file.relativePath, file.name)
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors disabled:opacity-60"
                            >
                              {deletingPath === file.relativePath ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Trash2 className="w-3 h-3" />
                              )}
                              Supprimer
                            </button>
                            <button
                              type="button"
                              disabled={deletingPath === file.relativePath}
                              onClick={() => setConfirmDeletePath(null)}
                              className="px-2 py-1 text-[11px] font-medium text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/70 rounded-lg transition-colors"
                            >
                              Annuler
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="font-mono text-[10px] text-zinc-400 tabular-nums mr-1">
                              {formatBytes(file.size)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setPreviewFilePath(file.relativePath)}
                              title="Prévisualiser en direct"
                              aria-label={`Prévisualiser ${file.name}`}
                              className="p-1.5 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-200/70 rounded-lg transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <a
                              href={getWorkspaceDownloadUrl(apiBaseUrl, file.relativePath)}
                              download={file.name}
                              title="Télécharger"
                              aria-label={`Télécharger ${file.name}`}
                              className="p-1.5 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-200/70 rounded-lg transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePath(file.relativePath)}
                              title="Supprimer ce fichier"
                              aria-label={`Supprimer ${file.name}`}
                              className="p-1.5 text-zinc-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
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
                  className="h-16 rounded-2xl border border-zinc-200 bg-zinc-100/70 animate-pulse"
                />
              ))}
            </div>
          ) : runHistory.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <Clock className="w-5 h-5 text-zinc-300 mx-auto" />
              <div className="text-xs font-semibold text-zinc-700">
                Aucune exécution
              </div>
              <p className="text-[11.5px] text-zinc-400">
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
      <WorkspacePreviewModal
        apiBaseUrl={apiBaseUrl}
        filePath={previewFilePath}
        onClose={() => setPreviewFilePath(null)}
      />
    </div>
  );
}
