import { test, expect, describe } from 'bun:test';
import { resolveIcon, hasIconPack, listIcons, registerIconPack, ICON_ALIASES } from './index.ts';
import { getZonePreset, ZONE_PRESETS } from './architecture/zone-presets.ts';
import { parseDiagram, renderDiagram } from './index.ts';

describe('icons — registry', () => {
  test('core pack is pre-registered', () => {
    expect(hasIconPack('aws')).toBe(true);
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

  test('aws-core icon renders in SVG', () => {
    const svg = renderDiagram(parseDiagram('diagram architecture\naws.lambda "Fn" as F'));
    expect(svg).toContain('data-davinci-type="architecture"');
    expect(svg).toContain('viewBox="0 0 64 64"');
  });

  test('aws-core uses symbolic vector glyphs, not abbreviation placeholders', () => {
    const rds = resolveIcon('aws.rds')!;
    const ec2 = resolveIcon('aws.ec2')!;
    expect(rds).toContain('<ellipse');
    expect(ec2).toContain('<path');
    expect(rds).not.toContain('>RDS<');
    expect(ec2).not.toContain('>EC2<');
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

  test('typed zone renders its preset border color', () => {
    const svg = renderDiagram(parseDiagram('diagram architecture\nzone vpc "Prod"\nend zone'));
    expect(svg).toContain('#8C4FFF'); // vpc border/badge color
  });
});
