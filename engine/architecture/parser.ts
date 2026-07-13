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

const ARCH_PATTERNS = {
  comment: /^\s*#/,
  empty: /^\s*$/,
  title: /^\s*title\s*:?\s+(.+)$/i,
  direction: /^\s*direction\s+(TB|LR)\s*$/i,
  theme: /^\s*theme\s+(\S+)\s*$/i,
  diagramHeader: /^\s*diagram\s+(\w+)\s*$/i,
  // zone "Label" | zone kind "Label"
  zoneStart: /^\s*zone\s+(?:([a-z][a-z0-9-]*)\s+)?"([^"]+)"\s*(#\S+)?\s*$/i,
  zoneEnd: /^\s*end\s*zone\s*$/i,
  // node kind "Name" as Alias [#fill] [#border]
  node: /^\s*(person|actor|service|app|gateway|database|cache|queue|storage|function|external|node)\s+(.+?)(?:\s+as\s+([A-Za-z_]\w*))?\s*$/i,
  // icon node name must start with a quote or an identifier char so a
  // hyphenated icon name (e.g. tech.github-actions) is not misparsed as a
  // headless `-` edge. Checked before `edge` for the same reason.
  iconNode: /^\s*([a-z][a-z0-9]*)\.([a-z0-9-]+)\s+("[^"]*"|[A-Za-z0-9_].*?)(?:\s+as\s+([A-Za-z_]\w*))?\s*$/i,
  edge: /^\s*(.+?)\s*(<?--?>?>?|--?x)\s*(.+?)\s*(?::\s*(.*))?$/,
  layer: /^\s*layer\s+([A-Za-z_]\w*)\s+(.+?)\s*$/i,
  layerStyle: /^\s*layerstyle\s+(?:"([^"]+)"\s+as\s+)?([A-Za-z_]\w*)\s+(#[a-fA-F0-9]{3,8})\s+(#[a-fA-F0-9]{3,8})\s*$/i,
  iconpack: /^\s*iconpack\s+(\w+)\s*$/i,
  // arrange hints (shared with workflow)
  arrangeRankSame: /^\s*arrange\s+rank\s+same\s+(.+)$/i,
  arrangeBefore: /^\s*arrange\s+(\S+)\s+before\s+(\S+)\s*$/i,
  arrangeOrder: /^\s*arrange\s+order\s+(.+)$/i,
  arrangeAlign: /^\s*arrange\s+align\s+(.+)$/i,
  // `arrange spacing X Y` PINS the gaps and skips the Hotfix 13 W1 spacing
  // race; `arrange spacing auto` (or simply no directive) races the presets
  // and picks by rule conformance.
  arrangeSpacingAuto: /^\s*arrange\s+spacing\s+auto\s*$/i,
  arrangeSpacing: /^\s*arrange\s+spacing\s+(\d+)(?:\s+(\d+))?\s*$/i,
};

const ARCH_KEYWORDS = [
  'zone', 'end', 'person', 'actor', 'service', 'app', 'gateway', 'database', 'cache',
  'queue', 'storage', 'function', 'external', 'node', 'direction', 'theme', 'title',
  'layer', 'layerstyle', 'arrange', 'iconpack', 'diagram', 'aws',
];

const MAX_ZONE_DEPTH = 4;

export function parseArchitecture(input: string): ArchitectureModel {
  const lines = input.split('\n');
  const nodes = new Map<string, ArchNode>();
  const nodeOrder: string[] = [];
  const edges: ArchEdge[] = [];
  const zones: ArchZone[] = [];
  const diagnostics: Diagnostic[] = [];
  const hints: WfArrangeHints = { sameRank: [], before: [], order: [], align: [] };
  const iconpacks: string[] = [];
  let title: string | undefined;
  let direction: 'LR' | 'TB' = 'LR';
  let themeName: string | undefined;
  let participantLayers: Map<string, string> | undefined;
  let layerStyles: Record<string, LayerStyle> | undefined;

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
    if (m) { direction = ((m[1] ?? 'LR').toUpperCase() === 'TB' ? 'TB' : 'LR') as 'LR' | 'TB'; continue; }

    // arrange hints
    m = line.match(ARCH_PATTERNS.arrangeRankSame);
    if (m) { hints.sameRank.push((m[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean)); continue; }
    m = line.match(ARCH_PATTERNS.arrangeBefore);
    if (m) { hints.before.push([m[1]!, m[2]!]); continue; }
    m = line.match(ARCH_PATTERNS.arrangeOrder);
    if (m) { hints.order.push((m[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean)); continue; }
    m = line.match(ARCH_PATTERNS.arrangeAlign);
    if (m) { hints.align.push((m[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean)); continue; }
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

    // layer
    m = line.match(ARCH_PATTERNS.layer);
    if (m) {
      const layerName = (m[1] ?? '').toLowerCase();
      const ids = (m[2] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      if (!participantLayers) participantLayers = new Map();
      for (const id of ids) { getOrCreateNode(id, lineNumber); participantLayers.set(id, layerName); }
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
      const zone: ArchZone = { id, kind: kind?.toLowerCase(), label, fill, parentId, children: [], nodeIds: [], lineNumber };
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
      let style: ElementStyle | undefined;
      if (label) { const { cleanText, style: s } = parseElementStyle(label); label = nl(cleanText); style = s; }
      const effectiveHead: 'filled' | 'cross' = arrowHead === 'cross' ? 'cross' : 'filled';
      edges.push({ from: fromRaw, to: toRaw, label: label || undefined, arrowType, arrowHead: effectiveHead, bidirectional: bidirectional || undefined, style, lineNumber });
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

  return {
    title,
    direction,
    themeName,
    zones,
    nodes: nodeOrder.map((id) => nodes.get(id)!).filter(Boolean),
    edges,
    hints,
    participantLayers,
    layerStyles,
    iconpacks,
    diagnostics,
  };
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