/**
 * Workflow layout — Phase 1.
 *
 * Measures nodes, runs the shared `graph/arrange.ts` fast tier, then routes
 * edges (orthogonal elbows, decision side-exits, back-edge side channels) and
 * lays out lanes and notes. Deterministic and DOM-free.
 */
import type { WorkflowModel, WfNode, WfEdge, WfLane, WfNote } from '../types';
import type { ArrangeConstraints, ArrangeOptions, ArrangeResult } from '../graph/arrange';
import { arrange } from '../graph/arrange';
import { maxLineWidth } from '../core/text';
import {
  routeEdge, collapseRoute, labelHaloWidth, round, clearLabelAnchor, decollideLabels,
  JETTY, ALIGN_TOL, type Pt, type Port, type Side, type RouteCtx,
} from '../graph/route';

const NODE_FONT = 13;
const LABEL_FONT = 11;
const LINE_H = 1.3;

export interface NodeRect { x: number; y: number; w: number; h: number; }
export interface EdgeRoute {
  edge: WfEdge;
  points: Pt[];
  labelX: number;
  labelY: number;
  labelW: number;
  isBack: boolean;
}
export interface LaneBand { lane: WfLane; x: number; y: number; w: number; h: number; }
export interface NoteRect { note: WfNote; x: number; y: number; w: number; h: number; }

export interface WorkflowLayout {
  width: number;
  height: number;
  titleY?: number;
  titleText?: string;
  nodeRects: Map<string, NodeRect>;
  nodeKinds: Map<string, WfNode['kind']>;
  edgeRoutes: EdgeRoute[];
  laneBands: LaneBand[];
  noteRects: NoteRect[];
  metrics: ArrangeResult['metrics'];
  backEdgeCount: number;
}

/** Measure a node's box size from its label and kind. */
export function measureNode(node: WfNode): { w: number; h: number } {
  const text = node.name || node.id;
  const textW = maxLineWidth(text, NODE_FONT);
  const lines = text.split('\n').length;
  const textH = lines * NODE_FONT * LINE_H;
  switch (node.kind) {
    case 'decision':
      return { w: Math.max(textW * 1.7, 90), h: Math.max(textH * 2.4, 60) };
    case 'fork':
    case 'join':
      return { w: Math.max(120, textW + 16), h: 8 };
    case 'start':
    case 'stop': {
      const w = textW + 32; // pill needs room for the rounded ends
      const h = Math.max(textH + 16, 36);
      return { w: Math.max(w, h), h }; // rx = h/2 needs w >= h
    }
    case 'input':
    case 'output':
      return { w: textW + 16 + 28, h: Math.max(textH + 12, 40) }; // +28 for the 14px skew on both sides
    case 'wait':
      return { w: textW + 28, h: Math.max(textH + 18, 44) };
    case 'subprocess':
      return { w: textW + 32, h: Math.max(textH + 16, 40) }; // inset vertical rules
    case 'task':
    default:
      return { w: textW + 32, h: Math.max(textH + 16, 40) };
  }
}

