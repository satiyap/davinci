/**
 * Directive editing for the Arrange menu.
 *
 * The only remaining Arrange control is `direction` — it edits the DSL *text*
 * in place. `arrange spacing` and `arrange quality` were removed: the engine
 * always races spacing and always uses the tidy tier, so there is nothing for
 * the user to tune. No hidden render state: share-URLs, saved files, the CLI,
 * and agents all see the same truth.
 */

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

export function setDirection(doc: string, dir: 'TD' | 'LR'): string {
  return applyDirective(doc, /^\s*direction\s+(TD|TB|LR)\s*$/i, `direction ${dir}`);
}
