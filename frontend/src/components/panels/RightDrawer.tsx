import { useCallback, useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import { BlockInspector } from './BlockInspector';
import { ChatRunPanel } from './ChatRunPanel';

interface RightDrawerProps {
  onOpenApiSettings: () => void;
}

const DEFAULT_WIDTH = 400;
const MIN_WIDTH = 340;

export function RightDrawer({ onOpenApiSettings }: RightDrawerProps) {
  const rightPanel = useWorkflowStore((s) => s.rightPanel);
  const setRightPanel = useWorkflowStore((s) => s.setRightPanel);

  const [width, setWidth] = useState<number>(DEFAULT_WIDTH);
  const [isResizing, setIsResizing] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const handleResizeStart = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      if (isFullscreen) return;
      e.preventDefault();
      setIsResizing(true);

      const startX = e.clientX;
      const startWidth = width;

      const onMouseMove = (moveEvent: MouseEvent) => {
        const delta = startX - moveEvent.clientX;
        const maxWidth = Math.max(520, window.innerWidth - 260);
        const nextWidth = Math.min(maxWidth, Math.max(MIN_WIDTH, startWidth + delta));
        setWidth(nextWidth);
      };

      const onMouseUp = () => {
        setIsResizing(false);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [isFullscreen, width]
  );

  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen]);

  if (!rightPanel) return null;

  return (
    <aside
      style={isFullscreen ? undefined : { width }}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 w-screen h-screen bg-white flex flex-col overflow-hidden'
          : 'relative max-w-[92vw] bg-white border-l border-neutral-200/80 flex flex-col shrink-0 overflow-hidden z-20'
      }
    >
      {/* Left horizontal resize handle */}
      {!isFullscreen && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionner le panneau droit"
          onMouseDown={handleResizeStart}
          onDoubleClick={() => setWidth(DEFAULT_WIDTH)}
          title="Glisser pour agrandir ou réduire · Double-clic pour réinitialiser"
          className={`absolute left-0 top-0 bottom-0 w-2 -translate-x-1/2 cursor-col-resize z-30 group flex items-center justify-center ${
            isResizing ? 'bg-neutral-900/15' : 'hover:bg-neutral-900/10'
          }`}
        >
          <div
            className={`w-0.5 h-10 rounded-full transition-colors ${
              isResizing
                ? 'bg-neutral-900'
                : 'bg-transparent group-hover:bg-neutral-400'
            }`}
          />
        </div>
      )}

      <div className="px-4 h-12 border-b border-neutral-100 flex items-center justify-between gap-2 shrink-0">
        <span className="font-display text-xs font-semibold text-neutral-900">
          {rightPanel === 'inspector' ? 'Paramètres du bloc' : 'Tester le workflow'}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            aria-label={isFullscreen ? 'Quitter le plein écran' : 'Afficher en plein écran'}
            title={isFullscreen ? 'Quitter le plein écran (Échap)' : 'Plein écran'}
            className="p-1.5 text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 rounded-lg transition-colors"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsFullscreen(false);
              setRightPanel(null);
            }}
            aria-label="Fermer le panneau"
            className="p-1.5 text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        className={`flex-1 flex flex-col min-h-0 ${
          isFullscreen ? 'w-full max-w-4xl mx-auto' : 'w-full'
        }`}
      >
        {rightPanel === 'inspector' ? (
          <BlockInspector />
        ) : (
          <ChatRunPanel onOpenApiSettings={onOpenApiSettings} />
        )}
      </div>
    </aside>
  );
}
