import { test, expect, describe } from 'bun:test';
import { parseDiagram, renderDiagram } from './index.ts';
import { parseWorkflow } from './workflow/parser.ts';
import { layoutWorkflow } from './workflow/layout.ts';
import { longestPathRanks, detectBackEdges } from './graph/dag.ts';

const wf = (dsl: string) => parseWorkflow(dsl);

describe('workflow parser — nodes', () => {
  test('each node kind parses', () => {
    const m = wf('start S\ntask T\nstop X\ndecision D\nsubprocess P\ninput I\noutput O\nwait W\nfork F\njoin J');
    expect(m.nodes.map((n) => n.kind).sort()).toEqual(
      ['decision', 'fork', 'input', 'join', 'start', 'stop', 'subprocess', 'task', 'wait', 'output'].sort(),
    );
  });

  test('alias sets id but keeps display name', () => {
    const m = wf('task "Validate order" as Validate');
    const n = m.nodes[0]!;
    expect(n.id).toBe('Validate');
    expect(n.name).toBe('Validate order');
  });

  test('implicit node from edge → task + DV1001', () => {
    const m = wf('task A\nA -> B');
    expect(m.nodes.find((n) => n.id === 'B')?.kind).toBe('task');
    expect(m.diagnostics.some((d) => d.code === 'DV1001')).toBe(true);
  });

  test('optional edge label', () => {
    const m = wf('decision D\ntask T\nD -> T: yes');
    expect(m.edges[0]?.label).toBe('yes');
    const m2 = wf('task A\ntask B\nA -> B');
    expect(m2.edges[0]?.label).toBeUndefined();
  });

  test('edge keyword collision: `Wait -> Stock` is an edge, not a wait node', () => {
    const m = wf('wait "Await" as Wait\ntask Stock\nWait -> Stock: restocked');
    expect(m.nodes.some((n) => n.kind === 'wait' && n.id === 'Wait')).toBe(true);
    expect(m.nodes.some((n) => n.id === '-> Stock: restocked')).toBe(false);
    expect(m.edges.some((e) => e.from === 'Wait' && e.to === 'Stock' && e.label === 'restocked')).toBe(true);
  });
});

describe('workflow parser — lanes', () => {
  test('lane assigns membership', () => {
    const m = wf('lane Frontend\n  task A\nend lane\ntask B');
    expect(m.nodes.find((n) => n.id === 'A')?.laneId).toBe('lane0');
    expect(m.nodes.find((n) => n.id === 'B')?.laneId).toBeUndefined();
    expect(m.lanes[0]?.label).toBe('Frontend');
  });

  test('lane not closed → warning + auto-close', () => {
    const m = wf('lane X\ntask A');
    expect(m.diagnostics.some((d) => d.message.includes('not closed'))).toBe(true);
  });

  test('nested lane → error', () => {
    const m = wf('lane A\nlane B\nend lane\nend lane');
    expect(m.diagnostics.some((d) => d.message.includes('Nested'))).toBe(true);
  });

  test('end lane without open lane → error', () => {
    const m = wf('task A\nend lane');
    expect(m.diagnostics.some((d) => d.message.includes('without an open lane'))).toBe(true);
  });
});

describe('workflow parser — decisions', () => {
  test('decision with >1 unlabeled outgoing → DV1002', () => {
    const m = wf('decision D\ntask A\ntask B\nD -> A\nD -> B');
    expect(m.diagnostics.some((d) => d.code === 'DV1002')).toBe(true);
  });
  test('decision with labeled branches → no DV1002', () => {
    const m = wf('decision D\ntask A\ntask B\nD -> A: yes\nD -> B: no');
    expect(m.diagnostics.some((d) => d.code === 'DV1002')).toBe(false);
  });
});

describe('workflow parser — arrow grammar', () => {
  test('`-x` parses as a cross-head abort edge (not a mis-split target)', () => {
    const m = wf('task A\ntask B\nA -x B: abort');
    expect(m.diagnostics.some((d) => d.code === 'DV1001')).toBe(false);
    const e = m.edges.find((x) => x.from === 'A' && x.to === 'B');
    expect(e).toBeTruthy();
    expect(e!.arrowHead).toBe('cross');
  });
  test('`--x` is a dashed cross edge', () => {
    const m = wf('task A\ntask B\nA --x B');
    const e = m.edges.find((x) => x.from === 'A' && x.to === 'B');
    expect(e!.arrowHead).toBe('cross');
    expect(e!.arrowType).toBe('dashed');
  });
});

