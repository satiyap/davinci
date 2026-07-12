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
    const m = parseDiagram('diagram architecture\niconpack azure\nservice A as A');
    expect(m.diagnostics.some((d) => d.code === 'DV3002')).toBe(true);
  });

  test('aws official icon renders in SVG', () => {
    const svg = renderDiagram(parseDiagram('diagram architecture\naws.lambda "Fn" as F'));
    expect(svg).toContain('data-davinci-type="architecture"');
    expect(svg).toContain('viewBox="0 0 64 64"');
  });

  test('aws icons are the official Architecture Icons (colored square + white glyph)', () => {
    const rds = resolveIcon('aws.rds')!;
    const sns = resolveIcon('aws.sns')!;
    // official Arch_*_64: full-bleed colored rect + a white glyph path, and no
    // nested svg tag leaks into the inner-SVG tile.
    expect(rds).toContain('<rect');
    expect(rds).toContain('fill="#FFFFFF"');
    expect(rds).not.toContain('<svg');
    expect(sns).toContain('<rect');
    expect(sns).toContain('fill="#FFFFFF"');
    expect(sns).not.toContain('<svg');
  });
});

describe('icons — tech pack (hotfix-09)', () => {
  const REFS = [
    'postgres', 'mysql', 'mongodb', 'redis', 'elasticsearch', 'cassandra',
    'kafka', 'rabbitmq', 'nginx', 'docker', 'kubernetes', 'helm', 'terraform',
    'ansible', 'prometheus', 'grafana', 'jenkins', 'github-actions',
    'vault', 'keycloak', 'clickhouse',
  ];

  test('every tech ref resolves to a themed tile', () => {
    for (const ref of REFS) {
      const svg = resolveIcon(`tech.${ref}`);
      expect(svg, ref).toBeDefined();
      // davinci rounded-square tile + scaled glyph path, no leftover <title>.
      expect(svg!).toContain('<rect x="4" y="4" width="56" height="56" rx="11"');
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

  test('light brand tiles use a dark glyph for legibility', () => {
    // Vault (#FFEC6E) and ClickHouse (#FFCC01) are too light for white text.
    expect(resolveIcon('tech.vault')).toContain('fill="#1E293B"');
    expect(resolveIcon('tech.clickhouse')).toContain('fill="#1E293B"');
    // A dark tile (kubernetes #326CE5) keeps the white glyph.
    expect(resolveIcon('tech.kubernetes')).toContain('fill="#FFFFFF"');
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

  test('gcp/azure zone kinds render their provider badge color (hotfix-09)', () => {
    const gcp = renderDiagram(parseDiagram('diagram architecture\nzone gcp-cloud "GCP"\nend zone'));
    expect(gcp).toContain('#4285F4');
    const azure = renderDiagram(parseDiagram('diagram architecture\nzone azure-cloud "Azure"\nend zone'));
    expect(azure).toContain('#0078D4');
    expect(getZonePreset('gcp-project')?.dash).toBe('dashed');
    expect(getZonePreset('resource-group')?.badge).toBeUndefined();
  });

  test('typed zone renders its preset border color', () => {
    const svg = renderDiagram(parseDiagram('diagram architecture\nzone vpc "Prod"\nend zone'));
    expect(svg).toContain('#8C4FFF'); // vpc border/badge color
  });
});
