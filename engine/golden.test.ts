import { test, expect, describe } from 'bun:test';
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseDiagram, renderDiagram } from './index.ts';

const here = dirname(fileURLToPath(import.meta.url));
const examplesDir = join(here, '..', 'examples');
const reproDir = join(here, 'testdata', 'repro');
const goldenDir = join(here, 'testdata', 'golden');

// When UPDATE_GOLDEN=1, the test rewrites the golden files instead of comparing.
const UPDATE = process.env.UPDATE_GOLDEN === '1';

const files = readdirSync(examplesDir).filter(
  (f) => f.endsWith('.dsl') && !f.startsWith('bench-'),
);
// Repro fixtures (hotfix acceptance cases) are locked as goldens too, but live
// outside examples/ so they never appear in the web dropdown. Prefixed golden
// filename avoids collision with example goldens.
const reproFiles = readdirSync(reproDir).filter((f) => f.endsWith('.dsl'));

describe('golden — sequence examples render byte-identically', () => {
  test(`found ${files.length} top-level example .dsl files`, () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const f of files) {
    test(`golden: ${f}`, () => {
      const dsl = readFileSync(join(examplesDir, f), 'utf-8');
      const svg = renderDiagram(parseDiagram(dsl));
      const goldenPath = join(goldenDir, f.replace(/\.dsl$/, '.svg'));

      if (UPDATE) {
        if (!existsSync(goldenDir)) mkdirSync(goldenDir, { recursive: true });
        writeFileSync(goldenPath, svg);
        return;
      }

      if (!existsSync(goldenPath)) {
        throw new Error(
          `Missing golden file ${goldenPath}. Run \`bun run update-golden\` to generate it.`,
        );
      }
      const golden = readFileSync(goldenPath, 'utf-8');
      expect(svg).toBe(golden);
    }, 120000);
  }

  for (const f of reproFiles) {
    test(`golden (repro): ${f}`, () => {
      const dsl = readFileSync(join(reproDir, f), 'utf-8');
      const svg = renderDiagram(parseDiagram(dsl));
      const goldenPath = join(goldenDir, 'repro-' + f.replace(/\.dsl$/, '.svg'));

      if (UPDATE) {
        if (!existsSync(goldenDir)) mkdirSync(goldenDir, { recursive: true });
        writeFileSync(goldenPath, svg);
        return;
      }
      if (!existsSync(goldenPath)) {
        throw new Error(
          `Missing golden file ${goldenPath}. Run \`bun run update-golden\` to generate it.`,
        );
      }
      const golden = readFileSync(goldenPath, 'utf-8');
      expect(svg).toBe(golden);
    }, 120000);
  }
});