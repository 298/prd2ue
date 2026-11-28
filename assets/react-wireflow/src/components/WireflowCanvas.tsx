import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  type Edge,
  type EdgeProps,
  Handle,
  MiniMap,
  type Node,
  type NodeProps,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getSmoothStepPath,
  useEdgesState,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  EDGE_STYLE_TOKENS,
  LAYOUT_TOKENS,
  type EdgeSemanticType,
  type NodeInstanceDef,
  type WireflowProjectModel,
} from '../data/wireflowModel';
import { type EdgeRoutePlan, useCanvasEdgeLanes } from '../utils/edgeLaneRouter';

interface EdgeUiContextValue {
  routeMap: Record<string, EdgeRoutePlan>;
  hoveredEdgeId: string | null;
  jumpedEdgeId: string | null;
  setHoveredEdgeId: (id: string | null) => void;
  triggerEdgeJumpHighlight: (id: string) => void;
  renderScreen: (screenKey: string) => React.ReactNode;
}

const EdgeUiContext = createContext<EdgeUiContextValue>({
  routeMap: {},
  hoveredEdgeId: null,
  jumpedEdgeId: null,
  setHoveredEdgeId: () => undefined,
  triggerEdgeJumpHighlight: () => undefined,
  renderScreen: () => null,
});

type WfFlowNode = Node<Record<string, unknown> & { def: NodeInstanceDef }, 'screenNode'>;

const ScreenFlowNode: React.FC<NodeProps<WfFlowNode>> = ({ data }) => {
  const { renderScreen } = useContext(EdgeUiContext);
  const def = data.def;
  const leftInPorts = def.inPorts.filter((p) => p.side !== 'right');
  const rightInPorts = def.inPorts.filter((p) => p.side === 'right');

  return (
    <div
      className="wf-screen-shell"
      style={{ width: def.width }}
      data-testid={`wf-node-${def.nodeId}`}
      data-page-origin={def.pageOrigin}
      data-node-render-mode={def.renderMode}
    >
      <div className="wf-shell-bar" style={{ position: 'relative' }} title="按住此处拖拽移动区域">
        {leftInPorts.map((p, idx) => (
          <Handle
            key={p.id}
            type="target"
            position={Position.Left}
            id={p.id}
            title={p.label}
            className="wf-target-handle"
            style={{
              left: -6,
              top:
                leftInPorts.length === 1
                  ? '50%'
                  : `${Math.round(((idx + 1) / (leftInPorts.length + 1)) * 100)}%`,
            }}
          />
        ))}
        <div className="wf-shell-title-wrap">
          <span className="wf-drag-grip" aria-hidden="true">
            ⋮⋮
          </span>
          <span className="wf-shell-title">{def.title}</span>
        </div>
        <div className="wf-shell-badges">
          {def.isEntry && <span className="wf-badge entry">起点</span>}
          {def.isExit && <span className="wf-badge exit">终点</span>}
          {def.renderMode === 'external-ref' && <span className="wf-badge ext">外部引用</span>}
        </div>
        {rightInPorts.map((p, idx) => (
          <Handle
            key={p.id}
            type="target"
            position={Position.Right}
            id={p.id}
            title={p.label}
            className="wf-target-handle"
            style={{
              right: -6,
              top:
                rightInPorts.length === 1
                  ? '50%'
                  : `${Math.round(((idx + 1) / (rightInPorts.length + 1)) * 100)}%`,
            }}
          />
        ))}
      </div>

      <div className="wf-shell-content nodrag nopan">{renderScreen(def.screenKey)}</div>
    </div>
  );
};

