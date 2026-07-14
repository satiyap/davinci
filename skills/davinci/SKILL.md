---
name: davinci
description: Generate sequence, workflow, and architecture diagrams (SVG/PNG) from Davinci DSL text. Use when the user asks to create, render, validate, or export any kind of diagram — interaction sequences, flowcharts, or architecture/zones diagrams.
license: MIT
compatibility: Requires bun (https://bun.sh) to build the CLI once. After `bun run build`, the CLI is a self-contained binary with no further dependencies. SVG needs nothing extra; PNG is built in.
metadata:
  author: satiyap
  version: "4.0.0"
---

# Davinci Diagram Generator

Render **sequence**, **workflow**, and **architecture** diagrams from Davinci DSL
using the Davinci CLI, which is powered by the shared `@davinci/engine` (the same
engine the web app runs).

References:
- [references/dsl-reference.md](references/dsl-reference.md) — full DSL syntax (all three types)
- [references/llms.txt](references/llms.txt) — compact LLM-optimized reference
- [references/icons-aws.md](references/icons-aws.md) — AWS icon name manifest (303 services)
- [references/icons-tech.md](references/icons-tech.md) — tech logo manifest (193 technologies)
- [references/icons-gcp.md](references/icons-gcp.md) — GCP icon name manifest (216 services)

## Choosing a diagram type

Declare the type on the first meaningful line. When omitted, the diagram is a
sequence diagram.

| Type | When to use | Header |
|---|---|---|
| **sequence** | interactions between participants over time (request/response, protocols) | `diagram sequence` |
| **workflow** | flowcharts: control flow, decisions, loops, swimlanes | `diagram workflow` |
| **architecture** | static structure: nested zones, services, databases, protocols | `diagram architecture` |

## One-time setup (build the binary)

From the repository root:

```bash
cd cli && bun install && bun run build && cd -
```

This produces a self-contained executable at `cli/dist/davinci` (SVG + PNG, no
runtime dependencies). Reuse it for every command below.

## Commands (Phase 4 subcommands)

Paths are relative to the repository root. `render` is the default when no
subcommand is given.

```bash
cli/dist/davinci render input.dsl -o output.svg           # SVG (default subcommand)
cli/dist/davinci render input.dsl -f png -s 2 -o out.png  # retina PNG
cli/dist/davinci render input.dsl -t vivid -o out.svg     # themed
cli/dist/davinci check  input.dsl --json                  # validate (exit 2 on errors)
cli/dist/davinci ast    input.dsl                         # JSON AST
cli/dist/davinci icons  list aws --json                   # icon manifest
```

Exit codes: `0` ok · `1` usage/IO · `2` parse errors · `3` `--strict` with only
warnings. stdout is ONLY ever the artifact (SVG/PNG/JSON); all prose goes to
stderr. Read errors with `davinci check input.dsl --json | jq .errors`.

## Quick examples

Sequence:

```
title: My Diagram
participant Alice
participant Bob
Alice -> Bob: Request
Bob --> Alice: Response
```

Workflow:

```
diagram workflow
start Begin
task "Do work" as Work
decision "OK?" as Check
stop Done
Begin -> Work
Work -> Check
Check -> Done: yes
Check -> Work: no
```

Architecture:

```
diagram architecture
person User
zone "Edge"
  app "Web" as Web
end zone
service "API" as API
User -> Web: HTTPS
Web -> API: REST
```

## Layout-tuning loop (agents)

For workflow/architecture, render → `check --json` → read `stats.layout`
(crossings, backEdges, ranks, bends, area) → add an `arrange` hint → re-render.

## DSL Basics

Arrow types: `->` solid, `-->` dashed, `->>` open, `-x` cross, `<->` bidirectional.
Comments start with `#`. `\n` in quoted names/labels = real newline.

For the complete DSL syntax (fragments, notes, activation, styling, zones, icon
nodes, arrange hints, diagnostics), see
[references/dsl-reference.md](references/dsl-reference.md).