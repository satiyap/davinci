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
  TECH_MANIFEST, AWS_MANIFEST, AWS_ALIASES, GCP_MANIFEST, AZURE_MANIFEST, SI_BASE, ALL_MANIFESTS,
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

/** Ensure a vendor asset package is unzipped under tools/icons/assets/<pack>/.
 *  Each pinned zip is fetched the first time (gitignored — only the generated
 *  pack is committed) and extracted with the system `unzip` CLI. */
async function ensureZipAssets(pack: string, manifest: PackManifest): Promise<string> {
  const { readdirSync } = await import('node:fs');
  const assetsDir = join(TOOLS_DIR, 'assets', pack);
  const marker = join(assetsDir, manifest.sourceVersion.replace(/[^A-Za-z0-9]/g, '_'));
  if (existsSync(marker)) return assetsDir;
  // If the vendor tree was already extracted (dropped in manually, or a
  // non-zip source like a tarball), use it as-is rather than re-downloading —
  // the pinned URL can rotate per release / not be a zip.
  if (existsSync(assetsDir)
      && (readdirSync(assetsDir, { recursive: true }) as string[])
        .some((n) => n.endsWith('.svg'))) {
    writeFileSync(marker, manifest.sourceVersion);
    return assetsDir;
  }
  mkdirSync(assetsDir, { recursive: true });
  const urls = [manifest.sourceUrl, ...(manifest.extraSourceUrls ?? [])];
  for (let i = 0; i < urls.length; i++) {
    const url = urls[i]!;
    const zipPath = join(assetsDir, `asset-${i}.zip`);
    if (!existsSync(zipPath)) {
      process.stdout.write('  downloading ' + pack + ' asset package from ' + url + '\n');
      const res = await fetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
      writeFileSync(zipPath, Buffer.from(await res.arrayBuffer()));
    }
    const { exitCode } = Bun.spawnSync({
      cmd: ['unzip', '-qo', zipPath], cwd: assetsDir, stdout: 'ignore', stderr: 'inherit',
    });
    if (exitCode !== 0) throw new Error('unzip failed for ' + url + '; is the `unzip` CLI available?');
  }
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
  inner = inner.replace(/<title>[\s\S]*?<\/title>/gi, '');
  inner = inner.replace(/\sid="[^"]*"/g, '');
  // AWS service icons are a full-bleed colored category square + a white glyph.
  // We want the transparent-background look (glyph only, no square): find the
  // 80x80 background rect's category color, drop the rect, and recolor the
  // white glyph to that color so the mark reads on any canvas and matches the
  // bare gcp/azure glyphs. The package uses two shapes for the background:
  //   A: <g fill="#color"><rect width="80" .../></g>   (fill inherited)
  //   B: <g><rect width="80" ... fill="#color"/></g>   (fill on the rect)
  let squareColor = '#232F3E';
  const bg = inner.match(/<rect[^>]*\bfill="(#[0-9A-Fa-f]{3,8})"[^>]*\bwidth="80"/i)
    || inner.match(/<rect[^>]*\bwidth="80"[^>]*\bfill="(#[0-9A-Fa-f]{3,8})"/i)
    || inner.match(/<g[^>]*\bfill="(#[0-9A-Fa-f]{3,8})"[^>]*>\s*<rect[^>]*\bwidth="80"/i);
  if (bg) squareColor = bg[1]!;
  // remove the background rect (any attribute order) and now-empty wrapper <g>s
  inner = inner.replace(/<rect[^>]*\bwidth="80"[^>]*>(\s*<\/rect>)?/gi, '');
  inner = inner.replace(/<g[^>]*>\s*<\/g>/gi, '');
  // recolor the white glyph (any spelling) to the category color
  inner = inner.replace(/fill="(?:#FFFFFF|#FFF|white)"/gi, `fill="${squareColor}"`);
  // Draw on the shared 4..60 content box (translate 4, scale 0.7 → 80*0.7=56)
  // so AWS tiles align with the tech/gcp/azure packs instead of bleeding 0..64.
  return `<g transform="translate(4 4) scale(0.7)">${inner}</g>`;
}

