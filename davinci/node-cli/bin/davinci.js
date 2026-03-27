#!/usr/bin/env node

import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parse } from '../src/parser.js';
import { render } from '../src/renderer.js';

const require = createRequire(import.meta.url);
const { version } = require('../package.json');

const VALID_THEMES = ['default', 'vivid', 'corporate', 'ocean', 'earth', 'neon'];
const VALID_FORMATS = ['svg', 'png'];
const args = process.argv.slice(2);

function usage() {
  console.log(`Usage: davinci-drawingsjs [options] <input.dsl>

Options:
  -o, --output <file>   Output file (default: stdout)
  -f, --format <fmt>    Output format: svg (default), png
  -s, --scale <n>       Scale factor for PNG (default: 1, try 2 for retina)
  -t, --theme <name>    Theme: ${VALID_THEMES.join(', ')}
  -h, --help            Show this help
  -v, --version         Show version

Examples:
  davinci-drawingsjs diagram.dsl                        # SVG to stdout
  davinci-drawingsjs diagram.dsl -o diagram.svg         # SVG to file
  davinci-drawingsjs diagram.dsl -f png -o diagram.png  # PNG to file
  davinci-drawingsjs diagram.dsl -f png -s 2 -o hd.png # 2x retina PNG
  davinci-drawingsjs -t vivid diagram.dsl               # With theme
  cat diagram.dsl | davinci-drawingsjs -                # Read from stdin`);
}

let inputFile, outputFile, themeName = 'default', format = 'svg', scale = 1;

for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '-h' || arg === '--help') { usage(); process.exit(0); }
  if (arg === '-v' || arg === '--version') { console.log(version); process.exit(0); }
  if (arg === '-o' || arg === '--output') { outputFile = args[++i]; continue; }
  if (arg === '-t' || arg === '--theme') { themeName = args[++i]; continue; }
  if (arg === '-f' || arg === '--format') { format = args[++i]; continue; }
  if (arg === '-s' || arg === '--scale') { scale = parseFloat(args[++i]) || 1; continue; }
  if (!inputFile) inputFile = arg;
}

// Auto-detect format from output extension
if (outputFile && format === 'svg' && outputFile.endsWith('.png')) format = 'png';

if (!VALID_FORMATS.includes(format)) { console.error(`Error: Unknown format "${format}". Valid formats: ${VALID_FORMATS.join(', ')}`); process.exit(1); }
if (!VALID_THEMES.includes(themeName)) { console.error(`Error: Unknown theme "${themeName}". Valid themes: ${VALID_THEMES.join(', ')}`); process.exit(1); }

if (!inputFile) { usage(); process.exit(1); }

let dsl;
if (inputFile === '-') {
  dsl = readFileSync(0, 'utf-8');
} else {
  try { dsl = readFileSync(inputFile, 'utf-8'); }
  catch (e) { console.error(`Error: Cannot read file "${inputFile}"`); process.exit(1); }
}

const parseResult = parse(dsl);

if (parseResult.errors.length > 0) {
  parseResult.errors.forEach(e => console.error(`Line ${e.line}: ${e.message}`));
}

const svg = render(parseResult, themeName);

if (format === 'png') {
  let Resvg;
  try { ({ Resvg } = await import('@resvg/resvg-js')); }
  catch { console.error('PNG output requires @resvg/resvg-js. Install with: npm i @resvg/resvg-js'); process.exit(1); }

  const opts = { font: { loadSystemFonts: true }, ...(scale !== 1 ? { fitTo: { mode: 'zoom', value: scale } } : {}) };
  const png = new Resvg(svg, opts).render().asPng();

  if (outputFile) { writeFileSync(outputFile, png); console.error(`Written ${png.length} bytes to ${outputFile}`); }
  else process.stdout.write(png);
} else {
  if (outputFile) { writeFileSync(outputFile, svg); console.error(`Written to ${outputFile}`); }
  else process.stdout.write(svg);
}
