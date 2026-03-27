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
- **Combined fragments** — alt/else, loop, par/and, opt, break, critical, ref, and 10 more
- **Rich styling** — per-participant colors, message colors, activation colors, lifeline styles, global overrides
- **Text formatting** — `**bold**`, `//italic//`, `__underline__`, `~~strikethrough~~`, multiline with `\n`
- **Export** — SVG and PNG, or share via compressed URL
- **Static site** — build once, deploy anywhere (GitHub Pages, S3, local file), no server needed
- **CLI renderers** — Node.js and Python CLIs for scripting and CI pipelines

## Quick Start

### Web App (recommended)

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

### Node CLI

```bash
cd node-cli
npm install
npx davinci input.dsl -o output.svg
```

### Python CLI

```bash
cd python-cli
python -m davinci input.dsl -o output.svg
```

## Project Structure

```
davinci/
├── web/           Vue 3 + TypeScript + Vite web app
├── node-cli/      Node.js CLI renderer
├── python-cli/    Python CLI renderer
├── examples/      Shared DSL examples (27 files)
└── docs/          DSL reference and implementation docs
```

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
| Web app | Vue 3, TypeScript, Vite |
| Editor | CodeMirror 6 (syntax highlighting + autocomplete) |
| Rendering | Pure SVG (no diagram libraries) |
| Node CLI | Node.js |
| Python CLI | Python 3 |

## Token Consumption Disclosure

This project was built with AI coding assistants. Transparency matters.

| Detail | Value |
|---|---|
| Tools used | [Kiro](https://kiro.dev), [Claude Code](https://docs.anthropic.com/en/docs/claude-code), [ChatGPT 5.2](https://chatgpt.com) (logo image) |
| Model | Claude Sonnet (Anthropic) |
| Estimated tokens | ~5M tokens over 2 days |
| Plan | Claude Max |

The CLIs (Node.js, Python, Go, Rust) were developed and debugged using AI pair programming. The Go and Rust implementations were abandoned mid-development due to hitting daily token limits on the Claude Max plan. The Node.js and Python CLIs shipped.

## License

[MIT](LICENSE)
