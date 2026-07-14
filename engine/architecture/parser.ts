/**
 * Architecture diagram DSL parser — Phase 2.
 *
 * Nestable zones, typed nodes, protocol edges, layers. Same lexical family as
 * sequence/workflow. Layout is edge-driven and recursive (zones as super-nodes).
 */
import type {
  ArchitectureModel,
  ArchZone,
  ArchNode,
  ArchEdge,
  ArchNodeKind,
  WfArrangeHints,
  Diagnostic,
  LayerStyle,
  ElementStyle,
} from '../types';
import { nl, cleanName, resolveColor, parseStyleTokens, parseArrow, parseElementStyle } from '../core/lexer';
import { diag, ErrorCodes, suggestKeyword } from '../core/diagnostics';
import { resolveIcon, hasIconPack } from '../icons/registry';
import { ZONE_PRESETS } from './zone-presets';
import { resolveStages, resolveZoneRef } from './bands';
import { assignPaletteColors, resolveLayer } from './default-layers';

const ARCH_PATTERNS = {
  comment: /^\s*#/,
  empty: /^\s*$/,
  title: /^\s*title\s*:?\s+(.+)$/i,
  direction: /^\s*direction\s+(TD|TB|LR)\s*$/i,
  theme: /^\s*theme\s+(\S+)\s*$/i,
  diagramHeader: /^\s*diagram\s+(\w+)\s*$/i,
  // zone "Label" | zone kind "Label" [as Alias]
  zoneStart: /^\s*zone\s+(?:([a-z][a-z0-9-]*)\s+)?"([^"]+)"\s*(#\S+)?(?:\s+as\s+([A-Za-z_]\w*))?\s*$/i,
  zoneEnd: /^\s*end\s*zone\s*$/i,
  // node kind "Name" as Alias [#fill] [#border]
  node: /^\s*(person|actor|service|app|gateway|database|cache|queue|storage|function|external|node)\s+(.+?)(?:\s+as\s+([A-Za-z_]\w*))?\s*$/i,
  // icon node name must start with a quote or an identifier char so a
  // hyphenated icon name (e.g. tech.github-actions) is not misparsed as a
  // headless `-` edge. Checked before `edge` for the same reason.
  iconNode: /^\s*([a-z][a-z0-9]*)\.([a-z0-9-]+)\s+("[^"]*"|[A-Za-z0-9_].*?)(?:\s+as\s+([A-Za-z_]\w*))?\s*$/i,
  // Arrow token grammar. `<?--?>?>?` covers ->, -->, <->, <-->, >> etc.;
  // `--?x` covers -x/--x; `<?=>` covers => and <=> (Hotfix 14 W4 emphasis).
  // `==>` deliberately does NOT match (two `=`), falling through to DV0001.
  edge: /^\s*(.+?)\s*(--?x|<?=>|<?--?>?>?)\s*(.+?)\s*(?::\s*(.*))?$/,
  // `==>` (or `<==>`, `===>`, …) is a mistyped emphasis arrow — rejected with a
  // DV0001 suggesting `=>`. Checked before `edge` so the lazy edge capture
  // can't swallow the extra `=` into the source name.
  badEmphasis: /^\s*(.+?)\s*<?={2,}>\s*(.+?)\s*(?::\s*.*)?$/,
  layer: /^\s*layer\s+([A-Za-z_]\w*)\s+(.+?)\s*$/i,
  // `layers auto` (Hotfix 14 W1). Matched before the unknown-syntax fallback;
  // the `layer` pattern above requires whitespace after `layer`, so `layers …`
  // never collides with it.
  layersAuto: /^\s*layers\s+auto\s*$/i,
  layers: /^\s*layers\b\s*(.*)$/i,
  layerStyle: /^\s*layerstyle\s+(?:"([^"]+)"\s+as\s+)?([A-Za-z_]\w*)\s+(#[a-fA-F0-9]{3,8})\s+(#[a-fA-F0-9]{3,8})\s*$/i,
  iconpack: /^\s*iconpack\s+(\w+)\s*$/i,
  // arrange hints (shared with workflow)
  arrangeRankSame: /^\s*arrange\s+rank\s+same\s+(.+)$/i,
  arrangeBefore: /^\s*arrange\s+(\S+)\s+before\s+(\S+)\s*$/i,
  arrangeOrder: /^\s*arrange\s+order\s+(.+)$/i,
  arrangeAlign: /^\s*arrange\s+align\s+(.+)$/i,
  // `arrange band <A>, <B>[, …]` (Hotfix 14 W2 — DEPRECATED in Hotfix 15):
  // ≥2 comma-separated layer names forming ordered rank-axis bands. Parses
  // into an equivalent top-level staged sequence + a DV4008 deprecation.
  arrangeBand: /^\s*arrange\s+band\s+(.+)$/i,
  // Staged arrange (Hotfix 15 W2). Scoped forms checked before the top-level
  // ones. `zone:<ref>` ref is a quoted label or a single unquoted token.
  arrangeZoneStaged: /^\s*arrange\s+zone:("[^"]+"|\S+)\s+(start|next|last)\s+(.+)$/i,
  arrangeZoneChain: /^\s*arrange\s+zone:("[^"]+"|\S+)\s+(.+)$/i,
  arrangeStaged: /^\s*arrange\s+(start|next|last)\s+(.+)$/i,
  // `arrange spacing X Y` PINS the gaps and skips the Hotfix 13 W1 spacing
  // race; `arrange spacing auto` (or simply no directive) races the presets
  // and picks by rule conformance.
  arrangeSpacingAuto: /^\s*arrange\s+spacing\s+auto\s*$/i,
  arrangeSpacing: /^\s*arrange\s+spacing\s+(\d+)(?:\s+(\d+))?\s*$/i,
};