/** Derive a davinci ref from an AWS service-icon file name, e.g.
 *  Arch_Amazon-Simple-Notification-Service_64.svg -> simple-notification-service. */
function awsRefFromFile(base: string): string {
  return base
    .replace(/\.svg$/i, '')
    .replace(/^Arch_/, '')
    .replace(/_64$/, '')
    .replace(/^(Amazon|AWS)-/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function buildAwsPack(manifest: PackManifest): Promise<BuiltIcon[]> {
  const { readdirSync } = await import('node:fs');
  const assetsDir = await ensureZipAssets('aws', manifest);
  const all = (readdirSync(assetsDir, { recursive: true }) as string[])
    .filter((p) => !p.includes('__MACOSX') && /Service-Icons/.test(p) && /[\\/]64[\\/]/.test(p) && p.endsWith('.svg'));
  const byRef = new Map<string, string>();
  for (const p of all) {
    const base = p.split(/[\\/]/).pop()!;
    byRef.set(awsRefFromFile(base), p);
  }
  const out: BuiltIcon[] = [];
  for (const [ref, rel] of [...byRef].sort((a, b) => a[0].localeCompare(b[0]))) {
    const svg = await fetchText('file://' + join(assetsDir, rel));
    out.push({
      spec: { ref, source: rel.split(/[\\/]/).pop()!, brand: '#232F3E', license: 'vendor-terms' },
      inner: normalizeAwsServiceIcon(svg),
    });
  }
  return out;
}

// ---- GCP official product icons -------------------------------------------

/** Inline a GCP icon's CSS class fills and strip the <style>/<defs> so that
 *  multiple GCP icons in one SVG document don't collide (.st0..stN are reused
 *  across icons with different colors). Returns the art group only. */
function normalizeGcpIcon(svg: string): string {
  const svgOpen = svg.indexOf('<svg');
  const open = svg.indexOf('>', svgOpen);
  const close = svg.lastIndexOf('</svg>');
  let inner = svg.slice(open + 1, close);
  // class -> fill map from the <style> block (.stN { fill: <color> })
  const cls: Record<string, string> = {};
  const styleMatch = inner.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
  if (styleMatch) {
    const re = /\.([A-Za-z0-9_-]+)\s*\{[^}]*?fill:\s*([^;}]+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(styleMatch[1]!))) cls[m[1]!] = m[2]!.trim();
  }
  inner = inner.replace(/<defs[^>]*>[\s\S]*?<\/defs>/gi, '');
  inner = inner.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');
  inner = inner.replace(/<title>[\s\S]*?<\/title>/gi, '');
  inner = inner.replace(/<g id="bounding_box">[\s\S]*?<\/g>/gi, '');
  // inline class="stN" -> fill="<color>"
  inner = inner.replace(/\sclass="([^"]+)"/g, (_whole, names: string) => {
    const first = names.split(/\s+/)[0]!;
    const fill = cls[first];
    return fill ? ' fill="' + fill + '"' : '';
  });
  // Scale the art (viewBox may be 24, 48 or 512) to the 4..60 content box.
  const vb = svg.match(/viewBox="0 0 ([0-9.]+) ([0-9.]+)"/i);
  const w = vb ? parseFloat(vb[1]!) : 512;
  const scale = 56 / w;
  return '<g transform="translate(4 4) scale(' + scale.toFixed(5) + ')">' + inner + '</g>';
}

