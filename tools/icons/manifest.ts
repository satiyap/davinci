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

/** AWS Architecture Icons — official vendor artwork (Q1 2025 asset package).
 *  Generated from the official AWS Asset Package (license: vendor terms — use
 *  permitted for architecture diagrams). The build script fetches the pinned zip,
 *  extracts each Arch_*_64 service icon and embeds it scaled to the 64×64 tile. */
export const AWS_MANIFEST: PackManifest = {
  name: 'aws',
  title: 'AWS (official)',
  status: 'ready',
  sourceUrl: 'https://d1.awsstatic.com/webteam/architecture-icons/q1-2025/Asset-Package_02072025.dee42cd0a6eaacc3da1ad9519579357fb546f803.zip',
  sourceVersion: 'Asset-Package_02072025 (Q1 2025)',
  license: 'vendor-terms',
  licenseUrl: 'https://aws.amazon.com/architecture/icons/',
  icons: [
    // core 44 (replace the hand-drawn aws-core set)
    { ref: 'lambda', source: 'Arch_AWS-Lambda_64', brand: '#ED7100', license: 'vendor-terms' },
    { ref: 's3', source: 'Arch_Amazon-Simple-Storage-Service_64', brand: '#7AA116', license: 'vendor-terms' },
    { ref: 'ec2', source: 'Arch_Amazon-EC2_64', brand: '#ED7100', license: 'vendor-terms' },
    { ref: 'ecs', source: 'Arch_Amazon-Elastic-Container-Service_64', brand: '#ED7100', license: 'vendor-terms' },
    { ref: 'eks', source: 'Arch_Amazon-Elastic-Kubernetes-Service_64', brand: '#ED7100', license: 'vendor-terms' },
    { ref: 'fargate', source: 'Arch_AWS-Fargate_64', brand: '#ED7100', license: 'vendor-terms' },
    { ref: 'rds', source: 'Arch_Amazon-RDS_64', brand: '#C925D1', license: 'vendor-terms' },
    { ref: 'aurora', source: 'Arch_Amazon-Aurora_64', brand: '#C925D1', license: 'vendor-terms' },
    { ref: 'dynamodb', source: 'Arch_Amazon-DynamoDB_64', brand: '#C925D1', license: 'vendor-terms' },
    { ref: 'elasticache', source: 'Arch_Amazon-ElastiCache_64', brand: '#C925D1', license: 'vendor-terms' },
    { ref: 'sqs', source: 'Arch_Amazon-Simple-Queue-Service_64', brand: '#E7157B', license: 'vendor-terms' },
    { ref: 'sns', source: 'Arch_Amazon-Simple-Notification-Service_64', brand: '#E7157B', license: 'vendor-terms' },
    { ref: 'eventbridge', source: 'Arch_Amazon-EventBridge_64', brand: '#E7157B', license: 'vendor-terms' },
    { ref: 'kinesis', source: 'Arch_Amazon-Kinesis_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'api-gateway', source: 'Arch_Amazon-API-Gateway_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'elastic-load-balancing', source: 'Arch_Elastic-Load-Balancing_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'cloudfront', source: 'Arch_Amazon-CloudFront_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'route-53', source: 'Arch_Amazon-Route-53_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'vpc', source: 'Arch_Amazon-Virtual-Private-Cloud_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'iam', source: 'Arch_AWS-Identity-and-Access-Management_64', brand: '#DD344C', license: 'vendor-terms' },
    { ref: 'cognito', source: 'Arch_Amazon-Cognito_64', brand: '#DD344C', license: 'vendor-terms' },
    { ref: 'secrets-manager', source: 'Arch_AWS-Secrets-Manager_64', brand: '#DD344C', license: 'vendor-terms' },
    { ref: 'kms', source: 'Arch_AWS-Key-Management-Service_64', brand: '#DD344C', license: 'vendor-terms' },
    { ref: 'cloudwatch', source: 'Arch_Amazon-CloudWatch_64', brand: '#E7157B', license: 'vendor-terms' },
    { ref: 'x-ray', source: 'Arch_AWS-X-Ray_64', brand: '#E7157B', license: 'vendor-terms' },
    { ref: 'step-functions', source: 'Arch_AWS-Step-Functions_64', brand: '#E7157B', license: 'vendor-terms' },
    { ref: 'glue', source: 'Arch_AWS-Glue_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'athena', source: 'Arch_Amazon-Athena_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'redshift', source: 'Arch_Amazon-Redshift_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'opensearch', source: 'Arch_Amazon-OpenSearch-Service_64', brand: '#C925D1', license: 'vendor-terms' },
    { ref: 'sagemaker', source: 'Arch_Amazon-SageMaker_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'bedrock', source: 'Arch_Amazon-Bedrock_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'ecr', source: 'Arch_Amazon-Elastic-Container-Registry_64', brand: '#ED7100', license: 'vendor-terms' },
    { ref: 'codebuild', source: 'Arch_AWS-CodeBuild_64', brand: '#ED7100', license: 'vendor-terms' },
    { ref: 'codepipeline', source: 'Arch_AWS-CodePipeline_64', brand: '#ED7100', license: 'vendor-terms' },
    { ref: 'amplify', source: 'Arch_AWS-Amplify_64', brand: '#ED7100', license: 'vendor-terms' },
    { ref: 'appsync', source: 'Arch_AWS-AppSync_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'ses', source: 'Arch_Amazon-Simple-Email-Service_64', brand: '#E7157B', license: 'vendor-terms' },
    { ref: 'batch', source: 'Arch_AWS-Batch_64', brand: '#ED7100', license: 'vendor-terms' },
    { ref: 'efs', source: 'Arch_Amazon-EFS_64', brand: '#7AA116', license: 'vendor-terms' },
    { ref: 'fsx', source: 'Arch_Amazon-FSx_64', brand: '#7AA116', license: 'vendor-terms' },
    { ref: 'backup', source: 'Arch_AWS-Backup_64', brand: '#7AA116', license: 'vendor-terms' },
    { ref: 'waf', source: 'Arch_AWS-WAF_64', brand: '#DD344C', license: 'vendor-terms' },
    { ref: 'shield', source: 'Arch_AWS-Shield_64', brand: '#DD344C', license: 'vendor-terms' },
    // 17 of the 21 new additions (msk/nat-gateway/user/users have no Arch_*_64
    // service icon in this release — they stay pending in the contact sheet).
    { ref: 'mq', source: 'Arch_Amazon-MQ_64', brand: '#E7157B', license: 'vendor-terms' },
    { ref: 'neptune', source: 'Arch_Amazon-Neptune_64', brand: '#C925D1', license: 'vendor-terms' },
    { ref: 'documentdb', source: 'Arch_Amazon-DocumentDB_64', brand: '#C925D1', license: 'vendor-terms' },
    { ref: 'timestream', source: 'Arch_Amazon-Timestream_64', brand: '#C925D1', license: 'vendor-terms' },
    { ref: 'emr', source: 'Arch_Amazon-EMR_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'quicksight', source: 'Arch_Amazon-QuickSight_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'cloudformation', source: 'Arch_AWS-CloudFormation_64', brand: '#E7157B', license: 'vendor-terms' },
    { ref: 'cloudtrail', source: 'Arch_AWS-CloudTrail_64', brand: '#E7157B', license: 'vendor-terms' },
    { ref: 'config', source: 'Arch_AWS-Config_64', brand: '#E7157B', license: 'vendor-terms' },
    { ref: 'systems-manager', source: 'Arch_AWS-Systems-Manager_64', brand: '#E7157B', license: 'vendor-terms' },
    { ref: 'app-runner', source: 'Arch_AWS-App-Runner_64', brand: '#ED7100', license: 'vendor-terms' },
    { ref: 'elastic-beanstalk', source: 'Arch_AWS-Elastic-Beanstalk_64', brand: '#ED7100', license: 'vendor-terms' },
    { ref: 'transit-gateway', source: 'Arch_AWS-Transit-Gateway_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'direct-connect', source: 'Arch_AWS-Direct-Connect_64', brand: '#8C4FFF', license: 'vendor-terms' },
    { ref: 'acm', source: 'Arch_AWS-Certificate-Manager_64', brand: '#DD344C', license: 'vendor-terms' },
    { ref: 'guardduty', source: 'Arch_Amazon-GuardDuty_64', brand: '#DD344C', license: 'vendor-terms' },
    { ref: 'organizations', source: 'Arch_AWS-Organizations_64', brand: '#E7157B', license: 'vendor-terms' },
  ],
  note: 'Generated from the official AWS Architecture Icons Asset Package ' +
    '(Q1 2025). The Arch_*_64 service icons are embedded scaled to the 64×64 ' +
    'tile (colored square + white glyph, official artwork). msk, nat-gateway, ' +
    'user and users have no Arch_*_64 service icon in this release and stay ' +
    'pending.',
};

/** Official AWS service icons still missing a clean Arch_*_64 entry in the
 *  pinned release — shown as placeholders in the contact sheet. */
export const AWS_PENDING = ['msk', 'nat-gateway', 'user', 'users'];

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