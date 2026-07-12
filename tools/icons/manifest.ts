/**
 * Icon-pack source manifest (hotfix-09).
 *
 * The build pipeline (`tools/icons/build.ts`) reads this manifest to fetch,
 * normalize, theme and emit the engine icon-pack data files in
 * `engine/icons/packs/`. Sources are pinned to an exact release so re-runs
 * are reproducible; each pack records its license for the generated file
 * header.
 *
 * Status:
 *   - `ready`         the generator can fetch the assets itself and emit the
 *                     pack (Simple Icons serves CC0 single-path SVGs over
 *                     plain HTTP, so the tech pack is fully generated here).
 *   - `pending-assets` the official vendor artwork is a license-gated binary
 *                     zip that must be dropped into `tools/icons/assets/`
 *                     before the pack can be (re)generated. The allowlist +
 *                     source URL + license are recorded so the generator is
 *                     ready the moment the assets arrive; no icon data is
 *                     fabricated while the assets are absent.
 */

export type PackStatus = 'ready' | 'pending-assets';
export type License =
  | 'CC0-1.0' | 'Apache-2.0' | 'CC-BY-SA-3.0' | 'custom' | 'vendor-terms';

export interface IconSpec {
  /** davinci ref (kebab-case, no pack prefix). */
  ref: string;
  /** Source slug / vendor file name used by the fetcher. */
  source: string;
  /** Brand hex (with leading #) from the source metadata; baked into the tile. */
  brand: string;
  /** License that covers this single mark. */
  license: License;
  /** Natural aliases (without the pack prefix) that should resolve here. */
  aliases?: string[];
}

export interface PackManifest {
  name: string;
  title: string;
  status: PackStatus;
  /** Where the source package lives. */
  sourceUrl: string;
  /** Additional source zips for packs shipped as multiple downloads (GCP). */
  extraSourceUrls?: string[];
  /** Pinned release / version string. */
  sourceVersion: string;
  /** License that covers the pack as a collection. */
  license: License;
  licenseUrl: string;
  /** Per-icon specs (for ready packs) or the curated allowlist (pending). */
  icons: IconSpec[];
  /** Note shown in the generated header when assets are missing. */
  note?: string;
}

/** Simple Icons — pinned release 16.26.0 (CC0-1.0 collection). */
const SI = 'https://raw.githubusercontent.com/simple-icons/simple-icons/16.26.0';

export const TECH_MANIFEST: PackManifest = {
  name: 'tech',
  title: 'Tech stack',
  status: 'ready',
  sourceUrl: 'https://github.com/simple-icons/simple-icons',
  sourceVersion: '16.26.0',
  license: 'CC0-1.0',
  licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  // NATS, HAProxy, Memcached are not in Simple Icons; source them from Devicon
  // (MIT) in a later pass to complete the 24-icon inventory from the brief.
  icons: [
    { ref: 'postgres', source: 'postgresql', brand: '#4169E1', license: 'CC0-1.0', aliases: ['postgresql', 'pg'] },
    { ref: 'mysql', source: 'mysql', brand: '#4479A1', license: 'CC0-1.0' },
    { ref: 'mongodb', source: 'mongodb', brand: '#47A248', license: 'CC0-1.0', aliases: ['mongo'] },
    { ref: 'redis', source: 'redis', brand: '#FF4438', license: 'CC0-1.0' },
    { ref: 'elasticsearch', source: 'elasticsearch', brand: '#005571', license: 'CC0-1.0', aliases: ['elastic'] },
    { ref: 'cassandra', source: 'apachecassandra', brand: '#1287B1', license: 'Apache-2.0' },
    { ref: 'kafka', source: 'apachekafka', brand: '#231F20', license: 'Apache-2.0' },
    { ref: 'rabbitmq', source: 'rabbitmq', brand: '#FF6600', license: 'CC0-1.0' },
    { ref: 'nginx', source: 'nginx', brand: '#009639', license: 'CC0-1.0' },
    { ref: 'docker', source: 'docker', brand: '#2496ED', license: 'CC0-1.0' },
    { ref: 'kubernetes', source: 'kubernetes', brand: '#326CE5', license: 'CC0-1.0', aliases: ['k8s'] },
    { ref: 'helm', source: 'helm', brand: '#0F1689', license: 'CC0-1.0' },
    { ref: 'terraform', source: 'terraform', brand: '#844FBA', license: 'CC0-1.0' },
    { ref: 'ansible', source: 'ansible', brand: '#EE0000', license: 'CC0-1.0' },
    { ref: 'prometheus', source: 'prometheus', brand: '#E6522C', license: 'CC0-1.0' },
    { ref: 'grafana', source: 'grafana', brand: '#F46800', license: 'CC0-1.0' },
    { ref: 'jenkins', source: 'jenkins', brand: '#D24939', license: 'CC-BY-SA-3.0' },
    { ref: 'github-actions', source: 'githubactions', brand: '#2088FF', license: 'CC0-1.0', aliases: ['gha'] },
    { ref: 'vault', source: 'vault', brand: '#FFEC6E', license: 'CC0-1.0' },
    { ref: 'keycloak', source: 'keycloak', brand: '#4D4D4D', license: 'custom' },
    { ref: 'clickhouse', source: 'clickhouse', brand: '#FFCC01', license: 'CC0-1.0' },
  ],
  note: 'Generated from Simple Icons (CC0-1.0 collection). Per-icon licenses ' +
    'vary; non-CC0 entries are listed in the header below.',
};

