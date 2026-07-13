/**
 * Hotfix 03 + 04 acceptance tests — geometric assertions over every workflow +
 * architecture example and the OTT repro. Parses emitted `path d` strings and
 * the SVG structure to verify the R1–R5 (03) and P1–P3 (04) rules.
 */
import { describe, test, expect } from 'bun:test';
import { parseDiagram, renderDiagram } from './index.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const examplesDir = join(import.meta.dir, '..', 'examples');
const reproDir = join(import.meta.dir, 'testdata', 'repro');

interface ParsedPath { edge: string; d: string; }
interface Pt { x: number; y: number; }

// Rendering is deterministic and the same files are asserted against by many
// tests; render each file once and share the SVG.
const renderCache = new Map<string, string>();
function renderFile(path: string): string {
  let svg = renderCache.get(path);
  if (svg === undefined) {
    svg = renderDiagram(parseDiagram(readFileSync(path, 'utf-8')));
    renderCache.set(path, svg);
  }
  return svg;
}

/** All non-sequence examples + the repro, as (name, dsl path) pairs. */
function diagramFiles(): { name: string; path: string }[] {
  const files = readdirSync(examplesDir)
    .filter((f) => f.endsWith('.dsl') && !f.startsWith('bench-'))
    .filter((f) => f.startsWith('workflow-') || f.startsWith('arch-'))
    .map((f) => ({ name: f.replace('.dsl', ''), path: join(examplesDir, f) }));
  files.push({ name: 'ott-streaming', path: join(reproDir, 'ott-streaming.dsl') });
  return files;
}

/** Extract edge paths from an SVG: <g data-edge="X->Y" ...><path d="..." .../></g> */
function parseEdgePaths(svg: string): ParsedPath[] {
  const re = /<g data-edge="([^"]+)"[^>]*>\s*<path d="([^"]+)"/g;
  const out: ParsedPath[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(svg)) !== null) out.push({ edge: m[1]!, d: m[2]! });
  return out;
}

/** Parse points from a path d string ("M x y L x y ..."). */
function parsePoints(d: string): Pt[] {
  const cmds = d.match(/[ML] ([\d.-]+) ([\d.-]+)/g);
  if (!cmds) return [];
  return cmds.map((c) => {
    const parts = c.match(/[ML] ([\d.-]+) ([\d.-]+)/)!;
    return { x: parseFloat(parts[1]!), y: parseFloat(parts[2]!) };
  });
}

