import { test, expect, describe } from 'bun:test';
import {
  parseDiagram,
  renderDiagram,
  detectDiagramType,
  render,
  parse,
  toAst,
  diagramStats,
} from './index.ts';

describe('detectDiagramType', () => {
  test('absent header ⇒ sequence', () => {
    expect(detectDiagramType('participant Alice\nA -> B: x').type).toBe('sequence');
  });
  test('diagram sequence ⇒ sequence', () => {
    expect(detectDiagramType('diagram sequence\nA -> B: x').type).toBe('sequence');
  });
  test('diagram workflow ⇒ workflow', () => {
    expect(detectDiagramType('diagram workflow\nstart Begin').type).toBe('workflow');
  });
  test('diagram architecture ⇒ architecture', () => {
    expect(detectDiagramType('diagram architecture\nservice "Api"').type).toBe('architecture');
  });
  test('unknown diagram word ⇒ sequence + DV0002', () => {
    const d = detectDiagramType('diagram flowchart');
    expect(d.type).toBe('sequence');
    expect(d.diagnostic?.code).toBe('DV0002');
  });
  test('header may be preceded by comments/blanks', () => {
    expect(detectDiagramType('# a comment\n\ndiagram workflow').type).toBe('workflow');
  });
});

describe('parseDiagram — sequence', () => {
  test('renders via renderDiagram identically to legacy render', () => {
    const dsl = 'participant Alice\nparticipant Bob\nAlice -> Bob: hi';
    const model = parseDiagram(dsl);
    expect(model.kind).toBe('sequence');
    expect(model.sequence).toBeDefined();
    expect(model.diagnostics).toHaveLength(0);
    expect(renderDiagram(model)).toBe(render(parse(dsl)));
  });

  test('diagram sequence header is accepted and stripped', () => {
    const dsl = 'diagram sequence\ntitle: T\nA -> B: x';
    const model = parseDiagram(dsl);
    expect(model.kind).toBe('sequence');
    expect(model.sequence?.title).toBe('T');
    expect(model.diagnostics).toHaveLength(0);
  });

  test('typo yields DV0001 with a "did you mean" hint', () => {
    const model = parseDiagram('partcipant Alice');
    const d = model.diagnostics.find((x) => x.code === 'DV0001');
    expect(d).toBeDefined();
    expect(d!.hint).toBe('did you mean "participant"?');
  });

  test('legacy errors array is preserved for back-compat', () => {
    const pr = parse('$$$ not valid $$$');
    expect(pr.errors.length).toBeGreaterThan(0);
    expect(pr.diagnostics?.[0]?.code).toBe('DV0001');
  });
});

describe('parseDiagram — workflow + architecture (implemented)', () => {
  test('workflow parses into a real model with a start node', () => {
    const model = parseDiagram('diagram workflow\nstart Begin\nstop Done\nBegin -> Done');
    expect(model.kind).toBe('workflow');
    expect(model.workflow?.nodes.length).toBe(2);
    expect(model.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);
  });
  test('architecture parses into a real model with a zone and a node', () => {
    const model = parseDiagram('diagram architecture\nzone "Edge"\n  app "Api" as Api\nend zone');
    expect(model.kind).toBe('architecture');
    expect(model.architecture?.zones.length).toBe(1);
    expect(model.architecture?.nodes.length).toBe(1);
    expect(model.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);
  });
  test('renderDiagram on an architecture produces a real architecture SVG', () => {
    const svg = renderDiagram(parseDiagram('diagram architecture\nservice "Api" as Api'));
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('data-davinci-type="architecture"');
    expect(svg).toContain('data-id="Api"');
    expect(svg).toContain('</svg>');
  });
  test('renderDiagram on a workflow produces a real workflow SVG', () => {
    const svg = renderDiagram(parseDiagram('diagram workflow\nstart S\nstop X\nS -> X'));
    expect(svg).toContain('data-davinci-type="workflow"');
    expect(svg).toContain('data-id="S"');
  });
});

describe('render — back-compatible dispatch', () => {
  test('render accepts a DiagramModel (has kind) and delegates', () => {
    const model = parseDiagram('A -> B: x');
    expect(render(model)).toBe(renderDiagram(model));
  });
  test('render accepts a legacy ParseResult unchanged', () => {
    const pr = parse('A -> B: x');
    expect(render(pr).startsWith('<svg')).toBe(true);
  });
});

describe('toAst + diagramStats', () => {
  test('toAst produces a stable plain-JSON object with davinci:1', () => {
    const m = parseDiagram('diagram workflow\nstart S\nstop X\nS -> X');
    const ast = toAst(m) as { davinci: number; type: string; model: Record<string, unknown> };
    expect(ast.davinci).toBe(1);
    expect(ast.type).toBe('workflow');
    expect(ast.model.kind).toBe('workflow');
    // reproducible across two runs (sorted keys)
    expect(JSON.stringify(ast)).toBe(JSON.stringify(toAst(m)));
  });

  test('toAst serializes Maps to objects', () => {
    const m = parseDiagram('participant A\nparticipant B\nA -> B: hi');
    const ast = toAst(m) as { model: { sequence: { participants: unknown[] } } };
    expect(Array.isArray(ast.model.sequence.participants)).toBe(true);
  });

  test('diagramStats for workflow includes layout metrics', () => {
    const m = parseDiagram('diagram workflow\nstart S\ntask T\nstop X\nS -> T\nT -> X');
    const stats = diagramStats(m);
    expect(stats.nodes).toBe(3);
    expect(stats.edges).toBe(2);
    expect(stats.layout?.crossings).toBe(0);
  });

  test('diagramStats for sequence omits layout', () => {
    const m = parseDiagram('A -> B: hi');
    const stats = diagramStats(m);
    expect(stats.layout).toBeUndefined();
    expect(stats.nodes).toBe(2);
  });
});

describe('sequence traceability', () => {
  test('root carries data-davinci-type=sequence; participants carry data-id', () => {
    const svg = renderDiagram(parseDiagram('participant Alice\nparticipant Bob\nAlice -> Bob: hi'));
    expect(svg).toContain('data-davinci-type="sequence"');
    expect(svg).toContain('data-id="Alice"');
    expect(svg).toContain('data-line="');
  });
});