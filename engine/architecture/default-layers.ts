/**
 * Kind-derived default layers (Hotfix 14 W1).
 *
 * `layers auto` maps every architecture node kind to a built-in tier layer, so
 * a diagram gets tinted nodes and a legend with zero `layerstyle` config. The
 * taxonomy + styles here are the single source of truth; `resolveLayer` is the
 * one choke point every consumer (renderer stroke, legend, band membership,
 * icon chips) goes through to answer "what layer is this node in?".
 *
 * `node` and icon nodes (`ArchNode.icon` set) get NO default layer — a generic
 * box carries no tier, and an icon's identity is its artwork (concept C1).
 */
import type { ArchNode, ArchNodeKind, ArchitectureModel, LayerStyle, Theme } from '../types';
import { getTheme } from '../themes';

/** Node kind → default layer name. `node`/icon nodes are intentionally absent. */
export const DEFAULT_LAYER_OF_KIND: Partial<Record<ArchNodeKind, string>> = {
  person: 'clients', actor: 'clients', app: 'clients',
  service: 'services', gateway: 'services', function: 'services',
  database: 'data', cache: 'data', storage: 'data',
  queue: 'messaging',
  external: 'external',
};

/** Built-in style per default layer. `label` is the legend/stripe display. */
export const DEFAULT_LAYER_STYLES: Record<string, LayerStyle> = {
  clients:   { label: 'Clients',   primary: '#B45309', background: '#FEF3C7' },
  services:  { label: 'Services',  primary: '#1D4ED8', background: '#DBEAFE' },
  data:      { label: 'Data',      primary: '#15803D', background: '#DCFCE7' },
  messaging: { label: 'Messaging', primary: '#7E22CE', background: '#F3E8FF' },
  external:  { label: 'External',  primary: '#525252', background: '#F5F5F5' },
};

/** Fixed taxonomy order for legend/stripe ordering of default layers. */
export const DEFAULT_LAYER_ORDER: string[] = ['clients', 'services', 'data', 'messaging', 'external'];

/**
 * Palette cycle for unified `layer` declarations (Hotfix 15 W1). A new-form
 * `layer` line that ends parsing with members but NO style (no inline colors,
 * no `layerstyle`, not a `layers auto` default) draws its `{ primary,
 * background }` from this cycle, assigned by declaration order and wrapping.
 * Pinned as data — do not reorder (declaration-stable coloring depends on it).
 */
export const LAYER_PALETTE: { primary: string; background: string }[] = [
  { primary: '#1D4ED8', background: '#DBEAFE' },
  { primary: '#15803D', background: '#DCFCE7' },
  { primary: '#B45309', background: '#FEF3C7' },
  { primary: '#7E22CE', background: '#F3E8FF' },
  { primary: '#0F766E', background: '#CCFBF1' },
  { primary: '#BE123C', background: '#FFE4E6' },
  { primary: '#4338CA', background: '#E0E7FF' },
  { primary: '#525252', background: '#F5F5F5' },
];

/** Built-in fallback layer palette for architecture diagrams whose theme has
 *  no `layers` slot (moved here from layout.ts as the single source; Hotfix 15
 *  W1 needs it at parse-finalize to gate palette assignment). Deterministic;
 *  arbitrary names get a generic slate style. */
export const FALLBACK_LAYERS: Record<string, LayerStyle> = {
  edge: { primary: '#0284C7', background: '#E0F2FE', label: 'Edge' },
  data: { primary: '#16A34A', background: '#DCFCE7', label: 'Data' },
  app: { primary: '#6366F1', background: '#E0E7FF', label: 'App' },
  service: { primary: '#6366F1', background: '#E0E7FF', label: 'Service' },
  infra: { primary: '#64748B', background: '#F1F5F9', label: 'Infrastructure' },
  external: { primary: '#94A3B8', background: '#F8FAFC', label: 'External' },
};

/**
 * The full layer-style merge a diagram resolves against: FALLBACK ⊕ default
 * layers (only under `layers auto`) ⊕ theme layers ⊕ the DSL's `layerStyles`.
 * The single source of truth shared by `resolveLayerStyle`, the legend, and
 * the palette-assignment gate below.
 */
