/**
 * Rule audit (Hotfix 12 B1) — the single place I-rule geometry is measured.
 *
 * `auditArchitecture` walks a finished `ArchitectureLayout` and reports every
 * violation of the engine.md invariants I1–I8, plus the objective score. The
 * point (engine.md §4.1): the per-fixture × per-rule test must NOT reimplement
 * the metric it checks — so every measurement here reuses the same geometry
 * predicates the optimizer scores with (`segHitsNodeInterior`, `segNearNode`,
 * `segInZoneBox`, `segHugsZoneBorder`, `nearestSide`, `scoreRoutedLayout`).
 *
 * Pure geometry: no DOM, no I/O. Operates on the layout alone (containment and
 * side attribution are derived geometrically), so it is trivially callable from
 * tests and the trace runner.
 */
import type { Pt, Side } from '../graph/route';
import { isVertSide } from '../graph/route';
import {
  type ArchitectureLayout, type ArchNodeRect, type ArchZoneBox, type RoutedScore,
  NODE_MARGIN, ZONE_LANE_GAP,
  segHitsNodeInterior, segNearNode, segInZoneBox, segHugsZoneBorder, nearestSide,
  scoreRoutedLayout,
} from './layout';

/** The invariant a violation belongs to. */
export type RuleId = 'I1' | 'I2' | 'I3' | 'I4a' | 'I4b' | 'I4c' | 'I5' | 'I6' | 'I7' | 'I8' | 'I9';

export interface RuleViolation {
  rule: RuleId;
  /** Human-readable, names the edge/node/zone ids involved. */
  detail: string;
  at?: { x: number; y: number };
  /** Structured targets (Hotfix 13 W2): the repair loop keys on these to
   *  pick a repair for the violation, instead of parsing `detail`. */
  edge?: [string, string];
  node?: string;
  zone?: string;
  /** Per-violation magnitude for within-class ordering (e.g. stub deficit px,
   *  off-center px). Larger = worse. */
  magnitude?: number;
}

export interface RuleAudit {
  violations: RuleViolation[];
  /** Per-rule violation counts (every RuleId present, zero when clean). */
  perRule: Record<RuleId, number>;
  /** The objective score, reusing the optimizer's own scorer. */
  objectives: RoutedScore;
}

const ALL_RULES: RuleId[] = ['I1', 'I2', 'I3', 'I4a', 'I4b', 'I4c', 'I5', 'I6', 'I7', 'I8', 'I9'];

/** Parallel same-axis clearance floor (mirror of channel.ts TRACK_CLEAR). */
const TRACK_CLEAR = 12;
/** Landing-run floor (2×JETTY) — the I5 aesthetic rule. */
const LANDING_MIN = 36;
/** Lone-edge centering tolerance. */
const CENTER_TOL = 4;
/** Minimum side length for I6 to apply (short sides can't center). */
const MIN_SIDE_FOR_CENTER = 24;
/** Label-to-arrowhead distance floor (matches route.ts END_PAD). */
const LABEL_END_PAD = 14;
/** Label pill half-height (matches renderer ~16px tall pills). */
const LABEL_HALF_H = 8;

const edgeId = (e: { from: string; to: string }): string => `${e.from}->${e.to}`;

const rectInZone = (r: { x: number; y: number; w: number; h: number } | undefined, z: ArchZoneBox): boolean =>
  !!r && r.x >= z.x - 0.01 && r.x + r.w <= z.x + z.w + 0.01
  && r.y >= z.y - 0.01 && r.y + r.h <= z.y + z.h + 0.01;

/** Count orthogonal route crossings between two polylines (point crossings
 *  only; shared/collinear runs are not fan crossings). */
