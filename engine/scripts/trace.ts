/**
 * Pass-attribution trace runner (Hotfix 12 B4, engine.md §3/§4.5).
 *
 * Renders an architecture fixture and prints the accepted-pass ledger as a
 * table: each score-guarded tidy pass (translation, Z-snap, recentering,
 * sibling swap, …) with its target and per-component score deltas. Use it to
 * name the culprit pass when a regression appears, instead of archeology.
 *
 * Not part of the public barrel — scratch tooling only.
 *
 *   bun scripts/trace.ts testdata/repro/ott-streaming.dsl
 *   bun scripts/trace.ts ../examples/arch-payments.dsl --all   # include rejected
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArchitecture } from '../architecture/parser';
import { layoutArchitecture, type RoutedScore, type TraceEvent } from '../architecture/layout';

const args = process.argv.slice(2);
const showAll = args.includes('--all');
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('usage: bun scripts/trace.ts <fixture.dsl> [--all]');
  process.exit(1);
}

const path = resolve(process.cwd(), file);
const dsl = readFileSync(path, 'utf-8').replace(/^diagram architecture\n/, '');
const model = parseArchitecture(dsl);

const events: TraceEvent[] = [];
layoutArchitecture(model, (ev) => events.push(ev));

/** Compact per-component delta string, showing only components that changed. */
function delta(before: RoutedScore, after: RoutedScore): string {
  const keys: (keyof RoutedScore)[] = [
    'nodeHits', 'zoneHits', 'nodeMargin', 'overlaps', 'crossings',
    'bends', 'zoneMargin', 'offCenter', 'length', 'area',
  ];
  const parts: string[] = [];
  for (const k of keys) {
    const d = (after[k] as number) - (before[k] as number);
    if (d !== 0) parts.push(`${k} ${d > 0 ? '+' : ''}${d}`);
  }
  return parts.length ? parts.join(', ') : '(no change)';
}

const shown = showAll ? events : events.filter((e) => e.accepted);
const pad = (s: string, n: number) => s.padEnd(n);

console.log(`\nPass-attribution ledger — ${file}`);
console.log(`${events.filter((e) => e.accepted).length} accepted / ${events.length} attempted\n`);
console.log(`${pad('PASS', 16)}${pad('TARGET', 22)}${pad('ACC', 5)}DELTA`);
console.log('─'.repeat(78));
for (const e of shown) {
  console.log(
    pad(e.pass, 16) + pad(e.target ?? '', 22) + pad(e.accepted ? 'yes' : 'no', 5) + delta(e.before, e.after),
  );
}
if (shown.length === 0) console.log('(no events)');
console.log('');
