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
  buildPath, round, labelHaloWidth,
  isVertSide, CORNER_KEEPOUT, clearLabelAnchor, decollideLabels,
  type Pt, type Side,
} from '../graph/route';
import { planEdges } from '../graph/channel';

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

  // 5. Edge routing in absolute space via the channel planner (Hotfix 05):
  //    every edge's middle section travels an allocated track in an explicit
  //    carrier (inter-band channel or inter-row highway); ports are allocated
  //    at PORT_PITCH. The planner may adjust geometry (V3) — nodeRects and
  //    zoneBoxes are shared mutable state.
  const edgeRoutes = routeArchEdges(edges, nodeRects, zoneBoxes, nodeMap, direction);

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
      // Hexagon: left/right attach on the sloped edges around the mid-height
      // vertex — the middle 50% of the height (V3.2: this band scales with the
      // node so k ports fit at PORT_PITCH; the port x is computed on the true
      // sloped outline by archPortPoint). Top/bottom are the flat segments.
      if (vert) {
        const mid = r.y + r.h / 2;
        const q = r.h * 0.25;
        return { lo: mid - q, hi: mid + q };
      }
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
      // Figure band (head + shoulders, y+8 .. y+44) on left/right only; never
      // top/bottom. Wide enough for three ports at PORT_PITCH.
      if (!vert) return null;
      return { lo: r.y + 8, hi: r.y + 44 };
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
 * Batch edge router (Hotfix 05). Delegates to the channel planner
 * (`graph/channel.ts`): V1 carrier classification, V2 track assignment,
 * V3 layout feedback, V4 port allocation + landing runs. This replaces the
 * H4.1 track spreading, R2 nudging, R3 approach rails and the P1 port-dedup
 * repair — collisions are impossible by construction, not repaired after
 * the fact. `nodeRects` and `zoneBoxes` are shared mutable state: the
 * planner's V3 stage may widen gaps, grow nodes and align endpoints.
 */
function routeArchEdges(
  edges: ArchEdge[],
  nodeRects: Map<string, ArchNodeRect>,
  zoneBoxes: Map<string, ArchZoneBox>,
  nodeMap: Map<string, ArchNode>,
  direction: 'TB' | 'LR',
): ArchEdgeRoute[] {
  const kindOf = (id: string): ArchNode['kind'] => nodeMap.get(id)?.kind ?? 'node';
  const plan = planEdges(
    [...nodeRects.values()],
    edges.filter((e) => nodeRects.has(e.from) && nodeRects.has(e.to) && e.from !== e.to),
    [...zoneBoxes.values()],
    {
      direction,
      portZone: (id, side) => legalPortZone(kindOf(id), nodeRects.get(id)!, side),
      portPoint: (id, side, pos) => archPortPoint(nodeRects.get(id)!, kindOf(id), side, pos),
    },
  );
  const routes = plan.routes.map((r) => makeRoute(r.edge as ArchEdge, r.points));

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

/** A port point on the drawn outline (P1) at `pos` along the side, clamped
 *  into the node's legal port zone. The gateway hexagon's left/right ports
 *  land on the sloped edges around the vertex (shape-true). */
function archPortPoint(r: ArchNodeRect, kind: ArchNode['kind'], side: Side, pos: number): Pt {
  const zone = legalPortZone(kind, r, side);
  const clamped = zone ? Math.max(zone.lo, Math.min(zone.hi, pos)) : pos;
  if (kind === 'gateway' && isVertSide(side)) {
    const mid = r.y + r.h / 2;
    const inset = GATEWAY_OFF * Math.min(1, Math.abs(clamped - mid) / (r.h / 2));
    return side === 'left' ? { x: r.x + inset, y: clamped } : { x: r.x + r.w - inset, y: clamped };
  }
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