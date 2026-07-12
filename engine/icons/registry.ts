/**
 * Icon pack registry — Phase 3.
 *
 * The engine ships with a small curated core pack pre-registered. Front-ends
 * may register additional packs (e.g. the full AWS pack) via
 * `registerIconPack`; `resolveIcon` looks up a dotted ref like `aws.lambda`,
 * applying aliases. Unknown icons return `undefined` (callers fall back to a
 * generic node + DV3001).
 *
 * Icons are DATA (generated .ts files), not runtime dependencies — the engine
 * stays zero-dependency.
 */
import { AWS_ICONS } from './packs/aws';
import { GCP_ICONS } from './packs/gcp';
import { AZURE_ICONS } from './packs/azure';
import { TECH_ICONS } from './packs/tech';

export interface IconPack {
  name: string;
  icons: Record<string, string>; // inner SVG, 64×64 viewBox
}

export const ICON_ALIASES: Record<string, string> = {
  'aws.alb': 'aws.elastic-load-balancing',
  'aws.elb': 'aws.elastic-load-balancing',
  'aws.lb': 'aws.elastic-load-balancing',
  'aws.elasticache-redis': 'aws.elasticache',
  'aws.elasticache-memcached': 'aws.elasticache',
  'aws.rds-postgres': 'aws.rds',
  'aws.rds-mysql': 'aws.rds',
  'aws.aurora-postgres': 'aws.aurora',
  'aws.aurora-mysql': 'aws.aurora',
  'aws.ecr-registry': 'aws.elastic-container-registry',
  'aws.sfn': 'aws.step-functions',
  'aws.es': 'aws.opensearch-service',
  'aws.opensearch': 'aws.opensearch-service',
  'aws.s3': 'aws.simple-storage-service',
  'aws.sns': 'aws.simple-notification-service',
  'aws.sqs': 'aws.simple-queue-service',
  'aws.ses': 'aws.simple-email-service',
  'aws.ecs': 'aws.elastic-container-service',
  'aws.eks': 'aws.elastic-kubernetes-service',
  'aws.ecr': 'aws.elastic-container-registry',
  'aws.vpc': 'aws.virtual-private-cloud',
  'aws.iam': 'aws.identity-and-access-management',
  'aws.kms': 'aws.key-management-service',
  'aws.acm': 'aws.certificate-manager',
  'aws.apigateway': 'aws.api-gateway',
  'aws.route53': 'aws.route-53',
  'aws.ddb': 'aws.dynamodb',
  'aws.quicksight': 'aws.quick',
  // tech pack aliases
  'tech.postgresql': 'tech.postgres',
  'tech.pg': 'tech.postgres',
  'tech.mongo': 'tech.mongodb',
  'tech.elastic': 'tech.elasticsearch',
  'tech.k8s': 'tech.kubernetes',
  'tech.gha': 'tech.github-actions',
  'gcp.gcs': 'gcp.cloud-storage',
  'gcp.gke': 'gcp.google-kubernetes-engine',
  'gcp.pubsub': 'gcp.pubsub',
  'gcp.iam': 'gcp.identity-and-access-management',
  'gcp.kms': 'gcp.key-management-service',
  'gcp.vertex-ai': 'gcp.vertexai',
  'gcp.monitoring': 'gcp.cloud-monitoring',
  'gcp.logging': 'gcp.cloud-logging',
  'gcp.spanner': 'gcp.cloud-spanner',
  'gcp.vpc': 'gcp.virtual-private-cloud',
  'azure.cosmos': 'azure.cosmos-db',
};

const packs = new Map<string, IconPack>();
let coreRegistered = false;

/** Register an icon pack. Idempotent: re-registering merges icons into the
 *  existing pack (later entries win) rather than replacing it, so a partial
 *  re-registration never wipes a previously-registered pack. */
export function registerIconPack(pack: IconPack): void {
  const existing = packs.get(pack.name);
  packs.set(pack.name, {
    name: pack.name,
    icons: { ...(existing?.icons ?? {}), ...pack.icons },
  });
}

/** Ensure the curated core packs are registered (once). */
function ensureCore(): void {
  if (coreRegistered) return;
  registerIconPack({ name: 'aws', icons: AWS_ICONS });
  registerIconPack({ name: 'gcp', icons: GCP_ICONS });
  registerIconPack({ name: 'azure', icons: AZURE_ICONS });
  registerIconPack({ name: 'tech', icons: TECH_ICONS });
  coreRegistered = true;
}

/**
 * Resolve a dotted icon ref (e.g. `aws.lambda`) to its inner SVG string, after
 * applying aliases. Returns `undefined` when the pack or icon is unknown.
 */
export function resolveIcon(ref: string): string | undefined {
  ensureCore();
  const aliased = ICON_ALIASES[ref] ?? ref;
  const [packName, iconName] = aliased.split('.');
  if (!packName || !iconName) return undefined;
  const pack = packs.get(packName);
  if (!pack) return undefined;
  return pack.icons[iconName];
}

/** Whether a given pack name is registered. */
export function hasIconPack(name: string): boolean {
  ensureCore();
  return packs.has(name);
}

/** List all icon refs in a pack (sorted), or all refs across packs. */
export function listIcons(packName?: string): string[] {
  ensureCore();
  const out: string[] = [];
  const names = packName ? [packName] : [...packs.keys()];
  for (const pn of names) {
    const pack = packs.get(pn);
    if (!pack) continue;
    for (const icon of Object.keys(pack.icons)) out.push(`${pn}.${icon}`);
  }
  return out.sort();
}