// rough.ts — a zero-dependency, deterministic port of the roughjs hand-drawn
// line generator (rough-stuff/rough master src/{math,renderer,generator}.ts).
//
// Pure TS: no DOM, no runtime deps, no Math.random / Date. Every public
// function builds its OWN internal randomizer from `o.seed`, so identical
// inputs always produce identical SVG path strings.

export interface RoughOpts {
  seed: number; // MUST be nonzero (0 => coerced to 1)
  roughness?: number; // default 1
  bowing?: number; // default 1
  maxRandomnessOffset?: number; // default 2
  preserveVertices?: boolean; // default false
  disableMultiStroke?: boolean; // default false
  curveStepCount?: number; // default 9
  curveFitting?: number; // default 0.95
  curveTightness?: number; // default 0
}

type Point = [number, number];

interface Op {
  op: 'move' | 'bcurveTo' | 'lineTo';
  data: number[];
}

// ---------------------------------------------------------------------------
// PRNG — Lehmer / MINSTD
// ---------------------------------------------------------------------------

class Random {
  private seed: number;
  constructor(seed: number) {
    this.seed = seed;
  }
  next(): number {
    return ((2 ** 31 - 1) & (this.seed = Math.imul(48271, this.seed))) / 2 ** 31;
  }
}

// ---------------------------------------------------------------------------
// Resolved options + randomizer
// ---------------------------------------------------------------------------

interface ResolvedOptions {
  roughness: number;
  bowing: number;
  maxRandomnessOffset: number;
  preserveVertices: boolean;
  disableMultiStroke: boolean;
  curveStepCount: number;
  curveFitting: number;
  curveTightness: number;
  seed: number;
  randomizer: Random;
}

function resolveOptions(o: RoughOpts): ResolvedOptions {
  let seed = o.seed | 0;
  if (!seed) seed = 1;
  return {
    roughness: o.roughness ?? 1,
    bowing: o.bowing ?? 1,
    maxRandomnessOffset: o.maxRandomnessOffset ?? 2,
    preserveVertices: o.preserveVertices ?? false,
    disableMultiStroke: o.disableMultiStroke ?? false,
    curveStepCount: o.curveStepCount ?? 9,
    curveFitting: o.curveFitting ?? 0.95,
    curveTightness: o.curveTightness ?? 0,
    seed,
    randomizer: new Random(seed),
  };
}

// Clone the resolved options but restart the randomizer stream from seed + 1.
function cloneWithSeedPlus1(o: ResolvedOptions): ResolvedOptions {
  const seed = o.seed + 1;
  return { ...o, seed, randomizer: new Random(seed) };
}

function random(o: ResolvedOptions): number {
  return o.randomizer.next();
}

function _offset(min: number, max: number, o: ResolvedOptions, roughnessGain = 1): number {
  return o.roughness * roughnessGain * (random(o) * (max - min) + min);
}

function _offsetOpt(x: number, o: ResolvedOptions, roughnessGain = 1): number {
  return _offset(-x, x, o, roughnessGain);
}

// ---------------------------------------------------------------------------
// Primitive: a single rough line (one cubic bezier)
// ---------------------------------------------------------------------------