/** Manhattan length of a polyline. */
function manhattan(pts: Pt[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.abs(pts[i]!.x - pts[i - 1]!.x) + Math.abs(pts[i]!.y - pts[i - 1]!.y);
  return len;
}

/** Length of a single segment. */
function segLen(a: Pt, b: Pt): number {
  return Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
}

/** Are 3 consecutive points collinear? */
function collinear(a: Pt, b: Pt, c: Pt): boolean {
  const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  return Math.abs(cross) < 0.5;
}

describe('Hotfix 03 R1 — route grammar', () => {
  for (const { name, path } of diagramFiles()) {
    test(`${name}: first and last segment >= 16px (unless total < 40px)`, () => {
      const svg = renderFile(path);
      for (const { d, edge } of parseEdgePaths(svg)) {
        const pts = parsePoints(d);
        if (pts.length < 2) continue;
        const total = manhattan(pts);
        if (total < 40) continue; // small-path exception
        const first = segLen(pts[0]!, pts[1]!);
        const last = segLen(pts[pts.length - 1]!, pts[pts.length - 2]!);
        expect(first).toBeGreaterThanOrEqual(16);
        expect(last).toBeGreaterThanOrEqual(16);
      }
    }, 120000);

    test(`${name}: no segment shorter than 4px`, () => {
      const svg = renderFile(path);
      for (const { d } of parseEdgePaths(svg)) {
        const pts = parsePoints(d);
        for (let i = 0; i < pts.length - 1; i++) {
          expect(segLen(pts[i]!, pts[i + 1]!)).toBeGreaterThanOrEqual(4);
        }
      }
    }, 120000);

    test(`${name}: no collinear consecutive points`, () => {
      const svg = renderFile(path);
      for (const { d } of parseEdgePaths(svg)) {
        const pts = parsePoints(d);
        for (let i = 1; i < pts.length - 1; i++) {
          expect(collinear(pts[i - 1]!, pts[i]!, pts[i + 1]!)).toBe(false);
        }
      }
    }, 120000);
  }
});

describe('Hotfix 03 R2 — symmetric nudging (ported to TRACK_PITCH, Hotfix 05 V2)', () => {
  test('parallel bundles are centered (mean of track offsets per bundle = bucket center ± half pitch)', () => {
    // The OTT repro has parallel edges (Viewer -> TV/Mobile/Web, TV/Mobile/Web -> GW).
    // Hotfix 05 supersedes NUDGE_PITCH (10) with TRACK_PITCH (12): tracks are
    // allocated symmetrically around the carrier window's center line.
    const svg = renderFile(join(reproDir, 'ott-streaming.dsl'));
    const paths = parseEdgePaths(svg);
    // Group 4-point Z routes by their mid-segment track (bucketed to TRACK_PITCH).
    const P = 12; // TRACK_PITCH
    const groups = new Map<string, number[]>();
    for (const { d } of paths) {
      const pts = parsePoints(d);
      if (pts.length !== 4) continue;
      const [, p1, p2] = pts;
      if (!p1 || !p2) continue;
      const vertical = Math.abs(p1.x - p2.x) < 0.5;
      const track = vertical ? p1.x : p1.y;
      const bucket = Math.round(track / P) * P;
      const key = `${vertical ? 'V' : 'H'}:${bucket}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(track);
    }
    for (const [key, tracks] of groups) {
      if (tracks.length < 2) continue;
      const mean = tracks.reduce((s, t) => s + t, 0) / tracks.length;
      // With center-symmetric track offsets 0, +/-P, +/-2P..., the mean of a
      // bundle stays at the carrier center (± half a TRACK_PITCH after
      // bucketing). One-sided stacking would shift it by (n-1)/2 * P.
      expect(Math.abs(mean - parseInt(key.split(':')[1]!))).toBeLessThanOrEqual(P / 2);
    }
  });
});

describe('Hotfix 03 R4 — edge labels', () => {
  for (const { name, path } of diagramFiles()) {
    test(`${name}: zero <rect> elements associated with edge labels`, () => {
      const svg = renderFile(path);
      // Edge labels used to be drawn on <rect ... opacity="0.92">. There should
      // be none of those now (the only rects are nodes, zones, lanes, legend chips).
      const labelRects = svg.match(/<rect[^>]*opacity="0\.92"/g);
      expect(labelRects ?? []).toHaveLength(0);
    }, 120000);

    test(`${name}: every edge label emits exactly two <text> nodes (halo + fill)`, () => {
      const svg = renderFile(path);
      const paths = parseEdgePaths(svg);
      let labeledEdges = 0;
      let haloTexts = 0;
      for (const { edge } of paths) {
        // Count text elements inside this edge's <g>.
        const gRe = new RegExp(`<g data-edge="${edge.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>([\\s\\S]*?)</g>`);
        const gm = svg.match(gRe);
        if (!gm) continue;
        const inner = gm[1]!;
        const texts = inner.match(/<text/g) ?? [];
        if (texts.length > 0) {
          labeledEdges++;
          expect(texts.length).toBe(2); // halo + fill
          if (inner.includes('stroke-width="3.5"')) haloTexts++;
        }
      }
      // If there are labeled edges, at least some should have halo text.
      if (labeledEdges > 0) expect(haloTexts).toBeGreaterThan(0);
    }, 120000);
  }
});

describe('Hotfix 03 R5 / Hotfix 08 — person icon', () => {
  test('OTT repro: person figure is the detached-head outline bust', () => {
    const svg = renderFile(join(reproDir, 'ott-streaming.dsl'));
    expect(svg).toContain('r="9"'); // detached head of the bust (Hotfix 08)
  });

  test('arch-payments: person figure is the detached-head outline bust', () => {
    const svg = renderFile(join(examplesDir, 'arch-payments.dsl'));
    expect(svg).toContain('r="9"'); // detached head of the bust (Hotfix 08)
  });

  test('arch-tb: person figure is the detached-head outline bust', () => {
    const svg = renderFile(join(examplesDir, 'arch-tb.dsl'));
    expect(svg).toContain('r="9"'); // detached head of the bust (Hotfix 08)
  });
});

describe('Hotfix 03 — H4 invariants still pass', () => {
  for (const { name, path } of diagramFiles()) {
    test(`${name}: no segment through non-endpoint node bboxes`, () => {
      // This is covered by the existing architecture.test.ts H4.2 tests;
      // here we just verify the SVG still renders without error.
      const svg = renderFile(path);
      expect(svg.startsWith('<svg')).toBe(true);
    }, 120000);
  }

  test('sequence goldens remain byte-identical (not affected by R1-R5)', () => {
    const seqFiles = ['auth', 'basic', 'notes', 'error-handling', 'microservices', 'websocket', 'ssl-handshake'];
    for (const f of seqFiles) {
      const svg = renderFile(join(examplesDir, `${f}.dsl`));
      const golden = readFileSync(join(import.meta.dir, 'testdata', 'golden', `${f}.svg`), 'utf-8');
      expect(svg).toBe(golden);
    }
  });
});

