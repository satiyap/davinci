#!/usr/bin/env bun
// Davinci CLI — a thin wrapper over the shared @davinci/engine.
//
// Subcommands (Phase 4):
//   davinci render <in.dsl> [-o out.svg|png] [-t theme] [-s scale]   # default when no subcommand
//   davinci check  <in.dsl> [--json] [--strict]
//   davinci ast    <in.dsl> [--json]
//   davinci icons  list [pack] [--json]
//
// Exit codes: 0 success (warnings allowed) · 1 usage/IO error · 2 parse errors
// · 3 parse errors under --strict when only warnings exist.
//
// stdout is ONLY ever the artifact (SVG/PNG/JSON); all prose goes to stderr.

import { readFileSync, writeFileSync } from 'node:fs';
import {
  parseDiagram,
  renderDiagram,
  toAst,
  diagramStats,
  themes,
  listIcons,
} from '../../engine/index.ts';

const VERSION = '2.0.0';
const VALID_THEMES = Object.keys(themes);
const VALID_FORMATS = ['svg', 'png'] as const;

const SUBCOMMANDS = new Set(['render', 'check', 'ast', 'icons']);

function usage(): void {
  console.log(`davinci ${VERSION} — diagrams from plain text

Usage: davinci <subcommand> [options] <input.dsl>
       davinci [render options] <input.dsl>     # default subcommand is render

Subcommands:
  render <in.dsl> [-o out] [-f svg|png] [-t theme] [-s scale]   Render to SVG/PNG
  check  <in.dsl> [--json] [--strict]                           Validate; print diagnostics
  ast    <in.dsl> [--json]                                      Print the diagram AST as JSON
  icons  list [pack] [--json]                                   List icon-pack entries

Render options:
  -o, --output <file>   Output file (default: stdout)
  -f, --format <fmt>    Output format: svg (default), png
  -s, --scale <n>       Scale factor for PNG (default: 1, try 2 for retina)
  -t, --theme <name>    Theme: ${VALID_THEMES.join(', ')}

Exit codes: 0 ok · 1 usage/IO · 2 parse errors · 3 --strict with only warnings

Examples:
  davinci diagram.dsl                        # SVG to stdout
  davinci render diagram.dsl -o out.svg
  davinci render diagram.dsl -f png -s 2 -o hd.png
  davinci check diagram.dsl --json | jq .errors
  davinci ast diagram.dsl
  davinci icons list aws --json`);
}

async function toPng(svg: string, scale: number): Promise<Uint8Array> {
  const { Resvg, initWasm } = await import('@resvg/resvg-wasm');
  const wasmPath = (await import('@resvg/resvg-wasm/index_bg.wasm', { with: { type: 'file' } })).default;
  await initWasm(Bun.file(wasmPath).arrayBuffer());
  // Bundle Arimo (metric-compatible Arial clone) so WASM resvg — which sees no
  // system fonts — can rasterize every <text>. The engine emits
  // font-family="Arimo, Arial, sans-serif"; without these buffers all labels
  // are silently dropped (H1).
  const regularPath = (await import('../assets/Arimo-Regular.ttf', { with: { type: 'file' } })).default;
  const boldPath = (await import('../assets/Arimo-Bold.ttf', { with: { type: 'file' } })).default;
  const fontBuffers = [
    new Uint8Array(await Bun.file(regularPath).arrayBuffer()),
    new Uint8Array(await Bun.file(boldPath).arrayBuffer()),
  ];
  const opts = {
    font: { fontBuffers, defaultFontFamily: 'Arimo', loadSystemFonts: false },
    ...(scale !== 1 ? { fitTo: { mode: 'zoom' as const, value: scale } } : {}),
  };
  return new Resvg(svg, opts).render().asPng();
}

function readInput(file: string | undefined): string {
  if (!file) { usage(); process.exit(1); }
  try {
    return file === '-' ? readFileSync(0, 'utf-8') : readFileSync(file, 'utf-8');
  } catch {
    console.error(`Error: cannot read file "${file}"`);
    process.exit(1);
  }
}

/** Stable JSON stringify with sorted object keys (agents can diff ASTs). */
function stableJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}
function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return Object.keys(o).sort().reduce<Record<string, unknown>>((acc, k) => {
      acc[k] = sortKeys(o[k]);
      return acc;
    }, {});
  }
  return v;
}

function hasErrors(model: ReturnType<typeof parseDiagram>): boolean {
  return model.diagnostics.some((d) => d.severity === 'error');
}
function hasWarnings(model: ReturnType<typeof parseDiagram>): boolean {
  return model.diagnostics.some((d) => d.severity === 'warning');
}

// ——— subcommands ———

