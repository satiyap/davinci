#!/usr/bin/env bun
// Davinci CLI — a thin wrapper over the shared @davinci/engine.
// Same engine the web app runs; here it renders to SVG (and PNG via WASM).

import { readFileSync, writeFileSync } from 'node:fs';
import { parseDiagram, renderDiagram, themes } from '../../engine/index.ts';

const VERSION = '1.0.0';
const VALID_THEMES = Object.keys(themes);
const VALID_FORMATS = ['svg', 'png'] as const;

function usage(): void {
  console.log(`davinci ${VERSION} — sequence diagrams from plain text

Usage: davinci [options] <input.dsl>

Options:
  -o, --output <file>   Output file (default: stdout)
  -f, --format <fmt>    Output format: svg (default), png
  -s, --scale <n>       Scale factor for PNG (default: 1, try 2 for retina)
  -t, --theme <name>    Theme: ${VALID_THEMES.join(', ')}
  -h, --help            Show this help
  -v, --version         Show version

Examples:
  davinci diagram.dsl                        # SVG to stdout
  davinci diagram.dsl -o diagram.svg         # SVG to file
  davinci diagram.dsl -f png -o diagram.png  # PNG to file
  davinci diagram.dsl -f png -s 2 -o hd.png  # 2x retina PNG
  davinci -t vivid diagram.dsl               # with a theme
  cat diagram.dsl | davinci -                # read from stdin`);
}

async function toPng(svg: string, scale: number): Promise<Uint8Array> {
  const { Resvg, initWasm } = await import('@resvg/resvg-wasm');
  // Embedded at compile time so the standalone binary needs no external file.
  const wasmPath = (await import('@resvg/resvg-wasm/index_bg.wasm', { with: { type: 'file' } })).default;
  await initWasm(Bun.file(wasmPath).arrayBuffer());
  const opts = scale !== 1 ? { fitTo: { mode: 'zoom' as const, value: scale } } : undefined;
  return new Resvg(svg, opts).render().asPng();
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let inputFile: string | undefined;
  let outputFile: string | undefined;
  let themeName = 'default';
  let format: string = 'svg';
  let scale = 1;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-h' || arg === '--help') { usage(); return; }
    if (arg === '-v' || arg === '--version') { console.log(VERSION); return; }
    else if (arg === '-o' || arg === '--output') outputFile = args[++i];
    else if (arg === '-t' || arg === '--theme') themeName = args[++i];
    else if (arg === '-f' || arg === '--format') format = args[++i];
    else if (arg === '-s' || arg === '--scale') scale = parseFloat(args[++i]) || 1;
    else if (!inputFile) inputFile = arg;
  }

  // Auto-detect PNG from the output extension.
  if (outputFile && format === 'svg' && outputFile.endsWith('.png')) format = 'png';

  if (!VALID_FORMATS.includes(format as any)) {
    console.error(`Error: unknown format "${format}". Valid: ${VALID_FORMATS.join(', ')}`);
    process.exit(1);
  }
  if (!VALID_THEMES.includes(themeName)) {
    console.error(`Error: unknown theme "${themeName}". Valid: ${VALID_THEMES.join(', ')}`);
    process.exit(1);
  }
  if (!inputFile) { usage(); process.exit(1); }

  let dsl: string;
  try {
    dsl = inputFile === '-' ? readFileSync(0, 'utf-8') : readFileSync(inputFile, 'utf-8');
  } catch {
    console.error(`Error: cannot read file "${inputFile}"`);
    process.exit(1);
    return;
  }

  const model = parseDiagram(dsl);
  for (const d of model.diagnostics) {
    const sev = d.severity === 'error' ? 'error' : 'warning';
    const hint = d.hint ? ` (hint: ${d.hint})` : '';
    console.error(`line ${d.line} [${d.code}] ${sev}: ${d.message}${hint}`);
  }

  const svg = renderDiagram(model, themeName);

  if (format === 'png') {
    const png = await toPng(svg, scale);
    if (outputFile) {
      writeFileSync(outputFile, png);
      console.error(`Written ${png.length} bytes to ${outputFile}`);
    } else {
      process.stdout.write(png);
    }
  } else {
    if (outputFile) {
      writeFileSync(outputFile, svg);
      console.error(`Written to ${outputFile}`);
    } else {
      process.stdout.write(svg);
    }
  }
}

main();
