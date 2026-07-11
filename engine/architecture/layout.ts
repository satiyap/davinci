/**
 * Architecture layout — Phase 2.
 *
 * Recursive "zones as super-nodes" scheme (post-order over the zone tree):
 * each zone's direct children (nodes + child zones, already sized) are arranged
 * with the shared `graph/arrange.ts` pipeline over the *induced* edge set. Zone
 * boxes are sized to bound their laid-out children, then everything is
 * flattened to absolute coordinates and edges are routed in absolute space.
 */
import type {
  ArchitectureModel,
  ArchNode,
  ArchEdge,
  LayerStyle,
} from '../types';
import type { ArrangeConstraints, ArrangeOptions, ArrangeResult } from '../graph/arrange';
import { arrange } from '../graph/arrange';
import { getTheme } from '../themes';
import { maxLineWidth } from '../core/text';
import { buildPath, round, labelHaloWidth, type Pt } from '../graph/route';

const NODE_FONT = 13;
const STEREO_FONT = 8.5;
const LABEL_FONT = 11;
const LINE_H = 1.3;

/** Built-in fallback layer palette for architecture diagrams whose theme has
 *  no `layers` slot. Deterministic; arbitrary names get a generic slate style. */
const FALLBACK_LAYERS: Record<string, LayerStyle> = {
  edge: { primary: '#0284C7', background: '#E0F2FE', label: 'Edge' },
  data: { primary: '#16A34A', background: '#DCFCE7', label: 'Data' },
  app: { primary: '#6366F1', background: '#E0E7FF', label: 'App' },
  service: { primary: '#6366F1', background: '#E0E7FF', label: 'Service' },
  infra: { primary: '#64748B', background: '#F1F5F9', label: 'Infrastructure' },
  external: { primary: '#94A3B8', background: '#F8FAFC', label: 'External' },
};


export interface ArchNodeRect { id: string; x: number; y: number; w: number; h: number; }
export interface ArchZoneBox { id: string; x: number; y: number; w: number; h: number; }
export interface ArchEdgeRoute {
  edge: ArchEdge;
  points: Pt[];
  labelX: number;
  labelY: number;
  labelW: number;
}

export interface ArchitectureLayout {
  width: number;
  height: number;
  titleY?: number;
  titleText?: string;
  nodeRects: Map<string, ArchNodeRect>;
  zoneBoxes: Map<string, ArchZoneBox>;
  edgeRoutes: ArchEdgeRoute[];
  usedLayers: Map<string, LayerStyle>;
  metrics: ArrangeResult['metrics'];
}

/** Measure an architecture node's box from its kind + label. */
export function measureArchNode(node: ArchNode): { w: number; h: number } {
  const text = node.name || node.id;
  const textW = maxLineWidth(text, NODE_FONT);
  const lines = text.split('\n').length;
  const textH = lines * NODE_FONT * LINE_H;
  if (node.icon) {
    // 56×56 icon + label beneath
    return { w: Math.max(56, textW + 16), h: 56 + textH + 8 };
  }
  const hasStereo = ['service', 'app', 'cache', 'function'].includes(node.kind);
  const stereoH = hasStereo ? STEREO_FONT * LINE_H + 2 : 0;
  switch (node.kind) {
    case 'person':
    case 'actor':
      return { w: Math.max(textW + 16, 56), h: 52 + textH + 6 }; // figure + label below
    case 'database':
    case 'cache':
      return { w: Math.max(textW + 24, 70), h: Math.max(textH + stereoH + 28, 64) }; // cylinder caps
    case 'queue':
      return { w: Math.max(textW + 32, 90), h: Math.max(textH + 22, 48) }; // horizontal cylinder
    case 'gateway':
      return { w: Math.max(textW + 36, 90), h: Math.max(textH + 24, 56) }; // hexagon
    case 'storage':
      return { w: Math.max(textW + 24, 80), h: Math.max(textH + 18, 52) }; // folded corner
    case 'external':
      return { w: textW + 24, h: Math.max(textH + 16, 44) };
    case 'service':
    case 'app':
    case 'function':
      return { w: textW + 24, h: Math.max(textH + stereoH + 16, 48) };
    case 'node':
    default:
      return { w: textW + 24, h: Math.max(textH + 16, 44) };
  }
}

