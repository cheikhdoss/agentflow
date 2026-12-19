import { useCallback, useEffect, useMemo, useRef, type DragEvent, type TouchEvent } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  useReactFlow,
  type Edge,
  type EdgeTypes,
} from '@xyflow/react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { getConnectionError, useWorkflowStore } from '../../store/useWorkflowStore';
import type { BlockType } from '../../types/workflow';
import { CurrentFlowEdge, type CurrentFlowEdgeData } from './CurrentFlowEdge';
import { nodeTypes } from './CustomNodes';
import { ProcessFlowHud } from './ProcessFlowHud';

const edgeTypes: EdgeTypes = {
  current: CurrentFlowEdge,
};

export function WorkflowCanvas() {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition, fitView } = useReactFlow();

  const nodes = useWorkflowStore((s) => s.nodes);
  const edges = useWorkflowStore((s) => s.edges);
  const leftPanelOpen = useWorkflowStore((s) => s.leftPanelOpen);
  const rightPanel = useWorkflowStore((s) => s.rightPanel);
  const setLeftPanelOpen = useWorkflowStore((s) => s.setLeftPanelOpen);
  const setRightPanel = useWorkflowStore((s) => s.setRightPanel);
  const onNodesChange = useWorkflowStore((s) => s.onNodesChange);
  const onEdgesChange = useWorkflowStore((s) => s.onEdgesChange);
  const onConnect = useWorkflowStore((s) => s.onConnect);
  const addNodeAtPosition = useWorkflowStore((s) => s.addNodeAtPosition);
  const selectNode = useWorkflowStore((s) => s.selectNode);
  const visualFlowStage = useWorkflowStore((s) => s.visualFlowStage);
  const pendingInterrupt = useWorkflowStore((s) => s.pendingInterrupt);
  const validationErrors = useWorkflowStore((s) => s.validationErrors);
  const loadDemoWorkflow = useWorkflowStore((s) => s.loadDemoWorkflow);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fitView({ padding: 0.22, duration: 260 });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [leftPanelOpen, rightPanel, fitView]);

  // Tactile edge swipe gestures to open lateral drawers on touch screens
  const edgeTouchRef = useRef<{ side: 'left' | 'right'; x: number } | null>(null);

  const handleEdgeTouchStart = (side: 'left' | 'right') => (e: TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    edgeTouchRef.current = { side, x: touch.clientX };
  };

  const handleEdgeTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const start = edgeTouchRef.current;
    edgeTouchRef.current = null;
    const touch = e.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    if (start.side === 'left' && dx > 36) {
      setLeftPanelOpen(true);
    } else if (start.side === 'right' && dx < -36) {
      setRightPanel('chat');
    }
  };

  const globalErrors = useMemo(
    () => validationErrors.filter((e) => e.node_id === 'global'),
    [validationErrors]
  );

  const nodeTypeById = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of nodes) {
      map.set(n.id, n.type ?? '');
    }
    return map;
  }, [nodes]);

  const styledEdges: Edge[] = useMemo(() => {
    const pendingToolNames = new Set(
      pendingInterrupt?.tool_calls.map((tc) => tc.name) ?? []
    );

    return edges.map((edge) => {
      const sourceType = nodeTypeById.get(edge.source);
      const targetType = nodeTypeById.get(edge.target);
      const isToolsEdge = edge.targetHandle === 'tools';
      const isInputToAgent = sourceType === 'input' && targetType === 'agent';
      const isAgentToOutput = sourceType === 'agent' && targetType === 'output';

      let active = false;
      let color = '#10b981';
      let reverse = false;
      let speedSec = 1.05;

      if (isInputToAgent) {
        if (visualFlowStage === 'input_to_agent') {
          active = true;
          color = '#ffffff';
          reverse = false;
          speedSec = 0.85;
        }
      } else if (isToolsEdge) {
        const isExcelEdge = sourceType === 'excel_tool';
        const isFsEdge = sourceType === 'fs_tool';

        if (visualFlowStage === 'waiting_approval') {
          const matchesPending =
            pendingToolNames.size === 0 ||
            (isExcelEdge && [...pendingToolNames].some((n) => n.startsWith('excel_'))) ||
            (isFsEdge && [...pendingToolNames].some((n) => n.startsWith('fs_')));
          if (matchesPending) {
            active = true;
            color = '#fbbf24';
            reverse = true;
            speedSec = 1.35;
          }
        } else if (isExcelEdge && visualFlowStage === 'tool_excel_call') {
          active = true;
          color = '#34d399';
          reverse = true;
          speedSec = 0.8;
        } else if (isExcelEdge && visualFlowStage === 'tool_excel_return') {
          active = true;
          color = '#34d399';
          reverse = false;
          speedSec = 0.8;
        } else if (isFsEdge && visualFlowStage === 'tool_fs_call') {
          active = true;
          color = '#fbbf24';
          reverse = true;
          speedSec = 0.8;
        } else if (isFsEdge && visualFlowStage === 'tool_fs_return') {
          active = true;
          color = '#fbbf24';
          reverse = false;
          speedSec = 0.8;
        }
      } else if (isAgentToOutput) {
        if (visualFlowStage === 'agent_to_output') {
          active = true;
          color = '#34d399';
          reverse = false;
          speedSec = 0.9;
        }
      }

      const data: CurrentFlowEdgeData = {
        active,
        color,
        dashed: isToolsEdge,
        reverse,
        speedSec,
      };

      return {
        ...edge,
        type: 'current',
        data,
        style: {
          stroke: isToolsEdge ? '#52525B' : '#71717A',
        },
      };
    });
  }, [edges, nodeTypeById, visualFlowStage, pendingInterrupt]);

  const isValidConnection = useCallback(
    (connection: Edge | { source: string; target: string; targetHandle?: string | null }) =>
      getConnectionError(nodes, edges, connection) === null,
    [nodes, edges]
  );

  const onDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const blockType = event.dataTransfer.getData(
        'application/agentflow-node'
      ) as BlockType;
      if (!blockType) return;

      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      addNodeAtPosition(blockType, position);
    },
    [screenToFlowPosition, addNodeAtPosition]
  );

  const handleResetDemo = () => {
    loadDemoWorkflow();
    window.setTimeout(() => {
      void fitView({ padding: 0.22, duration: 220 });
    }, 40);
  };

  return (
    <div
      ref={wrapperRef}
      className="af-dark-backboard relative flex-1 h-full bg-[#0D0F13]"
    >
      {/* Tactile edge swipe zones & subtle reopen handles when drawers are closed */}
      <AnimatePresence>
        {!leftPanelOpen && (
          <motion.div
            key="left-edge-handle"
            initial={{ x: -24, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -24, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            onTouchStart={handleEdgeTouchStart('left')}
            onTouchEnd={handleEdgeTouchEnd}
            className="absolute left-0 top-1/2 -translate-y-1/2 z-20 py-10 pr-2 flex items-center"
          >
            <motion.button
              type="button"
              whileHover={{ x: 2 }}
              whileTap={{ scale: 0.94 }}
              onClick={() => setLeftPanelOpen(true)}
              aria-label="Ouvrir le menu latéral gauche"
              title="Ouvrir les blocs"
              className="h-12 w-6 rounded-r-xl bg-white/90 hover:bg-white text-zinc-900 border border-l-0 border-white/60 shadow-[0_10px_24px_-6px_rgba(0,0,0,0.6)] flex items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!rightPanel && (
          <motion.div
            key="right-edge-handle"
            initial={{ x: 24, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 24, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            onTouchStart={handleEdgeTouchStart('right')}
            onTouchEnd={handleEdgeTouchEnd}
            className="absolute right-0 top-1/2 -translate-y-1/2 z-20 py-10 pl-2 flex items-center"
          >
            <motion.button
              type="button"
              whileHover={{ x: -2 }}
              whileTap={{ scale: 0.94 }}
              onClick={() => setRightPanel('chat')}
              aria-label="Ouvrir le menu latéral droit"
              title="Ouvrir la console"
              className="h-12 w-6 rounded-l-xl bg-white/90 hover:bg-white text-zinc-900 border border-r-0 border-white/60 shadow-[0_10px_24px_-6px_rgba(0,0,0,0.6)] flex items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      <ProcessFlowHud />

      {globalErrors.length > 0 && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 max-w-md w-[90%] bg-white border border-red-200 rounded-2xl px-4 py-2.5 shadow-[0_18px_40px_-10px_rgba(0,0,0,0.55)] flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div className="text-xs text-red-800 leading-snug">
            {globalErrors.map((err, i) => (
              <div key={i}>{err.message}</div>
            ))}
          </div>
        </div>
      )}

      {nodes.length === 0 && (
        <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
          <div className="pointer-events-auto bg-white border border-zinc-200 rounded-3xl px-6 py-5 max-w-xs text-center shadow-[0_24px_54px_-12px_rgba(0,0,0,0.65)]">
            <h3 className="font-display text-sm font-semibold text-zinc-950">
              Canevas vide
            </h3>
            <p className="text-xs text-zinc-500 mt-1.5 leading-relaxed">
              Glissez des blocs depuis le rail de gauche ou rechargez le workflow M2GL.
            </p>
            <button
              type="button"
              onClick={handleResetDemo}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 rounded-xl transition-colors active:scale-[0.98]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Charger la démo
            </button>
          </div>
        </div>
      )}

      <ReactFlow
        nodes={nodes}
        edges={styledEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onNodeClick={(_, node) => selectNode(node.id)}
        onPaneClick={() => selectNode(null)}
        deleteKeyCode={['Backspace', 'Delete']}
        fitView
        fitViewOptions={{ padding: 0.22 }}
        minZoom={0.4}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={22}
          size={1.25}
          color="#282C36"
        />
        <Controls position="bottom-left" showInteractive={false} />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          nodeColor={(node) => {
            if (node.type === 'agent') return '#09090b';
            if (node.type === 'excel_tool') return '#059669';
            if (node.type === 'fs_tool') return '#d97706';
            if (node.type === 'input') return '#3f3f46';
            return '#71717a';
          }}
          maskColor="rgba(13, 15, 19, 0.14)"
        />
      </ReactFlow>
    </div>
  );
}