function _line(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  o: ResolvedOptions,
  move: boolean,
  overlay: boolean,
): Op[] {
  const lengthSq = Math.pow(x1 - x2, 2) + Math.pow(y1 - y2, 2);
  const length = Math.sqrt(lengthSq);
  let roughnessGain = 1;
  if (length < 200) roughnessGain = 1;
  else if (length > 500) roughnessGain = 0.4;
  else roughnessGain = -0.0016668 * length + 1.233334;

  let offset = o.maxRandomnessOffset || 0;
  if (offset * offset * 100 > lengthSq) offset = length / 10;
  const halfOffset = offset / 2;
  const divergePoint = 0.2 + random(o) * 0.2;

  let midDispX = (o.bowing * o.maxRandomnessOffset * (y2 - y1)) / 200;
  let midDispY = (o.bowing * o.maxRandomnessOffset * (x1 - x2)) / 200;
  midDispX = _offsetOpt(midDispX, o, roughnessGain);
  midDispY = _offsetOpt(midDispY, o, roughnessGain);

  const ops: Op[] = [];
  const preserveVertices = o.preserveVertices;
  const randomHalf = () => _offsetOpt(halfOffset, o, roughnessGain);
  const randomFull = () => _offsetOpt(offset, o, roughnessGain);

  if (move) {
    if (overlay) {
      ops.push({
        op: 'move',
        data: [
          x1 + (preserveVertices ? 0 : randomHalf()),
          y1 + (preserveVertices ? 0 : randomHalf()),
        ],
      });
    } else {
      ops.push({
        op: 'move',
        data: [
          x1 + (preserveVertices ? 0 : randomFull()),
          y1 + (preserveVertices ? 0 : randomFull()),
        ],
      });
    }
  }

  if (overlay) {
    ops.push({
      op: 'bcurveTo',
      data: [
        midDispX + x1 + (x2 - x1) * divergePoint + randomHalf(),
        midDispY + y1 + (y2 - y1) * divergePoint + randomHalf(),
        midDispX + x1 + 2 * (x2 - x1) * divergePoint + randomHalf(),
        midDispY + y1 + 2 * (y2 - y1) * divergePoint + randomHalf(),
        x2 + (preserveVertices ? 0 : randomHalf()),
        y2 + (preserveVertices ? 0 : randomHalf()),
      ],
    });
  } else {
    ops.push({
      op: 'bcurveTo',
      data: [
        midDispX + x1 + (x2 - x1) * divergePoint + randomFull(),
        midDispY + y1 + (y2 - y1) * divergePoint + randomFull(),
        midDispX + x1 + 2 * (x2 - x1) * divergePoint + randomFull(),
        midDispY + y1 + 2 * (y2 - y1) * divergePoint + randomFull(),
        x2 + (preserveVertices ? 0 : randomFull()),
        y2 + (preserveVertices ? 0 : randomFull()),
      ],
    });
  }
  return ops;
}

function _doubleLine(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  o: ResolvedOptions,
): Op[] {
  const o1 = _line(x1, y1, x2, y2, o, true, false);
  if (o.disableMultiStroke) return o1;
  const o2 = _line(x1, y1, x2, y2, o, true, true);
  return o1.concat(o2);
}

// ---------------------------------------------------------------------------
// Linear path (open or closed polylines / rectangles)
// ---------------------------------------------------------------------------

function linearPath(points: Point[], close: boolean, o: ResolvedOptions): Op[] {
  const len = (points || []).length;
  if (len > 2) {
    let ops: Op[] = [];
    for (let i = 0; i < len - 1; i++) {
      ops = ops.concat(_doubleLine(points[i]![0]!, points[i]![1]!, points[i + 1]![0]!, points[i + 1]![1]!, o));
    }
    if (close) {
      ops = ops.concat(_doubleLine(points[len - 1]![0]!, points[len - 1]![1]!, points[0]![0]!, points[0]![1]!, o));
    }
    return ops;
  } else if (len === 2) {
    return _doubleLine(points[0]![0]!, points[0]![1]!, points[1]![0]!, points[1]![1]!, o);
  }
  return [];
}

// ---------------------------------------------------------------------------
// Curves (Catmull-Rom-ish → cubics)
// ---------------------------------------------------------------------------

function _curve(points: Point[], o: ResolvedOptions): Op[] {
  const len = points.length;
  const ops: Op[] = [];
  if (len > 3) {
    const s = 1 - o.curveTightness;
    ops.push({ op: 'move', data: [points[1]![0]!, points[1]![1]!] });
    for (let i = 1; i + 2 < len; i++) {
      const b1: Point = [
        points[i]![0]! + (s * points[i + 1]![0]! - s * points[i - 1]![0]!) / 6,
        points[i]![1]! + (s * points[i + 1]![1]! - s * points[i - 1]![1]!) / 6,
      ];
      const b2: Point = [
        points[i + 1]![0]! + (s * points[i]![0]! - s * points[i + 2]![0]!) / 6,
        points[i + 1]![1]! + (s * points[i]![1]! - s * points[i + 2]![1]!) / 6,
      ];
      const b3: Point = [points[i + 1]![0]!, points[i + 1]![1]!];
      ops.push({ op: 'bcurveTo', data: [b1[0], b1[1], b2[0], b2[1], b3[0], b3[1]] });
    }
  } else if (len === 3) {
    ops.push({ op: 'move', data: [points[1]![0]!, points[1]![1]!] });
    ops.push({
      op: 'bcurveTo',
      data: [points[1]![0]!, points[1]![1]!, points[2]![0]!, points[2]![1]!, points[2]![0]!, points[2]![1]!],
    });
  } else if (len === 2) {
    ops.push(..._doubleLine(points[0]![0]!, points[0]![1]!, points[1]![0]!, points[1]![1]!, o));
  }
  return ops;
}

