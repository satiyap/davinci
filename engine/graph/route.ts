/**
 * Orthogonal edge routing — the route grammar (Hotfix 03 R1) + polyline
 * utilities.
 *
 * Pure geometry: given a source and destination port (point + side + node
 * rect) and a set of obstacle rects, `routeEdge` selects a shape from the
 * grammar below and returns a clean orthogonal polyline. Both the workflow and
 * architecture layouts call it; the layouts decide *which* ports to use (port
 * fan-out, back-edge side selection), this module draws the polylines.
 *
 * Route grammar (first that fits wins):
 *  1. Straight (I)   — facing ports aligned within ALIGN_TOL → slide & emit.
 *  2. L (3 pts)      — perpendicular sides, bend ≥ JETTY from both terminals.
 *  3. Z (4 pts)      — facing sides, cross at the gap midpoint (symmetric).
 *  4. U/C (5 pts)    — non-facing, blocked Z, or obstacle detour.
 *
 * Hard rule: first and last segments ≥ JETTY (exception: total Manhattan < 40px
 * → a plain L/straight is allowed). No jog < 4px; collinear points collapsed.
 *
 * Constants are the single source; layouts import them.
 */
import { maxLineWidth } from '../core/text';

export interface Pt { x: number; y: number; }

// ─── Route-grammar constants (R1) ───────────────────────────────────────────

/** Minimum terminal stub length (jetty). */
export const JETTY = 18;
/** Ports aligned within this tolerance snap to a straight line. */
export const ALIGN_TOL = 6;
/** Base obstacle inflation (px beyond the node rect). */
export const OBSTACLE_INFLATE = 8;
/** Corner keep-out: ports are inset this many px from each end of a side (P2). */
export const CORNER_KEEPOUT = 10;

export type Side = 'top' | 'bottom' | 'left' | 'right';

/** Is this a vertical side (left/right → first segment runs horizontally)? */
export const isVertSide = (s: Side): boolean => s === 'left' || s === 'right';

/** Do two sides face each other (edge passes straight between them)? */
export function facing(s: Side, d: Side): boolean {
  return (s === 'right' && d === 'left') || (s === 'left' && d === 'right')
    || (s === 'bottom' && d === 'top') || (s === 'top' && d === 'bottom');
}

// ─── Ports, obstacles, context ──────────────────────────────────────────────

export interface Port {
  pt: Pt;
  side: Side;
  rect: { x: number; y: number; w: number; h: number };
}

export interface ObstacleRect {
  x: number; y: number; w: number; h: number;
  clearance?: number;
  id?: string;
}

export interface RouteCtx {
  obstacles: ObstacleRect[];
  srcId?: string;
  dstId?: string;
}

/** Obstacle inflation: base 8px + per-rect clearance (person figures, etc.). */
export function obstacleInflate(r: { clearance?: number }): number {
  return OBSTACLE_INFLATE + (r.clearance ?? 0);
}

// ─── Clearance checks ────────────────────────────────────────────────────────

/** Is the horizontal span [x0,x1] at height y clear of every obstacle? */
export function hClear(y: number, x0: number, x1: number, boxes: ObstacleRect[]): boolean {
  const lo = Math.min(x0, x1), hi = Math.max(x0, x1);
  for (const r of boxes) {
    const m = obstacleInflate(r);
    if (y > r.y - m && y < r.y + r.h + m && hi > r.x - m && lo < r.x + r.w + m) return false;
  }
  return true;
}

/** Is the vertical span [y0,y1] at x clear of every obstacle? */
export function vClear(x: number, y0: number, y1: number, boxes: ObstacleRect[]): boolean {
  const lo = Math.min(y0, y1), hi = Math.max(y0, y1);
  for (const r of boxes) {
    const m = obstacleInflate(r);
    if (x > r.x - m && x < r.x + r.w + m && hi > r.y - m && lo < r.y + r.h + m) return false;
  }
  return true;
}

