# Tech icon pack

The `tech` icon pack ships 21 technology logos for architecture diagrams, generated
from [Simple Icons](https://github.com/simple-icons/simple-icons) (CC0-1.0
collection), pinned to release `16.26.0`. Each icon is a single monochrome path rendered as a transparent, brand-colored
glyph (no tile), matching the aws/gcp packs.
rendered as a transparent brand-colored glyph on the 56px tile.

Regenerate the pack with `bun run tools/icons/build.ts` (see
[`tools/icons/README.md`](../tools/icons/README.md)). Do not edit
`engine/icons/packs/tech.ts` by hand.

## Inventory

| Ref | Aliases | Brand |
|---|---|---|
| `tech.postgres` | `tech.postgresql`, `tech.pg` | PostgreSQL `#4169E1` |
| `tech.mysql` | — | MySQL `#4479A1` |
| `tech.mongodb` | `tech.mongo` | MongoDB `#47A248` |
| `tech.redis` | — | Redis `#FF4438` |
| `tech.elasticsearch` | `tech.elastic` | Elasticsearch `#005571` |
| `tech.cassandra` | — | Apache Cassandra `#1287B1` (Apache-2.0) |
| `tech.kafka` | — | Apache Kafka `#231F20` (Apache-2.0) |
| `tech.rabbitmq` | — | RabbitMQ `#FF6600` |
| `tech.nginx` | — | NGINX `#009639` |
| `tech.docker` | — | Docker `#2496ED` |
| `tech.kubernetes` | `tech.k8s` | Kubernetes `#326CE5` |
| `tech.helm` | — | Helm `#0F1689` |
| `tech.terraform` | — | Terraform `#844FBA` |
| `tech.ansible` | — | Ansible `#EE0000` |
| `tech.prometheus` | — | Prometheus `#E6522C` |
| `tech.grafana` | — | Grafana `#F46800` |
| `tech.jenkins` | — | Jenkins `#D24939` (CC-BY-SA-3.0) |
| `tech.github-actions` | `tech.gha` | GitHub Actions `#2088FF` |
| `tech.vault` | — | Vault `#FFEC6E` |
| `tech.keycloak` | — | Keycloak `#4D4D4D` |
| `tech.clickhouse` | — | ClickHouse `#FFCC01` |

Near-black brands (Kafka, Helm) are floored to a dark slate so they read on
the light canvas; every other brand keeps its own color.

## Pending from the initial inventory

The hotfix-09 brief listed 24 tech icons. Three are not available in Simple
Icons and will be sourced from [Devicon](https://devicon.dev) (MIT) in a follow-up
pass: NATS, HAProxy, Memcached.

## Usage

```
iconpack tech
tech.redis "Cache" as Cache
tech.kubernetes "API" as K8s
tech.github-actions "CI" as CI
```

## License

The collection is CC0-1.0. Per-icon licenses vary; non-CC0 entries are noted in
the table above and recorded in the generated file header. The underlying logos
remain trademarks of their owners; use these glyphs only to identify the product
a node represents (nominative use).