describe('workflow parser — arrange hints', () => {
  test('all four forms parse', () => {
    const m = wf(`
task A as A
task B as B
task C as C
arrange rank same A, B
arrange A before B
arrange order A, B, C
arrange align A, B
`);
    expect(m.hints.sameRank).toEqual([['A', 'B']]);
    expect(m.hints.before).toEqual([['A', 'B']]);
    expect(m.hints.order).toEqual([['A', 'B', 'C']]);
    expect(m.hints.align).toEqual([['A', 'B']]);
  });

  test('DV4001 on cyclic before — the later line loses', () => {
    const m = wf('task A as A\ntask B as B\narrange A before B\narrange B before A');
    expect(m.diagnostics.some((d) => d.code === 'DV4001')).toBe(true);
    // one of the two remains (the first one)
    expect(m.hints.before.length).toBe(1);
  });

  test('DV4002 on unknown id — constraint dropped', () => {
    const m = wf('task A as A\narrange rank same A, Z');
    expect(m.diagnostics.some((d) => d.code === 'DV4002')).toBe(true);
    expect(m.hints.sameRank.length).toBe(0);
  });
});

describe('workflow parser — back edges & validation', () => {
  test('DV1003 unreachable node', () => {
    const m = wf('start S\ntask A\ntask B\nS -> A');
    expect(m.diagnostics.some((d) => d.code === 'DV1003' && d.message.includes('B'))).toBe(true);
  });
  test('DV1004 stop with outbound', () => {
    const m = wf('start S\nstop X\ntask T\nS -> X\nX -> T');
    expect(m.diagnostics.some((d) => d.code === 'DV1004')).toBe(true);
  });
  test('<-> warns and renders as ->', () => {
    const m = wf('task A\ntask B\nA <-> B');
    expect(m.diagnostics.some((d) => d.message.includes('<->'))).toBe(true);
    expect(m.edges[0]?.arrowType).toBe('solid');
  });
});

describe('graph/dag', () => {
  const items = (ids: string[]) => ids.map((id) => ({ id, w: 10, h: 10 }));
  test('chain → ranks 0,1,2', () => {
    const r = longestPathRanks(items(['a', 'b', 'c']), [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }]);
    expect([r.get('a'), r.get('b'), r.get('c')]).toEqual([0, 1, 2]);
  });
  test('cycle → back edge detected', () => {
    const { back } = detectBackEdges(items(['a', 'b', 'c']), [
      { from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'a' },
    ]);
    expect(back.size).toBe(1);
  });
  test('disconnected components both rank from 0', () => {
    const r = longestPathRanks(items(['a', 'b', 'c', 'd']), [{ from: 'a', to: 'b' }, { from: 'c', to: 'd' }]);
    expect(r.get('a')).toBe(0);
    expect(r.get('c')).toBe(0);
    expect(r.get('b')).toBe(1);
    expect(r.get('d')).toBe(1);
  });
});