/** Does segment p→q intersect the axis-aligned box (inflated)? */
export function segIntersectsBox(p: Pt, q: Pt, r: ObstacleRect): boolean {
  const m = obstacleInflate(r);
  const x0 = r.x - m, y0 = r.y - m, x1 = r.x + r.w + m, y1 = r.y + r.h + m;
  const minX = Math.min(p.x, q.x), maxX = Math.max(p.x, q.x);
  const minY = Math.min(p.y, q.y), maxY = Math.max(p.y, q.y);
  if (maxX < x0 || minX > x1 || maxY < y0 || minY > y1) return false;
  return maxX > x0 && minX < x1 && maxY > y0 && minY < y1;
}

// ─── Channel candidates ─────────────────────────────────────────────────────

/** Candidate vertical-channel x's (turn columns), nearest to `target` first.
 *  Includes the target itself plus gaps just past every box edge. */
export function channelXs(target: number, src: Pt, dst: Pt, boxes: ObstacleRect[]): number[] {
  const set = new Set<number>([target]);
  for (const r of boxes) { const M = obstacleInflate(r) + 2; set.add(r.x - M); set.add(r.x + r.w + M); }
  const lo = Math.min(src.x, dst.x) - 1, hi = Math.max(src.x, dst.x) + 1;
  const sorted = [...set].filter((x) => x >= lo && x <= hi)
    .sort((a, b) => Math.abs(a - target) - Math.abs(b - target));
  // Always include the target even if it falls outside [lo,hi] (the midpoint
  // may be beyond a port when ports are offset by fan-out — we still want the
  // symmetric Z first).
  if (!sorted.includes(target)) sorted.unshift(target);
  return sorted;
}

/** Candidate horizontal-channel y's (turn rows), nearest to `target` first. */
export function channelYs(target: number, _src: Pt, _dst: Pt, boxes: ObstacleRect[]): number[] {
  const set = new Set<number>([target]);
  for (const r of boxes) { const M = obstacleInflate(r) + 2; set.add(r.y - M); set.add(r.y + r.h + M); }
  const sorted = [...set]
    .sort((a, b) => Math.abs(a - target) - Math.abs(b - target));
  return sorted;
}

// ─── Port sliding (R1 straight-snap) ────────────────────────────────────────

/** Slide a port along its side to a target perpendicular coordinate, clamped
 *  to the middle 60% of the side (respects the H4.3 fan distribution band). */
export function slidePort(p: Port, target: number): Pt {
  const { rect, side } = p;
  const vert = isVertSide(side);
  const len = vert ? rect.h : rect.w;
  const origin = vert ? rect.y : rect.x;
  const lo = origin + len * 0.2, hi = origin + len * 0.8;
  const c = Math.max(lo, Math.min(hi, target));
  switch (side) {
    case 'left': return { x: rect.x, y: c };
    case 'right': return { x: rect.x + rect.w, y: c };
    case 'top': return { x: c, y: rect.y };
    case 'bottom': return { x: c, y: rect.y + rect.h };
  }
}

// ─── Polyline cleanup ───────────────────────────────────────────────────────

/** Collapse collinear consecutive points and drop near-duplicates. */
export function collapseRoute(points: Pt[]): Pt[] {
  if (points.length <= 2) return points;
  // 1. Drop consecutive duplicates.
  let pts = points.filter((p, i) => {
    if (i === 0) return true;
    const prev = points[i - 1]!;
    return Math.abs(prev.x - p.x) > 0.5 || Math.abs(prev.y - p.y) > 0.5;
  });
  // 2. Collapse collinear: remove midpoint of 3 collinear consecutive points.
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1]!, b = pts[i]!, c = pts[i + 1]!;
    const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(cross) < 0.5) { pts.splice(i, 1); i--; }
  }
  return pts.length >= 2 ? pts : points;
}

// ─── The route grammar (R1) ─────────────────────────────────────────────────

/**
 * Route src→dst following the R1 grammar: straight → L → Z → U/C. Each shape
 * respects JETTY at terminals (unless the total Manhattan distance < 40px) and
 * clears obstacle boxes where possible. Returns a cleaned orthogonal polyline.
 */
