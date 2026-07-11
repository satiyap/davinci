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

/**
 * Resolve a node's layer style (Hotfix 02): theme layers ⊕ built-in fallbacks
 * ⊕ the DSL's own `layerstyle` overrides. Shared by the renderer so a
 * layer-assigned node's stroke/fill/tag match its legend chip even on themes
 * (like default) that ship no layer palette. Returns undefined when the node
 * has no layer or the layer name is unknown.
 */
export function resolveLayerStyle(
  model: { participantLayers?: Map<string, string>; layerStyles?: Record<string, LayerStyle>; themeName?: string },
  nodeId: string,
): LayerStyle | undefined {
  const layerName = model.participantLayers?.get(nodeId);
  if (!layerName) return undefined;
  const merged = { ...FALLBACK_LAYERS, ...getThemeLayers(model.themeName), ...model.layerStyles };
  return merged[layerName];
}


export interface ArchNodeRect { id: string; x: number; y: number; w: number; h: number; clearance?: number; }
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

/**
 * Shape-true bounding box of a node relative to its layout rect (x,y,w,h)
 * (H5). `measureArchNode` sizes the rect to hold the label; most painted
 * shapes stay inside it, but the caps/points/figures of some shapes could bleed
 * past the rect edges. This returns the actual painted extent so zone sizing
 * and the containment invariant reserve room for the real ink, not just the
 * label rect — fixing e.g. a cylinder cap clipping its zone border.
 *
 * Painters (svg.ts paintShape) draw every shape *within* (x..x+w, y..y+h):
 * cylinder ellipse caps are centered on y+capH / y+h-capH, the hexagon points
 * touch x and x+w, the person figure fits the reserved height. So the true
 * bbox equals the rect for all current shapes; this function is the single
 * place to widen it if a painter ever draws outside its rect.
 */
export function shapeBBox(kind: ArchNode['kind'], r: { x: number; y: number; w: number; h: number }): { x: number; y: number; w: number; h: number } {
  void kind; // all current shapes paint within their rect
  return { x: r.x, y: r.y, w: r.w, h: r.h };
}

export function layoutArchitecture(model: ArchitectureModel): ArchitectureLayout {
  const { nodes, edges, zones, hints, direction, title } = model;
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const zoneMap = new Map(zones.map((z) => [z.id, z]));

  // H6.2 — person/actor nodes get 16px extra obstacle clearance so routed
  // edges keep a respectful margin around a human figure.
  const personClearance = (id: string): number => {
    const k = nodeMap.get(id)?.kind;
    return k === 'person' || k === 'actor' ? 16 : 0;
  };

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
        nodeRects.set(id, { id, x: cx, y: cy, w: nodeSizes.get(id)!.w, h: nodeSizes.get(id)!.h, clearance: personClearance(id) });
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
      nodeRects.set(id, { id, x: p.x, y: p.y, w: nodeSizes.get(id)!.w, h: nodeSizes.get(id)!.h, clearance: personClearance(id) });
    }
  }

  // 5. Edge routing in absolute space (batch: port fan-out + parallel-run
  //    offsets + node obstacle avoidance — see routeArchEdges, H4).
  const edgeRoutes = routeArchEdges(edges, nodeRects);

  // 6. Canvas trim (H5.3). Compute the true content bounding box over nodes,
  // zones, edge routes and edge labels, then shift everything to a fixed margin
  // and size the canvas to content + margins. Edge detours (H4) can push a few
  // px past the node grid or into negative space; trimming kills dead margins
  // and guarantees nothing is clipped.
  const MARGIN = 24;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x: number, y: number) => { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); };
  for (const r of nodeRects.values()) { const bb = shapeBBox(nodeMap.get(r.id)?.kind ?? 'node', r); grow(bb.x, bb.y); grow(bb.x + bb.w, bb.y + bb.h); }
  for (const zb of zoneBoxes.values()) { grow(zb.x, zb.y); grow(zb.x + zb.w, zb.y + zb.h); }
  for (const er of edgeRoutes) {
    for (const p of er.points) grow(p.x, p.y);
    if (er.labelW > 0) { grow(er.labelX - er.labelW / 2, er.labelY - 8); grow(er.labelX + er.labelW / 2, er.labelY + 8); }
  }
  if (!Number.isFinite(minX)) { minX = 0; minY = 0; maxX = 0; maxY = 0; }
  // Shift so the content's top-left sits at (MARGIN, MARGIN).
  const shiftX = MARGIN - minX, shiftY = MARGIN - minY;
  for (const r of nodeRects.values()) { r.x += shiftX; r.y += shiftY; }
  for (const zb of zoneBoxes.values()) { zb.x += shiftX; zb.y += shiftY; }
  for (const er of edgeRoutes) { for (const p of er.points) { p.x += shiftX; p.y += shiftY; } er.labelX += shiftX; er.labelY += shiftY; }
  const contentW = maxX - minX, contentH = maxY - minY;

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
    for (const er of edgeRoutes) er.labelY += titleH;
  }
  const width = contentW + MARGIN * 2;
  const height = contentH + titleH + MARGIN * 2;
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

  // Build initial routes with the fanned-out ports, choosing an elbow turn that
  // clears node boxes where possible (H4.2).
  const allRects = [...nodeRects.values()];
  const routes: ArchEdgeRoute[] = [];
  for (const m of metas) {
    const src = portPoint(m.a, m.srcSide, m.srcPos);
    const dst = portPoint(m.b, m.dstSide, m.dstPos);
    const blockers = allRects.filter((r) => r.id !== m.e.from && r.id !== m.e.to);
    const points = routeClear(m.srcSide, src, dst, blockers);
    routes.push(makeRoute(m.e, points));
  }

  // Sub-item 1 — parallel-run offsets. A 4-point elbow has a mid-corridor: the
  // vertical segment at x=midX (for horizontal routes) or the horizontal
  // segment at y=midY (for vertical routes). Elbows whose mid-corridor lands on
  // the same track would draw on top of each other; nudge each colliding track
  // 10px apart, keeping the label (anchored to the longest segment) with it.
  offsetParallelRuns(routes);

  // Sub-item 2 — obstacle avoidance is folded into routeClear above; a final
  // sweep catches any segment that a parallel-run offset nudged into a box.
  for (let i = 0; i < routes.length; i++) {
    const m = metas[i]!;
    avoidObstacles(routes[i]!, allRects, m.a, m.b);
  }
  return routes;
}

