/**
 * Diagram-type dispatch (Phase 0; workflow wired in Phase 1).
 *
 * `detectDiagramType` scans the input for a `diagram <type>` first meaningful
 * line; `parseDiagram` delegates to the per-type parser; `renderDiagram`
 * switches on `kind`. Architecture is stubbed until Phase 2.
 */
import type { DiagramType, DiagramModel, ParseResult, Diagnostic } from './types';
import { parse as parseSequence } from './sequence/parser';
import { render as renderSequence } from './sequence/svg';
import { parseWorkflow } from './workflow/parser';
import { FONT_FAMILY } from './core/text';
import { renderWorkflow } from './workflow/svg';
import { parseArchitecture } from './architecture/parser';
import { renderArchitecture } from './architecture/svg';
import { layoutWorkflow } from './workflow/layout';
import { layoutArchitecture } from './architecture/layout';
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
    return input;
  }
  return input;
}

/**
 * Parse any diagram DSL into a unified `DiagramModel`.
 *
 * Sequence and workflow fully render today; architecture returns a model whose
 * only diagnostic is a "not implemented yet" error until Phase 2.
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

  if (detected.type === 'workflow') {
    const workflow = parseWorkflow(body);
    const diagnostics = detected.diagnostic ? [detected.diagnostic, ...workflow.diagnostics] : workflow.diagnostics;
    return { kind: 'workflow', workflow, diagnostics };
  }

  const architecture = parseArchitecture(body);
  const diagnostics = detected.diagnostic ? [detected.diagnostic, ...architecture.diagnostics] : architecture.diagnostics;
  return { kind: 'architecture', architecture, diagnostics };
}

/** Render a `DiagramModel` produced by `parseDiagram`. */
export function renderDiagram(model: DiagramModel, themeName?: string): string {
  if (model.kind === 'sequence' && model.sequence) {
    return renderSequence(model.sequence, themeName ?? 'default');
  }
  if (model.kind === 'workflow' && model.workflow) {
    return renderWorkflow(model.workflow, themeName);
  }
  if (model.kind === 'architecture' && model.architecture) {
    return renderArchitecture(model.architecture, themeName);
  }
  // unreachable — emit a minimal error SVG.
  const msg = model.diagnostics.find((d) => d.severity === 'error')?.message ?? 'Nothing to render';
  const text = escapeXml(msg);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="60" viewBox="0 0 420 60" data-davinci-type="${model.kind}">
<rect width="100%" height="100%" fill="#fef2f2" />
<text x="210" y="36" font-family="${FONT_FAMILY}" font-size="14" fill="#b91c1c" text-anchor="middle">${text}</text>
</svg>`;
}

/**
 * Convert a `DiagramModel` to a stable, plain-JSON-serializable object.
 * Maps become objects; key ordering is sorted by the caller when serializing.
 * Bump the `davinci` schema version only on breaking shape changes.
 */
export function toAst(model: DiagramModel): object {
  const clean = (v: unknown): unknown => {
    if (v instanceof Map) {
      const o: Record<string, unknown> = {};
      for (const [k, val] of v) o[String(k)] = clean(val);
      return o;
    }
    if (Array.isArray(v)) return v.map(clean);
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) o[k] = clean(val);
      return o;
    }
    return v;
  };
  const body: Record<string, unknown> = { kind: model.kind };
  if (model.sequence) body.sequence = clean(model.sequence);
  if (model.workflow) body.workflow = clean(model.workflow);
  if (model.architecture) body.architecture = clean(model.architecture);
  body.diagnostics = clean(model.diagnostics);
  return { davinci: 1, type: model.kind, model: body };
}

/** Diagram-level stats for `check --json` (nodes/edges/lanes + layout metrics). */
export function diagramStats(model: DiagramModel): {
  nodes: number; edges: number; lanes: number;
  layout?: { crossings: number; backEdges: number; ranks: number; bends: number; area: [number, number] };
} {
  if (model.kind === 'workflow' && model.workflow) {
    const L = layoutWorkflow(model.workflow);
    const rankYs = new Set([...L.nodeRects.values()].map((r) => r.y));
    return {
      nodes: model.workflow.nodes.length,
      edges: model.workflow.edges.length,
      lanes: model.workflow.lanes.length,
      layout: {
        crossings: L.metrics.crossings,
        backEdges: L.backEdgeCount,
        ranks: rankYs.size,
        bends: L.metrics.bends,
        area: L.metrics.area,
      },
    };
  }
  if (model.kind === 'architecture' && model.architecture) {
    const L = layoutArchitecture(model.architecture);
    return {
      nodes: model.architecture.nodes.length,
      edges: model.architecture.edges.length,
      lanes: 0,
      layout: {
        crossings: L.metrics.crossings,
        backEdges: 0,
        ranks: 0,
        bends: L.metrics.bends,
        area: L.metrics.area,
      },
    };
  }
  // sequence: no graph layout metrics
  const seq = model.sequence;
  return {
    nodes: seq?.participants.length ?? 0,
    edges: seq?.elements.filter((e) => e.type === 'message').length ?? 0,
    lanes: 0,
  };
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}