export function routeEdge(src: Port, dst: Port, ctx: RouteCtx): Pt[] {
  const obs = ctx.obstacles.filter((r) => r.id !== ctx.srcId && r.id !== ctx.dstId);
  const s = src.pt, d = dst.pt;
  const sV = isVertSide(src.side), dV = isVertSide(dst.side);
  const manhattan = Math.abs(d.x - s.x) + Math.abs(d.y - s.y);
  const small = manhattan < 2 * JETTY + 4; // < 40px → relax JETTY

  // 1. STRAIGHT — facing + aligned within ALIGN_TOL → slide & emit.
  if (facing(src.side, dst.side)) {
    if (sV && Math.abs(s.y - d.y) <= ALIGN_TOL) {
      const avg = (s.y + d.y) / 2;
      const s2 = slidePort(src, avg), d2 = slidePort(dst, avg);
      if (hClear(s2.y, s2.x, d2.x, obs)) return collapseRoute([s2, d2]);
    }
    if (!sV && Math.abs(s.x - d.x) <= ALIGN_TOL) {
      const avg = (s.x + d.x) / 2;
      const s2 = slidePort(src, avg), d2 = slidePort(dst, avg);
      if (vClear(s2.x, s2.y, d2.y, obs)) return collapseRoute([s2, d2]);
    }
  }

  // 2. L — perpendicular sides, 1 bend ≥ JETTY from both terminals.
  if (sV !== dV) {
    const bend: Pt = sV ? { x: d.x, y: s.y } : { x: s.x, y: d.y };
    const stub1 = sV ? Math.abs(bend.x - s.x) : Math.abs(bend.y - s.y);
    const stub2 = dV ? Math.abs(bend.x - d.x) : Math.abs(bend.y - d.y);
    if (small || (stub1 >= JETTY && stub2 >= JETTY)) {
      const seg1 = sV ? hClear(s.y, s.x, bend.x, obs) : vClear(s.x, s.y, bend.y, obs);
      const seg2 = dV ? hClear(d.y, bend.x, d.x, obs) : vClear(d.x, bend.y, d.y, obs);
      if (seg1 && seg2) return collapseRoute([s, bend, d]);
    }
    // L didn't fit → fall through to U/C.
  }

  // 3. Z — facing sides, 2 bends, cross at the gap midpoint (symmetric).
  if (facing(src.side, dst.side)) {
    if (sV) {
      const mid = (s.x + d.x) / 2;
      for (const bx of channelXs(mid, s, d, obs)) {
        const stub1 = Math.abs(bx - s.x), stub2 = Math.abs(bx - d.x);
        if (!small && (stub1 < JETTY || stub2 < JETTY) && Math.abs(bx - mid) > 0.5) continue;
        if (hClear(s.y, s.x, bx, obs) && vClear(bx, s.y, d.y, obs) && hClear(d.y, bx, d.x, obs)) {
          return collapseRoute([s, { x: bx, y: s.y }, { x: bx, y: d.y }, d]);
        }
      }
    } else {
      const mid = (s.y + d.y) / 2;
      for (const by of channelYs(mid, s, d, obs)) {
        const stub1 = Math.abs(by - s.y), stub2 = Math.abs(by - d.y);
        if (!small && (stub1 < JETTY || stub2 < JETTY) && Math.abs(by - mid) > 0.5) continue;
        if (vClear(s.x, s.y, by, obs) && hClear(by, s.x, d.x, obs) && vClear(d.x, by, d.y, obs)) {
          return collapseRoute([s, { x: s.x, y: by }, { x: d.x, y: by }, d]);
        }
      }
    }
  }

  // 4. U/C — non-facing, blocked Z, or perpendicular without L.
  //    Scan for a clear vertical channel + horizontal channel (5 points).
  if (sV) {
    // src vertical → first segment horizontal.
    const midX = (s.x + d.x) / 2;
    for (const chX of channelXs(midX, s, d, obs)) {
      const midY = (s.y + d.y) / 2;
      for (const chY of channelYs(midY, s, d, obs)) {
        if (hClear(s.y, s.x, chX, obs) && vClear(chX, s.y, chY, obs)
          && hClear(chY, chX, d.x, obs) && vClear(d.x, chY, d.y, obs)) {
          return collapseRoute([s, { x: chX, y: s.y }, { x: chX, y: chY }, { x: d.x, y: chY }, d]);
        }
      }
    }
    // Fallback: plain Z at midpoint (avoidObstacles post-pass handles the rest).
    const mx = (s.x + d.x) / 2;
    return collapseRoute([s, { x: mx, y: s.y }, { x: mx, y: d.y }, d]);
  }
  // src horizontal → first segment vertical.
  const midY = (s.y + d.y) / 2;
  for (const chY of channelYs(midY, s, d, obs)) {
    const midX = (s.x + d.x) / 2;
    for (const chX of channelXs(midX, s, d, obs)) {
      if (vClear(s.x, s.y, chY, obs) && hClear(chY, s.x, chX, obs)
        && vClear(chX, chY, d.y, obs) && hClear(d.y, chX, d.x, obs)) {
        return collapseRoute([s, { x: s.x, y: chY }, { x: chX, y: chY }, { x: chX, y: d.y }, d]);
      }
    }
  }
  const my = (s.y + d.y) / 2;
  return collapseRoute([s, { x: s.x, y: my }, { x: d.x, y: my }, d]);
}

