# AWS Icon Manifest

The `aws` pack is generated from the **official AWS Architecture Icons** Asset
Package by `tools/icons/build.ts`, which ingests **every** `Arch_*_64` service
icon (all AWS services — 303 in the pinned Q2 2026 release). Each `aws.<name>`
node renders the real service icon: the colored category square with the white
service glyph, scaled onto davinci's 56px tile. The square's fill is inlined
onto the rect so it renders in every SVG engine. Regenerate with
`bun run tools/icons/build.ts`; do not edit `engine/icons/packs/aws.ts` by hand.

## Naming

The ref is derived from the official file name: `Arch_`, the `Amazon-`/`AWS-`
prefix and the `_64` suffix are stripped and the rest is kebab-cased. Examples:

| File | Ref |
|---|---|
| `Arch_AWS-Lambda_64` | `aws.lambda` |
| `Arch_Amazon-EC2_64` | `aws.ec2` |
| `Arch_Amazon-Simple-Notification-Service_64` | `aws.simple-notification-service` |
| `Arch_Amazon-Elastic-Kubernetes-Service_64` | `aws.elastic-kubernetes-service` |

## Short aliases

Common short names resolve to the verbose service ref:

`aws.s3` → simple-storage-service · `aws.sns` → simple-notification-service ·
`aws.sqs` → simple-queue-service · `aws.ses` → simple-email-service ·
`aws.ecs` → elastic-container-service · `aws.eks` → elastic-kubernetes-service ·
`aws.ecr` → elastic-container-registry · `aws.alb`/`aws.elb`/`aws.lb` →
elastic-load-balancing · `aws.vpc` → virtual-private-cloud · `aws.iam` →
identity-and-access-management · `aws.kms` → key-management-service ·
`aws.acm` → certificate-manager · `aws.sfn` → step-functions ·
`aws.route53` → route-53 · `aws.es`/`aws.opensearch` → opensearch-service ·
`aws.quicksight` → quick.

Run `listIcons('aws')` (or open the contact sheet) for the full list of 303 refs.

## License

Official AWS Architecture Icons, used per the terms at
<https://aws.amazon.com/architecture/icons/> (architecture diagram use). The
embedded glyph is unmodified in shape; the background square is removed and
the glyph takes the square's category color (transparent-background style).
