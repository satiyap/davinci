/**
 * Workflow SVG renderer — Phase 1.
 *
 * Shape painters (pill, rect, diamond, parallelogram, subprocess, wait, fork
 * bar), edge rendering with arrowheads + label halos, lanes, notes, and title.
 *
 * Traceability: every node `<g data-id data-line>`, every edge
 * `<g data-edge data-line>`; root `<svg data-davinci-type="workflow">`.
 */
import type { WorkflowModel, Theme, WfNode } from '../types';
import { getTheme } from '../themes';
import { buildPath, round } from '../graph/route';
import { FONT_FAMILY } from '../core/text';
import { NODE_NAME, EDGE_LABEL, STEREO_TAG, TITLE, filledArrowMarker, crossArrowMarker } from '../core/style';
import { layoutWorkflow, type NodeRect } from './layout';

const NODE_FONT = NODE_NAME.size;
const LABEL_FONT = EDGE_LABEL.size;

/** Minimal XML escape. */
function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Multiline SVG text (tspans), centered on (x, y). */
function multiline(
  text: string,
  x: number,
  y: number,
  fill: string,
  fontSize: number = NODE_FONT,
  anchor: 'middle' | 'start' = 'middle',
  weight?: number,
): string {
  const lines = text.split('\n');
  const lineH = fontSize * 1.3;
  const start = y - ((lines.length - 1) * lineH) / 2;
  const w = weight ? ` font-weight="${weight}"` : '';
  return lines
    .map((ln, i) => `<text x="${round(x)}" y="${round(start + i * lineH + fontSize * 0.36)}" font-family="${FONT_FAMILY}" font-size="${fontSize}"${w} fill="${fill}" text-anchor="${anchor}">${esc(ln)}</text>`)
    .join('');
}

/** Resolve a node's fill/stroke, honoring per-node `#fill`/`#border` overrides. */
function nodeStyle(node: WfNode, theme: Theme): { fill: string; stroke: string } {
  const def: Record<string, { fill: string; stroke: string }> = {
    start: { fill: theme.wfStartFill ?? '#ECFDF5', stroke: theme.wfStartStroke ?? '#10B981' },
    stop: { fill: theme.wfStartFill ?? '#ECFDF5', stroke: theme.wfStartStroke ?? '#10B981' },
    task: { fill: theme.wfTaskFill ?? '#EFF6FF', stroke: theme.wfTaskStroke ?? '#3B82F6' },
    decision: { fill: theme.wfDecisionFill ?? '#FEF3C7', stroke: theme.wfDecisionStroke ?? '#F59E0B' },
    input: { fill: theme.wfIoFill ?? '#FEF9C3', stroke: theme.wfIoStroke ?? '#CA8A04' },
    output: { fill: theme.wfIoFill ?? '#FEF9C3', stroke: theme.wfIoStroke ?? '#CA8A04' },
    subprocess: { fill: theme.wfSubprocessFill ?? '#F5F3FF', stroke: theme.wfSubprocessStroke ?? '#8B5CF6' },
    wait: { fill: theme.wfWaitFill ?? '#F1F5F9', stroke: theme.wfWaitStroke ?? '#64748B' },
    fork: { fill: theme.wfTaskStroke ?? '#3B82F6', stroke: theme.wfTaskStroke ?? '#3B82F6' },
    join: { fill: theme.wfTaskStroke ?? '#3B82F6', stroke: theme.wfTaskStroke ?? '#3B82F6' },
  };
  const base = def[node.kind] ?? def.task ?? { fill: '#EFF6FF', stroke: '#3B82F6' };
  let { fill, stroke } = base;
  if (node.fill) { const c = node.fill; if (c !== 'none') fill = c; }
  if (node.border?.color) stroke = node.border.color;
  return { fill, stroke };
}

const strokeWidth = (node: WfNode): number => node.border?.width ?? (node.kind === 'stop' ? 3 : 1.5);
const strokeDash = (node: WfNode): string | undefined => node.border?.dash && node.border.dash !== 'solid' ? node.border.dash : undefined;

