/**
 * Layer-legend rendering — shared by sequence and architecture diagrams.
 *
 * Draws a row of swatch + label chips beneath the diagram when `layer` /
 * `layerstyle` assignments are present. Extracted from the original sequence
 * renderer so the architecture renderer can reuse it verbatim.
 */
import type { LayerStyle, Theme } from '../types';
import { FONT_FAMILY } from './text';
import { LEGEND } from './style';

/** Minimal XML-escape for legend labels (keeps this module dependency-free). */
function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface LegendResult {
  svg: string;
  height: number;
}

/**
 * Render the layer legend if any layers are in use.
 *
 * @param usedLayers  ordered map of layer-name → style (only the layers actually referenced)
 * @param baseY       absolute y at which the legend strip begins (caller passes `layout.height`)
 * @param layoutWidth full diagram width (used to center the legend and draw the separator)
 * @param padding     horizontal padding (matches the diagram's outer padding)
 * @param theme       active theme (uses `messageText` for label color)
 * @returns the legend SVG fragment plus its consumed height (0 when no legend)
 */
export function renderLayerLegend(
  usedLayers: Map<string, LayerStyle>,
  baseY: number,
  layoutWidth: number,
  padding: number,
  theme: Theme,
): LegendResult {
  if (usedLayers.size === 0) return { svg: '', height: 0 };
  void theme; // legend colors now come from the shared LEGEND tokens (S3.6)

  // Hotfix 02 S3.6 — legend parity with the mockup: chip 14×14 rx 3, text 11px
  // #334155, plus a "Layers" heading (11px/600 #64748B) preceding the chips.
  const swatchW = LEGEND.chip, swatchH = LEGEND.chip, fontSize = LEGEND.textSize, itemGap = 28, swatchTextGap = 8;
  const charWidth = fontSize * 0.62;
  const heading = 'Layers';
  const headingGap = 12;
  const titleCase = (s: string) =>
    s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\b\w/g, (c) => c.toUpperCase());
  const legendY = baseY + 12;

  // Calculate total width (heading + chips) to center the legend.
  const headingW = heading.length * (LEGEND.headingSize * 0.62) + headingGap;
  let totalW = headingW;
  for (const [name, ls] of usedLayers) {
    const display = ls.label || titleCase(name);
    totalW += swatchW + swatchTextGap + display.length * charWidth + itemGap;
  }
  totalW -= itemGap; // no trailing gap

  let lx = Math.max(padding, (layoutWidth - totalW) / 2);
  const textY = legendY + swatchH / 2 + fontSize * 0.35;

  let svg = '';
  svg += `<line x1="${padding}" y1="${legendY - 8}" x2="${layoutWidth - padding}" y2="${legendY - 8}" stroke="#e5e7eb" stroke-width="1"/>`;
  // "Layers" heading.
  svg += `<text x="${lx}" y="${textY}" font-family="${FONT_FAMILY}" font-size="${LEGEND.headingSize}" font-weight="${LEGEND.headingWeight}" fill="${LEGEND.headingFill}">${heading}</text>`;
  lx += headingW;
  for (const [name, ls] of usedLayers) {
    const display = ls.label || titleCase(name);
    svg += `<rect x="${lx}" y="${legendY}" width="${swatchW}" height="${swatchH}" rx="${LEGEND.chipRx}" fill="${ls.background}" stroke="${ls.primary}" stroke-width="1.5"/>`;
    svg += `<text x="${lx + swatchW + swatchTextGap}" y="${textY}" font-family="${FONT_FAMILY}" font-size="${fontSize}" fill="${LEGEND.textFill}">${escapeXml(display)}</text>`;
    lx += swatchW + swatchTextGap + display.length * charWidth + itemGap;
  }

  return { svg, height: 48 };
}