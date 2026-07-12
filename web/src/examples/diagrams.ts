export interface Example {
  name: string;
  description: string;
  code: string;
}

export const examples: Example[] = [
  {
    name: 'Basic',
    description: 'Simple message exchange',
    code: `title: Basic Example

participant Alice
participant Bob

Alice -> Bob: Hello Bob!
Bob --> Alice: Hi Alice!
Alice -> Bob: How are you?
Bob --> Alice: I'm doing great!`,
  },
  {
    name: 'Authentication Flow',
    description: 'User login sequence',
    code: `title: Authentication Flow

participant User
participant Browser
participant Server
participant Database

User -> Browser: Enter credentials
Browser -> Server: POST /login
activate Server
Server -> Database: Query user
activate Database
Database --> Server: User data
deactivate Database
Server --> Browser: Auth token
deactivate Server
Browser --> User: Login successful`,
  },
  {
    name: 'API Request',
    description: 'REST API call with error handling',
    code: `title: API Request Flow

participant Client
participant API
participant Cache
participant DB

Client -> API: GET /users/123
activate API

API -> Cache: Check cache
alt cache hit
  Cache --> API: Cached data
  API --> Client: 200 OK (cached)
else cache miss
  API -> DB: SELECT user
  activate DB
  DB --> API: User record
  deactivate DB
  API -> Cache: Store in cache
  API --> Client: 200 OK
end

deactivate API`,
  },
  {
    name: 'Microservices',
    description: 'Service-to-service communication',
    code: `title: Order Processing

participant Customer
participant OrderService
participant PaymentService
participant InventoryService
participant NotificationService

Customer -> OrderService: Place order
activate OrderService

par Process payment and check inventory
  OrderService -> PaymentService: Process payment
  activate PaymentService
  PaymentService --> OrderService: Payment confirmed
  deactivate PaymentService
and
  OrderService -> InventoryService: Reserve items
  activate InventoryService
  InventoryService --> OrderService: Items reserved
  deactivate InventoryService
end

OrderService -> NotificationService: Send confirmation
NotificationService --> Customer: Order confirmed email

OrderService --> Customer: Order placed successfully
deactivate OrderService`,
  },
  {
    name: 'WebSocket',
    description: 'Real-time messaging',
    code: `title: WebSocket Chat

actor Alice
actor Bob
participant Server

Alice -> Server: Connect WebSocket
Server --> Alice: Connection established

Bob -> Server: Connect WebSocket
Server --> Bob: Connection established

loop Real-time messaging
  Alice -> Server: Send message
  Server -> Bob: Forward message
  note over Server: Message routing
  Bob -> Server: Send reply
  Server -> Alice: Forward reply
end

Alice -> Server: Disconnect
Server --> Alice: Connection closed`,
  },
  {
    name: 'Error Handling',
    description: 'Retry and fallback patterns',
    code: `title: Error Handling Pattern

participant Client
participant Service
participant Fallback

Client -> Service: Request
activate Service

alt Success
  Service --> Client: 200 OK
else Timeout
  note right of Service: Request timed out
  Client -> Service: Retry request
  alt Retry success
    Service --> Client: 200 OK
  else Retry failed
    Client -> Fallback: Fallback request
    activate Fallback
    Fallback --> Client: Fallback response
    deactivate Fallback
  end
end

deactivate Service`,
  },
  {
    name: 'Notes Demo',
    description: 'Different note positions',
    code: `title: Notes Example

participant Alice
participant Bob
participant Charlie

note left of Alice: Alice is the sender
note right of Charlie: Charlie is the receiver

Alice -> Bob: Hello
note over Bob: Bob processes the message

Bob -> Charlie: Forward message
note over Alice, Charlie: Message delivered to all parties

Charlie --> Alice: Acknowledgment`,
  },
  {
    name: 'Workflow — Order Fulfillment',
    description: 'Flowchart with a loop and branch labels',
    code: `diagram workflow
title: Order Fulfillment
direction TB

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
    name: 'Workflow — Review Loop (LR)',
    description: 'Left-to-right flow with a revise loop',
    code: `diagram workflow
title: Review Loop
direction LR

start Start
task "Draft" as Draft
decision "Approved?" as Approved
task "Publish" as Publish
task "Revise" as Revise
stop Done

Start -> Draft
Draft -> Approved
Approved -> Publish: yes
Approved -> Revise: no
Revise -> Draft
Publish -> Done`,
  },
  {
    name: 'Architecture — Payments Platform',
    description: 'Nested zones, services, databases, layers',
    code: `diagram architecture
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
layer data DB, Redis`,
  },
  {
    name: 'Architecture — AWS Image Pipeline',
    description: 'Typed AWS zones + icon nodes',
    code: `diagram architecture
title: Image Pipeline (AWS)
iconpack aws

person User

zone aws-cloud "AWS Cloud"
  zone region "us-east-1"
    zone vpc "Prod VPC"
      zone subnet-public "Public subnet"
        aws.alb "App LB" as ALB
      end zone
      zone subnet-private "Private subnet"
        aws.ecs "API (ECS)" as API
        aws.rds "Postgres (RDS)" as RDS
      end zone
    end zone
    aws.lambda "Thumbnailer" as Thumb
    aws.s3 "Uploads (S3)" as S3
  end zone
end zone

User -> ALB: HTTPS
ALB -> API: HTTP
API -> RDS: SQL
API -> S3: upload
S3 --> Thumb: event`,
  },
  {
    name: 'Architecture — Observability Stack',
    description: 'Tech icon pack (Simple Icons)',
    code: `diagram architecture
title: Observability Stack
iconpack tech

person User

zone resource-group "Kubernetes Cluster"
  tech.nginx "Ingress" as GW
  tech.kubernetes "API" as API
  tech.redis "Cache" as Cache
  tech.kafka "Broker" as Bus
  tech.postgres "Primary DB" as DB
end zone

zone resource-group "Observability"
  tech.prometheus "Metrics" as Prom
  tech.grafana "Dashboards" as Graf
end zone

User -> GW: HTTPS
GW -> Cache: lookup
Cache -> Bus: miss
Bus -> DB: persist
GW -> API: route
API -> DB: query
DB -> Prom: export
Prom -> Graf: query`,
  },
  {
    name: 'Architecture — GCP Analytics Pipeline',
    description: 'Official Google Cloud icons',
    code: `diagram architecture
title: GCP Analytics Pipeline
iconpack gcp

person User

zone gcp-cloud "Google Cloud"
  zone gcp-project "analytics-prod"
    gcp.compute-engine "Ingest VM" as Ingest
    gcp.pubsub "Pub/Sub" as Bus
    gcp.dataflow "Dataflow" as Flow
    gcp.bigquery "BigQuery" as BQ
    gcp.cloud-storage "Landing (GCS)" as GCS
    gcp.bigtable "Feature Store" as BT
  end zone
end zone

User -> Ingest: events
Ingest -> Bus: publish
Bus -> Flow: subscribe
Flow -> BQ: load
Flow -> GCS: archive
BQ -> BT: features`,
  },
  {
    name: 'Architecture — Azure Container Platform',
    description: 'Official Azure icons',
    code: `diagram architecture
title: Azure Container Platform
iconpack azure

person User

zone azure-cloud "Azure"
  zone resource-group "rg-app"
    azure.front-door "Front Door" as FD
    azure.app-service "Web App" as Web
    azure.api-management "API Mgmt" as APIM
    zone "vnet"
      azure.aks "AKS" as AKS
      azure.load-balancer "Internal LB" as ILB
    end zone
    azure.cosmos-db "Cosmos DB" as DB
    azure.key-vault "Key Vault" as KV
    azure.monitor "Monitor" as Mon
  end zone
end zone

User -> FD: HTTPS
FD -> Web: route
FD -> APIM: api
APIM -> AKS: invoke
AKS -> ILB: internal
AKS -> DB: read/write
AKS -> KV: secrets
AKS -> Mon: metrics`,
  },
];

export function getExampleByName(name: string): Example | undefined {
  return examples.find(e => e.name === name);
}
