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

/** Google Cloud product icons (official, 2025 icon system).

  Google's 2025 icon system ships ~40 unique core-product icons (4-color) plus
  ~25 general category icons (2-color). Core products map to their unique icon;
  general products map to their category icon (per Google's product-icon guide).
  Both zips are fetched and unzipped; the bare colored glyphs are embedded
  scaled onto the 64x64 tile (no plate - the official artwork stands alone).
  GCP class-based fills (st0..stN) are inlined so multiple GCP icons in one
  document do not collide. License: Google Cloud terms (architecture use). */
export const GCP_MANIFEST: PackManifest = {
  name: 'gcp',
  title: 'Google Cloud (official)',
  status: 'ready',
  sourceUrl: 'https://services.google.com/fh/files/misc/core-products-icons.zip',
  extraSourceUrls: ['https://services.google.com/fh/files/misc/category-icons.zip'],
  sourceVersion: '2025 product icon system',
  license: 'vendor-terms',
  licenseUrl: 'https://cloud.google.com/icons',
  icons: [
    // core products (unique 4-color icons)
    { ref: 'compute-engine', source: 'ComputeEngine-512-color-rgb.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'gke', source: 'GKE-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'cloud-run', source: 'CloudRun-512-color-rgb.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'cloud-storage', source: 'Cloud_Storage-512-color.svg', brand: '#4285F4', license: 'vendor-terms', aliases: ['gcs'] },
    { ref: 'cloud-sql', source: 'CloudSQL-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'spanner', source: 'CloudSpanner-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'bigquery', source: 'BigQuery-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'vertex-ai', source: 'VertexAI-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    // general products -> category icons (Google's 2025 system)
    { ref: 'cloud-functions', source: 'ServerlessComputing-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'app-engine', source: 'ServerlessComputing-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'firestore', source: 'Databases-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'bigtable', source: 'Databases-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'memorystore', source: 'Databases-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'dataflow', source: 'DataAnalytics-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'dataproc', source: 'DataAnalytics-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'pubsub', source: 'DataAnalytics-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'cloud-load-balancing', source: 'Networking-512-color-rgb.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'cloud-cdn', source: 'Networking-512-color-rgb.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'cloud-dns', source: 'Networking-512-color-rgb.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'cloud-armor', source: 'SecurityIdentity-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'vpc', source: 'Networking-512-color-rgb.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'iam', source: 'SecurityIdentity-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'secret-manager', source: 'SecurityIdentity-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'kms', source: 'SecurityIdentity-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'monitoring', source: 'Observability-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'logging', source: 'Observability-512-color.svg', brand: '#4285F4', license: 'vendor-terms' },
  ],
  note: 'Generated from the official Google Cloud product icon zips (2025 ' +
    'system). Core products use their unique 4-color icon; general products ' +
    'use their official category icon (so e.g. cloud-cdn and cloud-dns share ' +
    'the Networking icon - this is how Google groups them in 2025).',
};

/** Azure architecture icons (official, Microsoft Learn).

  Microsoft ships one zip of ~700 service icons (18x18, gradient-filled glyphs
  with unique UUID gradient ids). The curated set below maps each davinci ref
  to its service icon; gradients are embedded as-is (ids are unique per icon).
  License: Microsoft icon terms (architecture diagram use). */
export const AZURE_MANIFEST: PackManifest = {
  name: 'azure',
  title: 'Azure (official)',
  status: 'ready',
  sourceUrl: 'https://arch-center.azureedge.net/icons/Azure_Public_Service_Icons_V23.zip',
  sourceVersion: 'Azure_Public_Service_Icons_V23',
  license: 'vendor-terms',
  licenseUrl: 'https://learn.microsoft.com/en-us/azure/architecture/icons/',
  icons: [
    { ref: 'aks', source: '10023-icon-service-Kubernetes-Services.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'app-service', source: '10035-icon-service-App-Services.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'functions', source: '10029-icon-service-Function-Apps.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'container-apps', source: '02989-icon-service-Container-Apps-Environments.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'vm', source: '10021-icon-service-Virtual-Machine.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'virtual-network', source: '10061-icon-service-Virtual-Networks.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'application-gateway', source: '10076-icon-service-Application-Gateways.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'front-door', source: '10073-icon-service-Front-Door-and-CDN-Profiles.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'load-balancer', source: '10062-icon-service-Load-Balancers.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'api-management', source: '10042-icon-service-API-Management-Services.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'cosmos-db', source: '10121-icon-service-Azure-Cosmos-DB.svg', brand: '#0078D4', license: 'vendor-terms', aliases: ['cosmos'] },
    { ref: 'sql-database', source: '10130-icon-service-SQL-Database.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'storage-account', source: '10086-icon-service-Storage-Accounts.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'blob-storage', source: '10780-icon-service-Blob-Block.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'service-bus', source: '10836-icon-service-Azure-Service-Bus.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'event-hubs', source: '00039-icon-service-Event-Hubs.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'event-grid', source: '10206-icon-service-Event-Grid-Topics.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'key-vault', source: '10245-icon-service-Key-Vaults.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'entra-id', source: '10231-icon-service-Entra-ID-Protection.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'monitor', source: '00001-icon-service-Monitor.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'cache-for-redis', source: '10137-icon-service-Cache-Redis.svg', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'openai', source: '03438-icon-service-Azure-OpenAI.svg', brand: '#0078D4', license: 'vendor-terms' },
  ],
  note: 'Generated from the official Azure Public Service Icons (V23). Each ' +
    'ref maps to its service icon; gradients keep their unique ids so ' +
    'multiple Azure icons render correctly in one diagram.',
};

export const ALL_MANIFESTS: PackManifest[] = [
  TECH_MANIFEST, AWS_MANIFEST, GCP_MANIFEST, AZURE_MANIFEST,
];