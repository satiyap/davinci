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
  TECH_MANIFEST, AWS_MANIFEST, AWS_ALIASES, GCP_MANIFEST, SI_BASE, DEVICON_BASE, ALL_MANIFESTS,
  type PackManifest, type IconSpec,
} from './manifest.ts';

const ROOT = join(dirname(import.meta.dir), '..'); // repo root
const PACKS_DIR = join(ROOT, 'engine', 'icons', 'packs');
const TOOLS_DIR = join(ROOT, 'tools', 'icons');

// ---- helpers --------------------------------------------------------------

/** Extract the single <path d="…"> from a Simple Icons SVG. */
function extractPath(svg: string): string {
  const paths = [...svg.matchAll(/<path\b[^>]*\bd="([^"]*)"[^>]*>/gi)];
  if (paths.length !== 1) {
    throw new Error(`expected exactly one <path>, found ${paths.length}`);
  }
  return paths[0]![1]!;
}

/** Relative luminance (sRGB) of a #rrggbb hex, 0..1. */
function luminance(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16);
  const ch = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
}

/** Theme a Simple Icons 24×24 monochrome path onto davinci's 64×64 tile.
 *  Transparent background + the brand-colored glyph, matching the aws/gcp packs
 *  (Simple Icons ships a single monochrome path; the brand hex is its color).
 *  Near-black brands (Kafka #231F20, Helm #0F1689) would read as an invisible
 *  black silhouette on the light canvas, so floor them to a dark slate. */
function themeSimpleIcon(brand: string, d: string): string {
  const fill = luminance(brand) < 0.06 ? '#1E293B' : brand;
  // 24×24 → content box 4..60 (56px): translate(4,4) scale(56/24).
  return `<g transform="translate(4 4) scale(2.3333)" fill="${fill}"><path d="${d}"/></g>`;
}

/** Namespace every id/class inside a full-color source SVG so multiple icons
 *  sharing an id (e.g. `a`, `linear-gradient`, `.cls-1`) never collide once
 *  inlined into one document, and scale it to davinci's 4..60 content box.
 *  Keeps gradients/clips/styles verbatim (same approach as the GCP pack). */
function normalizeColorIcon(svg: string, ref: string, prefix: string): string {
  const svgOpen = svg.indexOf('<svg');
  const open = svg.indexOf('>', svgOpen);
  const close = svg.lastIndexOf('</svg>');
  const svgTag = svg.slice(svgOpen, open + 1);
  let inner = svg.slice(open + 1, close);
  inner = inner.replace(/<title>[\s\S]*?<\/title>/gi, '');
  // Devicon often puts a single fill/color on the root <svg>; paths then
  // inherit it. Slicing out the wrapper would lose that inherited color and
  // the glyph renders black, so hoist any root fill onto our wrapper <g>.
  const rootFill = svgTag.match(/\bfill="([^"]+)"/i);
  const pfx = prefix + ref.replace(/[^a-z0-9]/gi, '') + '-';
  const ids = new Set<string>();
  for (const m of inner.matchAll(/\bid="([^"]+)"/g)) ids.add(m[1]!);
  for (const id of ids) {
    const q = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    inner = inner.replace(new RegExp('id="' + q + '"', 'g'), 'id="' + pfx + id + '"');
    inner = inner.replace(new RegExp('url\\(#' + q + '\\)', 'g'), 'url(#' + pfx + id + ')');
    inner = inner.replace(new RegExp('(xlink:href|href)="#' + q + '"', 'g'), '$1="#' + pfx + id + '"');
  }
  inner = inner.replace(/\bxlink:href=/g, 'href=');
  inner = inner.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, (block) =>
    block.replace(/\.([A-Za-z_][\w-]*)/g, '.' + pfx + '$1'));
  inner = inner.replace(/\bclass="([^"]+)"/g, (_w, names: string) =>
    'class="' + names.split(/\s+/).map((n) => pfx + n).join(' ') + '"');
  const vb = svg.match(/viewBox="0 0 ([0-9.]+) ([0-9.]+)"/i);
  const w = vb ? parseFloat(vb[1]!) : 128;
  const scale = 56 / w;
  const fillAttr = rootFill ? ` fill="${rootFill[1]}"` : '';
  return '<g transform="translate(4 4) scale(' + scale.toFixed(5) + ')"' + fillAttr + '>' + inner + '</g>';
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.text();
}

// ---- pack emission --------------------------------------------------------