export function mergedLayerStyles(model: ArchitectureModel): Record<string, LayerStyle> {
  const theme = getTheme(model.themeName ?? 'default');
  const base: Record<string, LayerStyle> = {
    ...FALLBACK_LAYERS,
    ...(model.autoLayers ? mergedDefaultLayerStyles(theme) : {}),
    ...(theme.layers ?? {}),
  };
  // Per-key merge for the DSL layer of styles: a label-only inline declaration
  // (`layer x "Label": …`) carries empty color strings — those must NOT clobber
  // an underlying fallback/theme color, only the label rides on top. Explicit
  // colors still win. (Byte-stable: pre-Hotfix-15 entries always had colors.)
  const out: Record<string, LayerStyle> = { ...base };
  for (const [name, ls] of Object.entries(model.layerStyles ?? {})) {
    const prev = out[name];
    out[name] = {
      primary: ls.primary || prev?.primary || '',
      background: ls.background || prev?.background || '',
      activationStroke: ls.activationStroke ?? prev?.activationStroke,
      label: ls.label ?? prev?.label,
    };
  }
  return out;
}

/**
 * Palette assignment (Hotfix 15 W1, parse-finalize). A layer that ends parsing
 * with members but NO resolvable style — not in FALLBACK, not a `layers auto`
 * default, not a theme layer, not an explicit `layerstyle`/inline style — draws
 * its colors from `LAYER_PALETTE` by declaration order, wrapping. Assigned into
 * `model.layerStyles` so downstream (legend, chips, stripes) sees a normal
 * entry. Byte-stable: only touches names that previously had no style at all.
 */
export function assignPaletteColors(model: ArchitectureModel): void {
  if (!model.participantLayers?.size) return;
  const styled = mergedLayerStyles(model);
  // Declaration order of layer names, first-seen.
  const seen = new Set<string>();
  const order: string[] = [];
  const members = new Set<string>();
  for (const name of model.participantLayers.values()) {
    members.add(name);
    if (!seen.has(name)) { seen.add(name); order.push(name); }
  }
  let idx = 0;
  for (const name of order) {
    const cur = styled[name];
    // Already fully styled (fallback/theme/default/explicit colors)? Leave it.
    if (cur && cur.primary && cur.background) continue;
    // Otherwise the layer has no usable colors — either no entry at all, or a
    // label-only inline declaration (`layer x "Label": …`). Assign the next
    // palette slot, preserving any existing label.
    const pal = LAYER_PALETTE[idx % LAYER_PALETTE.length]!;
    idx++;
    if (!model.layerStyles) model.layerStyles = {};
    const prevLabel = model.layerStyles[name]?.label ?? cur?.label;
    model.layerStyles[name] = { primary: pal.primary, background: pal.background, label: prevLabel };
  }
}

/**
 * The merged default-layer styles for a theme: `DEFAULT_LAYER_STYLES` with the
 * theme's `archDefaultLayers` overriding per-key. Callers layer explicit
 * `layerstyle` DSL overrides on top of this.
 */
export function mergedDefaultLayerStyles(theme?: Theme): Record<string, LayerStyle> {
  if (!theme?.archDefaultLayers) return DEFAULT_LAYER_STYLES;
  const out: Record<string, LayerStyle> = { ...DEFAULT_LAYER_STYLES };
  for (const [k, v] of Object.entries(theme.archDefaultLayers)) {
    out[k] = { ...out[k], ...v };
  }
  return out;
}

/**
 * The single choke point for a node's layer name.
 *
 * Precedence: explicit `layer` assignment (`participantLayers`) → if
 * `autoLayers` is set and the node is NOT an icon node,
 * `DEFAULT_LAYER_OF_KIND[node.kind]` → undefined.
 */
export function resolveLayer(node: ArchNode, model: ArchitectureModel): string | undefined {
  const explicit = model.participantLayers?.get(node.id);
  if (explicit) return explicit;
  if (model.autoLayers && !node.icon) return DEFAULT_LAYER_OF_KIND[node.kind];
  return undefined;
}

/** True when a node's layer comes from an explicit `layer` assignment (not a
 *  kind-derived default). W3 icon chips apply only to explicit layers. */
export function hasExplicitLayer(node: ArchNode, model: ArchitectureModel): boolean {
  return !!model.participantLayers?.get(node.id);
}
