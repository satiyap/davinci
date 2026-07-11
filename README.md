<div align="center">

<img src="web/public/davinci.png" alt="Davinci" width="120" />

# Davinci

**Plain text in. Beautiful sequence diagrams out.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Write human-readable DSL → get publication-quality SVG diagrams with themes, layers, and full UML support.
No accounts. No servers. Runs entirely in your browser.

[Live Editor](#) · [DSL Reference](#dsl-reference) · [Examples](examples/)

</div>

---

## What It Looks Like

```
title: Order Processing

actor Customer
participant "Web App" as App
participant "Order Service" as Orders
database "Order DB" as DB

autoactivate on

Customer -> App: Place order
App -> Orders: Create order
Orders -> DB: Insert order
DB --> Orders: Confirmed

alt Payment succeeds
  Orders --> App: Order confirmed
  App --> Customer: Show confirmation
else Payment fails
  Orders --> App: Order failed
  App --> Customer: Show error
end
```

↓ renders to ↓

<!-- Replace with a screenshot of the rendered diagram -->
<!-- <img src="docs/screenshot.png" alt="Rendered diagram" width="700" /> -->

## Features

- **Zero dependencies at runtime** — pure SVG rendering, no external diagram libraries
- **Live editor** — type DSL on the left, see the diagram update instantly on the right
- **6 built-in themes** — default, vivid, corporate, ocean, earth, neon
- **Architectural layers** — color-code participants by tier (app, service, datastore, etc.) with auto-generated legends
- **Full UML stereotypes** — actor, boundary, control, entity, database, collections, queue
- **Three diagram types** — `diagram sequence` (the default), `diagram workflow` (flowcharts with decisions, swimlanes, arrange hints), and `diagram architecture` (nested zones, typed nodes, protocol edges)
- **AWS zones + icon nodes** — `zone vpc "Prod"`, `aws.lambda "Fn" as F`; see `docs/icons-aws.md` for the full icon manifest
- **Combined fragments** — alt/else, loop, par/and, opt, break, critical, ref, and 10 more
- **Rich styling** — per-participant colors, message colors, activation colors, lifeline styles, global overrides
- **Text formatting** — `**bold**`, `//italic//`, `__underline__`, `~~strikethrough~~`, multiline with `\n`
- **Export** — SVG and PNG, or share via compressed URL
- **Static site** — build once, deploy anywhere (GitHub Pages, S3, local file), no server needed
- **CLI as a single binary** — the same engine, compiled to a standalone executable for scripting and CI

> **AWS Architecture Icons** © Amazon Web Services, used per the asset package terms.
> The bundled core icons are simple placeholder glyphs; run
> `scripts/build-icon-packs.ts` with the official asset zip to render the real
> AWS Architecture Icons (see `MAINTAINING.md`).

## Quick Start

Davinci is **one engine** (`engine/` — TypeScript, zero runtime dependencies) with two
front-ends over it: a client-side **web app** for live editing, and a **CLI** that compiles to
a single standalone binary for scripting, CI, and batch rendering. Both run the exact same
engine, so a DSL feature written once shows up in both.

### Web App

```bash
cd web
npm install
npm run dev
```

Open http://localhost:5173 — type DSL on the left, diagram renders live on the right.

### Build Static Site

```bash
cd web
npm run build
open dist/index.html    # works directly, no server needed
```

The `dist/` folder is a fully self-contained static site (~170KB gzipped). Deploy it anywhere.

### CLI (single binary)

Requires [bun](https://bun.sh) to build. From the repo root:

```bash
cd cli && bun install && bun run build      # → cli/dist/davinci (self-contained)
./dist/davinci render input.dsl -o output.svg      # SVG (render is the default subcommand)
./dist/davinci render input.dsl -f png -s 2 -o output@2x.png
./dist/davinci check  input.dsl --json             # validate (machine-readable)
./dist/davinci ast    input.dsl                    # JSON AST
./dist/davinci icons  list aws --json              # icon manifest
```

The binary bundles the engine and a WASM rasterizer — nothing else to install to run it. Or
skip the build and render SVG straight from source: `bun cli/src/davinci.ts in.dsl -o out.svg`.

**Contracts (agents rely on these):** exit codes `0` ok · `1` usage/IO · `2` parse errors ·
`3` `--strict` with only warnings. **stdout is only ever the artifact** (SVG/PNG/JSON); all
prose and diagnostics go to stderr. See [`docs/llms.txt`](docs/llms.txt) for a compact,
LLM-optimized reference covering all three diagram types.

## Project Structure

```
├── engine/        The one engine — TypeScript parser + layout + SVG renderer (zero deps)
├── web/           Vue 3 + Vite app; imports @davinci/engine, runs it in the browser
├── cli/           Thin CLI over the engine; compiles to a single binary via bun
├── examples/      Shared DSL examples (used by the web app and the engine tests)
└── docs/          DSL reference and implementation docs
```

There is **one** rendering engine. The web app and the CLI both import `@davinci/engine`; no
logic is duplicated. See [MAINTAINING.md](MAINTAINING.md) for how the front-ends consume it and
how to make a DSL change.

## DSL Reference

### Participants

Declare participants explicitly or let them appear implicitly on first use.

```
participant Alice                              # rectangle
actor Bob                                      # stick figure
database "My Database" as DB                   # cylinder
boundary "Web UI" as UI #E0F2FE #0284C7;2;dashed  # styled
```

**All stereotypes:** `participant` · `actor` · `boundary` · `control` · `entity` · `database` · `collections` · `queue` · `rparticipant`

### Messages

```
Alice -> Bob: Synchronous         # solid, filled arrow
Alice ->> Bob: Async              # solid, open arrow
Alice --> Bob: Return             # dashed, filled arrow
Alice -->> Bob: Async return      # dashed, open arrow
Alice -x Bob: Lost                # cross
Alice ->o Bob: Circle end         # circle
Alice <-> Bob: Bidirectional      # both directions
Alice -> (2)Bob: Delayed          # slanted (non-instantaneous)
Alice -> Bob: Error #red          # colored
```

### Activation

```
activate Alice / deactivate Alice     # manual

autoactivate on                       # -> auto-activates target
Alice -> Bob: Request                 # --> auto-deactivates sender
Bob --> Alice: Response
autoactivate off
```

### Notes

```
note left of Alice: Left note
note right of Bob: Right note
note over Alice, Bob: Spanning
note across: Full width

box right of Alice: Box note         # also: abox, rbox
```

Multiline:
```
note right of Alice
  Line one
  Line two
end note
```

### Fragments

```
alt Condition true                    # also: opt, loop, par, break,
  Alice -> Bob: Do something         # critical, ref, seq, strict,
else Condition false                  # neg, ignore, consider, assert,
  Alice -> Charlie: Other thing      # region, group, expandable
end

par Task A
  Alice -> Bob: Request A
and Task B
  Alice -> Charlie: Request B
end
```

Fragments nest arbitrarily.

### Dividers & Spacing

```
divider: Phase 2                     # horizontal separator
== Section Break ==                  # alternate syntax
divider delay: Waiting...            # delay style
divider tear: Time passes            # tear style

space                                # 30px gap
space 2                              # 2 lines (90px)
space 50px                           # exact pixels

...                                  # dashed gap
... Waiting for callback             # gap with text
```

### Grouping

```
box "Frontend" #E0F2FE              # visual background box
  participant Browser
  participant App
end box

group Backend #F0FDF4 #16A34A;2;dashed   # labeled border group
  participant API
  participant Worker
end group

frame "sd Auth Flow" #3B82F6        # UML frame wrapper
  Client -> Server: Login
end frame
```

### Themes & Layers

```
theme vivid                          # default, vivid, corporate,
                                     # ocean, earth, neon

layer app Customer, Browser          # assign participants to layers
layer service OrderSvc               # auto-generates color-coded legend
layer datastore DB

layerstyle "My Layer" as custom #7C3AED #EDE9FE   # custom layer
```

### Global Styles

```
participantstyle #F0FDF4 #16A34A;2;dashed
messagestyle #DC2626;2;dashed
lifelinestyle #9CA3AF;1;dashed
lifelinestyle Alice #3B82F6;2;solid
activecolor #DBEAFE #1E40AF;2
activecolor Bob #FEF3C7 #D97706;2
```

### Other Features

```
title: My Diagram\nWith Subtitle     # title (multiline)
bottomparticipants true               # repeat headers at bottom
autonumber                            # auto-number messages
autonumber 10 5                       # start at 10, step 5
create database DB                    # dynamic create
destroy DB                            # dynamic destroy
ref over Alice, Bob: See other diagram
participantspacing 200                # horizontal spacing
```

### Text Formatting

Works in messages, notes, and labels:

```
Alice -> Bob: **bold** //italic// __underline__ ~~strike~~
note over Alice: Line one\nLine two
```

### Colors

Anywhere `#color` is accepted: `#FF0000` · `#f00` · `#FF000080` (alpha) · `#red` · `#steelblue` · `#nofill`

Style tokens: `#color;width;dash` → `#1E40AF;2;dashed` · `#000;1;dotted` · `;2;solid`

## Tech Stack

| Component | Technology |
|---|---|
| Engine | TypeScript, zero runtime dependencies (`@davinci/engine`) |
| Web app | Vue 3, Vite |
| Editor | CodeMirror 6 (syntax highlighting + autocomplete) |
| Rendering | Pure SVG (no diagram libraries) |
| CLI | Single binary via bun (`bun build --compile`); PNG via `@resvg/resvg-wasm` |

## Token Consumption Disclosure

This project was built with AI coding assistants. Transparency matters.

| Detail | Value |
|---|---|
| Tools used | [Kiro](https://kiro.dev), [Claude Code](https://docs.anthropic.com/en/docs/claude-code), [Claude Fable 5](https://www.anthropic.com/claude/fable) (planning the expansion) |
| Model | [GLM-5.2](https://z.ai) (Z.ai) — initial build used Claude Sonnet (Anthropic); logo image via ChatGPT 5.2 |
| Estimated tokens | ~10M tokens over 2 days |
| Plan | Claude Max |

The current expansion — broadening Davinci beyond sequence diagrams into architecture diagrams and workflows — is being planned with Claude Fable 5, using GLM-5.2 as the working model.

## License

[MIT](LICENSE)
