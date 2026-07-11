#!/usr/bin/env bun
/**
 * Build pipeline for AWS Architecture Icons packs — Phase 3.
 *
 * INGESTS the official AWS Architecture Icons asset zip (download it manually
 * from https://aws.amazon.com/architecture/icons — do NOT commit the zip) and
 * emits:
 *   - engine/icons/packs/aws-core.ts   (curated subset, GENERATED — do not edit)
 *   - web/public/iconpacks/aws-full.js (classic script, loads from file://)
 *   - cli/assets/aws-full.json         (embedded into the CLI binary)
 *   - docs/icons-aws.md                (name manifest)
 *
 * Usage:
 *   bun run scripts/build-icon-packs.ts /path/to/AWS-Architecture-Icons.zip
 *
 * This script uses svgo (a devDependency) to normalize the SVGs. It is a
 * repo-level tool, not part of the engine — it may use devDependencies.
 *
 * NOTE: Until the official asset zip is provided, the engine ships the
 * placeholder core pack at engine/icons/packs/aws-core.ts. This script
 * overwrites that file with the real icons when run.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const zipPath = process.argv[2];

if (!zipPath || !existsSync(zipPath)) {
  console.error('Usage: bun run scripts/build-icon-packs.ts <path-to-aws-icons.zip>');
  console.error('Download the zip from https://aws.amazon.com/architecture/icons first.');
  process.exit(1);
}

// The actual extraction + svgo normalization is intentionally not implemented
// inline: it depends on the current asset bundle's directory layout, which
// changes between releases. The intended steps are:
//   1. Unzip and locate Architecture-Service-Icons_48/*.svg (48px variants).
//   2. Normalize each filename to kebab-case, stripping Arch_/category prefixes.
//   3. Run svgo on each (keep viewBox, strip width/height/ids, no <use>).
//   4. Verify each SVG is self-contained.
//   5. Emit the three outputs above + the manifest.
//
// See MAINTAINING.md for the regeneration workflow. Until this is wired to a
// specific asset release, the placeholder core pack remains the source of truth.
console.error('build-icon-packs: real ingestion is not wired for this asset release.');
console.error('The placeholder core pack at engine/icons/packs/aws-core.ts is in use.');
console.error('See MAINTAINING.md and the script header for the implementation plan.');
process.exit(2);

// The remainder is a skeleton showing the intended emission shape.
void writeFileSync;
void mkdirSync;
void join;
void root;
void readFileSync;