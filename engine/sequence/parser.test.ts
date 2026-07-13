import { test, expect, describe } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parse, parseDiagram, renderDiagram, themes, getTheme } from '../index.ts';
import type { Message } from '../index.ts';

const here = dirname(fileURLToPath(import.meta.url));
const examplesDir = join(here, '..', '..', 'examples');

describe('parser — participants', () => {
  test('explicit participants', () => {
    const pr = parse('participant Alice\nparticipant Bob');
    expect(pr.errors).toHaveLength(0);
    expect(pr.participants.map((p) => p.name)).toEqual(['Alice', 'Bob']);
  });

  test('alias: `participant "Web App" as App`', () => {
    const pr = parse('participant "Web App" as App\nApp -> App: ping');
    const p = pr.participants.find((x) => x.id === 'App');
    expect(p).toBeDefined();
    expect(p!.name).toBe('Web App');
  });

  test('implicit participants appear from a message', () => {
    const pr = parse('Alice -> Bob: Hi');
    expect(pr.participants.map((p) => p.id).sort()).toEqual(['Alice', 'Bob']);
  });

  test('stereotypes parse (actor, database)', () => {
    const pr = parse('actor User\ndatabase DB');
    expect(pr.participants.find((p) => p.id === 'User')!.type).toBe('actor');
    expect(pr.participants.find((p) => p.id === 'DB')!.type).toBe('database');
  });
});

describe('parser — messages', () => {
  const msg = (dsl: string) => parse(dsl).elements.find((e) => e.type === 'message') as Message;

  test('sync `->` is solid + filled', () => {
    const m = msg('A -> B: Request');
    expect(m).toMatchObject({ from: 'A', to: 'B', text: 'Request', arrowType: 'solid', arrowHead: 'filled' });
  });

  test('return `-->` is dashed', () => {
    expect(msg('A --> B: Reply').arrowType).toBe('dashed');
  });

  test('async `->>` is an open arrowhead', () => {
    expect(msg('A ->> B: Async').arrowHead).toBe('open');
  });
});

describe('parser — notes, fragments, meta', () => {
  test('note over parses', () => {
    const pr = parse('note over Alice: hello');
    expect(pr.elements.some((e) => e.type === 'note')).toBe(true);
  });

  test('alt/else produces fragment elements', () => {
    const pr = parse('alt ok\n  A -> B: x\nelse no\n  A -> C: y\nend');
    expect(pr.errors).toHaveLength(0);
    expect(pr.elements.some((e) => e.type.startsWith('fragment'))).toBe(true);
  });

  test('theme directive is captured', () => {
    expect(parse('theme vivid\nA -> B: x').themeName).toBe('vivid');
  });

  test('unknown syntax reports an error with a line number', () => {
    const pr = parse('$$$ not valid $$$');
    expect(pr.errors.length).toBeGreaterThan(0);
    expect(pr.errors[0].line).toBeGreaterThan(0);
  });
});

describe('themes', () => {
  test('seven built-in themes exist', () => {
    expect(Object.keys(themes)).toEqual(['default', 'vivid', 'corporate', 'ocean', 'earth', 'neon', 'casual']);
  });
  test('getTheme falls back to default for unknown', () => {
    expect(getTheme('nope')).toBe(getTheme('default'));
  });
  test('casual is the only sketch theme', () => {
    expect(getTheme('casual').sketch).toBe(true);
    expect(getTheme('casual').fontFamily).toBeTruthy();
    for (const name of ['default', 'vivid', 'corporate', 'ocean', 'earth', 'neon']) {
      expect(getTheme(name).sketch).toBeUndefined();
      expect(getTheme(name).fontFamily).toBeUndefined();
    }
  });
});

describe('render — smoke over every example', () => {
  const files = readdirSync(examplesDir).filter((f) => f.endsWith('.dsl'));
  test(`found ${files.length} example .dsl files`, () => {
    expect(files.length).toBeGreaterThan(0);
  });
  for (const f of files) {
    test(`renders ${f} to valid SVG`, () => {
      const dsl = readFileSync(join(examplesDir, f), 'utf-8');
      const svg = renderDiagram(parseDiagram(dsl));
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).toContain('</svg>');
      expect(svg.length).toBeGreaterThan(100);
    });
  }
});
