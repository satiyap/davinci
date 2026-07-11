#!/usr/bin/env bun
/**
 * Regenerate golden SVG files for the sequence-example corpus.
 *
 * Run via: `bun run update-golden` (from engine/).
 * Committing the regenerated goldens is a *deliberate* act — review the SVG
 * diff in a browser before committing.
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDiagram, renderDiagram } from '../index.ts';

const here = dirname(fileURLToPath(import.meta.url));
const examplesDir = join(here, '..', '..', 'examples');
const goldenDir = join(here, '..', 'testdata', 'golden');

if (!existsSync(goldenDir)) mkdirSync(goldenDir, { recursive: true });

const files = readdirSync(examplesDir).filter(
  (f) => f.endsWith('.dsl') && !f.startsWith('bench-'),
);

let count = 0;
for (const f of files) {
  const dsl = readFileSync(join(examplesDir, f), 'utf-8');
  const svg = renderDiagram(parseDiagram(dsl));
  writeFileSync(join(goldenDir, f.replace(/\.dsl$/, '.svg')), svg);
  count++;
}

console.log(`Regenerated ${count} golden SVGs in ${goldenDir}`);