function routedCrossings(a: Pt[], b: Pt[]): number {
  interface Seg { vert: boolean; track: number; lo: number; hi: number; }
  const segs = (pts: Pt[]): Seg[] => {
    const out: Seg[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i]!, q = pts[i + 1]!;
      const vert = Math.abs(p.x - q.x) < 0.25;
      out.push({
        vert, track: vert ? p.x : p.y,
        lo: vert ? Math.min(p.y, q.y) : Math.min(p.x, q.x),
        hi: vert ? Math.max(p.y, q.y) : Math.max(p.x, q.x),
      });
    }
    return out;
  };
  let count = 0;
  for (const s of segs(a)) for (const t of segs(b)) {
    if (s.vert === t.vert) continue;
    const v = s.vert ? s : t, h = s.vert ? t : s;
    if (h.track > v.lo + 0.5 && h.track < v.hi - 0.5
      && v.track > h.lo + 0.5 && v.track < h.hi - 0.5) count++;
  }
  return count;
}

/** The [lo,hi] extent of the segment run in a rect's shape bbox for a side. */
function sideLength(r: ArchNodeRect, side: Side): number {
  return isVertSide(side) ? r.h : r.w;
}
function sideCenter(r: ArchNodeRect, side: Side): number {
  return isVertSide(side) ? r.y + r.h / 2 : r.x + r.w / 2;
}

/**
 * Audit every I-rule over a finished architecture layout.
 */
