/**
 * Typed zone presets — Phase 3.
 *
 * Adding a provider is data, not code: each entry maps a zone `kind` to its
 * border color, dash pattern, badge, fill tint, and label color. Rendered by
 * the architecture renderer; unknown kinds fall back to a generic zone
 * (DV2003, handled in the parser).
 *
 * Colors approximate the AWS Architecture Icons guidelines; verify against the
 * current official asset release before shipping (implementation-plan §5.1).
 */
export interface ZonePreset {
  border: string;
  dash?: 'solid' | 'dashed';
  badge?: { fill: string; glyph?: string }; // 24×24 filled square glyph
  fillTint?: string;
  labelColor: string;
  labelItalic?: boolean;
  rx?: number; // corner radius (AWS style is near-square)
}

export const ZONE_PRESETS: Record<string, ZonePreset> = {
  'aws-cloud': {
    border: '#232F3E',
    dash: 'solid',
    badge: { fill: '#232F3E', glyph: 'aws' },
    labelColor: '#232F3E',
    rx: 2,
  },
  region: {
    border: '#00A4A6',
    dash: 'dashed',
    labelColor: '#007D8A',
    labelItalic: true,
    rx: 2,
  },
  az: {
    border: '#00A4A6',
    dash: 'dashed',
    labelColor: '#007D8A',
    labelItalic: true,
    rx: 2,
  },
  vpc: {
    border: '#8C4FFF',
    dash: 'solid',
    badge: { fill: '#8C4FFF', glyph: 'net' },
    labelColor: '#8C4FFF',
    rx: 2,
  },
  'subnet-public': {
    border: '#7AA116',
    dash: 'solid',
    fillTint: '#F5FAEB',
    labelColor: '#537C0A',
    rx: 2,
  },
  'subnet-private': {
    border: '#00A4A6',
    dash: 'solid',
    fillTint: '#EBF7F8',
    labelColor: '#00707D',
    rx: 2,
  },
  'security-group': {
    border: '#DD3522',
    dash: 'dashed',
    labelColor: '#DD3522',
    rx: 2,
  },
  asg: {
    border: '#ED7100',
    dash: 'dashed',
    labelColor: '#ED7100',
    rx: 2,
  },
  account: {
    border: '#CD2264',
    dash: 'solid',
    labelColor: '#CD2264',
    rx: 2,
  },
  // Google Cloud zone kinds (hotfix-09).
  'gcp-cloud': {
    border: '#4285F4',
    dash: 'solid',
    badge: { fill: '#4285F4', glyph: 'gcp' },
    labelColor: '#174EA6',
    rx: 2,
  },
  'gcp-project': {
    border: '#4285F4',
    dash: 'dashed',
    labelColor: '#174EA6',
    labelItalic: true,
    rx: 2,
  },
  // Azure zone kinds (hotfix-09).
  'azure-cloud': {
    border: '#0078D4',
    dash: 'solid',
    badge: { fill: '#0078D4', glyph: 'az' },
    labelColor: '#003F88',
    rx: 2,
  },
  'resource-group': {
    border: '#0078D4',
    dash: 'dashed',
    labelColor: '#003F88',
    labelItalic: true,
    rx: 2,
  },
};

export function getZonePreset(kind?: string): ZonePreset | undefined {
  return kind ? ZONE_PRESETS[kind.toLowerCase()] : undefined;
}