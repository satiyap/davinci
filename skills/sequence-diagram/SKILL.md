---
name: sequence-diagram
description: Generate sequence diagram SVG/PNG images from Davinci DSL text. Use when the user asks to create, render, or export sequence diagrams, architecture flows, or interaction diagrams.
license: MIT
compatibility: Requires bun (https://bun.sh) to build the CLI once. After `bun run build`, the CLI is a self-contained binary with no further dependencies. SVG needs nothing extra; PNG is built in.
metadata:
  author: satiyap
  version: "3.0.0"
---

# Sequence Diagram Generator

Render sequence diagrams from Davinci DSL using the Davinci CLI, which is powered by the
shared `@davinci/engine` (the same engine the web app runs).

See [references/dsl-reference.md](references/dsl-reference.md) for the full DSL syntax.

## One-time setup (build the binary)

From the repository root:

```bash
cd davinci/cli && bun install && bun run build && cd -
```

This produces a self-contained executable at `davinci/cli/dist/davinci` (SVG + PNG, no
runtime dependencies). Reuse it for every render below.

## Quick Start

1. Write a `.dsl` file with Davinci syntax
2. Run the CLI to produce SVG or PNG output

## Commands

Paths are relative to the repository root.

### SVG output (default)

```bash
davinci/cli/dist/davinci input.dsl -o output.svg
```

### PNG output

```bash
davinci/cli/dist/davinci input.dsl -f png -o output.png
```

### Retina PNG (2x scale)

```bash
davinci/cli/dist/davinci input.dsl -f png -s 2 -o output.png
```

### With theme

```bash
davinci/cli/dist/davinci input.dsl -t vivid -o output.svg
```

Available themes: `default`, `vivid`, `corporate`, `ocean`, `earth`, `neon`.

### From stdin

```bash
echo 'participant A
participant B
A -> B: Hello' | davinci/cli/dist/davinci - -o output.svg
```

### No-build shortcut (SVG only)

If you only need SVG and don't want to build the binary, run the source with bun:

```bash
bun davinci/cli/src/davinci.ts input.dsl -o output.svg
```

## CLI Options

| Flag | Description |
|---|---|
| `-o, --output <file>` | Output file (default: stdout) |
| `-f, --format <fmt>` | `svg` (default) or `png` (auto-detected from a `.png` output path) |
| `-s, --scale <n>` | Scale factor for PNG (default: 1, try 2 for retina) |
| `-t, --theme <name>` | Color theme |

## Workflow

1. Create a `.dsl` file with the diagram content.
2. Run the CLI to render it.
3. If there are parse errors, the CLI prints them as `Line N: message` — fix and re-run.

## DSL Basics

```
title: My Diagram

participant Alice
participant Bob

Alice -> Bob: Request
Bob --> Alice: Response
```

Arrow types:
- `->` solid line, solid arrowhead
- `-->` dashed line, solid arrowhead
- `->>` solid line, open arrowhead
- `-->>` dashed line, open arrowhead

For the complete DSL syntax including fragments, notes, activation, styling, and more, see [references/dsl-reference.md](references/dsl-reference.md).