export function layoutWorkflow(model: WorkflowModel): WorkflowLayout {
  const { nodes, edges, lanes, notes, hints, direction, title } = model;

  // 1. Measure.
  const sizes = new Map<string, { w: number; h: number }>();
  for (const n of nodes) sizes.set(n.id, measureNode(n));

  // 2. Build arrange inputs.
  const items = nodes.map((n) => {
    const s = sizes.get(n.id)!;
    return { id: n.id, w: s.w, h: s.h };
  });
  const arrangeEdges = edges.map((e) => ({ from: e.from, to: e.to }));
  const constraints: ArrangeConstraints = {
    sameRank: hints.sameRank,
    before: hints.before,
    order: hints.order,
    align: hints.align,
  };
  const opts: Partial<ArrangeOptions> = {
    direction,
    quality: hints.quality ?? 'tidy',
    rankGap: hints.rankGap ?? 44,
    nodeGap: hints.nodeGap ?? 36,
  };

  const result = arrange(items, arrangeEdges, constraints, opts);

  // 3. Back edges.
  const backKeys = new Set<string>();
  for (const be of result.backEdges) backKeys.add(`${be.from}->${be.to}`);

  // 4. Margins: title height + lane label strip + back-edge channel space.
  const titleH = title ? title.split('\n').length * 20 + 12 : 0;
  const laneStripH = lanes.length > 0 ? 26 : 0;
  const marginX = 40; // room for back-edge channels + outer padding
  const marginY = titleH + laneStripH + 24;

  // 5. Node rects (offset into final coordinate space).
  const nodeRects = new Map<string, NodeRect>();
  for (const n of nodes) {
    const p = result.pos.get(n.id);
    const s = sizes.get(n.id)!;
    if (!p) continue;
    nodeRects.set(n.id, { x: p.x + marginX, y: p.y + marginY, w: s.w, h: s.h });
  }

  // 6. Edge routing.
  const edgeRoutes: EdgeRoute[] = [];
  // Pre-compute a per-(from) outgoing-edge index for parallel offset on the
  // corridor between the same pair of ranks.
  for (const e of edges) {
    const a = nodeRects.get(e.from);
    const b = nodeRects.get(e.to);
    if (!a || !b) continue;
    const isBack = backKeys.has(`${e.from}->${e.to}`);
    const route = routeWorkflowEdge(e, a, b, isBack, nodeRects, marginX, direction);
    edgeRoutes.push(route);
  }

  // R4.3 — clear-interval label placement. After all routing is done, recompute
  // each label's anchor to avoid edge-edge intersections where a clear interval
  // exists on the label's segment.
  {
    const allPts = edgeRoutes.map((r) => r.points);
    for (const r of edgeRoutes) {
      if (!r.edge.label || r.labelW <= 0) continue;
      const anchor = clearLabelAnchor(r.points, allPts, r.labelW);
      r.labelX = anchor.x;
      r.labelY = anchor.y - 6;
    }
  }

  // P5b — global label de-collision: nudge overlapping labels apart.
  decollideLabels(edgeRoutes);

  // 7. Lanes: background bands covering each lane's nodes.
  const laneBands: LaneBand[] = [];
  if (lanes.length > 0) {
    const allYs = [...nodeRects.values()].map((r) => r.y);
    const allBottoms = [...nodeRects.values()].map((r) => r.y + r.h);
    const top = allYs.length ? Math.min(...allYs) - 16 : 0;
    const bottom = allBottoms.length ? Math.max(...allBottoms) + 16 : 0;
    for (const lane of lanes) {
      const members = nodes.filter((n) => n.laneId === lane.id);
      if (members.length === 0) continue;
      const xs = members.map((n) => nodeRects.get(n.id)!.x);
      const rights = members.map((n) => { const r = nodeRects.get(n.id)!; return r.x + r.w; });
      const x = Math.min(...xs) - 16;
      const w = Math.max(...rights) + 16 - x;
      laneBands.push({ lane, x, y: top, w, h: bottom - top });
    }
  }

  // 8. Notes: placed beside their node.
  const noteRects: NoteRect[] = [];
  for (const note of notes) {
    const r = nodeRects.get(note.nodeId);
    if (!r) continue;
    const w = Math.max(maxLineWidth(note.text, 11) + 16, 80);
    const lines = note.text.split('\n').length;
    const h = lines * 11 * LINE_H + 12;
    const x = note.position === 'left' ? r.x - w - 8 : r.x + r.w + 8;
    const y = r.y;
    noteRects.push({ note, x, y, w, h });
  }

  // 9. Total canvas size.
  let maxX = 0, maxY = 0;
  for (const r of nodeRects.values()) maxX = Math.max(maxX, r.x + r.w);
  for (const r of nodeRects.values()) maxY = Math.max(maxY, r.y + r.h);
  for (const nb of noteRects) maxX = Math.max(maxX, nb.x + nb.w);
  for (const lb of laneBands) { maxX = Math.max(maxX, lb.x + lb.w); maxY = Math.max(maxY, lb.y + lb.h); }
  for (const er of edgeRoutes) {
    for (const p of er.points) { maxX = Math.max(maxX, p.x + 20); maxY = Math.max(maxY, p.y); }
  }
  const width = maxX + 40;
  const height = maxY + 30;

  const titleY = title ? titleH - 4 : undefined;

  return {
    width,
    height,
    titleY,
    titleText: title,
    nodeRects,
    nodeKinds: new Map(nodes.map((n) => [n.id, n.kind])),
    edgeRoutes,
    laneBands,
    noteRects,
    metrics: result.metrics,
    backEdgeCount: backKeys.size,
  };
}

