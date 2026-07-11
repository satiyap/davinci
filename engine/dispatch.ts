/**
 * Diagram-type dispatch (Phase 0).
 *
 * `detectDiagramType` scans the input for a `diagram <type>` first meaningful
 * line; `parseDiagram` delegates to the per-type parser; `renderDiagram`
 * switches on `kind`. Until Phases 1–2 land, workflow/architecture produce a
 * clear "not implemented yet" diagnostic so front-ends integrate the
 * dispatcher once and gain the new types as they ship.
 */
import type { DiagramType, DiagramModel, ParseResult, Diagnostic } from './types';
import { parse as parseSequence } from './sequence/parser';
import { render as renderSequence } from './sequence/svg';
import { diag, ErrorCodes, suggestKeyword } from './core/diagnostics';

const DIAGRAM_HEADER = /^\s*diagram\s+(\w+)\s*$/i;
const COMMENT_OR_EMPTY = /^\s*(#|$)/;

const KNOWN_TYPES: DiagramType[] = ['sequence', 'workflow', 'architecture'];

/**
 * Detect the diagram type. The first non-blank, non-comment line may be a
 * `diagram <type>` directive; absent ⇒ `sequence`. An unknown word after
 * `diagram` falls back to `sequence` and returns the carried DV0002 error.
 */
export function detectDiagramType(
  input: string,
): { type: DiagramType; diagnostic?: Diagnostic; headerLine?: number } {
  const lines = input.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (COMMENT_OR_EMPTY.test(line)) continue;
    const m = line.match(DIAGRAM_HEADER);
    if (m) {
      const word = (m[1] ?? '').toLowerCase();
      const lineNo = i + 1;
      if ((KNOWN_TYPES as string[]).includes(word)) {
        return { type: word as DiagramType, headerLine: lineNo };
      }
      // Unknown diagram type — suggest a known type when close.
      const hint = suggestKeyword(word, KNOWN_TYPES);
      return {
        type: 'sequence',
        headerLine: lineNo,
        diagnostic: diag(
          lineNo,
          ErrorCodes.DV0002,
          'error',
          `Unknown diagram type "${word}".`,
          hint ? `did you mean "${hint}"?` : undefined,
        ),
      };
    }
    // First meaningful line is not a `diagram` header ⇒ sequence.
    return { type: 'sequence' };
  }
  return { type: 'sequence' };
}

/** Strip a leading `diagram <type>` line so the per-type parser never sees it. */
function stripDiagramHeader(input: string): string {
  const lines = input.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (COMMENT_OR_EMPTY.test(line)) continue;
    if (DIAGRAM_HEADER.test(line)) {
      lines.splice(i, 1);
      return lines.join('\n');
    }
    return input; // first meaningful line isn't a header
  }
  return input;
}

/**
 * Parse any diagram DSL into a unified `DiagramModel`.
 *
 * Sequence diagrams fully render today; workflow/architecture return a model
 * whose only diagnostic is a "not implemented yet" error until their phases land.
 */
export function parseDiagram(input: string): DiagramModel {
  const detected = detectDiagramType(input);
  const body = detected.headerLine ? stripDiagramHeader(input) : input;

  if (detected.type === 'sequence') {
    const sequence: ParseResult = parseSequence(body);
    const diagnostics: Diagnostic[] = [...(sequence.diagnostics ?? [])];
    if (detected.diagnostic) diagnostics.unshift(detected.diagnostic);
    return { kind: 'sequence', sequence, diagnostics };
  }

  // workflow / architecture — not implemented until Phases 1–2.
  const notImpl: Diagnostic = diag(
    detected.headerLine ?? 1,
    ErrorCodes.DV0002,
    'error',
    `diagram type '${detected.type}' is not implemented yet.`,
    'only "diagram sequence" is available in this release.',
  );
  const diagnostics = detected.diagnostic ? [detected.diagnostic, notImpl] : [notImpl];

  if (detected.type === 'workflow') {
    return { kind: 'workflow', workflow: { direction: 'TB', diagnostics }, diagnostics };
  }
  return { kind: 'architecture', architecture: { direction: 'LR', diagnostics }, diagnostics };
}

/** Render a `DiagramModel` produced by `parseDiagram`. */
export function renderDiagram(model: DiagramModel, themeName?: string): string {
  if (model.kind === 'sequence' && model.sequence) {
    return renderSequence(model.sequence, themeName ?? 'default');
  }
  // workflow / architecture render nothing yet — emit a minimal error SVG so
  // front-ends get a valid document instead of a blank string.
  const msg = model.diagnostics.find((d) => d.severity === 'error')?.message ?? 'Nothing to render';
  const text = escapeXml(msg);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="60" viewBox="0 0 420 60" data-davinci-type="${model.kind}">
<rect width="100%" height="100%" fill="#fef2f2" />
<text x="210" y="36" font-family="Arial, sans-serif" font-size="14" fill="#b91c1c" text-anchor="middle">${text}</text>
</svg>`;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}