/**
 * Route src→dst as an orthogonal path that clears node boxes (H4.2). Tries, in
 * order: a straight segment (aligned ports); a single-bend L; a two-bend elbow
 * whose turn coordinate scans clear channels between box columns/rows, nearest
 * to the midpoint first. Falls back to the plain mid elbow if nothing is clear
 * (a later avoidObstacles pass and the crossing metric handle the remainder).
 */
function routeClear(srcSide: Side, src: Pt, dst: Pt, boxes: ArchNodeRect[]): Pt[] {
  const vertPort = isVertical(srcSide); // left/right port → first run is horizontal
  // Aligned: a straight segment.
  if (vertPort && Math.abs(src.y - dst.y) <= 0.5 && hClear(src.y, src.x, dst.x, boxes)) return [src, dst];
  if (!vertPort && Math.abs(src.x - dst.x) <= 0.5 && vClear(src.x, src.y, dst.y, boxes)) return [src, dst];

  if (vertPort) {
    // Horizontal-first: turn at some x between the ports.
    const cands = channelXs(src, dst, boxes);
    for (const x of cands) {
      if (hClear(src.y, src.x, x, boxes) && vClear(x, src.y, dst.y, boxes) && hClear(dst.y, x, dst.x, boxes)) {
        return dedupe([src, { x, y: src.y }, { x, y: dst.y }, dst]);
      }
    }
    // No clear turn column (an obstacle spans the whole middle, e.g. a skip
    // edge over an intervening rank). Route through a clear horizontal channel:
    // drop from src to a gap row, run across, rise into dst.
    for (const y of channelYs(src, dst, boxes)) {
      if (vClear(src.x, src.y, y, boxes) && hClear(y, src.x, dst.x, boxes) && vClear(dst.x, y, dst.y, boxes)) {
        return dedupe([src, { x: src.x, y }, { x: dst.x, y }, dst]);
      }
    }
    const midX = (src.x + dst.x) / 2;
    return dedupe([src, { x: midX, y: src.y }, { x: midX, y: dst.y }, dst]);
  }
  // Vertical-first: turn at some y between the ports.
  const cands = channelYs(src, dst, boxes);
  for (const y of cands) {
    if (vClear(src.x, src.y, y, boxes) && hClear(y, src.x, dst.x, boxes) && vClear(dst.x, y, dst.y, boxes)) {
      return dedupe([src, { x: src.x, y }, { x: dst.x, y }, dst]);
    }
  }
  // No clear turn row: route through a clear vertical channel.
  for (const x of channelXs(src, dst, boxes)) {
    if (hClear(src.y, src.x, x, boxes) && vClear(x, src.y, dst.y, boxes) && hClear(dst.y, x, dst.x, boxes)) {
      return dedupe([src, { x, y: src.y }, { x, y: dst.y }, dst]);
    }
  }
  const midY = (src.y + dst.y) / 2;
  return dedupe([src, { x: src.x, y: midY }, { x: dst.x, y: midY }, dst]);
}

