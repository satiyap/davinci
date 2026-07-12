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

/** Google Cloud icons — official vendor artwork (license-gated). */
export const GCP_MANIFEST: PackManifest = {
  name: 'gcp',
  title: 'Google Cloud (official)',
  status: 'pending-assets',
  sourceUrl: 'https://cloud.google.com/icons',
  sourceVersion: 'latest',
  license: 'vendor-terms',
  licenseUrl: 'https://cloud.google.com/icons',
  icons: [
    { ref: 'compute-engine', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'gke', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'cloud-run', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'cloud-functions', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'app-engine', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'cloud-storage', source: '', brand: '#4285F4', license: 'vendor-terms', aliases: ['gcs'] },
    { ref: 'cloud-sql', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'spanner', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'firestore', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'bigtable', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'memorystore', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'bigquery', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'dataflow', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'dataproc', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'pubsub', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'cloud-load-balancing', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'cloud-cdn', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'cloud-dns', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'cloud-armor', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'vpc', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'iam', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'secret-manager', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'kms', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'monitoring', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'logging', source: '', brand: '#4285F4', license: 'vendor-terms' },
    { ref: 'vertex-ai', source: '', brand: '#4285F4', license: 'vendor-terms' },
  ],
  note: 'Pending the official Google Cloud icon set.',
};

/** Azure architecture icons — official vendor artwork (license-gated). */
export const AZURE_MANIFEST: PackManifest = {
  name: 'azure',
  title: 'Azure (official)',
  status: 'pending-assets',
  sourceUrl: 'https://learn.microsoft.com/en-us/azure/architecture/icons/',
  sourceVersion: 'latest',
  license: 'vendor-terms',
  licenseUrl: 'https://learn.microsoft.com/en-us/azure/architecture/icons/',
  icons: [
    { ref: 'aks', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'app-service', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'functions', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'container-apps', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'vm', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'virtual-network', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'application-gateway', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'front-door', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'load-balancer', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'api-management', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'cosmos-db', source: '', brand: '#0078D4', license: 'vendor-terms', aliases: ['cosmos'] },
    { ref: 'sql-database', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'storage-account', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'blob-storage', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'service-bus', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'event-hubs', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'event-grid', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'key-vault', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'entra-id', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'monitor', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'cache-for-redis', source: '', brand: '#0078D4', license: 'vendor-terms' },
    { ref: 'openai', source: '', brand: '#0078D4', license: 'vendor-terms' },
  ],
  note: 'Pending the official Azure architecture icon set.',
};

export const ALL_MANIFESTS: PackManifest[] = [
  TECH_MANIFEST, AWS_MANIFEST, GCP_MANIFEST, AZURE_MANIFEST,
];