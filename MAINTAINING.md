# Maintaining Davinci

Davinci has **one engine and two front-ends**. This is the whole point of the architecture:
a DSL feature is written **once** and both the web app and the CLI get it.

```
├── engine/     ← the ONE engine (TypeScript, zero runtime deps, no DOM)
├── web/        ← Vue app; imports @davinci/engine, runs it in the browser
├── cli/        ← thin wrapper; imports the engine, compiles to a single binary
├── examples/   ← shared DSL corpus (used by tests and the web app)
└── docs/       ← DSL reference
```

The engine is pure string work (`parse` → `layout` → `render`) with **no DOM and no runtime
dependencies**, which is exactly why the same code runs in a browser and on the command line.

## The engine (`engine/`)

| File | Responsibility |
|---|---|
| `parser.ts` | DSL text → `ParseResult` model |
| `types.ts` | Shared model types |
| `layout.ts` | Positions and sizing |
| `svg.ts` | Assembles the final SVG (the `render` entry point) |
| `svg-helpers.ts` | SVG primitives (arrows, boxes, notes, fragments, …) |
| `themes.ts` | The six built-in themes |
| `index.ts` | Public API barrel: `parse`, `render`, `calculateLayout`, `getTheme`, types |

Both front-ends import **only** `@davinci/engine` (the barrel) — never the internal files
directly. Keep the public surface in `index.ts`.

## How each front-end consumes the engine

- **Web** — resolves `@davinci/engine` to `../engine/index.ts` via a Vite alias
  (`web/vite.config.ts`) and a matching TypeScript path (`web/tsconfig.app.json`). Vite
  transpiles the engine's TypeScript directly; there is no separate engine build step.
- **CLI** — `cli/src/davinci.ts` imports the engine by relative path. `bun build --compile`
  bundles the engine into a standalone executable. SVG uses the engine directly; PNG rasterizes
  the SVG with `@resvg/resvg-wasm` (WASM, embedded in the binary).

## Checklist for a DSL change

1. Change the engine in `engine/` — parser/types, then layout/render as needed.
2. Add or extend an example in `examples/` that exercises the feature.
3. Update `docs/dsl-reference.md` (and mirror it to `skills/sequence-diagram/references/dsl-reference.md`).
4. Run the checks below. That's it — the web app and CLI both pick up the change automatically.

## Running the checks

```bash
# Engine unit tests + render smoke over every example (from engine/)
cd engine && bun test

# Web still builds and type-checks (from web/)
cd web && npm install && npm run build

# CLI renders + compiles to a binary (from cli/)
cd cli && bun install && bun run build
./dist/davinci ../examples/auth.dsl -o /tmp/auth.svg
./dist/davinci ../examples/auth.dsl -f png -s 2 -o /tmp/auth.png
```

## Shipping the CLI binary

`cd cli && bun run build` produces `cli/dist/davinci` — a single self-contained executable
(no Node/Bun install required to run it). Build one per target platform with
`bun build --compile --target=<platform>` when distributing.



## Icon packs (Phase 3)

The engine ships a small curated AWS core pack at
`engine/icons/packs/aws-core.ts` (placeholder glyphs, data-only, registered
lazily by `engine/icons/registry.ts`). To regenerate it with the **official**
AWS Architecture Icons:

1. Download the asset zip from https://aws.amazon.com/architecture/icons
   (do not commit the zip).
2. `bun run scripts/build-icon-packs.ts /path/to/AWS-Architecture-Icons.zip`
3. Review the regenerated `engine/icons/packs/aws-core.ts` and
   `docs/icons-aws.md` before committing.

Front-ends register additional packs via `registerIconPack`; `resolveIcon`
applies aliases (`docs/icons-aws.md` lists them). Unknown icons degrade to a
generic node with a `DV3001` warning — diagrams never fail.

## Notes

- `cli/dist/` and all `node_modules/` are git-ignored; `cli/bun.lock` is committed.
- The engine intentionally has **zero runtime dependencies**. Keep it that way — anything that
  needs a dependency (e.g. PNG rasterization) belongs in a front-end, not the engine.