export function layoutArchitecture(model: ArchitectureModel): ArchitectureLayout {
  const { nodes, edges, zones, hints, direction, title } = model;
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const zoneMap = new Map(zones.map((z) => [z.id, z]));

  const PADDING_SIDE = 16, PADDING_TOP = 30, PADDING_BOTTOM = 16;

  // 1. Measure nodes.
  const nodeSizes = new Map<string, { w: number; h: number }>();
  for (const n of nodes) nodeSizes.set(n.id, measureArchNode(n));

  // 2. Post-order zone layout. zoneSize holds each zone's content size (w/h).
  const zoneContent = new Map<string, { w: number; h: number }>();
  const zoneItemPos = new Map<string, Map<string, Pt>>(); // zoneId → (itemId → rel pos)

  const childZones = (zid: string | undefined) =>
    zones.filter((z) => z.parentId === zid).map((z) => z.id);
  const childNodes = (zid: string | undefined) =>
    nodes.filter((n) => n.zoneId === zid).map((n) => n.id);

  const itemSize = (id: string): { w: number; h: number } => {
    if (nodeSizes.has(id)) return nodeSizes.get(id)!;
    // Zone item size = full box (content + padding) so the parent's arrange
    // reserves enough room and siblings never overlap.
    const c = zoneContent.get(id);
    if (c) return { w: c.w + PADDING_SIDE * 2, h: c.h + PADDING_TOP + PADDING_BOTTOM };
    return { w: 120, h: 80 };
  };

  const repOf = (nodeId: string, container: string | undefined): string => {
    const n = nodeMap.get(nodeId);
    if (!n) return nodeId;
    if (n.zoneId === container) return nodeId;
    if (!n.zoneId) return nodeId;
    let cur: string | undefined = n.zoneId;
    while (cur) {
      const z = zoneMap.get(cur);
      if (!z) return nodeId;
      if (z.parentId === container) return cur;
      cur = z.parentId;
    }
    return nodeId;
  };

  const layoutContainer = (container: string | undefined): ArrangeResult => {
    const itemIds = [...childNodes(container), ...childZones(container)];
    if (itemIds.length === 0) {
      return { pos: new Map(), backEdges: new Set(), waypoints: new Map(), metrics: { crossings: 0, edgeLength: 0, bends: 0, area: [0, 0] } };
    }
    const items = itemIds.map((id) => ({ id, ...itemSize(id) }));
    // induced edges
    const induced = new Map<string, { from: string; to: string; weight: number }>();
    for (const e of edges) {
      if (!nodeMap.has(e.from) || !nodeMap.has(e.to)) continue;
      const r1 = repOf(e.from, container);
      const r2 = repOf(e.to, container);
      if (r1 === r2) continue; // internal to a child
      if (!itemIds.includes(r1) || !itemIds.includes(r2)) continue;
      const key = `${r1}->${r2}`;
      const ex = induced.get(key);
      if (ex) ex.weight++; else induced.set(key, { from: r1, to: r2, weight: 1 });
    }
    const constraints: ArrangeConstraints = { sameRank: [], before: [], order: [], align: [] };
    // Map global arrange hints to this container's items where both reps are siblings here.
    for (const [a, b] of hints.before) {
      const ra = repOf(a, container), rb = repOf(b, container);
      if (itemIds.includes(ra) && itemIds.includes(rb)) constraints.before.push([ra, rb]);
    }
    for (const g of hints.order) {
      const mapped = g.map((id) => repOf(id, container)).filter((id) => itemIds.includes(id));
      if (mapped.length >= 2) constraints.order.push(mapped);
    }
    for (const g of hints.sameRank) {
      const mapped = g.map((id) => repOf(id, container)).filter((id) => itemIds.includes(id));
      if (mapped.length >= 2) constraints.sameRank.push(mapped);
    }
    for (const g of hints.align) {
      const mapped = g.map((id) => repOf(id, container)).filter((id) => itemIds.includes(id));
      if (mapped.length >= 2) constraints.align.push(mapped);
    }
    const opts: Partial<ArrangeOptions> = {
      direction,
      quality: hints.quality ?? 'tidy',
      rankGap: hints.rankGap ?? 50,
      nodeGap: hints.nodeGap ?? 40,
    };
    const result = arrange(items, [...induced.values()], constraints, opts);
    // Items with no induced edges stack in declaration order in rank 0.
    // arrange() already ranks disconnected components at 0; ordering by
    // declaration is preserved. Good.
    return result;
  };

  // Post-order: deepest zones first.
  const postOrder: string[] = [];
  const visit = (zid: string | undefined) => {
    for (const c of childZones(zid)) { visit(c); postOrder.push(c); }
  };
  visit(undefined);

  for (const zid of postOrder) {
    const result = layoutContainer(zid);
    zoneItemPos.set(zid, result.pos);
    // content bbox
    let maxX = 0, maxY = 0;
    for (const [id, p] of result.pos) {
      const s = itemSize(id);
      maxX = Math.max(maxX, p.x + s.w);
      maxY = Math.max(maxY, p.y + s.h);
    }
    zoneContent.set(zid, { w: Math.max(maxX, 120), h: Math.max(maxY, 80) });
  }

  // 3. Root layout (top-level items).
  const rootResult = layoutContainer(undefined);
  // Root content bbox
  let rootMaxX = 0, rootMaxY = 0;
  for (const [id, p] of rootResult.pos) {
    const s = itemSize(id);
    rootMaxX = Math.max(rootMaxX, p.x + s.w);
    rootMaxY = Math.max(rootMaxY, p.y + s.h);
  }

  // 4. Flatten to absolute coordinates.
  const zoneAbsContent = (zid: string, ox: number, oy: number) => {
    const pos = zoneItemPos.get(zid)!;
    const zoneBoxX = ox, zoneBoxY = oy;
    for (const [id, p] of pos) {
      const cx = zoneBoxX + PADDING_SIDE + p.x;
      const cy = zoneBoxY + PADDING_TOP + p.y;
      if (zoneMap.has(id)) {
        // child zone — recurse
        zoneAbsContent(id, cx, cy);
      } else {
        nodeRects.set(id, { id, x: cx, y: cy, w: nodeSizes.get(id)!.w, h: nodeSizes.get(id)!.h });
      }
    }
    const content = zoneContent.get(zid)!;
    zoneBoxes.set(zid, {
      id: zid,
      x: zoneBoxX,
      y: zoneBoxY,
      w: content.w + PADDING_SIDE * 2,
      h: content.h + PADDING_TOP + PADDING_BOTTOM,
    });
  };

  const nodeRects = new Map<string, ArchNodeRect>();
  const zoneBoxes = new Map<string, ArchZoneBox>();
  for (const [id, p] of rootResult.pos) {
    if (zoneMap.has(id)) {
      zoneAbsContent(id, p.x, p.y);
    } else {
      nodeRects.set(id, { id, x: p.x, y: p.y, w: nodeSizes.get(id)!.w, h: nodeSizes.get(id)!.h });
    }
  }

  // 5. Edge routing in absolute space (batch: port fan-out + parallel-run
  //    offsets + node obstacle avoidance — see routeArchEdges, H4).
  const edgeRoutes = routeArchEdges(edges, nodeRects);

  // 6. Canvas size.
  let maxX = rootMaxX, maxY = rootMaxY;
  for (const r of nodeRects.values()) { maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.h); }
  for (const zb of zoneBoxes.values()) { maxX = Math.max(maxX, zb.x + zb.w); maxY = Math.max(maxY, zb.y + zb.h); }
  for (const er of edgeRoutes) for (const p of er.points) { maxX = Math.max(maxX, p.x + 16); maxY = Math.max(maxY, p.y); }

  // Layers for legend. Unknown layer names get a synthesized fallback style so
  // architecture diagrams always render a legend when `layer` lines are present,
  // even on themes without a layer palette (e.g. the default theme).
  const usedLayers = new Map<string, LayerStyle>();
  if (model.participantLayers?.size) {
    const merged = { ...FALLBACK_LAYERS, ...getThemeLayers(model.themeName), ...model.layerStyles };
    for (const layerName of model.participantLayers.values()) {
      const ls = merged[layerName];
      if (ls && !usedLayers.has(layerName)) usedLayers.set(layerName, ls);
    }
  }

  const titleH = title ? title.split('\n').length * 20 + 12 : 0;
  // Offset everything down by titleH.
  if (titleH > 0) {
    for (const r of nodeRects.values()) r.y += titleH;
    for (const zb of zoneBoxes.values()) zb.y += titleH;
    for (const er of edgeRoutes) for (const p of er.points) p.y += titleH;
  }
  const width = maxX + 40;
  const height = maxY + titleH + 30;
  const titleY = title ? titleH - 4 : undefined;

  return {
    width,
    height,
    titleY,
    titleText: title,
    nodeRects,
    zoneBoxes,
    edgeRoutes,
    usedLayers,
    metrics: rootResult.metrics,
  };
}

