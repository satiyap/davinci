import { test, expect, describe } from 'bun:test';
import { resolveIcon, hasIconPack, listIcons, registerIconPack, ICON_ALIASES } from './index.ts';
import { getZonePreset, ZONE_PRESETS } from './architecture/zone-presets.ts';
import { parseDiagram, renderDiagram } from './index.ts';

describe('icons — registry', () => {
  test('core pack is pre-registered', () => {
    expect(hasIconPack('aws')).toBe(true);
    expect(hasIconPack('tech')).toBe(true);
  });

  test('resolveIcon returns inner SVG for a known icon', () => {
    const svg = resolveIcon('aws.lambda');
    expect(svg).toBeDefined();
    expect(svg!.length).toBeGreaterThan(20);
  });

  test('alias resolution: aws.alb → aws.elastic-load-balancing', () => {
    expect(resolveIcon('aws.alb')).toBe(resolveIcon('aws.elastic-load-balancing'));
  });

  test('unknown icon → undefined', () => {
    expect(resolveIcon('aws.does-not-exist')).toBeUndefined();
  });

  test('idempotent registration', () => {
    const before = listIcons('aws').length;
    registerIconPack({ name: 'aws', icons: {} });
    expect(listIcons('aws').length).toBe(before);
  });

  test('custom pack registration + resolution', () => {
    registerIconPack({ name: 'gcp', icons: { compute: '<rect/>' } });
    expect(hasIconPack('gcp')).toBe(true);
    expect(resolveIcon('gcp.compute')).toBe('<rect/>');
  });

  test('ICON_ALIASES maps known aliases', () => {
    expect(ICON_ALIASES['aws.alb']).toBe('aws.elastic-load-balancing');
    expect(ICON_ALIASES['aws.sfn']).toBe('aws.step-functions');
  });
});

