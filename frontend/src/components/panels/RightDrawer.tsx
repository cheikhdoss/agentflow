import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type TouchEvent,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import { BlockInspector } from './BlockInspector';
import { ChatRunPanel } from './ChatRunPanel';

interface RightDrawerProps {
  onOpenApiSettings: () => void;
}

const DEFAULT_WIDTH = 420;
const MIN_WIDTH = 360;

const SLIDE_SPRING = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 34,
  mass: 0.85,
};

export function RightDrawer({ onOpenApiSettings }: RightDrawerProps) {
  const rightPanel = useWorkflowStore((s) => s.rightPanel);
  const setRightPanel = useWorkflowStore((s) => s.setRightPanel);

  const [width, setWidth] = useState<number>(DEFAULT_WIDTH);
  const [isResizing, setIsResizing] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Tactile horizontal swipe-right-to-close support
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const handleTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (isFullscreen) return;
    const touch = e.touches[0];
    if (!touch) return;
    touchStartX.current = touch.clientX;
    touchStartY.current = touch.clientY;
  };

  const handleTouchEnd = (e: TouchEvent<HTMLElement>) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartX.current;
    const dy = Math.abs(touch.clientY - touchStartY.current);
    touchStartX.current = null;
    touchStartY.current = null;
    if (dx > 65 && dy < 70) {
      setIsFullscreen(false);
      setRightPanel(null);
    }
  };

  const handleResizeStart = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      if (isFullscreen) return;
      e.preventDefault();
      setIsResizing(true);

      const startX = e.clientX;
      const startWidth = width;

      const onMouseMove = (moveEvent: MouseEvent) => {
        const delta = startX - moveEvent.clientX;
        const maxWidth = Math.max(540, window.innerWidth - 260);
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

  return (
    <AnimatePresence initial={false}>
      {rightPanel && (
        <>
          {/* Mobile / Tablet touch backdrop */}
          {!isFullscreen && (
            <motion.div
              key="right-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setRightPanel(null)}
              className="fixed inset-0 top-14 bg-zinc-950/40 backdrop-blur-[2px] z-20 lg:hidden"
              aria-hidden="true"
            />
          )}

          <motion.aside
            key="right-drawer"
            initial={
              isFullscreen
                ? { opacity: 0, width: '100vw' }
                : { x: width, width: 0, opacity: 0 }
            }
            animate={
              isFullscreen
                ? { opacity: 1, x: 0, width: '100vw' }
                : { x: 0, width, opacity: 1 }
            }
            exit={
              isFullscreen
                ? { opacity: 0, width: '100vw' }
                : { x: width, width: 0, opacity: 0 }
            }
            transition={isResizing ? { duration: 0 } : SLIDE_SPRING}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className={
              isFullscreen
                ? 'fixed inset-0 z-50 h-[100dvh] max-w-none bg-white flex flex-col overflow-hidden'
                : 'fixed lg:relative right-0 top-14 bottom-0 lg:top-auto lg:bottom-auto max-w-[92vw] bg-white border-l border-zinc-200/80 flex flex-col shrink-0 overflow-hidden z-30 lg:z-20 shadow-[-12px_0_32px_-12px_rgba(0,0,0,0.25)] lg:shadow-none'
            }
          >
            {/* Desktop horizontal resize handle */}
            {!isFullscreen && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Redimensionner le panneau droit"
                onMouseDown={handleResizeStart}
                onDoubleClick={() => setWidth(DEFAULT_WIDTH)}
                title="Glisser pour agrandir ou réduire · Double-clic pour réinitialiser"
                className={`hidden lg:flex absolute left-0 top-0 bottom-0 w-2 -translate-x-1/2 cursor-col-resize z-30 group items-center justify-center ${
                  isResizing ? 'bg-emerald-500/20' : 'hover:bg-zinc-900/10'
                }`}
              >
                <div
                  className={`w-0.5 h-10 rounded-full transition-colors ${
                    isResizing
                      ? 'bg-emerald-600'
                      : 'bg-transparent group-hover:bg-zinc-400'
                  }`}
                />
              </div>
            )}

            <div className="px-4 h-12 bg-white border-b border-zinc-100 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                  aria-hidden="true"
                />
                <span className="text-[13px] font-semibold tracking-tight text-zinc-950 truncate">
                  {rightPanel === 'inspector' ? 'Inspecteur du bloc' : 'Console d’exécution'}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setIsFullscreen((v) => !v)}
                  aria-label={isFullscreen ? 'Quitter le plein écran' : 'Afficher en plein écran'}
                  title={isFullscreen ? 'Quitter le plein écran (Échap)' : 'Plein écran'}
                  className="p-1.5 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded-lg transition-colors"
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
                  className="p-1.5 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded-lg transition-colors"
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
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