const WireflowEdge: React.FC<EdgeProps> = ({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
}) => {
  const { routeMap, hoveredEdgeId, jumpedEdgeId, setHoveredEdgeId, triggerEdgeJumpHighlight } =
    useContext(EdgeUiContext);
  const { screenToFlowPosition, setCenter, getZoom, getNode } = useReactFlow();
  const plan = routeMap[id];

  const [edgePath, defaultLabelX, defaultLabelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
    centerX: plan?.centerX,
    centerY: plan?.centerY,
    offset: plan?.offset ?? 24,
  });

  const edgeType = ((data as { edgeType?: EdgeSemanticType } | undefined)?.edgeType ??
    'primary') as EdgeSemanticType;
  const label = (data as { label?: string } | undefined)?.label ?? '';
  const token = EDGE_STYLE_TOKENS[edgeType];

  let labelX = defaultLabelX;
  let labelY = defaultLabelY;
  if (plan?.centerX !== undefined && Math.abs(targetY - sourceY) > 36) {
    labelX = plan.centerX;
    labelY = sourceY + (targetY - sourceY) * plan.labelRatio;
  } else if (plan?.centerY !== undefined && Math.abs(targetX - sourceX) > 60) {
    labelX = sourceX + (targetX - sourceX) * plan.labelRatio;
    labelY = plan.centerY;
  }

  const handleJump = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (window.getSelection()?.toString().trim()) return;

      const clickPt = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const distSrc = Math.hypot(clickPt.x - sourceX, clickPt.y - sourceY);
      const distDst = Math.hypot(clickPt.x - targetX, clickPt.y - targetY);
      const goTarget = distDst >= distSrc;

      const destX = goTarget ? targetX : sourceX;
      const destY = goTarget ? targetY : sourceY;
      const destPort = goTarget ? targetPosition : sourcePosition;
      const destNode = getNode(goTarget ? target : source);
      const nodeW = destNode?.measured?.width ?? destNode?.width ?? 0;

      let cx = destX;
      let cy = destY;
      if (nodeW > 0) {
        const horizShift = Math.min(nodeW * 0.35, 260);
        if (destPort === Position.Left) cx = destX + horizShift;
        else if (destPort === Position.Right) cx = destX - horizShift;
        if (goTarget) cy = destY + 120;
      }

      setCenter(cx, cy, {
        zoom: Math.max(getZoom(), LAYOUT_TOKENS.jumpMinZoom),
        duration: LAYOUT_TOKENS.jumpDurationMs,
      });
      triggerEdgeJumpHighlight(id);
    },
    [
      id,
      source,
      target,
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourcePosition,
      targetPosition,
      screenToFlowPosition,
      getNode,
      setCenter,
      getZoom,
      triggerEdgeJumpHighlight,
    ]
  );

  const isHighlighted = hoveredEdgeId === id || jumpedEdgeId === id;
  const isDimmed = hoveredEdgeId !== null && hoveredEdgeId !== id && jumpedEdgeId !== id;
  const opacity = isDimmed ? 0.22 : 1;

  return (
    <g
      data-edge-id={id}
      data-edge-type={edgeType}
      data-lane-x={plan?.laneX ?? ''}
      data-hovered={isHighlighted ? 'true' : 'false'}
      style={{ opacity, transition: 'opacity 0.14s ease' }}
    >
      {/* 5px 白色半透明护道（Halo） */}
      <path
        d={edgePath}
        fill="none"
        stroke="rgba(255, 255, 255, 0.9)"
        strokeWidth={isHighlighted ? 7 : 5}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ pointerEvents: 'none' }}
      />
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        interactionWidth={0}
        style={{
          stroke: token.color,
          strokeWidth: isHighlighted ? 3.2 : token.strokeWidth,
          strokeDasharray: token.dasharray,
        }}
      />
      {/* 显式 10px 透明命中带：兼容 elementsSelectable={false}，支持悬停高亮与单击跳至远端 */}
      <path
        d={edgePath}
        fill="none"
        stroke="transparent"
        strokeWidth={10}
        className="react-flow__edge-interaction"
        data-testid={`edge-hit-${id}`}
        onMouseEnter={() => setHoveredEdgeId(id)}
        onMouseLeave={() => setHoveredEdgeId(null)}
        onClick={handleJump}
        style={{ cursor: 'pointer' }}
      >
        <title>点击跳转至连线另一端</title>
      </path>
      {label && (
        <EdgeLabelRenderer>
          <div
            className={`wf-edge-label nodrag nopan type-${edgeType} ${isHighlighted ? 'hovered' : ''} ${isDimmed ? 'dimmed' : ''}`}
            data-testid={`edge-label-${id}`}
            title="点击跳转至连线另一端；拖选可复制文字"
            onMouseEnter={() => setHoveredEdgeId(id)}
            onMouseLeave={() => setHoveredEdgeId(null)}
            onClick={handleJump}
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              background: token.badgeBg,
              borderColor: isHighlighted ? token.color : token.badgeBorder,
              color: token.badgeText,
            }}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  );
};