// ─── Clear-interval label placement (R4.3) ──────────────────────────────────

/** Segment-segment intersection parameter (0..1 along seg a, or -1 if none). */
function segIntersectT(
  a0: Pt, a1: Pt, b0: Pt, b1: Pt,
): number {
  const dxA = a1.x - a0.x, dyA = a1.y - a0.y;
  const dxB = b1.x - b0.x, dyB = b1.y - b0.y;
  const denom = dxA * dyB - dyA * dxB;
  if (Math.abs(denom) < 1e-9) return -1; // parallel
  const t = ((b0.x - a0.x) * dyB - (b0.y - a0.y) * dxB) / denom;
  const u = ((b0.x - a0.x) * dyA - (b0.y - a0.y) * dxA) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return -1;
  return t;
}

/**
 * Place a label on the longest segment of `points`, avoiding intersections
 * with other edge segments (R4.3). Returns the best anchor point (center of
 * the longest clear interval), or the segment midpoint if no clear interval
 * fits. `allRoutes` is the full set of edge polylines (including this one's
 * own other segments); `labelW` is the label width + 8px padding.
 */
export function clearLabelAnchor(
  points: Pt[],
  allRoutes: Pt[][],
  labelW: number,
): Pt {
  if (points.length < 2) return points[0] ?? { x: 0, y: 0 };
  // Find the longest segment.
  let bestI = 0, bestLen = -1;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!, b = points[i + 1]!;
    const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (len > bestLen) { bestLen = len; bestI = i; }
  }
  const a = points[bestI]!, b = points[bestI + 1]!;
  const segLen = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);

  // Keep the label clear of the route's terminals: text hugging an arrowhead
  // (or the source stub) reads as part of the marker. Clamp the anchor so the
  // label box stays ≥ END_PAD from a terminal that bounds this segment; on a
  // segment too short for that, fall back to its midpoint.
  const END_PAD = 14;
  const clampT = (t: number): number => {
    if (segLen <= 0) return t;
    const half = (labelW / 2 + END_PAD) / segLen;
    let lo = 0, hi = 1;
    if (bestI === 0) lo = Math.min(0.5, half);
    if (bestI === points.length - 2) hi = Math.max(0.5, 1 - half);
    return Math.max(lo, Math.min(hi, t));
  };
  const at = (t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const mid = at(clampT(0.5));

  // Collect intersection parameters (t in 0..1) along this segment from all
  // other route segments (skip segments that belong to the same edge).
  const mySegs: number[] = [];
  for (let i = 0; i < points.length - 1; i++) mySegs.push(i);
  const ts = new Set<number>();
  for (const route of allRoutes) {
    if (route === points) continue; // skip own route (handled below)
    for (let i = 0; i < route.length - 1; i++) {
      const t = segIntersectT(a, b, route[i]!, route[i + 1]!);
      if (t >= 0) ts.add(Math.round(t * 100) / 100);
    }
  }
  // Also include intersections with own route's other segments.
  for (let i = 0; i < points.length - 1; i++) {
    if (i === bestI) continue;
    const t = segIntersectT(a, b, points[i]!, points[i + 1]!);
    if (t >= 0) ts.add(Math.round(t * 100) / 100);
  }

  if (ts.size === 0) return mid; // no intersections → midpoint

  // Sort intersections and find the longest clear interval.
  const sorted = [0, ...ts, 1].sort((a, b) => a - b);
  let bestStart = 0, bestEnd = 1, bestInterval = 0;
  for (let i = 0; i < sorted.length - 1; i++) {
    const s = sorted[i]!, e = sorted[i + 1]!;
    const interval = (e - s) * segLen;
    if (interval > bestInterval) { bestInterval = interval; bestStart = s; bestEnd = e; }
  }
  // If the longest clear interval fits the label, center the label in it.
  if (bestInterval >= labelW + 8) {
    return at(clampT((bestStart + bestEnd) / 2));
  }
  return mid; // fallback to midpoint
}

