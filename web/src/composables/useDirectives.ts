/**
 * Directive editing for the Arrange menu (Phase 5).
 *
 * Every Arrange control edits the DSL *text* — it inserts or replaces a
 * `direction` / `arrange spacing` / `arrange quality` line in place. No hidden
 * render state: share-URLs, saved files, the CLI, and agents all see the same
 * truth.
 */

export type SpacingPreset = 'compact' | 'normal' | 'roomy';

const SPACING: Record<SpacingPreset, [number, number]> = {
  compact: [32, 24],
  normal: [44, 36],
  roomy: [64, 52],
};

/**
 * Replace an existing directive line (matched by `pattern`) in place, or insert
 * `newLine` after the header block (the `diagram`/`title` lines at the top).
 * Returns the updated document text.
 */
export function applyDirective(doc: string, pattern: RegExp, newLine: string): string {
  const lines = doc.split('\n');
  const idx = lines.findIndex((l) => pattern.test(l));
  if (idx >= 0) {
    lines[idx] = newLine;
    return lines.join('\n');
  }
  // Insert after the header block: skip leading comments/blank lines, then any
  // `diagram`/`title`/`theme` header lines.
  let insertAt = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i] ?? '';
    if (/^\s*(#|$)/.test(l)) { insertAt = i + 1; continue; }
    if (/^\s*(diagram|title|theme)\b/i.test(l)) { insertAt = i + 1; continue; }
    break;
  }
  lines.splice(insertAt, 0, newLine);
  return lines.join('\n');
}

export function setDirection(doc: string, dir: 'TB' | 'LR'): string {
  return applyDirective(doc, /^\s*direction\s+(TB|LR)\s*$/i, `direction ${dir}`);
}

export function setSpacing(doc: string, preset: SpacingPreset): string {
  const [rankGap, nodeGap] = SPACING[preset];
  return applyDirective(doc, /^\s*arrange\s+spacing\b.*$/i, `arrange spacing ${rankGap} ${nodeGap}`);
}

export function setQuality(doc: string, quality: 'fast' | 'tidy'): string {
  return applyDirective(doc, /^\s*arrange\s+quality\b.*$/i, `arrange quality ${quality}`);
}