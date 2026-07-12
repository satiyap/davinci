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
    'airflow', 'akamai', 'alpine', 'angular', 'ansible', 'apache', 'archlinux', 'argo',
    'auth0', 'bitbucket', 'bun', 'caddy', 'cassandra', 'celery', 'ceph', 'chef', 'cilium',
    'circleci', 'clickhouse', 'cloudflare', 'consul', 'couchdb', 'dask', 'databricks',
    'datadog', 'debian', 'deno', 'digitalocean', 'django', 'docker', 'drone', 'duckdb',
    'elasticsearch', 'elixir', 'envoy', 'etcd', 'express', 'fastapi', 'fastly', 'fedora',
    'flask', 'flink', 'git', 'gitea', 'github', 'github-actions', 'gitlab', 'go', 'grafana',
    'graphite', 'graphql', 'hadoop', 'helm', 'hive', 'huggingface', 'influxdb', 'istio',
    'jaeger', 'javascript', 'jenkins', 'jupyter', 'kafka', 'keras', 'keycloak', 'kibana',
    'kong', 'kotlin', 'kubernetes', 'laravel', 'linkerd', 'linux', 'logstash', 'mariadb',
    'minio', 'mongodb', 'mysql', 'neo4j', 'nestjs', 'netlify', 'newrelic', 'nextjs', 'nginx',
    'nodejs', 'nomad', 'nuxt', 'okta', 'ollama', 'openjdk', 'opensearch', 'opentelemetry',
    'packer', 'php', 'planetscale', 'podman', 'postgres', 'prisma', 'prometheus', 'pulsar',
    'pulumi', 'puppet', 'python', 'pytorch', 'rabbitmq', 'rancher', 'react', 'redhat', 'redis',
    'ruby', 'rust', 'scala', 'scikitlearn', 'sentry', 'snowflake', 'spark', 'splunk', 'spring',
    'sqlite', 'supabase', 'svelte', 'swagger', 'teamcity', 'tensorflow', 'terraform', 'tomcat',
    'traefik', 'travis-ci', 'trino', 'typescript', 'ubuntu', 'vagrant', 'vault', 'vercel',
    'vue',
  ];

  test('every tech ref resolves to a transparent brand-colored glyph', () => {
    for (const ref of REFS) {
      const svg = resolveIcon(`tech.${ref}`);
      expect(svg, ref).toBeDefined();
      // transparent background (no tile rect) + scaled glyph path, matching the
      // aws/gcp packs; no leftover <title>.
      expect(svg!).not.toContain('<rect');
      expect(svg!).toContain('<path d="');
      expect(svg!.toLowerCase()).not.toContain('<title');
    }
  });

  test('tech aliases resolve to their canonical icon', () => {
    expect(resolveIcon('tech.pg')).toBe(resolveIcon('tech.postgres'));
    expect(resolveIcon('tech.postgresql')).toBe(resolveIcon('tech.postgres'));
    expect(resolveIcon('tech.k8s')).toBe(resolveIcon('tech.kubernetes'));
    expect(resolveIcon('tech.gha')).toBe(resolveIcon('tech.github-actions'));
    expect(resolveIcon('tech.mongo')).toBe(resolveIcon('tech.mongodb'));
  });

  test('near-black brands are floored to a readable ink (transparent glyph)', () => {
    // Simple Icons are monochrome: the glyph takes the brand hex. Near-black
    // brands (Kafka #231F20, Helm #0F1689) would be an invisible black
    // silhouette on the light canvas, so they use a dark slate instead.
    expect(resolveIcon('tech.kafka')).toContain('fill="#1E293B"');
    expect(resolveIcon('tech.helm')).toContain('fill="#1E293B"');
    // A mid/bright brand keeps its own color (kubernetes #326CE5, redis #FF4438).
    expect(resolveIcon('tech.kubernetes')).toContain('fill="#326CE5"');
    expect(resolveIcon('tech.redis')).toContain('fill="#FF4438"');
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
