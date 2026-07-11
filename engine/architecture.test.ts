import { test, expect, describe } from 'bun:test';
import { parseDiagram, renderDiagram } from './index.ts';
import { parseArchitecture } from './architecture/parser.ts';
import { layoutArchitecture } from './architecture/layout.ts';

const arch = (dsl: string) => parseArchitecture(dsl);

describe('architecture parser — zones', () => {
  test('nesting + membership', () => {
    const m = arch(`zone "Edge"
  app Web as Web
  zone "Inner"
    service Svc as Svc
  end zone
end zone`);
    expect(m.zones.length).toBe(2);
    expect(m.zones.find((z) => z.label === 'Edge')?.nodeIds).toEqual(['Web']);
    expect(m.zones.find((z) => z.label === 'Inner')?.nodeIds).toEqual(['Svc']);
    expect(m.nodes.find((n) => n.id === 'Svc')?.zoneId).toBe('z1');
  });

  test('unclosed zone → DV2002 warning + auto-close', () => {
    const m = arch('zone "Edge"\n  app Web as Web');
    expect(m.diagnostics.some((d) => d.code === 'DV2002')).toBe(true);
  });

  test('stray end zone → DV2001 error', () => {
    const m = arch('app Web as Web\nend zone');
    expect(m.diagnostics.some((d) => d.code === 'DV2001')).toBe(true);
  });

  test('max nesting depth 4 → deeper errors', () => {
    const dsl = 'zone "1"\nzone "2"\nzone "3"\nzone "4"\nzone "5"\nend zone\nend zone\nend zone\nend zone\nend zone';
    const m = arch(dsl);
    expect(m.diagnostics.some((d) => d.severity === 'error' && d.message.includes('nest'))).toBe(true);
  });

  test('unknown zone kind → DV2003 warning', () => {
    const m = arch('zone mars "Colony"\nend zone');
    expect(m.diagnostics.some((d) => d.code === 'DV2003')).toBe(true);
  });
});

describe('architecture parser — nodes & edges', () => {
  test('each node kind parses', () => {
    const m = arch('person P\nactor A\nservice S\napp App\ngateway G\ndatabase D\ncache C\nqueue Q\nstorage St\nfunction F\nexternal E\nnode N');
    expect(m.nodes.map((n) => n.kind).sort()).toEqual(
      ['person', 'actor', 'service', 'app', 'gateway', 'database', 'cache', 'queue', 'storage', 'function', 'external', 'node'].sort(),
    );
  });

  test('implicit node from edge → node + DV1001', () => {
    const m = arch('service A as A\nA -> B');
    expect(m.nodes.find((n) => n.id === 'B')?.kind).toBe('node');
    expect(m.diagnostics.some((d) => d.code === 'DV1001')).toBe(true);
  });

  test('<-> allowed and bidirectional', () => {
    const m = arch('service A as A\nservice B as B\nA <-> B: ping');
    expect(m.edges[0]?.bidirectional).toBe(true);
  });

  test('--> dashed edge', () => {
    const m = arch('service A as A\nservice B as B\nA --> B: async');
    expect(m.edges[0]?.arrowType).toBe('dashed');
  });

  test('layers parse', () => {
    const m = arch('service A as A\nservice B as B\nlayer edge A, B');
    expect(m.participantLayers?.get('A')).toBe('edge');
    expect(m.participantLayers?.get('B')).toBe('edge');
  });
});

describe('architecture layout — invariants', () => {
  const mClean = arch(`person Customer as Customer
external "Stripe" as Stripe
zone "Edge"
  app "Web App" as Web
  gateway "API Gateway" as GW
end zone
zone "Core"
  service "Order Service" as Orders
  zone "Data"
    database "Orders DB" as DB
    cache Redis as Redis
  end zone
end zone
Customer -> Web: HTTPS
Web -> GW: REST
GW -> Orders: gRPC
Orders -> DB: SQL
Orders -> Redis: cache`);
  const L = layoutArchitecture(mClean);

  test('all coordinates finite', () => {
    for (const r of L.nodeRects.values()) {
      expect(Number.isFinite(r.x)).toBe(true);
      expect(Number.isFinite(r.y)).toBe(true);
    }
    for (const z of L.zoneBoxes.values()) {
      expect(Number.isFinite(z.x)).toBe(true);
      expect(Number.isFinite(z.w)).toBe(true);
      expect(z.w).toBeGreaterThan(0);
    }
  });

  test('children strictly inside their parent zone (±0)', () => {
    const zones = mClean.zones;
    for (const z of zones) {
      const zb = L.zoneBoxes.get(z.id);
      if (!zb) continue;
      for (const childId of z.children) {
        const cb = L.zoneBoxes.get(childId);
        if (!cb) continue;
        expect(cb.x).toBeGreaterThanOrEqual(zb.x);
        expect(cb.y).toBeGreaterThanOrEqual(zb.y);
        expect(cb.x + cb.w).toBeLessThanOrEqual(zb.x + zb.w);
        expect(cb.y + cb.h).toBeLessThanOrEqual(zb.y + zb.h);
      }
      for (const nodeId of z.nodeIds) {
        const r = L.nodeRects.get(nodeId);
        if (!r) continue;
        expect(r.x).toBeGreaterThanOrEqual(zb.x);
        expect(r.y).toBeGreaterThanOrEqual(zb.y);
        expect(r.x + r.w).toBeLessThanOrEqual(zb.x + zb.w);
        expect(r.y + r.h).toBeLessThanOrEqual(zb.y + zb.h);
      }
    }
  });

  test('sibling zones/nodes never overlap', () => {
    const zones = mClean.zones;
    for (const z of zones) {
      const sibs: { x: number; y: number; w: number; h: number }[] = [];
      for (const cid of z.children) { const cb = L.zoneBoxes.get(cid); if (cb) sibs.push(cb); }
      for (const nid of z.nodeIds) { const r = L.nodeRects.get(nid); if (r) sibs.push(r); }
      for (let i = 0; i < sibs.length; i++) {
        for (let j = i + 1; j < sibs.length; j++) {
          const a = sibs[i]!, b = sibs[j]!;
          const overlap = !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
          expect(overlap).toBe(false);
        }
      }
    }
  });
});

describe('architecture render — smoke + traceability + legend', () => {
  test('renders valid SVG with data-davinci-type and traceability', () => {
    const svg = renderDiagram(parseDiagram(require('fs').readFileSync('../examples/arch-payments.dsl', 'utf-8')));
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('data-davinci-type="architecture"');
    expect(svg).toContain('data-id="Orders"');
    expect(svg).toContain('data-edge="Orders->DB"');
    expect(svg).toContain('</svg>');
  });

  test('layer legend renders when `layer` lines present', () => {
    const svg = renderDiagram(parseDiagram(require('fs').readFileSync('../examples/arch-payments.dsl', 'utf-8')));
    expect(svg).toContain('>Edge<');
    expect(svg).toContain('>Data<');
  });

  test('nested zone rendering (Data inside Core)', () => {
    const svg = renderDiagram(parseDiagram(require('fs').readFileSync('../examples/arch-payments.dsl', 'utf-8')));
    expect(svg).toContain('>Core<');
    expect(svg).toContain('>Data<');
  });
});