const nodeTypes = { screenNode: ScreenFlowNode };
const edgeTypes = { wireflowEdge: WireflowEdge };

const CanvasInner: React.FC<{
  model: WireflowProjectModel;
  canvasId: string;
  focusNodeId: string | null;
  focusSeq: number;
  resizeSeq: number;
  wrapperRef: React.RefObject<HTMLDivElement>;
  renderScreen: (screenKey: string) => React.ReactNode;
}> = ({ model, canvasId, focusNodeId, focusSeq, resizeSeq, wrapperRef, renderScreen }) => {
  const { fitView, setCenter, getNode } = useReactFlow();
  const nodesInitialized = useNodesInitialized();
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [jumpedEdgeId, setJumpedEdgeId] = useState<string | null>(null);
  const jumpTimerRef = useRef<number | null>(null);

  const triggerEdgeJumpHighlight = useCallback((edgeId: string) => {
    if (jumpTimerRef.current !== null) {
      window.clearTimeout(jumpTimerRef.current);
    }
    setJumpedEdgeId(edgeId);
    jumpTimerRef.current = window.setTimeout(() => {
      setJumpedEdgeId(null);
      jumpTimerRef.current = null;
    }, LAYOUT_TOKENS.jumpHighlightMs);
  }, []);

  useEffect(() => {
    return () => {
      if (jumpTimerRef.current !== null) window.clearTimeout(jumpTimerRef.current);
    };
  }, []);

  const initialNodes: WfFlowNode[] = useMemo(
    () =>
      model.nodes
        .filter((n) => n.canvasId === canvasId)
        .map((def) => ({
          id: def.nodeId,
          type: 'screenNode',
          position: { x: def.x, y: def.y },
          data: { def },
          draggable: true,
          dragHandle: '.wf-shell-bar',
        })),
    [model.nodes, canvasId]
  );

  const canvasTransitions = useMemo(
    () => model.transitions.filter((t) => t.canvasId === canvasId),
    [model.transitions, canvasId]
  );

  const activeEdgeTypes = useMemo(() => {
    const present = new Set<EdgeSemanticType>(canvasTransitions.map((t) => t.edgeType));
    return (Object.keys(EDGE_STYLE_TOKENS) as EdgeSemanticType[]).filter((k) => present.has(k));
  }, [canvasTransitions]);

  const initialEdges: Edge[] = useMemo(
    () =>
      canvasTransitions.map((t) => ({
        id: t.transitionId,
        source: t.sourceNodeId,
        sourceHandle: t.sourceHandle,
        target: t.targetNodeId,
        targetHandle: t.targetHandle,
        type: 'wireflowEdge',
        zIndex: 2000,
        markerEnd: {
          type: 'arrowclosed' as const,
          color: EDGE_STYLE_TOKENS[t.edgeType].color,
        },
        data: {
          label: `${t.transitionId}｜${t.label}`,
          edgeType: t.edgeType,
        },
      })),
    [canvasTransitions]
  );

  const [nodes, setNodes, onNodesChange] = useNodesState<WfFlowNode>(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialEdges);

  useEffect(() => {
    setNodes(initialNodes);
    setEdges(initialEdges);
    setHoveredEdgeId(null);
    setJumpedEdgeId(null);
  }, [initialNodes, initialEdges, setNodes, setEdges]);

  const handleResetLayout = useCallback(() => {
    setNodes(initialNodes);
    requestAnimationFrame(() => fitView({ padding: 0.08, duration: 180 }));
  }, [initialNodes, setNodes, fitView]);

  useEffect(() => {
    if (!nodesInitialized) return;
    const raf = window.requestAnimationFrame(() => {
      const containerW = wrapperRef.current?.clientWidth ?? 0;
      const containerH = wrapperRef.current?.clientHeight ?? 0;
      if (containerW <= 0 || containerH <= 0) return;
      if (focusNodeId) {
        const node = getNode(focusNodeId);
        if (node && node.measured?.width && node.measured?.height) {
          const w = node.measured.width;
          const h = node.measured.height;
          const dynamicZoom = Math.max(
            0.55,
            Math.min(1.0, Math.min((containerW * 0.78) / w, (containerH * 0.78) / Math.min(h, 900)))
          );
          setCenter(node.position.x + w / 2, node.position.y + Math.min(h / 2, 340), {
            zoom: dynamicZoom,
            duration: 180,
          });
          return;
        }
      }
      fitView({ padding: 0.08, duration: 180 });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [nodesInitialized, canvasId, focusNodeId, focusSeq, resizeSeq, wrapperRef, fitView, setCenter, getNode]);

  const routeMap = useCanvasEdgeLanes(edges);
  const edgeCtxValue = useMemo<EdgeUiContextValue>(
    () => ({
      routeMap,
      hoveredEdgeId,
      jumpedEdgeId,
      setHoveredEdgeId,
      triggerEdgeJumpHighlight,
      renderScreen,
    }),
    [routeMap, hoveredEdgeId, jumpedEdgeId, triggerEdgeJumpHighlight, renderScreen]
  );

  return (
    <EdgeUiContext.Provider value={edgeCtxValue}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodesDraggable={true}
        nodesConnectable={false}
        edgesReconnectable={false}
        elementsSelectable={false}
        elevateNodesOnSelect={false}
        zIndexMode="manual"
        defaultEdgeOptions={{ zIndex: 2000 }}
        zoomOnDoubleClick={false}
        minZoom={LAYOUT_TOKENS.canvasMinZoom}
        maxZoom={LAYOUT_TOKENS.canvasMaxZoom}
        panOnDrag
      >
        <Panel position="top-left">
          <div className="ue-edge-legend" data-testid="edge-legend">
            {activeEdgeTypes.map((type) => {
              const tk = EDGE_STYLE_TOKENS[type];
              return (
                <span key={type} className="ue-legend-item" data-legend-type={type}>
                  <svg width="24" height="10" aria-hidden="true">
                    <line
                      x1="0"
                      y1="5"
                      x2="24"
                      y2="5"
                      stroke={tk.color}
                      strokeWidth={tk.strokeWidth}
                      strokeDasharray={tk.dasharray}
                    />
                  </svg>
                  <span>{tk.label}</span>
                </span>
              );
            })}
          </div>
        </Panel>
        <Panel position="top-right">
          <button
            type="button"
            className="ue-reset-btn"
            data-testid="btn-reset-layout"
            onClick={handleResetLayout}
            title="恢复当前画布默认节点位置"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
            <span>重置排版</span>
          </button>
        </Panel>
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable />
      </ReactFlow>
    </EdgeUiContext.Provider>
  );
};

export const WireflowCanvas: React.FC<{
  model: WireflowProjectModel;
  canvasId: string;
  focusNodeId: string | null;
  focusSeq: number;
  resizeSeq?: number;
  renderScreen: (screenKey: string) => React.ReactNode;
}> = ({ model, canvasId, focusNodeId, focusSeq, resizeSeq = 0, renderScreen }) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={wrapperRef} className="ue-wireflow-wrapper" data-testid="wireflow-container">
      <ReactFlowProvider key={canvasId}>
        <CanvasInner
          model={model}
          canvasId={canvasId}
          focusNodeId={focusNodeId}
          focusSeq={focusSeq}
          resizeSeq={resizeSeq}
          wrapperRef={wrapperRef}
          renderScreen={renderScreen}
        />
      </ReactFlowProvider>
    </div>
  );
};
