import { describe, expect, test } from 'bun:test';
import {
  RoughOpts,
  roughArcD,
  roughArrowheadD,
  roughCurveD,
  roughEllipseD,
  roughLineD,
  roughLinearPathD,
  roughRectD,
  roughRoundedRectD,
  seedFrom,
  solidFillD,
} from './core/rough';

const base: RoughOpts = { seed: 42 };

const pts = [
  { x: 0, y: 0 },
  { x: 40, y: 10 },
  { x: 80, y: 60 },
  { x: 20, y: 90 },
];

// Each entry: name + a thunk that renders with a given seed.
const cases: Array<[string, (seed: number) => string]> = [
  ['roughLineD', (s) => roughLineD(0, 0, 100, 50, { seed: s })],
  ['roughLinearPathD', (s) => roughLinearPathD(pts, false, { seed: s })],
  ['roughRectD', (s) => roughRectD(5, 5, 120, 80, { seed: s })],
  ['roughRoundedRectD', (s) => roughRoundedRectD(5, 5, 120, 80, 12, { seed: s })],
  ['roughEllipseD', (s) => roughEllipseD(60, 40, 100, 70, { seed: s })],
  ['roughArcD', (s) => roughArcD(60, 40, 100, 70, 0, Math.PI, { seed: s })],
  ['roughCurveD', (s) => roughCurveD(pts, { seed: s })],
  ['solidFillD', (s) => solidFillD(pts, { seed: s })],
  ['roughArrowheadD', (s) => roughArrowheadD({ x: 0, y: 0 }, { x: 40, y: 20 }, { seed: s })],
];

describe('determinism', () => {
  for (const [name, fn] of cases) {
    test(`${name} is deterministic for identical inputs`, () => {
      expect(fn(7)).toBe(fn(7));
    });
    test(`${name} differs for different seeds`, () => {
      expect(fn(7)).not.toBe(fn(9999));
    });
  }
});

describe('seedFrom', () => {
  test('stable for the same key', () => {
    expect(seedFrom('hello')).toBe(seedFrom('hello'));
  });
  test('nonzero', () => {
    expect(seedFrom('')).not.toBe(0);
    expect(seedFrom('hello')).toBeGreaterThan(0);
    // even a key that would hash to 0 is coerced nonzero
    expect(seedFrom('anything')).not.toBe(0);
  });
  test('within 31 bits', () => {
    for (const k of ['a', 'bb', 'ccc', 'a longer key here', '🎨']) {
      const s = seedFrom(k);
      expect(s).toBeGreaterThan(0);
      expect(s).toBeLessThanOrEqual(0x7fffffff);
    }
  });
  test('differs for different keys', () => {
    expect(seedFrom('foo')).not.toBe(seedFrom('bar'));
    expect(seedFrom('node-1')).not.toBe(seedFrom('node-2'));
  });
});

function count(str: string, ch: string): number {
  let n = 0;
  for (const c of str) if (c === ch) n++;
  return n;
}

describe('output shape', () => {
  test('roughLineD is a double stroke: 2 M and 2 C', () => {
    const d = roughLineD(0, 0, 100, 50, base);
    expect(count(d, 'M')).toBe(2);
    expect(count(d, 'C')).toBe(2);
  });

  test('roughLineD single stroke with disableMultiStroke: 1 M and 1 C', () => {
    const d = roughLineD(0, 0, 100, 50, { seed: 42, disableMultiStroke: true });
    expect(count(d, 'M')).toBe(1);
    expect(count(d, 'C')).toBe(1);
  });

  test('solidFillD emits M + L only (no C)', () => {
    const d = solidFillD(pts, base);
    expect(count(d, 'M')).toBe(1);
    expect(count(d, 'L')).toBe(pts.length - 1);
    expect(count(d, 'C')).toBe(0);
  });
});

describe('preserveVertices keeps segment junctions exact', () => {
  test('linearPath endpoints equal the input vertices', () => {
    const verts = [
      { x: 10, y: 20 },
      { x: 130, y: 25 },
      { x: 90, y: 140 },
    ];
    const d = roughLinearPathD(verts, false, { seed: 3, preserveVertices: true });

    // Parse move (M) and bezier-endpoint (C ... x y) coordinates.
    // With preserveVertices, each segment starts exactly at a vertex (M)
    // and the cubic ends exactly at the next vertex.
    const moves: Array<[number, number]> = [];
    const ends: Array<[number, number]> = [];
    const mRe = /M([-\d.]+) ([-\d.]+)/g;
    let m: RegExpExecArray | null;
    while ((m = mRe.exec(d))) moves.push([+m[1], +m[2]]);
    const cRe = /C[-\d., ]+?, [-\d.]+ [-\d.]+, ([-\d.]+) ([-\d.]+)/g;
    let c: RegExpExecArray | null;
    while ((c = cRe.exec(d))) ends.push([+c[1], +c[2]]);

    // Segment starts: vertices 0 and 1 (each emitted twice for double stroke).
    const startSet = new Set(moves.map(([x, y]) => `${x},${y}`));
    expect(startSet.has('10,20')).toBe(true);
    expect(startSet.has('130,25')).toBe(true);

    // Segment ends: vertices 1 and 2.
    const endSet = new Set(ends.map(([x, y]) => `${x},${y}`));
    expect(endSet.has('130,25')).toBe(true);
    expect(endSet.has('90,140')).toBe(true);
  });
});

describe('coordinate precision', () => {
  test('all numbers have at most 2 decimals', () => {
    const outputs = cases.map(([, fn]) => fn(123));
    const numRe = /-?\d+(?:\.(\d+))?/g;
    for (const d of outputs) {
      let mm: RegExpExecArray | null;
      while ((mm = numRe.exec(d))) {
        const frac = mm[1];
        if (frac !== undefined) {
          expect(frac.length).toBeLessThanOrEqual(2);
        }
      }
    }
  });
});
