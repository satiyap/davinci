/**
 * Text measurement and wrapping — pure numeric/string work, no SVG output.
 *
 * Shared by layout (sequence/workflow/architecture) and any renderer that needs
 * to measure text before drawing it. Approximates Arial at a given size; the
 * engine is deterministic and DOM-free, so we never call a real font metrics API.
 */

/**
 * The single font-family string every renderer emits. Arimo is a metric-
 * compatible clone of Arial: the browser resolves it to Arial (or Arimo if
 * installed) and the CLI's PNG rasterizer bundles Arimo so SVG and PNG share
 * the exact same glyph metrics that `estimateTextWidth` approximates.
 */
export const FONT_FAMILY = 'Arimo, Arial, sans-serif';

/** Estimate rendered text width in pixels (approximate for Arial at `fontSize`). */
export function estimateTextWidth(text: string, fontSize: number = 12): number {
  // Strip formatting markers for width estimation
  const clean = text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\/\/(.+?)\/\//g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/"(.+?)"/g, '$1');
  return clean.length * fontSize * 0.6;
}

/** Get the widest line width from potentially multiline text. */
export function maxLineWidth(text: string, fontSize: number = 12): number {
  return Math.max(...text.split('\n').map((l) => estimateTextWidth(l, fontSize)));
}

/** Word-wrap text so no line exceeds `maxWidth` pixels at `fontSize`. */
export function wrapText(text: string, maxWidth: number, fontSize: number = 12): string {
  return text
    .split('\n')
    .map((line) => {
      if (estimateTextWidth(line, fontSize) <= maxWidth) return line;
      const words = line.split(/\s+/);
      const lines: string[] = [];
      let cur = '';
      for (const w of words) {
        const test = cur ? cur + ' ' + w : w;
        if (estimateTextWidth(test, fontSize) > maxWidth && cur) {
          lines.push(cur);
          cur = w;
        } else {
          cur = test;
        }
      }
      if (cur) lines.push(cur);
      return lines.join('\n');
    })
    .join('\n');
}