describe('workflow layout — invariants', () => {
  const m = wf(`
start Begin
task Validate as Validate
input Pay as Pay
decision Stock as Stock
task Ship as Ship
subprocess Backorder as Backorder
wait Wait as Wait
stop Done as Done
Begin -> Validate
Validate -> Pay
Pay -> Stock
Stock -> Ship: yes
Stock -> Backorder: no
Backorder -> Wait
Wait -> Stock: restocked
Ship -> Done
`);
  const L = layoutWorkflow(m);

  test('no NaN coordinates', () => {
    for (const r of L.nodeRects.values()) {
      expect(Number.isFinite(r.x)).toBe(true);
      expect(Number.isFinite(r.y)).toBe(true);
      expect(Number.isFinite(r.w)).toBe(true);
      expect(Number.isFinite(r.h)).toBe(true);
    }
  });

  test('no two node rects overlap', () => {
    const rects = [...L.nodeRects.values()];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!, b = rects[j]!;
        const overlap = !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
        expect(overlap).toBe(false);
      }
    }
  });

  test('every edge endpoint touches its node border (±2px)', () => {
    for (const er of L.edgeRoutes) {
      const src = L.nodeRects.get(er.edge.from)!;
      const dst = L.nodeRects.get(er.edge.to)!;
      const first = er.points[0]!;
      const last = er.points[er.points.length - 1]!;
      // first point on src border
      expect(first.x >= src.x - 2 && first.x <= src.x + src.w + 2).toBe(true);
      expect(first.y >= src.y - 2 && first.y <= src.y + src.h + 2).toBe(true);
      // last point on dst border
      expect(last.x >= dst.x - 2 && last.x <= dst.x + dst.w + 2).toBe(true);
      expect(last.y >= dst.y - 2 && last.y <= dst.y + dst.h + 2).toBe(true);
    }
  });

  test('back edge (Wait->Stock) routed through a side channel', () => {
    const back = L.edgeRoutes.find((er) => er.isBack);
    expect(back).toBeDefined();
    expect(back!.edge.from).toBe('Wait');
    expect(back!.edge.to).toBe('Stock');
    expect(L.backEdgeCount).toBe(1);
  });
});

describe('workflow arrange hints — alter layout', () => {
  test('rank same puts two tasks on one rank', () => {
    const a = layoutWorkflow(wf('task A as A\ntask B as B\nA -> B'));
    const b = layoutWorkflow(wf('task A as A\ntask B as B\nA -> B\narrange rank same A, B'));
    const rankA = (L: typeof a) => L.nodeRects.get('A')!.y;
    const rankB = (L: typeof a) => L.nodeRects.get('B')!.y;
    expect(Math.abs(rankA(b) - rankB(b))).toBeLessThanOrEqual(1);
    expect(Math.abs(rankA(a) - rankB(a))).toBeGreaterThan(1);
  });

});

describe('workflow render — smoke + traceability', () => {
  test('renders valid SVG with data-davinci-type', () => {
    const svg = renderDiagram(parseDiagram(require('fs').readFileSync('../examples/workflow-order.dsl', 'utf-8')));
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('data-davinci-type="workflow"');
    expect(svg).toContain('</svg>');
    expect(svg).toContain('data-id="Begin"');
    expect(svg).toContain('data-edge="Wait->Stock"');
  });

  test('direction LR transposes (Ship text stays horizontal)', () => {
    const m = parseDiagram(require('fs').readFileSync('../examples/workflow-lr.dsl', 'utf-8'));
    const svg = renderDiagram(m);
    expect(svg).toContain('data-davinci-type="workflow"');
    // text-anchor is horizontal (not rotated)
    expect(svg).toContain('text-anchor="middle"');
  });
});

describe('Hotfix 02 — workflow style tokens (S1/S2)', () => {
  const svg = renderDiagram(parseDiagram(require('fs').readFileSync('../examples/workflow-order.dsl', 'utf-8')));

  test('node names carry font-weight 600 and fill #1E293B', () => {
    expect(svg).toContain('font-weight="600"');
    expect(svg).toContain('fill="#1E293B"');
  });

  test('filled arrow marker uses the mockup path M0,0 L10,5 L0,10 z', () => {
    expect(svg).toContain('M0,0 L10,5 L0,10 z');
    expect(svg).toContain('markerWidth="7" markerHeight="7"');
  });

  test('title is 15px weight 700 fill #0F172A', () => {
    expect(svg).toMatch(/font-size="15"[^>]*font-weight="700"[^>]*fill="#0F172A"/);
  });

  test('WAIT stereo tag is neutral gray #94A3B8 at 8.5px', () => {
    const wf = renderDiagram(parseDiagram('diagram workflow\nstart S\nwait "Hold" as W\nS -> W'));
    expect(wf).toMatch(/font-size="8.5"[^>]*fill="#94A3B8"[^>]*>WAIT</);
  });

  test('edge labels are weight 500 fill #64748B', () => {
    expect(svg).toMatch(/font-weight="500" fill="#64748B"/);
  });
});