interface BuiltIcon { spec: IconSpec; inner: string; }

/** Tech pack: full-color Devicon logos (primary) with Simple Icons monochrome
 *  glyphs as the fallback for techs Devicon doesn't cover. */
async function buildTechPack(manifest: PackManifest): Promise<BuiltIcon[]> {
  const out: BuiltIcon[] = [];
  for (const spec of manifest.icons) {
    let inner: string;
    if (spec.kind === 'devicon') {
      const variant = spec.variant ?? 'original';
      const url = `${DEVICON_BASE}/icons/${spec.source}/${spec.source}-${variant}.svg`;
      process.stdout.write(`  fetch ${spec.ref.padEnd(16)} devicon ${spec.source}-${variant}\n`);
      const svg = await fetchText(url);
      inner = normalizeColorIcon(svg, spec.ref, 't');
    } else {
      const url = `${SI_BASE}/icons/${spec.source}.svg`;
      process.stdout.write(`  fetch ${spec.ref.padEnd(16)} simple-icons ${spec.source}\n`);
      const svg = await fetchText(url);
      inner = themeSimpleIcon(spec.brand, extractPath(svg));
    }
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
  // bare gcp glyphs. The package uses two shapes for the background:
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
  // so AWS tiles align with the tech/gcp packs instead of bleeding 0..64.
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
function normalizeGcpIcon(svg: string, ref: string): string {
  const svgOpen = svg.indexOf('<svg');
  const open = svg.indexOf('>', svgOpen);
  const close = svg.lastIndexOf('</svg>');
  let inner = svg.slice(open + 1, close);
  inner = inner.replace(/<title>[\s\S]*?<\/title>/gi, '');
  // Many GCP icons use <clipPath>s plus a <style> of shared .cls-N classes
  // (and comma-separated selectors). Inlining/stripping breaks clipping (full
  // rects then render as solid black blocks). Instead we KEEP the defs, clips
  // and style verbatim and namespace every id and class name per icon so
  // nothing collides when several icons share one SVG document. This preserves
  // the exact official rendering.
  const pfx = 'g' + ref.replace(/[^a-z0-9]/gi, '') + '-';
  // 1. collect ids and prefix their definitions + references.
  const ids = new Set<string>();
  for (const m of inner.matchAll(/\bid="([^"]+)"/g)) ids.add(m[1]!);
  for (const id of ids) {
    const q = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    inner = inner.replace(new RegExp('id="' + q + '"', 'g'), 'id="' + pfx + id + '"');
    inner = inner.replace(new RegExp('url\\(#' + q + '\\)', 'g'), 'url(#' + pfx + id + ')');
    inner = inner.replace(new RegExp('(xlink:href|href)="#' + q + '"', 'g'), '$1="#' + pfx + id + '"');
  }
  // xlink is deprecated and davinci's root <svg> doesn't declare the namespace;
  // rewrite to the SVG2-native href so renderers don't reject an unknown prefix.
  inner = inner.replace(/\bxlink:href=/g, 'href=');
  // 2. prefix class selectors inside <style> and class="" attribute tokens.
  inner = inner.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, (block) =>
    block.replace(/\.([A-Za-z_][\w-]*)/g, '.' + pfx + '$1'));
  inner = inner.replace(/\bclass="([^"]+)"/g, (_w, names: string) =>
    'class="' + names.split(/\s+/).map((n) => pfx + n).join(' ') + '"');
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
      inner: normalizeGcpIcon(svg, ref),
    });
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
  pending: { manifest: PackManifest }[],
): string {
  const techCells = tech.map((b) => tile(b.inner, `tech.${b.spec.ref}`)).join('');
  const awsCells = aws.map((b) => tile(b.inner, `aws.${b.spec.ref}`)).join('');
  const gcpCells = gcp.map((b) => tile(b.inner, `gcp.${b.spec.ref}`)).join('');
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
  ${section('Tech stack (Devicon full-color + Simple Icons fallback)', 'ready', techCells)}
  ${section('AWS (official Architecture Icons, Q2 2026)', 'ready', awsCells)}
  ${section('Google Cloud (official per-service icons)', 'ready', gcpCells)}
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

  const pending = ALL_MANIFESTS
    .filter((m) => m.status === 'pending-assets')
    .map((m) => ({ manifest: m }));
  for (const { manifest } of pending) {
    console.log(`Skipping ${manifest.name}: ${manifest.note}`);
  }

  const html = contactSheet(tech, aws, gcp, pending);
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