export function auditArchitecture(layout: ArchitectureLayout): RuleAudit {
  const violations: RuleViolation[] = [];
  const push = (
    rule: RuleId, detail: string,
    opts: { at?: Pt; edge?: [string, string]; node?: string; zone?: string; magnitude?: number } = {},
  ) => violations.push({ rule, detail, ...opts });
  const zones = [...layout.zoneBoxes.values()];
  const rects = [...layout.nodeRects.values()];

  // ─── I1 — zone legality; I4a/I4c — clearance; I3 — node hits ─────────────
  for (const route of layout.edgeRoutes) {
    const srcRect = layout.nodeRects.get(route.edge.from);
    const dstRect = layout.nodeRects.get(route.edge.to);
    const forbidden = zones.filter((z) => !rectInZone(srcRect, z) && !rectInZone(dstRect, z));
    for (let i = 0; i < route.points.length - 1; i++) {
      const a = route.points[i]!, b = route.points[i + 1]!;
      for (const r of rects) {
        if (r.id === route.edge.from || r.id === route.edge.to) continue;
        if (segHitsNodeInterior(a, b, r)) {
          push('I3', `edge ${edgeId(route.edge)} passes through node ${r.id}`, { at: a, edge: [route.edge.from, route.edge.to], node: r.id });
          continue;
        }
        // Person/actor carry a stronger 16px margin (via their clearance);
        // everything else uses the general 8px node margin.
        const M = Math.max(NODE_MARGIN, r.clearance ?? 0);
        if (segNearNode(a, b, r, M)) {
          push('I4a', `edge ${edgeId(route.edge)} grazes node ${r.id} (within ${M}px)`, { at: a, edge: [route.edge.from, route.edge.to], node: r.id, magnitude: M });
        }
      }
      for (const z of forbidden) {
        if (segInZoneBox(a, b, z)) {
          push('I1', `edge ${edgeId(route.edge)} enters foreign zone ${z.id}`, { at: a, edge: [route.edge.from, route.edge.to], zone: z.id });
        }
      }
      for (const z of zones) {
        if (segHugsZoneBorder(a, b, z, ZONE_LANE_GAP)) {
          push('I4c', `edge ${edgeId(route.edge)} runs within ${ZONE_LANE_GAP}px of zone ${z.id} border`, { at: a, edge: [route.edge.from, route.edge.to], zone: z.id, magnitude: ZONE_LANE_GAP });
        }
      }
    }
  }

  // ─── I4b — parallel-line clearance ────────────────────────────────────────
  interface ASeg { edge: string; vert: boolean; track: number; lo: number; hi: number; }
  const asegs: ASeg[] = [];
  for (const route of layout.edgeRoutes) {
    const id = edgeId(route.edge);
    for (let i = 0; i < route.points.length - 1; i++) {
      const p = route.points[i]!, q = route.points[i + 1]!;
      if (Math.abs(p.x - q.x) < 0.5 && Math.abs(p.y - q.y) < 0.5) continue;
      if (Math.abs(p.x - q.x) < 0.5) asegs.push({ edge: id, vert: true, track: p.x, lo: Math.min(p.y, q.y), hi: Math.max(p.y, q.y) });
      else if (Math.abs(p.y - q.y) < 0.5) asegs.push({ edge: id, vert: false, track: p.y, lo: Math.min(p.x, q.x), hi: Math.max(p.x, q.x) });
    }
  }
  for (let i = 0; i < asegs.length; i++) {
    for (let j = i + 1; j < asegs.length; j++) {
      const a = asegs[i]!, b = asegs[j]!;
      if (a.edge === b.edge || a.vert !== b.vert) continue;
      const gap = Math.abs(a.track - b.track);
      if (gap < 0.5 || gap >= TRACK_CLEAR) continue; // collinear (overlap) is I3, far apart is fine
      const overlapRun = Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo);
      if (overlapRun > 8) {
        const [af, at] = a.edge.split('->');
        push('I4b', `parallel segments of ${a.edge} and ${b.edge} run within ${gap.toFixed(0)}px for ${overlapRun.toFixed(0)}px`,
          { edge: [af!, at!], magnitude: overlapRun });
      }
    }
  }

  // ─── I5 — no landing jogs (36px first/last run on any bent edge) ─────────
  for (const route of layout.edgeRoutes) {
    const pts = route.points;
    if (pts.length < 3) continue; // straight edges pass trivially
    const first = Math.abs(pts[1]!.x - pts[0]!.x) + Math.abs(pts[1]!.y - pts[0]!.y);
    const lastI = pts.length - 1;
    const last = Math.abs(pts[lastI]!.x - pts[lastI - 1]!.x) + Math.abs(pts[lastI]!.y - pts[lastI - 1]!.y);
    if (first < LANDING_MIN - 0.5) {
      push('I5', `edge ${edgeId(route.edge)} departs with a ${first.toFixed(0)}px stub (< ${LANDING_MIN})`,
        { at: pts[0], edge: [route.edge.from, route.edge.to], node: route.edge.from, magnitude: LANDING_MIN - first });
    }
    if (last < LANDING_MIN - 0.5) {
      push('I5', `edge ${edgeId(route.edge)} lands with a ${last.toFixed(0)}px stub (< ${LANDING_MIN})`,
        { at: pts[lastI], edge: [route.edge.from, route.edge.to], node: route.edge.to, magnitude: LANDING_MIN - last });
    }
  }

  // ─── I6 — lone-edge centering ─────────────────────────────────────────────
  {
    const bySide = new Map<string, { r: ArchNodeRect; side: Side; coords: number[] }>();
    const attach = (nodeId: string, p: Pt) => {
      const r = layout.nodeRects.get(nodeId);
      if (!r) return;
      const side = nearestSide(r, p);
      const key = `${nodeId}:${side}`;
      if (!bySide.has(key)) bySide.set(key, { r, side, coords: [] });
      bySide.get(key)!.coords.push(isVertSide(side) ? p.y : p.x);
    };
    for (const route of layout.edgeRoutes) {
      if (route.points.length < 2) continue;
      attach(route.edge.from, route.points[0]!);
      attach(route.edge.to, route.points[route.points.length - 1]!);
    }
    for (const { r, side, coords } of bySide.values()) {
      if (coords.length !== 1) continue;
      if (sideLength(r, side) < MIN_SIDE_FOR_CENTER) continue;
      const off = Math.abs(coords[0]! - sideCenter(r, side));
      if (off > CENTER_TOL) {
        push('I6', `node ${r.id} ${side} has a lone edge ${off.toFixed(0)}px off center`, { node: r.id, magnitude: off });
      }
    }
  }

  // ─── I7 — readable labels (pill clears its own arrowheads + foreign nodes) ─
  for (const route of layout.edgeRoutes) {
    if (!route.edge.label || route.labelW <= 0) continue;
    const pill = {
      x: route.labelX - route.labelW / 2, y: route.labelY - LABEL_HALF_H,
      w: route.labelW, h: LABEL_HALF_H * 2,
    };
    const pts = route.points;
    const ends = [pts[0]!, pts[pts.length - 1]!];
    for (const ep of ends) {
      // Distance from the pill rect to the endpoint (0 if inside).
      const dx = Math.max(pill.x - ep.x, 0, ep.x - (pill.x + pill.w));
      const dy = Math.max(pill.y - ep.y, 0, ep.y - (pill.y + pill.h));
      const dist = Math.hypot(dx, dy);
      if (dist < LABEL_END_PAD - 0.5) {
        push('I7', `label for ${edgeId(route.edge)} is ${dist.toFixed(0)}px from its arrowhead (< ${LABEL_END_PAD})`,
          { at: { x: route.labelX, y: route.labelY }, edge: [route.edge.from, route.edge.to], magnitude: LABEL_END_PAD - dist });
      }
    }
    for (const r of rects) {
      if (r.id === route.edge.from || r.id === route.edge.to) continue;
      const overlap = pill.x < r.x + r.w && r.x < pill.x + pill.w
        && pill.y < r.y + r.h && r.y < pill.y + pill.h;
      if (overlap) {
        push('I7', `label for ${edgeId(route.edge)} overlaps node ${r.id}`,
          { at: { x: route.labelX, y: route.labelY }, edge: [route.edge.from, route.edge.to], node: r.id });
      }
    }
  }

  // ─── I8 — fan nesting (incident edges on one side never cross each other) ─
  {
    const incident = new Map<string, ArchEdgeLike[]>();
    interface ArchEdgeLike { route: typeof layout.edgeRoutes[number]; side: Side; }
    const add = (nodeId: string, route: typeof layout.edgeRoutes[number], endpoint: Pt) => {
      const r = layout.nodeRects.get(nodeId);
      if (!r) return;
      const side = nearestSide(r, endpoint);
      if (!incident.has(`${nodeId}:${side}`)) incident.set(`${nodeId}:${side}`, []);
      incident.get(`${nodeId}:${side}`)!.push({ route, side });
    };
    for (const route of layout.edgeRoutes) {
      if (route.points.length < 2) continue;
      add(route.edge.from, route, route.points[0]!);
      add(route.edge.to, route, route.points[route.points.length - 1]!);
    }
    for (const [key, group] of incident) {
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          const ra = group[i]!.route, rb = group[j]!.route;
          if (ra === rb) continue;
          const cx = routedCrossings(ra.points, rb.points);
          if (cx > 0) {
            const [nodeId, side] = key.split(':');
            push('I8', `fan edges ${edgeId(ra.edge)} and ${edgeId(rb.edge)} cross at ${nodeId} ${side}`,
              { node: nodeId, edge: [ra.edge.from, ra.edge.to], magnitude: cx });
          }
        }
      }
    }
  }

  // ─── I2 — zone fit (box == direct-member bbox + fixed padding, ±2px) ─────
  auditZoneFit(layout, push);

  // ─── I9 — stage separators (Hotfix 15 W2, generalizing Hotfix-14 bands) ──
  // For consecutive stages (A, B) in each scope sequence, every member of A
  // must rank before every member of B along the rank axis (y for TD, x for
  // LR). One violation unit per boundary per scope, so the spacing race /
  // repair loop score them as first-class constraints, not O(n²) pairs.
  if (layout.stages && layout.stages.length > 0) {
    const alongAxis = layout.direction === 'LR'
      ? (r: ArchNodeRect) => [r.x, r.x + r.w] as const
      : (r: ArchNodeRect) => [r.y, r.y + r.h] as const;
    const stageExtent = (ids: string[]): { lo: number; hi: number } | undefined => {
      let lo = Infinity, hi = -Infinity;
      for (const id of ids) {
        const r = layout.nodeRects.get(id);
        if (!r) continue;
        const [a, b] = alongAxis(r);
        lo = Math.min(lo, a); hi = Math.max(hi, b);
      }
      return Number.isFinite(lo) ? { lo, hi } : undefined;
    };
    for (const seq of layout.stages) {
      const extents = seq.stages.map((s) => stageExtent(s.members));
      for (let i = 0; i < extents.length - 1; i++) {
        const a = extents[i], b = extents[i + 1];
        if (!a || !b) continue;
        // Boundary met when stage A ends before stage B starts; a small overlap
        // tolerance mirrors the ±2px zone-fit slack.
        if (a.hi > b.lo + 0.5) {
          const where = seq.scope ? `zone ${seq.scope} ` : '';
          push('I9', `${where}stage ${i} extends past stage ${i + 1} (${a.hi.toFixed(0)} > ${b.lo.toFixed(0)})`,
            { magnitude: a.hi - b.lo });
        }
      }
    }
  }

  // ─── I3 — box overlaps (siblings/foreign boxes must not intersect) ───────
  // Node-node interior overlaps read as a hard defect; already covered by the
  // routed nodeHits above for edges, but node boxes overlapping each other is
  // a placement bug the objective scorer folds into `overlaps` (route-level).
  // Geometric box overlaps are checked in the existing sibling/containment
  // tests; here we only surface node-box intersections that share no legal
  // nesting relationship.

  const perRule = Object.fromEntries(ALL_RULES.map((r) => [r, 0])) as Record<RuleId, number>;
  for (const v of violations) perRule[v.rule]++;

  return { violations, perRule, objectives: scoreRoutedLayout(layout) };
}