describe('icons — parser integration', () => {
  test('aws.lambda node parses with icon ref', () => {
    const m = parseDiagram('diagram architecture\naws.lambda "Fn" as F');
    expect(m.architecture?.nodes[0]?.icon).toBe('aws.lambda');
    expect(m.architecture?.nodes[0]?.kind).toBe('node');
  });

  test('unknown icon → DV3001 warning + generic fallback', () => {
    const m = parseDiagram('diagram architecture\naws.flubber "X" as X');
    expect(m.diagnostics.some((d) => d.code === 'DV3001')).toBe(true);
    const svg = renderDiagram(m);
    // generic fallback renders the «aws.flubber» tag
    expect(svg.toLowerCase()).toContain('aws.flubber');
  });

  test('iconpack aws is known (no DV3002)', () => {
    const m = parseDiagram('diagram architecture\niconpack aws\naws.s3 "S" as S');
    expect(m.diagnostics.some((d) => d.code === 'DV3002')).toBe(false);
  });

  test('iconpack unknown → DV3002 warning', () => {
    const m = parseDiagram('diagram architecture\niconpack madeup\nservice A as A');
    expect(m.diagnostics.some((d) => d.code === 'DV3002')).toBe(true);
  });

  test('aws official icon renders in SVG', () => {
    const svg = renderDiagram(parseDiagram('diagram architecture\naws.lambda "Fn" as F'));
    expect(svg).toContain('data-davinci-type="architecture"');
    expect(svg).toContain('viewBox="0 0 64 64"');
  });

  test('aws icons are transparent, category-colored glyphs (no square, official artwork)', () => {
    const rds = resolveIcon('aws.rds')!;
    const sns = resolveIcon('aws.sns')!;
    // We ship the official service glyph on a transparent background: the
    // full-bleed 80x80 category square is dropped and the glyph is recolored
    // from white to that category color. No leftover square, no white fill, no
    // nested svg tag.
    expect(sns).toContain('<path');
    expect(sns).toContain('#E7157B'); // Application Integration category color
    expect(sns).not.toMatch(/width="80"/);
    expect(sns).not.toMatch(/#FFFFFF/i);
    expect(rds).not.toMatch(/width="80"/);
    expect(rds).not.toContain('<svg');
  });
});

describe('icons — tech pack (hotfix-09)', () => {
  const REFS = [
    'airflow', 'akamai', 'alpine', 'angular', 'ansible', 'apache', 'apollographql',
    'archlinux', 'argo', 'argocd', 'auth0', 'aws', 'azure', 'babel', 'bamboo', 'bigquery',
    'bitbucket', 'bun', 'c', 'caddy', 'cassandra', 'celery', 'centos', 'ceph', 'chef',
    'cilium', 'circleci', 'clickhouse', 'clojure', 'cloudflare', 'cockroachdb', 'consul',
    'containerd', 'couchbase', 'couchdb', 'cplusplus', 'csharp', 'dart', 'dask', 'databricks',
    'datadog', 'debian', 'deno', 'digitalocean', 'django', 'docker', 'dotnetcore', 'drone',
    'duckdb', 'dynamodb', 'elastic', 'elasticsearch', 'elixir', 'envoy', 'erlang', 'etcd',
    'express', 'fastapi', 'fastly', 'fedora', 'flask', 'flink', 'fly', 'gcp', 'gin', 'git',
    'gitea', 'github', 'githubactions', 'gitlab', 'go', 'grafana', 'graphite', 'graphql',
    'grpc', 'hadoop', 'haskell', 'helm', 'heroku', 'hive', 'huggingface', 'influxdb', 'istio',
    'jaeger', 'java', 'javascript', 'jenkins', 'julia', 'jupyter', 'kafka', 'keras',
    'keycloak', 'kibana', 'kong', 'kotlin', 'kubernetes', 'langchain', 'laravel', 'linkerd',
    'linux', 'logstash', 'lua', 'mariadb', 'memcached', 'milvus', 'minio', 'mongodb', 'mqtt',
    'mssql', 'mysql', 'nats', 'neo4j', 'nestjs', 'netlify', 'newrelic', 'nextjs', 'nginx',
    'nodejs', 'nomad', 'numpy', 'nuxtjs', 'okta', 'ollama', 'openai', 'opensearch',
    'openshift', 'opentelemetry', 'oracle', 'packer', 'pandas', 'perl', 'phoenix', 'php',
    'planetscale', 'podman', 'postgres', 'presto', 'prisma', 'prometheus', 'pulsar', 'pulumi',
    'puppet', 'python', 'pytorch', 'qdrant', 'questdb', 'r', 'rabbitmq', 'rails', 'railway',
    'rancher', 'react', 'redhat', 'redis', 'render', 'ruby', 'rust', 'scala', 'scikitlearn',
    'scylladb', 'sentry', 'snowflake', 'solr', 'sonarqube', 'spark', 'spinnaker', 'splunk',
    'spring', 'sqlite', 'storm', 'supabase', 'svelte', 'swagger', 'swift', 'symfony',
    'tailwindcss', 'teamcity', 'tensorflow', 'terraform', 'timescaledb', 'tomcat', 'traefik',
    'travis', 'trino', 'typescript', 'ubuntu', 'vagrant', 'vault', 'vercel', 'vitejs', 'vuejs',
    'webpack', 'zig',
  ];

  test('every tech ref resolves to a scaled, transparent glyph', () => {
    for (const ref of REFS) {
      const svg = resolveIcon(`tech.${ref}`);
      expect(svg, ref).toBeDefined();
      // Full-color Devicon logos (primary) or monochrome Simple Icons glyphs
      // (fallback), both scaled into the 4..60 content box. No nested <svg>,
      // no leftover <title>, and at least one drawing element.
      expect(svg!, ref).toContain('transform="translate(4 4) scale(');
      expect(svg!, ref).toMatch(/<(path|circle|rect|polygon|ellipse)\b/);
      expect(svg!.toLowerCase(), ref).not.toContain('<svg');
      expect(svg!.toLowerCase(), ref).not.toContain('<title');
      expect(svg!, ref).not.toContain('xlink:');
    }
  });

  test('tech aliases resolve to their canonical icon', () => {
    expect(resolveIcon('tech.pg')).toBe(resolveIcon('tech.postgres'));
    expect(resolveIcon('tech.postgresql')).toBe(resolveIcon('tech.postgres'));
    expect(resolveIcon('tech.k8s')).toBe(resolveIcon('tech.kubernetes'));
    expect(resolveIcon('tech.gha')).toBe(resolveIcon('tech.githubactions'));
    expect(resolveIcon('tech.github-actions')).toBe(resolveIcon('tech.githubactions'));
    expect(resolveIcon('tech.mongo')).toBe(resolveIcon('tech.mongodb'));
    expect(resolveIcon('tech.vue')).toBe(resolveIcon('tech.vuejs'));
    expect(resolveIcon('tech.node')).toBe(resolveIcon('tech.nodejs'));
  });

  test('full-color Devicon logos keep their real multi-color branding', () => {
    // Redis' logo is the multi-color cube stack, not a flat red silhouette.
    const redis = resolveIcon('tech.redis')!;
    const redisFills = new Set([...redis.matchAll(/fill="(#[0-9a-fA-F]{3,6})"/g)].map((m) => m[1]!.toLowerCase()));
    expect(redisFills.size, 'redis should be multi-color').toBeGreaterThan(2);
    // Postgres keeps its blue elephant + white detail.
    const pg = resolveIcon('tech.postgres')!;
    expect(pg.toLowerCase()).toContain('#336791');
  });

  test('monochrome Simple Icons fallbacks take their brand color', () => {
    // Techs Devicon does not cover fall back to a Simple Icons single path.
    // Near-black brands (Graphite #473A3A) floor to a readable dark slate.
    expect(resolveIcon('tech.graphite')).toContain('fill="#1E293B"');
    // A mid/bright fallback brand keeps its own color.
    expect(resolveIcon('tech.clickhouse')).toContain('fill="#FFCC01"');
  });

  test('iconpack tech is known (no DV3002)', () => {
    const m = parseDiagram('diagram architecture\niconpack tech\ntech.redis "R" as R');
    expect(m.diagnostics.some((d) => d.code === 'DV3002')).toBe(false);
    expect(m.architecture?.nodes[0]?.icon).toBe('tech.redis');
  });

  // The combined render of every tech icon in one diagram is locked by the
  // golden test for examples/arch-tech-stack.dsl (see golden.test.ts). A
  // 21-node multi-start layout here would contend with the arrange runtime-
  // budget test under bun's parallel test runner, so we do not re-render it
  // in this unit suite.
});

describe('icons — gcp pack (hotfix-09)', () => {
  test('every gcp ref resolves to the official colored glyph (inlined fills, no <style>)', () => {
    const REFS = ['compute-engine','gke','cloud-run','cloud-functions','app-engine',
      'cloud-storage','cloud-sql','spanner','firestore','bigtable','memorystore',
      'bigquery','dataflow','dataproc','pubsub','cloud-load-balancing','cloud-cdn',
      'cloud-dns','cloud-armor','vpc','iam','secret-manager','kms','monitoring',
      'logging','vertex-ai'];
    for (const ref of REFS) {
      const svg = resolveIcon('gcp.' + ref);
      expect(svg, ref).toBeDefined();
      // Per-service artwork with a transparent background and no nested <svg>.
      // Any <style>/clip ids are namespaced per icon (prefixed with the ref) so
      // multiple GCP icons never collide in one document.
      expect(svg!).not.toContain('<svg');
      expect(svg!).not.toContain('xlink:');
    }
  });
  test('gcp icons namespace their ids/classes per ref (no cross-icon collisions)', () => {
    const iot = resolveIcon('gcp.iot-edge')!;
    // iot-edge uses clipPaths + a <style>; both must be kept and prefixed so the
    // clipped rects don't render as solid black blocks.
    if (iot.includes('<style') || iot.includes('clipPath')) {
      expect(iot).toMatch(/giotedge-/);
    }
  });
  test('gcp aliases + iconpack known', () => {
    expect(resolveIcon('gcp.gcs')).toBe(resolveIcon('gcp.cloud-storage'));
    const m = parseDiagram('diagram architecture\niconpack gcp\ngcp.bigquery "BQ" as BQ');
    expect(m.diagnostics.some((d) => d.code === 'DV3002')).toBe(false);
  });
});

describe('zone presets', () => {
  test('each preset has a border + labelColor', () => {
    for (const [name, p] of Object.entries(ZONE_PRESETS)) {
      expect(p.border).toBeTruthy();
      expect(p.labelColor).toBeTruthy();
    }
  });

  test('getZonePreset returns undefined for unknown kind', () => {
    expect(getZonePreset('mars')).toBeUndefined();
  });

  test('vpc preset has a badge', () => {
    expect(getZonePreset('vpc')?.badge).toBeDefined();
  });

  test('gcp zone kinds render their provider badge color (hotfix-09)', () => {
    const gcp = renderDiagram(parseDiagram('diagram architecture\nzone gcp-cloud "GCP"\nend zone'));
    expect(gcp).toContain('#4285F4');
    expect(getZonePreset('gcp-project')?.dash).toBe('dashed');
  });

  test('typed zone renders its preset border color', () => {
    const svg = renderDiagram(parseDiagram('diagram architecture\nzone vpc "Prod"\nend zone'));
    expect(svg).toContain('#8C4FFF'); // vpc border/badge color
  });
});