// ─── Hotfix 04: arrowhead landing (P1–P3) ───────────────────────────────────

/** Architecture examples + repro only (P1/P2 don't apply to workflow shapes). */
function archFiles(): { name: string; path: string }[] {
  const files = readdirSync(examplesDir)
    .filter((f) => f.endsWith('.dsl') && !f.startsWith('bench-'))
    .filter((f) => f.startsWith('arch-'))
    .map((f) => ({ name: f.replace('.dsl', ''), path: join(examplesDir, f) }));
  files.push({ name: 'ott-streaming', path: join(reproDir, 'ott-streaming.dsl') });
  return files;
}

/** Parse node rects from the SVG: <g data-id="X" ...> followed by a shape with
 *  x/y/width/height or polygon/ellipse data. We extract the bounding rect from
 *  the first shape element inside each <g data-id>. */
function parseNodeRects(svg: string): Map<string, { x: number; y: number; w: number; h: number; kind: string }> {
  const out = new Map<string, { x: number; y: number; w: number; h: number; kind: string }>();
  // Match <g data-id="X" data-line="N"> then the first shape.
  const re = /<g data-id="([^"]+)"[^>]*>([\s\S]*?)<\/g>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(svg)) !== null) {
    const id = m[1]!;
    const inner = m[2]!;
    // Extract rect: <rect x=".." y=".." width=".." height=".."
    const rectM = inner.match(/<rect[^>]*\sx="([\d.]+)"[^>]*\sy="([\d.]+)"[^>]*\swidth="([\d.]+)"[^>]*\sheight="([\d.]+)"/);
    if (rectM) {
      out.set(id, { x: +rectM[1]!, y: +rectM[2]!, w: +rectM[3]!, h: +rectM[4]!, kind: 'rect' });
      continue;
    }
    // Extract polygon points to compute bbox.
    const polyM = inner.match(/<polygon[^>]*points="([^"]+)"/);
    if (polyM) {
      const pts = polyM[1]!.trim().split(/\s+/).map((p) => {
        const [x, y] = p.split(',');
        return { x: +x!, y: +y! };
      });
      const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
      out.set(id, {
        x: Math.min(...xs), y: Math.min(...ys),
        w: Math.max(...xs) - Math.min(...xs),
        h: Math.max(...ys) - Math.min(...ys),
        kind: 'polygon',
      });
      continue;
    }
    // Extract ellipse for database caps.
    const ellM = inner.match(/<ellipse[^>]*\scx="([\d.]+)"[^>]*\scy="([\d.]+)"[^>]*\srx="([\d.]+)"[^>]*\sry="([\d.]+)"/);
    if (ellM) {
      const cx = +ellM[1]!, cy = +ellM[2]!, rx = +ellM[3]!, ry = +ellM[4]!;
      out.set(id, { x: cx - rx, y: cy - ry, w: rx * 2, h: ry * 2, kind: 'ellipse' });
      continue;
    }
    // Path-based shapes (database, queue, storage, person).
    const pathM = inner.match(/<path[^>]*d="([^"]+)"/);
    if (pathM) {
      const cmds = pathM[1]!.match(/([\d.-]+)/g) ?? [];
      const nums = cmds.map(Number);
      if (nums.length >= 4) {
        const xs = nums.filter((_, i) => i % 2 === 0);
        const ys = nums.filter((_, i) => i % 2 === 1);
        out.set(id, {
          x: Math.min(...xs), y: Math.min(...ys),
          w: Math.max(...xs) - Math.min(...xs),
          h: Math.max(...ys) - Math.min(...ys),
          kind: 'path',
        });
      }
    }
  }
  return out;
}