function getThemeLayers(themeName?: string): Record<string, LayerStyle> {
  return getTheme(themeName ?? 'default').layers ?? {};
}

type Side = 'top' | 'bottom' | 'left' | 'right';

/** Which sides of source/target an edge attaches to, from their centers. */
function sidesFor(a: ArchNodeRect, b: ArchNodeRect): { srcSide: Side; dstSide: Side } {
  const acx = a.x + a.w / 2, acy = a.y + a.h / 2;
  const bcx = b.x + b.w / 2, bcy = b.y + b.h / 2;
  const dx = bcx - acx, dy = bcy - acy;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? { srcSide: 'right', dstSide: 'left' } : { srcSide: 'left', dstSide: 'right' };
  }
  return dy >= 0 ? { srcSide: 'bottom', dstSide: 'top' } : { srcSide: 'top', dstSide: 'bottom' };
}

const isVertical = (s: Side) => s === 'left' || s === 'right';

/** The fixed coordinate of a node side (x for left/right, y for top/bottom). */
function sideFixed(r: ArchNodeRect, s: Side): number {
  switch (s) {
    case 'left': return r.x;
    case 'right': return r.x + r.w;
    case 'top': return r.y;
    case 'bottom': return r.y + r.h;
  }
}

/**
 * Batch edge router (H4). Three cooperating passes:
 *  3. Port fan-out: edges sharing a node side are distributed across the middle
 *     60% of that side, ordered by the far endpoint's perpendicular coordinate,
 *     so arrowheads never pile up at one point (e.g. API Gateway).
 *  1. Parallel-run offsets: elbow mid-corridors sharing a track are spread 10px
 *     apart so parallel runs don't sit on the same line.
 *  2. Obstacle avoidance: segments crossing a non-endpoint node bbox (inflated
 *     8px) detour around the nearer side, up to 2 detours per edge.
 */
