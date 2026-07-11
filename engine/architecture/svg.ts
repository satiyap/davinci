/**
 * Architecture SVG renderer — Phase 2.
 *
 * Paints nested zones (outermost→innermost backgrounds), then edges, then
 * nodes (person/actor, service/app, gateway hexagon, database/cache cylinders,
 * queue, storage, function, external, node), then the layer legend, then the
 * title. Traceability via data-id/data-line; root data-davinci-type="architecture".
 */
import type { ArchitectureModel, Theme, ArchNode, ArchNodeKind } from '../types';
import { getTheme } from '../themes';
import { renderLayerLegend } from '../core/legend';
import { FONT_FAMILY } from '../core/text';
import { buildPath, round } from '../graph/route';
import { layoutArchitecture, type ArchNodeRect } from './layout';
import { getZonePreset } from './zone-presets';
import { resolveIcon } from '../icons/registry';

const NODE_FONT = 13;
const STEREO_FONT = 8.5;
const LABEL_FONT = 11;

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * A readable dark label color derived from a zone's fill (H6.1). Parses the
 * hex fill, darkens it toward legibility (scales each channel to ~45% while
 * keeping the hue), and clamps so very light fills still yield a solid dark
 * label. Non-hex fills fall back to slate #475569.
 */
function readableLabelColor(fill: string): string {
  const m = /^#([0-9a-fA-F]{6})$/.exec(fill.trim());
  if (!m) return '#475569';
  const hex = m[1]!;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  // Darken toward 40% of the original, then cap each channel at 110 so pale
  // tints (e.g. #E0F2FE) still read as a strong dark label.
  const dark = (c: number) => Math.min(110, Math.round(c * 0.4));
  const toHex = (c: number) => c.toString(16).padStart(2, '0');
  return `#${toHex(dark(r))}${toHex(dark(g))}${toHex(dark(b))}`;
}

function multiline(text: string, x: number, y: number, fill: string, fontSize = NODE_FONT, anchor: 'middle' | 'start' = 'middle'): string {
  const lines = text.split('\n');
  const lineH = fontSize * 1.3;
  const start = y - ((lines.length - 1) * lineH) / 2;
  return lines
    .map((ln, i) => `<text x="${round(x)}" y="${round(start + i * lineH + fontSize * 0.36)}" font-family="${FONT_FAMILY}" font-size="${fontSize}" fill="${fill}" text-anchor="${anchor}">${esc(ln)}</text>`)
    .join('');
}

/** Per-kind stroke colors (mockup-aligned). */
const KIND_STROKE: Record<ArchNodeKind, string> = {
  person: '#0284C7', actor: '#0284C7', service: '#6366F1', app: '#0284C7',
  gateway: '#0284C7', database: '#16A34A', cache: '#16A34A', queue: '#D97706',
  storage: '#64748B', function: '#6366F1', external: '#94A3B8', node: '#64748B',
};

const STEREOTYPES: Partial<Record<ArchNodeKind, string>> = {
  service: '«service»', app: '«app»', cache: '«cache»', function: '«fn»',
};

function nodeStroke(node: ArchNode, theme: Theme, model: ArchitectureModel): string {
  const layerName = model.participantLayers?.get(node.id);
  const merged = { ...theme.layers, ...model.layerStyles };
  if (layerName && merged[layerName]) return merged[layerName]!.primary;
  if (node.border?.color) return node.border.color;
  return theme.archNodeStroke ?? KIND_STROKE[node.kind] ?? '#64748B';
}

function nodeFill(node: ArchNode, theme: Theme, model: ArchitectureModel): string {
  const layerName = model.participantLayers?.get(node.id);
  const merged = { ...theme.layers, ...model.layerStyles };
  if (layerName && merged[layerName]) return merged[layerName]!.background;
  if (node.fill && node.fill !== 'none') return node.fill;
  return theme.archNodeFill ?? '#ffffff';
}