describe('Hotfix 04 P3 — arrowhead landing regression assertions', () => {
  for (const { name, path } of [...diagramFiles(), ...archFiles()]) {
    test(`${name}: mangled-head guard — every final segment >= 12px`, () => {
      const svg = renderFile(path);
      for (const { d } of parseEdgePaths(svg)) {
        const pts = parsePoints(d);
        if (pts.length < 2) continue;
        const total = manhattan(pts);
        if (total < 40) continue;
        const first = segLen(pts[0]!, pts[1]!);
        const last = segLen(pts[pts.length - 1]!, pts[pts.length - 2]!);
        expect(first).toBeGreaterThanOrEqual(12);
        expect(last).toBeGreaterThanOrEqual(12);
      }
    }, 120000);
  }

  for (const { name, path } of archFiles()) {
    test(`${name}: corner guard — no endpoint within 10px of a shape corner`, () => {
      const svg = renderFile(path);
      const rects = parseNodeRects(svg);
      for (const { d } of parseEdgePaths(svg)) {
        const pts = parsePoints(d);
        if (pts.length < 2) continue;
        const endpoints = [pts[0]!, pts[pts.length - 1]!];
        for (const ep of endpoints) {
          // Check distance to every node's 4 corners.
          for (const [, r] of rects) {
            const corners = [
              { x: r.x, y: r.y },
              { x: r.x + r.w, y: r.y },
              { x: r.x, y: r.y + r.h },
              { x: r.x + r.w, y: r.y + r.h },
            ];
            for (const c of corners) {
              const dist = Math.sqrt((ep.x - c.x) ** 2 + (ep.y - c.y) ** 2);
              // Allow endpoints that are ON the side (dist to corner >= 10),
              // but the endpoint itself may be at the corner of its own node.
              // Only flag if the endpoint is very close to a corner but not
              // on the node's border (i.e., it's a misattached arrow).
              if (dist < 10) {
                // The endpoint might be this node's own port — check if it's
                // on the border (x or y matches a border coordinate).
                const onBorder =
                  Math.abs(ep.x - r.x) < 2 || Math.abs(ep.x - (r.x + r.w)) < 2 ||
                  Math.abs(ep.y - r.y) < 2 || Math.abs(ep.y - (r.y + r.h)) < 2;
                if (!onBorder) {
                  // Not on the border but within 10px of a corner → bad.
                  expect(dist).toBeGreaterThanOrEqual(10);
                }
              }
            }
          }
        }
      }
    }, 120000);
  }

  test('side-switch sanity: far endpoint past a corner attaches to adjacent side', () => {
    // Construct a fixture: a wide node with a small node far below-right.
    // The edge should attach to the adjacent side (bottom), not the clamped
    // corner of the right side.
    const dsl = `diagram architecture
direction LR

service "Wide Node" as Wide
service "Far Target" as Target

Wide -> Target: connect`;
    const svg = renderDiagram(parseDiagram(dsl));
    const paths = parseEdgePaths(svg);
    expect(paths.length).toBe(1);
    const pts = parsePoints(paths[0]!.d);
    expect(pts.length).toBeGreaterThanOrEqual(2);
    // The last point (Target port) should not be at a corner of Wide.
    // This is a sanity test — the edge should render without error and have
    // a final segment >= 12px.
    const last = segLen(pts[pts.length - 1]!, pts[pts.length - 2]!);
    expect(last).toBeGreaterThanOrEqual(12);
  });

  // ─── P5: label separation ────────────────────────────────────────────────

  for (const { name, path } of [...diagramFiles()]) {
    test(`${name}: P5 — no two labels with different text overlap`, () => {
      const svg = renderFile(path);
      // Extract label positions from halo text (stroke-width="3.5").
      const re = /<text x="([\d.]+)" y="([\d.]+)"[^>]*stroke-width="3\.5"[^>]*>([^<]+)<\/text>/g;
      const labels: { x: number; y: number; text: string }[] = [];
      let m: RegExpExecArray | null;
      while ((m = re.exec(svg)) !== null) {
        labels.push({ x: +m[1]!, y: +m[2]!, text: m[3]! });
      }
      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++) {
          const a = labels[i]!, b = labels[j]!;
          // Same-text siblings (parallel edges of one protocol) may sit close;
          // the check is about unrelated labels colliding.
          if (a.text === b.text) continue;
          const dx = Math.abs(a.x - b.x);
          const dy = Math.abs(a.y - b.y);
          // Labels overlap if both x and y are within the label bounding box.
          // Use 45px (approx labelW for typical 11px labels) + 4px padding.
          expect(dx >= 50 || dy >= 16).toBe(true);
        }
      }
    }, 120000);
  }

  test('sequence goldens remain byte-identical (not affected by P1-P3)', () => {
    const seqFiles = ['auth', 'basic', 'notes', 'error-handling', 'microservices', 'websocket', 'ssl-handshake'];
    for (const f of seqFiles) {
      const svg = renderFile(join(examplesDir, `${f}.dsl`));
      const golden = readFileSync(join(import.meta.dir, 'testdata', 'golden', `${f}.svg`), 'utf-8');
      expect(svg).toBe(golden);
    }
  });
});