function _curveWithOffset(points: Point[], offset: number, o: ResolvedOptions): Op[] {
  const ps: Point[] = [];
  ps.push([points[0]![0]! + _offsetOpt(offset, o), points[0]![1]! + _offsetOpt(offset, o)]);
  ps.push([points[0]![0]! + _offsetOpt(offset, o), points[0]![1]! + _offsetOpt(offset, o)]);
  for (let i = 1; i < points.length; i++) {
    ps.push([points[i]![0]! + _offsetOpt(offset, o), points[i]![1]! + _offsetOpt(offset, o)]);
    if (i === points.length - 1) {
      ps.push([points[i]![0]! + _offsetOpt(offset, o), points[i]![1]! + _offsetOpt(offset, o)]);
    }
  }
  return _curve(ps, o);
}

function curve(points: Point[], o: ResolvedOptions): Op[] {
  let o1 = _curveWithOffset(points, 1 * (1 + o.roughness * 0.2), o);
  if (!o.disableMultiStroke) {
    const o2 = _curveWithOffset(points, 1.5 * (1 + o.roughness * 0.22), cloneWithSeedPlus1(o));
    o1 = o1.concat(o2);
  }
  return o1;
}

// ---------------------------------------------------------------------------
// Ellipse
// ---------------------------------------------------------------------------

function _computeEllipsePoints(
  increment: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  offset: number,
  overlap: number,
  o: ResolvedOptions,
): Point[] {
  const allPoints: Point[] = [];
  const radOffset = _offsetOpt(0.5, o) - Math.PI / 2;

  allPoints.push([
    _offsetOpt(offset, o) + cx + 0.9 * rx * Math.cos(radOffset - increment),
    _offsetOpt(offset, o) + cy + 0.9 * ry * Math.sin(radOffset - increment),
  ]);
  for (let angle = radOffset; angle < Math.PI * 2 + radOffset - 0.01; angle += increment) {
    allPoints.push([
      _offsetOpt(offset, o) + cx + rx * Math.cos(angle),
      _offsetOpt(offset, o) + cy + ry * Math.sin(angle),
    ]);
  }
  allPoints.push([
    _offsetOpt(offset, o) + cx + rx * Math.cos(radOffset + Math.PI * 2 + overlap * 0.5),
    _offsetOpt(offset, o) + cy + ry * Math.sin(radOffset + Math.PI * 2 + overlap * 0.5),
  ]);
  allPoints.push([
    _offsetOpt(offset, o) + cx + 0.98 * rx * Math.cos(radOffset + overlap),
    _offsetOpt(offset, o) + cy + 0.98 * ry * Math.sin(radOffset + overlap),
  ]);
  allPoints.push([
    _offsetOpt(offset, o) + cx + 0.9 * rx * Math.cos(radOffset + overlap * 0.5),
    _offsetOpt(offset, o) + cy + 0.9 * ry * Math.sin(radOffset + overlap * 0.5),
  ]);
  return allPoints;
}

function ellipse(cx: number, cy: number, w: number, h: number, o: ResolvedOptions): Op[] {
  const psq = Math.sqrt(Math.PI * 2 * Math.sqrt((Math.pow(w / 2, 2) + Math.pow(h / 2, 2)) / 2));
  const stepCount = Math.ceil(Math.max(o.curveStepCount, (o.curveStepCount / Math.sqrt(200)) * psq));
  const increment = (Math.PI * 2) / stepCount;
  let rx = Math.abs(w / 2);
  let ry = Math.abs(h / 2);
  const curveFitRandomness = 1 - o.curveFitting;
  rx += _offsetOpt(rx * curveFitRandomness, o);
  ry += _offsetOpt(ry * curveFitRandomness, o);

  const overlap = increment * _offset(0.1, _offset(0.4, 1, o), o);
  const ap1 = _computeEllipsePoints(increment, cx, cy, rx, ry, 1, overlap, o);
  let ops = _curve(ap1, o);
  if (!o.disableMultiStroke) {
    // Ellipse continues the SAME randomizer stream (no reseed).
    const ap2 = _computeEllipsePoints(increment, cx, cy, rx, ry, 1.5, 0, o);
    ops = ops.concat(_curve(ap2, o));
  }
  return ops;
}

// ---------------------------------------------------------------------------
// Arc (rounded corners / cylinder caps)
// ---------------------------------------------------------------------------

