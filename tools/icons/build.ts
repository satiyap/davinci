/**
 * tools/icons/build.ts — icon-pack ingestion pipeline (hotfix-09).
 *
 * Fetches each ready pack's source SVGs, normalizes them onto davinci's
 * 56px tile (64×64 viewBox, 4px padding → content box 4..60), themes them,
 * and emits:
 *   - `engine/icons/packs/{pack}.ts`        generated data (committed)
 *   - `tools/icons/contact-sheet.html`     review UI (light + dark)
 *
 * Pending-assets packs (official cloud artwork) are skipped with a notice;
 * their manifest + allowlist are recorded in manifest.ts so the generator is
 * ready the moment the asset zips land in tools/icons/assets/.
 *
 * Run:  bun run tools/icons/build.ts
 */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import {
  TECH_MANIFEST, AWS_MANIFEST, AWS_PENDING, SI_BASE, ALL_MANIFESTS,
  type PackManifest, type IconSpec,
} from './manifest.ts';

const ROOT = join(dirname(import.meta.dir), '..'); // repo root
const PACKS_DIR = join(ROOT, 'engine', 'icons', 'packs');
const TOOLS_DIR = join(ROOT, 'tools', 'icons');

// ---- helpers --------------------------------------------------------------

/** Relative luminance (sRGB) of a #rrggbb hex, 0..1. */
function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const ch = (v: number): number => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const r = (n >> 16) & 0xff, g = (n >> 8) & 0xff, b = n & 0xff;
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