/** Paint a node shape at (x,y,w,h). */
function paintShape(node: ArchNode, r: ArchNodeRect, stroke: string, fill: string): string {
  const { x, y, w, h } = r;
  const sw = node.border?.width ?? 1.5;
  const dash = node.border?.dash && node.border.dash !== 'solid' ? ` stroke-dasharray="${node.border.dash === 'dashed' ? '5 3' : '2 2'}"` : '';
  const common = `fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash}`;
  const externalDash = node.kind === 'external' ? ' stroke-dasharray="5 3"' : dash;
  switch (node.kind) {
    case 'person':
    case 'actor': {
      // head + shoulders figure, label below
      const headR = 9;
      const headCx = x + w / 2;
      const headCy = y + headR + 4;
      const shouldersY = headCy + headR + 4;
      return `<circle cx="${round(headCx)}" cy="${round(headCy)}" r="${headR}" ${common}/>` +
        `<path d="M ${round(x + 14)},${round(y + h - 18)} Q ${round(headCx)},${round(shouldersY - 6)} ${round(x + w - 14)},${round(y + h - 18)}" fill="none" stroke="${stroke}" stroke-width="${sw}"/>`;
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
    case 'gateway': {
      const off = 14;
      return `<polygon points="${round(x + off)},${round(y)} ${round(x + w - off)},${round(y)} ${round(x + w)},${round(y + h / 2)} ${round(x + w - off)},${round(y + h)} ${round(x + off)},${round(y + h)} ${round(x)},${round(y + h / 2)}" ${common}/>`;
    }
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

function nodeLabel(node: ArchNode, r: ArchNodeRect, stroke: string): string {
  const stereo = STEREOTYPES[node.kind];
  let svg = '';
  if (stereo) {
    svg += `<text x="${round(r.x + r.w / 2)}" y="${round(r.y + STEREO_FONT + 2)}" font-family="${FONT_FAMILY}" font-size="${STEREO_FONT}" letter-spacing="0.6" fill="${stroke}" text-anchor="middle">${esc(stereo.toUpperCase())}</text>`;
    svg += multiline(node.name || node.id, r.x + r.w / 2, r.y + r.h / 2 + STEREO_FONT / 2 + 2, '#0f172a', NODE_FONT);
  } else if (node.kind === 'person' || node.kind === 'actor') {
    // label below the figure
    svg += multiline(node.name || node.id, r.x + r.w / 2, r.y + r.h - 6, '#0f172a', NODE_FONT);
  } else {
    svg += multiline(node.name || node.id, r.x + r.w / 2, r.y + r.h / 2, '#0f172a', NODE_FONT);
  }
  return svg;
}

export function renderArchitecture(model: ArchitectureModel, themeName = 'default'): string {
  const theme = getTheme(model.themeName ?? themeName);
  const layout = layoutArchitecture(model);
  const { width, height } = layout;

  let defs = '<defs>';
  defs += arrowMarker('arch-arrow-filled', theme.archEdge ?? '#475569');
  defs += arrowMarker('arch-arrow-filled-rev', theme.archEdge ?? '#475569', false, true);
  defs += arrowMarker('arch-arrow-cross', theme.archEdge ?? '#475569', true);
  defs += '</defs>';

  let body = '';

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
  for (const zid of zoneIds) {
    const zb = layout.zoneBoxes.get(zid)!;
    const zone = model.zones.find((z) => z.id === zid)!;
    const preset = getZonePreset(zone.kind);
    const fill = zone.fill ?? preset?.fillTint ?? '#F8FAFC';
    const border = preset?.border ?? '#94A3B8';
    const rx = preset?.rx ?? 10;
    const dashAttr = preset?.dash === 'dashed' ? ' stroke-dasharray="5 3"' : '';
    body += `<rect x="${round(zb.x)}" y="${round(zb.y)}" width="${round(zb.w)}" height="${round(zb.h)}" rx="${rx}" fill="${fill}" fill-opacity="0.45" stroke="${border}" stroke-width="1.2"${dashAttr}/>`;
    // H6.1 — label color. Typed zones (aws-cloud, etc.) use their preset color;
    // generic zones derive a readable dark tone from their own fill instead of
    // hardcoding the AWS ink (#232F3E). Falls back to slate when no fill.
    const labelColor = preset?.labelColor
      ?? (zone.fill ? readableLabelColor(zone.fill) : (theme.zoneLabel ?? '#475569'));
    const labelItalic = preset?.labelItalic ? ' font-style="italic"' : '';
    const labelX = preset?.badge ? round(zb.x + 34) : round(zb.x + 12);
    body += `<text x="${labelX}" y="${round(zb.y + 20)}" font-family="${FONT_FAMILY}" font-size="13" font-weight="600" fill="${labelColor}"${labelItalic}>${esc(zone.label)}</text>`;
    if (preset?.badge) {
      const bx = round(zb.x + 8), by = round(zb.y + 6);
      body += `<rect x="${bx}" y="${by}" width="24" height="24" rx="2" fill="${preset.badge.fill}"/>`;
      if (preset.badge.glyph) {
        body += `<text x="${bx + 12}" y="${by + 17}" font-family="${FONT_FAMILY}" font-size="11" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(preset.badge.glyph)}</text>`;
      }
    }
  }

  // Edges.
  for (const er of layout.edgeRoutes) {
    const e = er.edge;
    const color = e.style?.backgroundColor ?? theme.archEdge ?? '#475569';
    const dash = e.arrowType === 'dashed' ? ' stroke-dasharray="5 3"' : '';
    const markerEndId = e.arrowHead === 'cross' ? 'arch-arrow-cross' : 'arch-arrow-filled';
    const markerStart = e.bidirectional ? ` marker-start="url(#arch-arrow-filled-rev)"` : '';
    const d = buildPath(er.points);
    body += `<g data-edge="${esc(e.from)}->${esc(e.to)}" data-line="${e.lineNumber}">`;
    body += `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.5"${dash} marker-end="url(#${markerEndId})"${markerStart}/>`;
    if (e.label) {
      body += `<rect x="${round(er.labelX - er.labelW / 2)}" y="${round(er.labelY - 8)}" width="${round(er.labelW)}" height="16" fill="${theme.background}" opacity="0.92"/>`;
      body += `<text x="${round(er.labelX)}" y="${round(er.labelY + 4)}" font-family="${FONT_FAMILY}" font-size="${LABEL_FONT}" fill="${theme.archEdgeLabel ?? '#334155'}" text-anchor="middle">${esc(e.label)}</text>`;
    }
    body += '</g>';
  }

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
        body += `<text x="${round(r.x + r.w / 2)}" y="${round(r.y + 12)}" font-family="${FONT_FAMILY}" font-size="8.5" letter-spacing="0.6" fill="${stroke}" text-anchor="middle">${esc('«' + node.icon + '»').toUpperCase()}</text>`;
        body += `<text x="${round(r.x + r.w / 2)}" y="${round(r.y + r.h / 2 + 4)}" font-family="${FONT_FAMILY}" font-size="13" fill="#0f172a" text-anchor="middle">${esc(node.name || node.id)}</text>`;
      }
      body += `<text x="${round(r.x + r.w / 2)}" y="${round(r.y + 56 + 14)}" font-family="${FONT_FAMILY}" font-size="13" fill="#0f172a" text-anchor="middle">${esc(node.name || node.id)}</text>`;
    } else {
      const stroke = nodeStroke(node, theme, model);
      const fill = nodeFill(node, theme, model);
      body += paintShape(node, r, stroke, fill);
      body += nodeLabel(node, r, stroke);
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
    titleSvg = multiline(layout.titleText, width / 2, layout.titleY, theme.titleText, 18);
  }

  const bgRect = `<rect width="100%" height="100%" fill="${theme.background}" />`;
  const totalHeight = height + legendHeight;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${round(width)}" height="${round(totalHeight)}" viewBox="0 0 ${round(width)} ${round(totalHeight)}" data-davinci-type="architecture">
${defs}
${bgRect}
${body}
${legendSvg}
${titleSvg}
</svg>`;
}

function arrowMarker(id: string, color: string, cross = false, reverse = false): string {
  if (cross) {
    return `<marker id="${id}" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto"><path d="M1,1 L9,9 M1,9 L9,1" stroke="${color}" stroke-width="1.5" fill="none"/></marker>`;
  }
  const refX = reverse ? 1 : 9;
  const path = reverse ? 'M10,0 L0,3.5 L10,7 Z' : 'M0,0 L10,3.5 L0,7 Z';
  return `<marker id="${id}" markerWidth="10" markerHeight="7" refX="${refX}" refY="3.5" orient="auto"><path d="${path}" fill="${color}"/></marker>`;
}