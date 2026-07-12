# AWS Icon Manifest

Generated list of every AWS icon name accepted by `aws.<name>` node kinds.

The `aws` pack is generated from the **official AWS Architecture Icons** Asset
Package (Q1 2025 release) by `tools/icons/build.ts`. Each `aws.<name>` node
renders the real Arch_*_64 service icon — a colored category square with the
white service glyph — scaled onto davinci's 56px tile. Regenerate with
`bun run tools/icons/build.ts` (see `tools/icons/README.md`); do not edit
`engine/icons/packs/aws.ts` by hand.

Names are normalized to kebab-case. Aliases resolve to the canonical name.

| Name | Aliases | Category |
|---|---|---|
| `lambda` | — | Compute |
| `ec2` | — | Compute |
| `ecs` | — | Compute |
| `eks` | — | Compute |
| `fargate` | — | Compute |
| `ecr` | ecr-registry | Compute |
| `codebuild` | — | Compute |
| `codepipeline` | — | Compute |
| `amplify` | — | Compute |
| `batch` | — | Compute |
| `app-runner` | — | Compute |
| `elastic-beanstalk` | — | Compute |
| `s3` | — | Storage |
| `efs` | — | Storage |
| `fsx` | — | Storage |
| `backup` | — | Storage |
| `rds` | rds-postgres, rds-mysql | Database |
| `aurora` | aurora-postgres, aurora-mysql | Database |
| `dynamodb` | — | Database |
| `elasticache` | elasticache-redis, elasticache-memcached | Database |
| `neptune` | — | Database |
| `documentdb` | — | Database |
| `timestream` | — | Database |
| `opensearch` | es | Database |
| `sqs` | — | Application Integration |
| `sns` | — | Application Integration |
| `eventbridge` | — | Application Integration |
| `mq` | — | Application Integration |
| `ses` | — | Application Integration |
| `step-functions` | sfn | Application Integration |
| `cloudwatch` | — | Management & Governance |
| `x-ray` | — | Management & Governance |
| `cloudformation` | — | Management & Governance |
| `cloudtrail` | — | Management & Governance |
| `config` | — | Management & Governance |
| `systems-manager` | — | Management & Governance |
| `organizations` | — | Management & Governance |
| `iam` | — | Security, Identity & Compliance |
| `cognito` | — | Security, Identity & Compliance |
| `secrets-manager` | — | Security, Identity & Compliance |
| `kms` | — | Security, Identity & Compliance |
| `acm` | — | Security, Identity & Compliance |
| `guardduty` | — | Security, Identity & Compliance |
| `waf` | — | Security, Identity & Compliance |
| `shield` | — | Security, Identity & Compliance |
| `kinesis` | — | Analytics |
| `glue` | — | Analytics |
| `athena` | — | Analytics |
| `redshift` | — | Analytics |
| `emr` | — | Analytics |
| `quicksight` | — | Analytics |
| `sagemaker` | — | Analytics |
| `bedrock` | — | Analytics |
| `api-gateway` | — | Networking & Content Delivery |
| `appsync` | — | Networking & Content Delivery |
| `elastic-load-balancing` | alb, elb, lb | Networking & Content Delivery |
| `cloudfront` | — | Networking & Content Delivery |
| `route-53` | — | Networking & Content Delivery |
| `vpc` | — | Networking & Content Delivery |
| `transit-gateway` | — | Networking & Content Delivery |
| `direct-connect` | — | Networking & Content Delivery |

Total: 61 icons.

## Pending

`msk`, `nat-gateway`, `user`, `users` have no Arch_*_64 service icon in the
pinned Q1 2025 release and are not in the pack (they render as generic nodes).
They will be added when a later release ships a service icon for them.

## License

Official AWS Architecture Icons, used per the terms at
<https://aws.amazon.com/architecture/icons/> (architecture diagram use). The
embedded artwork is unmodified except for geometric rescaling to the 64×64
tile.