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
  | 'CC0-1.0' | 'Apache-2.0' | 'CC-BY-SA-3.0' | 'MIT' | 'custom' | 'vendor-terms';

/** Where a single icon's artwork comes from. */
export type IconKind = 'devicon' | 'simple-icons';

export interface IconSpec {
  /** davinci ref (kebab-case, no pack prefix). */
  ref: string;
  /** Artwork source for this icon (tech pack); defaults to the pack's source. */
  kind?: IconKind;
  /** Devicon svg variant (e.g. 'original', 'plain') when kind is 'devicon'. */
  variant?: string;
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
/** Devicon — full-color tech logo set (MIT). */
const DEVICON = 'https://raw.githubusercontent.com/devicons/devicon/master';

export const TECH_MANIFEST: PackManifest = {
  name: 'tech',
  title: 'Tech stack',
  status: 'ready',
  // Devicon (MIT) is a purpose-built, full-color tech logo set — the primary
  // source so logos match their real, recognizable branding (Redis' cube,
  // Postgres' elephant, etc.). Simple Icons (CC0-1.0) is the monochrome
  // fallback for the ~65 techs Devicon doesn't cover. ~193 top technologies.
  sourceUrl: 'https://github.com/devicons/devicon',
  sourceVersion: 'devicon@master + simple-icons@16.26.0',
  license: 'MIT',
  licenseUrl: 'https://github.com/devicons/devicon/blob/master/LICENSE',
  icons: [
    { ref: 'airflow', kind: 'devicon', source: 'apacheairflow', variant: 'original', brand: '#017CEE', license: 'MIT' },
    { ref: 'akamai', kind: 'simple-icons', source: 'akamai', brand: '#0096D6', license: 'CC0-1.0' },
    { ref: 'alpine', kind: 'simple-icons', source: 'alpinelinux', brand: '#0D597F', license: 'CC0-1.0' },
    { ref: 'angular', kind: 'devicon', source: 'angular', variant: 'original', brand: '#0F0F11', license: 'MIT' },
    { ref: 'ansible', kind: 'devicon', source: 'ansible', variant: 'original', brand: '#EE0000', license: 'MIT' },
    { ref: 'apache', kind: 'devicon', source: 'apache', variant: 'original', brand: '#D22128', license: 'MIT' },
    { ref: 'apollographql', kind: 'devicon', source: 'apollographql', variant: 'original', brand: '#311C87', license: 'MIT', aliases: ['apollo'] },
    { ref: 'archlinux', kind: 'devicon', source: 'archlinux', variant: 'original', brand: '#1793D1', license: 'MIT' },
    { ref: 'argo', kind: 'simple-icons', source: 'argo', brand: '#EF7B4D', license: 'CC0-1.0' },
    { ref: 'argocd', kind: 'devicon', source: 'argocd', variant: 'original', brand: '#EF7B4D', license: 'MIT' },
    { ref: 'auth0', kind: 'simple-icons', source: 'auth0', brand: '#EB5424', license: 'CC0-1.0' },
    { ref: 'aws', kind: 'devicon', source: 'amazonwebservices', variant: 'original-wordmark', brand: '#232F3E', license: 'MIT', aliases: ['amazonwebservices'] },
    { ref: 'azure', kind: 'devicon', source: 'azure', variant: 'original', brand: '#0078D4', license: 'MIT' },
    { ref: 'babel', kind: 'devicon', source: 'babel', variant: 'original', brand: '#F9DC3E', license: 'MIT' },
    { ref: 'bamboo', kind: 'simple-icons', source: 'bamboo', brand: '#0052CC', license: 'CC0-1.0' },
    { ref: 'bigquery', kind: 'simple-icons', source: 'googlebigquery', brand: '#669DF6', license: 'CC0-1.0' },
    { ref: 'bitbucket', kind: 'devicon', source: 'bitbucket', variant: 'original', brand: '#0052CC', license: 'MIT' },
    { ref: 'bun', kind: 'devicon', source: 'bun', variant: 'original', brand: '#000000', license: 'MIT' },
    { ref: 'c', kind: 'devicon', source: 'c', variant: 'original', brand: '#A8B9CC', license: 'MIT' },
    { ref: 'caddy', kind: 'simple-icons', source: 'caddy', brand: '#1F88C0', license: 'CC0-1.0' },
    { ref: 'cassandra', kind: 'devicon', source: 'cassandra', variant: 'original', brand: '#1287B1', license: 'MIT' },
    { ref: 'celery', kind: 'simple-icons', source: 'celery', brand: '#37814A', license: 'CC0-1.0' },
    { ref: 'centos', kind: 'devicon', source: 'centos', variant: 'original', brand: '#262577', license: 'MIT' },
    { ref: 'ceph', kind: 'simple-icons', source: 'ceph', brand: '#EF5C55', license: 'CC0-1.0' },
    { ref: 'chef', kind: 'simple-icons', source: 'chef', brand: '#F09820', license: 'CC0-1.0' },
    { ref: 'cilium', kind: 'simple-icons', source: 'cilium', brand: '#F8C517', license: 'CC0-1.0' },
    { ref: 'circleci', kind: 'devicon', source: 'circleci', variant: 'plain', brand: '#343434', license: 'MIT' },
    { ref: 'clickhouse', kind: 'simple-icons', source: 'clickhouse', brand: '#FFCC01', license: 'CC0-1.0' },
    { ref: 'clojure', kind: 'devicon', source: 'clojure', variant: 'original', brand: '#5881D8', license: 'MIT' },
    { ref: 'cloudflare', kind: 'devicon', source: 'cloudflareworkers', variant: 'original', brand: '#F38020', license: 'MIT' },
    { ref: 'cockroachdb', kind: 'simple-icons', source: 'cockroachlabs', brand: '#6933FF', license: 'CC0-1.0', aliases: ['cockroach'] },
    { ref: 'consul', kind: 'simple-icons', source: 'consul', brand: '#F24C53', license: 'CC0-1.0' },
    { ref: 'containerd', kind: 'simple-icons', source: 'containerd', brand: '#575757', license: 'CC0-1.0' },
    { ref: 'couchbase', kind: 'devicon', source: 'couchbase', variant: 'original', brand: '#EA2328', license: 'MIT' },
    { ref: 'couchdb', kind: 'devicon', source: 'couchdb', variant: 'original', brand: '#E42528', license: 'MIT' },
    { ref: 'cplusplus', kind: 'devicon', source: 'cplusplus', variant: 'original', brand: '#00599C', license: 'MIT', aliases: ['cpp'] },
    { ref: 'csharp', kind: 'devicon', source: 'csharp', variant: 'original', brand: '#512BD4', license: 'MIT', aliases: ['cs'] },
    { ref: 'dart', kind: 'devicon', source: 'dart', variant: 'original', brand: '#0175C2', license: 'MIT' },
    { ref: 'dask', kind: 'simple-icons', source: 'dask', brand: '#FC6E6B', license: 'CC0-1.0' },
    { ref: 'databricks', kind: 'simple-icons', source: 'databricks', brand: '#FF3621', license: 'CC0-1.0' },
    { ref: 'datadog', kind: 'simple-icons', source: 'datadog', brand: '#632CA6', license: 'CC0-1.0' },
    { ref: 'debian', kind: 'devicon', source: 'debian', variant: 'original', brand: '#A81D33', license: 'MIT' },
    { ref: 'deno', kind: 'devicon', source: 'denojs', variant: 'original', brand: '#70FFAF', license: 'MIT' },
    { ref: 'digitalocean', kind: 'devicon', source: 'digitalocean', variant: 'original', brand: '#0080FF', license: 'MIT' },
    { ref: 'django', kind: 'devicon', source: 'django', variant: 'plain', brand: '#092E20', license: 'MIT' },
    { ref: 'docker', kind: 'devicon', source: 'docker', variant: 'original', brand: '#2496ED', license: 'MIT' },
    { ref: 'dotnetcore', kind: 'devicon', source: 'dotnetcore', variant: 'original', brand: '#512BD4', license: 'MIT', aliases: ['dotnet'] },
    { ref: 'drone', kind: 'simple-icons', source: 'drone', brand: '#212121', license: 'CC0-1.0' },
    { ref: 'duckdb', kind: 'simple-icons', source: 'duckdb', brand: '#FFF000', license: 'CC0-1.0' },
    { ref: 'dynamodb', kind: 'devicon', source: 'dynamodb', variant: 'original', brand: '#4053D6', license: 'MIT' },
    { ref: 'elastic', kind: 'devicon', source: 'elasticsearch', variant: 'original', brand: '#005571', license: 'MIT' },
    { ref: 'elasticsearch', kind: 'devicon', source: 'elasticsearch', variant: 'original', brand: '#005571', license: 'MIT', aliases: ['elastic'] },
    { ref: 'elixir', kind: 'devicon', source: 'elixir', variant: 'original', brand: '#4B275F', license: 'MIT' },
    { ref: 'envoy', kind: 'simple-icons', source: 'envoyproxy', brand: '#AC6199', license: 'CC0-1.0' },
    { ref: 'erlang', kind: 'devicon', source: 'erlang', variant: 'original', brand: '#A90533', license: 'MIT' },
    { ref: 'etcd', kind: 'simple-icons', source: 'etcd', brand: '#419EDA', license: 'CC0-1.0' },
    { ref: 'express', kind: 'devicon', source: 'express', variant: 'original', brand: '#000000', license: 'MIT' },
    { ref: 'fastapi', kind: 'devicon', source: 'fastapi', variant: 'original', brand: '#009688', license: 'MIT' },
    { ref: 'fastly', kind: 'simple-icons', source: 'fastly', brand: '#FF282D', license: 'CC0-1.0' },
    { ref: 'fedora', kind: 'devicon', source: 'fedora', variant: 'original', brand: '#51A2DA', license: 'MIT' },
    { ref: 'flask', kind: 'devicon', source: 'flask', variant: 'original', brand: '#000000', license: 'MIT' },
    { ref: 'flink', kind: 'simple-icons', source: 'apacheflink', brand: '#E6526F', license: 'CC0-1.0' },
    { ref: 'fly', kind: 'simple-icons', source: 'flydotio', brand: '#24175B', license: 'CC0-1.0', aliases: ['flyio'] },
    { ref: 'gcp', kind: 'devicon', source: 'googlecloud', variant: 'original', brand: '#4285F4', license: 'MIT', aliases: ['googlecloud'] },
    { ref: 'gin', kind: 'simple-icons', source: 'gin', brand: '#008ECF', license: 'CC0-1.0' },
    { ref: 'git', kind: 'devicon', source: 'git', variant: 'original', brand: '#F05032', license: 'MIT' },
    { ref: 'gitea', kind: 'simple-icons', source: 'gitea', brand: '#609926', license: 'CC0-1.0' },
    { ref: 'github', kind: 'devicon', source: 'github', variant: 'original', brand: '#181717', license: 'MIT' },
    { ref: 'githubactions', kind: 'devicon', source: 'githubactions', variant: 'original', brand: '#2088FF', license: 'MIT', aliases: ['gha', 'github-actions'] },
    { ref: 'gitlab', kind: 'devicon', source: 'gitlab', variant: 'original', brand: '#FC6D26', license: 'MIT' },
    { ref: 'go', kind: 'devicon', source: 'go', variant: 'original', brand: '#00ADD8', license: 'MIT', aliases: ['golang'] },
    { ref: 'grafana', kind: 'devicon', source: 'grafana', variant: 'original', brand: '#F46800', license: 'MIT' },
    { ref: 'graphite', kind: 'simple-icons', source: 'graphite', brand: '#473A3A', license: 'CC0-1.0' },
    { ref: 'graphql', kind: 'devicon', source: 'graphql', variant: 'plain', brand: '#E10098', license: 'MIT' },
    { ref: 'grpc', kind: 'devicon', source: 'grpc', variant: 'original', brand: '#00C4CC', license: 'MIT' },
    { ref: 'hadoop', kind: 'devicon', source: 'hadoop', variant: 'original', brand: '#66CCFF', license: 'MIT' },
    { ref: 'haskell', kind: 'devicon', source: 'haskell', variant: 'original', brand: '#5D4F85', license: 'MIT' },
    { ref: 'helm', kind: 'devicon', source: 'helm', variant: 'original', brand: '#0F1689', license: 'MIT' },
    { ref: 'heroku', kind: 'devicon', source: 'heroku', variant: 'original', brand: '#430098', license: 'MIT' },
    { ref: 'hive', kind: 'simple-icons', source: 'apachehive', brand: '#FDEE21', license: 'CC0-1.0' },
    { ref: 'huggingface', kind: 'simple-icons', source: 'huggingface', brand: '#FFD21E', license: 'CC0-1.0' },
    { ref: 'influxdb', kind: 'devicon', source: 'influxdb', variant: 'original', brand: '#22ADF6', license: 'MIT' },
    { ref: 'istio', kind: 'simple-icons', source: 'istio', brand: '#466BB0', license: 'CC0-1.0' },
    { ref: 'jaeger', kind: 'devicon', source: 'jaegertracing', variant: 'original', brand: '#66CFE3', license: 'MIT' },
    { ref: 'java', kind: 'devicon', source: 'java', variant: 'original', brand: '#ED8B00', license: 'MIT' },
    { ref: 'javascript', kind: 'devicon', source: 'javascript', variant: 'original', brand: '#F7DF1E', license: 'MIT', aliases: ['js'] },
    { ref: 'jenkins', kind: 'devicon', source: 'jenkins', variant: 'original', brand: '#D24939', license: 'MIT' },
    { ref: 'julia', kind: 'devicon', source: 'julia', variant: 'original', brand: '#9558B2', license: 'MIT' },
    { ref: 'jupyter', kind: 'devicon', source: 'jupyter', variant: 'original', brand: '#F37626', license: 'MIT' },
    { ref: 'kafka', kind: 'devicon', source: 'apachekafka', variant: 'original', brand: '#231F20', license: 'MIT' },
    { ref: 'keras', kind: 'devicon', source: 'keras', variant: 'original', brand: '#D00000', license: 'MIT' },
    { ref: 'keycloak', kind: 'simple-icons', source: 'keycloak', brand: '#4D4D4D', license: 'CC0-1.0' },
    { ref: 'kibana', kind: 'devicon', source: 'kibana', variant: 'original', brand: '#005571', license: 'MIT' },
    { ref: 'kong', kind: 'simple-icons', source: 'kong', brand: '#003459', license: 'CC0-1.0' },
    { ref: 'kotlin', kind: 'devicon', source: 'kotlin', variant: 'original', brand: '#7F52FF', license: 'MIT' },
    { ref: 'kubernetes', kind: 'devicon', source: 'kubernetes', variant: 'original', brand: '#326CE5', license: 'MIT', aliases: ['k8s'] },
    { ref: 'langchain', kind: 'simple-icons', source: 'langchain', brand: '#7FC8FF', license: 'CC0-1.0' },
    { ref: 'laravel', kind: 'devicon', source: 'laravel', variant: 'original', brand: '#FF2D20', license: 'MIT' },
    { ref: 'linkerd', kind: 'simple-icons', source: 'linkerd', brand: '#2BEDA7', license: 'CC0-1.0' },
    { ref: 'linux', kind: 'devicon', source: 'linux', variant: 'original', brand: '#FCC624', license: 'MIT' },
    { ref: 'logstash', kind: 'devicon', source: 'logstash', variant: 'original', brand: '#005571', license: 'MIT' },
    { ref: 'lua', kind: 'devicon', source: 'lua', variant: 'original', brand: '#2C2D72', license: 'MIT' },
    { ref: 'mariadb', kind: 'devicon', source: 'mariadb', variant: 'original', brand: '#003545', license: 'MIT' },
    { ref: 'memcached', kind: 'devicon', source: 'memcached', variant: 'original', brand: '#000000', license: 'MIT' },
    { ref: 'milvus', kind: 'simple-icons', source: 'milvus', brand: '#00A1EA', license: 'CC0-1.0' },
    { ref: 'minio', kind: 'simple-icons', source: 'minio', brand: '#C72E49', license: 'CC0-1.0' },
    { ref: 'mongodb', kind: 'devicon', source: 'mongodb', variant: 'original', brand: '#47A248', license: 'MIT', aliases: ['mongo'] },
    { ref: 'mqtt', kind: 'simple-icons', source: 'mqtt', brand: '#660066', license: 'CC0-1.0' },
    { ref: 'mssql', kind: 'devicon', source: 'microsoftsqlserver', variant: 'original', brand: '#CC2927', license: 'MIT', aliases: ['sqlserver'] },
    { ref: 'mysql', kind: 'devicon', source: 'mysql', variant: 'original', brand: '#4479A1', license: 'MIT' },
    { ref: 'nats', kind: 'simple-icons', source: 'natsdotio', brand: '#27AAE1', license: 'CC0-1.0' },
    { ref: 'neo4j', kind: 'devicon', source: 'neo4j', variant: 'original', brand: '#4581C3', license: 'MIT' },
    { ref: 'nestjs', kind: 'devicon', source: 'nestjs', variant: 'original', brand: '#E0234E', license: 'MIT' },
    { ref: 'netlify', kind: 'devicon', source: 'netlify', variant: 'original', brand: '#00C7B7', license: 'MIT' },
    { ref: 'newrelic', kind: 'simple-icons', source: 'newrelic', brand: '#1CE783', license: 'CC0-1.0' },
    { ref: 'nextjs', kind: 'devicon', source: 'nextjs', variant: 'original', brand: '#000000', license: 'MIT' },
    { ref: 'nginx', kind: 'devicon', source: 'nginx', variant: 'original', brand: '#009639', license: 'MIT' },
    { ref: 'nodejs', kind: 'devicon', source: 'nodejs', variant: 'original', brand: '#5FA04E', license: 'MIT', aliases: ['node'] },
    { ref: 'nomad', kind: 'simple-icons', source: 'nomad', brand: '#00CA8E', license: 'CC0-1.0' },
    { ref: 'numpy', kind: 'devicon', source: 'numpy', variant: 'original', brand: '#013243', license: 'MIT' },
    { ref: 'nuxtjs', kind: 'devicon', source: 'nuxtjs', variant: 'original', brand: '#00DC82', license: 'MIT', aliases: ['nuxt'] },
    { ref: 'okta', kind: 'devicon', source: 'okta', variant: 'original', brand: '#007DC1', license: 'MIT' },
    { ref: 'ollama', kind: 'simple-icons', source: 'ollama', brand: '#000000', license: 'CC0-1.0' },
    { ref: 'openai', kind: 'simple-icons', source: 'openaigym', brand: '#0081A5', license: 'CC0-1.0' },
    { ref: 'opensearch', kind: 'simple-icons', source: 'opensearch', brand: '#005EB8', license: 'CC0-1.0' },
    { ref: 'openshift', kind: 'simple-icons', source: 'redhatopenshift', brand: '#EE0000', license: 'CC0-1.0' },
    { ref: 'opentelemetry', kind: 'devicon', source: 'opentelemetry', variant: 'original', brand: '#000000', license: 'MIT', aliases: ['otel'] },
    { ref: 'oracle', kind: 'devicon', source: 'oracle', variant: 'original', brand: '#F80000', license: 'MIT' },
    { ref: 'packer', kind: 'simple-icons', source: 'packer', brand: '#02A8EF', license: 'CC0-1.0' },
    { ref: 'pandas', kind: 'devicon', source: 'pandas', variant: 'original', brand: '#150458', license: 'MIT' },
    { ref: 'perl', kind: 'devicon', source: 'perl', variant: 'original', brand: '#39457E', license: 'MIT' },
    { ref: 'phoenix', kind: 'devicon', source: 'phoenix', variant: 'original', brand: '#FD4F00', license: 'MIT' },
    { ref: 'php', kind: 'devicon', source: 'php', variant: 'original', brand: '#777BB4', license: 'MIT' },
    { ref: 'planetscale', kind: 'simple-icons', source: 'planetscale', brand: '#000000', license: 'CC0-1.0' },
    { ref: 'podman', kind: 'devicon', source: 'podman', variant: 'original', brand: '#892CA0', license: 'MIT' },
    { ref: 'postgres', kind: 'devicon', source: 'postgresql', variant: 'original', brand: '#4169E1', license: 'MIT', aliases: ['postgresql', 'pg'] },
    { ref: 'presto', kind: 'simple-icons', source: 'presto', brand: '#5890FF', license: 'CC0-1.0' },
    { ref: 'prisma', kind: 'devicon', source: 'prisma', variant: 'original', brand: '#2D3748', license: 'MIT' },
    { ref: 'prometheus', kind: 'devicon', source: 'prometheus', variant: 'original', brand: '#E6522C', license: 'MIT' },
    { ref: 'pulsar', kind: 'simple-icons', source: 'apachepulsar', brand: '#188FFF', license: 'CC0-1.0' },
    { ref: 'pulumi', kind: 'devicon', source: 'pulumi', variant: 'original', brand: '#8A3391', license: 'MIT' },
    { ref: 'puppet', kind: 'simple-icons', source: 'puppet', brand: '#FFAE1A', license: 'CC0-1.0' },
    { ref: 'python', kind: 'devicon', source: 'python', variant: 'original', brand: '#3776AB', license: 'MIT' },
    { ref: 'pytorch', kind: 'devicon', source: 'pytorch', variant: 'original', brand: '#EE4C2C', license: 'MIT' },
    { ref: 'qdrant', kind: 'simple-icons', source: 'qdrant', brand: '#DC244C', license: 'CC0-1.0' },
    { ref: 'questdb', kind: 'simple-icons', source: 'quest', brand: '#FB4F14', license: 'CC0-1.0' },
    { ref: 'r', kind: 'devicon', source: 'r', variant: 'original', brand: '#276DC3', license: 'MIT' },
    { ref: 'rabbitmq', kind: 'devicon', source: 'rabbitmq', variant: 'original', brand: '#FF6600', license: 'MIT' },
    { ref: 'rails', kind: 'devicon', source: 'rails', variant: 'plain', brand: '#D30001', license: 'MIT', aliases: ['rubyonrails'] },
    { ref: 'railway', kind: 'simple-icons', source: 'railway', brand: '#0B0D0E', license: 'CC0-1.0' },
    { ref: 'rancher', kind: 'devicon', source: 'rancher', variant: 'original', brand: '#0075A8', license: 'MIT' },
    { ref: 'react', kind: 'devicon', source: 'react', variant: 'original', brand: '#61DAFB', license: 'MIT' },
    { ref: 'redhat', kind: 'devicon', source: 'redhat', variant: 'original', brand: '#EE0000', license: 'MIT' },
    { ref: 'redis', kind: 'devicon', source: 'redis', variant: 'original', brand: '#FF4438', license: 'MIT' },
    { ref: 'render', kind: 'simple-icons', source: 'render', brand: '#000000', license: 'CC0-1.0' },
    { ref: 'ruby', kind: 'devicon', source: 'ruby', variant: 'original', brand: '#CC342D', license: 'MIT' },
    { ref: 'rust', kind: 'devicon', source: 'rust', variant: 'original', brand: '#000000', license: 'MIT' },
    { ref: 'scala', kind: 'devicon', source: 'scala', variant: 'original', brand: '#DC322F', license: 'MIT' },
    { ref: 'scikitlearn', kind: 'devicon', source: 'scikitlearn', variant: 'original', brand: '#F7931E', license: 'MIT', aliases: ['sklearn'] },
    { ref: 'scylladb', kind: 'simple-icons', source: 'scylladb', brand: '#6CD5E7', license: 'CC0-1.0', aliases: ['scylla'] },
    { ref: 'sentry', kind: 'simple-icons', source: 'sentry', brand: '#362D59', license: 'CC0-1.0' },
    { ref: 'snowflake', kind: 'simple-icons', source: 'snowflake', brand: '#29B5E8', license: 'CC0-1.0' },
    { ref: 'solr', kind: 'simple-icons', source: 'apachesolr', brand: '#D9411E', license: 'CC0-1.0' },
    { ref: 'sonarqube', kind: 'devicon', source: 'sonarqube', variant: 'original', brand: '#4E9BCD', license: 'MIT', aliases: ['sonar'] },
    { ref: 'spark', kind: 'devicon', source: 'apachespark', variant: 'original', brand: '#E25A1C', license: 'MIT' },
    { ref: 'spinnaker', kind: 'simple-icons', source: 'spinnaker', brand: '#139BB4', license: 'CC0-1.0' },
    { ref: 'splunk', kind: 'devicon', source: 'splunk', variant: 'original-wordmark', brand: '#000000', license: 'MIT' },
    { ref: 'spring', kind: 'devicon', source: 'spring', variant: 'original', brand: '#6DB33F', license: 'MIT' },
    { ref: 'sqlite', kind: 'devicon', source: 'sqlite', variant: 'original', brand: '#003B57', license: 'MIT' },
    { ref: 'storm', kind: 'simple-icons', source: 'apachestorm', brand: '#225593', license: 'CC0-1.0' },
    { ref: 'supabase', kind: 'devicon', source: 'supabase', variant: 'original', brand: '#3FCF8E', license: 'MIT' },
    { ref: 'svelte', kind: 'devicon', source: 'svelte', variant: 'original', brand: '#FF3E00', license: 'MIT' },
    { ref: 'swagger', kind: 'devicon', source: 'swagger', variant: 'original', brand: '#85EA2D', license: 'MIT' },
    { ref: 'swift', kind: 'devicon', source: 'swift', variant: 'original', brand: '#F05138', license: 'MIT' },
    { ref: 'symfony', kind: 'devicon', source: 'symfony', variant: 'original', brand: '#000000', license: 'MIT' },
    { ref: 'tailwindcss', kind: 'devicon', source: 'tailwindcss', variant: 'original', brand: '#06B6D4', license: 'MIT', aliases: ['tailwind'] },
    { ref: 'teamcity', kind: 'simple-icons', source: 'teamcity', brand: '#000000', license: 'CC0-1.0' },
    { ref: 'tensorflow', kind: 'devicon', source: 'tensorflow', variant: 'original', brand: '#FF6F00', license: 'MIT' },
    { ref: 'terraform', kind: 'devicon', source: 'terraform', variant: 'original', brand: '#844FBA', license: 'MIT' },
    { ref: 'timescaledb', kind: 'simple-icons', source: 'timescale', brand: '#FDB515', license: 'CC0-1.0', aliases: ['timescale'] },
    { ref: 'tomcat', kind: 'devicon', source: 'tomcat', variant: 'original', brand: '#F8DC75', license: 'MIT' },
    { ref: 'traefik', kind: 'devicon', source: 'traefikproxy', variant: 'original', brand: '#24A1C1', license: 'MIT' },
    { ref: 'travis', kind: 'devicon', source: 'travis', variant: 'original', brand: '#3EAAAF', license: 'MIT', aliases: ['travis-ci'] },
    { ref: 'trino', kind: 'simple-icons', source: 'trino', brand: '#DD00A1', license: 'CC0-1.0' },
    { ref: 'typescript', kind: 'devicon', source: 'typescript', variant: 'original', brand: '#3178C6', license: 'MIT', aliases: ['ts'] },
    { ref: 'ubuntu', kind: 'devicon', source: 'ubuntu', variant: 'original', brand: '#E95420', license: 'MIT' },
    { ref: 'vagrant', kind: 'devicon', source: 'vagrant', variant: 'original', brand: '#1868F2', license: 'MIT' },
    { ref: 'vault', kind: 'simple-icons', source: 'vault', brand: '#FFEC6E', license: 'CC0-1.0' },
    { ref: 'vercel', kind: 'devicon', source: 'vercel', variant: 'original', brand: '#000000', license: 'MIT' },
    { ref: 'vitejs', kind: 'devicon', source: 'vitejs', variant: 'original', brand: '#646CFF', license: 'MIT', aliases: ['vite'] },
    { ref: 'vuejs', kind: 'devicon', source: 'vuejs', variant: 'original', brand: '#4FC08D', license: 'MIT', aliases: ['vue'] },
    { ref: 'webpack', kind: 'devicon', source: 'webpack', variant: 'original', brand: '#8DD6F9', license: 'MIT' },
    { ref: 'zig', kind: 'simple-icons', source: 'zig', brand: '#F7A41D', license: 'CC0-1.0' },
  ],
  note: 'Full-color logos from Devicon (MIT); monochrome fallbacks from ' +
    'Simple Icons (CC0-1.0). Logos remain trademarks of their owners ' +
    '(nominative use to identify the product a node represents).',
};

export const SI_BASE = SI;
export const DEVICON_BASE = DEVICON;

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