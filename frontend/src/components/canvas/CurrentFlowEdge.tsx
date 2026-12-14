import { BaseEdge, getBezierPath, type EdgeProps } from '@xyflow/react';

export interface CurrentFlowEdgeData extends Record<string, unknown> {
  active?: boolean;
  color?: string;
  dashed?: boolean;
  reverse?: boolean;
  speedSec?: number;
}

export function CurrentFlowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  markerEnd,
  data,
}: EdgeProps) {
  const edgeData = (data ?? {}) as CurrentFlowEdgeData;
  const isActive = Boolean(edgeData.active);
  const color = edgeData.color ?? '#16a34a';
  const dashed = Boolean(edgeData.dashed);
  const reverse = Boolean(edgeData.reverse);
  const speedSec = edgeData.speedSec ?? 1.25;

  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const pathId = `af-edge-path-${id}`;
  const keyPoints = reverse ? '1;0' : '0;1';
  const bubbleOffsets = [0, speedSec / 3, (speedSec * 2) / 3];

  return (
    <g className="af-current-edge">
      {/* Hidden reference path for animateMotion */}
      <path id={pathId} d={edgePath} fill="none" stroke="none" />

      {/* Subtle outer glow wire when current is flowing */}
      {isActive && (
        <path
          d={edgePath}
          fill="none"
          stroke={color}
          strokeWidth={6}
          strokeOpacity={0.16}
          strokeLinecap="round"
        />
      )}

      {/* Main wire */}
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          ...style,
          stroke: isActive ? color : style?.stroke ?? '#9ca3af',
          strokeWidth: isActive ? 2.25 : 1.65,
          strokeDasharray: dashed ? '5 4' : undefined,
        }}
      />

      {/* Flowing electric current bubbles along the active edge */}
      {isActive &&
        bubbleOffsets.map((beginSec, idx) => (
          <g key={idx}>
            {/* Soft luminous halo */}
            <circle r={6.5} fill={color} fillOpacity={0.28}>
              <animateMotion
                dur={`${speedSec}s`}
                begin={`${beginSec}s`}
                repeatCount="indefinite"
                keyPoints={keyPoints}
                keyTimes="0;1"
                calcMode="linear"
              >
                <mpath href={`#${pathId}`} />
              </animateMotion>
            </circle>

            {/* Bright core bubble */}
            <circle
              r={3.4}
              fill="#ffffff"
              stroke={color}
              strokeWidth={2}
            >
              <animateMotion
                dur={`${speedSec}s`}
                begin={`${beginSec}s`}
                repeatCount="indefinite"
                keyPoints={keyPoints}
                keyTimes="0;1"
                calcMode="linear"
              >
                <mpath href={`#${pathId}`} />
              </animateMotion>
            </circle>
          </g>
        ))}
    </g>
  );
}
