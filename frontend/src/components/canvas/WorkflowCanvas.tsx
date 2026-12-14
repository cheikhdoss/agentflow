import { useCallback, useMemo, useRef, type DragEvent } from 'react';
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
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { useWorkflowStore } from '../../store/useWorkflowStore';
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
  const onNodesChange = useWorkflowStore((s) => s.onNodesChange);
  const onEdgesChange = useWorkflowStore((s) => s.onEdgesChange);
  const onConnect = useWorkflowStore((s) => s.onConnect);
  const addNodeAtPosition = useWorkflowStore((s) => s.addNodeAtPosition);
  const selectNode = useWorkflowStore((s) => s.selectNode);
  const visualFlowStage = useWorkflowStore((s) => s.visualFlowStage);
  const pendingInterrupt = useWorkflowStore((s) => s.pendingInterrupt);
  const validationErrors = useWorkflowStore((s) => s.validationErrors);
  const loadDemoWorkflow = useWorkflowStore((s) => s.loadDemoWorkflow);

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
      let color = '#16a34a';
      let reverse = false;
      let speedSec = 1.05;

      if (isInputToAgent) {
        if (visualFlowStage === 'input_to_agent') {
          active = true;
          color = '#0284c7';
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
            color = '#d97706';
            reverse = true;
            speedSec = 1.35;
          }
        } else if (isExcelEdge && visualFlowStage === 'tool_excel_call') {
          active = true;
          color = '#059669';
          reverse = true; // Agent -> Excel
          speedSec = 0.8;
        } else if (isExcelEdge && visualFlowStage === 'tool_excel_return') {
          active = true;
          color = '#059669';
          reverse = false; // Excel -> Agent
          speedSec = 0.8;
        } else if (isFsEdge && visualFlowStage === 'tool_fs_call') {
          active = true;
          color = '#d97706';
          reverse = true; // Agent -> Fichiers
          speedSec = 0.8;
        } else if (isFsEdge && visualFlowStage === 'tool_fs_return') {
          active = true;
          color = '#d97706';
          reverse = false; // Fichiers -> Agent
          speedSec = 0.8;
        }
      } else if (isAgentToOutput) {
        if (visualFlowStage === 'agent_to_output') {
          active = true;
          color = '#16a34a';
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
          stroke: isToolsEdge ? '#9ca3af' : '#6b7280',
        },
      };
    });
  }, [edges, nodeTypeById, visualFlowStage, pendingInterrupt]);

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
      void fitView({ padding: 0.25, duration: 220 });
    }, 40);
  };

  return (
    <div ref={wrapperRef} className="relative flex-1 h-full bg-[#fafafa]">
      <ProcessFlowHud />

      {globalErrors.length > 0 && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 max-w-md w-[90%] bg-white border border-red-200 rounded-xl px-4 py-2.5 shadow-sm flex items-start gap-2.5">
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
          <div className="pointer-events-auto bg-white border border-neutral-200 rounded-2xl px-6 py-5 max-w-xs text-center shadow-sm">
            <h3 className="font-display text-sm font-semibold text-neutral-900">
              Canevas vide
            </h3>
            <p className="text-xs text-neutral-500 mt-1.5 leading-relaxed">
              Glissez des blocs depuis la gauche ou chargez l’exemple M2GL.
            </p>
            <button
              type="button"
              onClick={handleResetDemo}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-neutral-900 hover:bg-neutral-800 rounded-lg transition-colors whitespace-nowrap"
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
        onDrop={onDrop}
        onDragOver={onDragOver}
        onNodeClick={(_, node) => selectNode(node.id)}
        onPaneClick={() => selectNode(null)}
        deleteKeyCode={['Backspace', 'Delete']}
        fitView
        fitViewOptions={{ padding: 0.25 }}
        minZoom={0.4}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={22}
          size={1.15}
          color="#d4d4d8"
        />
        <Controls position="bottom-left" showInteractive={false} />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          nodeColor={(node) => {
            if (node.type === 'agent') return '#111827';
            if (node.type === 'excel_tool') return '#059669';
            if (node.type === 'fs_tool') return '#d97706';
            return '#9ca3af';
          }}
          maskColor="rgba(250, 250, 250, 0.78)"
        />
      </ReactFlow>
    </div>
  );
}