/** WCAG contrast ratio between two hex colors. */
function contrast(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  const hi = Math.max(la, lb), lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

const DARK_GLYPH = '#1E293B';

/** Pick the glyph color: white by default (brand-consistent), switching to
 *  dark only when white fails the WCAG 3:1 non-text contrast minimum. */
function glyphColor(brand: string): string {
  if (contrast(brand, '#FFFFFF') >= 3) return '#FFFFFF';
  return contrast(brand, DARK_GLYPH) >= contrast(brand, '#FFFFFF') ? DARK_GLYPH : '#FFFFFF';
}

/** Extract the single <path d="…"> from a Simple Icons SVG. */
function extractPath(svg: string): string {
  const paths = [...svg.matchAll(/<path\b[^>]*\bd="([^"]*)"[^>]*>/gi)];
  if (paths.length !== 1) {
    throw new Error(`expected exactly one <path>, found ${paths.length}`);
  }
  return paths[0]![1]!;
}

/** Theme a Simple Icons 24×24 monochrome path onto davinci's 64×64 tile. */
function themeSimpleIcon(brand: string, d: string): string {
  const glyph = glyphColor(brand);
  // 24×24 → content box 4..60 (56px): translate(4,4) scale(56/24).
  return `<rect x="4" y="4" width="56" height="56" rx="11" fill="${brand}"/>`
    + `<g transform="translate(4 4) scale(2.3333)" fill="${glyph}"><path d="${d}"/></g>`;
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.text();
}

// ---- pack emission --------------------------------------------------------

interface BuiltIcon { spec: IconSpec; inner: string; }

async function buildTechPack(manifest: PackManifest): Promise<BuiltIcon[]> {
  const out: BuiltIcon[] = [];
  for (const spec of manifest.icons) {
    const url = `${SI_BASE}/icons/${spec.source}.svg`;
    process.stdout.write(`  fetch ${spec.ref.padEnd(16)} ${url}\n`);
    const svg = await fetchText(url);
    const d = extractPath(svg);
    const inner = themeSimpleIcon(spec.brand, d);
    out.push({ spec, inner });
  }
  return out;
}

// ---- AWS official service icons ------------------------------------------

/** Ensure the official AWS asset package is unzipped under
 *  tools/icons/assets/aws/. The 13MB zip is fetched from the pinned URL the
 *  first time (gitignored — only the generated pack is committed). */
async function ensureAwsAssets(manifest: PackManifest): Promise<string> {
  const assetsDir = join(TOOLS_DIR, 'assets', 'aws');
  const marker = join(assetsDir, manifest.sourceVersion.replace(/[^A-Za-z0-9]/g, '_'));
  if (existsSync(marker)) return assetsDir;
  mkdirSync(assetsDir, { recursive: true });
  const zipPath = join(assetsDir, 'asset-package.zip');
  if (!existsSync(zipPath)) {
    process.stdout.write(`  downloading AWS asset package from ${manifest.sourceUrl}\n`);
    const res = await fetch(manifest.sourceUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${manifest.sourceUrl}`);
    const buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(zipPath, buf);
  }
  // Shell out to the system unzipper (build-time tool, available on macOS/Linux).
  const { exitCode } = Bun.spawnSync({
    cmd: ['unzip', '-qo', zipPath], cwd: assetsDir, stdout: 'ignore', stderr: 'inherit',
  });
  if (exitCode !== 0) throw new Error('unzip failed; is the `unzip` CLI available?');
  writeFileSync(marker, manifest.sourceVersion);
  return assetsDir;
}

/** Normalize an official AWS Arch_*_64 service icon (80×80, colored square +
 *  white glyph) onto davinci's 64×64 tile: strip <title>/ids, scale 80→64. */
function normalizeAwsServiceIcon(svg: string): string {
  // Inner content between the root svg tag and its close (skip XML decl).
  const svgOpen = svg.indexOf('<svg');
  const open = svg.indexOf('>', svgOpen);
  const close = svg.lastIndexOf('</svg>');
  let inner = svg.slice(open + 1, close);
  // Strip <title>…</title> and id="…" (avoid document-wide id collisions when
  // several icons render in one SVG document).
  inner = inner.replace(/<title>[\s\S]*?<\/title>/gi, '');
  inner = inner.replace(/\sid="[^"]*"/g, '');
  // The official icon is drawn in an 80×80 coordinate space; the renderer
  // places inner SVG on viewBox 0 0 64 64, so scale 80→64 (=0.8) keeps the
  // full-bleed colored square and the white glyph centred as AWS draws it.
  return `<g transform="scale(0.8)">${inner}</g>`;
}

async function buildAwsPack(manifest: PackManifest): Promise<BuiltIcon[]> {
  const { readdirSync } = await import('node:fs');
  const assetsDir = await ensureAwsAssets(manifest);
  const all = readdirSync(assetsDir, { recursive: true }) as string[];
  const out: BuiltIcon[] = [];
  for (const spec of manifest.icons) {
    const matches = all
      .filter((p) => !p.includes('__MACOSX') && p.endsWith(`${spec.source}.svg`) && p.includes('/64/'));
    if (matches.length === 0) {
      throw new Error(`AWS icon ${spec.ref}: ${spec.source}.svg (64) not found under ${assetsDir}`);
    }
    const path = join(assetsDir, matches[0]!);
    const svg = await fetchText(`file://${path}`);
    const inner = normalizeAwsServiceIcon(svg);
    out.push({ spec, inner });
  }
  return out;
}

function emitPackFile(
  manifest: PackManifest, built: BuiltIcon[], exportName: string, file: string,
): void {
  const entries = built.map(({ spec, inner }) =>
    `  ${JSON.stringify(spec.ref)}: ${JSON.stringify(inner)},`,
  ).join('\n');
  const nonCc0 = built
    .filter((b) => b.spec.license !== 'CC0-1.0')
    .map((b) => ` *   ${b.spec.ref.padEnd(16)} ${b.spec.license}`)
    .join('\n');
  const header = `/**
 * ${manifest.title} icon pack — GENERATED by tools/icons/build.ts.
 *
 * Source:    ${manifest.sourceUrl}
 * Version:   ${manifest.sourceVersion}
 * License:   ${manifest.license} (${manifest.licenseUrl})
 *
 * ${manifest.note ?? ''}
 *
 * Per-icon licenses that differ from the collection license:
${nonCc0 || ' *   (all icons inherit the collection license)'}
 *
 * Each value is inner SVG for a 64×64 viewBox (no outer <svg> tag). DO NOT
 * EDIT BY HAND — re-run the pipeline: \`bun run tools/icons/build.ts\`.
 */
export const ${exportName}: Record<string, string> = {
${entries}
};
`;
  writeFileSync(join(PACKS_DIR, file), header);
}

// ---- contact sheet --------------------------------------------------------

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function tile(inner: string, ref: string): string {
  return `<div class="cell"><svg width="56" height="56" viewBox="0 0 64 64">${inner}</svg>`
    + `<div class="ref">${escapeHtml(ref)}</div></div>`;
}

function pendingCell(ref: string): string {
  return `<div class="cell pending"><div class="ph">56</div><div class="ref">${escapeHtml(ref)}</div></div>`;
}

function section(title: string, className: string, cells: string): string {
  return `<section class="${className}"><h2>${escapeHtml(title)}</h2><div class="grid">${cells}</div></section>`;
}

function contactSheet(
  tech: BuiltIcon[],
  aws: BuiltIcon[],
  pending: { manifest: PackManifest }[],
): string {
  const techCells = tech.map((b) => tile(b.inner, `tech.${b.spec.ref}`)).join('');
  const awsCells = aws.map((b) => tile(b.inner, `aws.${b.spec.ref}`)).join('');
  const awsPendingCells = AWS_PENDING
    .map((ref) => pendingCell(`aws.${ref}`)).join('');
  const pendSections = pending.map(({ manifest }) => {
    const cells = manifest.icons
      .map((i) => pendingCell(`${manifest.name}.${i.ref}`)).join('');
    return section(`${manifest.title} — pending official assets`, 'pending', cells);
  }).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>davinci icon contact sheet (hotfix-09)</title>
<style>
  :root {
    --bg: #f8fafc; --fg: #0f172a; --muted: #64748b; --card: #ffffff;
    --line: #e2e8f0;
  }
  .dark {
    --bg: #0f172a; --fg: #e2e8f0; --muted: #94a3b8; --card: #1e293b;
    --line: #334155;
  }
  body { margin: 0; background: var(--bg); color: var(--fg);
    font: 13px/1.4 -apple-system, system-ui, Segoe UI, Roboto, sans-serif; }
  header { padding: 16px 24px; border-bottom: 1px solid var(--line); }
  header h1 { margin: 0 0 4px; font-size: 16px; }
  header p { margin: 0; color: var(--muted); }
  main { padding: 24px; }
  .controls { margin: 0 0 16px; }
  .controls button { padding: 6px 12px; border: 1px solid var(--line);
    background: var(--card); color: var(--fg); border-radius: 6px; cursor: pointer; }
  section { margin-bottom: 28px; }
  section h2 { margin: 0 0 12px; font-size: 14px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, 96px);
    gap: 12px; }
  .cell { background: var(--card); border: 1px solid var(--line);
    border-radius: 8px; padding: 12px 8px; text-align: center; }
  .cell .ref { margin-top: 8px; font-size: 10px; color: var(--muted);
    word-break: break-all; }
  .cell.pending .ph { width: 56px; height: 56px; margin: 0 auto;
    border: 1px dashed var(--line); border-radius: 11px; color: var(--muted);
    font-size: 11px; display: grid; place-items: center; opacity: .6; }
</style>
</head>
<body>
<header>
  <h1>davinci icon contact sheet — hotfix-09</h1>
  <p>Every ingested icon rendered at 56px on the davinci tile. Generated by
  <code>tools/icons/build.ts</code> — review before a pack lands in the engine.</p>
</header>
<main>
  <div class="controls"><button id="theme">switch to dark</button></div>
  ${section('Tech stack (Simple Icons, CC0-1.0 collection)', 'ready', techCells)}
  ${section('AWS (official Architecture Icons, Q1 2025)', 'ready', awsCells)}
  ${section('AWS — pending (no Arch_*_64 in this release)', 'pending', awsPendingCells)}
  ${pendSections}
</main>
<script>
  const btn = document.getElementById('theme');
  btn.addEventListener('click', () => {
    const dark = document.body.classList.toggle('dark');
    btn.textContent = dark ? 'switch to light' : 'switch to dark';
  });
</script>
</body>
</html>
`;
}

// ---- main -----------------------------------------------------------------

async function main(): Promise<void> {
  mkdirSync(PACKS_DIR, { recursive: true });

  console.log('Building tech pack (Simple Icons 16.26.0)…');
  const tech = await buildTechPack(TECH_MANIFEST);
  emitPackFile(TECH_MANIFEST, tech, 'TECH_ICONS', 'tech.ts');
  console.log('  emitted engine/icons/packs/tech.ts (' + tech.length + ' icons)');

  console.log('Building AWS pack (official Architecture Icons, Q1 2025)…');
  const aws = await buildAwsPack(AWS_MANIFEST);
  emitPackFile(AWS_MANIFEST, aws, 'AWS_ICONS', 'aws.ts');
  console.log('  emitted engine/icons/packs/aws.ts (' + aws.length + ' icons)');

  const pending = ALL_MANIFESTS
    .filter((m) => m.status === 'pending-assets')
    .map((m) => ({ manifest: m }));
  for (const { manifest } of pending) {
    console.log(`Skipping ${manifest.name}: ${manifest.note}`);
  }

  const html = contactSheet(tech, aws, pending);
  writeFileSync(join(TOOLS_DIR, 'contact-sheet.html'), html);
  console.log('  emitted tools/icons/contact-sheet.html');

  // Summary + bundle note for the PR description.
  const techBytes = tech.reduce((n, b) => n + b.inner.length, 0);
  const awsBytes = aws.reduce((n, b) => n + b.inner.length, 0);
  console.log('\\nDone. tech: ' + tech.length + ' icons (~' + techBytes + ' bytes), aws: ' + aws.length + ' icons (~' + awsBytes + ' bytes).');
  if (pending.length) {
    console.log('Pending (official assets not supplied): '
      + pending.map((p) => p.manifest.name).join(', '));
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});