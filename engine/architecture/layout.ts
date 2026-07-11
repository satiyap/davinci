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
import {
  buildPath, round, labelHaloWidth, routeEdge,
  hClear, vClear, segIntersectsBox, obstacleInflate, isVertSide, NUDGE_PITCH, JETTY, CORNER_KEEPOUT, clearLabelAnchor, decollideLabels,
  type Pt, type Port, type Side, type RouteCtx,
} from '../graph/route';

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
  const edgeRoutes = routeArchEdges(edges, nodeRects, nodeMap);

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

// ─── Hotfix 04: shape-true port zones (P1) + corner keep-out (P2) ──────────

/** Paint-time shape constants — must match the painters in svg.ts. */
const DB_CAP_H = 8;   // cylinder cap height (database, cache)
const QUEUE_CAP_W = 10; // horizontal cylinder cap width (queue)
const GATEWAY_OFF = 14; // hexagon point inset
const STORAGE_FOLD = 12; // storage folded-corner size

/**
 * Legal port zone for a node kind + side (P1). Returns the [lo, hi] range (on
 * the side's perpendicular axis) where an arrow may land on the drawn outline.
 * The zone is already inset by CORNER_KEEPOUT (P2). Returns null when the side
 * is not legal for that kind (e.g. person top/bottom).
 */
function legalPortZone(
  kind: ArchNode['kind'],
  r: { x: number; y: number; w: number; h: number },
  side: Side,
): { lo: number; hi: number } | null {
  const vert = isVertSide(side);
  const len = vert ? r.h : r.w;
  const origin = vert ? r.y : r.x;
  const K = CORNER_KEEPOUT;

  // Helper: full side inset by K at both ends.
  const full = () => ({ lo: origin + K, hi: origin + len - K });
  // Center-only with small tolerance: a narrow band around the side midpoint
  // so the fan distribution can spread k edges a few px (avoids duplicate ports
  // on shapes like gateway vertices or cylinder cap apexes).
  const center = () => ({ lo: origin + len / 2 - 4, hi: origin + len / 2 + 4 });

  switch (kind) {
    case 'database':
    case 'cache': {
      // Cylinder: left/right sides have a straight wall between the caps.
      // top/bottom are the cap apex (center only).
      if (vert) return { lo: r.y + DB_CAP_H * 2, hi: r.y + r.h - DB_CAP_H };
      return center();
    }
    case 'queue': {
      // Horizontal cylinder: top/bottom have a flat middle; left/right are cap apexes.
      if (!vert) return { lo: r.x + QUEUE_CAP_W * 2, hi: r.x + r.w - QUEUE_CAP_W };
      return center();
    }
    case 'gateway': {
      // Hexagon: left/right attach only at the mid-height vertex; top/bottom are the
      // flat segments (middle 50% before inset).
      if (vert) return center();
      const flatStart = r.x + GATEWAY_OFF;
      const flatEnd = r.x + r.w - GATEWAY_OFF;
      return { lo: flatStart + K, hi: flatEnd - K };
    }
    case 'storage': {
      // Folded corner: full left side; right side excludes the fold area at top;
      // top excludes the fold area on the right; bottom is full.
      if (side === 'right') return { lo: r.y + K, hi: r.y + r.h - STORAGE_FOLD - K };
      if (side === 'top') return { lo: r.x + K, hi: r.x + r.w - STORAGE_FOLD - K };
      return full();
    }
    case 'person':
    case 'actor': {
      // Figure mid-height +/- 8px on left/right only; never top/bottom.
      if (!vert) return null;
      const mid = r.y + 22 + 8; // shoulders center (~y+30)
      return { lo: mid - 8, hi: mid + 8 };
    }
    case 'service':
    case 'app':
    case 'function':
    case 'external':
    case 'node':
    default:
      return full();
  }
}

/**
 * Pick the best side for an edge endpoint, considering the adjacent-side
 * switch (P2). When the far endpoint's projection clamps by more than half
 * the side length, switch to the adjacent side facing the far endpoint.
 * Evaluates candidates in fixed order (right, left, bottom, top) and picks
 * the first whose projection lands inside its inset legal zone.
 */
