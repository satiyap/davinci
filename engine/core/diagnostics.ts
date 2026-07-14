/**
 * Diagnostics model shared by every diagram type.
 *
 * The sequence parser keeps its legacy `ParseError { line, message }` shape, but
 * diagnostics are now the underlying representation: every `ParseError` is
 * produced from a `Diagnostic` with `severity: 'error'`.
 *
 * Error codes are append-only and never renumbered.
 */
import type { Diagnostic } from '../types';

/** Stable error-code registry (append-only). */
export const ErrorCodes = {
  DV0001: 'DV0001', // Unknown syntax (with keyword suggestion when edit distance ≤ 2)
  DV0002: 'DV0002', // Unknown diagram type after `diagram`
  DV1001: 'DV1001', // Workflow: edge references undeclared node (auto-created as task; warning)
  DV1002: 'DV1002', // Workflow: decision has >1 unlabeled outgoing edge (warning)
  DV1003: 'DV1003', // Workflow: unreachable node (warning)
  DV1004: 'DV1004', // Workflow: start has inbound / stop has outbound (warning)
  DV2001: 'DV2001', // Architecture: `end zone` without open zone
  DV2002: 'DV2002', // Architecture: zone never closed (auto-closed at EOF; warning)
  DV2003: 'DV2003', // Architecture: unknown zone kind (falls back to generic; warning)
  DV3001: 'DV3001', // Icons: unknown icon `aws.xyz` (falls back to generic box; warning)
  DV3002: 'DV3002', // Icons: `iconpack` names an unknown pack
  DV4001: 'DV4001', // Arrange: contradictory constraints — the later line loses; warning
  DV4002: 'DV4002', // Arrange: constraint references an unknown node id — dropped; warning
  DV4003: 'DV4003', // Arrange: `align` unsatisfiable without overlaps — best-effort; warning
  DV4004: 'DV4004', // Arrange: graph exceeds tidy-tier size caps — fell back to fast tier; warning
  DV4005: 'DV4005', // Arrange: staged/band item names an unknown/empty layer or unknown/ambiguous zone: ref (item or sequence dropped); warning
  DV4006: 'DV4006', // Arrange: representative claimed by two stages, or a member-derived claim conflicts with an explicit zone: placement (earlier/explicit wins); warning
  DV4007: 'DV4007', // Arrange: a staged node id has no layer (spatial story but no color grouping); lint warning
  DV4008: 'DV4008', // Arrange: deprecated syntax auto-migrated (`arrange band` → staged sequence); warning
} as const;

/** Build a Diagnostic. */
export function diag(
  line: number,
  code: string,
  severity: 'error' | 'warning',
  message: string,
  hint?: string,
): Diagnostic {
  return { line, code, severity, message, hint };
}

/**
 * Levenshtein edit distance — used by the "did you mean" keyword suggester.
 * Bounded to small strings (keywords only).
 */
export function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ac = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ac === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min((prev[j] ?? 0) + 1, (curr[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j] ?? 0;
  }
  return prev[n]!;
}

/**
 * Suggest a keyword from `candidates` whose edit distance to `token` is ≤ 2.
 * Returns `undefined` when nothing is close enough.
 */
export function suggestKeyword(token: string, candidates: string[]): string | undefined {
  const lower = token.toLowerCase();
  let best: string | undefined;
  let bestDist = 3;
  for (const cand of candidates) {
    const d = editDistance(lower, cand);
    if (d < bestDist || (d === bestDist && cand === lower)) {
      bestDist = d;
      best = cand;
    }
  }
  return bestDist <= 2 ? best : undefined;
}