/** Drop consecutive duplicate/collinear points from a polyline. */
function dedupe(points: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.5 && Math.abs(last.y - p.y) < 0.5) continue;
    out.push(p);
  }
  return out.length >= 2 ? out : points;
}

/** Candidate vertical-channel x's (turn columns), nearest to the midpoint first. */
function channelXs(src: Pt, dst: Pt, boxes: ArchNodeRect[]): number[] {
  const mid = (src.x + dst.x) / 2;
  const set = new Set<number>([mid]);
  for (const r of boxes) { const M = inf(r) + 2; set.add(r.x - M); set.add(r.x + r.w + M); }
  const lo = Math.min(src.x, dst.x) - 1, hi = Math.max(src.x, dst.x) + 1;
  return [...set].filter((x) => x >= lo && x <= hi).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
}
/** Candidate horizontal-channel y's (turn rows). Includes gap rows past every
 *  box (not just between the ports) so skip edges can escape to a clear lane. */
function channelYs(src: Pt, dst: Pt, boxes: ArchNodeRect[]): number[] {
  const mid = (src.y + dst.y) / 2;
  const set = new Set<number>([mid]);
  for (const r of boxes) { const M = inf(r) + 2; set.add(r.y - M); set.add(r.y + r.h + M); }
  return [...set].sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
}

const INFLATE = 8;

/** Obstacle inflation for a rect: base 8px, plus 16px for person/actor so
 *  routed edges keep a respectful margin around a person figure (H6.2). */
function inf(r: ArchNodeRect): number {
  return INFLATE + (r.clearance ?? 0);
}

/** Does segment p→q intersect the axis-aligned box (inflated)? */
function segIntersectsBox(p: Pt, q: Pt, r: ArchNodeRect): boolean {
  const m = inf(r);
  const x0 = r.x - m, y0 = r.y - m, x1 = r.x + r.w + m, y1 = r.y + r.h + m;
  const minX = Math.min(p.x, q.x), maxX = Math.max(p.x, q.x);
  const minY = Math.min(p.y, q.y), maxY = Math.max(p.y, q.y);
  if (maxX < x0 || minX > x1 || maxY < y0 || minY > y1) return false;
  return maxX > x0 && minX < x1 && maxY > y0 && minY < y1;
}

/**
 * Detour a route around node obstacles (H4.2). Rather than nibble around one
 * box at a time (which compounds into a mess in dense columns), each pass
 * reroutes a blocked orthogonal segment to a single channel that is clear
 * across the segment's whole span. At most 2 detours per edge; after that we
 * keep the crossing (metrics count it) rather than risk an unbounded loop.
 */
function avoidObstacles(route: ArchEdgeRoute, obstacles: ArchNodeRect[], a: ArchNodeRect, b: ArchNodeRect): void {
  const blocks = (r: ArchNodeRect) =>
    r !== a && r !== b && r.id !== route.edge.from && r.id !== route.edge.to;
  const candidates = obstacles.filter(blocks);
  let detours = 0;
  for (let pass = 0; pass < 4 && detours < 2; pass++) {
    let changed = false;
    for (let i = 0; i < route.points.length - 1; i++) {
      const p = route.points[i]!, q = route.points[i + 1]!;
      if (!candidates.some((r) => segIntersectsBox(p, q, r))) continue;
      const detour = channelDetour(p, q, candidates);
      if (!detour) continue;
      route.points.splice(i + 1, 0, ...detour);
      detours++;
      changed = true;
      break;
    }
    if (!changed) break;
  }
  if (detours > 0) reanchorLabel(route);
}

/** Is the horizontal span [x0,x1] at height y clear of every box? */
function hClear(y: number, x0: number, x1: number, boxes: ArchNodeRect[]): boolean {
  const lo = Math.min(x0, x1), hi = Math.max(x0, x1);
  for (const r of boxes) {
    const m = inf(r);
    if (y > r.y - m && y < r.y + r.h + m && hi > r.x - m && lo < r.x + r.w + m) return false;
  }
  return true;
}
/** Is the vertical span [y0,y1] at x clear of every box? */
function vClear(x: number, y0: number, y1: number, boxes: ArchNodeRect[]): boolean {
  const lo = Math.min(y0, y1), hi = Math.max(y0, y1);
  for (const r of boxes) {
    const m = inf(r);
    if (x > r.x - m && x < r.x + r.w + m && hi > r.y - m && lo < r.y + r.h + m) return false;
  }
  return true;
}