/** Route a single edge: straight, elbow, or back-edge side channel (R1). */
function routeWorkflowEdge(
  edge: WfEdge,
  a: NodeRect,
  b: NodeRect,
  isBack: boolean,
  nodeRects: Map<string, NodeRect>,
  marginX: number,
  direction: 'TB' | 'LR',
): EdgeRoute {
  const srcCx = a.x + a.w / 2;
  const dstCx = b.x + b.w / 2;
  let points: Pt[];
  let labelX: number, labelY: number;

  if (isBack) {
    // Side channel: choose the side away from the diagram center.
    const allXs = [...nodeRects.values()].map((r) => r.x);
    const minX = allXs.length ? Math.min(...allXs) : 0;
    const useRight = srcCx > (minX + (marginX || 0));
    const channelX = useRight
      ? Math.max(...[...nodeRects.values()].map((r) => r.x + r.w)) + 28
      : minX - 28;
    const srcPt: Pt = useRight
      ? { x: a.x + a.w, y: a.y + a.h / 2 }
      : { x: a.x, y: a.y + a.h / 2 };
    const dstPt: Pt = useRight
      ? { x: b.x + b.w, y: b.y + b.h / 2 }
      : { x: b.x, y: b.y + b.h / 2 };
    // Back edges are same-side (both right or both left) → U-shape through
    // the outer channel. 4-point path; collapseRoute drops collinear points.
    points = collapseRoute([
      srcPt,
      { x: channelX, y: srcPt.y },
      { x: channelX, y: dstPt.y },
      dstPt,
    ]);
    const anchor = longestSegment(points);
    labelX = anchor.x;
    labelY = anchor.y - 6;
  } else {
    // TB flow: src exits bottom, dst enters top. LR flow: src exits right,
    // dst enters left. Both are facing sides → routeEdge picks straight/L/Z.
    const isLR = direction === 'LR';
    const srcSide: Side = isLR ? 'right' : 'bottom';
    const dstSide: Side = isLR ? 'left' : 'top';
    const srcPort: Port = {
      pt: isLR ? { x: a.x + a.w, y: a.y + a.h / 2 } : { x: srcCx, y: a.y + a.h },
      side: srcSide,
      rect: a,
    };
    const dstPort: Port = {
      pt: isLR ? { x: b.x, y: b.y + b.h / 2 } : { x: dstCx, y: b.y },
      side: dstSide,
      rect: b,
    };
    const ctx: RouteCtx = { obstacles: [], srcId: edge.from, dstId: edge.to };
    points = routeEdge(srcPort, dstPort, ctx);
    const anchor = longestSegment(points);
    labelX = anchor.x;
    labelY = anchor.y - 6;
  }

  const labelW = edge.label ? labelHaloWidth(edge.label, LABEL_FONT) : 0;
  return { edge, points, labelX, labelY, labelW, isBack };
}

/** Midpoint of the longest segment in a polyline — label anchor. */
function longestSegment(points: Pt[]): Pt {
  if (points.length === 1) return points[0]!;
  let best = 0, bestLen = -1;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!, b = points[i + 1]!;
    const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (len > bestLen) { bestLen = len; best = i; }
  }
  const a = points[best]!, b = points[best + 1]!;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export { round };

// Keep JETTY/ALIGN_TOL referenced (imported for the grammar but the values
// are used inside routeEdge; this prevents unused-import lints under strict TS).
void JETTY; void ALIGN_TOL;