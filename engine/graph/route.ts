/**
 * Orthogonal edge routing helpers — Phase 1 (extended in Phase 2).
 *
 * Pure geometry: given a sequence of points (ports + corridor waypoints), build
 * an SVG path `d` string, compute a label anchor, and offset parallel runs.
 * The workflow/architecture layouts decide *which* ports to use; this module
 * only draws the polylines.
 */
import { maxLineWidth } from '../core/text';

export interface Pt { x: number; y: number; }

/** Build an SVG path `d` string from a polyline of points. */
export function buildPath(points: Pt[]): string {
  if (points.length === 0) return '';
  let d = `M ${round(points[0]!.x)} ${round(points[0]!.y)}`;
  for (let i = 1; i < points.length; i++) {
    d += ` L ${round(points[i]!.x)} ${round(points[i]!.y)}`;
  }
  return d;
}

/** A 3-segment orthogonal elbow through a corridor at `corridorY`. */
export function elbowPath(src: Pt, dst: Pt, corridorY: number): Pt[] {
  return [src, { x: src.x, y: corridorY }, { x: dst.x, y: corridorY }, dst];
}

/**
 * Side-channel path for a back edge: exit the source side, run to a vertical
 * channel at `channelX`, travel to the target's row, enter the target side.
 */
export function backEdgePath(
  srcSide: Pt,
  dstSide: Pt,
  channelX: number,
): Pt[] {
  return [
    srcSide,
    { x: channelX, y: srcSide.y },
    { x: channelX, y: dstSide.y },
    dstSide,
  ];
}

/** Midpoint of the longest (horizontal) run in a polyline — good label anchor. */
export function labelAnchor(points: Pt[]): Pt {
  if (points.length === 1) return points[0]!;
  // find the longest segment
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

/** Allocate distinct corridor/channel offsets so parallel runs don't overlap. */
export function offsetIndex(existing: number[], base: number, pitch: number): number {
  let k = 0;
  while (existing.includes(k)) k++;
  existing.push(k);
  return base + pitch * k;
}

/** Width of a label's background halo (white rect behind the text). */
export function labelHaloWidth(text: string, fontSize = 11): number {
  return maxLineWidth(text, fontSize) + 8;
}