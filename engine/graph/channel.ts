/**
 * Channel-routed, layout-coupled connector planner (Hotfix 05).
 *
 * Replaces the per-edge repair passes (H4.1 track spreading, R2 nudging,
 * P1 port dedup, R3 rails) with a batch planner that is collision-free by
 * construction:
 *
 *  V1 — every edge's middle section is classified into exactly one carrier
 *       chain. Carriers are the *channels* (full-height vertical gaps between
 *       the global rank columns; LR terms — TB is transposed) and *highways*
 *       (full-width horizontal gaps between node rows), plus the four outer
 *       corridors. A column-grid pass first aligns every container's rank
 *       columns onto one global grid so the channels really do span the
 *       canvas. Nothing routes freehand.
 *  V2 — within each carrier, cross-segments are packed onto tracks with the
 *       left-edge algorithm (sort by interval start, first non-overlapping
 *       track), then tracks map to positions symmetrically centered on the
 *       carrier's usable window, ordered to minimize stub/landing crossings.
 *       Same track ⇒ disjoint spans; adjacent tracks ⇒ TRACK_PITCH apart —
 *       zero collinear overlap by construction.
 *  V3 — the layout grows and aligns to fit the plan: channel gaps widen to
 *       their track demand, node sides grow to their port demand, and
 *       near-aligned endpoints shift/slide so edges come out straight.
 *  V4 — ports are allocated (never repaired) at PORT_PITCH around each side's
 *       center; every arrowhead gets a landing run ≥ APPROACH.
 *
 * Pure geometry: deterministic, dependency-free, no DOM. Both the workflow
 * and architecture layouts call `planEdges`; the front-ends never see this
 * module directly.
 */
import {
  JETTY, CORNER_KEEPOUT, collapseRoute, isVertSide,
  type Pt, type Side,
} from './route';

// ─── Constants (single source; layouts import from here) ────────────────────

/** Distance between adjacent tracks in a carrier (supersedes NUDGE_PITCH 10). */
export const TRACK_PITCH = 16;
/** Minimum distance between two ports on one node side (> marker 10 + 4). */
export const PORT_PITCH = 16;
/** Landing-run length: last bend to target border (2×JETTY). */
export const APPROACH = 36;
/** No carrier track may run parallel to a zone border closer than this.
 *  Must clear the zone header (label/badge straddling the top border
 *  protrudes up to 12px past the line). */
export const BORDER_KEEPOUT = 16;

/** Minimum longitudinal clearance between same-track segments. */
const TRACK_CLEAR = 12;
/** Z jogs at or under this snap to a straight line (R1's ALIGN_TOL). */
const SNAP_TOL = 6;
/** Bands/rows whose gap is narrower than this merge into one. */
const MERGE_TOL = 4;
/** Column clustering: rank starts within this distance share a column. */
const COL_TOL = 64;
/** Minimum gap between adjacent columns after the grid pass. */
const MIN_COL_GAP = 40;
/** Free-lane check margin around a long edge's straight run. */
const LANE_MARGIN = 14;

// ─── Public types ────────────────────────────────────────────────────────────

export interface PlacedNode {
  id: string; x: number; y: number; w: number; h: number;
  /** Extra routing clearance (e.g. person figures get 16). */
  clearance?: number;
}
export interface EdgeSpec { from: string; to: string; label?: string; }
export interface ZoneRect { id: string; x: number; y: number; w: number; h: number; }

export interface PlanCtx {
  direction: 'TD' | 'LR';
  /** Expensive crossing minimization used by tidy architecture layouts. */
  optimize?: boolean;
  /** Legal port zone (range along the side) or null when the side is illegal. */
  portZone?(id: string, side: Side): { lo: number; hi: number } | null;
  /** Exact outline point for a port on `side` at position `pos` along it. */
  portPoint?(id: string, side: Side, pos: number): Pt;
}

export interface PlannedRoute {
  edge: EdgeSpec;
  /** Declaration index of the edge (stable across planning). */
  index: number;
  points: Pt[];
}

export interface RouteMetrics {
  straightEdges: number;
  overlapCount: number;
  minParallelGap: number;
  minPortPitch: number;
  minLandingRun: number;
  minSourceStub: number;
}

/** Per-carrier debug info (used by the V2 centering acceptance test). */
export interface CarrierDebug {
  axis: 'main' | 'cross';
  outer: boolean;
  center: number;
  tracks: number[];
}

export interface PlanResult {
  routes: PlannedRoute[];
  metrics: RouteMetrics;
  carriers: CarrierDebug[];
}

// ─── Internal model ──────────────────────────────────────────────────────────

interface Rect { x: number; y: number; w: number; h: number; }
interface Band { lo: number; hi: number; }

interface Carrier {
  /** 'main' = channel (tracks positioned on the flow axis); 'cross' = highway. */
  axis: 'main' | 'cross';
  index: number;
  lo: number; hi: number;
  outer: 'lo' | 'hi' | null;
  winLo: number; winHi: number;
}

interface Endpoint {
  side: Side;
  group?: Group;
  offset: number;
}

interface EdgePlan {
  ei: number;
  edge: EdgeSpec;
  src: PlacedNode; dst: PlacedNode;
  s: Endpoint; d: Endpoint;
  chain: number[];
  straight: boolean;
}

interface Group {
  node: PlacedNode;
  side: Side;
  members: { ei: number; which: 'src' | 'dst'; key: number }[];
  slide: number;
  locked: boolean;
}

interface Member {
  ei: number;
  carrier: number;
  winLo: number; winHi: number;
  lo: number; hi: number;
  orderKey: number;
}

const INF = 1e9;

// ─── The planner ─────────────────────────────────────────────────────────────

