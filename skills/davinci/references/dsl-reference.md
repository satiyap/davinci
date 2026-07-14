# Davinci DSL Reference

Complete reference for the Davinci DSL. Davinci supports three diagram types — **sequence** (the default), **workflow** (flowcharts), and **architecture** (static structure). Declare the type with a `diagram <type>` first line; when omitted, the diagram is treated as a sequence diagram. This document reflects the current implementation.

---

## Table of Contents

1. [Diagram Types](#diagram-types)
2. [Workflow Diagrams](#workflow-diagrams)
3. [Architecture Diagrams](#architecture-diagrams)
4. [Comments](#comments)
2. [Title](#title)
3. [Themes](#themes)
4. [Participants](#participants)
5. [Bottom Participants](#bottom-participants)
6. [Messages](#messages)
7. [Non-Instantaneous Messages](#non-instantaneous-messages)
8. [Activation](#activation)
9. [Auto Activation](#auto-activation)
10. [Notes and Boxes](#notes-and-boxes)
11. [Fragments](#fragments)
12. [Dividers](#dividers)
13. [Delay](#delay)
14. [Spacing](#spacing)
15. [Create and Destroy](#create-and-destroy)
16. [References](#references)
17. [Autonumber](#autonumber)
18. [Participant Groups](#participant-groups)
19. [Boxes](#boxes)
20. [Frame](#frame)
21. [Layers](#layers)
22. [Global Styles](#global-styles)
23. [Text Formatting](#text-formatting)
24. [Colors](#colors)
25. [Participant Spacing](#participant-spacing)
26. [Full Example](#full-example)

---

## Diagram Types

The first meaningful line (ignoring blank lines and `#` comments) may declare the
diagram type:

```
diagram sequence       # explicit (the default)
diagram workflow       # a flowchart
diagram architecture   # static structure (zones + nodes)
```

When the `diagram` line is absent, the diagram is a **sequence** diagram. An
unknown word after `diagram` produces a `DV0002` error (with a "did you mean"
hint when the typo is close to a known type) and falls back to sequence.

All three types share the lexical family: `title:`, `theme`, `#` comments,
`kind "Name" as Alias`, the arrow grammar (`->`, `-->`, `<->`, `#color`, labels
after `:`), and `block … end` grouping. They do **not** share layout.

---

## Workflow Diagrams

A workflow (flowchart) diagram is declared with `diagram workflow`. Layout is
**edge-driven**: nodes are arranged by their edges, not by statement order.

### Directives

| Line | Meaning |
|---|---|
| `title: <text>` | Diagram title (top-center) |
| `direction TD` / `direction LR` | Rank axis. Default `TD`. `LR` transposes with horizontal text (`TB` is accepted as an alias for `TD`) |
| `theme <name>` | Theme selection |
| `arrange <hint>` | Auto-arrange constraint (see **Arrange hints** below) |

### Node declarations

```
<kind> "Display Name" as Alias [#fill] [#border;width;dash]
```

`kind` is one of:

| Kind | Shape |
|---|---|
| `start` | pill (green tint) |
| `stop` | pill, 3px border |
| `task` | rounded rect (the default for implicitly-created nodes) |
| `decision` | diamond — branch labels come from edge labels |
| `subprocess` | rect with double side borders |
| `input` / `output` | parallelogram (input leans right, output leans left) |
| `wait` | fully rounded rect + `WAIT` tag |
| `fork` / `join` | thick bar (parallel split/merge) |

The node id is the alias when present, otherwise the cleaned name. Redeclaring
an id replaces the earlier declaration.

### Edges

```
A -> B            # solid arrow, no label
A -> B: label     # solid arrow with a label
A --> B: failed   # dashed arrow (convention: failure/compensation)
A -x B: abort     # cross-head (abort)
A <-> B           # warning: meaningless in a flowchart; rendered as ->
```

Edge labels are **optional**. A `#color` token in the label styles the edge.
Unknown endpoint ids create an implicit `task` node and a `DV1001` warning.

### Swimlanes

```
lane <Label> [#fill]
  ...node declarations...
end lane
```

Nodes declared inside the block belong to the lane. Lanes must not nest
(error). Edge lines are allowed inside lane blocks, but lane membership only
applies to node declarations.

### Notes

Reuses the sequence syntax against node ids, but only `left`/`right` are
rendered in v1 (`over`/`across` produce a warning and degrade to `right`):

```
note right of Stock: available soon
note left of Ship
  multiline
  note
end note
```

### Arrange hints

Optional constraints fed to the auto-arrange pipeline. Valid anywhere in the
file, applying diagram-wide. Hints never error — a diagram with bad hints
always still renders.

| Line | Meaning |
|---|---|
| `arrange rank same A, B, C` | force the listed ids onto one rank |
| `arrange A before B` | `rank(A) < rank(B)` |
| `arrange order A, B, C` | fixed relative left→right (TD) order within a rank |
| `arrange align A, B` | same column (TD) / row (LR) |

Unknown ids drop the constraint with a `DV4002` warning. Contradictory
constraints (cyclic `before`, conflicting `order`) emit `DV4001` and the
**later** line loses.

### Validation warnings

| Code | Meaning |
|---|---|
| `DV1001` | edge references an undeclared node (auto-created as `task`) |
| `DV1002` | a `decision` has more than one unlabeled outgoing edge |
| `DV1003` | a node is unreachable from any `start` |
| `DV1004` | a `start` has an inbound edge / a `stop` has an outbound edge |

### Example

```
diagram workflow
title: Order Fulfillment
direction TD

start Begin
task "Validate order" as Validate
input "Payment details" as Pay
decision "In stock?" as Stock
task "Ship items" as Ship
subprocess "Backorder flow" as Backorder
wait "Await restock" as Wait
stop Done

Begin -> Validate
Validate -> Pay
Pay -> Stock
Stock -> Ship: yes
Stock -> Backorder: no
Backorder -> Wait
Wait -> Stock: restocked
Ship -> Done
```

---

## Architecture Diagrams

An architecture diagram is declared with `diagram architecture`. It models
static structure: nestable **zones**, typed **nodes**, and protocol **edges**.
Layout is edge-driven and recursive (zones are laid out as super-nodes).

### Directives

| Line | Meaning |
|---|---|
| `title: <text>` | Diagram title |
| `direction LR` / `direction TD` | Rank axis. Default `LR` (`TB` is accepted as an alias for `TD`) |
| `theme <name>` | Theme selection |
| `arrange <hint>` | Auto-arrange constraint (same grammar as workflow) |
| `layers auto` | Kind-derived default layers + legend (see **Layers & bands**) |
| `layer <name> ["Label"] [#primary #background] [:] <ids>` | Assign nodes to a color layer (renders a legend); auto-colored from a palette when no colors given |
| `layerstyle ["Label" as] <name> #primary #background` | Define a layer's colors |
| `iconpack <name>` | Declare an icon pack (Phase 3) |

### Zones

Nestable named containers (max depth 4):

```
zone "Display Name" [#fill]           # generic zone
zone "Display Name" as Alias          # aliased zone (referenceable as zone:Alias)
zone vpc "Prod VPC"                    # typed zone (Phase 3; unknown kind → DV2003 warning)
  ...nodes, nested zones...
end zone
```

`end zone` without an open zone is a `DV2001` error. An unclosed zone at EOF
auto-closes with a `DV2002` warning. A zone may carry an `as Alias` so arrange
hints can target it with `zone:Alias` (or `zone:"Display Name"`). An alias that
collides with a node id or another zone's alias is dropped with a `DV0001`
warning; the zone still parses.

### Nodes

```
<kind> "Display Name" as Alias [#fill] [#border;width;dash]
```

| Kind | Shape |
|---|---|
| `person` / `actor` | head + shoulders figure, label below |
| `service` | rounded rect, `«service»` tag |
| `app` | rounded rect, `«app»` tag |
| `gateway` | rounded box with `«gateway»` tag |
| `database` | vertical cylinder |
| `cache` | vertical cylinder, `«cache»` tag |
| `queue` | horizontal cylinder |
| `storage` | rect with folded corner |
| `function` | rounded rect, `«fn»` tag |
| `external` | dashed-border rect, gray |
| `node` | plain rect (generic escape hatch) |

Nodes declared inside a zone belong to its innermost open zone. Implicit nodes
from edges are kind `node` (+ `DV1001` warning).

### Edges

Same grammar as workflow. Labels conventionally name the protocol/verb.
`-->` is dashed (convention: async). `<->` is allowed and renders arrowheads at
both ends. `=>` is an **emphasis** edge (heavier stroke, darker color, drawn
above normal edges) marking the hot path; `<=>` is bidirectional emphasis. `=>`
is solid-only (`==>` is an error → `DV0001` suggesting `=>`).

| Edge | Meaning |
|---|---|
| `A -> B` | solid edge |
| `A --> B` | dashed edge (convention: async) |
| `A <-> B` | bidirectional |
| `A => B` | emphasis (hot path): heavy solid stroke, drawn above normal edges |
| `A <=> B` | bidirectional emphasis |

### Layers & bands

`layers auto` derives a color **layer** for every node from its kind, so a
diagram gets tinted nodes and a legend with zero `layerstyle` config. It is
opt-in — a diagram without it renders exactly as before.

| Default layer | Kinds |
|---|---|
| `clients` | `person`, `actor`, `app` |
| `services` | `service`, `gateway`, `function` |
| `data` | `database`, `cache`, `storage` |
| `messaging` | `queue` |
| `external` | `external` |

`node` and icon nodes get **no** default layer. An explicit `layer` assignment
always wins over a default, and an explicit `layerstyle` may restyle a default
layer by name. An icon node with an **explicit** layer renders its label inside
a color **chip** (default layers never chip an icon node).

The unified `layer` declaration takes an optional quoted display label, an
optional `#primary #background` color pair, an optional `:` before the id list,
and then the member ids:

```
layer serving "Reco serving": PreProc, Inference, PostFilter   # label, palette color
layer data #15803D #DCFCE7: DB, Cache                          # explicit colors
layer edge Web, GW                                             # legacy form (no label/colors)
```

A layer declared with **no** resolvable colors (not a `layers auto` default,
not a theme layer, not an explicit `layerstyle`) is auto-colored from a built-in
palette by first-seen declaration order, so a label-only layer still renders
tinted nodes and a legend. A lone `#color` (only one of the pair) is dropped
with a `DV0001` warning and the palette fills in.

`arrange start` / `arrange next` / `arrange last` order items into spatial
**stages** along the rank axis — every member of an earlier stage ranks before
every member of the next, and a pure single-layer stage is drawn behind a faint
full-width (TD) / full-height (LR) stripe labelled with the layer. Stage items
may be layer names, node ids, or `zone:<ref>` references.

| Hint | Meaning |
|---|---|
| `arrange start <items>` | begin a staged sequence with the first stage |
| `arrange next <items>` | append the next stage |
| `arrange last <items>` | append the final stage and close the sequence |
| `arrange zone:<ref> start\|next\|last <items>` | a staged sequence scoped to one zone's direct children |
| `arrange band A, B[, …]` | **deprecated** → auto-migrated to `start`/`next`/`last` (`DV4008`) |

Stages are a hint: an item that names an empty/unknown layer or an
unknown/ambiguous `zone:` ref drops with `DV4005` (the whole sequence drops if
<2 stages survive); a representative claimed by two stages keeps the earlier
stage (or the explicit `zone:` placement) and warns `DV4006`; a staged node
with no layer still positions but warns `DV4007` (lint); a conflicting later
directive loses with `DV4001`. Contiguity within a stage is not enforced.

### Arrange hints

Same grammar and semantics as workflow. Endpoint ids are mapped up the zone
tree to the representative that is a direct child of the enclosing zone; a
constraint applies to the zone pass in which the representatives are siblings.
Ids that never become siblings drop with a `DV4002` warning. See
**Layers & bands** above for staged sequences (`arrange start`/`next`/`last`).

### Example

```
diagram architecture
title: Payments Platform
direction LR

person Customer
external "Stripe" as Stripe

zone "Edge" #E0F2FE
  app "Web App" as Web
  gateway "API Gateway" as GW
end zone

zone "Core" #F0FDF4
  service "Order Service" as Orders
  service "Payment Service" as Pay
  queue "Event Bus" as Bus
  zone "Data"
    database "Orders DB" as DB
    cache Redis
  end zone
end zone

Customer -> Web: HTTPS
Web -> GW: REST
GW -> Orders: gRPC
Orders -> DB: SQL
Orders -> Redis: cache
Orders --> Bus: publish
Bus --> Pay: subscribe
Pay -> Stripe: charge API

layer edge Web, GW
layer data DB, Redis
```

### Typed zones & icon nodes (Phase 3)

A zone may carry a **kind** that applies official group styling (border, dash,
corner badge, fill tint). AWS kinds: `aws-cloud`, `region`, `az`, `vpc`,
`subnet-public`, `subnet-private`, `security-group`, `asg`, `account`. Google
Cloud kinds: `gcp-cloud`, `gcp-project`. Unknown kinds fall back to a generic zone with a `DV2003`
warning.

```
zone vpc "Prod VPC"
zone subnet-public "Public subnet"
zone gcp-project "my-project"
```

A dotted node kind `<pack>.<name>` is an **icon node** — it renders the icon
(56×56) with the label beneath. Declare intent with `iconpack <pack>`. The
engine ships three icon packs pre-registered:

- **`aws`** — official AWS Architecture Icons (all 303 services, generated
  from the pinned Q2 2026 Asset Package). Short aliases like `aws.s3`,
  `aws.sqs`, `aws.eks`, `aws.alb` resolve to the verbose service refs. See
  [`docs/icons-aws.md`](icons-aws.md).
- **`tech`** — 193 technology logos generated from Devicon (full-color,
  primary) with Simple Icons as the monochrome fallback. See
  [`docs/icons-tech.md`](icons-tech.md). Examples: `tech.postgres`,
  `tech.kafka`, `tech.kubernetes` (alias `tech.k8s`), `tech.github-actions`
  (alias `tech.gha`).
- **`gcp`** — official Google Cloud product icons (legacy per-service set,
  216 refs, one distinct icon per service). See [`docs/icons-gcp.md`](icons-gcp.md).
  Aliases: `gcp.gke`, `gcp.iam`, `gcp.vertex-ai`, `gcp.gcs`, …

List every canonical ref with `davinci icons list [pack]` (aliases are
documented in the per-pack manifests).

Unknown icon names fall back to a generic node with an `«<pack>.<name>»` tag
(`DV3001` warning); an unknown pack name gives `DV3002`.

```
iconpack tech
tech.redis "Cache" as Cache
tech.kubernetes "API" as K8s       # alias of tech.kubernetes
tech.github-actions "CI" as CI       # alias of tech.github-actions
```

A hyphenated icon name (e.g. `tech.github-actions`) is parsed as an icon node,
not an edge — the dotted `pack.name` form is never ambiguous with the arrow
grammar. See [`docs/icons-tech.md`](icons-tech.md) for the full tech manifest.


---

## Comments

Lines starting with `#` are ignored.

```
# This is a comment
```

---

## Title

Displayed at the top of the diagram. Supports `\n` for line breaks.

```
title: My Diagram Title
title My Diagram Title
title: Line One\nLine Two
```

Both forms (with and without colon) are supported.

---

## Themes

Set the diagram color theme.

```
theme vivid
```

Available themes: `default`, `vivid`, `corporate`, `ocean`, `earth`, `neon`, `casual`.

`casual` gives a hand-drawn sketch look (Excalidraw-style wobble, handwritten font); the hand-drawn wobble applies to workflow and architecture diagrams.

| Theme | Preview |
|---|---|
| `vivid` | ![vivid](images/26-theme-vivid.png) |
| `corporate` | ![corporate](images/27-theme-corporate.png) |

---

## Participants

### Participant Types

| Keyword        | Shape                    |
|----------------|--------------------------|
| `participant`  | Rectangle                |
| `rparticipant` | Rounded rectangle        |
| `actor`        | Stick figure             |
| `boundary`     | Boundary icon            |
| `control`      | Control icon             |
| `entity`       | Entity icon              |
| `database`     | Cylinder                 |
| `collections`  | Stacked boxes            |
| `queue`        | Horizontal cylinder      |

### Declaration Syntax

```
participant Alice
actor Bob
database "My Database" as DB
rparticipant "Rounded Box" as RB
```

Participants can also be created implicitly on first use in a message. Use `as` to create a short alias. Quoted names support spaces and `\n` line breaks.

![All participant types](images/01-participants.png)

### Participant Styling

Append `#fill` and/or `#borderColor;width;dash` after the name:

```
participant Alice #lightblue
database DB #E0F2FE #0284C7;2;dashed
actor Bob #yellow #orange;4
boundary Boundary #salmon #red
participant Plain #pink ;0
```

Format: `<type> <name> [#fill] [#borderColor;width;dash] [as <alias>]`

![Styled participants](images/02-participant-styling.png)

---

## Bottom Participants

Repeat participant headers at the bottom of the diagram.

```
bottomparticipants true
```

![Bottom participants](images/25-bottom-participants.png)

---

## Messages

### Arrow Syntax

| Arrow    | Line   | Head   | Meaning              |
|----------|--------|--------|----------------------|
| `->`     | Solid  | Filled | Synchronous call     |
| `->>`    | Solid  | Open   | Asynchronous call    |
| `-->`    | Dashed | Filled | Return / response    |
| `-->>`   | Dashed | Open   | Async return         |
| `-x`     | Solid  | Cross  | Lost / failed        |
| `--x`    | Dashed | Cross  | Lost (dashed)        |
| `->o`    | Solid  | Circle | Circle endpoint      |
| `o->`    | Solid  | Filled | Found message (circle start) |

```
Alice -> Bob: Synchronous (solid, filled)
Alice ->> Bob: Async (solid, open)
Alice --> Bob: Return (dashed, filled)
Alice -->> Bob: Async return (dashed, open)
Alice -x Bob: Lost (cross)
Alice ->o Bob: Circle end
Alice <-> Bob: Bidirectional
```

![Arrow types](images/03-messages.png)

### Self Messages, Left-Pointing Arrows, and Color

```
Alice -> Alice: Self call          # self message
Alice <- Bob: Response             # left-pointing
Alice <-> Bob: Both directions     # bidirectional
Alice -> Bob: Error #red           # colored message
Alice -> Bob: Success #22C55E      # hex color
```

![Self messages and color](images/04-self-message-color.png)

---

## Non-Instantaneous Messages

Slanted arrows showing time delay. The `(N)` is placed on the arrowhead side:

```
Client -> (2)Server: Slow request       # right-pointing
Client <-(2) Server: Slow response      # left-pointing
```

The number represents vertical offset in message-height units.

![Delay messages](images/05-delay-messages.png)

---

## Activation

### Manual Activation

```
activate Alice
Alice -> Bob: Request
activate Bob
Bob --> Alice: Response
deactivate Bob
deactivate Alice
```

Nested calls create stacked (deeper) activation boxes.

![Activation](images/06-activation.png)

---

## Auto Activation

When enabled, `->` auto-activates the target, and `-->` auto-deactivates the sender.

```
autoactivate on
Client -> Server: HTTP Request
Server -> DB: Query
DB --> Server: Results
Server --> Client: Response
autoactivate off
```

![Auto activation](images/07-autoactivation.png)

---

## Notes and Boxes

### Note Shapes

| Keyword | Shape                      |
|---------|----------------------------|
| `note`  | Folded corner rectangle    |
| `box`   | Plain rectangle            |
| `abox`  | Hexagonal (angled sides)   |
| `rbox`  | Rounded rectangle          |

### Positions

All shapes support `left of`, `right of`, `over` (single or spanning), and `across`:

```
note left of Alice: Left note
note right of Bob: Right note
note over Alice, Bob: Spanning note
note across: Full-width note
box right of Alice: Box note
abox over Bob: Angled box
rbox left of Alice: Rounded box
```

![Notes](images/08-notes.png)

### Multiline Notes

```
note right of Bob
  Processing the request
  Step 1: Validate
  Step 2: Execute
  Step 3: Return
end note
```

![Multiline note](images/09-multiline-note.png)

---

## Fragments

### Fragment Types

| Keyword      | UML Meaning                |
|--------------|----------------------------|
| `alt`        | Alternative (if/else)      |
| `opt`        | Optional                   |
| `loop`       | Loop / iteration           |
| `par`        | Parallel                   |
| `break`      | Break out of enclosing     |
| `critical`   | Critical region            |
| `ref`        | Reference                  |
| `seq`        | Weak sequencing            |
| `strict`     | Strict sequencing          |
| `neg`        | Negative (invalid)         |
| `ignore`     | Ignore messages            |
| `consider`   | Consider messages          |
| `assert`     | Assertion                  |
| `region`     | Expansion region           |
| `group`      | Custom grouping            |
| `expandable` | Expandable group           |

### Alt / Else

```
alt Status is OK
  Bob --> Alice: 200 OK
else Status is error
  Bob --> Alice: 500 Error
  Alice -> Charlie: Log error
end
```

![Alt/else fragment](images/10-fragments-alt.png)

### Par / And, Loop, Opt

Use `and` instead of `else` for parallel sections:

```
par Task A
  Alice -> Bob: Request A
and Task B
  Alice -> Charlie: Request B
end

loop Every 5 seconds
  Alice -> Bob: Heartbeat
end

opt Has permission
  Alice -> Charlie: Access granted
end
```

![Fragment variety](images/11-fragments-variety.png)

### Nesting

Fragments nest arbitrarily:

```
alt Authenticated
  Auth --> Client: Token
  Client -> API: Request + Token
  opt Admin user
    API -> API: Load admin panel
  end
  API --> Client: Response
else Failed
  Auth --> Client: 401 Unauthorized
end
```

![Nested fragments](images/12-nested-fragments.png)

---

## Dividers

Horizontal separators across the diagram.

```
divider: Phase 2                     # plain divider
== Section Break ==                  # alternate syntax
divider delay: Waiting for approval  # delay style
divider tear: Much later...          # tear style
```

Delay and tear dividers support optional height: `divider delay with height 40: text`

![Dividers](images/13-dividers.png)

---

## Delay

Renders a dashed gap with optional centered text.

```
...
... Waiting for events
... Line one\nLine two
```

![Delay](images/14-delay.png)

---

## Spacing

Insert vertical spacing between elements.

```
space           # default 30px
space 2         # 2 lines (90px)
space -1        # negative: pull up 45px
space 50px      # exact pixels
```

When no unit is specified, the number is multiplied by 45px. With `px` suffix, the value is used directly.

![Spacing](images/15-spacing.png)

---

## Create and Destroy

Dynamically create or destroy participants mid-diagram.

```
create database DB
Bob -> DB: Initialize
Bob -> DB: Insert data
DB --> Bob: Confirmed
destroy DB
```

`create` supports all participant types and aliases: `create actor "New User" as User`

![Create and destroy](images/16-create-destroy.png)

---

## References

A reference box spanning one or more participants:

```
ref over Alice, Bob: See Authentication Flow
ref over Bob, Charlie: See Data Processing
```

![References](images/17-reference.png)

---

## Autonumber

Automatically number messages.

```
autonumber                # start from 1, increment 1
autonumber 10             # start from 10, increment 1
autonumber 10 5           # start from 10, increment 5
autonumber off            # stop numbering
autonumber resume         # resume from last number
```

![Autonumber](images/18-autonumber.png)

---

## Participant Groups

Draw a labeled border around a set of participants. `group` and `participantgroup` are interchangeable.

```
group Frontend #E0F2FE #0284C7;2;dashed
  participant Browser
  participant App
end group

group Backend #F0FDF4 #16A34A;2
  participant API
  participant Worker
end group
```

Format: `group [#fill] [#borderColor;width;dash] <label>`

Groups can be nested.

![Participant groups](images/19-participant-groups.png)

---

## Boxes

Group participants with a visual background box. `box` and `rect` are interchangeable.

```
box "Frontend" #E0F2FE
  participant Browser
  participant App
end box
```

![Boxes](images/20-boxes.png)

---

## Frame

Wrap the diagram in a UML frame.

```
frame "sd Authentication Flow"
  User -> Server: Login
  Server -> DB: Validate
  DB --> Server: OK
  Server --> User: Token
end frame
```

Supports an optional color: `frame "Title" #3B82F6`

![Frame](images/21-frame.png)

---

## Layers

Assign participants to architectural layers. Layers color-code participant headers and lifelines, and render a legend at the bottom.

### Built-in Layers

Themes `vivid`, `corporate`, `ocean`, `earth`, and `neon` include these built-in layers:

| Layer Name         | Typical Use                |
|--------------------|----------------------------|
| `app`              | Frontend / client apps     |
| `gateway`          | API gateways               |
| `service`          | Backend services           |
| `analytics`        | Analytics, monitoring      |
| `infrastructure`   | Infra, queues, caches      |
| `datastore`        | Databases, storage         |
| `externalservice`  | Third-party services       |

### Usage

```
theme vivid

layer app Customer
layer gateway Gateway
layer service OrderSvc, PaymentSvc
layer datastore OrderDB
```

### Custom Layer Styles

```
layerstyle backend #7C3AED #EDE9FE
layerstyle "Backend Service" as backend #7C3AED #EDE9FE
```

Format: `layerstyle [\"Label\" as] <id> #primaryColor #backgroundColor`

![Layers](images/22-layers.png)

---

## Global Styles

Override default styling for all elements of a given type.

```
participantstyle #F0FDF4 #16A34A;2;dashed
messagestyle #DC2626;2
lifelinestyle #9CA3AF;1;dashed
activecolor #DBEAFE #1E40AF;2
```

Per-participant overrides:

```
lifelinestyle Alice #3B82F6;2;solid
activecolor Bob #FEF3C7 #D97706;2
```

![Global styles](images/23-global-styles.png)

---

## Text Formatting

Inline formatting works in message text, notes, and labels.

| Syntax             | Result          |
|--------------------|-----------------|
| `**bold**`         | Bold            |
| `//italic//`       | Italic          |
| `__underline__`    | Underline       |
| `~~strikethrough~~`| Strikethrough   |
| `\n`               | Line break      |

```
Alice -> Bob: **bold** message
Bob --> Alice: //italic// response
Alice -> Bob: __underlined__ text
Bob --> Alice: ~~strikethrough~~ old
Alice -> Bob: Line one\nLine two
```

![Text formatting](images/24-text-formatting.png)

---

## Colors

Anywhere a `#color` is accepted:

- Hex: `#FF0000`, `#f00`, `#FF000080` (with alpha)
- CSS named colors: `#red`, `#steelblue`, `#coral`
- Transparent: `#nofill`

### Style Token Format

Border/line style tokens use semicolons: `#color;width;dash`

- `#1E40AF;2;dashed` — blue, 2px, dashed
- `#000;1;dotted` — black, 1px, dotted
- `;2;solid` — default color, 2px, solid
- `#red` — just color

Dash values: `solid`, `dashed`, `dotted`

---

## Participant Spacing

Control horizontal distance between participants.

```
participantspacing 200          # minimum 200px gap
participantspacing min;200      # same as above (explicit)
participantspacing abs;250      # absolute 250px gap
```

Format: `participantspacing [min|abs;]<pixels>`

---

## Full Example

```
title: Order Processing

theme vivid

actor Customer
participant "Web App" as App
participant "Order Service" as Orders
database "Order DB" as DB
queue "Event Bus" as Bus

layer app Customer, App
layer service Orders
layer datastore DB
layer infrastructure Bus

autoactivate on

Customer -> App: Place order
App -> Orders: Create order
Orders -> DB: Insert order
DB --> Orders: Confirmed
Orders -> Bus: Publish OrderCreated
Bus --> Orders: Ack

alt Payment succeeds
  Orders --> App: Order confirmed
  App --> Customer: Show confirmation
else Payment fails
  Orders --> App: Order failed
  App --> Customer: Show error
end
```

![Full example](images/28-full-example.png)