function _arc(
  increment: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  strt: number,
  stp: number,
  offset: number,
  o: ResolvedOptions,
): Op[] {
  const radOffset = strt + _offsetOpt(0.1, o);
  const points: Point[] = [];
  points.push([
    _offsetOpt(offset, o) + cx + 0.9 * rx * Math.cos(radOffset - increment),
    _offsetOpt(offset, o) + cy + 0.9 * ry * Math.sin(radOffset - increment),
  ]);
  for (let angle = radOffset; angle <= stp; angle += increment) {
    points.push([
      _offsetOpt(offset, o) + cx + rx * Math.cos(angle),
      _offsetOpt(offset, o) + cy + ry * Math.sin(angle),
    ]);
  }
  points.push([cx + rx * Math.cos(stp), cy + ry * Math.sin(stp)]);
  points.push([cx + rx * Math.cos(stp), cy + ry * Math.sin(stp)]);
  return _curve(points, o);
}

function arc(
  cx: number,
  cy: number,
  w: number,
  h: number,
  start: number,
  stop: number,
  o: ResolvedOptions,
): Op[] {
  let rx = Math.abs(w / 2);
  let ry = Math.abs(h / 2);
  rx += _offsetOpt(rx * 0.01, o);
  ry += _offsetOpt(ry * 0.01, o);
  let strt = start;
  let stp = stop;
  while (strt < 0) {
    strt += Math.PI * 2;
    stp += Math.PI * 2;
  }
  if (stp - strt > Math.PI * 2) {
    strt = 0;
    stp = Math.PI * 2;
  }
  const ellipseInc = (Math.PI * 2) / o.curveStepCount;
  const arcInc = Math.min(ellipseInc / 2, (stp - strt) / 2);
  let ops = _arc(arcInc, cx, cy, rx, ry, strt, stp, 1, o);
  if (!o.disableMultiStroke) {
    ops = ops.concat(_arc(arcInc, cx, cy, rx, ry, strt, stp, 1.5, o));
  }
  return ops;
}

// ---------------------------------------------------------------------------
// Solid fill
// ---------------------------------------------------------------------------

function solidFill(points: Point[], o: ResolvedOptions): Op[] {
  const ops: Op[] = [];
  const len = points.length;
  if (len < 1) return ops;
  const offset = o.maxRandomnessOffset || 0;
  ops.push({
    op: 'move',
    data: [points[0]![0]! + _offsetOpt(offset, o), points[0]![1]! + _offsetOpt(offset, o)],
  });
  for (let i = 1; i < len; i++) {
    ops.push({
      op: 'lineTo',
      data: [points[i]![0]! + _offsetOpt(offset, o), points[i]![1]! + _offsetOpt(offset, o)],
    });
  }
  return ops;
}

// ---------------------------------------------------------------------------
// Ops -> SVG path string
// ---------------------------------------------------------------------------

function r2(v: number): number {
  return +v.toFixed(2);
}

function opsToPath(ops: Op[]): string {
  let path = '';
  for (const item of ops) {
    const d = item.data;
    switch (item.op) {
      case 'move':
        path += `M${r2(d[0]!)} ${r2(d[1]!)} `;
        break;
      case 'bcurveTo':
        path += `C${r2(d[0]!)} ${r2(d[1]!)}, ${r2(d[2]!)} ${r2(d[3]!)}, ${r2(d[4]!)} ${r2(d[5]!)} `;
        break;
      case 'lineTo':
        path += `L${r2(d[0]!)} ${r2(d[1]!)} `;
        break;
    }
  }
  return path.trim();
}