export function planEdges(
  nodes: PlacedNode[],
  edges: EdgeSpec[],
  zones: ZoneRect[],
  ctx: PlanCtx,
): PlanResult {
  const DBG = typeof globalThis !== 'undefined' && !!(globalThis as Record<string, unknown>).CH_DEBUG;
  const LR = ctx.direction === 'LR';

  // Axis accessors: main = flow axis, cross = the other one.
  const mLo = (r: Rect) => (LR ? r.x : r.y);
  const mHi = (r: Rect) => (LR ? r.x + r.w : r.y + r.h);
  const cLo = (r: Rect) => (LR ? r.y : r.x);
  const cHi = (r: Rect) => (LR ? r.y + r.h : r.x + r.w);
  const setMLo = (r: Rect, v: number) => { if (LR) r.x = v; else r.y = v; };
  const setMHi = (r: Rect, v: number) => { if (LR) r.w = v - r.x; else r.h = v - r.y; };
  const setCLo = (r: Rect, v: number) => { if (LR) r.y = v; else r.x = v; };
  const setCHi = (r: Rect, v: number) => { if (LR) r.h = v - r.y; else r.w = v - r.x; };
  // Zone padding on the cross axis (LR: 30px label strip on top, 16 bottom).
  const zonePadCLo = LR ? 30 : 20; // Hotfix 11 F2
  const zonePadCHi = 20;
  const mkPt = (main: number, cross: number): Pt => (LR ? { x: main, y: cross } : { x: cross, y: main });
  const ptMain = (p: Pt) => (LR ? p.x : p.y);
  const ptCross = (p: Pt) => (LR ? p.y : p.x);

  const FWD: Side = LR ? 'right' : 'bottom';
  const BWD: Side = LR ? 'left' : 'top';
  const CLOS: Side = LR ? 'top' : 'left';
  const CHIS: Side = LR ? 'bottom' : 'right';

  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  // ── Zone legality (V6) ──────────────────────────────────────────────────────
  //    An edge may enter a zone's box only when one of its endpoints lives
  //    inside that zone. Containment is geometric, so nesting works for free:
  //    a node in a child zone is inside every ancestor. Every other zone is
  //    forbidden territory for that edge's segments.
  const zoneContainsRect = (z: ZoneRect, r: Rect): boolean =>
    r.x >= z.x - 0.01 && r.x + r.w <= z.x + z.w + 0.01
    && r.y >= z.y - 0.01 && r.y + r.h <= z.y + z.h + 0.01;
  const forbiddenZones = (src: PlacedNode, dst: PlacedNode): ZoneRect[] =>
    zones.filter((z) => !zoneContainsRect(z, src) && !zoneContainsRect(z, dst));
  const segHitsZone = (a: Pt, b: Pt, z: ZoneRect): boolean => {
    const loX = Math.min(a.x, b.x), hiX = Math.max(a.x, b.x);
    const loY = Math.min(a.y, b.y), hiY = Math.max(a.y, b.y);
    return hiX > z.x + 0.5 && loX < z.x + z.w - 0.5
      && hiY > z.y + 0.5 && loY < z.y + z.h - 0.5;
  };
  const polyHitsZones = (pts: Pt[], forb: ZoneRect[]): boolean => {
    for (let i = 0; i < pts.length - 1; i++) {
      for (const z of forb) if (segHitsZone(pts[i]!, pts[i + 1]!, z)) return true;
    }
    return false;
  };

  const portZone = (id: string, side: Side): { lo: number; hi: number } | null => {
    if (ctx.portZone) {
      const z = ctx.portZone(id, side);
      if (z !== undefined) return z;
    }
    const r = nodeById.get(id)!;
    const vert = isVertSide(side);
    const lo = vert ? r.y : r.x;
    const len = vert ? r.h : r.w;
    return { lo: lo + CORNER_KEEPOUT, hi: lo + len - CORNER_KEEPOUT };
  };
  const portPoint = (id: string, side: Side, pos: number): Pt => {
    if (ctx.portPoint) return ctx.portPoint(id, side, pos);
    const r = nodeById.get(id)!;
    switch (side) {
      case 'left': return { x: r.x, y: pos };
      case 'right': return { x: r.x + r.w, y: pos };
      case 'top': return { x: pos, y: r.y };
      case 'bottom': return { x: pos, y: r.y + r.h };
    }
  };

  const plans: EdgePlan[] = [];
  edges.forEach((edge, ei) => {
    const src = nodeById.get(edge.from);
    const dst = nodeById.get(edge.to);
    if (!src || !dst || src === dst) return;
    plans.push({
      ei, edge, src, dst,
      s: { side: FWD, offset: 0 },
      d: { side: BWD, offset: 0 },
      chain: [],
      straight: false,
    });
  });

  // ── Column grid (V1/V3 prerequisite): align every container's rank columns
  //    onto one global grid so channels span the full canvas. Nodes cluster by
  //    their main-axis start; overlapping clusters are pushed apart (never
  //    compressed) and members left-align to the column start. Zone boxes are
  //    re-fit afterwards, preserving each zone's original padding.
  const alignColumns = () => {
    if (nodes.length === 0) return;
    interface ZoneFit { zone: ZoneRect; items: Rect[]; padLo: number; padHi: number; }
    const contains = (z: ZoneRect, r: Rect) =>
      mLo(r) >= mLo(z) - 0.01 && mHi(r) <= mHi(z) + 0.01 && cLo(r) >= cLo(z) - 0.01 && cHi(r) <= cHi(z) + 0.01;
    const zoneArea = (z: ZoneRect) => z.w * z.h;
    const fits: ZoneFit[] = [...zones]
      .sort((a, b) => zoneArea(a) - zoneArea(b) || a.id.localeCompare(b.id))
      .map((zone) => {
        const inner = zones.filter((o) => o !== zone && contains(zone, o));
        const direct = nodes.filter((n) => contains(zone, n) && !inner.some((iz) => contains(iz, n)));
        const items: Rect[] = [...direct, ...inner];
        let padLo = 16, padHi = 16;
        if (items.length > 0) {
          padLo = Math.min(...items.map((r) => mLo(r))) - mLo(zone);
          padHi = mHi(zone) - Math.max(...items.map((r) => mHi(r)));
        }
        return { zone, items, padLo, padHi };
      });

    const sorted = [...nodes].sort((a, b) => mLo(a) - mLo(b) || cLo(a) - cLo(b) || a.id.localeCompare(b.id));
    interface Col { start: number; members: PlacedNode[]; width: number; }
    const cols: Col[] = [];
    const yOverlaps = (a: PlacedNode, b: PlacedNode) => cLo(a) < cHi(b) && cLo(b) < cHi(a);
    for (const n of sorted) {
      const cur = cols[cols.length - 1];
      if (cur && mLo(n) <= cur.start + COL_TOL && !cur.members.some((m) => yOverlaps(m, n))) {
        cur.members.push(n);
      } else {
        cols.push({ start: mLo(n), members: [n], width: 0 });
      }
    }
    let prevEnd = -Infinity;
    for (const col of cols) {
      const start = Math.max(col.start, prevEnd + MIN_COL_GAP);
      col.width = Math.max(...col.members.map((m) => mHi(m) - mLo(m)));
      for (const m of col.members) {
        const size = mHi(m) - mLo(m);
        setMLo(m, start);
        setMHi(m, start + size);
      }
      prevEnd = start + col.width;
    }
    // Re-fit zones (innermost first — `fits` is sorted by area ascending).
    const refitZones = () => {
      for (const f of fits) {
        if (f.items.length === 0) continue;
        const lo = Math.min(...f.items.map((r) => mLo(r))) - f.padLo;
        const hi = Math.max(...f.items.map((r) => mHi(r))) + f.padHi;
        setMLo(f.zone, lo);
        setMHi(f.zone, hi);
      }
    };
    refitZones();

    // V6 — a column of zone-outsiders must clear the re-fitted zone borders,
    // not just the previous node band: zone padding extends past the band, and
    // a column placed MIN_COL_GAP from the band can overlap the border itself.
    // Once a node sits inside (or flush against) a foreign zone box, the
    // channel between them has no corridor outside the zone and every
    // pass-through edge is forced to intrude. Shifts carry rightward so the
    // column order is preserved; zones are re-fitted after each sweep.
    for (let iter = 0; iter < 3; iter++) {
      const inside = new Map<ZoneRect, Set<PlacedNode>>();
      for (const f of fits) {
        inside.set(f.zone, new Set(nodes.filter((n) => contains(f.zone, n))));
      }
      let carry = 0;
      for (const col of cols) {
        if (carry > 0.5) {
          for (const m of col.members) {
            const size = mHi(m) - mLo(m);
            setMLo(m, mLo(m) + carry);
            setMHi(m, mLo(m) + size);
          }
        }
        let need = 0;
        for (const f of fits) {
          const z = f.zone;
          const members = inside.get(z)!;
          for (const m of col.members) {
            if (members.has(m)) continue;
            if (!(cLo(m) < cHi(z) && cLo(z) < cHi(m))) continue;
            if (mLo(m) >= mLo(z) && mLo(m) < mHi(z) + MIN_COL_GAP) {
              need = Math.max(need, mHi(z) + MIN_COL_GAP - mLo(m));
            }
          }
        }
        if (need > 0.5) {
          for (const m of col.members) {
            const size = mHi(m) - mLo(m);
            setMLo(m, mLo(m) + need);
            setMHi(m, mLo(m) + size);
          }
          carry += need;
        }
      }
      if (carry <= 0.5) break;
      refitZones();
    }
  };

  // ── Carrier inventory ──────────────────────────────────────────────────────
  let bands: Band[] = [];
  let rows: Band[] = [];
  let bandOf = new Map<string, number>();
  let rowOf = new Map<string, number>();
  let carriers: Carrier[] = [];
  let chanIdx: number[] = [];
  let hwIdx: number[] = [];

  const mergeIntervals = (ivs: { id: string; lo: number; hi: number }[]) => {
    const sorted = [...ivs].sort((a, b) => a.lo - b.lo || a.hi - b.hi || a.id.localeCompare(b.id));
    const out: Band[] = [];
    const idx = new Map<string, number>();
    for (const iv of sorted) {
      const last = out[out.length - 1];
      if (last && iv.lo <= last.hi + MERGE_TOL) {
        last.hi = Math.max(last.hi, iv.hi);
      } else {
        out.push({ lo: iv.lo, hi: iv.hi });
      }
      idx.set(iv.id, out.length - 1);
    }
    return { bands: out, idx };
  };

  /** Largest border-free subinterval of [lo,hi] given forbidden line coords.
   *  The keep-out uses a half-pixel epsilon so rounded output never lands at
   *  exactly BORDER_KEEPOUT distance. */
  const borderFreeWindow = (lo: number, hi: number, lines: number[]): [number, number] => {
    const K = BORDER_KEEPOUT + 0.5;
    const cuts = lines.filter((l) => l > lo - K && l < hi + K).sort((a, b) => a - b);
    if (cuts.length === 0) return [lo, hi];
    let bestLo = lo, bestHi = lo;
    let cur = lo;
    for (const l of cuts) {
      const end = Math.min(hi, l - K);
      if (end - cur > bestHi - bestLo) { bestLo = cur; bestHi = end; }
      cur = Math.max(cur, l + K);
    }
    if (hi - cur > bestHi - bestLo) { bestLo = cur; bestHi = hi; }
    return [bestLo, bestHi];
  };

  const inflate = (n: PlacedNode) => n.clearance ?? 0;

  // ── Hotfix 11 F1: zone boxes must fit their contents ────────────────────────
  //    Growth ops shift zone edges by prefix sums that are independent of the
  //    zone's members: an op past all content stretches empty space into the
  //    box, an op between content and border eats the fitted padding. Capture
  //    each zone's membership and fitted per-side padding on entry, and re-fit
  //    every box (innermost first) before carriers are derived from it.
  interface ZoneFit { zone: ZoneRect; items: Rect[]; padMLo: number; padMHi: number; padCLo: number; padCHi: number; }
  const zoneFits: ZoneFit[] = [...zones]
    .sort((a, b) => a.w * a.h - b.w * b.h || a.id.localeCompare(b.id))
    .map((zone) => {
      const inner = zones.filter((o) => o !== zone && zoneContainsRect(zone, o));
      const direct = nodes.filter((n) => zoneContainsRect(zone, n)
        && !inner.some((iz) => zoneContainsRect(iz, n)));
      const items: Rect[] = [...direct, ...inner];
      if (items.length === 0) return { zone, items, padMLo: 0, padMHi: 0, padCLo: 0, padCHi: 0 };
      return {
        zone, items,
        padMLo: Math.min(...items.map(mLo)) - mLo(zone),
        padMHi: mHi(zone) - Math.max(...items.map(mHi)),
        padCLo: Math.min(...items.map(cLo)) - cLo(zone),
        padCHi: cHi(zone) - Math.max(...items.map(cHi)),
      };
    });
  const refitZones = () => {
    for (const f of zoneFits) {
      if (f.items.length === 0) continue;
      setMLo(f.zone, Math.min(...f.items.map(mLo)) - f.padMLo);
      setMHi(f.zone, Math.max(...f.items.map(mHi)) + f.padMHi);
      setCLo(f.zone, Math.min(...f.items.map(cLo)) - f.padCLo);
      setCHi(f.zone, Math.max(...f.items.map(cHi)) + f.padCHi);
    }
  };

  const rebuildCarriers = () => {
    refitZones();
    const mIvs = nodes.map((n) => ({ id: n.id, lo: mLo(n) - inflate(n), hi: mHi(n) + inflate(n) }));
    const cIvs = nodes.map((n) => ({ id: n.id, lo: cLo(n) - inflate(n), hi: cHi(n) + inflate(n) }));
    const mb = mergeIntervals(mIvs);
    const cb = mergeIntervals(cIvs);
    bands = mb.bands; rows = cb.bands;
    bandOf = mb.idx; rowOf = cb.idx;

    let cmLo = Infinity, cmHi = -Infinity, ccLo = Infinity, ccHi = -Infinity;
    for (const n of nodes) {
      cmLo = Math.min(cmLo, mLo(n) - inflate(n)); cmHi = Math.max(cmHi, mHi(n) + inflate(n));
      ccLo = Math.min(ccLo, cLo(n) - inflate(n)); ccHi = Math.max(ccHi, cHi(n) + inflate(n));
    }
    for (const z of zones) {
      cmLo = Math.min(cmLo, mLo(z)); cmHi = Math.max(cmHi, mHi(z));
      ccLo = Math.min(ccLo, cLo(z)); ccHi = Math.max(ccHi, cHi(z));
    }
    if (!Number.isFinite(cmLo)) { cmLo = 0; cmHi = 0; ccLo = 0; ccHi = 0; }

    const mLines: number[] = [];
    const cLines: number[] = [];
    for (const z of zones) { mLines.push(mLo(z), mHi(z)); cLines.push(cLo(z), cHi(z)); }

    carriers = [];
    chanIdx = []; hwIdx = [];
    const addCarrier = (axis: 'main' | 'cross', lo: number, hi: number, outer: 'lo' | 'hi' | null, lines: number[]) => {
      let winLo: number, winHi: number;
      if (outer === 'lo') { winLo = -INF; winHi = hi - BORDER_KEEPOUT; }
      else if (outer === 'hi') { winLo = lo + BORDER_KEEPOUT; winHi = INF; }
      else { [winLo, winHi] = borderFreeWindow(lo + BORDER_KEEPOUT, hi - BORDER_KEEPOUT, lines); }
      carriers.push({ axis, index: carriers.length, lo, hi, outer, winLo, winHi });
      return carriers.length - 1;
    };
    for (let g = 0; g <= bands.length; g++) {
      if (g === 0) chanIdx.push(addCarrier('main', -INF, cmLo, 'lo', mLines));
      else if (g === bands.length) chanIdx.push(addCarrier('main', cmHi, INF, 'hi', mLines));
      else chanIdx.push(addCarrier('main', bands[g - 1]!.hi, bands[g]!.lo, null, mLines));
    }
    for (let g = 0; g <= rows.length; g++) {
      if (g === 0) hwIdx.push(addCarrier('cross', -INF, ccLo, 'lo', cLines));
      else if (g === rows.length) hwIdx.push(addCarrier('cross', ccHi, INF, 'hi', cLines));
      else hwIdx.push(addCarrier('cross', rows[g - 1]!.hi, rows[g]!.lo, null, cLines));
    }
  };

  const attachCarrier = (node: PlacedNode, side: Side): number => {
    const b = bandOf.get(node.id) ?? 0;
    const r = rowOf.get(node.id) ?? 0;
    if (side === FWD) return chanIdx[b + 1]!;
    if (side === BWD) return chanIdx[b]!;
    if (side === CHIS) return hwIdx[r + 1]!;
    return hwIdx[r]!;
  };

  const carrierEst = (c: Carrier): number => {
    // Keep perimeter routes outside the content without creating a large dead
    // band around the diagram. Tidy keeps the perimeter close; fast retains
    // the historical offset for stable output.
    const outerOffset = ctx.optimize ? 16 : 40;
    if (c.outer === 'lo') return c.hi - outerOffset;
    if (c.outer === 'hi') return c.lo + outerOffset;
    if (c.winLo <= c.winHi) return (c.winLo + c.winHi) / 2;
    // Degenerate window (gap not yet grown by V3.1) — geometric center.
    return (c.lo + c.hi) / 2;
  };

  /** Flat cost penalty for routing via an outer corridor: interior carriers
   *  can grow to fit (V3.1), so prefer them when distances are comparable. */
  const OUTER_PENALTY = 80;

  /** Is the straight lane between two main coords at `cross` free of nodes? */
  const laneFree = (m0: number, m1: number, cross: number, exclude: PlacedNode[]): boolean => {
    const lo = Math.min(m0, m1), hi = Math.max(m0, m1);
    for (const n of nodes) {
      if (exclude.includes(n)) continue;
      const pad = inflate(n) + 4;
      if (mHi(n) + pad <= lo || mLo(n) - pad >= hi) continue;
      if (cHi(n) + pad <= cross - LANE_MARGIN || cLo(n) - pad >= cross + LANE_MARGIN) continue;
      return false;
    }
    return true;
  };

  /** V6 — the track window for one edge's segment in a carrier, excluding any
   *  zone foreign to that edge. Starts from the carrier's raw gap (NOT its
   *  global border-free window — that one may itself sit inside a zone this
   *  edge must avoid), removes the keep-out band around every zone border plus
   *  the full track-axis span of each forbidden zone overlapping the segment's
   *  run, intersects with the member's port/junction needs, and keeps the
   *  largest surviving subinterval. When nothing survives, the unrestricted
   *  window is returned — the intrusion then surfaces in scoring instead of
   *  breaking track packing. */
  const zoneFreeWin = (
    p: EdgePlan, c: Carrier,
    needLo: number, needHi: number, runLo: number, runHi: number,
  ): [number, number] => {
    const dflt: [number, number] = [Math.max(needLo, c.winLo), Math.min(needHi, c.winHi)];
    if (c.outer !== null) return dflt; // outer corridors lie outside every zone box
    const tLo = (z: ZoneRect) => (c.axis === 'main' ? mLo(z) : cLo(z));
    const tHi = (z: ZoneRect) => (c.axis === 'main' ? mHi(z) : cHi(z));
    const forb = forbiddenZones(p.src, p.dst).filter((z) => {
      const zRunLo = c.axis === 'main' ? cLo(z) : mLo(z);
      const zRunHi = c.axis === 'main' ? cHi(z) : mHi(z);
      return zRunHi > runLo + 0.5 && zRunLo < runHi - 0.5;
    });
    if (forb.length === 0) return dflt;
    const K = BORDER_KEEPOUT + 0.5;
    const lo = Math.max(c.lo + BORDER_KEEPOUT, needLo);
    const hi = Math.min(c.hi - BORDER_KEEPOUT, needHi);
    if (lo > hi) return dflt;
    const blocked: [number, number][] = [];
    for (const z of forb) blocked.push([tLo(z) - K, tHi(z) + K]);
    for (const z of zones) blocked.push([tLo(z) - K, tLo(z) + K], [tHi(z) - K, tHi(z) + K]);
    blocked.sort((a, b) => a[0] - b[0]);
    let bestLo = lo, bestHi = lo - 1, cur = lo;
    for (const [bLo, bHi] of blocked) {
      const end = Math.min(hi, bLo);
      if (end - cur > bestHi - bestLo) { bestLo = cur; bestHi = end; }
      cur = Math.max(cur, bHi);
    }
    if (hi - cur > bestHi - bestLo) { bestLo = cur; bestHi = hi; }
    return bestHi >= bestLo ? [bestLo, bestHi] : dflt;
  };

  /** Estimated track position for one edge in a carrier, preferring the
   *  zone-legal window over the carrier's global one. */
  const carrierEstFor = (p: EdgePlan, c: Carrier, runLo: number, runHi: number): number => {
    const [wLo, wHi] = zoneFreeWin(p, c, -INF, INF, runLo, runHi);
    if (wLo <= wHi && wLo > -INF && wHi < INF) return (wLo + wHi) / 2;
    return carrierEst(c);
  };

  // ── Classification ─────────────────────────────────────────────────────────
  const sideOverride = new Map<string, Side>();

  /** Estimated port point (side center clamped into the legal port zone) for
   *  chain-legality simulation before port groups exist. */
  const estPort = (node: PlacedNode, side: Side): Pt => {
    const vert = isVertSide(side);
    let pos = vert ? node.y + node.h / 2 : node.x + node.w / 2;
    const zone = portZone(node.id, side);
    if (zone) pos = Math.max(zone.lo, Math.min(zone.hi, pos));
    return portPoint(node.id, side, pos);
  };

  /** Simulated polyline of a 3-carrier chain at per-edge estimated track
   *  positions — mirrors emitRoutes' 3-chain shape (V6 zone-legality probe). */
  const simChain3 = (p: EdgePlan, c0: Carrier, c1: Carrier, c2: Carrier): Pt[] => {
    const S = estPort(p.src, p.s.side), D = estPort(p.dst, p.d.side);
    const sm = ptMain(S), dm = ptMain(D), sc = ptCross(S), dc = ptCross(D);
    if (c0.axis === 'main') {
      const t1 = carrierEstFor(p, c1, Math.min(sm, dm), Math.max(sm, dm));
      const t0 = carrierEstFor(p, c0, Math.min(sc, t1), Math.max(sc, t1));
      const t2 = carrierEstFor(p, c2, Math.min(dc, t1), Math.max(dc, t1));
      return [S, mkPt(t0, sc), mkPt(t0, t1), mkPt(t2, t1), mkPt(t2, dc), D];
    }
    const t1 = carrierEstFor(p, c1, Math.min(sc, dc), Math.max(sc, dc));
    const t0 = carrierEstFor(p, c0, Math.min(sm, t1), Math.max(sm, t1));
    const t2 = carrierEstFor(p, c2, Math.min(dm, t1), Math.max(dm, t1));
    return [S, mkPt(sm, t0), mkPt(t1, t0), mkPt(t1, t2), mkPt(dm, t2), D];
  };

  /** Flat cost penalty for a bridge whose simulated route cuts a forbidden
   *  zone: legal bridges always win, but when every option intrudes the
   *  cheapest violation is still taken (minimize-intrusion fallback). */
  const ZONE_PENALTY = 100000;

  const classify = () => {
    for (const p of plans) {
      const sb = bandOf.get(p.src.id)!, db = bandOf.get(p.dst.id)!;
      const sr = rowOf.get(p.src.id)!, dr = rowOf.get(p.dst.id)!;
      let sSide: Side, dSide: Side;
      // Prefer the visible flow-axis relationship over merged band identity.
      // Nested containers can make two clearly left-to-right (or top-to-bottom)
      // nodes overlap the same global band even though their facing sides have
      // a useful gap. Classifying that pair as a row transition sends a normal
      // forward edge through a highway + two channels (four bends). Facing
      // ports need only a straight run or one Z carrier (at most two bends).
      const sMid = (mLo(p.src) + mHi(p.src)) / 2;
      const dMid = (mLo(p.dst) + mHi(p.dst)) / 2;
      const forwardGap = mLo(p.dst) - mHi(p.src);
      const backwardGap = mLo(p.src) - mHi(p.dst);
      if (forwardGap >= 0 || dMid > sMid + JETTY) { sSide = FWD; dSide = BWD; }
      else if (backwardGap >= 0 || sMid > dMid + JETTY) { sSide = BWD; dSide = FWD; }
      else if (sb < db) { sSide = FWD; dSide = BWD; }
      else if (sb > db) { sSide = BWD; dSide = FWD; }
      else if (dr === sr + 1) { sSide = CHIS; dSide = CLOS; }
      else if (sr === dr + 1) { sSide = CLOS; dSide = CHIS; }
      else { sSide = FWD; dSide = FWD; }
      p.s.side = sideOverride.get(`${p.ei}:src`) ?? sSide;
      p.d.side = sideOverride.get(`${p.ei}:dst`) ?? dSide;

      const sc = attachCarrier(p.src, p.s.side);
      const dc = attachCarrier(p.dst, p.d.side);
      const forb = forbiddenZones(p.src, p.dst);
      if (sc === dc) { p.chain = [sc]; continue; }

      // Long horizontal edges: prefer a single free-lane Z through one of the
      // interior channels between the two columns (the mockup's straight-run
      // look), falling back to the highway chain when a lane is blocked.
      const A = carriers[sc]!, B = carriers[dc]!;
      if (A.axis === 'main' && B.axis === 'main'
        && ((p.s.side === FWD && p.d.side === BWD) || (p.s.side === BWD && p.d.side === FWD))) {
        const scEst = (cLo(p.src) + cHi(p.src)) / 2;
        const dcEst = (cLo(p.dst) + cHi(p.dst)) / 2;
        const gLo = Math.min(sb, db) + 1, gHi = Math.max(sb, db);
        const cands: number[] = [];
        for (let g = gLo; g <= gHi; g++) cands.push(chanIdx[g]!);
        const midEst = (mLo(p.src) + mHi(p.src) + mLo(p.dst) + mHi(p.dst)) / 4;
        cands.sort((a, b) => {
          const da = Math.abs(carrierEst(carriers[a]!) - midEst);
          const dbb = Math.abs(carrierEst(carriers[b]!) - midEst);
          return da - dbb || a - b;
        });
        let found = -1;
        for (const ci of cands) {
          const c = carriers[ci]!;
          const t = carrierEstFor(p, c, Math.min(scEst, dcEst), Math.max(scEst, dcEst));
          const sm = p.s.side === FWD ? mHi(p.src) : mLo(p.src);
          const dm = p.d.side === BWD ? mLo(p.dst) : mHi(p.dst);
          if (!laneFree(sm, t, scEst, [p.src, p.dst]) || !laneFree(t, dm, dcEst, [p.src, p.dst])) continue;
          // V6 — a lane free of nodes may still cut a zone neither endpoint
          // belongs to; simulate the Z and reject the candidate if it does.
          const sim = [mkPt(sm, scEst), mkPt(t, scEst), mkPt(t, dcEst), mkPt(dm, dcEst)];
          if (forb.length > 0 && polyHitsZones(sim, forb)) continue;
          found = ci;
          break;
        }
        if (found >= 0) { p.chain = [found]; continue; }
      }

      if (A.axis !== B.axis) { p.chain = [sc, dc]; continue; }
      const bridgeAxis = A.axis === 'main' ? 'cross' : 'main';
      const sRef = bridgeAxis === 'cross'
        ? (cLo(p.src) + cHi(p.src)) / 2 : (mLo(p.src) + mHi(p.src)) / 2;
      const dRef = bridgeAxis === 'cross'
        ? (cLo(p.dst) + cHi(p.dst)) / 2 : (mLo(p.dst) + mHi(p.dst)) / 2;
      let best = -1, bestCost = Infinity;
      // Long feedback edges should use the perimeter. An interior highway for
      // a canvas-spanning return edge cuts through every landing in its span.
      const longFeedback = !!ctx.optimize
        && p.s.side === BWD && p.d.side === FWD
        && Math.abs(sb - db) >= 3;
      const runLo = bridgeAxis === 'cross'
        ? Math.min(mLo(p.src), mLo(p.dst)) : Math.min(cLo(p.src), cLo(p.dst));
      const runHi = bridgeAxis === 'cross'
        ? Math.max(mHi(p.src), mHi(p.dst)) : Math.max(cHi(p.src), cHi(p.dst));
      for (const c of carriers) {
        if (c.axis !== bridgeAxis) continue;
        if (longFeedback && c.outer === null) continue;
        const t = carrierEstFor(p, c, runLo, runHi);
        let cost = Math.abs(t - sRef) + Math.abs(t - dRef)
          + (c.outer && !longFeedback ? OUTER_PENALTY : 0);
        // V6 — bridges whose simulated route cuts a forbidden zone only win
        // when no clean bridge exists at all.
        if (forb.length > 0 && polyHitsZones(simChain3(p, A, c, B), forb)) cost += ZONE_PENALTY;
        if (cost < bestCost - 0.5) { bestCost = cost; best = c.index; }
      }
      p.chain = best >= 0 ? [sc, best, dc] : [sc, dc];
    }
  };

  // ── Port groups (V4.1: allocation, not repair) ─────────────────────────────
  let groups = new Map<string, Group>();

  const sideCenter = (node: PlacedNode, side: Side): number => {
    const vert = isVertSide(side);
    return vert ? node.y + node.h / 2 : node.x + node.w / 2;
  };

  const buildGroups = () => {
    groups = new Map();
    const add = (p: EdgePlan, which: 'src' | 'dst') => {
      const node = which === 'src' ? p.src : p.dst;
      const far = which === 'src' ? p.dst : p.src;
      const ep = which === 'src' ? p.s : p.d;
      const key = `${node.id}:${ep.side}`;
      let g = groups.get(key);
      if (!g) { g = { node, side: ep.side, members: [], slide: 0, locked: false }; groups.set(key, g); }
      const vert = isVertSide(ep.side);
      // Fan order: a single-carrier edge heads for the far node, but a
      // multi-carrier edge leaves toward its first junction (e.g. a top
      // corridor) — ordering by the far node then crosses the sibling stubs
      // right at the port. Key on the immediate travel coordinate instead.
      let farKey = vert ? far.y + far.h / 2 : far.x + far.w / 2;
      if (p.chain.length > 1) {
        const neighbor = which === 'src' ? p.chain[1]! : p.chain[p.chain.length - 2]!;
        farKey = carrierEst(carriers[neighbor]!);
      }
      g.members.push({ ei: p.ei, which, key: farKey });
      ep.group = g;
      ep.offset = 0;
    };
    for (const p of plans) { add(p, 'src'); add(p, 'dst'); }
    const byEi = new Map(plans.map((p) => [p.ei, p]));
    for (const g of groups.values()) {
      g.members.sort((a, b) => a.key - b.key || a.ei - b.ei);
      const k = g.members.length;
      g.members.forEach((m, i) => {
        const p = byEi.get(m.ei)!;
        const ep = m.which === 'src' ? p.s : p.d;
        if (ep.group === g) ep.offset = (i - (k - 1) / 2) * PORT_PITCH;
      });
    }
  };

  const portPos = (p: EdgePlan, which: 'src' | 'dst'): number => {
    const ep = which === 'src' ? p.s : p.d;
    const node = which === 'src' ? p.src : p.dst;
    const g = ep.group!;
    const zone = portZone(node.id, ep.side);
    const k = g.members.length;
    const span = (k - 1) * PORT_PITCH;
    let center = sideCenter(node, ep.side) + g.slide;
    if (zone) {
      if (zone.hi - zone.lo >= span) center = Math.max(zone.lo + span / 2, Math.min(zone.hi - span / 2, center));
      else center = (zone.lo + zone.hi) / 2;
    }
    return center + ep.offset;
  };

  const portPt = (p: EdgePlan, which: 'src' | 'dst'): Pt => {
    const ep = which === 'src' ? p.s : p.d;
    const node = which === 'src' ? p.src : p.dst;
    return portPoint(node.id, ep.side, portPos(p, which));
  };

  // ── Capacity overflow: move excess ports to a legal fallback side ─────────
  const applyOverflow = (): boolean => {
    let changed = false;
    for (const g of groups.values()) {
      const zone = portZone(g.node.id, g.side);
      if (!zone) continue;
      const usable = zone.hi - zone.lo;
      const capacity = Math.max(1, Math.floor(usable / PORT_PITCH) + 1);
      if (g.members.length <= capacity) continue;
      const movers = [...g.members].sort((a, b) => b.ei - a.ei).slice(0, g.members.length - capacity);
      const opposite: Record<Side, Side[]> = {
        left: ['right', 'top', 'bottom'], right: ['left', 'top', 'bottom'],
        top: ['bottom', 'left', 'right'], bottom: ['top', 'left', 'right'],
      };
      for (const m of movers) {
        for (const cand of opposite[g.side]) {
          if (portZone(g.node.id, cand)) {
            sideOverride.set(`${m.ei}:${m.which}`, cand);
            changed = true;
            break;
          }
        }
      }
    }
    return changed;
  };

  // ── Member construction ────────────────────────────────────────────────────

  const isMainSide = (side: Side): boolean => side === FWD || side === BWD;

  const portNeed = (side: Side, portAxisVal: number, need: number): [number, number] => {
    if (side === FWD || side === CHIS) return [portAxisVal + need, INF];
    return [-INF, portAxisVal - need];
  };

  /** Landing need at the destination (V4.2 raises this to APPROACH). */
  const LANDING = JETTY;

  const trackPos = new Map<string, number>();

  const estRange = (c: Carrier): [number, number] => {
    if (c.outer === 'lo') return [c.hi - 240, c.hi];
    if (c.outer === 'hi') return [c.lo, c.lo + 240];
    return [c.lo, c.hi];
  };

  /** The (exact if assigned, else estimated) junction range with a neighbor carrier. */
  const junction = (ei: number, c: Carrier): [number, number] => {
    const t = trackPos.get(`${ei}:${c.index}`);
    if (t !== undefined) return [t, t];
    return estRange(c);
  };

  const buildMembers = (axis: 'main' | 'cross'): Member[] => {
    const members: Member[] = [];
    for (const p of plans) {
      if (p.straight) continue;
      const S = portPt(p, 'src'), D = portPt(p, 'dst');
      const spm = ptMain(S), spc = ptCross(S), dpm = ptMain(D), dpc = ptCross(D);
      const sAxisVal = (side: Side) => (isMainSide(side) ? spm : spc);
      const dAxisVal = (side: Side) => (isMainSide(side) ? dpm : dpc);
      const chain = p.chain;
      const carAt = (i: number) => carriers[chain[i]!]!;

      // Track-order keys: a segment travelling toward increasing axis values
      // sorts by far endpoint descending; reversed otherwise. This keeps the
      // stubs and landing runs of neighboring tracks from re-crossing (and
      // re-touching) each other inside a carrier.
      const dirSign = (side: Side) => (side === FWD || side === CHIS ? -1 : 1);

      if (chain.length === 1) {
        const c = carAt(0);
        if (c.axis !== axis) continue;
        const sWin = portNeed(p.s.side, sAxisVal(p.s.side), JETTY);
        const dWin = portNeed(p.d.side, dAxisVal(p.d.side), LANDING);
        const sAlong = c.axis === 'main' ? spc : spm;
        const dAlong = c.axis === 'main' ? dpc : dpm;
        let orderKey: number;
        if (p.s.side === p.d.side) {
          // U: nest by span; inner (shorter) tracks sit closer to the nodes.
          const span = Math.abs(dAlong - sAlong);
          orderKey = p.s.side === FWD || p.s.side === CHIS ? span : -span;
        } else {
          orderKey = dirSign(p.s.side) * dAlong;
        }
        const lo1 = Math.min(sAlong, dAlong), hi1 = Math.max(sAlong, dAlong);
        const [wLo1, wHi1] = zoneFreeWin(
          p, c, Math.max(sWin[0], dWin[0]), Math.min(sWin[1], dWin[1]), lo1, hi1,
        );
        members.push({
          ei: p.ei, carrier: c.index,
          winLo: wLo1, winHi: wHi1,
          lo: lo1, hi: hi1,
          orderKey,
        });
        continue;
      }

      const c0 = carAt(0);
      const cN = carAt(chain.length - 1);
      const mid = chain.length === 3 ? carAt(1) : null;
      if (c0.axis === axis) {
        const win = portNeed(p.s.side, sAxisVal(p.s.side), JETTY);
        const sAlong = c0.axis === 'main' ? spc : spm;
        const [jLo, jHi] = junction(p.ei, mid ?? cN);
        const lo = Math.min(sAlong, jLo), hi = Math.max(sAlong, jHi);
        const [wLo, wHi] = zoneFreeWin(p, c0, win[0], win[1], lo, hi);
        members.push({
          ei: p.ei, carrier: c0.index,
          winLo: wLo, winHi: wHi,
          lo, hi,
          orderKey: dirSign(p.s.side) * (jLo + jHi) / 2,
        });
      }
      if (cN.axis === axis) {
        const win = portNeed(p.d.side, dAxisVal(p.d.side), LANDING);
        const dAlong = cN.axis === 'main' ? dpc : dpm;
        const [jLo, jHi] = junction(p.ei, mid ?? c0);
        const lo = Math.min(dAlong, jLo), hi = Math.max(dAlong, jHi);
        const [wLo, wHi] = zoneFreeWin(p, cN, win[0], win[1], lo, hi);
        members.push({
          ei: p.ei, carrier: cN.index,
          winLo: wLo, winHi: wHi,
          lo, hi,
          // The landing leg approaches the port against its side direction.
          orderKey: -dirSign(p.d.side) * dAlong,
        });
      }
      if (mid && mid.axis === axis) {
        const [aLo, aHi] = junction(p.ei, c0);
        const [bLo, bHi] = junction(p.ei, cN);
        const lo = Math.min(aLo, bLo), hi = Math.max(aHi, bHi);
        const [wLo, wHi] = zoneFreeWin(p, mid, -INF, INF, lo, hi);
        members.push({
          ei: p.ei, carrier: mid.index,
          winLo: wLo, winHi: wHi,
          lo, hi,
          orderKey: mid.axis === 'main' ? (spm + dpm) / 2 : (spc + dpc) / 2,
        });
      }
    }
    return members;
  };

  // ── V2: left-edge track packing + symmetric centered positions ────────────

  interface Track { members: Member[]; winLo: number; winHi: number; lastHi: number; orderKey: number; minEi: number; span: number; }

  const packCarrier = (ms: Member[]): Track[] => {
    const sorted = [...ms].sort((a, b) => a.lo - b.lo || (b.hi - b.lo) - (a.hi - a.lo) || a.ei - b.ei);
    const tracks: Track[] = [];
    for (const m of sorted) {
      let placed = false;
      for (const t of tracks) {
        const wLo = Math.max(t.winLo, m.winLo), wHi = Math.min(t.winHi, m.winHi);
        if (m.lo >= t.lastHi + TRACK_CLEAR && wLo <= wHi) {
          t.members.push(m);
          t.winLo = wLo; t.winHi = wHi;
          t.lastHi = Math.max(t.lastHi, m.hi);
          t.minEi = Math.min(t.minEi, m.ei);
          t.span = Math.max(t.span, m.hi - m.lo);
          placed = true;
          break;
        }
      }
      if (!placed) {
        tracks.push({ members: [m], winLo: m.winLo, winHi: m.winHi, lastHi: m.hi, orderKey: 0, minEi: m.ei, span: m.hi - m.lo });
      }
    }
    for (const t of tracks) {
      t.orderKey = t.members.reduce((s, m) => s + m.orderKey, 0) / t.members.length;
    }
    return tracks;
  };

  const carrierDebug: CarrierDebug[] = [];
  interface AssignedTrack { members: Member[]; pos: number; }
  interface CarrierAssignment { carrier: number; tracks: AssignedTrack[]; }
  const carrierAssignments: CarrierAssignment[] = [];

  const assignCarrier = (c: Carrier, ms: Member[]) => {
    if (ms.length === 0) return;
    const tracks = packCarrier(ms);
    const n = tracks.length;
    let positions: number[];
    if (c.outer === 'lo') {
      tracks.sort((a, b) => a.span - b.span || a.minEi - b.minEi);
      const base = Math.min(...tracks.map((t) => t.winHi));
      positions = tracks.map((_, i) => base - i * TRACK_PITCH);
    } else if (c.outer === 'hi') {
      tracks.sort((a, b) => a.span - b.span || a.minEi - b.minEi);
      const base = Math.max(...tracks.map((t) => t.winLo));
      positions = tracks.map((_, i) => base + i * TRACK_PITCH);
    } else {
      tracks.sort((a, b) => a.orderKey - b.orderKey || a.minEi - b.minEi);
      let comLo = -INF, comHi = INF;
      for (const t of tracks) { comLo = Math.max(comLo, t.winLo); comHi = Math.min(comHi, t.winHi); }
      if (comLo <= comHi && (n - 1) * TRACK_PITCH > comHi - comLo) {
        // Common window too tight for full pitch (pre-V3 growth): distribute
        // evenly — separation degrades but never to overlap.
        const pitch = n > 1 ? (comHi - comLo) / (n - 1) : 0;
        positions = tracks.map((_, i) => comLo + i * pitch);
      } else {
        const center = comLo <= comHi ? (comLo + comHi) / 2 : (c.winLo + c.winHi) / 2;
        positions = tracks.map((_, i) => center + (i - (n - 1) / 2) * TRACK_PITCH);
        for (let i = 0; i < n; i++) {
          positions[i] = Math.max(tracks[i]!.winLo, Math.min(tracks[i]!.winHi, positions[i]!));
        }
        for (let i = 1; i < n; i++) {
          if (positions[i]! < positions[i - 1]! + TRACK_PITCH) {
            positions[i] = Math.min(tracks[i]!.winHi, positions[i - 1]! + TRACK_PITCH);
          }
        }
        for (let i = n - 2; i >= 0; i--) {
          if (positions[i]! > positions[i + 1]! - TRACK_PITCH) {
            positions[i] = Math.max(tracks[i]!.winLo, positions[i + 1]! - TRACK_PITCH);
          }
        }
        // Never let two tracks coincide, even when windows conflict.
        for (let i = 1; i < n; i++) {
          if (positions[i]! < positions[i - 1]! + 2) positions[i] = positions[i - 1]! + 2;
        }
      }
    }
    for (let i = 0; i < n; i++) {
      for (const m of tracks[i]!.members) trackPos.set(`${m.ei}:${c.index}`, positions[i]!);
    }
    carrierAssignments.push({
      carrier: c.index,
      tracks: tracks.map((t, i) => ({ members: t.members, pos: positions[i]! })),
    });
    if (typeof globalThis !== "undefined" && (globalThis as Record<string, unknown>).CH_DEBUG) {
      for (let i = 0; i < n; i++) {
        const t = tracks[i]!;
        console.log(`  carrier#${c.index} track@${Math.round(positions[i]! * 10) / 10} win[${Math.round(t.winLo)},${Math.round(t.winHi)}] members ${t.members.map((m) => `${m.ei}[${Math.round(m.lo)},${Math.round(m.hi)}]`).join(' ')}`);
      }
    }
    {
      let comLo = -INF, comHi = INF;
      for (const t of tracks) { comLo = Math.max(comLo, t.winLo); comHi = Math.min(comHi, t.winHi); }
      carrierDebug.push({
        axis: c.axis, outer: c.outer !== null,
        center: c.outer !== null ? 0 : (comLo <= comHi ? (comLo + comHi) / 2 : (c.winLo + c.winHi) / 2),
        tracks: positions,
      });
    }
  };

  // ── V3.1: channel/highway capacity → gap growth ────────────────────────────
  //    Required window per interior carrier = (trackCount − 1) × TRACK_PITCH
  //    inside the common member window (which already encodes JETTY, the
  //    landing need and BORDER_KEEPOUT). Any deficit widens the gap: everything
  //    beyond it shifts, zones spanning it stretch (zone-sizing preserved).
  interface GrowthOp { axis: 'main' | 'cross'; t: number; delta: number; }

  const computeGrowth = (): GrowthOp[] => {
    const ops: GrowthOp[] = [];
    const all = [...buildMembers('cross'), ...buildMembers('main')];
    const perCarrier = new Map<number, Member[]>();
    for (const m of all) {
      if (!perCarrier.has(m.carrier)) perCarrier.set(m.carrier, []);
      perCarrier.get(m.carrier)!.push(m);
    }
    for (const [ci, ms] of [...perCarrier.entries()].sort((a, b) => a[0] - b[0])) {
      const c = carriers[ci]!;
      if (c.outer !== null) continue;
      const tracks = packCarrier(ms);
      let comLo = -INF, comHi = INF;
      for (const t of tracks) { comLo = Math.max(comLo, t.winLo); comHi = Math.min(comHi, t.winHi); }
      const deficit = (tracks.length - 1) * TRACK_PITCH - (comHi - comLo);
      if (deficit > 0.5) {
        const t = c.winLo <= c.winHi ? (c.winLo + c.winHi) / 2 : (c.lo + c.hi) / 2;
        ops.push({ axis: c.axis, t, delta: deficit + 4 });
      }
    }
    return ops;
  };

  const applyGrowth = (ops: GrowthOp[]) => {
    for (const axis of ['main', 'cross'] as const) {
      const axisOps = ops.filter((o) => o.axis === axis);
      if (axisOps.length === 0) continue;
      const shiftAt = (v: number) => axisOps.reduce((s, o) => s + (o.t < v ? o.delta : 0), 0);
      const lof = axis === 'main' ? mLo : cLo;
      const hif = axis === 'main' ? mHi : cHi;
      const setLo = axis === 'main' ? setMLo : setCLo;
      const setHi = axis === 'main' ? setMHi : setCHi;
      for (const n of nodes) {
        const d = shiftAt(lof(n));
        if (d > 0) { const size = hif(n) - lof(n); setLo(n, lof(n) + d); setHi(n, lof(n) + size); }
      }
      for (const z of zones) {
        const dLo = shiftAt(lof(z));
        const dHi = shiftAt(hif(z));
        const lo = lof(z) + dLo, hi = hif(z) + dHi;
        setLo(z, lo);
        setHi(z, hi);
      }
    }
  };

  // ── V3.2: port demand → node-side capacity ─────────────────────────────────
  //    A side needing k ports requires (k − 1) × PORT_PITCH of usable port
  //    zone; if the side is too short, the node grows along the cross axis
  //    (min sizes become floors). Scaled zones (hexagon band) converge via a
  //    measured growth factor. Free space is bounded by neighbors (12px) and
  //    the containing zones' padding above; overflow expands zones downward.
  const growNodeForPorts = (node: PlacedNode, side: Side, needed: number): boolean => {
    let grew = false;
    for (let iter = 0; iter < 3; iter++) {
      const zone = portZone(node.id, side);
      if (!zone) return grew;
      const usable = zone.hi - zone.lo;
      let deficit = needed - usable;
      if (deficit <= 0.5) return grew;
      // Estimate the zone-growth scale by probing.
      const before = usable;
      const grow = (delta: number) => {
        // Free space upward is limited by main-overlapping neighbors and the
        // containing zones' label padding; downward expansion is unlimited
        // (containing zones stretch to keep their bottom padding).
        let freeLo = Infinity;
        for (const z of zones) {
          if (mLo(node) >= mLo(z) && mHi(node) <= mHi(z) && cLo(node) >= cLo(z) && cHi(node) <= cHi(z)) {
            freeLo = Math.min(freeLo, cLo(node) - (cLo(z) + zonePadCLo));
          }
        }
        for (const o of nodes) {
          if (o === node) continue;
          if (mLo(o) < mHi(node) && mLo(node) < mHi(o)) {
            if (cHi(o) <= cLo(node)) freeLo = Math.min(freeLo, cLo(node) - cHi(o) - 12);
            }
        }
        if (!Number.isFinite(freeLo)) freeLo = delta / 2;
        const dLo = Math.max(0, Math.min(delta / 2, freeLo));
        const dHi = delta - dLo;
        setCLo(node, cLo(node) - dLo);
        setCHi(node, cHi(node) + dHi);
        // Keep containing zones' bottom padding.
        for (const z of [...zones].sort((a, b) => a.w * a.h - b.w * b.h)) {
          if (mLo(node) >= mLo(z) && mHi(node) <= mHi(z) && cLo(node) >= cLo(z) - 0.01) {
            if (cHi(node) + zonePadCHi > cHi(z)) setCHi(z, cHi(node) + zonePadCHi);
            if (cLo(node) - 8 < cLo(z)) setCLo(z, cLo(node) - 8);
          }
        }
      };
      grow(deficit);
      const after = portZone(node.id, side);
      const gained = after ? (after.hi - after.lo) - before : 0;
      grew = grew || gained > 0.1;
      if (gained <= 0.1) return grew; // fixed-size zone: overflow handles it
      const scale = gained / deficit;
      deficit = needed - (before + gained);
      if (deficit > 0.5 && scale > 0.05) grow(deficit / Math.max(scale, 0.25));
      const final = portZone(node.id, side);
      if (final && final.hi - final.lo >= needed - 0.5) return true;
    }
    return grew;
  };

  const applyPortGrowth = (): boolean => {
    let changed = false;
    for (const key of [...groups.keys()].sort()) {
      const g = groups.get(key)!;
      // Only the cross axis grows (main sizes are the column grid's domain).
      if (isVertSide(g.side) !== LR) continue;
      const zone = portZone(g.node.id, g.side);
      if (!zone) continue;
      const needed = (g.members.length - 1) * PORT_PITCH;
      if (needed <= zone.hi - zone.lo) continue;
      if (growNodeForPorts(g.node, g.side, needed)) changed = true;
    }
    return changed;
  };

  // ── V3.3: straightness alignment (Brandes–Köpf-lite) ───────────────────────
  //    Walk edges in declaration order; when the two ports of a one-carrier Z
  //    could align by shifting an endpoint node ≤ 24px along the cross axis
  //    without violating committed alignments, the 16px node-spacing minimum
  //    or zone padding, shift it and commit both nodes.
  const committed = new Set<PlacedNode>();
  const degree = new Map<string, number>();
  for (const p of plans) {
    degree.set(p.src.id, (degree.get(p.src.id) ?? 0) + 1);
    degree.set(p.dst.id, (degree.get(p.dst.id) ?? 0) + 1);
  }

  const isContained = (node: PlacedNode): boolean => zones.some((z) =>
    mLo(node) >= mLo(z) - 0.01 && mHi(node) <= mHi(z) + 0.01
    && cLo(node) >= cLo(z) - 0.01 && cHi(node) <= cHi(z) + 0.01);

  // A node with a single connection should meet its neighbour's center so the
  // edge runs straight — move the object, not the line. Uncontained leaves may
  // travel far; contained ones get a generous but zone-bounded allowance
  // (tryShiftNode still enforces zone padding and node separation).
  const straightShiftLimit = (node: PlacedNode): number => {
    if (!ctx.optimize || degree.get(node.id) !== 1) return 24;
    return isContained(node) ? 64 : 160;
  };

  const tryShiftNode = (node: PlacedNode, d: number): boolean => {
    // Fast mode keeps the historical cosmetic nudge. Tidy may make a larger
    // cross-axis move when the complete collision/zone check below proves it
    // legal. This is especially useful for uncontained leaf nodes (people and
    // external systems), which otherwise sit on a row chosen independently of
    // their sole neighbour and turn an avoidable direct edge into a Z route.
    const maxShift = straightShiftLimit(node);
    if (committed.has(node) || Math.abs(d) > maxShift + 0.01) return false;
    const newLo = cLo(node) + d, newHi = cHi(node) + d;
    for (const o of nodes) {
      if (o === node) continue;
      if (mLo(o) < mHi(node) && mLo(node) < mHi(o)) {
        // Cross-axis separation of at least 16px must survive the shift.
        if (!(newHi + 16 <= cLo(o) || cHi(o) + 16 <= newLo)) return false;
      }
    }
    for (const z of zones) {
      const inside = mLo(node) >= mLo(z) && mHi(node) <= mHi(z) && cLo(node) >= cLo(z) - 0.01 && cHi(node) <= cHi(z) + 0.01;
      if (inside) {
        if (newLo < cLo(z) + zonePadCLo - 0.01 || newHi > cHi(z) - zonePadCHi + 0.01) return false;
      } else {
        // Never shift into a foreign zone.
        const overlaps = mLo(node) < mHi(z) && mLo(z) < mHi(node) && newLo < cHi(z) + 8 && cLo(z) - 8 < newHi;
        const overlappedBefore = mLo(node) < mHi(z) && mLo(z) < mHi(node) && cLo(node) < cHi(z) + 8 && cLo(z) - 8 < cHi(node);
        if (overlaps && !overlappedBefore) return false;
      }
    }
    setCLo(node, newLo);
    setCHi(node, newHi);
    return true;
  };

  const alignStraight = () => {
    for (const p of plans) {
      if (p.chain.length !== 1) continue;
      if (p.s.side === p.d.side) continue;
      const c = carriers[p.chain[0]!]!;
      if (c.axis !== 'main') continue; // vertical pairs straighten via port slides
      const S = portPt(p, 'src'), D = portPt(p, 'dst');
      const d = ptCross(S) - ptCross(D);
      if (Math.abs(d) < 0.25) { committed.add(p.src); committed.add(p.dst); continue; }
      if (Math.abs(d) > Math.max(straightShiftLimit(p.src), straightShiftLimit(p.dst))) continue;
      const sb = bandOf.get(p.src.id)!, db = bandOf.get(p.dst.id)!;
      if (Math.abs(sb - db) > 1 && !laneFree(ptMain(S), ptMain(D), ptCross(S), [p.src, p.dst])) continue;
      // V6 — a straightened lane must not cut a zone foreign to both endpoints
      // (the lane lands at the stationary node's cross coordinate).
      const forb = forbiddenZones(p.src, p.dst);
      const zoneClearAt = (cross: number): boolean =>
        !polyHitsZones([mkPt(ptMain(S), cross), mkPt(ptMain(D), cross)], forb);
      if ((zoneClearAt(ptCross(S)) && tryShiftNode(p.dst, d))
        || (zoneClearAt(ptCross(D)) && tryShiftNode(p.src, -d))) {
        committed.add(p.src);
        committed.add(p.dst);
      }
    }
  };

  // ── Straight snap (Z whose jog ≤ SNAP_TOL) ─────────────────────────────────

  const trySlideGroup = (g: Group, delta: number): boolean => {
    if (Math.abs(delta) < 0.01) return true;
    if (g.locked) return false;
    const zone = portZone(g.node.id, g.side);
    if (!zone) return false;
    const k = g.members.length;
    const span = (k - 1) * PORT_PITCH;
    const center = sideCenter(g.node, g.side) + g.slide + delta;
    if (center - span / 2 < zone.lo || center + span / 2 > zone.hi) return false;
    g.slide += delta;
    return true;
  };

  const markLocked = (p: EdgePlan) => {
    p.s.group!.locked = true;
    p.d.group!.locked = true;
  };

  const snapStraight = () => {
    for (const p of plans) {
      if (p.chain.length !== 1) continue;
      if (p.s.side === p.d.side) continue;
      const c = carriers[p.chain[0]!]!;
      const S = portPt(p, 'src'), D = portPt(p, 'dst');
      const jog = c.axis === 'main' ? ptCross(D) - ptCross(S) : ptMain(D) - ptMain(S);
      const sb = bandOf.get(p.src.id)!, db = bandOf.get(p.dst.id)!;
      const isLong = c.axis === 'main' && Math.abs(sb - db) > 1;
      const forb = forbiddenZones(p.src, p.dst);
      const laneOk = (t: number): boolean => {
        // V6 — even a short straight lane may not cut a foreign zone.
        const lane = c.axis === 'main'
          ? [mkPt(ptMain(S), t), mkPt(ptMain(D), t)]
          : [mkPt(t, ptCross(S)), mkPt(t, ptCross(D))];
        if (forb.length > 0 && polyHitsZones(lane, forb)) return false;
        if (!isLong) return true;
        return laneFree(ptMain(S), ptMain(D), t, [p.src, p.dst]);
      };
      if (Math.abs(jog) < 0.25) {
        if (laneOk(c.axis === 'main' ? ptCross(S) : ptMain(S))) { p.straight = true; markLocked(p); }
        continue;
      }
      // Tidy may spend more of the node side's legal port range to remove a
      // complete Z route. This is coordinate alignment, not a node move: the
      // group slide is accepted only when every port remains inside the
      // shape-specific port zone and a long straight lane stays unobstructed.
      // Slide preference: a lone arrow should stay anchored at its side's
      // center, so slide the group where the move is invisible first — a
      // multi-port fan, or a shape whose legal band is off the side center
      // anyway (person figure, storage fold) — and only then a lone centered
      // attachment.
      const slideCost = (g: Group): number => {
        if (g.members.length > 1) return 0;
        const zone = portZone(g.node.id, g.side);
        if (!zone) return 1;
        return Math.abs((zone.lo + zone.hi) / 2 - sideCenter(g.node, g.side)) > 6 ? 0 : 1;
      };
      const snapLimit = ctx.optimize ? 24 : SNAP_TOL;
      if (Math.abs(jog) <= snapLimit) {
        // Sliding dst lands the lane at S's coordinate; sliding src at D's.
        const trySnap = (which: 'src' | 'dst'): boolean => {
          const at = which === 'dst' ? S : D;
          if (!laneOk(c.axis === 'main' ? ptCross(at) : ptMain(at))) return false;
          return which === 'dst' ? trySlideGroup(p.d.group!, -jog) : trySlideGroup(p.s.group!, jog);
        };
        const order: Array<'src' | 'dst'> = slideCost(p.s.group!) < slideCost(p.d.group!)
          ? ['src', 'dst'] : ['dst', 'src'];
        if (trySnap(order[0]!) || trySnap(order[1]!)) {
          p.straight = true;
          markLocked(p);
          continue;
        }
      }
      // Jogs in (0.25, 4) violate the no-tiny-segment rule; widen to ≥ 4.
      if (Math.abs(jog) < 4) {
        const widen = (4 - Math.abs(jog)) * Math.sign(jog);
        if (!trySlideGroup(p.d.group!, widen)) trySlideGroup(p.s.group!, -widen);
      }
    }
  };

  // ── Plan pipeline ──────────────────────────────────────────────────────────
  alignColumns();
  for (let iter = 0; iter < 4; iter++) {
    rebuildCarriers();
    classify();
    buildGroups();
    const grew = applyPortGrowth();   // V3.2
    const moved = applyOverflow();
    if (!grew && !moved) break;
  }

  // V3.1 — grow gaps until every carrier fits its tracks at full pitch.
  for (let iter = 0; iter < 4; iter++) {
    const ops = computeGrowth();
    if (ops.length === 0) break;
    applyGrowth(ops);
    rebuildCarriers();
    classify();
    buildGroups();
  }

  // V3.3 — straighten near-aligned pairs by shifting endpoint nodes, then
  // re-derive carriers/chains on the final geometry. Port groups are only
  // rebuilt when a side flipped (offsets must stay stable for the committed
  // alignments).
  alignStraight();
  rebuildCarriers();
  classify();
  if (plans.some((p) => p.s.group!.side !== p.s.side || p.d.group!.side !== p.d.side)) {
    buildGroups();
  }

  snapStraight();

  if (DBG) {
    console.log('bands', JSON.stringify(bands.map((b) => [Math.round(b.lo), Math.round(b.hi)])));
    console.log('rows', JSON.stringify(rows.map((b) => [Math.round(b.lo), Math.round(b.hi)])));
    for (const c of carriers) {
      console.log(`carrier#${c.index} ${c.axis} ${c.outer ?? 'int'} [${Math.round(c.lo)},${Math.round(c.hi)}] win [${Math.round(c.winLo)},${Math.round(c.winHi)}]`);
    }
    for (const p of plans) {
      console.log(`${p.edge.from}->${p.edge.to} band ${bandOf.get(p.src.id)}->${bandOf.get(p.dst.id)} row ${rowOf.get(p.src.id)}->${rowOf.get(p.dst.id)} sides ${p.s.side}->${p.d.side} chain [${p.chain}] ${p.straight ? 'STRAIGHT' : ''}`);
    }
  }

  // ── Track assignment: highways first, then channels (exact junctions) ─────
  const byCarrier = (ms: Member[]) => {
    const map = new Map<number, Member[]>();
    for (const m of ms) {
      if (!map.has(m.carrier)) map.set(m.carrier, []);
      map.get(m.carrier)!.push(m);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  };
  for (const [ci, ms] of byCarrier(buildMembers('cross'))) assignCarrier(carriers[ci]!, ms);
  for (const [ci, ms] of byCarrier(buildMembers('main'))) assignCarrier(carriers[ci]!, ms);

  // ── Emission ───────────────────────────────────────────────────────────────
  const emitRoutes = (): PlannedRoute[] => {
    const routes: PlannedRoute[] = [];
    for (const p of plans) {
    const S = portPt(p, 'src'), D = portPt(p, 'dst');
    let pts: Pt[];
    if (p.straight) {
      pts = [S, D];
    } else if (p.chain.length === 1) {
      const c = carriers[p.chain[0]!]!;
      const t = trackPos.get(`${p.ei}:${c.index}`) ?? carrierEst(c);
      pts = c.axis === 'main'
        ? [S, mkPt(t, ptCross(S)), mkPt(t, ptCross(D)), D]
        : [S, mkPt(ptMain(S), t), mkPt(ptMain(D), t), D];
    } else if (p.chain.length === 2) {
      const c0 = carriers[p.chain[0]!]!, c1 = carriers[p.chain[1]!]!;
      const t0 = trackPos.get(`${p.ei}:${c0.index}`) ?? carrierEst(c0);
      const t1 = trackPos.get(`${p.ei}:${c1.index}`) ?? carrierEst(c1);
      pts = c0.axis === 'main'
        ? [S, mkPt(t0, ptCross(S)), mkPt(t0, t1), mkPt(ptMain(D), t1), D]
        : [S, mkPt(ptMain(S), t0), mkPt(t1, t0), mkPt(t1, ptCross(D)), D];
    } else {
      const c0 = carriers[p.chain[0]!]!, c1 = carriers[p.chain[1]!]!, c2 = carriers[p.chain[2]!]!;
      const t0 = trackPos.get(`${p.ei}:${c0.index}`) ?? carrierEst(c0);
      const t1 = trackPos.get(`${p.ei}:${c1.index}`) ?? carrierEst(c1);
      const t2 = trackPos.get(`${p.ei}:${c2.index}`) ?? carrierEst(c2);
      pts = c0.axis === 'main'
        ? [S, mkPt(t0, ptCross(S)), mkPt(t0, t1), mkPt(t2, t1), mkPt(t2, ptCross(D)), D]
        : [S, mkPt(ptMain(S), t0), mkPt(t1, t0), mkPt(t1, t2), mkPt(ptMain(D), t2), D];
    }
      routes.push({ edge: p.edge, index: p.ei, points: collapseRoute(pts) });
    }
    return routes;
  };

  let routes = emitRoutes();

  // V6 — zone geometry is final here; freeze each edge's forbidden set once.
  const forbByEi = new Map<number, ZoneRect[]>(
    plans.map((p) => [p.ei, forbiddenZones(p.src, p.dst)]),
  );

  interface ConflictScore { nodeHits: number; zoneHits: number; overlaps: number; fanCrossings: number; parallelHugs: number; crossings: number; bends: number; length: number; }
  const conflictScore = (candidateRoutes: PlannedRoute[]): ConflictScore => {
    interface Seg { edge: number; vert: boolean; track: number; lo: number; hi: number; }
    const segs: Seg[] = [];
    let bends = 0, length = 0;
    for (const r of candidateRoutes) {
      bends += Math.max(0, r.points.length - 2);
      for (let i = 0; i < r.points.length - 1; i++) {
        const a = r.points[i]!, b = r.points[i + 1]!;
        length += Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
        const vert = Math.abs(a.x - b.x) < 0.25;
        segs.push({
          edge: r.index, vert, track: vert ? a.x : a.y,
          lo: vert ? Math.min(a.y, b.y) : Math.min(a.x, b.x),
          hi: vert ? Math.max(a.y, b.y) : Math.max(a.x, b.x),
        });
      }
    }
    let nodeHits = 0, zoneHits = 0, overlaps = 0, fanCrossings = 0, parallelHugs = 0, crossings = 0;
    // Edge endpoint ids, to classify a crossing as a fan crossing (I8) when the
    // two edges share a node. Fan crossings are invariant-tier: W3 may trade a
    // parallel hug for a plain crossing, never for a fan crossing.
    const endsOf = new Map<number, [string, string]>(plans.map((p) => [p.ei, [p.edge.from, p.edge.to]]));
    const shareNode = (ea: number, eb: number): boolean => {
      const A = endsOf.get(ea), B = endsOf.get(eb);
      if (!A || !B) return false;
      return A[0] === B[0] || A[0] === B[1] || A[1] === B[0] || A[1] === B[1];
    };
    for (const r of candidateRoutes) {
      const forb = forbByEi.get(r.index) ?? [];
      for (let i = 0; i < r.points.length - 1; i++) {
        const a = r.points[i]!, b = r.points[i + 1]!;
        const loX = Math.min(a.x, b.x), hiX = Math.max(a.x, b.x);
        const loY = Math.min(a.y, b.y), hiY = Math.max(a.y, b.y);
        for (const n of nodes) {
          if (n.id === r.edge.from || n.id === r.edge.to) continue;
          if (hiX > n.x + 0.5 && loX < n.x + n.w - 0.5
            && hiY > n.y + 0.5 && loY < n.y + n.h - 0.5) nodeHits++;
        }
        for (const z of forb) if (segHitsZone(a, b, z)) zoneHits++;
      }
    }
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        const a = segs[i]!, b = segs[j]!;
        if (a.edge === b.edge) continue;
        if (a.vert === b.vert) {
          if (Math.abs(a.track - b.track) < 0.25
            && Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo) > 0.5) overlaps++;
          // W3 — cross-carrier parallel hug: two lanes from different edges
          // (often different carriers) running collinear within TRACK_CLEAR
          // for a long stretch read as a rendering error. Ranked above
          // crossings (one such pair >> one crossing) but below overlaps.
          else if (Math.abs(a.track - b.track) > 0.25 && Math.abs(a.track - b.track) < TRACK_CLEAR
            && Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo) > 8) parallelHugs++;
        } else {
          const v = a.vert ? a : b, h = a.vert ? b : a;
          if (h.track > v.lo + 0.5 && h.track < v.hi - 0.5
            && v.track > h.lo + 0.5 && v.track < h.hi - 0.5) {
            if (shareNode(a.edge, b.edge)) fanCrossings++;
            else crossings++;
          }
        }
      }
    }
    return { nodeHits, zoneHits, overlaps, fanCrossings, parallelHugs, crossings, bends, length };
  };
  const betterConflict = (a: ConflictScore, b: ConflictScore): boolean =>
    a.nodeHits < b.nodeHits
    || (a.nodeHits === b.nodeHits && (a.zoneHits < b.zoneHits
      || (a.zoneHits === b.zoneHits && (a.overlaps < b.overlaps
        || (a.overlaps === b.overlaps && (a.fanCrossings < b.fanCrossings
          || (a.fanCrossings === b.fanCrossings && (a.parallelHugs < b.parallelHugs
            || (a.parallelHugs === b.parallelHugs && (a.crossings < b.crossings
              || (a.crossings === b.crossings && (a.bends < b.bends
                || (a.bends === b.bends && a.length < b.length)))))))))))));

  if (ctx.optimize) {
    let best = conflictScore(routes);
    // Exhaustive pair swaps within each carrier use the final routed geometry,
    // fixing track inversions that local interval/order heuristics cannot see.
    for (let pass = 0; pass < 6; pass++) {
      let improved = false;
      for (const assignment of carrierAssignments) {
        const tracks = assignment.tracks;
        for (let i = 0; i < tracks.length - 1; i++) {
          for (let j = i + 1; j < tracks.length; j++) {
            const a = tracks[i]!, b = tracks[j]!;
            const aFits = a.members.every((m) => b.pos >= m.winLo - 0.01 && b.pos <= m.winHi + 0.01);
            const bFits = b.members.every((m) => a.pos >= m.winLo - 0.01 && a.pos <= m.winHi + 0.01);
            if (!aFits || !bFits) continue;
            const ap = a.pos; a.pos = b.pos; b.pos = ap;
            for (const m of a.members) trackPos.set(`${m.ei}:${assignment.carrier}`, a.pos);
            for (const m of b.members) trackPos.set(`${m.ei}:${assignment.carrier}`, b.pos);
            const candidateRoutes = emitRoutes();
            const score = conflictScore(candidateRoutes);
            if (betterConflict(score, best)) {
              routes = candidateRoutes; best = score; improved = true;
            } else {
              const undo = a.pos; a.pos = b.pos; b.pos = undo;
              for (const m of a.members) trackPos.set(`${m.ei}:${assignment.carrier}`, a.pos);
              for (const m of b.members) trackPos.set(`${m.ei}:${assignment.carrier}`, b.pos);
            }
          }
        }
      }
      if (!improved) break;
    }

    const planByEdge = new Map(plans.map((p) => [p.ei, p]));
    for (let pass = 0; pass < 6; pass++) {
      let improved = false;
      for (const g of groups.values()) {
        if (g.members.length < 2) continue;
        for (let i = 0; i < g.members.length - 1; i++) {
          for (let j = i + 1; j < g.members.length; j++) {
            const a = g.members[i]!, b = g.members[j]!;
            const pa = planByEdge.get(a.ei)!, pb = planByEdge.get(b.ei)!;
            const ea = a.which === 'src' ? pa.s : pa.d;
            const eb = b.which === 'src' ? pb.s : pb.d;
            // Straight routes used to freeze their complete port group, hiding
            // globally useful permutations. Temporarily unsnap only the two
            // affected routes; collapseRoute makes either route straight again
            // when the swapped geometry is actually aligned.
            const paStraight = pa.straight, pbStraight = pb.straight;
            pa.straight = false;
            pb.straight = false;
            const ao = ea.offset; ea.offset = eb.offset; eb.offset = ao;
            const candidateRoutes = emitRoutes();
            const score = conflictScore(candidateRoutes);
            if (betterConflict(score, best)) {
              routes = candidateRoutes; best = score; improved = true;
            } else {
              const undo = ea.offset; ea.offset = eb.offset; eb.offset = undo;
              pa.straight = paStraight;
              pb.straight = pbStraight;
            }
          }
        }
      }
      if (!improved) break;
    }

    // Pair descent cannot cross a local optimum that requires two or more
    // coordinated moves. Exhaustively enumerate every complete permutation
    // for tractable carrier and port groups. Seven members means 7! = 5,040
    // exact final-geometry evaluations; larger groups retain pair descent.
    let permutationBudget = Number.MAX_SAFE_INTEGER;
    const eachPermutation = (n: number, visit: (order: number[]) => void) => {
      const order: number[] = [], used = Array<boolean>(n).fill(false);
      const walk = () => {
        if (permutationBudget <= 0) return;
        if (order.length === n) { permutationBudget--; visit(order); return; }
        for (let i = 0; i < n; i++) {
          if (used[i]) continue;
          used[i] = true; order.push(i); walk(); order.pop(); used[i] = false;
          if (permutationBudget <= 0) return;
        }
      };
      walk();
    };

    for (const assignment of carrierAssignments) {
      const tracks = assignment.tracks;
      if (tracks.length < 3 || tracks.length > 7) continue;
      const positions = tracks.map((t) => t.pos);
      let groupBest = best, bestOrder: number[] | undefined, bestRoutes: PlannedRoute[] | undefined;
      eachPermutation(tracks.length, (order) => {
        const legal = tracks.every((t, i) => t.members.every((m) =>
          positions[order[i]!]! >= m.winLo - 0.01 && positions[order[i]!]! <= m.winHi + 0.01));
        if (!legal) return;
        tracks.forEach((t, i) => {
          t.pos = positions[order[i]!]!;
          for (const m of t.members) trackPos.set(`${m.ei}:${assignment.carrier}`, t.pos);
        });
        const candidate = emitRoutes(), score = conflictScore(candidate);
        if (betterConflict(score, groupBest)) {
          groupBest = score; bestOrder = [...order]; bestRoutes = candidate;
        }
      });
      const chosen = bestOrder;
      tracks.forEach((t, i) => {
        t.pos = chosen ? positions[chosen[i]!]! : positions[i]!;
        for (const m of t.members) trackPos.set(`${m.ei}:${assignment.carrier}`, t.pos);
      });
      if (chosen) { best = groupBest; routes = bestRoutes!; }
    }

    for (const g of groups.values()) {
      if (g.members.length < 3 || g.members.length > 7) continue;
      const endpoints = g.members.map((m) => {
        const p = planByEdge.get(m.ei)!;
        return m.which === 'src' ? p.s : p.d;
      });
      const offsets = endpoints.map((e) => e.offset);
      const affected = [...new Set(g.members.map((m) => planByEdge.get(m.ei)!))];
      const straight = affected.map((p) => p.straight);
      affected.forEach((p) => { p.straight = false; });
      let groupBest = best, bestOrder: number[] | undefined, bestRoutes: PlannedRoute[] | undefined;
      eachPermutation(endpoints.length, (order) => {
        endpoints.forEach((e, i) => { e.offset = offsets[order[i]!]!; });
        const candidate = emitRoutes(), score = conflictScore(candidate);
        if (betterConflict(score, groupBest)) {
          groupBest = score; bestOrder = [...order]; bestRoutes = candidate;
        }
      });
      const chosen = bestOrder;
      endpoints.forEach((e, i) => { e.offset = chosen ? offsets[chosen[i]!]! : offsets[i]!; });
      if (chosen) { best = groupBest; routes = bestRoutes!; }
      else affected.forEach((p, i) => { p.straight = straight[i]!; });
    }

    // Coordinated pair swap (V6.2): two edges leaving the same node side for
    // targets in inverted order need their port offsets AND some of their
    // carrier tracks exchanged together — single-resource pair descent cannot
    // cross that ridge because every intermediate state scores worse. Try the
    // shared-port swap combined with every prefix of the shared carriers
    // (swapping everything both routes share is an identity, so the landings
    // always stay put) and keep an exchange only when the final routed
    // geometry improves.
    const routesCross = (a: Pt[], b: Pt[]): boolean => {
      for (let i = 0; i < a.length - 1; i++) {
        for (let j = 0; j < b.length - 1; j++) {
          const p = a[i]!, q = a[i + 1]!, r = b[j]!, s = b[j + 1]!;
          const aV = Math.abs(p.x - q.x) < 0.25, bV = Math.abs(r.x - s.x) < 0.25;
          if (aV === bV) continue;
          const v0 = aV ? p : r, v1 = aV ? q : s;
          const h0 = aV ? r : p, h1 = aV ? s : q;
          if (h0.y > Math.min(v0.y, v1.y) + 0.5 && h0.y < Math.max(v0.y, v1.y) - 0.5
            && v0.x > Math.min(h0.x, h1.x) + 0.5 && v0.x < Math.max(h0.x, h1.x) - 0.5) return true;
        }
      }
      return false;
    };
    // Emission budget: each candidate costs an emit + score; messy graphs
    // with many crossing pairs must not turn the planner quadratic.
    let swapBudget = 160;
    for (let pass = 0; pass < 4 && swapBudget > 0; pass++) {
      let improved = false;
      const routeByEi = new Map(routes.map((r) => [r.index, r.points]));
      for (let i = 0; i < plans.length && swapBudget > 0; i++) {
        for (let j = i + 1; j < plans.length && swapBudget > 0; j++) {
          const pa = plans[i]!, pb = plans[j]!;
          const sharedGroups: Group[] = [];
          for (const g of [pa.s.group, pa.d.group]) {
            if (g && (pb.s.group === g || pb.d.group === g)) sharedGroups.push(g);
          }
          if (sharedGroups.length === 0) continue;
          // Only pairs whose current routes intersect can gain from a swap.
          const ptsA = routeByEi.get(pa.ei), ptsB = routeByEi.get(pb.ei);
          if (!ptsA || !ptsB || !routesCross(ptsA, ptsB)) continue;
          const carB = new Set(pb.chain);
          const sharedCars = pa.chain.filter((c) => carB.has(c)
            && trackPos.has(`${pa.ei}:${c}`) && trackPos.has(`${pb.ei}:${c}`));
          const epOf = (p: EdgePlan, g: Group) => (p.s.group === g ? p.s : p.d);
          const swapPorts = (g: Group) => {
            const ea = epOf(pa, g), eb = epOf(pb, g);
            const t = ea.offset; ea.offset = eb.offset; eb.offset = t;
          };
          const swapTrack = (ci: number) => {
            const ka = `${pa.ei}:${ci}`, kb = `${pb.ei}:${ci}`;
            const ta = trackPos.get(ka)!, tb = trackPos.get(kb)!;
            trackPos.set(ka, tb);
            trackPos.set(kb, ta);
          };
          for (const g of sharedGroups) {
            // k = how many shared carriers (in chain order from this group's
            // side) swap along with the ports.
            const fromSrc = pa.s.group === g;
            for (let k = 0; k <= sharedCars.length && swapBudget > 0; k++) {
              swapBudget--;
              const cars = fromSrc ? sharedCars.slice(0, k) : sharedCars.slice(sharedCars.length - k);
              const sA = pa.straight, sB = pb.straight;
              pa.straight = false;
              pb.straight = false;
              swapPorts(g);
              for (const ci of cars) swapTrack(ci);
              const candidate = emitRoutes();
              const score = conflictScore(candidate);
              if (betterConflict(score, best)) {
                routes = candidate; best = score; improved = true;
                break;
              }
              for (const ci of cars) swapTrack(ci);
              swapPorts(g);
              pa.straight = sA;
              pb.straight = sB;
            }
          }
        }
      }
      if (!improved) break;
    }

    // W3 — cross-carrier parallel-lane separation (I4b at the source). The
    // planner keeps tracks within one carrier TRACK_PITCH apart, but two lanes
    // from *different* carriers can land at the same absolute coordinate and
    // run collinearly for hundreds of px. No node move can separate coincident
    // corridors; this nudge the track with more slack by ±TRACK_PITCH,
    // constrained to its zone-legal window, scored by the parallelHugs term.
    {
      const preCollapsePts = (p: EdgePlan): Pt[] => {
        const S = portPt(p, 'src'), D = portPt(p, 'dst');
        let pts: Pt[];
        if (p.chain.length === 1) {
          const c = carriers[p.chain[0]!]!;
          const t = trackPos.get(`${p.ei}:${c.index}`) ?? carrierEst(c);
          pts = c.axis === 'main'
            ? [S, mkPt(t, ptCross(S)), mkPt(t, ptCross(D)), D]
            : [S, mkPt(ptMain(S), t), mkPt(ptMain(D), t), D];
        } else if (p.chain.length === 2) {
          const c0 = carriers[p.chain[0]!]!, c1 = carriers[p.chain[1]!]!;
          const t0 = trackPos.get(`${p.ei}:${c0.index}`) ?? carrierEst(c0);
          const t1 = trackPos.get(`${p.ei}:${c1.index}`) ?? carrierEst(c1);
          pts = c0.axis === 'main'
            ? [S, mkPt(t0, ptCross(S)), mkPt(t0, t1), mkPt(ptMain(D), t1), D]
            : [S, mkPt(ptMain(S), t0), mkPt(t1, t0), mkPt(t1, ptCross(D)), D];
        } else {
          const c0 = carriers[p.chain[0]!]!, c1 = carriers[p.chain[1]!]!, c2 = carriers[p.chain[2]!]!;
          const t0 = trackPos.get(`${p.ei}:${c0.index}`) ?? carrierEst(c0);
          const t1 = trackPos.get(`${p.ei}:${c1.index}`) ?? carrierEst(c1);
          const t2 = trackPos.get(`${p.ei}:${c2.index}`) ?? carrierEst(c2);
          pts = c0.axis === 'main'
            ? [S, mkPt(t0, ptCross(S)), mkPt(t0, t1), mkPt(t2, t1), mkPt(t2, ptCross(D)), D]
            : [S, mkPt(ptMain(S), t0), mkPt(t1, t0), mkPt(t1, t2), mkPt(ptMain(D), t2), D];
        }
        return pts;
      };
      interface CSeg { ei: number; ci: number; vert: boolean; track: number; lo: number; hi: number; }
      const carrierSegs = (p: EdgePlan): CSeg[] => {
        const pts = preCollapsePts(p);
        const out: CSeg[] = [];
        for (let k = 0; k < p.chain.length; k++) {
          const a = pts[k + 1]!, b = pts[k + 2]!;
          const vert = Math.abs(a.x - b.x) < 0.25;
          out.push({
            ei: p.ei, ci: p.chain[k]!,
            vert, track: vert ? a.x : a.y,
            lo: vert ? Math.min(a.y, b.y) : Math.min(a.x, b.x),
            hi: vert ? Math.max(a.y, b.y) : Math.max(a.x, b.x),
          });
        }
        return out;
      };
      const planByEi = new Map(plans.map((p) => [p.ei, p]));
      let nudgeBudget = 16;
      for (let pass = 0; pass < 6 && nudgeBudget > 0; pass++) {
        const all: CSeg[] = [];
        for (const p of plans) if (!p.straight) all.push(...carrierSegs(p));
        // Detect hugs on the EMITTED routes, not on carrier segments alone: a
        // port leg (the landing run into a node's port row) is not a carrier
        // segment, yet it hugs corridors exactly like one (the OTT
        // Auth->UserDB port row vs the Thumb->Media carrier ran 1px apart for
        // 842px and was invisible to a carrier-only pair scan). Each hug side
        // is then mapped back to a nudgeable carrier track — a port leg
        // itself cannot be nudged, but its partner usually can.
        interface RSeg { ei: number; vert: boolean; track: number; lo: number; hi: number; }
        const rsegs: RSeg[] = [];
        for (const r of routes) {
          for (let i = 0; i < r.points.length - 1; i++) {
            const a = r.points[i]!, b = r.points[i + 1]!;
            if (Math.abs(a.x - b.x) < 0.25 && Math.abs(a.y - b.y) < 0.25) continue;
            const vert = Math.abs(a.x - b.x) < 0.25;
            rsegs.push({
              ei: r.index, vert, track: vert ? a.x : a.y,
              lo: vert ? Math.min(a.y, b.y) : Math.min(a.x, b.x),
              hi: vert ? Math.max(a.y, b.y) : Math.max(a.x, b.x),
            });
          }
        }
        const matchCarrier = (s: RSeg): CSeg | undefined => all.find((c) =>
          c.ei === s.ei && c.vert === s.vert && Math.abs(c.track - s.track) < 0.5
          && Math.min(c.hi, s.hi) - Math.max(c.lo, s.lo) > -0.5);
        // Find the worst parallel-hug pair (largest overlap run first) and try
        // to nudge it apart; one accepted nudge per pass keeps the search
        // deterministic and bounded.
        const hugs: [number, number][] = [];
        for (let i = 0; i < rsegs.length; i++) {
          for (let j = i + 1; j < rsegs.length; j++) {
            const a = rsegs[i]!, b = rsegs[j]!;
            if (a.ei === b.ei || a.vert !== b.vert) continue;
            const gap = Math.abs(a.track - b.track);
            const overlap = Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo);
            if (gap > 0.25 && gap < TRACK_CLEAR && overlap > 8) hugs.push([i, j]);
          }
        }
        if (hugs.length === 0) break;
        // Sort by overlap descending so the worst pair is resolved first.
        hugs.sort((x, y) => {
          const ox = Math.min(rsegs[x[0]!]!.hi, rsegs[x[1]!]!.hi) - Math.max(rsegs[x[0]!]!.lo, rsegs[x[1]!]!.lo);
          const oy = Math.min(rsegs[y[0]!]!.hi, rsegs[y[1]!]!.hi) - Math.max(rsegs[y[0]!]!.lo, rsegs[y[1]!]!.lo);
          return oy - ox;
        });
        let improved = false;
        for (const [i, j] of hugs) {
          if (nudgeBudget <= 0) break;
          const sides = [matchCarrier(rsegs[i]!), matchCarrier(rsegs[j]!)]
            .filter((c): c is CSeg => !!c);
          if (sides.length === 0) continue; // both sides are port legs — planner can't help
          // Try nudging each side's track by ±TRACK_PITCH; keep the first that
          // improves the conflict score without regressing overlaps/zoneHits.
          for (const seg of sides) {
            const key = `${seg.ei}:${seg.ci}`;
            const orig = trackPos.get(key);
            if (orig === undefined) continue;
            const p = planByEi.get(seg.ei)!;
            const c = carriers[seg.ci]!;
            const [wLo, wHi] = zoneFreeWin(p, c, -INF, INF, seg.lo, seg.hi);
            for (const dir of [+1, -1]) {
              const cand = orig + dir * TRACK_PITCH;
              if (cand < wLo - 0.01 || cand > wHi + 0.01) continue;
              nudgeBudget--;
              trackPos.set(key, cand);
              const candidateRoutes = emitRoutes();
              const score = conflictScore(candidateRoutes);
              // A nudged run adjacent to a port leg changes that leg's length:
              // never let a separation nudge create a new sub-16px stub (the
              // route-grammar floor) that the conflict score cannot see —
              // nor a tiny jog (a track parked 1px off a port row emits a
              // 1px bend segment at the junction; grammar floor is 4px).
              const minSegOf = (rs: PlannedRoute[]): number => {
                let m = Infinity;
                for (const r of rs) {
                  for (let i = 1; i < r.points.length; i++) {
                    const len = Math.abs(r.points[i]!.x - r.points[i - 1]!.x)
                      + Math.abs(r.points[i]!.y - r.points[i - 1]!.y);
                    if (len > 0.01) m = Math.min(m, len);
                  }
                }
                return m;
              };
              const m0 = computeMetrics(routes), m1 = computeMetrics(candidateRoutes);
              const stubsOk = m1.minSourceStub >= Math.min(m0.minSourceStub, 16) - 0.01
                && m1.minLandingRun >= Math.min(m0.minLandingRun, 16) - 0.01
                && minSegOf(candidateRoutes) >= Math.min(minSegOf(routes), 4) - 0.01;
              if (stubsOk && betterConflict(score, best) && (score.crossings + score.fanCrossings) <= (best.crossings + best.fanCrossings)) {
                routes = candidateRoutes; best = score; improved = true;
                break;
              }
              trackPos.set(key, orig);
            }
            if (improved) break;
          }
          if (improved) break;
        }
        if (!improved) break;
      }
    }
  }

  return { routes, metrics: computeMetrics(routes), carriers: carrierDebug };
}

