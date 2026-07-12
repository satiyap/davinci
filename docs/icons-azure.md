# Azure Icon Manifest

Generated list of every Azure icon accepted by `azure.<name>` node kinds.

The `azure` pack is generated from the **official Azure architecture icons**
(Public Service Icons V23) by `tools/icons/build.ts`, from the zip at
<https://learn.microsoft.com/en-us/azure/architecture/icons/>. Each ref maps to
its service icon — an 18×18 gradient- or solid-filled glyph, embedded scaled
onto the 64×64 tile with its unique gradient ids kept (so multiple Azure icons
render correctly in one diagram). Regenerate with
`bun run tools/icons/build.ts`; do not edit `engine/icons/packs/azure.ts` by hand.

| Name | Aliases | Service |
|---|---|---|
| `aks` | — | Kubernetes Services |
| `app-service` | — | App Services |
| `functions` | — | Function Apps |
| `container-apps` | — | Container Apps Environments |
| `vm` | — | Virtual Machine |
| `virtual-network` | — | Virtual Networks |
| `application-gateway` | — | Application Gateways |
| `front-door` | — | Front Door and CDN Profiles |
| `load-balancer` | — | Load Balancers |
| `api-management` | — | API Management Services |
| `cosmos-db` | cosmos | Azure Cosmos DB |
| `sql-database` | — | SQL Database |
| `storage-account` | — | Storage Accounts |
| `blob-storage` | — | Blob (Block) |
| `service-bus` | — | Azure Service Bus |
| `event-hubs` | — | Event Hubs |
| `event-grid` | — | Event Grid Topics |
| `key-vault` | — | Key Vaults |
| `entra-id` | — | Entra ID Protection |
| `monitor` | — | Monitor |
| `cache-for-redis` | — | Cache (Redis) |
| `openai` | — | Azure OpenAI |

Total: 22 icons.

## License

Official Azure architecture icons, used per the Microsoft icon terms at
<https://learn.microsoft.com/en-us/azure/architecture/icons/> (architecture
diagram use). Artwork is unmodified except for geometric rescaling to the 64×64
tile.