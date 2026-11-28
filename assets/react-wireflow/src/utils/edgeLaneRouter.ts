import { type Edge, type InternalNode, type Node, Position, useStore } from '@xyflow/react';

export interface EdgeRoutePlan {
  centerX?: number;
  centerY?: number;
  offset: number;
  labelRatio: number;
  laneX?: number;
}

export interface EdgeGeom {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourcePosition: Position;
  targetPosition: Position;
}

interface NodeRect {
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

type OrientationClass = 'horiz' | 'vert' | 'mixed';

function classifyOrientation(s: Position, t: Position): OrientationClass {
  const sH = s === Position.Left || s === Position.Right;
  const tH = t === Position.Left || t === Position.Right;
  if (sH && tH) return 'horiz';
  if (!sH && !tH) return 'vert';
  return 'mixed';
}

function getHandleAnchor(
  node: InternalNode<Node>,
  type: 'source' | 'target',
  handleId?: string | null,
  fallbackPos: Position = Position.Right
): { x: number; y: number; position: Position } {
  const posAbs = node.internals?.positionAbsolute ?? { x: 0, y: 0 };
  const w = node.measured?.width ?? node.width ?? 680;
  const h = node.measured?.height ?? node.height ?? 320;
  const list =
    type === 'source'
      ? node.internals?.handleBounds?.source
      : node.internals?.handleBounds?.target;
  const found = list?.find((hb) => (handleId ? hb.id === handleId : true));
  if (found) {
    return {
      x: posAbs.x + found.x + found.width / 2,
      y: posAbs.y + found.y + found.height / 2,
      position: found.position,
    };
  }
  if (fallbackPos === Position.Left) return { x: posAbs.x, y: posAbs.y + h / 2, position: Position.Left };
  if (fallbackPos === Position.Top) return { x: posAbs.x + w / 2, y: posAbs.y, position: Position.Top };
  if (fallbackPos === Position.Bottom) return { x: posAbs.x + w / 2, y: posAbs.y + h, position: Position.Bottom };
  return { x: posAbs.x + w, y: posAbs.y + h / 2, position: Position.Right };
}

/**
 * 确定性正交多车道自动分轨算法：
 * 1. 同走廊多边按 24px 聚簇并分配独立车道，消除共线重合；
 * 2. 水平分 centerX、垂直分 centerY、混合拐角分 offset；
 * 3. maxSpread 夹逼防倒插；标签自动避开中间节点矩形错峰。
 */
export function computeCanvasEdgeRoutes(
  geoms: EdgeGeom[],
  nodeRects: NodeRect[]
): Record<string, EdgeRoutePlan> {
  const routes: Record<string, EdgeRoutePlan> = {};
  if (geoms.length === 0) return routes;

  const CLUSTER_TOLERANCE = 24;
  const LANE_STEP = 18;
  const LABEL_CANDIDATES = [0.5, 0.34, 0.66, 0.24, 0.76];

  const horizEdges: EdgeGeom[] = [];
  const vertEdges: EdgeGeom[] = [];
  const mixedEdges: EdgeGeom[] = [];

  for (const g of geoms) {
    const cls = classifyOrientation(g.sourcePosition, g.targetPosition);
    if (cls === 'horiz') horizEdges.push(g);
    else if (cls === 'vert') vertEdges.push(g);
    else mixedEdges.push(g);
  }

  const sourceStubRank = new Map<string, number>();
  const bySourceSide = new Map<string, EdgeGeom[]>();
  for (const g of geoms) {
    const key = `${g.source}:${g.sourcePosition}`;
    const arr = bySourceSide.get(key) ?? [];
    arr.push(g);
    bySourceSide.set(key, arr);
  }
  for (const arr of bySourceSide.values()) {
    arr.sort((a, b) => a.sourceY - b.sourceY || a.targetY - b.targetY || a.id.localeCompare(b.id));
    arr.forEach((g, idx) => sourceStubRank.set(g.id, idx));
  }

  const pickLabelRatio = (g: EdgeGeom, laneIdx: number, clusterSize: number): number => {
    if (clusterSize <= 1) return 0.5;
    const baseCandidates = [
      LABEL_CANDIDATES[laneIdx % 3],
      ...LABEL_CANDIDATES.filter((c) => c !== LABEL_CANDIDATES[laneIdx % 3]),
    ];
    for (const r of baseCandidates) {
      const px = g.sourceX + (g.targetX - g.sourceX) * r;
      const py = g.sourceY + (g.targetY - g.sourceY) * r;
      const hitsNode = nodeRects.some(
        (rect) =>
          rect.id !== g.source &&
          rect.id !== g.target &&
          px >= rect.left - 8 &&
          px <= rect.right + 8 &&
          py >= rect.top - 8 &&
          py <= rect.bottom + 8
      );
      if (!hitsNode) return r;
    }
    return LABEL_CANDIDATES[laneIdx % 3];
  };

  // 水平方向聚簇分 centerX 车道
  const horizWithMid = horizEdges
    .map((g) => ({
      g,
      rawMidX:
        g.sourcePosition === g.targetPosition
          ? g.sourcePosition === Position.Right
            ? Math.max(g.sourceX, g.targetX) + 42
            : Math.min(g.sourceX, g.targetX) - 42
          : (g.sourceX + g.targetX) / 2,
    }))
    .sort((a, b) => a.rawMidX - b.rawMidX || a.g.id.localeCompare(b.g.id));

  const horizClusters: Array<typeof horizWithMid> = [];
  for (const item of horizWithMid) {
    const last = horizClusters[horizClusters.length - 1];
    if (!last || Math.abs(item.rawMidX - last[0].rawMidX) > CLUSTER_TOLERANCE) {
      horizClusters.push([item]);
    } else {
      last.push(item);
    }
  }

  for (const cluster of horizClusters) {
    cluster.sort(
      (a, b) => a.g.targetY - b.g.targetY || a.g.sourceY - b.g.sourceY || a.g.id.localeCompare(b.g.id)
    );
    const avgMidX = cluster.reduce((s, c) => s + c.rawMidX, 0) / cluster.length;
    const k = cluster.length;
    cluster.forEach((item, i) => {
      const g = item.g;
      const stubRank = sourceStubRank.get(g.id) ?? 0;
      const rawDelta = (i - (k - 1) / 2) * LANE_STEP;
      const gap = Math.abs(g.targetX - g.sourceX);
      const maxSpread =
        g.sourcePosition !== g.targetPosition && gap > 60
          ? Math.max(24, (gap - 44) * 0.42)
          : 140;
      const clampedDelta = Math.max(-maxSpread, Math.min(maxSpread, rawDelta));
      const laneX = Math.round(avgMidX + clampedDelta);
      routes[g.id] = {
        centerX: laneX,
        laneX,
        offset: 24 + (stubRank % 5) * 12,
        labelRatio: pickLabelRatio(g, i, k),
      };
    });
  }

  // 垂直方向聚簇分 centerY 车道
  const vertWithMid = vertEdges
    .map((g) => ({ g, rawMidY: (g.sourceY + g.targetY) / 2 }))
    .sort((a, b) => a.rawMidY - b.rawMidY || a.g.id.localeCompare(b.g.id));

  const vertClusters: Array<typeof vertWithMid> = [];
  for (const item of vertWithMid) {
    const last = vertClusters[vertClusters.length - 1];
    if (!last || Math.abs(item.rawMidY - last[0].rawMidY) > CLUSTER_TOLERANCE) {
      vertClusters.push([item]);
    } else {
      last.push(item);
    }
  }

  for (const cluster of vertClusters) {
    cluster.sort(
      (a, b) => a.g.targetX - b.g.targetX || a.g.sourceX - b.g.sourceX || a.g.id.localeCompare(b.g.id)
    );
    const avgMidY = cluster.reduce((s, c) => s + c.rawMidY, 0) / cluster.length;
    const k = cluster.length;
    cluster.forEach((item, i) => {
      const g = item.g;
      const stubRank = sourceStubRank.get(g.id) ?? 0;
      const laneY = Math.round(avgMidY + (i - (k - 1) / 2) * LANE_STEP);
      routes[g.id] = {
        centerY: laneY,
        offset: 24 + (stubRank % 5) * 12,
        labelRatio: pickLabelRatio(g, i, k),
      };
    });
  }

  // 混合拐角边按 offset 分层避让
  mixedEdges.sort(
    (a, b) => a.targetY - b.targetY || a.sourceX - b.sourceX || a.id.localeCompare(b.id)
  );
  mixedEdges.forEach((g, idx) => {
    const stubRank = sourceStubRank.get(g.id) ?? idx;
    routes[g.id] = {
      offset: 24 + ((idx + stubRank) % 5) * 16,
      labelRatio: pickLabelRatio(g, idx, mixedEdges.length),
    };
  });

  return routes;
}

export function useCanvasEdgeLanes(edges: Edge[]): Record<string, EdgeRoutePlan> {
  const nodeLookup = useStore((s) => s.nodeLookup);
  const geoms: EdgeGeom[] = [];
  const nodeRects: NodeRect[] = [];

  for (const [id, n] of nodeLookup) {
    const posAbs = n.internals?.positionAbsolute ?? n.position;
    const w = n.measured?.width ?? n.width ?? 680;
    const h = n.measured?.height ?? n.height ?? 320;
    nodeRects.push({
      id,
      left: posAbs.x,
      top: posAbs.y,
      right: posAbs.x + w,
      bottom: posAbs.y + h,
    });
  }

  for (const edge of edges) {
    const src = nodeLookup.get(edge.source);
    const dst = nodeLookup.get(edge.target);
    if (!src || !dst) continue;
    const sAnchor = getHandleAnchor(src, 'source', edge.sourceHandle, Position.Right);
    const tAnchor = getHandleAnchor(dst, 'target', edge.targetHandle, Position.Left);
    geoms.push({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle,
      targetHandle: edge.targetHandle,
      sourceX: sAnchor.x,
      sourceY: sAnchor.y,
      targetX: tAnchor.x,
      targetY: tAnchor.y,
      sourcePosition: sAnchor.position,
      targetPosition: tAnchor.position,
    });
  }

  return computeCanvasEdgeRoutes(geoms, nodeRects);
}