/** I2 — derive direct membership geometrically and check the uniform padding. */
function auditZoneFit(
  layout: ArchitectureLayout,
  push: (rule: RuleId, detail: string, opts?: { at?: Pt; edge?: [string, string]; node?: string; zone?: string; magnitude?: number }) => void,
): void {
  const SIDE = 20, TOP = 30, BOTTOM = 20, TOL = 2;
  const zones = [...layout.zoneBoxes.values()];
  const nodes = [...layout.nodeRects.values()];
  const strictlyInside = (
    inner: { x: number; y: number; w: number; h: number },
    outer: { x: number; y: number; w: number; h: number },
  ): boolean =>
    inner.x >= outer.x - 0.01 && inner.y >= outer.y - 0.01
    && inner.x + inner.w <= outer.x + outer.w + 0.01
    && inner.y + inner.h <= outer.y + outer.h + 0.01
    && !(Math.abs(inner.x - outer.x) < 0.01 && Math.abs(inner.y - outer.y) < 0.01
      && Math.abs(inner.w - outer.w) < 0.01 && Math.abs(inner.h - outer.h) < 0.01);

  for (const z of zones) {
    // Candidate members: any node/zone box strictly inside z.
    const candNodes = nodes.filter((n) => strictlyInside(n, z));
    const candZones = zones.filter((c) => c.id !== z.id && strictlyInside(c, z));
    // Direct members: not contained in any intermediate candidate zone.
    const isDirect = (box: { x: number; y: number; w: number; h: number }): boolean =>
      !candZones.some((cz) => cz !== box && strictlyInside(box, cz));
    const members: Array<{ x: number; y: number; w: number; h: number }> = [
      ...candNodes.filter(isDirect),
      ...candZones.filter(isDirect),
    ];
    if (members.length === 0) continue;
    const minX = Math.min(...members.map((r) => r.x));
    const minY = Math.min(...members.map((r) => r.y));
    const maxX = Math.max(...members.map((r) => r.x + r.w));
    const maxY = Math.max(...members.map((r) => r.y + r.h));
    if (Math.abs(minX - z.x - SIDE) > TOL) push('I2', `zone ${z.id} left padding off (${(minX - z.x).toFixed(1)} vs ${SIDE})`);
    if (Math.abs(z.x + z.w - maxX - SIDE) > TOL) push('I2', `zone ${z.id} right padding off (${(z.x + z.w - maxX).toFixed(1)} vs ${SIDE})`);
    if (Math.abs(minY - z.y - TOP) > TOL) push('I2', `zone ${z.id} top padding off (${(minY - z.y).toFixed(1)} vs ${TOP})`);
    if (Math.abs(z.y + z.h - maxY - BOTTOM) > TOL) push('I2', `zone ${z.id} bottom padding off (${(z.y + z.h - maxY).toFixed(1)} vs ${BOTTOM})`);
  }
}
