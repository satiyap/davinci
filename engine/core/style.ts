/**
 * Shared visual style tokens (Hotfix 02).
 *
 * The single source of truth for the colors, weights, and marker geometry that
 * the workflow and architecture renderers share. Values are taken verbatim from
 * the approved design mockup (docs/images/dsl-proposal-mockup.html); do not
 * fork local copies in a renderer — import from here so the two front-ends can
 * never drift again.
 *
 * Sequence diagrams keep their own theme-driven title/label styling and are not
 * restyled by this module beyond markers they already share.
 */

import { FONT_FAMILY } from './text';

/** Orthogonal edge stroke (workflow + architecture). */
export const EDGE_STROKE = { color: '#475569', width: 1.5 } as const;

/** Edge label text (protocol/branch labels). Halo rect uses the theme bg. */
export const EDGE_LABEL = { size: 11, weight: 500, fill: '#64748B' } as const;

/** Node display name. */
export const NODE_NAME = { size: 13, weight: 600, fill: '#1E293B' } as const;

/** Stereotype / status tag («SERVICE», WAIT, …). Neutral gray by default. */
export const STEREO_TAG = {
  size: 8.5,
  weight: 600,
  letterSpacing: 1.1,
  fill: '#94A3B8',
} as const;

/** Diagram title (workflow + architecture only; sequence keeps its theme title). */
export const TITLE = { size: 15, weight: 700, fill: '#0F172A' } as const;

/** Zone label (architecture). Color is derived from the zone fill (see zoneColors). */
export const ZONE_LABEL = { size: 11.5, weight: 700 } as const;

/** Legend chip + text (architecture). */
export const LEGEND = {
  chip: 14,
  chipRx: 3,
  textSize: 11,
  textFill: '#334155',
  headingSize: 11,
  headingWeight: 600,
  headingFill: '#64748B',
} as const;

/**
 * Filled arrowhead marker geometry (mockup: 7×7, viewBox 0 0 10 10, refX 8.5,
 * path M0,0 L10,5 L0,10 z). Returns the full <marker> element.
 */
export function filledArrowMarker(id: string, color: string = EDGE_STROKE.color, reverse = false): string {
  const path = reverse ? 'M10,0 L0,5 L10,10 z' : 'M0,0 L10,5 L0,10 z';
  const refX = reverse ? 1.5 : 8.5;
  return `<marker id="${id}" markerWidth="7" markerHeight="7" viewBox="0 0 10 10" refX="${refX}" refY="5" orient="auto"><path d="${path}" fill="${color}"/></marker>`;
}

/**
 * Emphasis arrowhead (Hotfix 14 W4, `=>`): the filled head scaled ×1.25
 * (markerWidth/Height 8.75 vs 7) in the darker emphasis color, so a heavy hot
 * path lands a proportionally heavier head.
 */
export function emphasisArrowMarker(id: string, color: string = EDGE_STROKE.color, reverse = false): string {
  const path = reverse ? 'M10,0 L0,5 L10,10 z' : 'M0,0 L10,5 L0,10 z';
  const refX = reverse ? 1.5 : 8.5;
  return `<marker id="${id}" markerWidth="8.75" markerHeight="8.75" viewBox="0 0 10 10" refX="${refX}" refY="5" orient="auto"><path d="${path}" fill="${color}"/></marker>`;
}

/** Open "cross"/rejected marker (kept small to match the filled marker box). */
export function crossArrowMarker(id: string, color: string = EDGE_STROKE.color): string {
  return `<marker id="${id}" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto"><path d="M1,1 L9,9 M1,9 L9,1" stroke="${color}" stroke-width="1.5" fill="none"/></marker>`;
}

/**
 * Hand-drawn wobble filter (casual theme). Deterministic feTurbulence +
 * feDisplacementMap — a fixed seed keeps golden renders byte-identical
 * (NEVER Math.random). Referenced by many elements, so it uses the default
 * objectBoundingBox filter units with a small -5%/110% region expansion.
 */
/**
 * Open "V" arrowhead marker (casual theme): two strokes meeting at the tip,
 * no fill. Mirrors filledArrowMarker's box/refX conventions so line endpoints
 * land the same, including the reverse variant.
 */
export function openArrowMarker(id: string, color: string = EDGE_STROKE.color, reverse = false): string {
  const path = reverse ? 'M 9 1 L 1 5 L 9 9' : 'M 1 1 L 9 5 L 1 9';
  const refX = reverse ? 1.5 : 8.5;
  return `<marker id="${id}" markerWidth="7" markerHeight="7" viewBox="0 0 10 10" refX="${refX}" refY="5" orient="auto"><path d="${path}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker>`;
}

/**
 * Substitute the theme font stack into an assembled SVG. Falsy fontFamily is a
 * no-op. Uses split/join (not regex) because FONT_FAMILY holds commas/quotes.
 */
export function applyThemeFont(svg: string, fontFamily?: string): string {
  if (!fontFamily) return svg;
  return svg.split(`font-family="${FONT_FAMILY}"`).join(`font-family="${fontFamily}"`);
}

/**
 * Zone border + label colors derived from the zone fill (Hotfix 02 S3.3,
 * supersedes Hotfix 01 H6.1). A lookup table covers the common mockup tints;
 * arbitrary #colors fall back to an HSL formula (border → light, label → dark).
 * Typed AWS zones use zone-presets.ts instead and never reach here.
 */
const ZONE_TINTS: Record<string, { border: string; label: string }> = {
  '#E0F2FE': { border: '#7DD3FC', label: '#0369A1' },
  '#F0FDF4': { border: '#86EFAC', label: '#15803D' },
  '#DCFCE7': { border: '#86EFAC', label: '#15803D' },
  '#F5F3FF': { border: '#C4B5FD', label: '#6D28D9' },
  '#FEF9C3': { border: '#FDE047', label: '#A16207' },
};

const ZONE_DEFAULT = { fill: '#F8FAFC', border: '#CBD5E1', label: '#475569' } as const;

export function zoneColors(fill: string | undefined): { fill: string; border: string; label: string } {
  if (!fill) return { ...ZONE_DEFAULT };
  const key = fill.trim().toUpperCase();
  const hit = ZONE_TINTS[key];
  if (hit) return { fill, border: hit.border, label: hit.label };
  const hsl = hexToHsl(fill);
  if (!hsl) return { fill, border: ZONE_DEFAULT.border, label: ZONE_DEFAULT.label };
  const [h, s, l] = hsl;
  void l;
  const border = hslToHex(h, s, 70);
  const label = hslToHex(h, Math.min(100, s * 1.5), 30);
  return { fill, border, label };
}

/** #rrggbb → [h(0-360), s(0-100), l(0-100)] or null for non-hex. */
function hexToHsl(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return null;
  const n = m[1]!;
  const r = parseInt(n.slice(0, 2), 16) / 255;
  const g = parseInt(n.slice(2, 4), 16) / 255;
  const b = parseInt(n.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s * 100, l * 100];
}

/** [h,s,l] → #rrggbb. */
function hslToHex(h: number, s: number, l: number): string {
  s /= 100; l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const to = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}