function toPoints(points: Array<{ x: number; y: number }>): Point[] {
  return points.map((p) => [p.x, p.y] as Point);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Excalidraw "artist" sloppiness (the middle of its three modes): roughness 1
 *  with roughjs default offsets, plus Excalidraw's own small-element damping
 *  (adjustRoughness) which is part of how artist mode renders. preserveVertices
 *  matches Excalidraw's rule (on when roughness < 2) and keeps ports/corners
 *  exact. */
export function sketchOpts(key: string, w?: number, h?: number): RoughOpts {
  let roughness = 1;
  if (w !== undefined && h !== undefined) {
    const minS = Math.min(Math.abs(w), Math.abs(h));
    const maxS = Math.max(Math.abs(w), Math.abs(h));
    if (!(minS >= 20 && maxS >= 50)) roughness = Math.min(roughness / (maxS < 10 ? 3 : 2), 2.5);
  }
  return { seed: seedFrom(key), roughness, preserveVertices: true };
}

export function seedFrom(key: string): number {
  // FNV-1a 32-bit over the UTF-16 code units.
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h = h >>> 0;
  h = h & 0x7fffffff;
  return h || 1;
}

export function roughLineD(x1: number, y1: number, x2: number, y2: number, o: RoughOpts): string {
  const ro = resolveOptions(o);
  return opsToPath(_doubleLine(x1, y1, x2, y2, ro));
}

export function roughLinearPathD(
  points: Array<{ x: number; y: number }>,
  close: boolean,
  o: RoughOpts,
): string {
  const ro = resolveOptions(o);
  return opsToPath(linearPath(toPoints(points), close, ro));
}

export function roughRectD(x: number, y: number, w: number, h: number, o: RoughOpts): string {
  const ro = resolveOptions(o);
  const corners: Point[] = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  return opsToPath(linearPath(corners, true, ro));
}

export function roughRoundedRectD(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  o: RoughOpts,
): string {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  // One shared randomizer across the whole shape; straight runs force
  // preserveVertices so the corners meet the arcs exactly.
  const ro = resolveOptions({ ...o, preserveVertices: true });
  const d = rr * 2;
  let ops: Op[] = [];
  // top run
  ops = ops.concat(_doubleLine(x + rr, y, x + w - rr, y, ro));
  // top-right corner
  ops = ops.concat(arc(x + w - rr, y + rr, d, d, -Math.PI / 2, 0, ro));
  // right run
  ops = ops.concat(_doubleLine(x + w, y + rr, x + w, y + h - rr, ro));
  // bottom-right corner
  ops = ops.concat(arc(x + w - rr, y + h - rr, d, d, 0, Math.PI / 2, ro));
  // bottom run (right -> left)
  ops = ops.concat(_doubleLine(x + w - rr, y + h, x + rr, y + h, ro));
  // bottom-left corner
  ops = ops.concat(arc(x + rr, y + h - rr, d, d, Math.PI / 2, Math.PI, ro));
  // left run (bottom -> top)
  ops = ops.concat(_doubleLine(x, y + h - rr, x, y + rr, ro));
  // top-left corner
  ops = ops.concat(arc(x + rr, y + rr, d, d, Math.PI, (3 * Math.PI) / 2, ro));
  return opsToPath(ops);
}

export function roughEllipseD(cx: number, cy: number, w: number, h: number, o: RoughOpts): string {
  const ro = resolveOptions(o);
  return opsToPath(ellipse(cx, cy, w, h, ro));
}

export function roughArcD(
  cx: number,
  cy: number,
  w: number,
  h: number,
  start: number,
  stop: number,
  o: RoughOpts,
): string {
  const ro = resolveOptions(o);
  return opsToPath(arc(cx, cy, w, h, start, stop, ro));
}

export function roughCurveD(points: Array<{ x: number; y: number }>, o: RoughOpts): string {
  const ro = resolveOptions(o);
  return opsToPath(curve(toPoints(points), ro));
}

export function solidFillD(points: Array<{ x: number; y: number }>, o: RoughOpts): string {
  const ro = resolveOptions(o);
  return opsToPath(solidFill(toPoints(points), ro));
}

export function roughArrowheadD(
  prev: { x: number; y: number },
  tip: { x: number; y: number },
  o: RoughOpts,
): string {
  const dx = tip.x - prev.x;
  const dy = tip.y - prev.y;
  const length = Math.hypot(dx, dy) || 1e-6;
  const dirX = dx / length;
  const dirY = dy / length;
  const size = 25;
  const minSize = Math.min(size, length * 0.5);

  // Back point along the shaft, then rotate around the tip by ±20°.
  const backX = tip.x - dirX * minSize;
  const backY = tip.y - dirY * minSize;
  const theta = (20 * Math.PI) / 180;

  const rotate = (px: number, py: number, angle: number): Point => {
    const rx = px - tip.x;
    const ry = py - tip.y;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [tip.x + rx * c - ry * s, tip.y + rx * s + ry * c];
  };

  const barb1 = rotate(backX, backY, theta);
  const barb2 = rotate(backX, backY, -theta);

  // Cap roughness; preserveVertices keeps the tip touching the port.
  const ro = resolveOptions({
    ...o,
    roughness: Math.min(1, o.roughness ?? 1),
    preserveVertices: true,
  });

  let ops: Op[] = [];
  ops = ops.concat(_doubleLine(barb1[0], barb1[1], tip.x, tip.y, ro));
  ops = ops.concat(_doubleLine(barb2[0], barb2[1], tip.x, tip.y, ro));
  return opsToPath(ops);
}
