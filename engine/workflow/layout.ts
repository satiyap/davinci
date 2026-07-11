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
  labelHaloWidth, round, clearLabelAnchor, decollideLabels, isVertSide,
  CORNER_KEEPOUT, type Pt, type Side,
} from '../graph/route';
import { planEdges } from '../graph/channel';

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

  // 6. Edge routing via the channel planner (Hotfix 05): all edges — forward
  //    and back — travel allocated tracks in explicit carriers; ports are
  //    allocated at PORT_PITCH on the drawn outline (diamond, pill,
  //    parallelogram). The planner may adjust geometry (V3).
  const kinds = new Map(nodes.map((n) => [n.id, n.kind]));
  const placed: { id: string; x: number; y: number; w: number; h: number }[] = [];
  for (const [id, r] of nodeRects) placed.push({ id, ...r });
  const placedById = new Map(placed.map((p) => [p.id, p]));
  const plan = planEdges(
    placed,
    edges.filter((e) => nodeRects.has(e.from) && nodeRects.has(e.to) && e.from !== e.to),
    [],
    {
      direction,
      portZone: (id, side) => wfPortZone(kinds.get(id) ?? 'task', placedById.get(id)!, side),
      portPoint: (id, side, pos) => wfPortPoint(kinds.get(id) ?? 'task', placedById.get(id)!, side, pos),
    },
  );
  // The planner may have moved/grown nodes — copy the adjusted rects back.
  for (const p of placed) {
    const r = nodeRects.get(p.id)!;
    r.x = p.x; r.y = p.y; r.w = p.w; r.h = p.h;
  }
  const edgeRoutes: EdgeRoute[] = plan.routes.map((pr) => {
    const e = pr.edge as WfEdge;
    const anchor = longestSegment(pr.points);
    return {
      edge: e,
      points: pr.points,
      labelX: anchor.x,
      labelY: anchor.y - 6,
      labelW: e.label ? labelHaloWidth(e.label, LABEL_FONT) : 0,
      isBack: backKeys.has(`${e.from}->${e.to}`),
    };
  });

  // Normalize: outer-corridor tracks may run left of / above the node grid.
  // Shift everything so content clears the margins (title + lane strip).
  {
    let minX = Infinity, minY = Infinity;
    for (const r of nodeRects.values()) { minX = Math.min(minX, r.x); minY = Math.min(minY, r.y); }
    for (const er of edgeRoutes) for (const p of er.points) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); }
    if (Number.isFinite(minX)) {
      const shiftX = Math.max(0, marginX - minX);
      const shiftY = Math.max(0, marginY - minY);
      if (shiftX > 0 || shiftY > 0) {
        for (const r of nodeRects.values()) { r.x += shiftX; r.y += shiftY; }
        for (const er of edgeRoutes) {
          for (const p of er.points) { p.x += shiftX; p.y += shiftY; }
          er.labelX += shiftX; er.labelY += shiftY;
        }
      }
    }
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

/** Skew of the input/output parallelogram (must match the svg painter). */
const IO_SKEW = 14;

/**
 * Legal port zone for a workflow node kind + side (shape-true, like the
 * architecture P1 table): pill ends and diamond vertices attach near their
 * apex; parallelogram flats exclude the skewed corners.
 */
function wfPortZone(kind: WfNode['kind'], r: NodeRect, side: Side): { lo: number; hi: number } | null {
  const vert = isVertSide(side);
  const len = vert ? r.h : r.w;
  const origin = vert ? r.y : r.x;
  const K = CORNER_KEEPOUT;
  const full = () => ({ lo: origin + K, hi: origin + len - K });
  const center = (tol = 4) => ({ lo: origin + len / 2 - tol, hi: origin + len / 2 + tol });
  switch (kind) {
    case 'decision':
      // Diamond: middle half of each side, ports on the sloped outline.
      return { lo: origin + len * 0.25, hi: origin + len * 0.75 };
    case 'start':
    case 'stop':
    case 'wait': {
      // Pill (rx = h/2): flat top/bottom between the rounded caps; the
      // left/right rounded ends attach at mid-height only.
      if (vert) return center();
      const cap = Math.max(r.h / 2, K);
      return { lo: r.x + cap, hi: r.x + r.w - cap };
    }
    case 'input':
      // Leans right: top edge spans [x+s, x+w]; bottom edge [x, x+w−s].
      if (side === 'top') return { lo: r.x + IO_SKEW + K, hi: r.x + r.w - K };
      if (side === 'bottom') return { lo: r.x + K, hi: r.x + r.w - IO_SKEW - K };
      return center();
    case 'output':
      // Leans left: top edge spans [x, x+w−s]; bottom edge [x+s, x+w].
      if (side === 'top') return { lo: r.x + K, hi: r.x + r.w - IO_SKEW - K };
      if (side === 'bottom') return { lo: r.x + IO_SKEW + K, hi: r.x + r.w - K };
      return center();
    case 'fork':
    case 'join':
      if (vert) return center(2); // 8px-tall bar
      return full();
    default:
      return full();
  }
}

/** Exact outline point for a workflow port (diamond slopes, parallelogram
 *  skew); rect kinds attach on the plain border. */
function wfPortPoint(kind: WfNode['kind'], r: NodeRect, side: Side, pos: number): Pt {
  const zone = wfPortZone(kind, r, side);
  const clamped = zone ? Math.max(zone.lo, Math.min(zone.hi, pos)) : pos;
  if (kind === 'decision') {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    if (side === 'top' || side === 'bottom') {
      const drop = (r.h / 2) * Math.min(1, Math.abs(clamped - cx) / (r.w / 2));
      return { x: clamped, y: side === 'top' ? r.y + drop : r.y + r.h - drop };
    }
    const inset = (r.w / 2) * Math.min(1, Math.abs(clamped - cy) / (r.h / 2));
    return { x: side === 'left' ? r.x + inset : r.x + r.w - inset, y: clamped };
  }
  if ((kind === 'input' || kind === 'output') && isVertSide(side)) {
    const t = Math.min(1, Math.max(0, (clamped - r.y) / r.h));
    if (kind === 'input') {
      // left edge (x+s,y)→(x,y+h); right edge (x+w,y)→(x+w−s,y+h)
      return side === 'left'
        ? { x: r.x + IO_SKEW * (1 - t), y: clamped }
        : { x: r.x + r.w - IO_SKEW * t, y: clamped };
    }
    // output: left edge (x,y)→(x+s,y+h); right edge (x+w−s,y)→(x+w,y+h)
    return side === 'left'
      ? { x: r.x + IO_SKEW * t, y: clamped }
      : { x: r.x + r.w - IO_SKEW * (1 - t), y: clamped };
  }
  switch (side) {
    case 'left': return { x: r.x, y: clamped };
    case 'right': return { x: r.x + r.w, y: clamped };
    case 'top': return { x: clamped, y: r.y };
    case 'bottom': return { x: clamped, y: r.y + r.h };
  }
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