/** Paint a node shape at (x,y,w,h). Returns the shape SVG (no text). */
function paintShape(node: WfNode, r: NodeRect, theme: Theme): string {
  const { x, y, w, h } = r;
  const { fill, stroke } = nodeStyle(node, theme);
  const sw = strokeWidth(node);
  const dash = strokeDash(node);
  const dashAttr = dash ? ` stroke-dasharray="${dash === 'dashed' ? '5 3' : '2 2'}"` : '';
  const common = `fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dashAttr}`;
  switch (node.kind) {
    case 'start':
    case 'stop':
      return `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="${round(h / 2)}" ${common}/>`;
    case 'decision': {
      const cx = x + w / 2, cy = y + h / 2;
      return `<polygon points="${round(cx)},${round(y)} ${round(x + w)},${round(cy)} ${round(cx)},${round(y + h)} ${round(x)},${round(cy)}" ${common}/>`;
    }
    case 'input': {
      // leans right: top edge shifted right, bottom edge shifted left
      const s = 14;
      return `<polygon points="${round(x + s)},${round(y)} ${round(x + w)},${round(y)} ${round(x + w - s)},${round(y + h)} ${round(x)},${round(y + h)}" ${common}/>`;
    }
    case 'output': {
      const s = 14;
      return `<polygon points="${round(x)},${round(y)} ${round(x + w - s)},${round(y)} ${round(x + w)},${round(y + h)} ${round(x + s)},${round(y + h)}" ${common}/>`;
    }
    case 'subprocess': {
      const inset = 8;
      return `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="4" ${common}/>` +
        `<line x1="${round(x + inset)}" y1="${round(y)}" x2="${round(x + inset)}" y2="${round(y + h)}" stroke="${stroke}" stroke-width="${sw}"/>` +
        `<line x1="${round(x + w - inset)}" y1="${round(y)}" x2="${round(x + w - inset)}" y2="${round(y + h)}" stroke="${stroke}" stroke-width="${sw}"/>`;
    }
    case 'wait': {
      return `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="${round(h / 2)}" ${common}/>` +
        `<text x="${round(x + w / 2)}" y="${round(y - 4)}" font-family="${FONT_FAMILY}" font-size="${STEREO_TAG.size}" font-weight="${STEREO_TAG.weight}" letter-spacing="${STEREO_TAG.letterSpacing}" fill="${STEREO_TAG.fill}" text-anchor="middle">WAIT</text>`;
    }
    case 'fork':
    case 'join':
      return `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="2" ${common}/>`;
    case 'task':
    default:
      return `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="6" ${common}/>`;
  }
}

function nodeText(node: WfNode, r: NodeRect): string {
  if (node.kind === 'fork' || node.kind === 'join') {
    // label below the bar
    return multiline(node.name || node.id, r.x + r.w / 2, r.y + r.h + 10, NODE_NAME.fill, 11, 'middle', NODE_NAME.weight);
  }
  return multiline(node.name || node.id, r.x + r.w / 2, r.y + r.h / 2, NODE_NAME.fill, NODE_FONT, 'middle', NODE_NAME.weight);
}

export function renderWorkflow(model: WorkflowModel, themeName = 'default'): string {
  const theme = getTheme(model.themeName ?? themeName);
  const layout = layoutWorkflow(model);
  const { width, height } = layout;

  let defs = '<defs>';
  defs += filledArrowMarker('wf-arrow-filled', theme.wfEdge ?? '#475569');
  defs += crossArrowMarker('wf-arrow-cross', theme.wfEdge ?? '#475569');
  defs += '</defs>';

  let body = '';

  // Lanes (background bands + labels).
  for (const band of layout.laneBands) {
    const fill = band.lane.fill ?? theme.laneFill ?? '#F8FAFC';
    body += `<rect x="${round(band.x)}" y="${round(band.y)}" width="${round(band.w)}" height="${round(band.h)}" rx="6" fill="${fill}" fill-opacity="0.6" stroke="#e2e8f0" stroke-width="1"/>`;
    body += `<text x="${round(band.x + 10)}" y="${round(band.y - 6)}" font-family="${FONT_FAMILY}" font-size="12" font-weight="600" fill="${theme.laneLabel ?? '#475569'}">${esc(band.lane.label)}</text>`;
  }

  // Edges.
  for (const er of layout.edgeRoutes) {
    const e = er.edge;
    const color = e.style?.backgroundColor ?? theme.wfEdge ?? '#475569';
    const dash = e.arrowType === 'dashed' ? ' stroke-dasharray="5 3"' : '';
    const markerId = e.arrowHead === 'cross' ? 'wf-arrow-cross' : 'wf-arrow-filled';
    const d = buildPath(er.points);
    body += `<g data-edge="${esc(e.from)}->${esc(e.to)}" data-line="${e.lineNumber}">`;
    body += `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.5"${dash} marker-end="url(#${markerId})"/>`;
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
  }

  // Nodes.
  for (const node of model.nodes) {
    const r = layout.nodeRects.get(node.id);
    if (!r) continue;
    body += `<g data-id="${esc(node.id)}" data-line="${node.lineNumber}">`;
    body += paintShape(node, r, theme);
    body += nodeText(node, r);
    body += '</g>';
  }

  // Notes.
  for (const nr of layout.noteRects) {
    body += `<g data-id="note:${esc(nr.note.nodeId)}" data-line="${nr.note.lineNumber}">`;
    body += `<rect x="${round(nr.x)}" y="${round(nr.y)}" width="${round(nr.w)}" height="${round(nr.h)}" rx="3" fill="${theme.wfNoteFill ?? '#FEF9C3'}" stroke="${theme.wfNoteStroke ?? '#CA8A04'}" stroke-width="1"/>`;
    body += multiline(nr.note.text, nr.x + nr.w / 2, nr.y + nr.h / 2, '#713f12', 11);
    body += '</g>';
  }

  // Title.
  let titleSvg = '';
  if (layout.titleText && layout.titleY !== undefined) {
    titleSvg = multiline(layout.titleText, width / 2, layout.titleY, TITLE.fill, TITLE.size, 'middle', TITLE.weight);
  }

  const bgRect = `<rect width="100%" height="100%" fill="${theme.background}" />`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${round(width)}" height="${round(height)}" viewBox="0 0 ${round(width)} ${round(height)}" data-davinci-type="workflow">
${defs}
${bgRect}
${body}
${titleSvg}
</svg>`;
}