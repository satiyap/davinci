/**
 * Architecture SVG renderer — Phase 2.
 *
 * Paints nested zones (outermost→innermost backgrounds), then edges, then
 * nodes (person/actor, service/app/gateway boxes, database/cache cylinders,
 * queue, storage, function, external, node), then the layer legend, then the
 * title. Traceability via data-id/data-line; root data-davinci-type="architecture".
 */
import type { ArchitectureModel, Theme, ArchNode, ArchNodeKind } from '../types';
import { getTheme } from '../themes';
import { renderLayerLegend } from '../core/legend';
import { FONT_FAMILY, maxLineWidth } from '../core/text';
import { NODE_NAME, EDGE_LABEL, STEREO_TAG, TITLE, ZONE_LABEL, zoneColors, filledArrowMarker, crossArrowMarker, openArrowMarker, emphasisArrowMarker, applyThemeFont } from '../core/style';
import { buildPath, round } from '../graph/route';
import { sketchOpts, roughLineD, roughLinearPathD, roughRoundedRectD, roughEllipseD, roughArcD, roughCurveD, roughArrowheadD } from '../core/rough';
import { layoutArchitecture, resolveLayerStyle, type ArchNodeRect } from './layout';
import { getZonePreset } from './zone-presets';
import { resolveIcon } from '../icons/registry';
import { hasExplicitLayer, mergedLayerStyles } from './default-layers';

const NODE_FONT = NODE_NAME.size;
const LABEL_FONT = EDGE_LABEL.size;

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function multiline(text: string, x: number, y: number, fill: string, fontSize: number = NODE_FONT, anchor: 'middle' | 'start' = 'middle', weight?: number): string {
  const lines = text.split('\n');
  const lineH = fontSize * 1.3;
  const start = y - ((lines.length - 1) * lineH) / 2;
  const w = weight ? ` font-weight="${weight}"` : '';
  return lines
    .map((ln, i) => `<text x="${round(x)}" y="${round(start + i * lineH + fontSize * 0.36)}" font-family="${FONT_FAMILY}" font-size="${fontSize}"${w} fill="${fill}" text-anchor="${anchor}">${esc(ln)}</text>`)
    .join('');
}

/** Per-kind stroke colors (mockup-aligned, Hotfix 02 S3.1). */
const KIND_STROKE: Record<ArchNodeKind, string> = {
  person: '#475569', actor: '#475569', service: '#6366F1', app: '#0284C7',
  gateway: '#0284C7', database: '#16A34A', cache: '#16A34A', queue: '#D97706',
  storage: '#64748B', function: '#6366F1', external: '#94A3B8', node: '#64748B',
};

/** Per-kind fills: white by default; person slate-tint; external near-white. */
const KIND_FILL: Partial<Record<ArchNodeKind, string>> = {
  person: '#F1F5F9', actor: '#F1F5F9', external: '#F8FAFC',
};

/** Open Color tints for the casual (sketch) theme — EDA-visuals role colors. */
const KIND_FILL_SKETCH: Partial<Record<ArchNodeKind, string>> = {
  service: '#eebefa', function: '#eebefa',   // grape — producers/services
  app: '#a5d8ff',                            // blue — client apps
  gateway: '#ffd8a8',                        // orange
  database: '#b2f2bb', cache: '#b2f2bb',     // green — stores
  queue: '#ffec99',                          // yellow — channels
  storage: '#96f2d7',                        // teal
  external: '#ffffff', person: '#ffffff', actor: '#ffffff', node: '#f8f9fa',
};

const STEREOTYPES: Partial<Record<ArchNodeKind, string>> = {
  service: '«service»', app: '«app»', cache: '«cache»', function: '«fn»',
  gateway: '«gateway»',
};

/**
 * Node stroke precedence (S3.1): explicit #color → layer palette → kind map →
 * theme default. The kind map used to be shadowed by theme.archNodeStroke, so
 * every un-layered node rendered the same blue; this restores per-kind color.
 */
function nodeStroke(node: ArchNode, theme: Theme, model: ArchitectureModel): string {
  if (node.border?.color) return node.border.color;
  const ls = resolveLayerStyle(model, node.id);
  if (ls) return ls.primary;
  // Sketch theme: ink outlines everywhere — skip the per-kind palette so the
  // hand-drawn look reads as monochrome line-art with tinted fills.
  if (theme.sketch) return theme.archNodeStroke ?? '#64748B';
  return KIND_STROKE[node.kind] ?? theme.archNodeStroke ?? '#64748B';
}