async function cmdRender(args: string[]): Promise<void> {
  let inputFile: string | undefined;
  let outputFile: string | undefined;
  let themeName = 'default';
  let format: string = 'svg';
  let scale = 1;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-h' || a === '--help') { usage(); return; }
    else if (a === '-o' || a === '--output') outputFile = args[++i];
    else if (a === '-t' || a === '--theme') themeName = args[++i] ?? 'default';
    else if (a === '-f' || a === '--format') format = args[++i] ?? 'svg';
    else if (a === '-s' || a === '--scale') scale = parseFloat(args[++i] ?? '1') || 1;
    else if (!inputFile && (a === '-' || !a.startsWith('-'))) inputFile = a;
  }
  if (outputFile && format === 'svg' && outputFile.endsWith('.png')) format = 'png';
  if (!VALID_FORMATS.includes(format as any)) {
    console.error(`Error: unknown format "${format}". Valid: ${VALID_FORMATS.join(', ')}`);
    process.exit(1);
  }
  if (!VALID_THEMES.includes(themeName)) {
    console.error(`Error: unknown theme "${themeName}". Valid: ${VALID_THEMES.join(', ')}`);
    process.exit(1);
  }

  const dsl = readInput(inputFile);
  const model = parseDiagram(dsl);
  printDiagnostics(model);
  const svg = renderDiagram(model, themeName);

  if (format === 'png') {
    const png = await toPng(svg, scale);
    if (outputFile) { writeFileSync(outputFile, png); console.error(`Written ${png.length} bytes to ${outputFile}`); }
    else process.stdout.write(png);
  } else {
    if (outputFile) { writeFileSync(outputFile, svg); console.error(`Written to ${outputFile}`); }
    else process.stdout.write(svg);
  }
  if (hasErrors(model)) process.exit(2);
}

function cmdCheck(args: string[]): void {
  let inputFile: string | undefined;
  let json = false;
  let strict = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--json') json = true;
    else if (a === '--strict') strict = true;
    else if (a === '-h' || a === '--help') { usage(); return; }
    else if (!inputFile && (a === '-' || !a.startsWith('-'))) inputFile = a;
  }
  const dsl = readInput(inputFile);
  const model = parseDiagram(dsl);
  const errors = hasErrors(model);
  const warnings = hasWarnings(model);

  if (json) {
    const stats = diagramStats(model);
    const out: Record<string, unknown> = {
      davinci: 1,
      type: model.kind,
      ok: !errors,
      errors: model.diagnostics,
      stats,
    };
    process.stdout.write(stableJson(out) + '\n');
  } else {
    printDiagnostics(model);
    if (errors) console.error(`\n${model.diagnostics.filter((d) => d.severity === 'error').length} error(s).`);
    else if (warnings) console.error(`\nOK with ${model.diagnostics.filter((d) => d.severity === 'warning').length} warning(s).`);
    else console.error('\nOK — no issues.');
  }

  if (errors) process.exit(2);
  if (strict && warnings && !errors) process.exit(3);
}

function cmdAst(args: string[]): void {
  let inputFile: string | undefined;
  let json = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--json') json = true;
    else if (a === '-h' || a === '--help') { usage(); return; }
    else if (!inputFile && (a === '-' || !a.startsWith('-'))) inputFile = a;
  }
  const dsl = readInput(inputFile);
  const model = parseDiagram(dsl);
  // ast is JSON-only; --json flag reserved for future formats.
  void json;
  process.stdout.write(stableJson(toAst(model)) + '\n');
  if (hasErrors(model)) process.exit(2);
}

function cmdIcons(args: string[]): void {
  let pack: string | undefined;
  let json = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === 'list') continue;
    if (a === '--json') json = true;
    else if (a === '-h' || a === '--help') { usage(); return; }
    else if (!pack && !a.startsWith('-')) pack = a;
  }
  const icons = listIcons(pack);
  if (json) {
    process.stdout.write(stableJson({ davinci: 1, pack: pack ?? '*', icons }) + '\n');
  } else {
    console.error(`${icons.length} icon(s)${pack ? ` in pack "${pack}"` : ''}:`);
    for (const ref of icons) console.log(ref);
  }
}

function printDiagnostics(model: ReturnType<typeof parseDiagram>): void {
  for (const d of model.diagnostics) {
    const sev = d.severity === 'error' ? 'error' : 'warning';
    const hint = d.hint ? ` (hint: ${d.hint})` : '';
    console.error(`line ${d.line} [${d.code}] ${sev}: ${d.message}${hint}`);
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === '-h' || args[0] === '--help') { usage(); return; }
  if (args[0] === '-v' || args[0] === '--version') { console.log(VERSION); return; }

  const explicit = SUBCOMMANDS.has(args[0]!);
  const sub = explicit ? args[0]! : 'render';
  const rest = explicit ? args.slice(1) : args;

  switch (sub) {
    case 'render': return await cmdRender(rest);
    case 'check': return cmdCheck(rest);
    case 'ast': return cmdAst(rest);
    case 'icons': return cmdIcons(rest);
  }
}

main();