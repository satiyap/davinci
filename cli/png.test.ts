import { test, expect, describe } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { parseDiagram, renderDiagram } from '../engine/index.ts';

const here = dirname(fileURLToPath(import.meta.url));
const examplesDir = join(here, '..', 'examples');
const reproDir = join(here, '..', 'engine', 'testdata', 'repro');

/**
 * Rasterize an SVG string to PNG using the exact same font-embedding path the
 * CLI's `toPng` uses. Kept in sync with cli/src/davinci.ts (H1).
 */
async function svgToPng(svg: string, scale = 1): Promise<PNG> {
  const { Resvg, initWasm } = await import('@resvg/resvg-wasm');
  const wasmPath = (await import('@resvg/resvg-wasm/index_bg.wasm', { with: { type: 'file' } })).default;
  try { await initWasm(Bun.file(wasmPath).arrayBuffer()); } catch { /* already initialized */ }
  const regularPath = (await import('./assets/Arimo-Regular.ttf', { with: { type: 'file' } })).default;
  const boldPath = (await import('./assets/Arimo-Bold.ttf', { with: { type: 'file' } })).default;
  const fontBuffers = [
    new Uint8Array(await Bun.file(regularPath).arrayBuffer()),
    new Uint8Array(await Bun.file(boldPath).arrayBuffer()),
  ];
  const opts = {
    font: { fontBuffers, defaultFontFamily: 'Arimo', loadSystemFonts: false },
    ...(scale !== 1 ? { fitTo: { mode: 'zoom' as const, value: scale } } : {}),
  };
  const buf = new Resvg(svg, opts).render().asPng();
  return PNG.sync.read(Buffer.from(buf));
}

/** Count ink pixels (meaningfully darker than the near-white background). */
function inkPixelsIn(png: PNG, x0: number, y0: number, w: number, h: number): number {
  let ink = 0;
  for (let y = y0; y < y0 + h && y < png.height; y++) {
    for (let x = x0; x < x0 + w && x < png.width; x++) {
      const i = (png.width * y + x) << 2;
      const r = png.data[i]!, g = png.data[i + 1]!, b = png.data[i + 2]!, a = png.data[i + 3]!;
      // Perceived luminance; glyph strokes (dark blue text, black lines) fall
      // well below the near-white canvas. Threshold at ~#808080 luminance.
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (a > 128 && lum < 150) ink++;
    }
  }
  return ink;
}

describe('CLI PNG output — font embedding (H1)', () => {
  test('auth.dsl PNG renders text inside the first participant-header box', async () => {
    const dsl = readFileSync(join(examplesDir, 'auth.dsl'), 'utf-8');
    const svg = renderDiagram(parseDiagram(dsl), 'default');
    const png = await svgToPng(svg, 1);
    // The "User" header box is at (30,83) 100×36 in the default theme. Its glyph
    // strokes must survive rasterization — this is the regression test the
    // hotfix doc calls out ("bytes written" is not proof of visible text).
    const ink = inkPixelsIn(png, 30, 83, 100, 36);
    expect(ink).toBeGreaterThan(50);
  });

  test('OTT repro PNG renders many dark glyph pixels across the canvas', async () => {
    const dsl = readFileSync(join(reproDir, 'ott-streaming.dsl'), 'utf-8');
    const svg = renderDiagram(parseDiagram(dsl), 'default');
    const png = await svgToPng(svg, 1);
    // Zone titles, node labels, edge labels, legend text — the whole canvas
    // should carry hundreds of ink pixels once fonts are embedded.
    const ink = inkPixelsIn(png, 0, 0, png.width, png.height);
    expect(ink).toBeGreaterThan(500);
  });

  test('tech-pack icons rasterize with their brand tiles (hotfix-09)', async () => {
    const dsl = readFileSync(join(examplesDir, 'arch-tech-stack.dsl'), 'utf-8');
    const svg = renderDiagram(parseDiagram(dsl), 'default');
    const png = await svgToPng(svg, 2);
    // Every tech icon is a saturated brand-filled rounded square. Count
    // "colorful" pixels (high saturation, not near-white/black/grey) to
    // confirm the tiles survived the rasterizer — the usual breakage point for
    // gradients/clip-paths. Seven icons render, so expect many hundreds.
    let colorful = 0;
    for (let i = 0; i < png.data.length; i += 4) {
      const r = png.data[i]!, g = png.data[i + 1]!, b = png.data[i + 2]!, a = png.data[i + 3]!;
      if (a < 128) continue;
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      if (max - min > 60 && max > 60) colorful++;
    }
    expect(colorful).toBeGreaterThan(1000);
  });
});