// ─── Metrics (V5) ────────────────────────────────────────────────────────────

function computeMetrics(routes: PlannedRoute[]): RouteMetrics {
  interface Seg { ei: number; vert: boolean; track: number; lo: number; hi: number; }
  const segs: Seg[] = [];
  let straightEdges = 0;
  let minLandingRun = Infinity, minSourceStub = Infinity;
  for (const r of routes) {
    const pts = r.points;
    if (pts.length === 2) straightEdges++;
    let manhattan = 0;
    for (let i = 1; i < pts.length; i++) manhattan += Math.abs(pts[i]!.x - pts[i - 1]!.x) + Math.abs(pts[i]!.y - pts[i - 1]!.y);
    if (pts.length > 2 && manhattan >= 40) {
      const first = Math.abs(pts[1]!.x - pts[0]!.x) + Math.abs(pts[1]!.y - pts[0]!.y);
      const last = Math.abs(pts[pts.length - 1]!.x - pts[pts.length - 2]!.x) + Math.abs(pts[pts.length - 1]!.y - pts[pts.length - 2]!.y);
      minSourceStub = Math.min(minSourceStub, first);
      minLandingRun = Math.min(minLandingRun, last);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!, b = pts[i + 1]!;
      if (Math.abs(a.x - b.x) < 0.25 && Math.abs(a.y - b.y) < 0.25) continue;
      const vert = Math.abs(a.x - b.x) < 0.25;
      segs.push({
        ei: r.index, vert,
        track: vert ? a.x : a.y,
        lo: vert ? Math.min(a.y, b.y) : Math.min(a.x, b.x),
        hi: vert ? Math.max(a.y, b.y) : Math.max(a.x, b.x),
      });
    }
  }
  let overlapCount = 0;
  let minParallelGap = Infinity;
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const a = segs[i]!, b = segs[j]!;
      if (a.ei === b.ei || a.vert !== b.vert) continue;
      const shared = Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo);
      if (shared <= 0) continue;
      const gap = Math.abs(a.track - b.track);
      if (gap < 1) overlapCount++;
      if (shared > 20) minParallelGap = Math.min(minParallelGap, gap);
    }
  }
  let minPortPitch = Infinity;
  const endpoints = new Map<string, Pt[]>();
  for (const r of routes) {
    if (r.points.length < 2) continue;
    const push = (id: string, pt: Pt) => {
      if (!endpoints.has(id)) endpoints.set(id, []);
      endpoints.get(id)!.push(pt);
    };
    push(r.edge.from, r.points[0]!);
    push(r.edge.to, r.points[r.points.length - 1]!);
  }
  for (const pts of endpoints.values()) {
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const sameSide = Math.abs(pts[i]!.x - pts[j]!.x) < 8 || Math.abs(pts[i]!.y - pts[j]!.y) < 8;
        if (!sameSide) continue;
        minPortPitch = Math.min(minPortPitch, Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y));
      }
    }
  }
  return {
    straightEdges,
    overlapCount,
    minParallelGap: minParallelGap === Infinity ? 9999 : minParallelGap,
    minPortPitch: minPortPitch === Infinity ? 9999 : minPortPitch,
    minLandingRun: minLandingRun === Infinity ? 9999 : minLandingRun,
    minSourceStub: minSourceStub === Infinity ? 9999 : minSourceStub,
  };
}
