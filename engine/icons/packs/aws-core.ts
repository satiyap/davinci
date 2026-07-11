/**
 * Curated core AWS icon pack — GENERATED-style placeholder data.
 *
 * ⚠️ These are simple, self-contained placeholder glyphs (a colored rounded
 * square + a short label), NOT the official AWS Architecture Icons. They make
 * the icon-node feature fully functional and testable without the proprietary
 * asset bundle. Run `scripts/build-icon-packs.ts` with the official AWS asset
 * zip to regenerate this file with the real icons (see MAINTAINING.md).
 *
 * Each value is the inner SVG for a 64×64 viewBox (no <svg> wrapper). The
 * engine stays zero-runtime-dependency: this is data, imported directly.
 */

import { FONT_FAMILY } from '../../core/text';

/** Build a placeholder icon: colored rounded square + centered label text. */
function icon(color: string, label: string): string {
  return `<rect x="6" y="6" width="52" height="52" rx="10" fill="${color}" opacity="0.12"/><rect x="6" y="6" width="52" height="52" rx="10" fill="none" stroke="${color}" stroke-width="2"/><text x="32" y="38" font-family="${FONT_FAMILY}" font-size="15" font-weight="700" fill="${color}" text-anchor="middle">${label}</text>`;
}

const C = {
  orange: '#ED7100', purple: '#8C4FFF', blue: '#2563EB', green: '#16A34A',
  teal: '#00A4A6', amber: '#CA8A04', red: '#DD3522', slate: '#64748B', indigo: '#6366F1',
};

export const AWS_CORE_ICONS: Record<string, string> = {
  lambda: icon(C.orange, 'λ'),
  s3: icon(C.green, 'S3'),
  ec2: icon(C.orange, 'EC2'),
  ecs: icon(C.blue, 'ECS'),
  eks: icon(C.indigo, 'EKS'),
  fargate: icon(C.purple, 'FAR'),
  rds: icon(C.blue, 'RDS'),
  aurora: icon(C.teal, 'AUR'),
  dynamodb: icon(C.red, 'DDB'),
  elasticache: icon(C.red, 'EC'),
  sqs: icon(C.green, 'SQS'),
  sns: icon(C.red, 'SNS'),
  eventbridge: icon(C.purple, 'EB'),
  kinesis: icon(C.purple, 'KIN'),
  'api-gateway': icon(C.red, 'API'),
  'elastic-load-balancing': icon(C.red, 'LB'),
  cloudfront: icon(C.blue, 'CF'),
  'route-53': icon(C.blue, 'R53'),
  vpc: icon(C.purple, 'VPC'),
  iam: icon(C.red, 'IAM'),
  cognito: icon(C.purple, 'COG'),
  'secrets-manager': icon(C.green, 'SM'),
  kms: icon(C.red, 'KMS'),
  cloudwatch: icon(C.purple, 'CW'),
  'x-ray': icon(C.amber, 'XR'),
  'step-functions': icon(C.purple, 'SF'),
  glue: icon(C.purple, 'GLU'),
  athena: icon(C.indigo, 'ATH'),
  redshift: icon(C.red, 'RS'),
  opensearch: icon(C.blue, 'OS'),
  sagemaker: icon(C.green, 'SM'),
  bedrock: icon(C.indigo, 'BR'),
  ecr: icon(C.orange, 'ECR'),
  codebuild: icon(C.indigo, 'CB'),
  codepipeline: icon(C.purple, 'CP'),
  amplify: icon(C.orange, 'AMP'),
  appsync: icon(C.purple, 'AS'),
  ses: icon(C.red, 'SES'),
  batch: icon(C.green, 'BAT'),
  efs: icon(C.green, 'EFS'),
  fsx: icon(C.teal, 'FSx'),
  backup: icon(C.teal, 'BKP'),
  waf: icon(C.red, 'WAF'),
  shield: icon(C.red, 'SHD'),
};

// Registration is performed by icons/registry.ts (which imports this module),
// keeping the dependency one-directional and ESM-clean.