// ─── Label de-collision (P5b) ───────────────────────────────────────────────

/** A labeled edge route with a placeable label anchor. */
export interface LabelRoute {
  edge: { from: string; to: string; label?: string };
  points: Pt[];
  labelX: number;
  labelY: number;
  labelW: number;
}

/**
 * Global label de-collision pass (P5b). After all routing and label placement
 * is done, check every pair of labeled edges for overlap and nudge colliding
 * labels apart. For each collision:
 *  1. Try to shift each label along its own segment to a clear interval.
 *  2. If that fails, nudge the label perpendicular to the segment.
 * Deterministic: sort colliding pairs by (min(labelY), min(labelX), edgeFrom).
 * Max 3 passes.
 */
export function decollideLabels(routes: LabelRoute[]): void {
  const labeled = routes.filter((r) => r.edge.label && r.labelW > 0);
  if (labeled.length < 2) return;

  for (let pass = 0; pass < 3; pass++) {
    // Find all colliding pairs.
    const pairs: [number, number][] = [];
    for (let i = 0; i < labeled.length; i++) {
      for (let j = i + 1; j < labeled.length; j++) {
        if (labelsCollide(labeled[i]!, labeled[j]!)) {
          pairs.push([i, j]);
        }
      }
    }
    if (pairs.length === 0) break;

    // Sort deterministically.
    pairs.sort(([a, b], [c, d]) => {
      const ay = Math.min(labeled[a]!.labelY, labeled[b]!.labelY);
      const cy = Math.min(labeled[c]!.labelY, labeled[d]!.labelY);
      if (Math.abs(ay - cy) > 0.5) return ay - cy;
      const ax = Math.min(labeled[a]!.labelX, labeled[b]!.labelX);
      const cx = Math.min(labeled[c]!.labelX, labeled[d]!.labelX);
      if (Math.abs(ax - cx) > 0.5) return ax - cx;
      return labeled[a]!.edge.from.localeCompare(labeled[c]!.edge.from);
    });

    // Resolve the first colliding pair.
    const [i, j] = pairs[0]!;
    resolveCollision(labeled[i]!, labeled[j]!);
  }
}

/** Do two labels overlap? Label is centered at (labelX, labelY-6..labelY+4),
 *  roughly labelW x 16px. */
function labelsCollide(a: LabelRoute, b: LabelRoute): boolean {
  const minDX = (a.labelW + b.labelW) / 2 + 4;
  const minDY = 16;
  const dx = Math.abs(a.labelX - b.labelX);
  const dy = Math.abs(a.labelY - b.labelY);
  return dx < minDX && dy < minDY;
}