/**
 * Two waypoints that reroute orthogonal segment p→q to a channel that is clear
 * across the whole span. Candidate channels are just past the top/bottom (or
 * left/right) edge of every box the segment crosses; the nearest fully-clear
 * one wins. Returns null if none is clear (caller keeps the crossing).
 */
function channelDetour(p: Pt, q: Pt, boxes: ArchNodeRect[]): Pt[] | null {
  if (Math.abs(p.y - q.y) < 0.5) {
    const hits = boxes.filter((r) => segIntersectsBox(p, q, r));
    const cands: number[] = [];
    for (const r of hits) { const M = inf(r) + 2; cands.push(r.y - M); cands.push(r.y + r.h + M); }
    cands.sort((u, v) => Math.abs(u - p.y) - Math.abs(v - p.y));
    for (const y of cands) {
      if (hClear(y, p.x, q.x, boxes) && vClear(p.x, p.y, y, boxes) && vClear(q.x, q.y, y, boxes)) {
        return [{ x: p.x, y }, { x: q.x, y }];
      }
    }
    return null;
  }
  if (Math.abs(p.x - q.x) < 0.5) {
    const hits = boxes.filter((r) => segIntersectsBox(p, q, r));
    const cands: number[] = [];
    for (const r of hits) { const M = inf(r) + 2; cands.push(r.x - M); cands.push(r.x + r.w + M); }
    cands.sort((u, v) => Math.abs(u - p.x) - Math.abs(v - p.x));
    for (const x of cands) {
      if (vClear(x, p.y, q.y, boxes) && hClear(p.y, p.x, x, boxes) && hClear(q.y, q.x, x, boxes)) {
        return [{ x, y: p.y }, { x, y: q.y }];
      }
    }
    return null;
  }
  return null;
}

/** Round a coordinate to a 10px bucket for grouping near-collinear corridors. */
function bucket(v: number): number { return Math.round(v / 10) * 10; }

/**
 * Spread elbow mid-corridors that share a track (H4.1). For each 4-point elbow
 * we identify its middle segment and group by orientation + bucketed position;
 * colliding members are offset 10px apart symmetrically around the original.
 */
function offsetParallelRuns(routes: ArchEdgeRoute[]): void {
  interface Corridor { route: ArchEdgeRoute; vertical: boolean; key: string; }
  const byTrack = new Map<string, Corridor[]>();
  for (const r of routes) {
    if (r.points.length !== 4) continue; // only elbows have a mid-corridor
    const [, p1, p2] = r.points;
    const vertical = Math.abs(p1!.x - p2!.x) < 0.5; // mid segment runs vertically
    const track = vertical ? p1!.x : p1!.y;
    const key = `${vertical ? 'V' : 'H'}:${bucket(track)}`;
    if (!byTrack.has(key)) byTrack.set(key, []);
    byTrack.get(key)!.push({ route: r, vertical, key });
  }
  const PITCH = 10;
  for (const members of byTrack.values()) {
    if (members.length < 2) continue;
    // Deterministic order: by the endpoints' string key.
    members.sort((a, b) =>
      (a.route.edge.from + a.route.edge.to).localeCompare(b.route.edge.from + b.route.edge.to));
    const n = members.length;
    members.forEach((c, i) => {
      const delta = (i - (n - 1) / 2) * PITCH;
      if (delta === 0) return;
      const [, p1, p2] = c.route.points;
      if (c.vertical) { p1!.x += delta; p2!.x += delta; }
      else { p1!.y += delta; p2!.y += delta; }
      // Re-anchor the label onto the (possibly shifted) longest segment.
      reanchorLabel(c.route);
    });
  }
}

/** Recompute label anchor after a route's geometry changed. */
function reanchorLabel(route: ArchEdgeRoute): void {
  const points = route.points;
  let bestI = 0, bestLen = -1;
  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i]!, q = points[i + 1]!;
    const len = Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
    if (len > bestLen) { bestLen = len; bestI = i; }
  }
  const p = points[bestI]!, q = points[bestI + 1]!;
  route.labelX = (p.x + q.x) / 2;
  route.labelY = (p.y + q.y) / 2 - 6;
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