function pickSide(
  self: ArchNodeRect,
  kind: ArchNode['kind'],
  far: ArchNodeRect,
): Side {
  const selfCx = self.x + self.w / 2, selfCy = self.y + self.h / 2;
  const farCx = far.x + far.w / 2, farCy = far.y + far.h / 2;
  const dx = farCx - selfCx, dy = farCy - selfCy;
  // Default side from the dominant axis.
  let primary: Side;
  if (Math.abs(dx) >= Math.abs(dy)) {
    primary = dx >= 0 ? 'right' : 'left';
  } else {
    primary = dy >= 0 ? 'bottom' : 'top';
  }
  // Check if the far endpoint projects within the legal zone of the primary side.
  const zone = legalPortZone(kind, self, primary);
  if (zone) {
    const vert = isVertSide(primary);
    const proj = vert ? farCy : farCx;
    if (proj >= zone.lo && proj <= zone.hi) return primary;
  }
  // The projection is outside the legal zone. Try switching to an adjacent side
  // that faces the far endpoint. Evaluate in fixed order: right, left, bottom, top.
  const candidates: Side[] = ['right', 'left', 'bottom', 'top'];
  for (const cand of candidates) {
    if (cand === primary) continue;
    const z = legalPortZone(kind, self, cand);
    if (!z) continue;
    // The candidate must face the far endpoint.
    const facesRight = cand === 'right' && dx > 0;
    const facesLeft = cand === 'left' && dx < 0;
    const facesBottom = cand === 'bottom' && dy > 0;
    const facesTop = cand === 'top' && dy < 0;
    if (!facesRight && !facesLeft && !facesBottom && !facesTop) continue;
    // The projection on the candidate side must land within its zone.
    const vertC = isVertSide(cand);
    const projC = vertC ? farCy : farCx;
    if (projC >= z.lo && projC <= z.hi) return cand;
  }
  // Fallback: keep the primary side.
  return primary;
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
function routeArchEdges(edges: ArchEdge[], nodeRects: Map<string, ArchNodeRect>, nodeMap: Map<string, ArchNode>): ArchEdgeRoute[] {
  interface Meta { e: ArchEdge; a: ArchNodeRect; b: ArchNodeRect; srcSide: Side; dstSide: Side; srcPos: number; dstPos: number; }
  const metas: Meta[] = [];
  for (const e of edges) {
    const a = nodeRects.get(e.from);
    const b = nodeRects.get(e.to);
    if (!a || !b) continue;
    const srcKind = nodeMap.get(e.from)?.kind ?? 'node';
    const dstKind = nodeMap.get(e.to)?.kind ?? 'node';
    const srcSide = pickSide(a, srcKind, b);
    const dstSide = pickSide(b, dstKind, a);
    metas.push({ e, a, b, srcSide, dstSide, srcPos: 0, dstPos: 0 });
  }

  // Sub-item 3 — port fan-out. Group endpoints by (nodeId, side); within each
  // group, order by the far endpoint's perpendicular coordinate and spread the
  // attachment points across the middle 60% of the side.
  interface Endpoint { meta: Meta; which: 'src' | 'dst'; node: ArchNodeRect; side: Side; farPerp: number; }
  const groups = new Map<string, Endpoint[]>();
  const perp = (r: ArchNodeRect, vert: boolean) => (vert ? r.y + r.h / 2 : r.x + r.w / 2);
  for (const m of metas) {
    const vSrc = isVertSide(m.srcSide), vDst = isVertSide(m.dstSide);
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
    const vert = isVertSide(eps[0]!.side);
    const node = eps[0]!.node;
    const nodeId = eps[0]!.which === 'src' ? eps[0]!.meta.e.from : eps[0]!.meta.e.to;
    const kind = nodeMap.get(nodeId)?.kind ?? 'node';
    const zone = legalPortZone(kind, node, eps[0]!.side);
    // Fan distribution spans the middle 60% of the side, clamped to the legal
    // port zone (P1) — the zone is already inset by CORNER_KEEPOUT (P2).
    const length = vert ? node.h : node.w;
    const origin = vert ? node.y : node.x;
    let lo = origin + length * 0.2, hi = origin + length * 0.8;
    if (zone) {
      lo = Math.max(lo, zone.lo);
      hi = Math.min(hi, zone.hi);
    }
    const k = eps.length;
    eps.forEach((ep, i) => {
      const t = k === 1 ? 0.5 : i / (k - 1);
      const pos = lo + t * (hi - lo);
      if (ep.which === 'src') ep.meta.srcPos = pos; else ep.meta.dstPos = pos;
    });
  }

  // Build initial routes with the fanned-out ports via the R1 route grammar
  // (straight → L → Z → U/C with obstacle awareness).
  const allRects = [...nodeRects.values()];
  const routes: ArchEdgeRoute[] = [];
  for (const m of metas) {
    const srcKind = nodeMap.get(m.e.from)?.kind ?? 'node';
    const dstKind = nodeMap.get(m.e.to)?.kind ?? 'node';
    const srcPort: Port = { pt: portPoint(m.a, srcKind, m.srcSide, m.srcPos), side: m.srcSide, rect: m.a };
    const dstPort: Port = { pt: portPoint(m.b, dstKind, m.dstSide, m.dstPos), side: m.dstSide, rect: m.b };
    const ctx: RouteCtx = { obstacles: allRects, srcId: m.e.from, dstId: m.e.to };
    const points = routeEdge(srcPort, dstPort, ctx);
    // P1: routeEdge's straight-snap (slidePort) can move terminal points outside
    // the legal port zone — re-clamp the first and last points back onto the
    // drawn outline so arrowheads always land legally.
    if (points.length >= 2) {
      const srcZone = legalPortZone(srcKind, m.a, m.srcSide);
      if (srcZone) {
        const p0 = points[0]!;
        const vert = isVertSide(m.srcSide);
        const clamped = Math.max(srcZone.lo, Math.min(srcZone.hi, vert ? p0.y : p0.x));
        if (vert) points[0] = { x: p0.x, y: clamped };
        else points[0] = { x: clamped, y: p0.y };
      }
      const dstZone = legalPortZone(dstKind, m.b, m.dstSide);
      if (dstZone) {
        const pN = points[points.length - 1]!;
        const vert = isVertSide(m.dstSide);
        const clamped = Math.max(dstZone.lo, Math.min(dstZone.hi, vert ? pN.y : pN.x));
        if (vert) points[points.length - 1] = { x: pN.x, y: clamped };
        else points[points.length - 1] = { x: clamped, y: pN.y };
      }
    }
    routes.push(makeRoute(m.e, points));
  }

  // P1 post-pass: routeEdge's straight-snap can slide multiple ports in the
  // same fan group to the same point. Re-spread duplicates within the legal
  // port zone so no two edges share a terminal point on the same node side.
  dedupPortPoints(routes, metas, nodeMap);

  // R3 — approach rails. For k >= 2 edges sharing a node side, align the
  // near-terminal bend on a shared rail at JETTY from the border so the last
  // (or first) segments form parallel teeth of equal length. Only adjusts
  // 4-point Z routes whose channel can move to the rail without crossing an
  // obstacle; skips routes that would violate clearance.
  applyApproachRails(routes, metas, allRects);

  // Sub-item 1 — parallel-run offsets. A 4-point elbow has a mid-corridor: the
  // vertical segment at x=midX (for horizontal routes) or the horizontal
  // segment at y=midY (for vertical routes). Elbows whose mid-corridor lands on
  // the same track would draw on top of each other; nudge each colliding track
  // 10px apart, keeping the label (anchored to the longest segment) with it.
  offsetParallelRuns(routes);

  // Sub-item 2 — obstacle avoidance is folded into routeEdge above; a final
  // sweep catches any segment that a parallel-run offset nudged into a box.
  for (let i = 0; i < routes.length; i++) {
    const m = metas[i]!;
    avoidObstacles(routes[i]!, allRects, m.a, m.b);
  }

  // R4.3 — clear-interval label placement. After all routing is done, recompute
  // each label's anchor to avoid edge-edge intersections where a clear interval
  // exists on the label's segment.
  const allPts = routes.map((r) => r.points);
  for (const r of routes) {
    if (!r.edge.label || r.labelW <= 0) continue;
    const anchor = clearLabelAnchor(r.points, allPts, r.labelW);
    r.labelX = anchor.x;
    r.labelY = anchor.y - 6;
  }

  // P5b — global label de-collision: nudge overlapping labels apart.
  decollideLabels(routes);

  return routes;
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
    for (const r of hits) { const M = obstacleInflate(r) + 2; cands.push(r.y - M); cands.push(r.y + r.h + M); }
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
    for (const r of hits) { const M = obstacleInflate(r) + 2; cands.push(r.x - M); cands.push(r.x + r.w + M); }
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

/** P1 post-pass: re-spread duplicate port points within their legal zone.
 *  When routeEdge's straight-snap pushes two edges in the same fan group to
 *  the same terminal point, this nudges them apart within the legal port zone
 *  so no two edges share a port. */
function dedupPortPoints(
  routes: ArchEdgeRoute[],
  metas: { e: ArchEdge; a: ArchNodeRect; b: ArchNodeRect; srcSide: Side; dstSide: Side }[],
  nodeMap: Map<string, ArchNode>,
): void {
  const metaByKey = new Map(metas.map((m) => [`${m.e.from}->${m.e.to}`, m]));
  // Group terminal points by (nodeId, roundedCoord).
  const sideKey = (nodeId: string, side: Side, pt: Pt) =>
    `${nodeId}:${side}:${Math.round(isVertSide(side) ? pt.y : pt.x)}`;
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    const seen = new Map<string, ArchEdgeRoute>();
    for (const r of routes) {
      const m = metaByKey.get(`${r.edge.from}->${r.edge.to}`);
      if (!m) continue;
      // Check src port.
      const sKey = sideKey(m.e.from, m.srcSide, r.points[0]!);
      if (seen.has(sKey)) {
        // Duplicate — nudge this port by 1px within the legal zone.
        const kind = nodeMap.get(m.e.from)?.kind ?? 'node';
        const zone = legalPortZone(kind, m.a, m.srcSide);
        const vert = isVertSide(m.srcSide);
        const p0 = r.points[0]!;
        const coord = vert ? p0.y : p0.x;
        const sign = coord >= (zone ? (zone.lo + zone.hi) / 2 : coord) ? 1 : -1;
        const newCoord = coord + sign * 1;
        const clamped = zone ? Math.max(zone.lo, Math.min(zone.hi, newCoord)) : newCoord;
        if (vert) r.points[0] = { x: p0.x, y: clamped };
        else r.points[0] = { x: clamped, y: p0.y };
        changed = true;
      } else {
        seen.set(sKey, r);
      }
      // Check dst port.
      const dKey = sideKey(m.e.to, m.dstSide, r.points[r.points.length - 1]!);
      if (seen.has(dKey)) {
        const kind = nodeMap.get(m.e.to)?.kind ?? 'node';
        const zone = legalPortZone(kind, m.b, m.dstSide);
        const vert = isVertSide(m.dstSide);
        const pN = r.points[r.points.length - 1]!;
        const coord = vert ? pN.y : pN.x;
        const sign = coord >= (zone ? (zone.lo + zone.hi) / 2 : coord) ? 1 : -1;
        const newCoord = coord + sign * 1;
        const clamped = zone ? Math.max(zone.lo, Math.min(zone.hi, newCoord)) : newCoord;
        if (vert) r.points[r.points.length - 1] = { x: pN.x, y: clamped };
        else r.points[r.points.length - 1] = { x: clamped, y: pN.y };
        changed = true;
      } else {
        seen.set(dKey, r);
      }
    }
    if (!changed) break;
  }
}

/** R3 — Align near-terminal bends of fan-group edges on a shared approach rail
 *  at JETTY from the border. For each (nodeId, side) group with k >= 2 edges,
 *  move the channel coordinate of 4-point Z routes so the terminal stub is
 *  exactly JETTY. Skips routes where the rail channel would cross an obstacle
 *  or where the other stub would fall below JETTY. */
function applyApproachRails(
  routes: ArchEdgeRoute[],
  metas: { e: ArchEdge; a: ArchNodeRect; b: ArchNodeRect; srcSide: Side; dstSide: Side; srcPos: number; dstPos: number }[],
  allRects: ArchNodeRect[],
): void {
  // Map routes to their meta by edge from->to.
  const metaByKey = new Map(metas.map((m) => [`${m.e.from}->${m.e.to}`, m]));
  // Build fan groups: (nodeId:side) -> list of route indices + which end.
  interface FanMember { route: ArchEdgeRoute; which: 'src' | 'dst'; side: Side; rect: ArchNodeRect; }
  const groups = new Map<string, FanMember[]>();
  for (const r of routes) {
    const m = metaByKey.get(`${r.edge.from}->${r.edge.to}`);
    if (!m) continue;
    const sk = `${m.e.from}:${m.srcSide}`;
    const dk = `${m.e.to}:${m.dstSide}`;
    if (!groups.has(sk)) groups.set(sk, []);
    groups.get(sk)!.push({ route: r, which: 'src', side: m.srcSide, rect: m.a });
    if (!groups.has(dk)) groups.set(dk, []);
    groups.get(dk)!.push({ route: r, which: 'dst', side: m.dstSide, rect: m.b });
  }

  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const side = members[0]!.side;
    const rect = members[0]!.rect;
    const vert = isVertSide(side);
    // Approach rail coordinate: JETTY beyond the border on the approach side.
    let rail: number;
    switch (side) {
      case 'left':   rail = rect.x - JETTY; break;
      case 'right':  rail = rect.x + rect.w + JETTY; break;
      case 'top':    rail = rect.y - JETTY; break;
      case 'bottom': rail = rect.y + rect.h + JETTY; break;
    }
    for (const mem of members) {
      const pts = mem.route.points;
      if (pts.length !== 4) continue; // only Z routes
      // Identify the channel coordinate (the shared x or y of the two bends).
      const isVerticalChannel = Math.abs(pts[1]!.x - pts[2]!.x) < 0.5;
      // The channel must be perpendicular to the side:
      // vertical side -> vertical channel (x), horizontal side -> horizontal channel (y).
      if (vert !== isVerticalChannel) continue;
      // The terminal stub: distance from the port to the near bend.
      const portPt = mem.which === 'src' ? pts[0]! : pts[3]!;
      const nearBend = mem.which === 'src' ? pts[1]! : pts[2]!;
      const stub = vert ? Math.abs(nearBend.x - portPt.x) : Math.abs(nearBend.y - portPt.y);
      // Only adjust if the current stub is > JETTY (don't shorten an already-short stub).
      if (stub <= JETTY + 0.5) continue;
      // Check the other stub won't go below JETTY.
      const farPort = mem.which === 'src' ? pts[3]! : pts[0]!;
      const farBend = mem.which === 'src' ? pts[2]! : pts[1]!;
      const farStub = vert ? Math.abs(farBend.x - farPort.x) : Math.abs(farBend.y - farPort.y);
      const newFarStub = farStub + (stub - JETTY); // the gap gained goes to the far stub
      void newFarStub; // far stub only grows, so it stays >= JETTY
      // Check clearance: the new channel must be clear.
      const obs = allRects.filter((r) => r.id !== mem.route.edge.from && r.id !== mem.route.edge.to);
      const s = pts[0]!, d = pts[3]!;
      let clear: boolean;
      if (vert) {
        clear = hClear(s.y, s.x, rail, obs) && vClear(rail, s.y, d.y, obs) && hClear(d.y, rail, d.x, obs);
      } else {
        clear = vClear(s.x, s.y, rail, obs) && hClear(rail, s.x, d.x, obs) && vClear(d.x, rail, d.y, obs);
      }
      if (!clear) continue;
      // Apply the rail coordinate to both bends.
      if (vert) {
        pts[1]!.x = rail; pts[2]!.x = rail;
      } else {
        pts[1]!.y = rail; pts[2]!.y = rail;
      }
      reanchorLabel(mem.route);
    }
  }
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
  const PITCH = NUDGE_PITCH;
  for (const members of byTrack.values()) {
    if (members.length < 2) continue;
    // R2: sort by the far endpoint's perpendicular coordinate so nudging
    // creates a visually consistent fan. Tie-break: declaration order (route
    // index = the order edges appear in the DSL).
    const routeIndex = new Map(members.map((m, idx) => [m.route, idx]));
    members.sort((a, b) => {
      const ap = a.route.points, bp = b.route.points;
      const aPerp = a.vertical ? (ap[0]!.y + ap[3]!.y) / 2 : (ap[0]!.x + ap[3]!.x) / 2;
      const bPerp = b.vertical ? (bp[0]!.y + bp[3]!.y) / 2 : (bp[0]!.x + bp[3]!.x) / 2;
      if (Math.abs(aPerp - bPerp) > 1) return aPerp - bPerp;
      return routeIndex.get(a.route)! - routeIndex.get(b.route)!;
    });
    const n = members.length;
    members.forEach((c, i) => {
      const delta = (i - (n - 1) / 2) * PITCH;
      if (delta === 0) return;
      const pts = c.route.points;
      const p0 = pts[0]!, p1 = pts[1]!, p3 = pts[pts.length - 1]!;
      // R2: terminal stubs never nudge — skip if the delta would make a
      // terminal stub < JETTY (the approach rail set stubs to JETTY; don't
      // erode them).
      const newFirstStub = c.vertical
        ? Math.abs(p1.x + delta - p0.x)
        : Math.abs(p1.y + delta - p0.y);
      const newLastStub = c.vertical
        ? Math.abs(p3.x - (pts[pts.length - 2]!.x + delta))
        : Math.abs(p3.y - (pts[pts.length - 2]!.y + delta));
      if (newFirstStub < JETTY || newLastStub < JETTY) return;
      if (c.vertical) { p1.x += delta; pts[2]!.x += delta; }
      else { p1.y += delta; pts[2]!.y += delta; }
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

/** A port point on a node side at the given perpendicular position, clamped
 *  into the node's legal port zone (P1) with corner keep-out (P2). */
function portPoint(r: ArchNodeRect, kind: ArchNode['kind'], side: Side, pos: number): Pt {
  const zone = legalPortZone(kind, r, side);
  let clamped = pos;
  if (zone) clamped = Math.max(zone.lo, Math.min(zone.hi, pos));
  switch (side) {
    case 'left': return { x: r.x, y: clamped };
    case 'right': return { x: r.x + r.w, y: clamped };
    case 'top': return { x: clamped, y: r.y };
    case 'bottom': return { x: clamped, y: r.y + r.h };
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