const ARCH_KEYWORDS = [
  'zone', 'end', 'person', 'actor', 'service', 'app', 'gateway', 'database', 'cache',
  'queue', 'storage', 'function', 'external', 'node', 'direction', 'theme', 'title',
  'layer', 'layerstyle', 'layers', 'arrange', 'iconpack', 'diagram', 'aws',
];

const MAX_ZONE_DEPTH = 4;

/** A raw staged/scoped arrange directive captured during parsing (Hotfix 15
 *  W2). Resolved into `stagedSequences` at finalize. `marker` distinguishes
 *  the sequence forms: `start`/`next`/`last` staged, `chain` (bare scoped list
 *  = one item per stage), `band` (deprecated alias = one layer per stage). */
interface RawStaged {
  line: number;
  scopeRef?: string;                                  // text after `zone:`; undefined = top level
  marker: 'start' | 'next' | 'last' | 'chain' | 'band';
  items: string[];
}

/** Strip surrounding double quotes from a `zone:` ref token. */
function unquote(s: string): string {
  const t = s.trim();
  return t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1) : t;
}

/** Split a comma-separated arrange item list, trimming and dropping blanks. */
function splitItems(s: string): string[] {
  return s.split(',').map((x) => x.trim()).filter(Boolean);
}

export function parseArchitecture(input: string): ArchitectureModel {
  const lines = input.split('\n');
  const nodes = new Map<string, ArchNode>();
  const nodeOrder: string[] = [];
  const edges: ArchEdge[] = [];
  const zones: ArchZone[] = [];
  const diagnostics: Diagnostic[] = [];
  const hints: WfArrangeHints = { sameRank: [], before: [], order: [], align: [] };
  // Hotfix 15 W2 — raw staged/scoped arrange directives in source order; the
  // sequence rules (start/next/last, implicit-start, DV4001) are applied at
  // finalize once every zone (and its alias) is known.
  const rawStaged: RawStaged[] = [];
  const iconpacks: string[] = [];
  let title: string | undefined;
  let direction: 'LR' | 'TD' = 'LR';
  let themeName: string | undefined;
  let participantLayers: Map<string, string> | undefined;
  let layerStyles: Record<string, LayerStyle> | undefined;
  let autoLayers = false;

  // Zone stack: open zones (innermost last).
  const zoneStack: ArchZone[] = [];
  let zoneCounter = 0;

  const openZoneId = () => (zoneStack.length > 0 ? zoneStack[zoneStack.length - 1]!.id : undefined);

  const getOrCreateNode = (id: string, lineNo: number, implicitKind: ArchNodeKind = 'node'): ArchNode => {
    if (nodes.has(id)) return nodes.get(id)!;
    const n: ArchNode = { id, name: id, kind: implicitKind, zoneId: openZoneId(), lineNumber: lineNo };
    nodes.set(id, n);
    nodeOrder.push(id);
    if (n.zoneId) zones.find((z) => z.id === n.zoneId)?.nodeIds.push(id);
    return n;
  };

  const stripNodeStyle = (rawName: string) => {
    let name = rawName;
    let fill: string | undefined;
    let border: { color?: string; width?: number; dash?: string } | undefined;
    const colorTokens = name.match(/\s+(#\S+|\;\S+)/g);
    if (colorTokens) {
      for (const tok of colorTokens) {
        const t = tok.trim();
        name = name.replace(t, '').trim();
        if (t.startsWith(';') || t.includes(';')) border = parseStyleTokens(t);
        else if (!fill) { const c = resolveColor(t); if (c) fill = c; }
        else border = parseStyleTokens(t);
      }
    }
    return { name, fill, border };
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const lineNumber = i + 1;
    if (ARCH_PATTERNS.comment.test(line) || ARCH_PATTERNS.empty.test(line)) continue;

    let m: RegExpMatchArray | null;
    m = line.match(ARCH_PATTERNS.diagramHeader);
    if (m) continue;
    m = line.match(ARCH_PATTERNS.title);
    if (m) { title = nl((m[1] ?? '').trim()); continue; }
    m = line.match(ARCH_PATTERNS.theme);
    if (m) { themeName = (m[1] ?? '').toLowerCase(); continue; }
    m = line.match(ARCH_PATTERNS.direction);
    if (m) { direction = (/^(TD|TB)$/i.test(m[1] ?? '') ? 'TD' : 'LR') as 'LR' | 'TD'; continue; }

    // arrange hints
    m = line.match(ARCH_PATTERNS.arrangeRankSame);
    if (m) { hints.sameRank.push((m[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean)); continue; }
    m = line.match(ARCH_PATTERNS.arrangeBefore);
    if (m) { hints.before.push([m[1]!, m[2]!]); continue; }
    m = line.match(ARCH_PATTERNS.arrangeOrder);
    if (m) { hints.order.push((m[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean)); continue; }
    m = line.match(ARCH_PATTERNS.arrangeAlign);
    if (m) { hints.align.push((m[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean)); continue; }
    m = line.match(ARCH_PATTERNS.arrangeBand);
    if (m) {
      // Hotfix 15: `arrange band` is a DEPRECATED alias. It parses into a
      // top-level staged sequence (one layer item per stage) and emits DV4008.
      const layers = (m[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      diagnostics.push(diag(lineNumber, ErrorCodes.DV4008, 'warning', 'arrange band is deprecated; use `arrange start <layer>` / `arrange next <layer>`. Auto-migrated.'));
      rawStaged.push({ line: lineNumber, marker: 'band', items: layers });
      continue;
    }
    // Staged/scoped arrange (Hotfix 15 W2). Scoped forms first.
    m = line.match(ARCH_PATTERNS.arrangeZoneStaged);
    if (m) {
      rawStaged.push({ line: lineNumber, scopeRef: unquote(m[1]!), marker: (m[2]!.toLowerCase() as 'start' | 'next' | 'last'), items: splitItems(m[3]!) });
      continue;
    }
    m = line.match(ARCH_PATTERNS.arrangeZoneChain);
    if (m) {
      rawStaged.push({ line: lineNumber, scopeRef: unquote(m[1]!), marker: 'chain', items: splitItems(m[2]!) });
      continue;
    }
    m = line.match(ARCH_PATTERNS.arrangeStaged);
    if (m) {
      rawStaged.push({ line: lineNumber, marker: (m[1]!.toLowerCase() as 'start' | 'next' | 'last'), items: splitItems(m[2]!) });
      continue;
    }
    m = line.match(ARCH_PATTERNS.arrangeSpacingAuto);
    if (m) { hints.rankGap = undefined; hints.nodeGap = undefined; continue; }
    m = line.match(ARCH_PATTERNS.arrangeSpacing);
    if (m) {
      hints.rankGap = parseInt(m[1]!, 10);
      if (m[2]) hints.nodeGap = parseInt(m[2], 10);
      continue;
    }

    m = line.match(ARCH_PATTERNS.iconpack);
    if (m) { iconpacks.push((m[1] ?? '').toLowerCase()); continue; }

    // layers auto (Hotfix 14 W1) — matched before the `layer` block and the
    // unknown-syntax fallback. Any other `layers` argument → DV0001.
    m = line.match(ARCH_PATTERNS.layersAuto);
    if (m) { autoLayers = true; continue; }
    m = line.match(ARCH_PATTERNS.layers);
    if (m) {
      diagnostics.push(diag(lineNumber, ErrorCodes.DV0001, 'error', `Unknown syntax: "${line.trim()}"`, 'did you mean "layers auto"?'));
      continue;
    }

    // layer (unified Hotfix 15 W1: name, optional "label", optional color
    // pair, optional `:`, id list. Legacy `layer name id, id` still parses
    // — it is just the form with no label/colors/colon.)
    m = line.match(ARCH_PATTERNS.layer);
    if (m) {
      const layerName = (m[1] ?? '').toLowerCase();
      let rest = (m[2] ?? '').trim();
      // 1. optional quoted display label
      let inlineLabel: string | undefined;
      const lm = rest.match(/^"([^"]*)"\s*(.*)$/);
      if (lm) { inlineLabel = lm[1]; rest = (lm[2] ?? '').trim(); }
      // 2. optional color pair (both or neither; a lone #hex → DV0001, dropped).
      let inlinePrimary: string | undefined, inlineBg: string | undefined;
      const c2 = rest.match(/^(#[a-fA-F0-9]{3,8})\s+(#[a-fA-F0-9]{3,8})\s*(.*)$/);
      if (c2) { inlinePrimary = c2[1]; inlineBg = c2[2]; rest = (c2[3] ?? '').trim(); }
      else {
        const c1 = rest.match(/^(#[a-fA-F0-9]{3,8})\s*(.*)$/);
        if (c1) {
          diagnostics.push(diag(lineNumber, ErrorCodes.DV0001, 'warning', `layer "${layerName}": a color needs both #primary and #background; single color dropped.`));
          rest = (c1[2] ?? '').trim();
        }
      }
      // 3. optional `:` separator before the id list
      rest = rest.replace(/^:\s*/, '');
      const ids = rest.split(',').map((s) => s.trim()).filter(Boolean);
      if (!participantLayers) participantLayers = new Map();
      for (const id of ids) { getOrCreateNode(id, lineNumber); participantLayers.set(id, layerName); }
      // Inline style registers exactly like an equivalent `layerstyle` line;
      // later source line wins if a `layerstyle` also targets this name.
      if (inlineLabel !== undefined || (inlinePrimary && inlineBg)) {
        if (!layerStyles) layerStyles = {};
        const prev = layerStyles[layerName];
        layerStyles[layerName] = {
          primary: inlinePrimary ?? prev?.primary ?? '',
          background: inlineBg ?? prev?.background ?? '',
          label: inlineLabel || prev?.label,
        };
      }
      continue;
    }
    m = line.match(ARCH_PATTERNS.layerStyle);
    if (m) {
      if (!layerStyles) layerStyles = {};
      layerStyles[(m[2] ?? '').toLowerCase()] = { primary: m[3]!, background: m[4]!, label: m[1] || undefined };
      continue;
    }

    // zone end
    if (ARCH_PATTERNS.zoneEnd.test(line)) {
      if (zoneStack.length === 0) {
        diagnostics.push(diag(lineNumber, ErrorCodes.DV2001, 'error', '`end zone` without an open zone.'));
      } else {
        zoneStack.pop();
      }
      continue;
    }

    // zone start
    m = line.match(ARCH_PATTERNS.zoneStart);
    if (m) {
      const kind = m[1] ? (m[1] as string) : undefined;
      const label = nl((m[2] ?? '').trim());
      const fill = m[3] ? resolveColor(m[3]) : undefined;
      if (zoneStack.length >= MAX_ZONE_DEPTH) {
        diagnostics.push(diag(lineNumber, ErrorCodes.DV0001, 'error', `Zones may not nest deeper than ${MAX_ZONE_DEPTH} levels.`));
        continue;
      }
      // Unknown zone kind (Phase 3 typed zones) → DV2003 warning, treat as generic.
      if (kind) {
        if (!Object.prototype.hasOwnProperty.call(ZONE_PRESETS, kind.toLowerCase())) {
          diagnostics.push(diag(lineNumber, ErrorCodes.DV2003, 'warning', `Unknown zone kind "${kind}"; rendering as a generic zone.`));
        }
      }
      const id = `z${zoneCounter++}`;
      const parentId = openZoneId();
      // Hotfix 15 W0 — optional `as Alias`. Alias must not collide with an
      // existing node id or an already-declared zone alias; on collision the
      // later declaration's alias is dropped (DV0001-style) but the zone still
      // parses.
      let alias = m[4] ? m[4] : undefined;
      if (alias) {
        const clashNode = nodes.has(alias);
        const clashZone = zones.some((z) => z.alias === alias);
        if (clashNode || clashZone) {
          diagnostics.push(diag(lineNumber, ErrorCodes.DV0001, 'warning', `zone alias "${alias}" collides with an existing ${clashNode ? 'node id' : 'zone alias'}; alias dropped.`));
          alias = undefined;
        }
      }
      const zone: ArchZone = { id, kind: kind?.toLowerCase(), label, alias, fill, parentId, children: [], nodeIds: [], lineNumber };
      zones.push(zone);
      if (parentId) zones.find((z) => z.id === parentId)?.children.push(id);
      zoneStack.push(zone);
      continue;
    }

    // icon node: aws.lambda "Fn" as F
    // Checked before `edge` so a hyphenated icon name (tech.github-actions)
    // is not misparsed as a headless `-` edge. The iconNode pattern requires
    // the name to start with a quote or an identifier char, so a real edge
    // whose source is an icon ref (aws.lambda -> X) still falls through.
    m = line.match(ARCH_PATTERNS.iconNode);
    if (m) {
      const pack = (m[1] ?? '').toLowerCase();
      const iconName = (m[2] ?? '').toLowerCase();
      const ref = `${pack}.${iconName}`;
      const rawName = (m[3] ?? '').trim();
      const alias = m[4] ? cleanName(m[4]) : undefined;
      const { name: stripped, fill, border } = stripNodeStyle(rawName);
      const name = cleanName(stripped);
      const id = alias ?? name;
      const zid = openZoneId();
      const prev = nodes.get(id);
      if (prev?.zoneId) { const pz = zones.find((z) => z.id === prev.zoneId); if (pz) pz.nodeIds = pz.nodeIds.filter((x) => x !== id); }
      nodes.set(id, { id, name, kind: 'node', icon: ref, zoneId: zid, fill, border, lineNumber });
      if (!nodeOrder.includes(id)) nodeOrder.push(id);
      if (zid) zones.find((z) => z.id === zid)?.nodeIds.push(id);
      if (!resolveIcon(ref)) {
        diagnostics.push(diag(lineNumber, ErrorCodes.DV3001, 'warning', `Unknown icon "${ref}"; rendering as a generic node with an «${ref}» tag.`));
      }
      continue;
    }

    // edge (after icon node: a dotted icon source on an edge still has the
    // arrow token as the first non-space char after the icon name)
    m = line.match(ARCH_PATTERNS.badEmphasis);
    if (m) {
      diagnostics.push(diag(lineNumber, ErrorCodes.DV0001, 'error', `Unknown syntax: "${line.trim()}"`, 'did you mean "=>"?'));
      continue;
    }
    m = line.match(ARCH_PATTERNS.edge);
    if (m) {
      const fromRaw = (m[1] ?? '').trim();
      const arrow = (m[2] ?? '->').trim();
      const toRaw = (m[3] ?? '').trim();
      let label = (m[4] ?? '').trim();
      if (!nodes.has(fromRaw)) {
        diagnostics.push(diag(lineNumber, ErrorCodes.DV1001, 'warning', `Edge references undeclared node "${fromRaw}"; auto-created as a generic node.`));
        getOrCreateNode(fromRaw, lineNumber, 'node');
      }
      if (!nodes.has(toRaw)) {
        diagnostics.push(diag(lineNumber, ErrorCodes.DV1001, 'warning', `Edge references undeclared node "${toRaw}"; auto-created as a generic node.`));
        getOrCreateNode(toRaw, lineNumber, 'node');
      }
      const { arrowType, arrowHead, bidirectional } = parseArrow(arrow);
      const emphasis = arrow.includes('=');
      let style: ElementStyle | undefined;
      if (label) { const { cleanText, style: s } = parseElementStyle(label); label = nl(cleanText); style = s; }
      const effectiveHead: 'filled' | 'cross' = arrowHead === 'cross' ? 'cross' : 'filled';
      edges.push({ from: fromRaw, to: toRaw, label: label || undefined, arrowType, arrowHead: effectiveHead, bidirectional: bidirectional || undefined, emphasis: emphasis || undefined, style, lineNumber });
      continue;
    }

    // node
    m = line.match(ARCH_PATTERNS.node);
    if (m) {
      const kind = (m[1] ?? 'node').toLowerCase() as ArchNodeKind;
      const rawName = (m[2] ?? '').trim();
      const alias = m[3] ? cleanName(m[3]) : undefined;
      const { name: stripped, fill, border } = stripNodeStyle(rawName);
      const name = cleanName(stripped);
      const id = alias ?? name;
      const zid = openZoneId();
      // If redeclaring, remove from previous zone's nodeIds.
      const prev = nodes.get(id);
      if (prev?.zoneId) {
        const pz = zones.find((z) => z.id === prev.zoneId);
        if (pz) pz.nodeIds = pz.nodeIds.filter((x) => x !== id);
      }
      nodes.set(id, { id, name, kind, zoneId: zid, fill, border, lineNumber });
      if (!nodeOrder.includes(id)) nodeOrder.push(id);
      if (zid) zones.find((z) => z.id === zid)?.nodeIds.push(id);
      continue;
    }

    // unknown
    const firstToken = (line.trim().split(/\s+/)[0] || '').replace(/[^A-Za-z_]/g, '');
    const hint = firstToken ? suggestKeyword(firstToken, ARCH_KEYWORDS) : undefined;
    const message = `Unknown syntax: "${line.trim()}"`;
    diagnostics.push(diag(lineNumber, ErrorCodes.DV0001, 'error', message, hint ? `did you mean "${hint}"?` : undefined));
  }

  // Auto-close unclosed zones (DV2002).
  for (const z of zoneStack) {
    diagnostics.push(diag(lines.length, ErrorCodes.DV2002, 'warning', `Zone "${z.label}" was not closed; auto-closed at end of file.`));
  }

  // Validate iconpack declarations (DV3002: unknown pack).
  for (const pack of iconpacks) {
    if (!hasIconPack(pack)) {
      diagnostics.push(diag(0, ErrorCodes.DV3002, 'warning', `iconpack "${pack}" is not known; icons from it will render as generic nodes.`));
    }
  }

  // Validate arrange hints against declared node ids.
  validateHints(hints, nodeOrder, diagnostics);

  const model: ArchitectureModel = {
    title,
    direction,
    themeName,
    zones,
    nodes: nodeOrder.map((id) => nodes.get(id)!).filter(Boolean),
    edges,
    hints,
    participantLayers,
    layerStyles,
    autoLayers: autoLayers || undefined,
    iconpacks,
    diagnostics,
  };

  // Hotfix 15 W1 — assign palette colors to new-form `layer` declarations that
  // have members but no resolvable style (inline/layerstyle/theme/default). Run
  // before stage resolution so downstream sees a normal layerStyles entry.
  assignPaletteColors(model);

  // Hotfix 15 W2 — assemble staged sequences from the raw directives, apply
  // the per-scope sequence rules (start/next/last, implicit-start, DV4001),
  // classify items, then resolve to constraints (DV4005/DV4006/DV4007).
  buildStagedSequences(model, rawStaged, diagnostics);

  return model;
}

/**
 * Classify one arrange item token (Hotfix 15 W2):
 *   `zone:` prefix → zone ref;
 *   else declared node id → node (SHADOWS a same-named layer, warns);
 *   else a layer with ≥1 member (explicit or `layers auto` default) → layer;
 *   else → undefined (caller emits DV4005 and drops the item).
 */
function classifyItem(
  raw: string,
  model: ArchitectureModel,
  line: number,
  diagnostics: Diagnostic[],
  layerMembers: Set<string>,
): { kind: 'node' | 'layer' | 'zone'; ref: string } | undefined {
  const nodeIds = new Set(model.nodes.map((n) => n.id));
  if (/^zone:/i.test(raw)) {
    return { kind: 'zone', ref: unquote(raw.slice(raw.indexOf(':') + 1)) };
  }
  if (nodeIds.has(raw)) {
    const asLayer = raw.toLowerCase();
    if (layerMembers.has(asLayer)) {
      diagnostics.push(diag(line, ErrorCodes.DV0001, 'warning', `arrange item "${raw}" matches both a node id and a layer name; treating it as the node (use the layer's members explicitly to stage the layer).`));
    }
    return { kind: 'node', ref: raw };
  }
  const asLayer = raw.toLowerCase();
  if (layerMembers.has(asLayer)) return { kind: 'layer', ref: asLayer };
  diagnostics.push(diag(line, ErrorCodes.DV4005, 'warning', `arrange: "${raw}" is neither a declared node, a layer with members, nor a zone: ref — item dropped.`));
  return undefined;
}

/**
 * Build `model.hints.stagedSequences` from the raw staged directives and run
 * `resolveStages` to compile constraints + emit conflict diagnostics.
 */
function buildStagedSequences(
  model: ArchitectureModel,
  raw: RawStaged[],
  diagnostics: Diagnostic[],
): void {
  if (raw.length === 0) return;

  // Layer names that have ≥1 member (explicit or, under `layers auto`, default).
  const layerMembers = new Set<string>();
  for (const n of model.nodes) {
    const ln = resolveLayer(n, model);
    if (ln) layerMembers.add(ln);
  }

  // Group directives by scope. Scope key: '' for top level, else the resolved
  // ArchZone.id. Unknown/ambiguous zone refs drop the whole directive (DV4005).
  interface Seq {
    scope?: string;
    stages: { kind: 'node' | 'layer' | 'zone'; ref: string }[][];
    opened: boolean;   // a start (or implicit start via next) has occurred
    closed: boolean;   // a `last` stage has occurred
  }
  const seqByScope = new Map<string, Seq>();
  const seqOf = (scope: string | undefined): Seq => {
    const key = scope ?? '';
    let s = seqByScope.get(key);
    if (!s) { s = { scope, stages: [], opened: false, closed: false }; seqByScope.set(key, s); }
    return s;
  };

  for (const d of raw) {
    // Resolve scope for scoped directives.
    let scopeId: string | undefined;
    if (d.scopeRef !== undefined) {
      const res = resolveZoneRef(d.scopeRef, model);
      if ('error' in res) {
        diagnostics.push(diag(d.line, ErrorCodes.DV4005, 'warning', `arrange zone:${d.scopeRef}: ${res.error === 'ambiguous' ? 'more than one zone has that label' : 'no such zone'} — directive dropped.`));
        continue;
      }
      scopeId = res.zone.id;
    }
    const seq = seqOf(scopeId);

    // Classify the items for this directive's stage(s).
    const classify = (items: string[]) =>
      items.map((it) => classifyItem(it, model, d.line, diagnostics, layerMembers))
        .filter((x): x is { kind: 'node' | 'layer' | 'zone'; ref: string } => !!x);

    if (d.marker === 'band') {
      // Deprecated alias: one layer item per stage, appended as an implicit
      // start-then-next sequence. Later band lines / mixing with an explicit
      // top-level staged sequence → DV4001, later line loses.
      if (seq.opened || seq.closed) {
        diagnostics.push(diag(d.line, ErrorCodes.DV4001, 'warning', 'arrange band: conflicts with an earlier staged sequence in the same scope — the later line loses.'));
        continue;
      }
      for (const it of d.items) {
        const c = classifyItem(it, model, d.line, diagnostics, layerMembers);
        if (c) seq.stages.push([c]);
      }
      seq.opened = true;
      seq.closed = true; // band is a complete sequence; further start/next → DV4001
      continue;
    }

    if (d.marker === 'chain') {
      // Bare scoped list = a staged sequence of single-item stages.
      if (seq.opened || seq.closed) {
        diagnostics.push(diag(d.line, ErrorCodes.DV4001, 'warning', `arrange zone:${d.scopeRef}: a scoped sequence is already open — the later line loses.`));
        continue;
      }
      for (const c of classify(d.items)) seq.stages.push([c]);
      seq.opened = true;
      seq.closed = true;
      continue;
    }

    // start / next / last
    if (d.marker === 'start') {
      if (seq.opened) {
        diagnostics.push(diag(d.line, ErrorCodes.DV4001, 'warning', `arrange start: the ${d.scopeRef ? `zone:${d.scopeRef}` : 'top-level'} sequence is already open — the later line loses.`));
        continue;
      }
      const stage = classify(d.items);
      if (stage.length) seq.stages.push(stage);
      seq.opened = true;
      continue;
    }
    if (d.marker === 'last') {
      if (seq.closed) {
        diagnostics.push(diag(d.line, ErrorCodes.DV4001, 'warning', `arrange last: the ${d.scopeRef ? `zone:${d.scopeRef}` : 'top-level'} sequence is already closed — the later line loses.`));
        continue;
      }
      const stage = classify(d.items);
      if (stage.length) seq.stages.push(stage);
      seq.opened = true;
      seq.closed = true;
      continue;
    }
    // next
    if (seq.closed) {
      diagnostics.push(diag(d.line, ErrorCodes.DV4001, 'warning', `arrange next: the ${d.scopeRef ? `zone:${d.scopeRef}` : 'top-level'} sequence is already closed after last — the later line loses.`));
      continue;
    }
    const stage = classify(d.items);
    if (stage.length) seq.stages.push(stage);
    seq.opened = true; // implicit start
  }

  // Keep sequences with ≥2 stages; emit staged model in scope-declaration order
  // (top level first if present, then zones in first-seen order).
  const sequences: NonNullable<WfArrangeHints['stagedSequences']> = [];
  for (const seq of seqByScope.values()) {
    if (seq.stages.length < 2) continue;
    sequences.push({ scope: seq.scope, stages: seq.stages });
  }
  if (sequences.length === 0) return;
  model.hints.stagedSequences = sequences;
  // Resolve to reps + conflict diagnostics (DV4006) and lint (DV4007).
  resolveStages(model, diagnostics);
}

/** Reuse the workflow hint validator (unknown id → DV4002, cyclic before → DV4001). */
function validateHints(hints: WfArrangeHints, nodeIds: string[], diagnostics: Diagnostic[]): void {
  const known = new Set(nodeIds);
  hints.sameRank = hints.sameRank.filter((g) => {
    const bad = g.filter((id) => !known.has(id));
    if (bad.length) { diagnostics.push(diag(0, ErrorCodes.DV4002, 'warning', `arrange rank same: unknown id(s) ${bad.map((b) => `"${b}"`).join(', ')} — constraint dropped.`)); return false; }
    return true;
  });
  hints.order = hints.order.filter((g) => {
    const bad = g.filter((id) => !known.has(id));
    if (bad.length) { diagnostics.push(diag(0, ErrorCodes.DV4002, 'warning', `arrange order: unknown id(s) ${bad.map((b) => `"${b}"`).join(', ')} — constraint dropped.`)); return false; }
    return true;
  });
  hints.align = hints.align.filter((g) => {
    const bad = g.filter((id) => !known.has(id));
    if (bad.length) { diagnostics.push(diag(0, ErrorCodes.DV4002, 'warning', `arrange align: unknown id(s) ${bad.map((b) => `"${b}"`).join(', ')} — constraint dropped.`)); return false; }
    return true;
  });
  const seen = new Set<string>();
  const accepted: [string, string][] = [];
  for (const [a, b] of hints.before) {
    if (!known.has(a) || !known.has(b)) { diagnostics.push(diag(0, ErrorCodes.DV4002, 'warning', `arrange before: unknown id "${!known.has(a) ? a : b}" — constraint dropped.`)); continue; }
    const key = `${a}->${b}`;
    if (seen.has(key)) continue;
    seen.add(key);
    accepted.push([a, b]);
  }
  const adj = new Map<string, Set<string>>();
  nodeIds.forEach((id) => adj.set(id, new Set()));
  for (const [a, b] of accepted) adj.get(a)!.add(b);
  const final: [string, string][] = [];
  for (const [a, b] of accepted) {
    adj.get(a)!.delete(b);
    if (reachable(b, a, adj)) {
      diagnostics.push(diag(0, ErrorCodes.DV4001, 'warning', `arrange before ${a} ${b}: contradicts earlier constraints — the later line loses.`));
    } else { adj.get(a)!.add(b); final.push([a, b]); }
  }
  hints.before = final;
}

function reachable(from: string, to: string, adj: Map<string, Set<string>>): boolean {
  if (from === to) return true;
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length) {
    const n = stack.pop()!;
    if (seen.has(n)) continue;
    seen.add(n);
    for (const x of adj.get(n) ?? []) { if (x === to) return true; stack.push(x); }
  }
  return false;
}