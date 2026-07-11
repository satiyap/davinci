# Agent Guide — Davinci

This file is the single source of agent instructions for this repo. `CLAUDE.md`
is a symlink to it, so Claude Code and other agents read the same content. Edit
here only.

## What this repo is

Davinci is a sequence-diagram tool: a plain-text DSL → SVG/PNG. There is
**one engine** and **two front-ends** over it. The whole architecture exists so a
DSL feature is written once and both front-ends get it.

```
davinci/                 the project
├── engine/              the ONE engine — TS, zero runtime deps, no DOM
├── web/                 Vue 3 + Vite app; imports @davinci/engine, runs in-browser
├── cli/                 thin CLI; imports the engine, compiles to one binary via bun
├── examples/            shared DSL corpus (used by tests and the web app)
└── docs/dsl-reference.md   the DSL reference
skills/sequence-diagram/ a pi agent skill that drives the CLI to render diagrams
```

## The golden rule

**Write rendering logic once, in `engine/`.** The web app and the CLI both
import only `@davinci/engine` (the barrel at `engine/index.ts`) — never the
internal files directly, and never duplicate logic between the two front-ends.

The engine is pure string work (`parse` → `layout` → `render`) with **no DOM and
no runtime dependencies**. That is exactly why the same code runs in a browser
and on the command line. If something needs a dependency (e.g. PNG
rasterization), it belongs in a front-end, not the engine.

## Engine files

| File | Responsibility |
|---|---|
| `engine/parser.ts` | DSL text → `ParseResult` model |
| `engine/types.ts` | Shared model types |
| `engine/layout.ts` | Positions and sizing |
| `engine/svg.ts` | Assembles the final SVG (the `render` entry point) |
| `engine/svg-helpers.ts` | SVG primitives (arrows, boxes, notes, fragments, …) |
| `engine/themes.ts` | The six built-in themes |
| `engine/index.ts` | Public API barrel: `parse`, `render`, `calculateLayout`, `getTheme`, types |

## How each front-end consumes the engine

- **Web** — resolves `@davinci/engine` to `../engine/index.ts` via a Vite alias
  (`web/vite.config.ts`) and a matching TS path (`web/tsconfig.app.json`). Vite
  transpiles the engine's TS directly; there is no separate engine build step.
- **CLI** — `cli/src/davinci.ts` imports the engine by relative path;
  `bun build --compile` bundles it (plus a WASM rasterizer) into a standalone
  executable at `cli/dist/davinci`.

## Checklist for a DSL change

1. Change the engine in `engine/` — parser/types first, then layout/render.
2. Add or extend an example in `examples/` that exercises the feature.
3. Update `davinci/docs/dsl-reference.md` and mirror it to
   `skills/sequence-diagram/references/dsl-reference.md`.
4. Run the checks below. The web app and CLI both pick up the change automatically.

## Running the checks

```bash
# Engine unit tests + render smoke over every example (from engine/)
cd davinci/engine && bun test

# Web still builds and type-checks (from web/)
cd davinci/web && npm install && npm run build

# CLI renders + compiles to a binary (from cli/)
cd davinci/cli && bun install && bun run build
./dist/davinci ../examples/auth.dsl -o /tmp/auth.svg
./dist/davinci ../examples/auth.dsl -f png -s 2 -o /tmp/auth.png
```

## Rendering a diagram (for agents)

Build the CLI once, then render:

```bash
cd davinci/cli && bun install && bun run build && cd -      # one-time
davinci/cli/dist/davinci input.dsl -o output.svg            # SVG
davinci/cli/dist/davinci input.dsl -f png -s 2 -o out@2x.png  # retina PNG
bun davinci/cli/src/davinci.ts input.dsl -o output.svg       # SVG, no build
```

The `sequence-diagram` skill (`skills/sequence-diagram/SKILL.md`) wraps this for
the pi agent. See `davinci/docs/dsl-reference.md` for the full DSL syntax.

## Repo conventions

- Commits: conventional-commit style (`feat:`, `refactor:`, `docs:`, `fix:`).
- `cli/dist/` and all `node_modules/` are git-ignored; `cli/bun.lock` is
  committed. Do not commit build output.
- The engine intentionally has **zero runtime dependencies** — keep it that way.