/** Resolve a collision between two labels by shifting them apart. */
function resolveCollision(a: LabelRoute, b: LabelRoute): void {
  // Try shifting along the segment first (reuse clearLabelAnchor logic).
  const aShifted = shiftLabelAlongSegment(a, b);
  const bShifted = shiftLabelAlongSegment(b, a);
  if (aShifted || bShifted) return;

  // If along-segment shift didn't work, nudge perpendicular to the segment.
  // Determine which axis to separate on (the one with the smaller gap).
  const dx = Math.abs(a.labelX - b.labelX);
  const dy = Math.abs(a.labelY - b.labelY);
  if (dx <= dy) {
    // Separate horizontally: push a left, b right (or vice versa).
    const minW = Math.min(a.labelW, b.labelW);
    const gap = minW / 2 + 6;
    if (a.labelX <= b.labelX) {
      a.labelX -= gap;
      b.labelX += gap;
    } else {
      a.labelX += gap;
      b.labelX -= gap;
    }
  } else {
    // Separate vertically.
    const gap = 12;
    if (a.labelY <= b.labelY) {
      a.labelY -= gap;
      b.labelY += gap;
    } else {
      a.labelY += gap;
      b.labelY -= gap;
    }
  }
}

/** Try to shift label `a` along its own segment away from label `b`. Returns
 *  true if the shift resolved the collision. */
function shiftLabelAlongSegment(a: LabelRoute, b: LabelRoute): boolean {
  const points = a.points;
  if (points.length < 2) return false;
  // Find the longest segment of a.
  let bestI = 0, bestLen = -1;
  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i]!, q = points[i + 1]!;
    const len = Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
    if (len > bestLen) { bestLen = len; bestI = i; }
  }
  const p0 = points[bestI]!, p1 = points[bestI + 1]!;
  const segLen = Math.abs(p1.x - p0.x) + Math.abs(p1.y - p0.y);
  if (segLen < a.labelW + 8) return false; // segment too short to shift
  // Try shifting to 25% and 75% positions.
  const candidates = [0.25, 0.75, 0.15, 0.85, 0.35, 0.65];
  for (const t of candidates) {
    const newX = p0.x + (p1.x - p0.x) * t;
    const newY = p0.y + (p1.y - p0.y) * t - 6;
    // Check if this position no longer collides with b.
    const oldX = a.labelX, oldY = a.labelY;
    a.labelX = newX;
    a.labelY = newY;
    if (!labelsCollide(a, b)) return true;
    a.labelX = oldX;
    a.labelY = oldY;
  }
  return false;
}

// ─── Polyline SVG output ────────────────────────────────────────────────────

/** Build an SVG path `d` string from a polyline of points. */
export function buildPath(points: Pt[]): string {
  if (points.length === 0) return '';
  let d = `M ${round(points[0]!.x)} ${round(points[0]!.y)}`;
  for (let i = 1; i < points.length; i++) {
    d += ` L ${round(points[i]!.x)} ${round(points[i]!.y)}`;
  }
  return d;
}

// ─── Legacy helpers (kept for tests; @deprecated for external use) ──────────

/** @deprecated Use {@link routeEdge} — kept for tests. */
export function elbowPath(src: Pt, dst: Pt, corridorY: number): Pt[] {
  return [src, { x: src.x, y: corridorY }, { x: dst.x, y: corridorY }, dst];
}

/** @deprecated Use {@link routeEdge} — kept for tests. */
export function backEdgePath(srcSide: Pt, dstSide: Pt, channelX: number): Pt[] {
  return [srcSide, { x: channelX, y: srcSide.y }, { x: channelX, y: dstSide.y }, dstSide];
}

/** Midpoint of the longest run in a polyline — good label anchor. */
export function labelAnchor(points: Pt[]): Pt {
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

/** Round to 1 decimal to keep SVG output compact and diff-stable. */
export function round(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Width of a label's halo (text + padding) — used for placement, not a rect. */
export function labelHaloWidth(text: string, fontSize = 11): number {
  return maxLineWidth(text, fontSize) + 8;
}