export const SI_BASE = SI;

/** AWS Architecture Icons — official vendor artwork (Q2 2026 asset package).
  Generated from the official AWS Asset Package. The build auto-discovers ALL
  Arch_*_64 service icons (every service), deriving the ref from the file name;
  no hand-curated allowlist. The colored category square's fill is inlined onto
  the rect (the vendor SVG only sets it on a parent <g>, which some renderers
  drop — that produced "transparent" icons). Aliases below are applied on top. */
export const AWS_MANIFEST: PackManifest = {
  name: 'aws',
  title: 'AWS (official)',
  status: 'ready',
  sourceUrl: 'https://d1.awsstatic.com/webteam/architecture-icons/q2-2026/Asset-Package_04302026.zip',
  sourceVersion: 'Asset-Package_04302026 (Q2 2026)',
  license: 'vendor-terms',
  licenseUrl: 'https://aws.amazon.com/architecture/icons/',
  // Empty: the AWS builder discovers every Arch_*_64 service icon itself.
  icons: [],
  note: 'Generated from the official AWS Architecture Icons Asset Package ' +
    '(Q2 2026). Every Arch_*_64 service icon is ingested; the ref is derived ' +
    'from the file name (e.g. Arch_Amazon-Simple-Notification-Service_64 -> sns ' +
    'via alias, else simple-notification-service). Colored square + white glyph, ' +
    'official artwork, inlined fills.',
};

/** Extra AWS ref aliases layered on top of the auto-derived names, so the
 *  common short names keep working (the file names are verbose). */
export const AWS_ALIASES: Record<string, string> = {
  's3': 'simple-storage-service',
  'sns': 'simple-notification-service',
  'sqs': 'simple-queue-service',
  'ses': 'simple-email-service',
  'ec2': 'ec2',
  'ecs': 'elastic-container-service',
  'eks': 'elastic-kubernetes-service',
  'ecr': 'elastic-container-registry',
  'efs': 'efs',
  'elb': 'elastic-load-balancing',
  'alb': 'elastic-load-balancing',
  'elasticache': 'elasticache',
  'vpc': 'virtual-private-cloud',
  'iam': 'identity-and-access-management',
  'kms': 'key-management-service',
  'acm': 'certificate-manager',
  'sfn': 'step-functions',
  'apigateway': 'api-gateway',
  'route53': 'route-53',
  'cloudwatch': 'cloudwatch',
  'ddb': 'dynamodb',
  'quicksight': 'quick',
};

/** Google Cloud product icons — comprehensive per-service set.

  Google's current (2025) icon system collapses most products to ~25 category
  icons, so it can't give a distinct icon per service. For per-service coverage
  we use Google's legacy product icon set (216 unique service icons, SVG),
  mirrored 1:1 (unmodified) by github.com/AwesomeLogos/google-cloud-icons which
  expands Google's official zip. The build auto-discovers every SVG and derives
  the ref from the file name; class-based fills are inlined so icons never
  collide. Transparent background (colored glyph, no tile), matching aws. */
export const GCP_MANIFEST: PackManifest = {
  name: 'gcp',
  title: 'Google Cloud (official, legacy per-service set)',
  status: 'ready',
  sourceUrl: 'https://github.com/AwesomeLogos/google-cloud-icons/archive/refs/heads/main.tar.gz',
  sourceVersion: 'google-cloud-icons (AwesomeLogos mirror of the official legacy set)',
  license: 'vendor-terms',
  licenseUrl: 'https://cloud.google.com/icons',
  // Empty: the GCP builder discovers every SVG itself and derives the ref.
  icons: [],
  note: 'Generated from Google\'s legacy per-service product icons (216, via ' +
    'the AwesomeLogos mirror of the official zip). Ref is derived from the file ' +
    'name (compute_engine -> compute-engine). Class fills inlined; transparent bg.',
};

/** Short GCP aliases layered on top of the auto-derived names. */
export const GCP_ALIASES: Record<string, string> = {
  'gcs': 'cloud-storage',
  'gke': 'google-kubernetes-engine',
  'pubsub': 'pubsub',
  'iam': 'identity-and-access-management',
  'kms': 'key-management-service',
  'vertex-ai': 'vertexai',
  'monitoring': 'cloud-monitoring',
  'logging': 'cloud-logging',
  'spanner': 'cloud-spanner',
  'vpc': 'virtual-private-cloud',
};

export const ALL_MANIFESTS: PackManifest[] = [
  TECH_MANIFEST, AWS_MANIFEST, GCP_MANIFEST,
];