---
name: sequence-diagram
description: Generate sequence diagram SVG/PNG images from Davinci DSL text. Use when the user asks to create, render, or export sequence diagrams, architecture flows, or interaction diagrams.
license: MIT
compatibility: Requires Node.js 18+ with @resvg/resvg-js for PNG output. The CLI is located at davinci/node-cli/.
metadata:
  author: satiyap
  version: "1.0.0"
---

# Sequence Diagram Generator

Render sequence diagrams from Davinci DSL using the Node CLI at `davinci/node-cli/bin/davinci.js`.

See [references/dsl-reference.md](references/dsl-reference.md) for the full DSL syntax.

## Quick Start

1. Write a `.dsl` file with Davinci syntax
2. Run the CLI to produce SVG or PNG output

## Commands

### SVG output (default)

```bash
node davinci/node-cli/bin/davinci.js input.dsl -o output.svg
```

### PNG output

```bash
node davinci/node-cli/bin/davinci.js input.dsl -f png -o output.png
```

### Retina PNG (2x scale)

```bash
node davinci/node-cli/bin/davinci.js input.dsl -f png -s 2 -o output.png
```

### With theme

```bash
node davinci/node-cli/bin/davinci.js input.dsl -t vivid -o output.svg
```

Available themes: `default`, `vivid`, `corporate`, `ocean`, `earth`, `neon`.

### From stdin

```bash
echo 'participant A
participant B
A -> B: Hello' | node davinci/node-cli/bin/davinci.js - -o output.svg
```

## CLI Options

| Flag | Description |
|---|---|
| `-o, --output <file>` | Output file (default: stdout) |
| `-f, --format <fmt>` | `svg` (default) or `png` |
| `-s, --scale <n>` | Scale factor for PNG (default: 1) |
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
