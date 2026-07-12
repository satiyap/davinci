/**
 * Curated AWS core icon pack.
 *
 * These are compact, dependency-free architecture glyphs designed for the
 * renderer's 56px icon tiles. They intentionally avoid text abbreviations:
 * each service uses a crisp symbolic mark that remains legible when exported
 * to PNG. Values are inner SVG for a 64x64 viewBox.
 */

type Glyph = 'compute' | 'container' | 'database' | 'storage' | 'queue'
  | 'events' | 'network' | 'gateway' | 'security' | 'key' | 'observe'
  | 'workflow' | 'analytics' | 'search' | 'ai' | 'code' | 'mail'
  | 'backup' | 'lambda';

const C = {
  orange: '#ED7100', purple: '#8C4FFF', blue: '#2774C9', green: '#3F8624',
  teal: '#00A4A6', amber: '#C67C00', red: '#D13212', indigo: '#5A67D8',
};

const paths: Record<Glyph, string> = {
  compute: '<rect x="20" y="20" width="24" height="24" rx="3"/><path d="M25 25h14v14H25zM16 25h4m-4 7h4m-4 7h4m24-14h4m-4 7h4m-4 7h4M25 16v4m7-4v4m7-4v4M25 44v4m7-4v4m7-4v4"/>',
  container: '<path d="M18 23l14-8 14 8v18l-14 8-14-8zM18 23l14 8 14-8M32 31v18M25 19l14 8M25 27l14-8"/>',
  database: '<ellipse cx="32" cy="20" rx="15" ry="6"/><path d="M17 20v24c0 3.3 6.7 6 15 6s15-2.7 15-6V20M17 32c0 3.3 6.7 6 15 6s15-2.7 15-6"/>',
  storage: '<path d="M18 19h28l-4 29H22z"/><ellipse cx="32" cy="19" rx="14" ry="5"/><path d="M24 31h16M25 39h14"/>',
  queue: '<rect x="15" y="19" width="34" height="26" rx="6"/><circle cx="23" cy="32" r="3"/><circle cx="32" cy="32" r="3"/><circle cx="41" cy="32" r="3"/>',
  events: '<circle cx="32" cy="32" r="15"/><path d="M32 13v8m0 22v8M13 32h8m22 0h8M21 21l6 6m10 10l6 6M43 21l-6 6M27 37l-6 6"/><circle cx="32" cy="32" r="4"/>',
  network: '<circle cx="32" cy="32" r="6"/><circle cx="18" cy="18" r="4"/><circle cx="46" cy="18" r="4"/><circle cx="18" cy="46" r="4"/><circle cx="46" cy="46" r="4"/><path d="M22 22l6 6m8 0l6-6m-20 20l6-6m8 0l6 6"/>',
  gateway: '<path d="M16 32h30M38 23l9 9-9 9M48 18H25m8-8l-9 8 9 8M16 46h32"/>',
  security: '<path d="M32 13l16 6v11c0 11-6.5 18-16 22-9.5-4-16-11-16-22V19z"/><path d="M25 32l5 5 10-11"/>',
  key: '<circle cx="24" cy="29" r="9"/><path d="M31 35l16 16m-7-9l5-5m-10 0l5-5"/>',
  observe: '<path d="M13 33s7-13 19-13 19 13 19 13-7 13-19 13S13 33 13 33z"/><circle cx="32" cy="33" r="6"/><path d="M32 13v4m19 2l-3 3M13 19l3 3"/>',
  workflow: '<rect x="14" y="16" width="14" height="11" rx="2"/><rect x="36" y="37" width="14" height="11" rx="2"/><path d="M28 21h9c4 0 6 3 6 7v9M36 43H25c-4 0-6-3-6-7v-9"/>',
  analytics: '<path d="M16 48V32h7v16m6 0V22h7v26m6 0V14h7v34M13 48h39"/>',
  search: '<circle cx="28" cy="28" r="13"/><path d="M38 38l12 12M21 28h14m-7-7v14"/>',
  ai: '<path d="M32 12l4 12 12 4-12 4-4 12-4-12-12-4 12-4zM47 40l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
  code: '<path d="M25 20L13 32l12 12M39 20l12 12-12 12M36 14l-8 36"/>',
  mail: '<rect x="13" y="18" width="38" height="29" rx="3"/><path d="M15 21l17 14 17-14M15 45l12-12m22 12L37 33"/>',
  backup: '<path d="M20 24a15 15 0 1 1-2 18M20 24v-9m0 9h9"/><path d="M32 24v10l7 5"/>',
  lambda: '<path d="M21 14h10l13 34h-9l-5-14-8 14h-10l14-24-2-5h-3z"/>',
};

function icon(color: string, glyph: Glyph): string {
  return `<rect x="4" y="4" width="56" height="56" rx="11" fill="${color}"/>`
    + `<g fill="none" stroke="#fff" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">${paths[glyph]}</g>`;
}

export const AWS_CORE_ICONS: Record<string, string> = {
  lambda: icon(C.orange, 'lambda'),
  s3: icon(C.green, 'storage'), ec2: icon(C.orange, 'compute'),
  ecs: icon(C.orange, 'container'), eks: icon(C.orange, 'container'),
  fargate: icon(C.orange, 'container'), rds: icon(C.blue, 'database'),
  aurora: icon(C.blue, 'database'), dynamodb: icon(C.blue, 'database'),
  elasticache: icon(C.blue, 'database'), sqs: icon(C.purple, 'queue'),
  sns: icon(C.purple, 'events'), eventbridge: icon(C.purple, 'events'),
  kinesis: icon(C.purple, 'analytics'), 'api-gateway': icon(C.purple, 'gateway'),
  'elastic-load-balancing': icon(C.purple, 'network'), cloudfront: icon(C.purple, 'network'),
  'route-53': icon(C.purple, 'network'), vpc: icon(C.purple, 'network'),
  iam: icon(C.red, 'security'), cognito: icon(C.red, 'security'),
  'secrets-manager': icon(C.red, 'key'), kms: icon(C.red, 'key'),
  cloudwatch: icon(C.purple, 'observe'), 'x-ray': icon(C.purple, 'observe'),
  'step-functions': icon(C.purple, 'workflow'), glue: icon(C.purple, 'workflow'),
  athena: icon(C.indigo, 'analytics'), redshift: icon(C.blue, 'database'),
  opensearch: icon(C.blue, 'search'), sagemaker: icon(C.green, 'ai'),
  bedrock: icon(C.green, 'ai'), ecr: icon(C.orange, 'container'),
  codebuild: icon(C.orange, 'code'), codepipeline: icon(C.orange, 'workflow'),
  amplify: icon(C.orange, 'code'), appsync: icon(C.purple, 'network'),
  ses: icon(C.purple, 'mail'), batch: icon(C.orange, 'compute'),
  efs: icon(C.green, 'storage'), fsx: icon(C.green, 'storage'),
  backup: icon(C.teal, 'backup'), waf: icon(C.red, 'security'),
  shield: icon(C.red, 'security'),
};
