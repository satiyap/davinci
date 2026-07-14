export const helpSections: { title: string; group: string; code: string }[] = [
  {
    title: 'Diagram Types',
    group: 'Getting Started',
    code: `# The first meaningful line may declare the diagram type:
#   diagram sequence      (the default when omitted)
#   diagram workflow      (a flowchart)
#   diagram architecture  (static structure: zones + nodes)
#
# All three share: title:, theme, # comments, "Name" as Alias,
# the arrow grammar (-> --> <-> : label), and block ... end grouping.
# They do NOT share layout.

diagram sequence
title: Sequence is the default

participant A
participant B
A -> B: request
B --> A: response`,
  },
  {
    title: 'Themes',
    group: 'Getting Started',
    code: `diagram architecture
title: Themes
theme ocean

# Built-in themes: default, vivid, corporate, ocean, earth, neon, casual.
# Set one with "theme <name>". "casual" renders a hand-drawn sketch look.
layers auto

person User
app "Web App" as Web
gateway "API GW" as GW
service "Orders" as Orders
database "Orders DB" as DB
cache "Cache" as Cache

User -> Web
Web -> GW
GW -> Orders
Orders -> DB
Orders -> Cache`,
  },
  {
    title: 'Participants',
    group: 'Sequence',
    code: `title: Participant Types

participant Default
actor User
boundary UI
control Controller
entity Model
database DB
collections Coll
queue MQ
rparticipant External

# Aliases
participant "Long Name" as LN
actor "John Doe" as John

# Styled participants
participant Styled #lightblue
participant Bordered #nofill #red;2;dashed
participant ThickBorder ;3
actor StyledActor #lightyellow #green;2`,
  },
  {
    title: 'Messages & Arrows',
    group: 'Sequence',
    code: `title: Arrow Types

participant A
participant B

A -> B: Solid arrow
A --> B: Dashed arrow
A ->> B: Solid open arrow
A -->> B: Dashed open arrow
A -x B: Solid lost (cross)
A --x B: Dashed lost (cross)
A ->o B: Solid circle end
A o-> B: Circle start, arrow end
A <-> B: Bidirectional
A <- B: Left-pointing solid
A <-- B: Left-pointing dashed
A x- B: Left-pointing cross
A x-- B: Left-pointing dashed cross
A -> B: No text arrow`,
  },
  {
    title: 'Non-Instantaneous Messages (Delays)',
    group: 'Sequence',
    code: `title: Delayed Messages

participant Client
participant Server
database DB

# Delay at arrowhead side
Client ->(3) Server: Slow request
Server ->(2) DB: Query

# Left-pointing with delay
DB (2)<-- Server: Result

# Cross with delay
Client (5)x-- Server: Lost message`,
  },
  {
    title: 'Activation & Deactivation',
    group: 'Sequence',
    code: `title: Activations

participant Client
participant Server
participant DB

Client -> Server: Request
activate Server

Server -> DB: Query
activate DB
DB --> Server: Result
deactivate DB

Server --> Client: Response
deactivate Server

# Auto-activate mode
autoactivate on
Client -> Server: Auto activated
Server -> DB: Solid arrow (->) activates the target
DB --> Server: Dashed arrow (-->) deactivates the sender
Server --> Client: Return
autoactivate off`,
  },
  {
    title: 'Notes (note, box, abox, rbox)',
    group: 'Sequence',
    code: `title: Note Shapes & Positions

participant Alice
participant Bob
participant Charlie

note left of Alice: Note left\\n(folded corner)
note right of Charlie: Note right
note over Bob: Note over one
note over Alice, Charlie: Note over range

box left of Alice: Plain box left
box right of Charlie: Plain box right
box over Bob: Box over one
box over Alice, Charlie: Box over range

abox left of Alice: Hexagonal left
abox over Bob: Hexagonal over
abox over Alice, Charlie: Hex over range

rbox right of Charlie: Rounded right
rbox over Bob: Rounded over
rbox over Alice, Charlie: Rounded over range

note across: Note spanning all participants

# Multiline note
note over Bob
  Line one
  Line two
  Line three
end note`,
  },
  {
    title: 'Fragments (alt, opt, loop, par, etc.)',
    group: 'Sequence',
    code: `title: Fragment Types

participant User
participant App
participant API

# Alt (if/else)
alt Success
  App -> API: Request
  API --> App: 200 OK
else Failure
  API --> App: 500 Error
  App --> User: Show error
end

# Opt (optional)
opt Cache available
  App -> App: Use cached data
end

# Loop
loop Every 5 seconds
  App -> API: Poll status
  API --> App: Status update
end

# Par (parallel)
par Fetch data
  App -> API: Get users
and
  App -> API: Get orders
end

# Other types: break, critical, ref, seq,
# strict, neg, ignore, consider, assert,
# region, group, expandable
group Business Logic
  User -> App: Submit form
  App -> API: Process
end`,
  },
  {
    title: 'Create & Destroy',
    group: 'Sequence',
    code: `title: Create & Destroy

participant Client
participant Server

Client -> Server: Request
create participant Worker
Server -> Worker: Spawn task
Worker --> Server: Task complete
destroy Worker
Server --> Client: Response`,
  },
  {
    title: 'Spacing & Dividers',
    group: 'Sequence',
    code: `title: Spacing & Dividers

participant A
participant B

A -> B: First message

# Space (1 line = 45px)
space
A -> B: After 1 line space

space 3
A -> B: After 3 lines space

# Negative space (pulls up)
A -> B: Before negative
space -2
A -> B: Pulled up closer

# Raw pixel spacing
space 100px

# Delay shorthand
A -> B: Before delay
...
A -> B: After delay

# Divider line
== Section Break ==
A -> B: After divider line

# Divider with keyword
divider: Phase 2
A -> B: After keyword divider

# Delay divider
divider delay: Waiting...
A -> B: After delay

# Tear divider
divider tear: Time passes
A -> B: After tear`,
  },
  {
    title: 'Autonumbering',
    group: 'Sequence',
    code: `title: Autonumbering

participant A
participant B
participant C

autonumber
A -> B: First
B -> C: Second
C -> A: Third

autonumber off
A -> B: Not numbered

autonumber resume
B -> C: Continues from 4

# Start from specific number
autonumber 10
A -> B: Number 10
B -> C: Number 11

# Start with increment
autonumber 100 10
A -> B: Number 100
B -> C: Number 110`,
  },
  {
    title: 'Participant Boxes & Groups',
    group: 'Sequence',
    code: `title: Boxes & Groups

box "Frontend" #e3f2fd
  participant Browser
  participant App
end box

box "Backend" #fff3e0
  participant API
  participant Worker
end box

database DB

Browser -> App: Click
App -> API: Request
API -> Worker: Process
Worker -> DB: Query
DB --> Worker: Data
Worker --> API: Result
API --> App: Response
App --> Browser: Update UI`,
  },
  {
    title: 'Global Styles',
    group: 'Sequence',
    code: `title: Global Styles

# Default style for all participants
participantstyle #e8f5e9 #4caf50;2

# Default style for all messages
messagestyle #1565c0

participant Alice
participant Bob
participant Charlie

Alice -> Bob: Styled message
Bob -> Charlie: Also styled
Charlie --> Alice: Return

# Individual styles override globals
participant Special #ffeb3b #f44336;2;dashed
Special -> Alice: From special`,
  },
  {
    title: 'Lifeline & Activation Styles',
    group: 'Sequence',
    code: `title: Lifeline & Activation Styles

participant A
participant B
participant C

# Global lifeline style
lifelinestyle #999;1;dashed

# Per-participant lifeline
lifelinestyle B #ff5722;2;dotted

# Global activation color
activecolor #bbdefb #1565c0;2

# Per-participant activation color
activecolor C #c8e6c9 #388e3c;2

A -> B: Request
activate B
B -> C: Forward
activate C
C --> B: Reply
deactivate C
B --> A: Response
deactivate B`,
  },
  {
    title: 'Text Formatting',
    group: 'Sequence',
    code: `title: Text Formatting

participant Alice
participant Bob

Alice -> Bob: **Bold text**
Alice -> Bob: //Italic text//
Alice -> Bob: __Underlined__
Alice -> Bob: ~~Strikethrough~~
Alice -> Bob: --Small text--
Alice -> Bob: ++Big text++
Alice -> Bob: ""Monospace""
Alice -> Bob: <color:red>Red text</color>
Alice -> Bob: <color:#2196f3>Hex color</color>
Alice -> Bob: <size:16>Large size</size>
Alice -> Bob: **Bold** and //italic// mix

note over Alice: **Formatted** notes\\n//also work//`,
  },
  {
    title: 'Multiline Title',
    group: 'Sequence',
    code: `title: System Architecture\\nMicroservices Communication\\nv2.1

participant ServiceA
participant ServiceB
participant ServiceC

ServiceA -> ServiceB: Request
ServiceB -> ServiceC: Forward
ServiceC --> ServiceB: Response
ServiceB --> ServiceA: Aggregate`,
  },
  {
    title: 'Bottom Participants & Spacing',
    group: 'Sequence',
    code: `title: Layout Options

# Show participants at bottom too
bottomparticipants true

# Spacing: min mode (default)
# Text on arrows can push wider
participantspacing 25

# abs mode: fixed gap, text wraps
# participantspacing abs;25

participant Alice
participant Bob
participant Charlie

Alice -> Bob: Hello with some inline text
Bob -> Charlie: Forward this message along
Charlie --> Alice: Reply back`,
  },
  {
    title: 'Frames',
    group: 'Sequence',
    code: `title: Frame Example

frame "System Boundary" #f5f5f5

participant Client
participant Server
participant DB

Client -> Server: Request
activate Server
Server -> DB: Query
activate DB
DB --> Server: Data
deactivate DB
Server --> Client: Response
deactivate Server

end frame`,
  },
  {
    title: 'Complex Example',
    group: 'Sequence',
    code: `title: E-Commerce Order Flow\\nMicroservices Architecture

participantstyle #f5f5f5 #666;1
messagestyle #333

box "Client" #e3f2fd
  actor Customer
  participant Browser #bbdefb #1565c0;2
end box

box "Services" #fff8e1
  participant Gateway #fff9c4
  participant OrderSvc #fff9c4
  participant PaymentSvc #fff9c4
  participant InventorySvc #fff9c4
end box

box "Data" #fce4ec
  database OrderDB #ffcdd2
  database InventoryDB #ffcdd2
end box

participant NotificationSvc #c8e6c9 #388e3c;2

autonumber

Customer -> Browser: Place order
Browser -> Gateway: POST /orders
activate Gateway

Gateway -> OrderSvc: Create order
activate OrderSvc
OrderSvc -> OrderDB: INSERT order
activate OrderDB
OrderDB --> OrderSvc: Order created
deactivate OrderDB

== Payment Processing ==

par Process in parallel
  OrderSvc -> PaymentSvc: Charge card
  activate PaymentSvc
  note right of PaymentSvc: Stripe API call
  PaymentSvc --> OrderSvc: Payment confirmed
  deactivate PaymentSvc
and
  OrderSvc -> InventorySvc: Reserve items
  activate InventorySvc
  InventorySvc -> InventoryDB: UPDATE stock
  activate InventoryDB
  InventoryDB --> InventorySvc: Stock updated
  deactivate InventoryDB
  InventorySvc --> OrderSvc: Items reserved
  deactivate InventorySvc
end

alt All successful
  OrderSvc -> OrderDB: UPDATE status=confirmed
  OrderSvc ->(2) NotificationSvc: Send confirmation
  rbox over NotificationSvc: Email + SMS\\nsent async
  NotificationSvc --> OrderSvc: Queued
  OrderSvc --> Gateway: 201 Created
  Gateway --> Browser: Order confirmed
  Browser --> Customer: Show confirmation
else Payment failed
  OrderSvc -> InventorySvc: Release items
  OrderSvc -> OrderDB: UPDATE status=failed
  OrderSvc --> Gateway: 402 Payment Failed
  Gateway --> Browser: Error response
  Browser --> Customer: Show error
end

deactivate OrderSvc
deactivate Gateway`,
  },
  {
    title: 'OTT Video Streaming',
    group: 'Sequence',
    code: `title: OTT Video Playback

frame "Video Streaming Platform"

actor User
participant App
participant Player
participant Gateway
participant AuthSvc
participant CatalogSvc
participant CDN
participant TranscodeSvc
database MediaDB

layer app User, App, Player
layer gateway Gateway
layer service AuthSvc, CatalogSvc
layer infrastructure CDN, TranscodeSvc
layer datastore MediaDB

User -> App: Select movie
activate App
App -> Gateway: GET /catalog/movie/123
activate Gateway
Gateway -> AuthSvc: Validate token
activate AuthSvc
AuthSvc --> Gateway: Token valid
deactivate AuthSvc

Gateway -> CatalogSvc: Get metadata
activate CatalogSvc
CatalogSvc --> Gateway: Movie details + DRM license
deactivate CatalogSvc
Gateway --> App: Movie info
deactivate Gateway

App -> Player: Initialize playback
activate Player

Player -> CDN: Request manifest (HLS/DASH)
activate CDN
CDN -> TranscodeSvc: Get adaptive bitrate manifest
activate TranscodeSvc
TranscodeSvc -> MediaDB: Fetch encoded segments
activate MediaDB
MediaDB --> TranscodeSvc: Segment URLs
deactivate MediaDB
TranscodeSvc --> CDN: Manifest + segments
deactivate TranscodeSvc
CDN --> Player: Stream manifest
deactivate CDN

loop Adaptive Streaming
  Player -> CDN: Request segment (auto bitrate)
  CDN --> Player: Video chunk
  Player -> App: Update progress
  App -> User: Render frame
end

opt User pauses
  User -> App: Pause
  App -> Player: Pause stream
  Player -> CDN: Stop prefetch
end

par Background tasks
  App -> Gateway: POST /analytics/heartbeat
and
  Player -> CDN: Prefetch next segments
end

User -> App: Stop
App -> Player: Destroy
deactivate Player
App --> User: Back to catalog
deactivate App`,
  },
  {
    title: 'Food Delivery Order Flow',
    group: 'Sequence',
    code: `title: Food Delivery Order Flow

layerstyle "Customer" as customer #D97706 #FEF3C7
layerstyle "Mobile App" as mobile #2563EB #DBEAFE
layerstyle "Backend Services" as backend #7C3AED #EDE9FE
layerstyle "Restaurant" as restaurant #059669 #D1FAE5
layerstyle "Payments" as payment #DC2626 #FEE2E2
layerstyle "Logistics" as logistics #0891B2 #CFFAFE

actor Customer
participant MobileApp
participant APIGateway
participant OrderSvc
participant PaymentSvc
participant RestaurantSvc
participant DeliverySvc
database OrderDB

layer customer Customer
layer mobile MobileApp
layer backend APIGateway, OrderSvc
layer payment PaymentSvc
layer restaurant RestaurantSvc
layer logistics DeliverySvc

Customer -> MobileApp: Place order
activate MobileApp
MobileApp -> APIGateway: POST /orders
activate APIGateway
APIGateway -> OrderSvc: Create order
activate OrderSvc
OrderSvc -> OrderDB: INSERT order
activate OrderDB
OrderDB --> OrderSvc: Order created
deactivate OrderDB

par Parallel processing
  OrderSvc -> PaymentSvc: Charge customer
  activate PaymentSvc
  PaymentSvc --> OrderSvc: Payment confirmed
  deactivate PaymentSvc
and
  OrderSvc -> RestaurantSvc: Notify restaurant
  activate RestaurantSvc
  RestaurantSvc --> OrderSvc: Order accepted
  deactivate RestaurantSvc
end

OrderSvc -> DeliverySvc: Assign driver
activate DeliverySvc

loop Track delivery
  DeliverySvc --> MobileApp: Location update
  MobileApp --> Customer: Show on map
end

DeliverySvc --> OrderSvc: Delivered
deactivate DeliverySvc
OrderSvc -> OrderDB: UPDATE status=delivered
OrderSvc --> APIGateway: Order complete
deactivate OrderSvc
APIGateway --> MobileApp: Delivery confirmed
deactivate APIGateway
MobileApp --> Customer: Rate your order
deactivate MobileApp`,
  },
  {
    title: 'CI/CD Pipeline (Default + Layers)',
    group: 'Sequence',
    code: `title: CI/CD Pipeline
theme vivid

actor Developer
participant GitHub
participant Jenkins
participant SonarQube
participant Registry
participant K8s

layer app Developer, GitHub
layer service Jenkins, SonarQube
layer infrastructure Registry, K8s

Developer -> GitHub: Push commit
activate GitHub
GitHub -> Jenkins: Webhook trigger
activate Jenkins

par Build & Scan
  Jenkins -> Jenkins: Build artifact
and
  Jenkins -> SonarQube: Code analysis
  activate SonarQube
  SonarQube --> Jenkins: Quality gate passed
  deactivate SonarQube
end

Jenkins -> Registry: Push Docker image
activate Registry
Registry --> Jenkins: Image stored
deactivate Registry

alt Deploy to staging
  Jenkins -> K8s: kubectl apply (staging)
  activate K8s
  K8s --> Jenkins: Pods healthy
  deactivate K8s
  Jenkins --> GitHub: Status: success
else Tests failed
  Jenkins --> GitHub: Status: failure
  GitHub --> Developer: Notification
end

deactivate Jenkins
deactivate GitHub`,
  },
  {
    title: 'Overview',
    group: 'Workflow',
    code: `diagram workflow
title: Workflow Overview
direction TD

# A flowchart. Layout is edge-driven: nodes are placed by their
# edges, not by statement order. Default direction is TD (top-down);
# LR transposes to left-right.

start Begin
task "Validate order" as Validate
decision "In stock?" as Stock
task "Ship items" as Ship
subprocess "Backorder flow" as Backorder
stop Done

Begin -> Validate
Validate -> Stock
Stock -> Ship: yes
Stock -> Backorder: no
Backorder -> Stock: restocked
Ship -> Done`,
  },
  {
    title: 'Node Kinds',
    group: 'Workflow',
    code: `diagram workflow
title: Workflow Node Kinds
direction TD

# Every flowchart node kind and its shape:
start Start
stop Finish
task "A task" as T
decision "Choose?" as D
subprocess "Subprocess" as Sub
input "Read input" as In
output "Write output" as Out
wait "Await event" as W
fork Fork
join Join

Start -> In
In -> T
T -> D
D -> Sub: yes
D -> Out: no
Sub -> Fork
Fork -> W
Fork -> Out
W -> Join
Out -> Join
Join -> Finish`,
  },
  {
    title: 'Edges & Labels',
    group: 'Workflow',
    code: `diagram workflow
title: Workflow Edges
direction TD

start Begin
decision "Valid?" as Check
task "Process" as Proc
task "Compensate" as Comp
task "Abort" as Abort
stop Done

# Solid = normal flow, labels become branch names on a decision
Begin -> Check
Check -> Proc: yes

# Dashed (-->) convention: failure / compensation path
Check --> Comp: no

# Cross-head (-x) convention: abort / terminate
Comp -x Abort: give up

# A #color token in the label styles the edge
Proc -> Done: #16A34A success
Abort -> Done`,
  },
  {
    title: 'Swimlanes',
    group: 'Workflow',
    code: `diagram workflow
title: Swimlanes
direction TD

# Lanes group node declarations. Lanes must not nest.
start Begin

lane Frontend #EFF6FF
  task "Submit form" as Submit
  output "Show result" as Result
end lane

lane Backend #F0FDF4
  task "Validate" as Validate
  decision "OK?" as OK
  task "Persist" as Save
end lane

lane Data #FEF3C7
  task "Write DB" as DB
end lane

stop Done

Begin -> Submit
Submit -> Validate
Validate -> OK
OK -> Save: yes
OK -> Result: no
Save -> DB
DB -> Result
Result -> Done`,
  },
  {
    title: 'Notes',
    group: 'Workflow',
    code: `diagram workflow
title: Workflow Notes
direction TD

start Begin
task "Reserve stock" as Reserve
task "Charge card" as Charge
stop Done

Begin -> Reserve
Reserve -> Charge
Charge -> Done

# Only left/right are rendered in workflow (over/across degrade to right)
note right of Reserve: holds inventory for 15 min
note left of Charge
  multiline note:
  retried up to 3 times
end note`,
  },
  {
    title: 'Arrange Hints',
    group: 'Workflow',
    code: `diagram workflow
title: Arrange Hints
direction TD

start Begin
task "Step A" as A
task "Step B" as B
task "Step C" as C
task "Aside" as Aside
stop Done

Begin -> A
A -> B
B -> C
A -> Aside
C -> Done
Aside -> Done

# Hints feed the auto-arrange pipeline; they never error.
# force B and Aside onto one rank
arrange rank same B, Aside
# rank(A) < rank(C)
arrange A before C
# fixed left->right order within a rank
arrange order A, B, C
# same column (TD) / row (LR)
arrange align A, B, C`,
  },
  {
    title: 'Full Example',
    group: 'Workflow',
    code: `diagram workflow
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
Ship -> Done`,
  },
  {
    title: 'Overview',
    group: 'Architecture',
    code: `diagram architecture
title: Architecture Overview
direction LR

# Node kinds
person User
actor Bot
service "Svc" as S
app "App" as A
gateway "GW" as G
database "DB" as D
cache C
queue Q
storage St
function F
external Ext
node N

# Nestable zones
zone "Edge"
  app "Web" as Web
end zone
zone "Core"
  service "API" as API
  zone "Data"
    database "Store" as Store
  end zone
end zone

# Edges (labels = protocols; <-> allowed; --> dashed = async)
User -> Web: HTTPS
Web -> API: REST
API -> Store: SQL
API <-> Q: events

# Layers (legend + color groups)
layer edge Web
layer data Store`,
  },
  {
    title: 'Node Kinds & Zones',
    group: 'Architecture',
    code: `diagram architecture
title: Node Kinds & Zones
direction TD

# Every built-in node kind has its own shape + stereotype tag
person Customer
actor "External System" as Ext2
service "Order Service" as Orders
app "Mobile App" as Mobile
gateway "API Gateway" as GW
database "Orders DB" as DB
cache "Session Cache" as Cache
queue "Event Bus" as Bus
storage "Blob Store" as Blob
function "Resize Fn" as Fn
external "Stripe" as Stripe
node "Plain Box" as Plain

# Zones are nestable containers (max depth 4). An "as Alias" makes a
# zone referenceable from arrange hints (see Staged & Scoped Arrange).
zone "Production VPC" as VPC
  gateway "Load Balancer" as LB
  zone "App Tier"
    service "Web API" as WebAPI
    service "Worker" as Worker
  end zone
  zone "Data Tier"
    database "Postgres" as PG
    cache "Redis" as Redis
  end zone
end zone

Mobile -> LB: HTTPS
LB -> WebAPI
WebAPI -> PG: SQL
WebAPI -> Redis: cache
Worker -> Bus: publish`,
  },
  {
    title: 'Edges & Emphasis',
    group: 'Architecture',
    code: `diagram architecture
title: Edge Styles & Emphasis
direction LR

service "Frontend" as FE
gateway "Gateway" as GW
service "Auth" as Auth
service "Orders" as Orders
database "DB" as DB
queue "Events" as Q

# Solid = sync call, dashed (-->) = async by convention
FE -> GW: request
GW --> Q: emit event

# Bidirectional edge draws arrowheads at both ends
GW <-> Auth: token exchange

# Emphasis edges (=>) mark the hot path: heavier, darker stroke
# drawn above normal edges. <=> is bidirectional emphasis.
GW => Orders: place order
Orders => DB: write
Orders <=> Auth: verify

# Note: ==> is an error (use => instead)`,
  },
  {
    title: 'Icon Packs (AWS / GCP / tech)',
    group: 'Architecture',
    code: `diagram architecture
title: Icon Packs
direction LR
iconpack aws

# Declare intent with "iconpack", then use vendor refs as node kinds.
# AWS: aws.<service>  ·  GCP: gcp.<service>  ·  tech: tech.<tool>
# Short aliases resolve to verbose refs (aws.sns, aws.s3, tech.k8s…).

person User
aws.apigateway "API Gateway" as GW
aws.lambda "Handler" as Fn
aws.dynamodb "Table" as DB
aws.simple-notification-service "Notifications" as SNS
aws.s3 "Assets" as S3

User -> GW: HTTPS
GW -> Fn: invoke
Fn -> DB: read/write
Fn --> SNS: publish
Fn -> S3: store

# An icon node with an EXPLICIT layer renders its label in a
# color chip (see Custom Layers & Palette).
layer serving Fn, GW`,
  },
  {
    title: 'Layers auto (kind-derived colors)',
    group: 'Architecture',
    code: `diagram architecture
title: Layers Auto
direction TD

# "layers auto" derives a color layer for every node from its kind
# and renders a legend — zero styling config. It is opt-in; without
# it a diagram renders uncolored exactly as before.
layers auto

# clients = person, actor, app
person Customer
app "Web App" as Web

# services = service, gateway, function
gateway "API GW" as GW
service "Orders" as Orders
function "Fraud" as Fraud

# data = database, cache, storage
database "Orders DB" as DB
cache "Cache" as Cache

# messaging = queue
queue "Event Bus" as Bus

# external = external
external "Stripe" as Stripe

Customer -> Web
Web -> GW
GW -> Orders
Orders -> DB
Orders -> Cache
Orders -> Bus
GW -> Fraud
GW --> Stripe

# (node + icon kinds get no default layer)`,
  },
  {
    title: 'Custom Layers & Palette',
    group: 'Architecture',
    code: `diagram architecture
title: Custom Layers & Palette
direction TD

external "Upstream" as Up
service "Ingest" as Ingest
service "Enrich" as Enrich
service "Rank" as Rank
database "Feature Store" as Feats
database "Metrics" as Metrics

Up --> Ingest
Ingest -> Enrich
Enrich -> Rank
Rank -> Feats
Metrics -> Rank

# Unified layer syntax:
#   layer <name> ["Label"] [#primary #background] [:] <ids...>
# A layer with NO colors is auto-colored from a built-in palette
# by declaration order, so a label-only layer still tints its nodes.
layer content "Content platform": Up, Ingest, Enrich
layer serving "Reco serving": Rank

# Explicit colors win over the palette:
layer data #15803D #DCFCE7: Feats, Metrics

# Legacy form (no label/colors) still works:
#   layer edge Web, GW
# You can also define colors separately:
#   layerstyle "Reco serving" as serving #B45309 #FEF3C7`,
  },
  {
    title: 'Staged & Scoped Arrange',
    group: 'Architecture',
    code: `diagram architecture
title: Staged & Scoped Arrange
direction TD

external "Upstream" as Up
service "Ingest" as Ingest
service "Enrich" as Enrich

zone "Serving path" as Serve
  service "Pre Process" as Pre
  service "Rank" as Rank
  service "Post Filter" as Post
  gateway "Endpoint" as EP
end zone

database "Feature Store" as Feats
database "Model Metrics" as Metrics

Up --> Ingest
Ingest -> Enrich
Enrich -> Feats
EP => Pre
Pre => Rank
Rank => Post
Pre -> Feats
Metrics -> Rank

layer content "Content platform": Up, Ingest, Enrich
layer serving "Reco serving": Pre, Rank, Post, EP
layer data "Data stores": Feats, Metrics

# Staged arrange orders items into rank-axis STAGES. Items can be
# layer names, node ids, or zone:<ref>. A pure single-layer stage
# gets a faint labelled stripe.
arrange start content
arrange next serving
arrange last data

# Scope a sequence to one zone's direct children with zone:<ref>:
arrange zone:Serve start EP
arrange zone:Serve next Pre, Rank
arrange zone:Serve last Post`,
  },
];