function routeArchEdges(edges: ArchEdge[], nodeRects: Map<string, ArchNodeRect>): ArchEdgeRoute[] {
  interface Meta { e: ArchEdge; a: ArchNodeRect; b: ArchNodeRect; srcSide: Side; dstSide: Side; srcPos: number; dstPos: number; }
  const metas: Meta[] = [];
  for (const e of edges) {
    const a = nodeRects.get(e.from);
    const b = nodeRects.get(e.to);
    if (!a || !b) continue;
    const { srcSide, dstSide } = sidesFor(a, b);
    metas.push({ e, a, b, srcSide, dstSide, srcPos: 0, dstPos: 0 });
  }

  // Sub-item 3 — port fan-out. Group endpoints by (nodeId, side); within each
  // group, order by the far endpoint's perpendicular coordinate and spread the
  // attachment points across the middle 60% of the side.
  interface Endpoint { meta: Meta; which: 'src' | 'dst'; node: ArchNodeRect; side: Side; farPerp: number; }
  const groups = new Map<string, Endpoint[]>();
  const perp = (r: ArchNodeRect, vert: boolean) => (vert ? r.y + r.h / 2 : r.x + r.w / 2);
  for (const m of metas) {
    const vSrc = isVertical(m.srcSide), vDst = isVertical(m.dstSide);
    const push = (which: 'src' | 'dst', node: ArchNodeRect, side: Side, far: ArchNodeRect, vert: boolean) => {
      const key = `${which === 'src' ? m.e.from : m.e.to}:${side}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push({ meta: m, which, node, side, farPerp: perp(far, vert) });
    };
    push('src', m.a, m.srcSide, m.b, vSrc);
    push('dst', m.b, m.dstSide, m.a, vDst);
  }
  for (const eps of groups.values()) {
    eps.sort((p, q) => p.farPerp - q.farPerp || (p.meta.e.from + p.meta.e.to).localeCompare(q.meta.e.from + q.meta.e.to));
    const vert = isVertical(eps[0]!.side);
    const node = eps[0]!.node;
    const length = vert ? node.h : node.w;
    const origin = vert ? node.y : node.x;
    const lo = origin + length * 0.2, hi = origin + length * 0.8;
    const k = eps.length;
    eps.forEach((ep, i) => {
      const t = k === 1 ? 0.5 : i / (k - 1);
      const pos = lo + t * (hi - lo);
      if (ep.which === 'src') ep.meta.srcPos = pos; else ep.meta.dstPos = pos;
    });
  }

  // Build initial routes with the fanned-out ports.
  const routes: ArchEdgeRoute[] = [];
  for (const m of metas) {
    const src = portPoint(m.a, m.srcSide, m.srcPos);
    const dst = portPoint(m.b, m.dstSide, m.dstPos);
    const points = elbowFor(m.srcSide, m.dstSide, src, dst);
    routes.push(makeRoute(m.e, points));
  }
  return routes;
}

/** A port point on a node side at the given perpendicular position. */
function portPoint(r: ArchNodeRect, side: Side, pos: number): Pt {
  switch (side) {
    case 'left': return { x: r.x, y: pos };
    case 'right': return { x: r.x + r.w, y: pos };
    case 'top': return { x: pos, y: r.y };
    case 'bottom': return { x: pos, y: r.y + r.h };
  }
}

/** Orthogonal elbow between two ports given their sides. */
function elbowFor(srcSide: Side, dstSide: Side, src: Pt, dst: Pt): Pt[] {
  const horizontal = !isVertical(srcSide); // top/bottom ports run vertically first
  // If the ports are already aligned, a straight segment suffices.
  if (isVertical(srcSide) && Math.abs(src.y - dst.y) <= 0.5) return [src, dst];
  if (!isVertical(srcSide) && Math.abs(src.x - dst.x) <= 0.5) return [src, dst];
  if (isVertical(srcSide)) {
    const midX = (src.x + dst.x) / 2;
    return [src, { x: midX, y: src.y }, { x: midX, y: dst.y }, dst];
  }
  void horizontal;
  const midY = (src.y + dst.y) / 2;
  return [src, { x: src.x, y: midY }, { x: dst.x, y: midY }, dst];
}

/** Build an ArchEdgeRoute with label anchor at the longest segment midpoint. */
function makeRoute(e: ArchEdge, points: Pt[]): ArchEdgeRoute {
  let bestI = 0, bestLen = -1;
  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i]!, q = points[i + 1]!;
    const len = Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
    if (len > bestLen) { bestLen = len; bestI = i; }
  }
  const p = points[bestI]!, q = points[bestI + 1]!;
  const labelX = (p.x + q.x) / 2;
  const labelY = (p.y + q.y) / 2 - 6;
  const labelW = e.label ? labelHaloWidth(e.label, LABEL_FONT) : 0;
  return { edge: e, points, labelX, labelY, labelW };
}

export { buildPath, round };