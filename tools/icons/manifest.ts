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
  // A curated tech/infra/devops/data/languages slice of Simple Icons (which is
  // a general brand-logo library of ~3400 icons, not a tech icon set). Each is
  // a single monochrome path rendered as a transparent brand-colored glyph.
  icons: [
    { ref: 'airflow', source: 'apacheairflow', brand: '#017CEE', license: 'Apache-2.0' },
    { ref: 'akamai', source: 'akamai', brand: '#0096D6', license: 'CC0-1.0' },
    { ref: 'alpine', source: 'alpinelinux', brand: '#0D597F', license: 'CC0-1.0' },
    { ref: 'angular', source: 'angular', brand: '#0F0F11', license: 'CC-BY-4.0' },
    { ref: 'ansible', source: 'ansible', brand: '#EE0000', license: 'CC0-1.0' },
    { ref: 'apache', source: 'apache', brand: '#D22128', license: 'Apache-2.0' },
    { ref: 'archlinux', source: 'archlinux', brand: '#1793D1', license: 'CC0-1.0' },
    { ref: 'argo', source: 'argo', brand: '#EF7B4D', license: 'CC0-1.0' },
    { ref: 'auth0', source: 'auth0', brand: '#EB5424', license: 'CC0-1.0' },
    { ref: 'bitbucket', source: 'bitbucket', brand: '#0052CC', license: 'CC0-1.0' },
    { ref: 'bun', source: 'bun', brand: '#000000', license: 'CC0-1.0' },
    { ref: 'caddy', source: 'caddy', brand: '#1F88C0', license: 'CC0-1.0' },
    { ref: 'cassandra', source: 'apachecassandra', brand: '#1287B1', license: 'Apache-2.0' },
    { ref: 'celery', source: 'celery', brand: '#37814A', license: 'CC0-1.0' },
    { ref: 'ceph', source: 'ceph', brand: '#EF5C55', license: 'CC0-1.0' },
    { ref: 'chef', source: 'chef', brand: '#F09820', license: 'CC0-1.0' },
    { ref: 'cilium', source: 'cilium', brand: '#F8C517', license: 'CC0-1.0' },
    { ref: 'circleci', source: 'circleci', brand: '#343434', license: 'CC0-1.0' },
    { ref: 'clickhouse', source: 'clickhouse', brand: '#FFCC01', license: 'CC0-1.0' },
    { ref: 'cloudflare', source: 'cloudflare', brand: '#F38020', license: 'CC0-1.0' },
    { ref: 'consul', source: 'consul', brand: '#F24C53', license: 'CC0-1.0' },
    { ref: 'couchdb', source: 'apachecouchdb', brand: '#E42528', license: 'Apache-2.0' },
    { ref: 'dask', source: 'dask', brand: '#FC6E6B', license: 'CC0-1.0' },
    { ref: 'databricks', source: 'databricks', brand: '#FF3621', license: 'CC0-1.0' },
    { ref: 'datadog', source: 'datadog', brand: '#632CA6', license: 'CC0-1.0' },
    { ref: 'debian', source: 'debian', brand: '#A81D33', license: 'CC-BY-SA-3.0' },
    { ref: 'deno', source: 'deno', brand: '#000000', license: 'MIT' },
    { ref: 'digitalocean', source: 'digitalocean', brand: '#0080FF', license: 'CC0-1.0' },
    { ref: 'django', source: 'django', brand: '#092E20', license: 'CC0-1.0' },
    { ref: 'docker', source: 'docker', brand: '#2496ED', license: 'CC0-1.0' },
    { ref: 'drone', source: 'drone', brand: '#212121', license: 'CC0-1.0' },
    { ref: 'duckdb', source: 'duckdb', brand: '#FFF000', license: 'CC0-1.0' },
    { ref: 'elasticsearch', source: 'elasticsearch', brand: '#005571', license: 'CC0-1.0', aliases: ['elastic'] },
    { ref: 'elixir', source: 'elixir', brand: '#4B275F', license: 'CC0-1.0' },
    { ref: 'envoy', source: 'envoyproxy', brand: '#AC6199', license: 'CC0-1.0' },
    { ref: 'etcd', source: 'etcd', brand: '#419EDA', license: 'CC0-1.0' },
    { ref: 'express', source: 'express', brand: '#0A0A0A', license: 'CC0-1.0' },
    { ref: 'fastapi', source: 'fastapi', brand: '#009688', license: 'CC0-1.0' },
    { ref: 'fastly', source: 'fastly', brand: '#FF282D', license: 'CC0-1.0' },
    { ref: 'fedora', source: 'fedora', brand: '#51A2DA', license: 'custom' },
    { ref: 'flask', source: 'flask', brand: '#3BABC3', license: 'CC0-1.0' },
    { ref: 'flink', source: 'apacheflink', brand: '#E6526F', license: 'Apache-2.0' },
    { ref: 'git', source: 'git', brand: '#F03C2E', license: 'CC-BY-3.0' },
    { ref: 'gitea', source: 'gitea', brand: '#609926', license: 'CC0-1.0' },
    { ref: 'github', source: 'github', brand: '#181717', license: 'CC0-1.0' },
    { ref: 'github-actions', source: 'githubactions', brand: '#2088FF', license: 'CC0-1.0', aliases: ['gha'] },
    { ref: 'gitlab', source: 'gitlab', brand: '#FC6D26', license: 'CC0-1.0' },
    { ref: 'go', source: 'go', brand: '#00ADD8', license: 'CC0-1.0', aliases: ['golang'] },
    { ref: 'grafana', source: 'grafana', brand: '#F46800', license: 'CC0-1.0' },
    { ref: 'graphite', source: 'graphite', brand: '#473A3A', license: 'custom' },
    { ref: 'graphql', source: 'graphql', brand: '#E10098', license: 'CC0-1.0' },
    { ref: 'hadoop', source: 'apachehadoop', brand: '#66CCFF', license: 'Apache-2.0' },
    { ref: 'helm', source: 'helm', brand: '#0F1689', license: 'CC0-1.0' },
    { ref: 'hive', source: 'apachehive', brand: '#FDEE21', license: 'Apache-2.0' },
    { ref: 'huggingface', source: 'huggingface', brand: '#FFD21E', license: 'CC0-1.0' },
    { ref: 'influxdb', source: 'influxdb', brand: '#22ADF6', license: 'CC0-1.0' },
    { ref: 'istio', source: 'istio', brand: '#466BB0', license: 'CC0-1.0' },
    { ref: 'jaeger', source: 'jaeger', brand: '#66CFE3', license: 'CC0-1.0' },
    { ref: 'javascript', source: 'javascript', brand: '#F7DF1E', license: 'MIT' },
    { ref: 'jenkins', source: 'jenkins', brand: '#D24939', license: 'CC-BY-SA-3.0' },
    { ref: 'jupyter', source: 'jupyter', brand: '#F37626', license: 'CC0-1.0' },
    { ref: 'kafka', source: 'apachekafka', brand: '#231F20', license: 'Apache-2.0' },
    { ref: 'keras', source: 'keras', brand: '#D00000', license: 'CC0-1.0' },
    { ref: 'keycloak', source: 'keycloak', brand: '#4D4D4D', license: 'custom' },
    { ref: 'kibana', source: 'kibana', brand: '#005571', license: 'CC0-1.0' },
    { ref: 'kong', source: 'kong', brand: '#003459', license: 'CC0-1.0' },
    { ref: 'kotlin', source: 'kotlin', brand: '#7F52FF', license: 'CC0-1.0' },
    { ref: 'kubernetes', source: 'kubernetes', brand: '#326CE5', license: 'CC0-1.0', aliases: ['k8s'] },
    { ref: 'laravel', source: 'laravel', brand: '#FF2D20', license: 'CC0-1.0' },
    { ref: 'linkerd', source: 'linkerd', brand: '#2BEDA7', license: 'CC0-1.0' },
    { ref: 'linux', source: 'linux', brand: '#FCC624', license: 'CC0-1.0' },
    { ref: 'logstash', source: 'logstash', brand: '#005571', license: 'CC0-1.0' },
    { ref: 'mariadb', source: 'mariadb', brand: '#003545', license: 'CC0-1.0' },
    { ref: 'minio', source: 'minio', brand: '#C72E49', license: 'CC0-1.0' },
    { ref: 'mongodb', source: 'mongodb', brand: '#47A248', license: 'CC0-1.0', aliases: ['mongo'] },
    { ref: 'mysql', source: 'mysql', brand: '#4479A1', license: 'CC0-1.0' },
    { ref: 'neo4j', source: 'neo4j', brand: '#4581C3', license: 'CC0-1.0' },
    { ref: 'nestjs', source: 'nestjs', brand: '#E0234E', license: 'CC0-1.0' },
    { ref: 'netlify', source: 'netlify', brand: '#00C7B7', license: 'CC0-1.0' },
    { ref: 'newrelic', source: 'newrelic', brand: '#1CE783', license: 'CC0-1.0' },
    { ref: 'nextjs', source: 'nextdotjs', brand: '#000000', license: 'CC0-1.0' },
    { ref: 'nginx', source: 'nginx', brand: '#009639', license: 'CC0-1.0' },
    { ref: 'nodejs', source: 'nodedotjs', brand: '#5FA04E', license: 'CC0-1.0', aliases: ['node'] },
    { ref: 'nomad', source: 'nomad', brand: '#00CA8E', license: 'CC0-1.0' },
    { ref: 'nuxt', source: 'nuxt', brand: '#00DC82', license: 'CC0-1.0' },
    { ref: 'okta', source: 'okta', brand: '#007DC1', license: 'CC0-1.0' },
    { ref: 'ollama', source: 'ollama', brand: '#000000', license: 'CC0-1.0' },
    { ref: 'openjdk', source: 'openjdk', brand: '#000000', license: 'BSD-3-Clause' },
    { ref: 'opensearch', source: 'opensearch', brand: '#005EB8', license: 'CC0-1.0' },
    { ref: 'opentelemetry', source: 'opentelemetry', brand: '#000000', license: 'CC-BY-4.0' },
    { ref: 'packer', source: 'packer', brand: '#02A8EF', license: 'CC0-1.0' },
    { ref: 'php', source: 'php', brand: '#777BB4', license: 'CC-BY-SA-4.0' },
    { ref: 'planetscale', source: 'planetscale', brand: '#000000', license: 'CC0-1.0' },
    { ref: 'podman', source: 'podman', brand: '#892CA0', license: 'CC0-1.0' },
    { ref: 'postgres', source: 'postgresql', brand: '#4169E1', license: 'CC0-1.0', aliases: ['postgresql', 'pg'] },
    { ref: 'prisma', source: 'prisma', brand: '#2D3748', license: 'CC0-1.0' },
    { ref: 'prometheus', source: 'prometheus', brand: '#E6522C', license: 'CC0-1.0' },
    { ref: 'pulsar', source: 'apachepulsar', brand: '#188FFF', license: 'Apache-2.0' },
    { ref: 'pulumi', source: 'pulumi', brand: '#8A3391', license: 'CC0-1.0' },
    { ref: 'puppet', source: 'puppet', brand: '#FFAE1A', license: 'CC0-1.0' },
    { ref: 'python', source: 'python', brand: '#3776AB', license: 'CC0-1.0' },
    { ref: 'pytorch', source: 'pytorch', brand: '#EE4C2C', license: 'CC0-1.0' },
    { ref: 'rabbitmq', source: 'rabbitmq', brand: '#FF6600', license: 'CC0-1.0' },
    { ref: 'rancher', source: 'rancher', brand: '#0075A8', license: 'CC0-1.0' },
    { ref: 'react', source: 'react', brand: '#61DAFB', license: 'CC0-1.0' },
    { ref: 'redhat', source: 'redhat', brand: '#EE0000', license: 'CC0-1.0' },
    { ref: 'redis', source: 'redis', brand: '#FF4438', license: 'CC0-1.0' },
    { ref: 'ruby', source: 'ruby', brand: '#CC342D', license: 'CC-BY-SA-2.5' },
    { ref: 'rust', source: 'rust', brand: '#000000', license: 'CC-BY-SA-4.0' },
    { ref: 'scala', source: 'scala', brand: '#DC322F', license: 'CC0-1.0' },
    { ref: 'scikitlearn', source: 'scikitlearn', brand: '#F7931E', license: 'CC0-1.0' },
    { ref: 'sentry', source: 'sentry', brand: '#362D59', license: 'CC0-1.0' },
    { ref: 'snowflake', source: 'snowflake', brand: '#29B5E8', license: 'CC0-1.0' },
    { ref: 'spark', source: 'apachespark', brand: '#E25A1C', license: 'Apache-2.0' },
    { ref: 'splunk', source: 'splunk', brand: '#000000', license: 'CC0-1.0' },
    { ref: 'spring', source: 'spring', brand: '#000000', license: 'CC0-1.0' },
    { ref: 'sqlite', source: 'sqlite', brand: '#003B57', license: 'CC0-1.0' },
    { ref: 'supabase', source: 'supabase', brand: '#3FCF8E', license: 'CC0-1.0' },
    { ref: 'svelte', source: 'svelte', brand: '#FF3E00', license: 'CC0-1.0' },
    { ref: 'swagger', source: 'swagger', brand: '#85EA2D', license: 'CC0-1.0' },
    { ref: 'teamcity', source: 'teamcity', brand: '#000000', license: 'CC0-1.0' },
    { ref: 'tensorflow', source: 'tensorflow', brand: '#FF6F00', license: 'CC0-1.0' },
    { ref: 'terraform', source: 'terraform', brand: '#844FBA', license: 'CC0-1.0' },
    { ref: 'tomcat', source: 'apachetomcat', brand: '#F8DC75', license: 'Apache-2.0' },
    { ref: 'traefik', source: 'traefikproxy', brand: '#24A1C1', license: 'CC0-1.0' },
    { ref: 'travis-ci', source: 'travisci', brand: '#3EAAAF', license: 'CC0-1.0' },
    { ref: 'trino', source: 'trino', brand: '#DD00A1', license: 'CC0-1.0' },
    { ref: 'typescript', source: 'typescript', brand: '#3178C6', license: 'CC0-1.0' },
    { ref: 'ubuntu', source: 'ubuntu', brand: '#E95420', license: 'CC0-1.0' },
    { ref: 'vagrant', source: 'vagrant', brand: '#1868F2', license: 'CC0-1.0' },
    { ref: 'vault', source: 'vault', brand: '#FFEC6E', license: 'CC0-1.0' },
    { ref: 'vercel', source: 'vercel', brand: '#000000', license: 'CC0-1.0' },
    { ref: 'vue', source: 'vuedotjs', brand: '#4FC08D', license: 'CC-BY-NC-SA-4.0', aliases: ['vuejs'] },
  ],
  note: 'Curated tech/infra/devops/data/language icons from Simple Icons ' +
    '(CC0-1.0 collection, pinned 16.26.0). Per-icon licenses vary; non-CC0 ' +
    'entries are listed in the header below. Brand logos remain trademarks of ' +
    'their owners (nominative use).',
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