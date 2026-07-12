# GCP Icon Manifest

Generated list of every Google Cloud icon accepted by `gcp.<name>` node kinds.

The `gcp` pack is generated from the **official Google Cloud product icons**
(2025 icon system) by `tools/icons/build.ts` — the core-product and category
icon zips from <https://cloud.google.com/icons>. Google's 2025 system ships
unique 4-color icons for ~40 core products plus 2-color category icons for
general products, so a general product renders its **category** icon (e.g.
`gcp.cloud-cdn` and `gcp.cloud-dns` both use the Networking icon — that's how
Google groups them). Regenerate with `bun run tools/icons/build.ts`; do not
edit `engine/icons/packs/gcp.ts` by hand.

| Name | Aliases | Icon source |
|---|---|---|
| `compute-engine` | — | core: Compute Engine |
| `gke` | — | core: GKE |
| `cloud-run` | — | core: Cloud Run |
| `cloud-storage` | gcs | core: Cloud Storage |
| `cloud-sql` | — | core: Cloud SQL |
| `spanner` | — | core: Cloud Spanner |
| `bigquery` | — | core: BigQuery |
| `vertex-ai` | — | core: Vertex AI |
| `cloud-functions` | — | category: Serverless Computing |
| `app-engine` | — | category: Serverless Computing |
| `firestore` | — | category: Databases |
| `bigtable` | — | category: Databases |
| `memorystore` | — | category: Databases |
| `dataflow` | — | category: Data Analytics |
| `dataproc` | — | category: Data Analytics |
| `pubsub` | — | category: Data Analytics |
| `cloud-load-balancing` | — | category: Networking |
| `cloud-cdn` | — | category: Networking |
| `cloud-dns` | — | category: Networking |
| `vpc` | — | category: Networking |
| `cloud-armor` | — | category: Security & Identity |
| `iam` | — | category: Security & Identity |
| `secret-manager` | — | category: Security & Identity |
| `kms` | — | category: Security & Identity |
| `monitoring` | — | category: Observability |
| `logging` | — | category: Observability |

Total: 26 icons (8 unique core products + 18 mapped to category icons).

## License

Official Google Cloud product icons, used per the terms at
<https://cloud.google.com/icons>. Class-based fills are inlined during
generation so multiple GCP icons never collide in one document; artwork is
otherwise unmodified except for geometric rescaling to the 64×64 tile.