function nodeFill(node: ArchNode, theme: Theme, model: ArchitectureModel): string {
  if (node.fill && node.fill !== 'none') return node.fill;
  const ls = resolveLayerStyle(model, node.id);
  if (ls) return ls.background;
  if (theme.sketch) return KIND_FILL_SKETCH[node.kind] ?? theme.archNodeFill ?? '#ffffff';
  return KIND_FILL[node.kind] ?? theme.archNodeFill ?? '#ffffff';
}

type XY = { x: number; y: number };

/** Sample a cubic bezier into `n+1` evenly-spaced points (t = 0..1). */
function sampleCubic(p0: XY, c1: XY, c2: XY, p3: XY, n: number): XY[] {
  const pts: XY[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, mt = 1 - t;
    const a = mt * mt * mt, b = 3 * mt * mt * t, c = 3 * mt * t * t, d = t * t * t;
    pts.push({ x: a * p0.x + b * c1.x + c * c2.x + d * p3.x, y: a * p0.y + b * c1.y + c * c2.y + d * p3.y });
  }
  return pts;
}

/** Paint a node shape at (x,y,w,h). */
function paintShape(node: ArchNode, r: ArchNodeRect, stroke: string, fill: string, sketch = false): string {
  const { x, y, w, h } = r;
  const sw = node.border?.width ?? 1.5;
  const dash = node.border?.dash && node.border.dash !== 'solid' ? ` stroke-dasharray="${node.border.dash === 'dashed' ? '5 3' : '2 2'}"` : '';
  const externalDash = node.kind === 'external' ? ' stroke-dasharray="5 4"' : dash;

  if (sketch) return paintShapeSketch(node, r, stroke, fill, dash);

  const common = `fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash}`;
  switch (node.kind) {
    case 'person':
    case 'actor': {
      // Detached-head outline bust (Hotfix 08): a free-floating head above a
      // flat-based shoulder dome — the line-art "User" figure. The planner
      // may grow the rect past the measured 44+6+textH (port capacity);
      // center the bust+label group in the real rect so the label stays
      // tucked under the shoulders instead of drifting to the rect bottom.
      const cx = x + w / 2;
      const textH = (node.name || node.id).split('\n').length * NODE_FONT * 1.3;
      const ty = y + Math.max(0, (h - (44 + 6 + textH)) / 2);
      return `<circle cx="${round(cx)}" cy="${round(ty + 11)}" r="9" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`
        + `<path d="M ${round(cx - 19)} ${round(ty + 44)} C ${round(cx - 19)} ${round(ty + 30)}, ${round(cx - 11)} ${round(ty + 23)}, ${round(cx)} ${round(ty + 23)} C ${round(cx + 11)} ${round(ty + 23)}, ${round(cx + 19)} ${round(ty + 30)}, ${round(cx + 19)} ${round(ty + 44)} Z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
    }
    case 'database':
    case 'cache': {
      const capH = 8;
      return `<path d="M ${round(x)},${round(y + capH)} L ${round(x)},${round(y + h - capH)} Q ${round(x)},${round(y + h)} ${round(x + w / 2)},${round(y + h)} Q ${round(x + w)},${round(y + h)} ${round(x + w)},${round(y + h - capH)} L ${round(x + w)},${round(y + capH)}" ${common}/>` +
        `<ellipse cx="${round(x + w / 2)}" cy="${round(y + capH)}" rx="${round(w / 2)}" ry="${capH}" ${common}/>`;
    }
    case 'queue': {
      const capW = 10;
      return `<path d="M ${round(x + capW)},${round(y)} L ${round(x + w - capW)},${round(y)} Q ${round(x + w)},${round(y)} ${round(x + w)},${round(y + h / 2)} Q ${round(x + w)},${round(y + h)} ${round(x + w - capW)},${round(y + h)} L ${round(x + capW)},${round(y + h)} Q ${round(x)},${round(y + h)} ${round(x)},${round(y + h / 2)} Q ${round(x)},${round(y)} ${round(x + capW)},${round(y)} Z" ${common}/>`;
    }
    case 'gateway':
      // Rounded box like service/app (the hexagon read as off-style next to
      // the other nodes); the «gateway» stereotype carries the semantics.
      return `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="8" ${common}/>`;
    case 'storage': {
      const fold = 12;
      return `<path d="M ${round(x)},${round(y)} L ${round(x + w - fold)},${round(y)} L ${round(x + w)},${round(y + fold)} L ${round(x + w)},${round(y + h)} L ${round(x)},${round(y + h)} Z" ${common}/>` +
        `<path d="M ${round(x + w - fold)},${round(y)} L ${round(x + w - fold)},${round(y + fold)} L ${round(x + w)},${round(y + fold)}" fill="none" stroke="${stroke}" stroke-width="${sw}"/>`;
    }
    case 'external':
      return `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${externalDash}/>`;
    case 'service':
    case 'app':
    case 'function':
      return `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="8" ${common}/>`;
    case 'node':
    default:
      return `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="4" ${common}/>`;
  }
}

/**
 * Hand-drawn (roughjs-style) node painter for the casual theme. Each kind paints
 * the ORIGINAL crisp geometry first as a solid fill (`fill`, no stroke), then
 * rough outline path(s) on top in ink — the Excalidraw solid-fill look. The
 * rough seed is derived from the node id so renders stay deterministic.
 */
function paintShapeSketch(node: ArchNode, r: ArchNodeRect, stroke: string, fill: string, dash: string): string {
  const { x, y, w, h } = r;
  const opts = sketchOpts(node.id, w, h);
  const dashed = dash !== '';
  const rectOpts = dashed ? { ...sketchOpts(node.id, w, h), disableMultiStroke: true } : opts;
  // Ink stroke attributes shared by every rough outline path.
  const rs = (dashAttr = '') => `stroke="${stroke}" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"${dashAttr}`;
  const cx = x + w / 2;

  switch (node.kind) {
    case 'person':
    case 'actor': {
      const textH = (node.name || node.id).split('\n').length * NODE_FONT * 1.3;
      const ty = y + Math.max(0, (h - (44 + 6 + textH)) / 2);
      const p0: XY = { x: cx - 19, y: ty + 44 };
      const p1: XY = { x: cx, y: ty + 23 };
      const p2: XY = { x: cx + 19, y: ty + 44 };
      const bust = sampleCubic(p0, { x: cx - 19, y: ty + 30 }, { x: cx - 11, y: ty + 23 }, p1, 7)
        .concat(sampleCubic(p1, { x: cx + 11, y: ty + 23 }, { x: cx + 19, y: ty + 30 }, p2, 7).slice(1));
      // crisp fills (head + bust)
      let out = `<circle cx="${round(cx)}" cy="${round(ty + 11)}" r="9" fill="${fill}" stroke="none"/>`;
      out += `<path d="M ${round(cx - 19)} ${round(ty + 44)} C ${round(cx - 19)} ${round(ty + 30)}, ${round(cx - 11)} ${round(ty + 23)}, ${round(cx)} ${round(ty + 23)} C ${round(cx + 11)} ${round(ty + 23)}, ${round(cx + 19)} ${round(ty + 30)}, ${round(cx + 19)} ${round(ty + 44)} Z" fill="${fill}" stroke="none"/>`;
      // rough strokes: head ellipse, bust curve, flat base
      out += `<path d="${roughEllipseD(cx, ty + 11, 18, 18, sketchOpts(node.id, 18, 18))}" ${rs()}/>`;
      out += `<path d="${roughCurveD(bust, opts)}" ${rs()}/>`;
      out += `<path d="${roughLineD(p2.x, p2.y, p0.x, p0.y, opts)}" ${rs()}/>`;
      return out;
    }
    case 'database':
    case 'cache': {
      const capH = 8;
      const body = `M ${round(x)},${round(y + capH)} L ${round(x)},${round(y + h - capH)} Q ${round(x)},${round(y + h)} ${round(x + w / 2)},${round(y + h)} Q ${round(x + w)},${round(y + h)} ${round(x + w)},${round(y + h - capH)} L ${round(x + w)},${round(y + capH)}`;
      let out = `<path d="${body}" fill="${fill}" stroke="none"/>`;
      out += `<ellipse cx="${round(x + w / 2)}" cy="${round(y + capH)}" rx="${round(w / 2)}" ry="${capH}" fill="${fill}" stroke="none"/>`;
      out += `<path d="${roughLineD(x, y + capH, x, y + h - capH, opts)}" ${rs()}/>`;
      out += `<path d="${roughLineD(x + w, y + capH, x + w, y + h - capH, opts)}" ${rs()}/>`;
      out += `<path d="${roughArcD(x + w / 2, y + h - capH, w, capH * 2, 0, Math.PI, sketchOpts(node.id, w, capH * 2))}" ${rs()}/>`;
      out += `<path d="${roughEllipseD(x + w / 2, y + capH, w, capH * 2, sketchOpts(node.id, w, capH * 2))}" ${rs()}/>`;
      return out;
    }
    case 'queue': {
      const capW = 10;
      const path = `M ${round(x + capW)},${round(y)} L ${round(x + w - capW)},${round(y)} Q ${round(x + w)},${round(y)} ${round(x + w)},${round(y + h / 2)} Q ${round(x + w)},${round(y + h)} ${round(x + w - capW)},${round(y + h)} L ${round(x + capW)},${round(y + h)} Q ${round(x)},${round(y + h)} ${round(x)},${round(y + h / 2)} Q ${round(x)},${round(y)} ${round(x + capW)},${round(y)} Z`;
      let out = `<path d="${path}" fill="${fill}" stroke="none"/>`;
      out += `<path d="${roughLineD(x + capW, y, x + w - capW, y, opts)}" ${rs()}/>`;
      out += `<path d="${roughLineD(x + capW, y + h, x + w - capW, y + h, opts)}" ${rs()}/>`;
      out += `<path d="${roughArcD(x + w - capW, y + h / 2, capW * 2, h, -Math.PI / 2, Math.PI / 2, sketchOpts(node.id, capW * 2, h))}" ${rs()}/>`;
      out += `<path d="${roughArcD(x + capW, y + h / 2, capW * 2, h, Math.PI / 2, 3 * Math.PI / 2, sketchOpts(node.id, capW * 2, h))}" ${rs()}/>`;
      return out;
    }
    case 'storage': {
      const fold = 12;
      const poly: XY[] = [{ x, y }, { x: x + w - fold, y }, { x: x + w, y: y + fold }, { x: x + w, y: y + h }, { x, y: y + h }];
      const foldPts: XY[] = [{ x: x + w - fold, y }, { x: x + w - fold, y: y + fold }, { x: x + w, y: y + fold }];
      const crisp = `M ${round(x)},${round(y)} L ${round(x + w - fold)},${round(y)} L ${round(x + w)},${round(y + fold)} L ${round(x + w)},${round(y + h)} L ${round(x)},${round(y + h)} Z`;
      let out = `<path d="${crisp}" fill="${fill}" stroke="none"/>`;
      out += `<path d="${roughLinearPathD(poly, true, opts)}" ${rs()}/>`;
      out += `<path d="${roughLinearPathD(foldPts, false, opts)}" ${rs()}/>`;
      return out;
    }
    case 'external': {
      let out = `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="4" fill="${fill}" stroke="none"/>`;
      out += `<path d="${roughRoundedRectD(x, y, w, h, 4, { ...sketchOpts(node.id, w, h), disableMultiStroke: true })}" ${rs(' stroke-dasharray="5 4"')}/>`;
      return out;
    }
    case 'gateway':
    case 'service':
    case 'app':
    case 'function': {
      let out = `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="8" fill="${fill}" stroke="none"/>`;
      out += `<path d="${roughRoundedRectD(x, y, w, h, 8, rectOpts)}" ${rs(dash)}/>`;
      return out;
    }
    case 'node':
    default: {
      let out = `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="4" fill="${fill}" stroke="none"/>`;
      out += `<path d="${roughRoundedRectD(x, y, w, h, 4, rectOpts)}" ${rs(dash)}/>`;
      return out;
    }
  }
}

function nodeLabel(node: ArchNode, r: ArchNodeRect, model: ArchitectureModel): string {
  const stereo = STEREOTYPES[node.kind];
  // S3.2: stereotype tag is neutral gray by default; a layer-assigned node
  // keeps its layer primary for the tag (the layer feature's visible effect).
  const ls = resolveLayerStyle(model, node.id);
  const stereoFill = ls ? ls.primary : STEREO_TAG.fill;
  let svg = '';
  if (stereo) {
    svg += `<text x="${round(r.x + r.w / 2)}" y="${round(r.y + STEREO_TAG.size + 2)}" font-family="${FONT_FAMILY}" font-size="${STEREO_TAG.size}" font-weight="${STEREO_TAG.weight}" letter-spacing="${STEREO_TAG.letterSpacing}" fill="${stereoFill}" text-anchor="middle">${esc(stereo.toUpperCase())}</text>`;
    svg += multiline(node.name || node.id, r.x + r.w / 2, r.y + r.h / 2 + STEREO_TAG.size / 2 + 2, NODE_NAME.fill, NODE_FONT, 'middle', NODE_NAME.weight);
  } else if (node.kind === 'person' || node.kind === 'actor') {
    // Label tucked just under the bust's flat base (Hotfix 08). Mirror the
    // painter's vertical centering (the rect may be port-capacity-grown), so
    // the label follows the bust instead of the rect bottom.
    const textH = (node.name || node.id).split('\n').length * NODE_FONT * 1.3;
    const ty = r.y + Math.max(0, (r.h - (44 + 6 + textH)) / 2);
    svg += multiline(node.name || node.id, r.x + r.w / 2, ty + 44 + 6 + textH / 2, NODE_NAME.fill, NODE_FONT, 'middle', NODE_NAME.weight);
  } else {
    svg += multiline(node.name || node.id, r.x + r.w / 2, r.y + r.h / 2, NODE_NAME.fill, NODE_FONT, 'middle', NODE_NAME.weight);
  }
  return svg;
}

export function renderArchitecture(model: ArchitectureModel, themeName = 'default'): string {
  const theme = getTheme(model.themeName ?? themeName);
  const layout = layoutArchitecture(model);
  const { width, height } = layout;

  let defs = '<defs>';
  if (theme.sketch) {
    // Casual theme: filled arrowheads are drawn as rough paths on the edge (see
    // below), so the open-V markers are kept only as fallback defs; the crisp
    // cross marker is still referenced for the `cross` arrowhead.
    defs += openArrowMarker('arch-arrow-filled', theme.archEdge ?? '#475569');
    defs += openArrowMarker('arch-arrow-filled-rev', theme.archEdge ?? '#475569', true);
  } else {
    defs += filledArrowMarker('arch-arrow-filled', theme.archEdge ?? '#475569');
    defs += filledArrowMarker('arch-arrow-filled-rev', theme.archEdge ?? '#475569', true);
  }
  defs += crossArrowMarker('arch-arrow-cross', theme.archEdge ?? '#475569');
  // W4 emphasis (`=>`): heavier head in the darker emphasis color. Only emitted
  // when the diagram has an emphasis edge, so non-W4 diagrams stay byte-stable.
  const emphasisColor = theme.archEdgeEmphasis ?? '#1E293B';
  const hasEmphasis = model.edges.some((e) => e.emphasis);
  if (hasEmphasis) {
    defs += emphasisArrowMarker('arch-arrow-emphasis', emphasisColor);
    defs += emphasisArrowMarker('arch-arrow-emphasis-rev', emphasisColor, true);
  }
  defs += '</defs>';

  let body = '';

  // Band stripes (Hotfix 14 W2) — painted FIRST, behind zones/edges/nodes.
  // Each stripe's extent along the rank axis is the min/max of its stage's
  // member node bboxes, expanded to the midpoint between adjacent stages; the
  // first/last stage reach the diagram margin. Stripes span the full cross
  // axis of the content box (inside the outer margin, ignoring the legend
  // row). Fill: the stage layer background at 40% opacity, no stroke; label
  // 10px in `primary` at 60% opacity, inset 6px (TB top-left / LR rotated
  // −90° at the left edge). Hotfix 15 W2: stripes paint ONLY for the
  // top-level scope's PURE single-layer stages — mixed or scoped stages carry
  // spatial ordering but no color band.
  const topSeq = layout.stages?.find((s) => s.scope === undefined);
  if (topSeq && topSeq.stages.length >= 2) {
    const MARGIN = 24;
    const isLR = layout.direction === 'LR';
    const merged = mergedLayerStyles(model);
    const styleOf = (name: string): { background: string; primary: string; label: string } => {
      const ls = merged[name];
      return { background: ls?.background ?? '#F1F5F9', primary: ls?.primary ?? '#64748B', label: ls?.label ?? name };
    };
    // Cross-axis span (full content box inside the margin).
    const crossLo = MARGIN;
    const crossHi = (isLR ? layout.height : layout.width) - MARGIN;
    // Rank-axis extents per stage from member node bboxes.
    const rankLo = (isLR ? MARGIN : (layout.titleY !== undefined ? layout.titleY + 4 + MARGIN : MARGIN));
    const rankHi = (isLR ? layout.width : layout.height) - MARGIN;
    interface Ext { lo: number; hi: number; name?: string; single: boolean; }
    const exts: (Ext | undefined)[] = topSeq.stages.map((st) => {
      let lo = Infinity, hi = -Infinity;
      for (const id of st.members) {
        const r = layout.nodeRects.get(id);
        if (!r) continue;
        const a = isLR ? r.x : r.y, b = isLR ? r.x + r.w : r.y + r.h;
        lo = Math.min(lo, a); hi = Math.max(hi, b);
      }
      return Number.isFinite(lo) ? { lo, hi, name: st.layerName, single: st.singleLayer } : undefined;
    });
    const present = exts.filter((e): e is Ext => !!e);
    for (let k = 0; k < present.length; k++) {
      const e = present[k]!;
      if (!e.single || !e.name) continue; // only pure single-layer stages get a stripe
      const prev = present[k - 1], next = present[k + 1];
      const start = prev ? (prev.hi + e.lo) / 2 : rankLo;
      const end = next ? (e.hi + next.lo) / 2 : rankHi;
      const st = styleOf(e.name);
      const x = isLR ? start : crossLo;
      const y = isLR ? crossLo : start;
      const w = isLR ? (end - start) : (crossHi - crossLo);
      const h = isLR ? (crossHi - crossLo) : (end - start);
      body += `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" fill="${st.background}" fill-opacity="0.4"/>`;
      if (isLR) {
        const lx = round(x + 6 + 10), ly = round(y + 6);
        body += `<text x="${lx}" y="${ly}" font-family="${FONT_FAMILY}" font-size="10" fill="${st.primary}" fill-opacity="0.6" text-anchor="end" transform="rotate(-90 ${lx} ${ly})">${esc(st.label)}</text>`;
      } else {
        body += `<text x="${round(x + 6)}" y="${round(y + 6 + 10)}" font-family="${FONT_FAMILY}" font-size="10" fill="${st.primary}" fill-opacity="0.6">${esc(st.label)}</text>`;
      }
    }
  }

  // Zones: outermost → innermost backgrounds. Sort by nesting depth ascending.
  const depth = (id: string): number => {
    let d = 0, z = layout.zoneBoxes.get(id);
    const zm = new Map(model.zones.map((z) => [z.id, z]));
    let cur = zm.get(id)?.parentId;
    while (cur) { d++; cur = zm.get(cur)?.parentId; }
    void z;
    return d;
  };
  const zoneIds = [...layout.zoneBoxes.keys()].sort((a, b) => depth(a) - depth(b));
  let zoneHeaders = '';
  for (const zid of zoneIds) {
    const zb = layout.zoneBoxes.get(zid)!;
    const zone = model.zones.find((z) => z.id === zid)!;
    const preset = getZonePreset(zone.kind);
    // S3.3 — zone border + label derived from the fill (supersedes H6.1).
    // Typed zones (aws-cloud, etc.) keep their preset colors; generic zones use
    // the shared zoneColors() lookup/HSL fallback.
    const zc = zoneColors(zone.fill);
    const fill = zone.fill ?? preset?.fillTint ?? zc.fill;
    const border = preset?.border ?? zc.border;
    // Hotfix 07 — uniform corner radius for every zone, typed or generic.
    const rx = preset?.rx ?? 2;
    const dashAttr = preset?.dash === 'dashed' ? ' stroke-dasharray="5 3"' : '';
    const labelColor = preset?.labelColor ?? zc.label;
    const labelItalic = preset?.labelItalic ? ' font-style="italic"' : '';
    // Hotfix 07 — the zone header straddles the top border ("group icon on the
    // frame"): the badge, when present, is centered on the line and the border
    // path breaks around the on-line label, fieldset/legend style.
    const labelX = round(zb.x + (preset?.badge ? 38 : 12));
    const labelW = maxLineWidth(zone.label, ZONE_LABEL.size);
    const gapStart = round(zb.x + (preset?.badge ? 20 : 8)); // badge gap start hides behind the opaque badge
    const gapEnd = round(labelX + labelW + 6);
    const x0 = round(zb.x), y0 = round(zb.y), x1 = round(zb.x + zb.w), y1 = round(zb.y + zb.h);
    body += `<rect x="${x0}" y="${y0}" width="${round(zb.w)}" height="${round(zb.h)}" rx="${rx}" fill="${fill}" fill-opacity="0.45"/>`;
    if (theme.sketch) {
      // Rough border preserving the label gap: same clockwise polyline, corner
      // rounding dropped (ignored at 2px). Endpoints/corners exact via
      // preserveVertices so the frame still hugs the crisp background rect.
      const zpts: XY[] = [{ x: gapEnd, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, { x: x0, y: y0 }, { x: gapStart, y: y0 }];
      const zopts = { ...sketchOpts(zid), disableMultiStroke: preset?.dash === 'dashed' };
      body += `<path d="${roughLinearPathD(zpts, false, zopts)}" fill="none" stroke="${border}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"${dashAttr}/>`;
    } else {
      body += `<path d="M ${Math.min(gapEnd, x1 - rx)},${y0} L ${x1 - rx},${y0} Q ${x1},${y0} ${x1},${y0 + rx} L ${x1},${y1 - rx} Q ${x1},${y1} ${x1 - rx},${y1} L ${x0 + rx},${y1} Q ${x0},${y1} ${x0},${y1 - rx} L ${x0},${y0 + rx} Q ${x0},${y0} ${x0 + rx},${y0} L ${gapStart},${y0}" fill="none" stroke="${border}" stroke-width="1.2"${dashAttr}/>`;
    }
    // Header text/badge render AFTER the edges (collected here) so a route
    // hugging the top border passes behind the label, not through it; the
    // stroke halo washes the line out around the glyphs.
    zoneHeaders += `<text x="${labelX}" y="${round(zb.y + 4)}" font-family="${FONT_FAMILY}" font-size="${ZONE_LABEL.size}" font-weight="${ZONE_LABEL.weight}" fill="none" stroke="${theme.background}" stroke-width="4" stroke-linejoin="round"${labelItalic}>${esc(zone.label)}</text>`;
    zoneHeaders += `<text x="${labelX}" y="${round(zb.y + 4)}" font-family="${FONT_FAMILY}" font-size="${ZONE_LABEL.size}" font-weight="${ZONE_LABEL.weight}" fill="${labelColor}"${labelItalic}>${esc(zone.label)}</text>`;
    if (preset?.badge) {
      const bx = round(zb.x + 8), by = round(zb.y - 12);
      zoneHeaders += `<rect x="${bx}" y="${by}" width="24" height="24" rx="2" fill="${preset.badge.fill}"/>`;
      if (preset.badge.glyph) {
        zoneHeaders += `<text x="${bx + 12}" y="${by + 17}" font-family="${FONT_FAMILY}" font-size="11" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(preset.badge.glyph)}</text>`;
      }
    }
  }

  // Edges. Normal edges first, then emphasis edges (W4) so the hot path draws
  // above them; both stay below the nodes painted afterwards.
  const renderEdge = (er: typeof layout.edgeRoutes[number]) => {
    const e = er.edge;
    const emph = !!e.emphasis;
    const color = e.style?.backgroundColor ?? (emph ? emphasisColor : (theme.archEdge ?? '#475569'));
    const strokeW = emph ? 2.5 : 1.5;
    const dash = e.arrowType === 'dashed' ? ' stroke-dasharray="5 3"' : '';
    const markerBase = emph ? 'arch-arrow-emphasis' : 'arch-arrow-filled';
    const markerEndId = e.arrowHead === 'cross' ? 'arch-arrow-cross' : markerBase;
    const markerStart = e.bidirectional ? ` marker-start="url(#${markerBase}-rev)"` : '';
    body += `<g data-edge="${esc(e.from)}->${esc(e.to)}" data-line="${e.lineNumber}">`;
    if (theme.sketch) {
      // Hand-drawn edge: rough polyline + rough arrowhead paths (no filled
      // markers). The `cross` arrowhead keeps its crisp marker on the rough line.
      const key = `${e.from}->${e.to}#${e.lineNumber}`;
      const eopts = { ...sketchOpts(key), disableMultiStroke: e.arrowType === 'dashed' };
      const pts = er.points;
      const es = (extra = '') => `fill="none" stroke="${color}" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round"${extra}`;
      const crossMarker = e.arrowHead === 'cross' ? ' marker-end="url(#arch-arrow-cross)"' : '';
      body += `<path d="${roughLinearPathD(pts, false, eopts)}" ${es(dash)}${crossMarker}/>`;
      if (e.arrowHead !== 'cross' && pts.length >= 2) {
        const n = pts.length;
        body += `<path d="${roughArrowheadD(pts[n - 2]!, pts[n - 1]!, eopts)}" ${es()}/>`;
        if (e.bidirectional) body += `<path d="${roughArrowheadD(pts[1]!, pts[0]!, eopts)}" ${es()}/>`;
      }
    } else {
      const d = buildPath(er.points);
      body += `<path d="${d}" fill="none" stroke="${color}" stroke-width="${strokeW}"${dash} marker-end="url(#${markerEndId})"${markerStart}/>`;
    }
    if (e.label) {
      // The label straddles the line (labelY = line y, baseline +4 centers the
      // glyphs on it). A soft background pill washes out the line behind the
      // text; the double-text stroke halo keeps the glyph edges crisp.
      const ly = round(er.labelY + 4);
      body += `<rect x="${round(er.labelX - er.labelW / 2)}" y="${round(er.labelY - 7)}" width="${round(er.labelW)}" height="14" rx="3" fill="${theme.background}" fill-opacity="0.85"/>`;
      body += `<text x="${round(er.labelX)}" y="${ly}" font-family="${FONT_FAMILY}" font-size="${LABEL_FONT}" font-weight="${EDGE_LABEL.weight}" fill="none" stroke="${theme.background}" stroke-width="3.5" stroke-linejoin="round" text-anchor="middle">${esc(e.label)}</text>`;
      body += `<text x="${round(er.labelX)}" y="${ly}" font-family="${FONT_FAMILY}" font-size="${LABEL_FONT}" font-weight="${EDGE_LABEL.weight}" fill="${EDGE_LABEL.fill}" text-anchor="middle">${esc(e.label)}</text>`;
    }
    body += '</g>';
  };
  for (const er of layout.edgeRoutes) if (!er.edge.emphasis) renderEdge(er);
  for (const er of layout.edgeRoutes) if (er.edge.emphasis) renderEdge(er);

  // Zone headers over the edges (see the zone pass above).
  body += zoneHeaders;

  // Nodes.
  for (const node of model.nodes) {
    const r = layout.nodeRects.get(node.id);
    if (!r) continue;
    body += `<g data-id="${esc(node.id)}" data-line="${node.lineNumber}">`;
    if (node.icon) {
      const inner = resolveIcon(node.icon);
      const iconX = round(r.x + (r.w - 56) / 2);
      const iconY = round(r.y);
      if (inner) {
        body += `<svg x="${iconX}" y="${iconY}" width="56" height="56" viewBox="0 0 64 64">${inner}</svg>`;
      } else {
        // unknown icon → generic box with «aws.name» tag
        const stroke = nodeStroke(node, theme, model);
        body += `<rect x="${round(r.x)}" y="${round(r.y)}" width="${round(r.w)}" height="${round(r.h)}" rx="4" fill="#ffffff" stroke="${stroke}" stroke-width="1.5"/>`;
        body += `<text x="${round(r.x + r.w / 2)}" y="${round(r.y + 12)}" font-family="${FONT_FAMILY}" font-size="${STEREO_TAG.size}" font-weight="${STEREO_TAG.weight}" letter-spacing="${STEREO_TAG.letterSpacing}" fill="${STEREO_TAG.fill}" text-anchor="middle">${esc('«' + node.icon + '»').toUpperCase()}</text>`;
        body += `<text x="${round(r.x + r.w / 2)}" y="${round(r.y + r.h / 2 + 4)}" font-family="${FONT_FAMILY}" font-size="${NODE_FONT}" font-weight="${NODE_NAME.weight}" fill="${NODE_NAME.fill}" text-anchor="middle">${esc(node.name || node.id)}</text>`;
      }
      // Label beneath the icon. W3: an explicitly-layered icon node paints its
      // label inside a chip (rounded rect, layer background, text in layer
      // primary) so it groups visually with its box-node layer-mates; the
      // chip's 4px vertical padding is already reserved in the measured box.
      const labelText = node.name || node.id;
      const chipLs = hasExplicitLayer(node, model) ? resolveLayerStyle(model, node.id) : undefined;
      const labelBaseY = round(r.y + 56 + 14);
      if (chipLs) {
        const tw = maxLineWidth(labelText, NODE_FONT);
        const cw = tw + 8; // 4px horizontal padding each side
        const ch = NODE_FONT + 4; // 2px vertical padding each side
        const cx = round(r.x + r.w / 2);
        const cy = round(r.y + 56 + 14 - NODE_FONT + 1); // chip top so text baseline is unchanged
        body += `<rect x="${round(cx - cw / 2)}" y="${cy}" width="${round(cw)}" height="${round(ch)}" rx="4" fill="${chipLs.background}"/>`;
        body += `<text x="${cx}" y="${labelBaseY}" font-family="${FONT_FAMILY}" font-size="${NODE_FONT}" font-weight="${NODE_NAME.weight}" fill="${chipLs.primary}" text-anchor="middle">${esc(labelText)}</text>`;
      } else {
        body += `<text x="${round(r.x + r.w / 2)}" y="${labelBaseY}" font-family="${FONT_FAMILY}" font-size="${NODE_FONT}" font-weight="${NODE_NAME.weight}" fill="${NODE_NAME.fill}" text-anchor="middle">${esc(labelText)}</text>`;
      }
    } else {
      const stroke = nodeStroke(node, theme, model);
      const fill = nodeFill(node, theme, model);
      body += paintShape(node, r, stroke, fill, theme.sketch);
      body += nodeLabel(node, r, model);
    }
    body += '</g>';
  }

  // Legend (layer legend).
  const legend = renderLayerLegend(layout.usedLayers, layout.height, layout.width, 30, theme);
  const legendSvg = legend.svg;
  const legendHeight = legend.height;

  // Title.
  let titleSvg = '';
  if (layout.titleText && layout.titleY !== undefined) {
    titleSvg = multiline(layout.titleText, width / 2, layout.titleY, TITLE.fill, TITLE.size, 'middle', TITLE.weight);
  }

  const bgRect = `<rect width="100%" height="100%" fill="${theme.background}" />`;
  const totalHeight = height + legendHeight;

  const svgString = `<svg xmlns="http://www.w3.org/2000/svg" width="${round(width)}" height="${round(totalHeight)}" viewBox="0 0 ${round(width)} ${round(totalHeight)}" data-davinci-type="architecture">
${defs}
${bgRect}
${body}
${legendSvg}
${titleSvg}
</svg>`;
  return applyThemeFont(svgString, theme.fontFamily);
}