function gcpRefFromFile(base: string): string {
  return base.replace(/\.svg$/i, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

async function buildGcpPack(manifest: PackManifest): Promise<BuiltIcon[]> {
  const { readdirSync } = await import('node:fs');
  const assetsDir = await ensureZipAssets('gcp', manifest);
  const all = (readdirSync(assetsDir, { recursive: true }) as string[])
    .filter((p) => !p.includes('__MACOSX') && p.endsWith('.svg'));
  const byRef = new Map<string, string>();
  for (const p of all) byRef.set(gcpRefFromFile(p.split(/[\\/]/).pop()!), p);
  const out: BuiltIcon[] = [];
  for (const [ref, rel] of [...byRef].sort((a, b) => a[0].localeCompare(b[0]))) {
    const svg = await fetchText('file://' + join(assetsDir, rel));
    out.push({
      spec: { ref, source: rel.split(/[\\/]/).pop()!, brand: '#4285F4', license: 'vendor-terms' },
      inner: normalizeGcpIcon(svg),
    });
  }
  return out;
}

// ---- Azure official service icons -----------------------------------------

/** Azure icons are 18x18 gradient-filled glyphs with unique UUID gradient
 *  ids. Embed the inner (defs + paths) as-is, stripping only <title>; scale
 *  18->56 and center on the 4..60 content box. */
function normalizeAzureIcon(svg: string): string {
  const svgOpen = svg.indexOf('<svg');
  const open = svg.indexOf('>', svgOpen);
  const close = svg.lastIndexOf('</svg>');
  let inner = svg.slice(open + 1, close);
  inner = inner.replace(/<title>[\s\S]*?<\/title>/gi, '');
  return '<g transform="translate(4 4) scale(3.1111)">' + inner + '</g>';
}

async function buildAzurePack(manifest: PackManifest): Promise<BuiltIcon[]> {
  const { readdirSync } = await import('node:fs');
  const assetsDir = await ensureZipAssets('azure', manifest);
  const all = readdirSync(assetsDir, { recursive: true }) as string[];
  const out: BuiltIcon[] = [];
  for (const spec of manifest.icons) {
    const match = all.find((p) => !p.includes('__MACOSX') && p.endsWith(spec.source));
    if (!match) throw new Error('Azure icon ' + spec.ref + ': ' + spec.source + ' not found under ' + assetsDir);
    const svg = await fetchText('file://' + join(assetsDir, match));
    out.push({ spec, inner: normalizeAzureIcon(svg) });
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
  gcp: BuiltIcon[],
  azure: BuiltIcon[],
  pending: { manifest: PackManifest }[],
): string {
  const techCells = tech.map((b) => tile(b.inner, `tech.${b.spec.ref}`)).join('');
  const awsCells = aws.map((b) => tile(b.inner, `aws.${b.spec.ref}`)).join('');
  const gcpCells = gcp.map((b) => tile(b.inner, `gcp.${b.spec.ref}`)).join('');
  const azureCells = azure.map((b) => tile(b.inner, `azure.${b.spec.ref}`)).join('');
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
  ${section('AWS (official Architecture Icons, Q2 2026)', 'ready', awsCells)}
  ${section('Google Cloud (official per-service icons)', 'ready', gcpCells)}
  ${section('Azure (official Public Service Icons, V23)', 'ready', azureCells)}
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

  console.log('Building GCP pack (official, 2025 icon system)…');
  const gcp = await buildGcpPack(GCP_MANIFEST);
  emitPackFile(GCP_MANIFEST, gcp, 'GCP_ICONS', 'gcp.ts');
  console.log('  emitted engine/icons/packs/gcp.ts (' + gcp.length + ' icons)');

  console.log('Building Azure pack (official Public Service Icons, V23)…');
  const azure = await buildAzurePack(AZURE_MANIFEST);
  emitPackFile(AZURE_MANIFEST, azure, 'AZURE_ICONS', 'azure.ts');
  console.log('  emitted engine/icons/packs/azure.ts (' + azure.length + ' icons)');

  const pending = ALL_MANIFESTS
    .filter((m) => m.status === 'pending-assets')
    .map((m) => ({ manifest: m }));
  for (const { manifest } of pending) {
    console.log(`Skipping ${manifest.name}: ${manifest.note}`);
  }

  const html = contactSheet(tech, aws, gcp, azure, pending);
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