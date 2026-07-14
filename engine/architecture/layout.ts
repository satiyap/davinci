/**
 * Architecture layout — Phase 2.
 *
 * Recursive "zones as super-nodes" scheme (post-order over the zone tree):
 * each zone's direct children (nodes + child zones, already sized) are arranged
 * with the shared `graph/arrange.ts` pipeline over the *induced* edge set. Zone
 * boxes are sized to bound their laid-out children, then everything is
 * flattened to absolute coordinates and edges are routed in absolute space.
 */
import type {
  ArchitectureModel,
  ArchNode,
  ArchEdge,
  LayerStyle,
} from '../types';
import type { ArrangeConstraints, ArrangeOptions, ArrangeResult, ArrangeSeed } from '../graph/arrange';
import { arrange } from '../graph/arrange';
import { maxLineWidth } from '../core/text';
import {
  buildPath, round, labelHaloWidth,
  isVertSide, CORNER_KEEPOUT, clearLabelAnchor, decollideLabels, collapseRoute,
  type Pt, type Side,
} from '../graph/route';
import { planEdges, PORT_PITCH, TRACK_PITCH } from '../graph/channel';
import { getZonePreset } from './zone-presets';
import { resolveLayer, hasExplicitLayer, mergedLayerStyles, DEFAULT_LAYER_ORDER } from './default-layers';
import { resolveStages, type ResolvedScopeSequence } from './bands';
// Runtime-only import (used inside layoutArchitecture, not at module eval): the
// audit module imports geometry helpers back from here, forming a cycle that is
// safe because neither side calls the other during module initialization.
import { auditArchitecture, type RuleAudit, type RuleViolation, type RuleId } from './audit';

const NODE_FONT = 13;
const STEREO_FONT = 8.5;
const LABEL_FONT = 11;
const LINE_H = 1.3;

/**
 * Resolve a node's layer style (Hotfix 02, extended Hotfix 14 W1): theme
 * layers ⊕ built-in fallbacks ⊕ kind-derived default-layer styles ⊕ the DSL's
 * own `layerstyle` overrides. The layer NAME comes from the single
 * `resolveLayer` choke point (explicit `layer` → kind default when `layers
 * auto` → undefined), so default layers get a style with zero config and an
 * explicit `layerstyle` may restyle a default by name. Returns undefined when
 * the node has no layer.
 */
export function resolveLayerStyle(
  model: ArchitectureModel,
  nodeId: string,
): LayerStyle | undefined {
  const node = model.nodes.find((n) => n.id === nodeId);
  const layerName = node ? resolveLayer(node, model) : model.participantLayers?.get(nodeId);
  if (!layerName) return undefined;
  return mergedLayerStyles(model)[layerName];
}


export interface ArchNodeRect { id: string; x: number; y: number; w: number; h: number; clearance?: number; }
export interface ArchZoneBox { id: string; x: number; y: number; w: number; h: number; }
export interface ArchEdgeRoute {
  edge: ArchEdge;
  points: Pt[];
  labelX: number;
  labelY: number;
  labelW: number;
}

export interface ArchitectureLayout {
  width: number;
  height: number;
  titleY?: number;
  titleText?: string;
  nodeRects: Map<string, ArchNodeRect>;
  zoneBoxes: Map<string, ArchZoneBox>;
  edgeRoutes: ArchEdgeRoute[];
  usedLayers: Map<string, LayerStyle>;
  /** Hotfix 15 W2 — resolved staged sequences (per scope: ordered stages of
   *  reps + members), carried so the audit can score the stage-separator rule
   *  (I9) per scope and the renderer can paint stripes for pure single-layer
   *  top-level stages. Empty when no staged arrange is active. */
  stages?: ResolvedScopeSequence[];
  /** Flow direction (Hotfix 14 W2): the rank axis is y for TD, x for LR.
   *  Carried so the audit can score band separators and the renderer can
   *  orient stripes. */
  direction?: 'LR' | 'TD';
  metrics: ArrangeResult['metrics'];
  /** Metrics measured from the final routed polylines, after flattening. */
  routedScore: RoutedScore;
}

/** Measure an architecture node's box from its kind + label. */
export function measureArchNode(node: ArchNode, model?: ArchitectureModel): { w: number; h: number } {
  const text = node.name || node.id;
  const textW = maxLineWidth(text, NODE_FONT);
  const lines = text.split('\n').length;
  const textH = lines * NODE_FONT * LINE_H;
  if (node.icon) {
    // 56×56 icon + label beneath. W3: an explicitly-layered icon node paints
    // its label inside a chip (2px vertical padding each side); reserve that
    // 4px in the measured box so collision/audit see the true extent.
    const chipPad = model && hasExplicitLayer(node, model) ? 4 : 0;
    return { w: Math.max(56, textW + 16), h: 56 + textH + 8 + chipPad };
  }
  const hasStereo = ['service', 'app', 'cache', 'function', 'gateway'].includes(node.kind);
  const stereoH = hasStereo ? STEREO_FONT * LINE_H + 2 : 0;
  switch (node.kind) {
    case 'person':
    case 'actor':
      return { w: Math.max(textW + 16, 56), h: 44 + 6 + textH }; // bust figure + label tucked below
    case 'database':
    case 'cache':
      return { w: Math.max(textW + 24, 70), h: Math.max(textH + stereoH + 28, 64) }; // cylinder caps
    case 'queue':
      return { w: Math.max(textW + 32, 90), h: Math.max(textH + 22, 48) }; // horizontal cylinder
    case 'gateway':
      // Rounded box with «gateway» tag; keeps the old hexagon's footprint
      // (w/h minimums) so existing layouts don't reshuffle.
      return { w: Math.max(textW + 36, 90), h: Math.max(textH + stereoH + 16, 56) };
    case 'storage':
      return { w: Math.max(textW + 24, 80), h: Math.max(textH + 18, 52) }; // folded corner
    case 'external':
      return { w: textW + 24, h: Math.max(textH + 16, 44) };
    case 'service':
    case 'app':
    case 'function':
      return { w: textW + 24, h: Math.max(textH + stereoH + 16, 48) };
    case 'node':
    default:
      return { w: textW + 24, h: Math.max(textH + 16, 44) };
  }
}

/**
 * Shape-true bounding box of a node relative to its layout rect (x,y,w,h)
 * (H5). `measureArchNode` sizes the rect to hold the label; most painted
 * shapes stay inside it, but the caps/points/figures of some shapes could bleed
 * past the rect edges. This returns the actual painted extent so zone sizing
 * and the containment invariant reserve room for the real ink, not just the
 * label rect — fixing e.g. a cylinder cap clipping its zone border.
 *
 * Painters (svg.ts paintShape) draw every shape *within* (x..x+w, y..y+h):
 * cylinder ellipse caps are centered on y+capH / y+h-capH, the person figure
 * fits the reserved height. So the true
 * bbox equals the rect for all current shapes; this function is the single
 * place to widen it if a painter ever draws outside its rect.
 */
export function shapeBBox(kind: ArchNode['kind'], r: { x: number; y: number; w: number; h: number }): { x: number; y: number; w: number; h: number } {
  void kind; // all current shapes paint within their rect
  return { x: r.x, y: r.y, w: r.w, h: r.h };
}

/**
 * Full routed multi-start for tidy architecture diagrams. Each seed runs the
 * complete recursive zone layout, flattening and channel router. Selection is
 * therefore based on visible polyline geometry, not only layered-graph proxies.
 *
 * Hotfix 13 W1: the multi-start is always raced over SPACING_RACE — spacing is
 * a search dimension, not a user choice (`arrange spacing` is no longer a DSL
 * directive). The winner is the spacing whose layout has the fewest I-rule
 * violations (audit total), ties broken by RoutedScore with `area` excluded
 * (a roomier layout is never penalized for its canvas size).
 */
export const SPACING_RACE: [number, number][] = [[32, 24], [44, 36], [56, 48], [64, 52]];

/** RoutedScore comparison with `area` excluded (W1: compactness is a non-goal). */
function compareRoutedScoreNoArea(a: RoutedScore, b: RoutedScore): number {
  return a.nodeHits - b.nodeHits
    || a.zoneHits - b.zoneHits
    || a.nodeMargin - b.nodeMargin
    || a.overlaps - b.overlaps
    || a.crossings - b.crossings
    || a.bends - b.bends
    || a.zoneMargin - b.zoneMargin
    || a.offCenter - b.offCenter
    || a.length - b.length;
}

/** Run the full multi-start (scored + finalists + round-2 + W2 loop) at one
 *  spacing, returning the winning layout. */
/** Rule-conformance selection key. Hard classes are the planner-enforced
 *  invariants the repair loop refuses to touch (any count here is a defect);
 *  soft classes are the repairable aesthetics. Ordering: fewest hard, then
 *  fewest soft, then smallest soft magnitude (so an 11px stub loses to a
 *  34px stub even at equal counts). */
const HARD_RULES = ['I1', 'I2', 'I3', 'I4a', 'I8', 'I9'] as const;
const SOFT_RULES = ['I4b', 'I4c', 'I5', 'I6', 'I7'] as const;
function auditSelectionKey(layout: ArchitectureLayout): [number, number, number] {
  const a = auditArchitecture(layout);
  let hard = HARD_RULES.reduce((s, r) => s + a.perRule[r], 0);
  // engine.md I5 distinguishes the 36px aesthetic rule from the 12px
  // mangled-head HARD floor: an I5 stub short enough to corrupt the arrowhead
  // (magnitude > 36 - 12) counts as a hard violation — a candidate must never
  // win the race by trading a mangled arrowhead for a shorter debt list.
  hard += a.violations.filter((v) => v.rule === 'I5' && (v.magnitude ?? 0) > 24).length;
  const soft = SOFT_RULES.reduce((s, r) => s + a.perRule[r], 0);
  const mag = a.violations.reduce(
    (s, v) => s + ((SOFT_RULES as readonly string[]).includes(v.rule) ? (v.magnitude ?? 0) : 0), 0);
  return [hard, soft, mag];
}
function compareAuditKeys(a: [number, number, number], b: [number, number, number]): number {
  return (a[0] - b[0]) || (a[1] - b[1]) || (Math.abs(a[2] - b[2]) > 0.5 ? a[2] - b[2] : 0);
}

function runMultiStart(model: ArchitectureModel, trace?: TraceFn, repairLoop = true): ArchitectureLayout {
  const seeds: ArrangeSeed[] = ['declaration', 'topology', 'topology-reverse', 'reverse'];
  const plans: ArrangeSeedPlan[] = [...seeds];
  for (let offset = 0; offset < seeds.length; offset++) {
    plans.push((container) => seeds[(containerHash(container) + offset) % seeds.length]!);
    plans.push((container) => seeds[(containerHash(container) * 3 + offset) % seeds.length]!);
  }
  const scored = plans.map((plan) => ({ plan, layout: layoutArchitectureCandidate(model, plan, false) }));
  scored.sort((a, b) => compareRoutedScore(a.layout.routedScore, b.layout.routedScore));
  interface Cand { plan: ArrangeSeedPlan; swaps: boolean; round2: boolean; layout: ArchitectureLayout; }
  const finalists: Cand[] = scored.slice(0, 3).map(({ plan }) => ({
    plan, swaps: true, round2: false, layout: layoutArchitectureCandidate(model, plan, true, undefined, false, repairLoop),
  }));
  const best1 = finalists.slice().sort((a, b) => compareRoutedScore(a.layout.routedScore, b.layout.routedScore))[0];
  const base1 = best1 ? auditArchitecture(best1.layout).perRule : undefined;
  const round2: Cand[] = [];
  if (best1) {
    const layout = layoutArchitectureCandidate(model, best1.plan, true, undefined, true, repairLoop);
    let admit = true;
    if (base1) {
      const a2 = auditArchitecture(layout).perRule;
      admit = !(Object.keys(a2) as (keyof typeof a2)[]).some((k) => a2[k] > base1[k]);
    }
    if (admit) round2.push({ plan: best1.plan, swaps: true, round2: true, layout });
  }
  const candidates: Cand[] = [
    ...finalists,
    ...round2,
    ...scored.map(({ plan, layout }) => ({ plan, swaps: false, round2: false, layout })),
  ];
  // Winner by the contract's tier order: I-rule conformance first,
  // RoutedScore as the tiebreak. Picking by score alone let a
  // lower-crossings candidate beat a finalist the repair loop had made
  // rule-better, undoing the repairs at selection time. Conformance is a
  // composite, not a raw total: a candidate that trades a hard invariant
  // (I8 fan crossing) for two soft ones (stubs) must still lose.
  const keys = new Map(candidates.map((c) => [c, auditSelectionKey(c.layout)] as const));
  candidates.sort((a, b) => compareAuditKeys(keys.get(a)!, keys.get(b)!)
    || compareRoutedScore(a.layout.routedScore, b.layout.routedScore));
  const winner = candidates[0]!;
  if (trace) {
    return layoutArchitectureCandidate(model, winner.plan, winner.swaps, trace, winner.round2, repairLoop);
  }
  return winner.layout;
}

export function layoutArchitecture(model: ArchitectureModel, trace?: TraceFn): ArchitectureLayout {
  if ((model.hints.quality ?? 'tidy') !== 'tidy' || model.nodes.length > 80) {
    return layoutArchitectureCandidate(model, 'declaration', true, trace, false, true);
  }
  // Explicit `arrange spacing X Y` PINS the gaps — the race is skipped
  // entirely and output is identical to the pre-race engine at those gaps.
  // Absence of the directive (or `arrange spacing auto`) races.
  if (model.hints.rankGap != null || model.hints.nodeGap != null) {
    return runMultiStart(model, trace);
  }
  // W1 — race the spacing presets and pick by rule conformance: spacing is a
  // search dimension, not a required user choice.
  let best: ArchitectureLayout | undefined;
  let bestKey: [number, number, number] | undefined;
  let bestScore: RoutedScore | undefined;
  for (const [rg, ng] of SPACING_RACE) {
    const raced: ArchitectureModel = { ...model, hints: { ...model.hints, rankGap: rg, nodeGap: ng } };
    const layout = runMultiStart(raced, trace);
    const key = auditSelectionKey(layout);
    const audit = auditArchitecture(layout);
    // Winner: rule conformance (hard classes, then soft, then soft
    // magnitude), then RoutedScore with area excluded (a roomier layout is
    // never penalized for its canvas size).
    const cmp = bestKey ? compareAuditKeys(key, bestKey) : -1;
    if (cmp < 0 || (cmp === 0 && bestScore && compareRoutedScoreNoArea(audit.objectives, bestScore) < 0)) {
      bestKey = key; best = layout; bestScore = audit.objectives;
    }
  }
  return best!;
}

type ArrangeSeedPlan = ArrangeSeed | ((container: string | undefined) => ArrangeSeed);

function containerHash(container: string | undefined): number {
  const text = container ?? '__root__';
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

export function layoutArchitectureCandidate(
  model: ArchitectureModel,
  arrangeSeed: ArrangeSeedPlan,
  siblingSwaps = true,
  trace?: TraceFn,
  crossBoundaryRound2 = false,
  repairLoop = false,
): ArchitectureLayout {
  const { nodes, edges, zones, hints, direction, title } = model;
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const zoneMap = new Map(zones.map((z) => [z.id, z]));
  // Hotfix 15 W2 — resolve staged sequences once per layout (idempotent;
  // diagnostics were already emitted at parse time, so none are passed here).
  const resolvedStages = resolveStages(model);
  const stagesByScope = new Map<string | undefined, ResolvedScopeSequence>();
  for (const s of resolvedStages) stagesByScope.set(s.scope, s);

  // B4 pass-attribution: when `trace` is set, every score-guarded pass reports
  // its before/after RoutedScore and whether it was accepted. Guarded so the
  // production path (trace undefined) builds no event objects.
  const emit = (pass: string, before: RoutedScore, after: RoutedScore, accepted: boolean, target?: string) => {
    if (trace) trace({ pass, target, before, after, accepted });
  };

  // H6.2 — person/actor nodes get 16px extra obstacle clearance so routed
  // edges keep a respectful margin around a human figure.
  const personClearance = (id: string): number => {
    const k = nodeMap.get(id)?.kind;
    return k === 'person' || k === 'actor' ? 16 : 0;
  };

  const PADDING_SIDE = 20, PADDING_TOP = 30, PADDING_BOTTOM = 20; // Hotfix 11 F2: room for a landing arrowhead on every side
  // Hotfix 07 — every zone's header (label, plus badge when the preset has
  // one) straddles its top border: the badge protrudes 12px above the line,
  // a bare label ~7px. Headers hold no interior content anymore, so the
  // uniform PADDING_TOP band is enough clearance for a child's protrusion.
  const BADGE_PROTRUSION = 12;
  const LABEL_PROTRUSION = 7;
  const hasBadge = (zid: string): boolean =>
    !!getZonePreset(zoneMap.get(zid)?.kind)?.badge;

  // 1. Measure nodes.
  const nodeSizes = new Map<string, { w: number; h: number }>();
  for (const n of nodes) nodeSizes.set(n.id, measureArchNode(n, model));

  // 2. Post-order zone layout. zoneSize holds each zone's content size (w/h).
  const zoneContent = new Map<string, { w: number; h: number }>();
  const zoneItemPos = new Map<string, Map<string, Pt>>(); // zoneId → (itemId → rel pos)

  const childZones = (zid: string | undefined) =>
    zones.filter((z) => z.parentId === zid).map((z) => z.id);
  const childNodes = (zid: string | undefined) =>
    nodes.filter((n) => n.zoneId === zid).map((n) => n.id);

  const itemSize = (id: string): { w: number; h: number } => {
    if (nodeSizes.has(id)) return nodeSizes.get(id)!;
    // Zone item size = full box (content + padding) so the parent's arrange
    // reserves enough room and siblings never overlap.
    const c = zoneContent.get(id);
    if (c) return { w: c.w + PADDING_SIDE * 2, h: c.h + PADDING_TOP + PADDING_BOTTOM };
    return { w: 120, h: 80 };
  };

  const repOf = (nodeId: string, container: string | undefined): string => {
    const n = nodeMap.get(nodeId);
    if (!n) return nodeId;
    if (n.zoneId === container) return nodeId;
    if (!n.zoneId) return nodeId;
    let cur: string | undefined = n.zoneId;
    while (cur) {
      const z = zoneMap.get(cur);
      if (!z) return nodeId;
      if (z.parentId === container) return cur;
      cur = z.parentId;
    }
    return nodeId;
  };

  const layoutContainer = (
    container: string | undefined,
    ports?: { items: import('../graph/arrange').ArrangeItem[]; edges: { from: string; to: string; weight: number }[] },
  ): ArrangeResult => {
    const itemIds = [...childNodes(container), ...childZones(container)];
    if (itemIds.length === 0) {
      return { pos: new Map(), backEdges: new Set(), waypoints: new Map(), metrics: { crossings: 0, edgeLength: 0, bends: 0, area: [0, 0] } };
    }
    const items = itemIds.map((id) => ({ id, ...itemSize(id) }));
    // induced edges
    const induced = new Map<string, { from: string; to: string; weight: number }>();
    for (const e of edges) {
      if (!nodeMap.has(e.from) || !nodeMap.has(e.to)) continue;
      const r1 = repOf(e.from, container);
      const r2 = repOf(e.to, container);
      if (r1 === r2) continue; // internal to a child
      if (!itemIds.includes(r1) || !itemIds.includes(r2)) continue;
      const key = `${r1}->${r2}`;
      const ex = induced.get(key);
      if (ex) ex.weight++; else induced.set(key, { from: r1, to: r2, weight: 1 });
    }
    const constraints: ArrangeConstraints = { sameRank: [], before: [], order: [], align: [] };
    // Map global arrange hints to this container's items where both reps are siblings here.
    for (const [a, b] of hints.before) {
      const ra = repOf(a, container), rb = repOf(b, container);
      if (itemIds.includes(ra) && itemIds.includes(rb)) constraints.before.push([ra, rb]);
    }
    for (const g of hints.order) {
      const mapped = g.map((id) => repOf(id, container)).filter((id) => itemIds.includes(id));
      if (mapped.length >= 2) constraints.order.push(mapped);
    }
    for (const g of hints.sameRank) {
      const mapped = g.map((id) => repOf(id, container)).filter((id) => itemIds.includes(id));
      if (mapped.length >= 2) constraints.sameRank.push(mapped);
    }
    for (const g of hints.align) {
      const mapped = g.map((id) => repOf(id, container)).filter((id) => itemIds.includes(id));
      if (mapped.length >= 2) constraints.align.push(mapped);
    }
    // Hotfix 15 W2 — staged sequences apply per scope. Match this container to
    // its resolved sequence (undefined = top level, else the zone id). The reps
    // are already direct children of this container with winner de-duplication
    // applied, so map into the ordered rep-lists arrange consumes as bands.
    const scopeSeq = stagesByScope.get(container);
    if (scopeSeq) {
      const bands = scopeSeq.stages
        .map((st) => st.reps.filter((id) => itemIds.includes(id)))
        .filter((ids) => ids.length > 0);
      if (bands.length >= 2) constraints.bands = bands;
    }
    const opts: Partial<ArrangeOptions> = {
      direction,
      quality: hints.quality ?? 'tidy',
      rankGap: hints.rankGap ?? 56,
      nodeGap: hints.nodeGap ?? 48,
      seed: typeof arrangeSeed === 'function' ? arrangeSeed(container) : arrangeSeed,
    };
    const allItems = ports ? [...items, ...ports.items] : items;
    const allEdges = ports
      ? [...induced.values(), ...ports.edges]
      : [...induced.values()];
    const result = arrange(allItems, allEdges, constraints, opts);
    // Items with no induced edges stack in declaration order in rank 0.
    // arrange() already ranks disconnected components at 0; ordering by
    // declaration is preserved. Good.
    return result;
  };

  // Post-order: deepest zones first.
  const postOrder: string[] = [];
  const visit = (zid: string | undefined) => {
    for (const c of childZones(zid)) { visit(c); postOrder.push(c); }
  };
  visit(undefined);

  for (const zid of postOrder) {
    const result = layoutContainer(zid);
    zoneItemPos.set(zid, result.pos);
    // content bbox
    let maxX = 0, maxY = 0;
    for (const [id, p] of result.pos) {
      const s = itemSize(id);
      maxX = Math.max(maxX, p.x + s.w);
      maxY = Math.max(maxY, p.y + s.h);
    }
    zoneContent.set(zid, { w: Math.max(maxX, 120), h: Math.max(maxY, 80) });
  }

  // 3. Root layout (top-level items).
  let rootResult = layoutContainer(undefined);

  // 4. Flatten to absolute coordinates. Wrapped so B2 round 2 can re-flatten
  //    after refining container orders. Rebuilds nodeRects/zoneBoxes from
  //    zoneItemPos + zoneContent + rootResult.pos.
  const nodeRects = new Map<string, ArchNodeRect>();
  const zoneBoxes = new Map<string, ArchZoneBox>();
  const zoneAbsContent = (zid: string, ox: number, oy: number) => {
    const pos = zoneItemPos.get(zid)!;
    const zoneBoxX = ox, zoneBoxY = oy;
    for (const [id, p] of pos) {
      const cx = zoneBoxX + PADDING_SIDE + p.x;
      const cy = zoneBoxY + PADDING_TOP + p.y;
      if (zoneMap.has(id)) {
        // child zone — recurse
        zoneAbsContent(id, cx, cy);
      } else {
        nodeRects.set(id, { id, x: cx, y: cy, w: nodeSizes.get(id)!.w, h: nodeSizes.get(id)!.h, clearance: personClearance(id) });
      }
    }
    const content = zoneContent.get(zid)!;
    zoneBoxes.set(zid, {
      id: zid,
      x: zoneBoxX,
      y: zoneBoxY,
      w: content.w + PADDING_SIDE * 2,
      h: content.h + PADDING_TOP + PADDING_BOTTOM,
    });
  };
  const flatten = () => {
    nodeRects.clear();
    zoneBoxes.clear();
    for (const [id, p] of rootResult.pos) {
      if (zoneMap.has(id)) {
        zoneAbsContent(id, p.x, p.y);
      } else {
        nodeRects.set(id, { id, x: p.x, y: p.y, w: nodeSizes.get(id)!.w, h: nodeSizes.get(id)!.h, clearance: personClearance(id) });
      }
    }
  };
  flatten();

  // B2 refinement (defined here so it closes over zoneItemPos/zoneContent and
  // the current absolute positions). Processes containers outermost-first so a
  // child re-arranges inside an already-final parent frame.
  function refineCrossBoundary(): void {
    const nodeGap = hints.nodeGap ?? 48;
    // Absolute center of a node/zone rep in the current flattened layout.
    const absCenter = (repId: string): Pt | undefined => {
      const r = nodeRects.get(repId);
      if (r) return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
      const z = zoneBoxes.get(repId);
      if (z) return { x: z.x + z.w / 2, y: z.y + z.h / 2 };
      return undefined;
    };
    // Containers with >=2 children, outermost-first (root's children before
    // grandchildren). Root itself (undefined) has no border, so skip it.
    const containers = [...postOrder].reverse()
      .filter((zid) => [...childNodes(zid), ...childZones(zid)].length >= 2);
    for (const container of containers) {
      const box = zoneBoxes.get(container);
      if (!box) continue;
      const itemIds = [...childNodes(container), ...childZones(container)];
      const itemSet = new Set(itemIds);
      // Dropped cross-boundary edges: one rep inside this container, the other
      // outside. Collect the external anchor (outside endpoint's abs center).
      interface Anchor { repInside: string; ext: Pt; }
      const anchors: Anchor[] = [];
      for (const e of edges) {
        if (!nodeMap.has(e.from) || !nodeMap.has(e.to)) continue;
        const rf = repOf(e.from, container), rt = repOf(e.to, container);
        const fromIn = itemSet.has(rf), toIn = itemSet.has(rt);
        if (fromIn === toIn) continue; // internal or fully external
        const inside = fromIn ? rf : rt;
        const outsideId = fromIn ? e.to : e.from;
        const ext = absCenter(repOf(outsideId, undefined)) ?? absCenter(outsideId);
        if (!ext) continue;
        anchors.push({ repInside: inside, ext });
      }
      if (anchors.length === 0) continue;

      // Project each anchor onto the nearest container border side, then
      // cluster same-side anchors within one nodeGap into virtual ports.
      // In LR: flow axis is x, cross axis is y. A port on the flow-start side
      // (left) pins 'min'; flow-end (right) pins 'max'; top/bottom cross sides
      // pin to the nearest flow pole with cross clamped to the container extent.
      interface Port { side: 'start' | 'end' | 'crossLo' | 'crossHi'; cross: number; members: string[]; }
      const raw: Port[] = [];
      for (const a of anchors) {
        let side: Port['side'];
        let cross: number;
        if (direction === 'LR') {
          // Classify by which side of the box the external point lies beyond on
          // the flow axis first (x): left of the box → start, right → end. Only
          // when it sits within the flow-axis span does it become a cross-side
          // port. Using the flow-axis position (not the nearest border line)
          // avoids misfiling a start-side neighbour as top/bottom when it
          // happens to sit near a corner.
          if (a.ext.x <= box.x) side = 'start';
          else if (a.ext.x >= box.x + box.w) side = 'end';
          else side = a.ext.y <= box.y + box.h / 2 ? 'crossLo' : 'crossHi';
          cross = Math.max(box.y, Math.min(box.y + box.h, a.ext.y));
        } else {
          if (a.ext.y <= box.y) side = 'start';
          else if (a.ext.y >= box.y + box.h) side = 'end';
          else side = a.ext.x <= box.x + box.w / 2 ? 'crossLo' : 'crossHi';
          cross = Math.max(box.x, Math.min(box.x + box.w, a.ext.x));
        }
        raw.push({ side, cross, members: [a.repInside] });
      }
      // Cluster same-side ports within nodeGap on the cross axis.
      const clustered: Port[] = [];
      for (const side of ['start', 'end', 'crossLo', 'crossHi'] as const) {
        const group = raw.filter((p) => p.side === side).sort((a, b) => a.cross - b.cross);
        for (const p of group) {
          const last = clustered[clustered.length - 1];
          if (last && last.side === side && Math.abs(last.cross - p.cross) <= nodeGap) {
            last.members.push(...p.members);
            last.cross = (last.cross + p.cross) / 2;
          } else {
            clustered.push({ ...p });
          }
        }
      }

      // Build pinned virtual port items + port edges. crossLo pins to the
      // 'min' pole, crossHi to 'max' (minimal border-port approximation, B2.3).
      const portItems: import('../graph/arrange').ArrangeItem[] = [];
      const portEdges: { from: string; to: string; weight: number }[] = [];
      clustered.forEach((p, k) => {
        const id = `__port:${p.side}:${k}`;
        const rankPole: 'min' | 'max' = (p.side === 'start' || p.side === 'crossLo') ? 'min' : 'max';
        portItems.push({ id, w: 1, h: 1, pin: { rank: rankPole, cross: p.cross } });
        for (const m of p.members) {
          // min pins are sources (port -> member); max pins are sinks.
          if (rankPole === 'min') portEdges.push({ from: id, to: m, weight: 1 });
          else portEdges.push({ from: m, to: id, weight: 1 });
        }
      });
      if (portItems.length === 0) continue;

      const refined = layoutContainer(container, { items: portItems, edges: portEdges });
      // Recompute this container's content size and store the refined order.
      zoneItemPos.set(container, refined.pos);
      let maxX = 0, maxY = 0;
      for (const [id, p] of refined.pos) {
        const s = itemSize(id);
        maxX = Math.max(maxX, p.x + s.w);
        maxY = Math.max(maxY, p.y + s.h);
      }
      zoneContent.set(container, { w: Math.max(maxX, 120), h: Math.max(maxY, 80) });
      // Re-flatten so a subsequent (inner) container sees updated absolute
      // anchors for its own external endpoints.
      flatten();
    }
    // Root re-arrange: the top level's order is already global (root has no
    // border to project onto), but children may have changed size, so re-run.
    rootResult = layoutContainer(undefined);
  }

  // B2 — cross-boundary-aware zone arrange (engine.md §4.2). Round 1 above
  // induces only sibling→sibling edges; an edge from a zone member to anything
  // outside its container is dropped, so members are placed blind to their
  // external connections. Round 2 re-arranges each multi-child container with
  // the outside world made visible as pinned border ports. The whole round is
  // score-guarded at the multi-start level (layoutArchitecture): a round-2
  // candidate only wins if its final routed score beats round 1, so this can
  // never make a diagram worse than today. Gated off by default.
  if (crossBoundaryRound2) {
    refineCrossBoundary();
    flatten();
  }

  // Keep a full visual corridor between root-zone borders and uncontained
  // nodes. Runs BEFORE routing (so the channel planner sees the corridor and
  // can allocate zone-legal tracks in it — V6) and again after (router-driven
  // zone growth can re-consume the gap and leave an arrowhead visually pinched
  // against the zone boundary). When routes exist, moving a node also
  // translates its endpoint and the adjacent orthogonal approach segment.
  const ROOT_EXTERNAL_GAP = 40;
  const belongsToRoot = (nodeId: string, rootId: string): boolean => {
    let zoneId = nodeMap.get(nodeId)?.zoneId;
    while (zoneId) {
      if (zoneId === rootId) return true;
      zoneId = zoneMap.get(zoneId)?.parentId;
    }
    return false;
  };
  const separateExternals = (routes: ArchEdgeRoute[]): boolean => {
    const rootBoxes = zones
      .filter((z) => !z.parentId)
      .map((z) => zoneBoxes.get(z.id))
      .filter((z): z is ArchZoneBox => !!z);
    let moved = false;
    for (const n of nodes.filter((node) => !node.zoneId)) {
      const rect = nodeRects.get(n.id);
      if (!rect) continue;
      let delta = 0;
      for (const zone of rootBoxes) {
        const crossOverlap = direction === 'LR'
          ? rect.y < zone.y + zone.h && zone.y < rect.y + rect.h
          : rect.x < zone.x + zone.w && zone.x < rect.x + rect.w;
        if (!crossOverlap) continue;
        const rootId = zone.id;
        const wantsAfter = edges.some((e) => e.to === n.id && belongsToRoot(e.from, rootId));
        const wantsBefore = edges.some((e) => e.from === n.id && belongsToRoot(e.to, rootId));
        if (direction === 'LR') {
          if (rect.x >= zone.x + zone.w) delta = Math.max(delta, zone.x + zone.w + ROOT_EXTERNAL_GAP - rect.x);
          else if (rect.x + rect.w <= zone.x) delta = Math.min(delta, zone.x - ROOT_EXTERNAL_GAP - (rect.x + rect.w));
          else if (wantsAfter && !wantsBefore) delta = Math.max(delta, zone.x + zone.w + ROOT_EXTERNAL_GAP - rect.x);
          else if (wantsBefore && !wantsAfter) delta = Math.min(delta, zone.x - ROOT_EXTERNAL_GAP - (rect.x + rect.w));
        } else {
          if (rect.y >= zone.y + zone.h) delta = Math.max(delta, zone.y + zone.h + ROOT_EXTERNAL_GAP - rect.y);
          else if (rect.y + rect.h <= zone.y) delta = Math.min(delta, zone.y - ROOT_EXTERNAL_GAP - (rect.y + rect.h));
          else if (wantsAfter && !wantsBefore) delta = Math.max(delta, zone.y + zone.h + ROOT_EXTERNAL_GAP - rect.y);
          else if (wantsBefore && !wantsAfter) delta = Math.min(delta, zone.y - ROOT_EXTERNAL_GAP - (rect.y + rect.h));
        }
      }
      if (Math.abs(delta) < 0.5) continue;
      if (direction === 'LR') rect.x += delta; else rect.y += delta;
      for (const route of routes) {
        if (route.points.length < 2) continue;
        if (route.edge.from === n.id) {
          if (direction === 'LR') route.points[0]!.x += delta;
          else route.points[0]!.y += delta;
          route.points = collapseRoute(route.points);
        }
        if (route.edge.to === n.id) {
          const last = route.points.length - 1;
          if (direction === 'LR') route.points[last]!.x += delta;
          else route.points[last]!.y += delta;
          route.points = collapseRoute(route.points);
        }
      }
      moved = true;
    }
    return moved;
  };
  separateExternals([]);

  // 5. Edge routing in absolute space via the channel planner (Hotfix 05):
  //    every edge's middle section travels an allocated track in an explicit
  //    carrier (inter-band channel or inter-row highway); ports are allocated
  //    at PORT_PITCH. The planner may adjust geometry (V3) — nodeRects and
  //    zoneBoxes are shared mutable state.
  let edgeRoutes = routeArchEdges(
    edges, nodeRects, zoneBoxes, nodeMap, direction,
    (hints.quality ?? 'tidy') === 'tidy',
  );

  // Routing can expand rows/port capacity after the recursive container
  // arrangement has been flattened. Re-pack root zone siblings on the cross
  // axis and reroute so that this feedback can never leave two enclosing
  // rectangles intersecting (notably Media Processing / Edge & Delivery in
  // the OTT repro). Moving a root zone moves its complete subtree.
  const shiftRootZone = (rootId: string, delta: number, axis: 'main' | 'cross' = 'cross') => {
    const belongsToRoot = (zoneId: string | undefined): boolean => {
      let cur = zoneId;
      while (cur) {
        if (cur === rootId) return true;
        cur = zoneMap.get(cur)?.parentId;
      }
      return false;
    };
    for (const z of zones) {
      if (!belongsToRoot(z.id)) continue;
      const box = zoneBoxes.get(z.id);
      if (!box) continue;
      if ((direction === 'LR') === (axis === 'main')) box.x += delta; else box.y += delta;
    }
    for (const n of nodes) {
      if (!belongsToRoot(n.zoneId)) continue;
      const box = nodeRects.get(n.id);
      if (!box) continue;
      if ((direction === 'LR') === (axis === 'main')) box.x += delta; else box.y += delta;
    }
  };

  const separateRootZones = (): boolean => {
    const roots = zones.filter((z) => !z.parentId && zoneBoxes.has(z.id));
    const gap = hints.nodeGap ?? 48;
    let moved = false;

    // First enforce breathing room along the flow axis for zones whose
    // cross-axis spans overlap. Router growth may consume the gap originally
    // reserved by arrange(), even when the rectangles do not intersect.
    const flowOrder = [...roots].sort((a, b) => {
      const aa = zoneBoxes.get(a.id)!, bb = zoneBoxes.get(b.id)!;
      return direction === 'LR' ? aa.x - bb.x : aa.y - bb.y;
    });
    for (let i = 0; i < flowOrder.length; i++) {
      const a = zoneBoxes.get(flowOrder[i]!.id)!;
      for (let j = i + 1; j < flowOrder.length; j++) {
        const b = zoneBoxes.get(flowOrder[j]!.id)!;
        const crossOverlap = direction === 'LR'
          ? a.y < b.y + b.h && b.y < a.y + a.h
          : a.x < b.x + b.w && b.x < a.x + a.w;
        if (!crossOverlap) continue;
        const currentGap = direction === 'LR'
          ? b.x - (a.x + a.w)
          : b.y - (a.y + a.h);
        // Negative gap means same-rank/overlapping flow spans; the cross-axis
        // packing pass below resolves that without changing graph rank.
        if (currentGap < -0.5) continue;
        const deficit = gap - currentGap;
        if (deficit > 0.5) {
          shiftRootZone(flowOrder[j]!.id, deficit, 'main');
          moved = true;
        }
      }
    }

    const crossOrder = [...roots]
      .sort((a, b) => {
        const aa = zoneBoxes.get(a.id)!, bb = zoneBoxes.get(b.id)!;
        return direction === 'LR' ? aa.y - bb.y : aa.x - bb.x;
      });
    for (let i = 0; i < crossOrder.length; i++) {
      const a = zoneBoxes.get(crossOrder[i]!.id)!;
      for (let j = i + 1; j < crossOrder.length; j++) {
        const b = zoneBoxes.get(crossOrder[j]!.id)!;
        const mainOverlap = direction === 'LR'
          ? Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
          : Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        const crossOverlap = direction === 'LR'
          ? a.y + a.h + gap - b.y
          : a.x + a.w + gap - b.x;
        if (mainOverlap > 0.5 && crossOverlap > 0.5) {
          shiftRootZone(crossOrder[j]!.id, crossOverlap);
          moved = true;
        }
      }
    }
    return moved;
  };

  // Two rounds are sufficient: the first repairs router growth, the second
  // validates any geometry feedback caused by rerouting the shifted zones.
  for (let pass = 0; pass < 2 && separateRootZones(); pass++) {
    edgeRoutes = routeArchEdges(
      edges, nodeRects, zoneBoxes, nodeMap, direction,
      (hints.quality ?? 'tidy') === 'tidy',
    );
  }

  // V6.3 — sibling swap. Containers arrange their children from sibling-pair
  // edges only (see layoutContainer), so a stack of leaf stores is placed
  // blind to its external neighbours and can come out inverted — forcing
  // crossings no routing pass can undo. For sibling pairs whose incident
  // routes cross, swap the two components, fully reroute, and keep the swap
  // when the routed score improves. A tidy reroute per candidate pair is
  // expensive, so the multi-start only enables this for its top candidates.
  if (siblingSwaps && (hints.quality ?? 'tidy') === 'tidy') {
    const routedCross = (a: Pt[], b: Pt[]): number => {
      let count = 0;
      for (let i = 0; i < a.length - 1; i++) {
        for (let j = 0; j < b.length - 1; j++) {
          const p = a[i]!, q = a[i + 1]!, r = b[j]!, s = b[j + 1]!;
          const aVert = Math.abs(p.x - q.x) < 0.25, bVert = Math.abs(r.x - s.x) < 0.25;
          if (aVert === bVert) continue;
          const v0 = aVert ? p : r, v1 = aVert ? q : s;
          const h0 = aVert ? r : p, h1 = aVert ? s : q;
          if (h0.y > Math.min(v0.y, v1.y) + 0.5 && h0.y < Math.max(v0.y, v1.y) - 0.5
            && v0.x > Math.min(h0.x, h1.x) + 0.5 && v0.x < Math.max(h0.x, h1.x) - 0.5) count++;
        }
      }
      return count;
    };
    const scoreOf = (routes: ArchEdgeRoute[]): RoutedScore => scoreRoutedLayout({
      width: 0, height: 0, nodeRects, zoneBoxes, edgeRoutes: routes,
    } as ArchitectureLayout);
    const snapshot = () => new Map([
      ...[...nodeRects.values()].map((r) => [`n:${r.id}`, { ...r }] as const),
      ...[...zoneBoxes.values()].map((z) => [`z:${z.id}`, { ...z }] as const),
    ]);
    const restore = (snap: ReturnType<typeof snapshot>) => {
      for (const r of nodeRects.values()) Object.assign(r, snap.get(`n:${r.id}`));
      for (const z of zoneBoxes.values()) Object.assign(z, snap.get(`z:${z.id}`));
    };
    // Each evaluation is a full tidy reroute; cap them so dense graphs with
    // many crossing pairs stay bounded, and spend the budget on the most
    // entangled pairs first.
    let swapBudget = 8;
    for (let pass = 0; pass < 3 && swapBudget > 0; pass++) {
      let improved = false;
      let bestScore = scoreOf(edgeRoutes);
      const siblings = nodes.filter((n) => nodeRects.has(n.id));
      const routesOf = (id: string) => edgeRoutes
        .filter((r) => r.edge.from === id || r.edge.to === id);
      const pairs: Array<{ a: ArchNode; b: ArchNode; crossings: number }> = [];
      for (let i = 0; i < siblings.length; i++) {
        for (let j = i + 1; j < siblings.length; j++) {
          const a = siblings[i]!, b = siblings[j]!;
          if (a.zoneId !== b.zoneId) continue;
          let crossings = 0;
          for (const rA of routesOf(a.id)) {
            for (const rB of routesOf(b.id)) {
              if (rA !== rB) crossings += routedCross(rA.points, rB.points);
            }
          }
          if (crossings > 0) pairs.push({ a, b, crossings });
        }
      }
      pairs.sort((p, q) => q.crossings - p.crossings);
      for (const { a, b } of pairs) {
        if (swapBudget <= 0) break;
        swapBudget--;
        const ra = nodeRects.get(a.id)!, rb = nodeRects.get(b.id)!;
        const snap = snapshot();
        // Swap the two rects' positions (center-aligned in the freed slot).
        const ax = ra.x, ay = ra.y, bx = rb.x, by = rb.y;
        ra.x = bx + (rb.w - ra.w) / 2; ra.y = by + (rb.h - ra.h) / 2;
        rb.x = ax + (ra.w - rb.w) / 2; rb.y = ay + (ra.h - rb.h) / 2;
        const candidate = routeArchEdges(edges, nodeRects, zoneBoxes, nodeMap, direction, true);
        const score = scoreOf(candidate);
        const ok = compareRoutedScore(score, bestScore) < 0;
        emit('sibling-swap', bestScore, score, ok, `${a.id}<->${b.id}`);
        if (ok) {
          edgeRoutes = candidate;
          bestScore = score;
          improved = true;
        } else {
          restore(snap);
        }
      }
      if (!improved) break;
    }
  }

  // Tidy alignment-target search. Track/port swaps optimize a fixed node
  // placement; this complementary pass tries the finite, meaningful node
  // translations implied by incident ports. Restrict it to uncontained nodes
  // with at most two edges (external/leaf-adjacent systems), reroute the whole
  // graph for every legal target, and retain only a globally better result.
  if ((hints.quality ?? 'tidy') === 'tidy') {
    const degree = new Map<string, number>();
    for (const e of edges) {
      degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
      degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
    }
    const geometryScore = (routes: ArchEdgeRoute[]): RoutedScore => {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const r of nodeRects.values()) {
        minX = Math.min(minX, r.x); minY = Math.min(minY, r.y);
        maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.h);
      }
      for (const z of zoneBoxes.values()) {
        minX = Math.min(minX, z.x); minY = Math.min(minY, z.y);
        maxX = Math.max(maxX, z.x + z.w); maxY = Math.max(maxY, z.y + z.h);
      }
      return scoreRoutedLayout({
        width: Math.max(0, maxX - minX), height: Math.max(0, maxY - minY),
        nodeRects, zoneBoxes, edgeRoutes: routes,
      } as ArchitectureLayout);
    };
    // Hotfix 11 F3 — contained leaves participate too: a store inside a zone
    // must be able to slide to meet its lane, or the landing keeps a jog no
    // routing pass can remove. Contained moves are bounded to the node's own
    // zone box minus the fitted padding (checked per target below).
    const candidateNodes = nodes.filter((n) => (degree.get(n.id) ?? 0) <= 2);
    const ownZonePadOk = (n: ArchNode, next: { x: number; y: number; w: number; h: number }): boolean => {
      if (!n.zoneId) return true;
      const zb = zoneBoxes.get(n.zoneId);
      if (!zb) return true;
      return next.x >= zb.x + PADDING_SIDE - 0.01
        && next.x + next.w <= zb.x + zb.w - PADDING_SIDE + 0.01
        && next.y >= zb.y + PADDING_TOP - 0.01
        && next.y + next.h <= zb.y + zb.h - PADDING_BOTTOM + 0.01;
    };
    let bestScore = geometryScore(edgeRoutes);
    for (const n of candidateNodes) {
      const rect = nodeRects.get(n.id);
      if (!rect) continue;
      const targets = new Set<number>();
      const addTarget = (base: number) => {
        // A reroute may reverse the two legal slots of a two-edge port group.
        // Explore the center target plus half/full PORT_PITCH neighbours rather
        // than assuming the current offset survives the candidate placement.
        for (const offset of [0, -7, 7, -14, 14]) targets.add(base + offset);
      };
      for (const route of edgeRoutes) {
        if (route.points.length < 2) continue;
        const farCenterTarget = (own: Pt, farId: string) => {
          // Centering target: place this node so the straight lane meets the
          // far component at its side center (lone attachments look anchored).
          const farRect = nodeRects.get(farId);
          if (!farRect) return;
          addTarget((direction === 'LR' ? rect.y : rect.x)
            + (direction === 'LR' ? farRect.y + farRect.h / 2 - own.y : farRect.x + farRect.w / 2 - own.x));
        };
        if (route.edge.from === n.id) {
          const own = route.points[0]!, far = route.points[route.points.length - 1]!;
          addTarget((direction === 'LR' ? rect.y : rect.x)
            + (direction === 'LR' ? far.y - own.y : far.x - own.x));
          farCenterTarget(own, route.edge.to);
        } else if (route.edge.to === n.id) {
          const own = route.points[route.points.length - 1]!, far = route.points[0]!;
          addTarget((direction === 'LR' ? rect.y : rect.x)
            + (direction === 'LR' ? far.y - own.y : far.x - own.x));
          farCenterTarget(own, route.edge.from);
        }
      }
      // Clearance targets (V6.1): when this node's port lane hugs a zone that
      // contains neither it nor its neighbours, try the placements that put
      // the lane a full ZONE_LANE_GAP outside that zone's borders. The
      // routed-score zoneMargin component decides whether the extra clearance
      // is worth it.
      const nodeInZone = (r: ArchNodeRect, z: ArchZoneBox): boolean =>
        r.x >= z.x - 0.01 && r.x + r.w <= z.x + z.w + 0.01
        && r.y >= z.y - 0.01 && r.y + r.h <= z.y + z.h + 0.01;
      for (const z of zoneBoxes.values()) {
        if (nodeInZone(rect, z)) continue;
        if (direction === 'LR') {
          const half = rect.h / 2;
          addTarget(z.y - ZONE_LANE_GAP - half);       // port lane above the zone
          addTarget(z.y + z.h + ZONE_LANE_GAP - half); // port lane below the zone
        } else {
          const half = rect.w / 2;
          addTarget(z.x - ZONE_LANE_GAP - half);
          addTarget(z.x + z.w + ZONE_LANE_GAP - half);
        }
      }
      const original = direction === 'LR' ? rect.y : rect.x;
      // `cur` tracks the accepted position: an improvement is kept and the
      // remaining targets still get a shot (a nearer target may fix a small
      // defect while a farther one — e.g. full zone clearance — fixes more).
      let cur = original;
      const isFreeFloating = (o: ArchNodeRect): boolean =>
        (degree.get(o.id) ?? 0) === 0
        && ![...zoneBoxes.values()].some((z) => o.x >= z.x - 0.01 && o.x + o.w <= z.x + z.w + 0.01
          && o.y >= z.y - 0.01 && o.y + o.h <= z.y + z.h + 0.01);
      for (const target of [...targets].sort((a, b) => Math.abs(a - original) - Math.abs(b - original))) {
        const delta = target - cur;
        if (Math.abs(delta) < 0.5 || Math.abs(target - original) > 96) continue;
        if (!ownZonePadOk(n, direction === 'LR' ? { ...rect, y: target } : { ...rect, x: target })) continue;
        // Plan the move together with any free-floating neighbours (no edges,
        // outside every zone) it would crowd — a stacked orphan rides along by
        // the same delta instead of blocking e.g. a lone-arrow centering.
        // Anything with edges or zone membership is a hard blocker.
        const planned = new Map<string, number>([[n.id, target]]);
        const rectAt = (o: ArchNodeRect, v: number) =>
          (direction === 'LR' ? { ...o, y: v } : { ...o, x: v });
        const queue: Array<{ o: ArchNodeRect; v: number }> = [{ o: rect, v: target }];
        let blocked = false;
        while (queue.length > 0 && !blocked) {
          const { o: moved, v } = queue.shift()!;
          const box = rectAt(moved, v);
          for (const o of nodeRects.values()) {
            if (planned.has(o.id)) continue;
            const crowds = box.x < o.x + o.w + 8 && o.x < box.x + box.w + 8
              && box.y < o.y + o.h + 8 && o.y < box.y + box.h + 8;
            if (!crowds) continue;
            if (planned.size >= 8 || !isFreeFloating(o)) { blocked = true; break; }
            const ov = (direction === 'LR' ? o.y : o.x) + delta;
            planned.set(o.id, ov);
            queue.push({ o, v: ov });
          }
        }
        if (blocked) continue;
        const entersZone = [...planned.entries()].some(([id, v]) => {
          const o = nodeRects.get(id)!;
          const next = rectAt(o, v);
          return [...zoneBoxes.values()].some((z) => {
            const before = o.x < z.x + z.w && z.x < o.x + o.w
              && o.y < z.y + z.h && z.y < o.y + o.h;
            const after = next.x < z.x + z.w && z.x < next.x + next.w
              && next.y < z.y + z.h && z.y < next.y + next.h;
            return after && !before;
          });
        });
        if (entersZone) continue;

        const prev = new Map([...planned.keys()].map((id) => {
          const o = nodeRects.get(id)!;
          return [id, direction === 'LR' ? o.y : o.x] as const;
        }));
        for (const [id, v] of planned) {
          const o = nodeRects.get(id)!;
          if (direction === 'LR') o.y = v; else o.x = v;
        }
        const candidateRoutes = edgeRoutes.map((route) => {
          const pts = route.points.map((p) => ({ ...p }));
          if (route.edge.from === n.id && pts.length >= 2) {
            if (direction === 'LR') { pts[0]!.y += delta; pts[1]!.y += delta; }
            else { pts[0]!.x += delta; pts[1]!.x += delta; }
          } else if (route.edge.to === n.id && pts.length >= 2) {
            const last = pts.length - 1;
            if (direction === 'LR') { pts[last]!.y += delta; pts[last - 1]!.y += delta; }
            else { pts[last]!.x += delta; pts[last - 1]!.x += delta; }
          }
          return makeRoute(route.edge, collapseRoute(pts));
        });
        const allCandidatePts = candidateRoutes.map((r) => r.points);
        for (const route of candidateRoutes) {
          if (!route.edge.label || route.labelW <= 0) continue;
          const anchor = clearLabelAnchor(route.points, allCandidatePts, route.labelW);
          route.labelX = anchor.x;
          route.labelY = anchor.y;
        }
        decollideLabels(candidateRoutes);
        const score = geometryScore(candidateRoutes);
        if (compareRoutedScore(score, bestScore) < 0) {
          emit('translate', bestScore, score, true, n.id);
          edgeRoutes = candidateRoutes;
          bestScore = score;
          cur = target;
          continue;
        }
        emit('translate', bestScore, score, false, n.id);
        for (const [id, v] of prev) {
          const o = nodeRects.get(id)!;
          if (direction === 'LR') o.y = v; else o.x = v;
        }
      }
    }

    // B3 — resize-to-straighten (engine.md §1.3.3/§4.3). The third repair move:
    // grow a node along the cross axis so its incident ports reach their far
    // endpoints and the bends disappear. Answers the original user report —
    // “the bend can be optimized by simply resizing the API service”. Unlike a
    // translation (which moves the whole node and can only align one of several
    // fanned edges), growing lets each incident port slide independently to its
    // own target within the widened legal band. Bounded by RESIZE_MAX_RATIO so
    // shapes stay recognizable; person/actor are excluded (a stretched human
    // figure distorts). Score-guarded exactly like translation.
    {
      const snapshotRects = () => new Map([...nodeRects.values()].map((r) => [r.id, { ...r }] as const));
      const restoreRects = (snap: Map<string, ArchNodeRect>) => {
        for (const r of nodeRects.values()) Object.assign(r, snap.get(r.id));
      };
      const sideOf = (r: ArchNodeRect, p: Pt): Side => nearestSide(r, p);
      const crossOf = (p: Pt) => (direction === 'LR' ? p.y : p.x);
      // Rule guard: the resize may improve the routed score (bends ranked above
      // length) yet trade off a lower rule (e.g. I7 label clearance). engine.md
      // §6 forbids weakening any I-rule, so a resize is accepted only when it
      // regresses no rule vs the pre-resize layout — the same discipline B2 uses.
      const baseRule = auditArchitecture({
        width: 0, height: 0, nodeRects, zoneBoxes, edgeRoutes,
      } as ArchitectureLayout).perRule;
      let baseRuleState = baseRule;
      const regressesRule = (routes: ArchEdgeRoute[]): boolean => {
        const a = auditArchitecture({
          width: 0, height: 0, nodeRects, zoneBoxes, edgeRoutes: routes,
        } as ArchitectureLayout).perRule;
        return (Object.keys(a) as (keyof typeof a)[]).some((k) => a[k] > baseRuleState[k]);
      };
      // Per-shape resize ceiling. Person/actor keep ratio 1 (excluded); every
      // other shape may grow to RESIZE_MAX_RATIO× its measured cross-axis size.
      const resizeRatio = (kind: ArchNode['kind']): number =>
        kind === 'person' || kind === 'actor' ? 1 : RESIZE_MAX_RATIO;
      const collidesSibling = (id: string, box: { x: number; y: number; w: number; h: number }): boolean => {
        for (const o of nodeRects.values()) {
          if (o.id === id) continue;
          if (box.x < o.x + o.w + 8 && o.x < box.x + box.w + 8
            && box.y < o.y + o.h + 8 && o.y < box.y + box.h + 8) return true;
        }
        return false;
      };
      // Straighten one incident edge against a resized node: align the node's
      // own port to the far endpoint's cross coordinate (clamped to the port
      // band on the resized node's side), producing a straight 2-point route
      // when the far side faces it. Returns the new own-port cross or null.
      let resizeBudget = 4;
      for (const n of nodes) {
        if (resizeBudget <= 0) break;
        const ratio = resizeRatio(n.kind);
        if (ratio <= 1) continue; // person/actor excluded
        const rect = nodeRects.get(n.id);
        if (!rect) continue;
        // Incident bent edges on the flow-facing side of this node.
        const incident = edgeRoutes
          .map((route, ri) => ({ route, ri }))
          .filter(({ route }) => route.points.length >= 2
            && (route.edge.from === n.id || route.edge.to === n.id));
        const bent = incident.filter(({ route }) => route.points.length > 2);
        if (bent.length === 0) continue;
        // The cross coordinates each incident port would need to be straight.
        const wants: number[] = [];
        for (const { route } of incident) {
          const isFrom = route.edge.from === n.id;
          const own = isFrom ? route.points[0]! : route.points[route.points.length - 1]!;
          const far = isFrom ? route.points[route.points.length - 1]! : route.points[0]!;
          const side = sideOf(rect, own);
          if (isVertSide(side) !== (direction === 'LR')) { wants.length = 0; break; }
          wants.push(crossOf(far));
        }
        if (wants.length === 0) continue;
        // Required cross-axis span to seat every incident port at its target,
        // plus corner keep-out. Grow symmetrically to cover it, capped.
        const curSize = direction === 'LR' ? rect.h : rect.w;
        const wantLo = Math.min(...wants), wantHi = Math.max(...wants);
        const needSpan = (wantHi - wantLo) + CORNER_KEEPOUT * 2 + 8;
        const maxSize = curSize * ratio;
        const grownSize = Math.min(maxSize, Math.max(curSize, needSpan));
        if (grownSize <= curSize + 0.5) continue; // no growth needed/allowed
        // Center the grown node on the midpoint of the wanted ports so the
        // fan straddles them symmetrically.
        const wantMid = (wantLo + wantHi) / 2;
        const snap = snapshotRects();
        if (direction === 'LR') {
          rect.h = grownSize;
          rect.y = wantMid - grownSize / 2;
        } else {
          rect.w = grownSize;
          rect.x = wantMid - grownSize / 2;
        }
        const grownBox = { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
        if (collidesSibling(n.id, grownBox) || !ownZonePadOk(n, grownBox)) { restoreRects(snap); continue; }
        resizeBudget--;
        // Straighten each incident edge by aligning its own port to its far
        // cross, clamped into the resized band; far-facing edges become a
        // clean 2-point straight run, others keep their shape but re-land.
        const candidateRoutes = edgeRoutes.map((route) => {
          const isFrom = route.edge.from === n.id, isTo = route.edge.to === n.id;
          if ((!isFrom && !isTo) || route.points.length < 2) {
            return makeRoute(route.edge, route.points.map((p) => ({ ...p })));
          }
          const own = isFrom ? route.points[0]! : route.points[route.points.length - 1]!;
          const far = isFrom ? route.points[route.points.length - 1]! : route.points[0]!;
          const side = sideOf(rect, own);
          const band = legalPortZone(n.kind, rect, side, !!n.icon);
          const target = band
            ? Math.max(band.lo, Math.min(band.hi, crossOf(far)))
            : crossOf(far);
          const pts = route.points.map((p) => ({ ...p }));
          const ownIdx = isFrom ? 0 : pts.length - 1;
          const farCross = crossOf(far);
          // Straight only when the aligned own port meets the far cross; else
          // keep the elbow but re-seat the own port + its neighbour.
          if (Math.abs(target - farCross) < 0.5) {
            const op = archPortPoint(rect, n.kind, side, target, !!n.icon);
            return makeRoute(route.edge, collapseRoute([
              isFrom ? op : far, isFrom ? far : op,
            ]));
          }
          // A 2-point route that can't reach the far cross would go diagonal
          // if only its own endpoint moved — leave it untouched.
          if (pts.length < 3) {
            return makeRoute(route.edge, pts);
          }
          const op = archPortPoint(rect, n.kind, side, target, !!n.icon);
          // Re-seat the own port AND drag its neighbour bend along the cross
          // axis, so the approach segment stays perpendicular to the side
          // (the endpoint alone sliding along the side would go diagonal).
          const nbIdx = isFrom ? 1 : pts.length - 2;
          if (direction === 'LR') { pts[ownIdx]!.x = op.x; pts[ownIdx]!.y = op.y; pts[nbIdx]!.y = op.y; }
          else { pts[ownIdx]!.x = op.x; pts[ownIdx]!.y = op.y; pts[nbIdx]!.x = op.x; }
          return makeRoute(route.edge, collapseRoute(pts));
        });
        const allPts = candidateRoutes.map((r) => r.points);
        for (const route of candidateRoutes) {
          if (!route.edge.label || route.labelW <= 0) continue;
          const anchor = clearLabelAnchor(route.points, allPts, route.labelW);
          route.labelX = anchor.x; route.labelY = anchor.y;
        }
        decollideLabels(candidateRoutes);
        const candScore = geometryScore(candidateRoutes);
        const ok = compareRoutedScore(candScore, bestScore) < 0 && !regressesRule(candidateRoutes)
          && routesOrthogonal(candidateRoutes);
        emit('resize', bestScore, candScore, ok, n.id);
        if (ok) {
          edgeRoutes = candidateRoutes;
          bestScore = candScore;
          baseRuleState = auditArchitecture({
            width: 0, height: 0, nodeRects, zoneBoxes, edgeRoutes,
          } as ArchitectureLayout).perRule;
        } else {
          restoreRects(snap);
        }
      }
    }

    // Final legal-port alignment search for short Z routes. Layout/routing
    // feedback may invalidate an earlier snap without changing node geometry;
    // try either endpoint at the opposite port coordinate and keep the change
    // only when the complete routed score improves.
    const endpointSide = (r: ArchNodeRect, p: Pt): Side => {
      const distances: [Side, number][] = [
        ['left', Math.abs(p.x - r.x)], ['right', Math.abs(p.x - (r.x + r.w))],
        ['top', Math.abs(p.y - r.y)], ['bottom', Math.abs(p.y - (r.y + r.h))],
      ];
      distances.sort((a, b) => a[1] - b[1]);
      return distances[0]![0];
    };
    const relabel = (routes: ArchEdgeRoute[]) => {
      const allPts = routes.map((r) => r.points);
      for (const route of routes) {
        if (!route.edge.label || route.labelW <= 0) continue;
        const anchor = clearLabelAnchor(route.points, allPts, route.labelW);
        route.labelX = anchor.x;
        route.labelY = anchor.y;
      }
      decollideLabels(routes);
    };
    for (let ri = 0; ri < edgeRoutes.length; ri++) {
      const route = edgeRoutes[ri]!;
      if (route.points.length !== 4) continue;
      const s = route.points[0]!, d = route.points[3]!;
      const jog = direction === 'LR' ? d.y - s.y : d.x - s.x;
      if (Math.abs(jog) < 0.5 || Math.abs(jog) > 24) continue;
      for (const which of ['dst', 'src'] as const) {
        const nodeId = which === 'dst' ? route.edge.to : route.edge.from;
        const rect = nodeRects.get(nodeId);
        if (!rect) continue;
        const endpoint = which === 'dst' ? d : s;
        const side = endpointSide(rect, endpoint);
        const target = direction === 'LR'
          ? (which === 'dst' ? s.y : d.y)
          : (which === 'dst' ? s.x : d.x);
        const zone = legalPortZone(nodeMap.get(nodeId)?.kind ?? 'node', rect, side);
        if (!zone || target < zone.lo - 0.01 || target > zone.hi + 0.01) continue;
        const portOccupied = edgeRoutes.some((other, oi) => {
          if (oi === ri || other.points.length < 2) return false;
          const checks: Pt[] = [];
          if (other.edge.from === nodeId) checks.push(other.points[0]!);
          if (other.edge.to === nodeId) checks.push(other.points[other.points.length - 1]!);
          return checks.some((p) => endpointSide(rect, p) === side
            && Math.abs((direction === 'LR' ? p.y : p.x) - target) < PORT_PITCH - 0.01);
        });
        if (portOccupied) continue;
        const candidateRoutes = edgeRoutes.map((r, i) => {
          if (i !== ri) return makeRoute(r.edge, r.points.map((p) => ({ ...p })));
          const pts = r.points.map((p) => ({ ...p }));
          if (which === 'dst') {
            if (direction === 'LR') { pts[2]!.y = target; pts[3]!.y = target; }
            else { pts[2]!.x = target; pts[3]!.x = target; }
          } else if (direction === 'LR') { pts[0]!.y = target; pts[1]!.y = target; }
          else { pts[0]!.x = target; pts[1]!.x = target; }
          return makeRoute(r.edge, collapseRoute(pts));
        });
        relabel(candidateRoutes);
        const score = geometryScore(candidateRoutes);
        if (compareRoutedScore(score, bestScore) < 0) {
          emit('z-snap', bestScore, score, true, `${route.edge.from}->${route.edge.to}`);
          edgeRoutes = candidateRoutes;
          bestScore = score;
          break;
        }
        emit('z-snap', bestScore, score, false, `${route.edge.from}->${route.edge.to}`);
      }
    }

    // Lone-attachment recentering: slide a whole straight edge so a side's
    // single arrow meets that side's center. The far endpoint must stay
    // inside its own legal port band and clear of sibling ports; the change
    // is kept only when the complete routed score improves (offCenter ranks
    // above length, so a legal recentering always wins).
    for (let ri = 0; ri < edgeRoutes.length; ri++) {
      const route = edgeRoutes[ri]!;
      if (route.points.length !== 2) continue;
      const a = route.points[0]!, b = route.points[1]!;
      const straightAcross = direction === 'LR'
        ? Math.abs(a.y - b.y) < 0.25 : Math.abs(a.x - b.x) < 0.25;
      if (!straightAcross) continue;
      const attachmentsOn = (nodeId: string, rect: ArchNodeRect, side: Side, skip: number): Pt[] => {
        const pts: Pt[] = [];
        edgeRoutes.forEach((other, oi) => {
          if (oi === skip || other.points.length < 2) return;
          if (other.edge.from === nodeId) pts.push(other.points[0]!);
          if (other.edge.to === nodeId) pts.push(other.points[other.points.length - 1]!);
        });
        return pts.filter((p) => endpointSide(rect, p) === side);
      };
      for (const which of ['dst', 'src'] as const) {
        const nodeId = which === 'dst' ? route.edge.to : route.edge.from;
        const farId = which === 'dst' ? route.edge.from : route.edge.to;
        const rect = nodeRects.get(nodeId), farRect = nodeRects.get(farId);
        if (!rect || !farRect) continue;
        const own = which === 'dst' ? b : a;
        const far = which === 'dst' ? a : b;
        const side = endpointSide(rect, own);
        if (isVertSide(side) !== (direction === 'LR')) continue;
        if (attachmentsOn(nodeId, rect, side, ri).length > 0) continue; // not a lone arrow
        const center = direction === 'LR' ? rect.y + rect.h / 2 : rect.x + rect.w / 2;
        const dv = center - (direction === 'LR' ? own.y : own.x);
        if (Math.abs(dv) < 1) continue;
        // Both endpoints must stay inside their legal port bands; when the far
        // band cuts the perfect centering short, take as much of it as fits
        // (a 1-2px residue disappears inside the offCenter tolerance).
        const farSide = endpointSide(farRect, far);
        const farZone = legalPortZone(nodeMap.get(farId)?.kind ?? 'node', farRect, farSide);
        const ownZone = legalPortZone(nodeMap.get(nodeId)?.kind ?? 'node', rect, side);
        if (!ownZone || !farZone) continue;
        const ownAt = direction === 'LR' ? own.y : own.x;
        const farAt = direction === 'LR' ? far.y : far.x;
        const lo = Math.max(ownZone.lo - ownAt, farZone.lo - farAt);
        const hi = Math.min(ownZone.hi - ownAt, farZone.hi - farAt);
        const dv2 = Math.max(lo, Math.min(hi, dv));
        if (!(dv2 > lo - 0.01 && dv2 < hi + 0.01) || Math.abs(dv2) < 1) continue;
        const farBlocked = attachmentsOn(farId, farRect, farSide, ri)
          .some((p) => Math.abs((direction === 'LR' ? p.y : p.x) - (farAt + dv2)) < PORT_PITCH - 0.01);
        if (farBlocked) continue;
        const candidateRoutes = edgeRoutes.map((r, i) => {
          if (i !== ri) return makeRoute(r.edge, r.points.map((p) => ({ ...p })));
          const pts = r.points.map((p) => (direction === 'LR' ? { x: p.x, y: p.y + dv2 } : { x: p.x + dv2, y: p.y }));
          return makeRoute(r.edge, pts);
        });
        relabel(candidateRoutes);
        const score = geometryScore(candidateRoutes);
        if (compareRoutedScore(score, bestScore) < 0) {
          emit('recenter', bestScore, score, true, `${route.edge.from}->${route.edge.to}`);
          edgeRoutes = candidateRoutes;
          bestScore = score;
          break;
        }
        emit('recenter', bestScore, score, false, `${route.edge.from}->${route.edge.to}`);
      }
    }
  }

  // Hotfix 13 W2 — audit-driven repair loop (the fixed-point pass). The
  // surviving violations are classes RoutedScore doesn't rank (I5 stub length,
  // I7 label distance, I4b near-collinear runs, I4c zone-lane gap). No single
  // extra pass fixes five unrelated classes; instead the audit itself drives a
  // repair loop that terminates at a fixed point. Every accepted repair is a
  // strict Pareto improvement on the rule vector (no class may increase, total
  // strictly decreases) and may not regress crossings (O1 guard) — so the loop
  // can only help and the ratchet holds by construction.
  let runRepairLoop: (() => void) | undefined;
  if (repairLoop && (hints.quality ?? 'tidy') === 'tidy') {
    // Snapshot BOTH nodeRects and zoneBoxes: reroute() → routeArchEdges
    // mutates zone geometry too (planner V3 feedback), and a rejected repair
    // that restored only node rects would leave every later candidate — and
    // the final layout — evaluated against silently drifted zone boxes.
    const snapRects = () => ({
      nodes: new Map([...nodeRects.values()].map((r) => [r.id, { ...r }] as const)),
      zones: new Map([...zoneBoxes.values()].map((z) => [z.id, { ...z }] as const)),
    });
    const restoreRects = (s: ReturnType<typeof snapRects>) => {
      for (const r of nodeRects.values()) Object.assign(r, s.nodes.get(r.id));
      for (const z of zoneBoxes.values()) Object.assign(z, s.zones.get(z.id));
    };
    const relabelAll = (routes: ArchEdgeRoute[]) => {
      const allPts = routes.map((r) => r.points);
      for (const r of routes) {
        if (!r.edge.label || r.labelW <= 0) continue;
        const a = clearLabelAnchor(r.points, allPts, r.labelW);
        r.labelX = a.x; r.labelY = a.y;
      }
      decollideLabels(routes);
    };
    // Reroute cap is a runaway safeguard ONLY (generation time is explicitly
    // not a concern — engine.md non-goals). It must never starve later rule
    // classes: at 8 it was exhausted by I4b/I4c attempts before I5 ever ran,
    // and every I5 repair silently no-oped because all of them end in
    // reroute(). Sized to the repair budget so it cannot bind first.
    let rerouteBudget = 64;
    const reroute = (): ArchEdgeRoute[] | null => {
      if (rerouteBudget <= 0) return null;
      rerouteBudget--;
      const r = routeArchEdges(edges, nodeRects, zoneBoxes, nodeMap, direction, true);
      relabelAll(r);
      return r;
    };
    const ownZonePadOk = (n: ArchNode, next: { x: number; y: number; w: number; h: number }): boolean => {
      if (!n.zoneId) return true;
      const zb = zoneBoxes.get(n.zoneId);
      if (!zb) return true;
      return next.x >= zb.x + PADDING_SIDE - 0.01
        && next.x + next.w <= zb.x + zb.w - PADDING_SIDE + 0.01
        && next.y >= zb.y + PADDING_TOP - 0.01
        && next.y + next.h <= zb.y + zb.h - PADDING_BOTTOM + 0.01;
    };
    const collidesSibling = (id: string, box: { x: number; y: number; w: number; h: number }): boolean => {
      for (const o of nodeRects.values()) {
        if (o.id === id) continue;
        if (box.x < o.x + o.w + 8 && o.x < box.x + box.w + 8
          && box.y < o.y + o.h + 8 && o.y < box.y + box.h + 8) return true;
      }
      return false;
    };
    const crossOf = (p: Pt) => (direction === 'LR' ? p.y : p.x);
    // Shortest segment across all routes (route-grammar floor is 4px; the
    // audit has no rule for it, so repairs must not create tiny jogs).
    const minSegOf = (routes: ArchEdgeRoute[]): number => {
      let m = Infinity;
      for (const r of routes) {
        for (let i = 1; i < r.points.length; i++) {
          const len = Math.abs(r.points[i]!.x - r.points[i - 1]!.x)
            + Math.abs(r.points[i]!.y - r.points[i - 1]!.y);
          if (len > 0.01) m = Math.min(m, len);
        }
      }
      return m;
    };
    // Mirrors the H4 routing-quality invariant: two distinct edges must not
    // attach to one node at the exact same port point.
    const portsDistinct = (routes: ArchEdgeRoute[]): boolean => {
      const seen = new Map<string, Set<string>>();
      for (const r of routes) {
        const first = r.points[0]!, last = r.points[r.points.length - 1]!;
        for (const [nodeId, pt] of [[r.edge.from, first], [r.edge.to, last]] as const) {
          const k = `${Math.round(pt.x * 2)},${Math.round(pt.y * 2)}`;
          if (!seen.has(nodeId)) seen.set(nodeId, new Set());
          if (seen.get(nodeId)!.has(k)) return false;
          seen.get(nodeId)!.add(k);
        }
      }
      return true;
    };
    const LABEL_END_PAD = 14; // mirror of route.ts clearLabelAnchor END_PAD (I7)
    const TRACK_CLEAR = 12;   // mirror of channel.ts / audit.ts (I4b)
    const LANDING_MIN = 36;   // mirror of audit.ts (I5)
    const routeOf = (from: string, to: string) => edgeRoutes.find((r) => r.edge.from === from && r.edge.to === to);

    const RULE_ORDER: RuleId[] = ['I1', 'I2', 'I3', 'I4a', 'I4b', 'I4c', 'I5', 'I6', 'I7', 'I8'];
    const ruleRank = (r: RuleId) => RULE_ORDER.indexOf(r);
    const totalOf = (a: RuleAudit) => Object.values(a.perRule).reduce((s, v) => s + v, 0);
    // Per-class magnitude sums: a repair must not deepen a class it doesn't
    // count-change (e.g. shrink a 20px stub to 4px — same I5 count, far worse).
    const magSumOf = (a: RuleAudit, r: RuleId) =>
      a.violations.reduce((s, v) => s + (v.rule === r ? (v.magnitude ?? 0) : 0), 0);
    const keyOf = (v: RuleViolation) =>
      `${v.rule}|${v.edge ? v.edge.join('>') : ''}|${v.node ?? ''}|${v.zone ?? ''}|${v.at ? Math.round(v.at.x) + ',' + Math.round(v.at.y) : ''}`;
    const targetOf = (v: RuleViolation) => v.node ?? (v.edge ? v.edge.join('>') : '') ?? v.zone ?? '';

    // Targeted node translate: move the node on the cross axis and patch its
    // incident edges' endpoint + neighbour bend (the same orthogonality-safe
    // patch the tidy translate pass uses). Deliberately NOT a planner rerun:
    // a full routeArchEdges from post-tidy positions violates the planner's
    // band assumptions and routes through nodes — it never passes the guard.
    const tryTranslateCross = (nodeId: string, delta: number): ArchEdgeRoute[] | null => {
      const n = nodeMap.get(nodeId); const rect = nodeRects.get(nodeId);
      if (!n || !rect || Math.abs(delta) < 0.5) return null;
      const next = direction === 'LR' ? { ...rect, y: rect.y + delta } : { ...rect, x: rect.x + delta };
      if (!ownZonePadOk(n, next) || collidesSibling(nodeId, next)) return null;
      if (direction === 'LR') rect.y += delta; else rect.x += delta;
      const cand = edgeRoutes.map((route) => {
        const pts = route.points.map((p) => ({ ...p }));
        if (route.edge.from === nodeId && pts.length >= 2) {
          if (direction === 'LR') { pts[0]!.y += delta; pts[1]!.y += delta; }
          else { pts[0]!.x += delta; pts[1]!.x += delta; }
        } else if (route.edge.to === nodeId && pts.length >= 2) {
          const last = pts.length - 1;
          if (direction === 'LR') { pts[last]!.y += delta; pts[last - 1]!.y += delta; }
          else { pts[last]!.x += delta; pts[last - 1]!.x += delta; }
        }
        return makeRoute(route.edge, collapseRoute(pts));
      });
      relabelAll(cand);
      return cand;
    };

    const repairsFor = (v: RuleViolation): (() => ArchEdgeRoute[] | null)[] => {
      const edge = v.edge;
      const route = edge ? routeOf(edge[0]!, edge[1]!) : undefined;
      if (v.rule === 'I5' && route && v.node) {
        const pts = route.points;
        const isFrom = route.edge.from === v.node;
        const own = isFrom ? pts[0]! : pts[pts.length - 1]!;
        const far = isFrom ? pts[pts.length - 1]! : pts[0]!;
        // Jog-merge: a short stub usually ends in a small perpendicular jog
        // onto a longer run. Translating the node so its port lines up with
        // the run AFTER the jog merges stub+jog into one long run. (Aligning
        // with the far endpoint instead — the old delta — moves the node by
        // the whole corridor offset and fixes nothing: the stub run lies on
        // the MAIN axis, which a cross translate doesn't touch.)
        const jogMerge = (): ArchEdgeRoute[] | null => {
          if (pts.length < 4) return null;
          const after = isFrom ? pts[2]! : pts[pts.length - 3]!;
          return tryTranslateCross(v.node!, crossOf(after) - crossOf(own));
        };
        // Push-bend: when the stub is short because the adjacent perpendicular
        // run sits too close to the node, shift that run outward (both bend
        // points, staying orthogonal) until the stub reaches LANDING_MIN.
        const pushBend = (): ArchEdgeRoute[] | null => {
          if (pts.length < 4) return null; // adjacent run must be interior
          const bendA = isFrom ? 1 : pts.length - 3;
          const stub = Math.abs(pts[bendA]!.x - own.x) + Math.abs(pts[bendA]!.y - own.y);
          const need = LANDING_MIN - stub;
          if (need <= 0) return null;
          const horizontalStub = Math.abs(pts[bendA]!.y - own.y) < 0.25;
          const sign = horizontalStub
            ? Math.sign(pts[bendA]!.x - own.x) : Math.sign(pts[bendA]!.y - own.y);
          if (sign === 0) return null;
          const ri = edgeRoutes.indexOf(route);
          if (ri < 0) return null;
          const cand = edgeRoutes.map((rr, k) => k === ri
            ? makeRoute(rr.edge, rr.points.map((p) => ({ ...p })))
            : { ...rr });
          const me = cand[ri]!;
          const a = me.points[bendA]!, b = me.points[bendA + 1]!;
          if (horizontalStub) { a.x += sign * need; b.x += sign * need; }
          else { a.y += sign * need; b.y += sign * need; }
          me.points = collapseRoute(me.points);
          relabelAll(cand);
          return cand;
        };
        const delta = crossOf(far) - crossOf(own);
        const resize = (): ArchEdgeRoute[] | null => {
          const n = nodeMap.get(v.node!)!; const rect = nodeRects.get(v.node!)!;
          if (n.kind === 'person' || n.kind === 'actor') return null;
          const side = nearestSide(rect, own);
          if (isVertSide(side) !== (direction === 'LR')) return null;
          const band = legalPortZone(n.kind, rect, side, !!n.icon);
          if (!band) return null;
          const want = crossOf(far);
          if (want > band.lo - 0.5 && want < band.hi + 0.5) return null;
          const curSize = direction === 'LR' ? rect.h : rect.w;
          const maxSize = curSize * RESIZE_MAX_RATIO;
          const need = want < band.lo ? band.lo - want : want - band.hi;
          const grown = Math.min(maxSize, curSize + need * 2 + 4);
          if (grown <= curSize + 0.5) return null;
          if (direction === 'LR') { rect.y -= (grown - curSize) / 2; rect.h = grown; }
          else { rect.x -= (grown - curSize) / 2; rect.w = grown; }
          const box = { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
          if (collidesSibling(v.node!, box) || !ownZonePadOk(n, box)) return null;
          return reroute();
        };
        return [jogMerge, pushBend, () => tryTranslateCross(v.node!, delta), resize, reroute];
      }
      if (v.rule === 'I6' && v.node) {
        const recenter = (): ArchEdgeRoute[] | null => {
          const rect = nodeRects.get(v.node!);
          if (!rect) return null;
          const lone = edgeRoutes.find((r) => r.points.length === 2 && (r.edge.from === v.node || r.edge.to === v.node));
          if (!lone) return null;
          const isFrom = lone.edge.from === v.node;
          const own = isFrom ? lone.points[0]! : lone.points[1]!;
          const side = nearestSide(rect, own);
          if (isVertSide(side) !== (direction === 'LR')) return null;
          const center = direction === 'LR' ? rect.y + rect.h / 2 : rect.x + rect.w / 2;
          const dv = center - crossOf(own);
          if (Math.abs(dv) < 1) return null;
          const cand = edgeRoutes.map((r) => {
            if (r !== lone) return makeRoute(r.edge, r.points.map((p) => ({ ...p })));
            const pts = r.points.map((p) => (direction === 'LR' ? { x: p.x, y: p.y + dv } : { x: p.x + dv, y: p.y }));
            return makeRoute(r.edge, pts);
          });
          relabelAll(cand);
          return cand;
        };
        const translateCenter = (): ArchEdgeRoute[] | null => {
          const rect = nodeRects.get(v.node!); if (!rect) return null;
          const lone = edgeRoutes.find((r) => r.edge.from === v.node || r.edge.to === v.node);
          if (!lone || lone.points.length < 2) return null;
          const isFrom = lone.edge.from === v.node;
          const own = isFrom ? lone.points[0]! : lone.points[lone.points.length - 1]!;
          const side = nearestSide(rect, own);
          if (isVertSide(side) !== (direction === 'LR')) return null;
          const center = direction === 'LR' ? rect.y + rect.h / 2 : rect.x + rect.w / 2;
          return tryTranslateCross(v.node!, center - crossOf(own));
        };
        return [recenter, translateCenter, reroute];
      }
      if (v.rule === 'I4c' && edge && v.zone) {
        const nudge = (): ArchEdgeRoute[] | null => {
          const zb = zoneBoxes.get(v.zone!); if (!zb || !edge) return null;
          const r0 = nodeRects.get(edge[0]!), r1 = nodeRects.get(edge[1]!);
          const pick = r0 && r1
            ? (Math.abs(crossOf({ x: r0.x + r0.w / 2, y: r0.y + r0.h / 2 }) - (direction === 'LR' ? zb.y : zb.x))
              < Math.abs(crossOf({ x: r1.x + r1.w / 2, y: r1.y + r1.h / 2 }) - (direction === 'LR' ? zb.y : zb.x))
                ? edge[0]! : edge[1]!)
            : (r0 ? edge[0]! : edge[1]!);
          const rect = nodeRects.get(pick); if (!rect) return null;
          const cz = direction === 'LR' ? rect.y + rect.h / 2 : rect.x + rect.w / 2;
          const zc = direction === 'LR' ? zb.y + zb.h / 2 : zb.x + zb.w / 2;
          const delta = cz < zc ? -TRACK_PITCH : TRACK_PITCH;
          return tryTranslateCross(pick, delta);
        };
        // §1.3 repair order: geometry moves before routing tricks.
        return [nudge, reroute];
      }
      if (v.rule === 'I4b' && edge) {
        // Targeted lane separation: recompute the worst hug involving this
        // edge from the live routes, then shift the offending straight run
        // (or its partner's) away by TRACK_PITCH — moving both bend points of
        // the run keeps everything orthogonal. A global reroute re-solves the
        // whole diagram and essentially never passes the Pareto guard, so it
        // is the last resort, not the only move.
        interface HugSeg { route: ArchEdgeRoute; si: number; track: number; lo: number; hi: number; vert: boolean; }
        const segsOf = (route: ArchEdgeRoute): HugSeg[] => {
          const out: HugSeg[] = [];
          for (let i = 0; i < route.points.length - 1; i++) {
            const a = route.points[i]!, b = route.points[i + 1]!;
            if (Math.abs(a.x - b.x) < 0.25 && Math.abs(a.y - b.y) < 0.25) continue;
            const vert = Math.abs(a.x - b.x) < 0.25;
            out.push({
              route, si: i, vert, track: vert ? a.x : a.y,
              lo: vert ? Math.min(a.y, b.y) : Math.min(a.x, b.x),
              hi: vert ? Math.max(a.y, b.y) : Math.max(a.x, b.x),
            });
          }
          return out;
        };
        const mine = routeOf(edge[0]!, edge[1]!);
        if (!mine) return [reroute];
        let bestPair: { a: HugSeg; b: HugSeg; overlap: number } | undefined;
        const mySegs = segsOf(mine);
        for (const other of edgeRoutes) {
          if (other === mine) continue;
          for (const sb of segsOf(other)) {
            for (const sa of mySegs) {
              if (sa.vert !== sb.vert) continue;
              const gap = Math.abs(sa.track - sb.track);
              const overlap = Math.min(sa.hi, sb.hi) - Math.max(sa.lo, sb.lo);
              if (gap < 0.5 || gap >= TRACK_CLEAR || overlap <= 8) continue;
              if (!bestPair || overlap > bestPair.overlap) bestPair = { a: sa, b: sb, overlap };
            }
          }
        }
        if (!bestPair) return [reroute];
        // Candidate deltas for separating a run from its partner: both sides
        // of the partner, both a comfortable TRACK_PITCH move and the MINIMAL
        // legal move (barely past TRACK_CLEAR) — tight corridors (a third
        // lane on one side, a zone-border band on the other) often admit only
        // the minimal slot.
        const deltasFor = (seg: HugSeg, partner: HugSeg): number[] => {
          const gap = Math.abs(seg.track - partner.track);
          const away = seg.track >= partner.track ? 1 : -1;
          const out = [
            away * TRACK_PITCH,
            away * (TRACK_CLEAR + 1 - gap),
            -away * (gap + TRACK_PITCH),
            -away * (gap + TRACK_CLEAR + 1),
          ].filter((d, i, arr) => Math.abs(d) > 0.5 && arr.findIndex((x) => Math.abs(x - d) < 0.5) === i);
          return out;
        };
        const mkShift = (seg: HugSeg, delta: number) => (): ArchEdgeRoute[] | null => {
          const last = seg.route.points.length - 1;
          // Both bend points of the run must be interior — shifting a port
          // point would detach the edge from its node.
          if (seg.si < 1 || seg.si + 1 > last - 1) return null;
          const ri = edgeRoutes.indexOf(seg.route);
          if (ri < 0) return null;
          const cand = edgeRoutes.map((rr, k) => k === ri
            ? makeRoute(rr.edge, rr.points.map((p) => ({ ...p })))
            : { ...rr });
          const me = cand[ri]!;
          const a = me.points[seg.si]!, b = me.points[seg.si + 1]!;
          if (seg.vert) { a.x += delta; b.x += delta; } else { a.y += delta; b.y += delta; }
          me.points = collapseRoute(me.points);
          relabelAll(cand);
          return cand;
        };
        const portOwner = (seg: HugSeg): string | null => {
          const last = seg.route.points.length - 1;
          if (seg.si === 0) return seg.route.edge.from;
          if (seg.si + 1 === last) return seg.route.edge.to;
          return null;
        };
        // Port-slide (§1.3 move tier): a port-leg hug — e.g. one edge
        // departing a node a few px from another edge landing on the facing
        // node, both legs pinned by independent port allocations — can't be
        // fixed by mkShift (no interior bends), and translating the whole
        // node usually breaks higher-ranked rules. Slide the port itself
        // within its legal band, dragging the neighbour bend to stay
        // orthogonal (portsDistinct/I8 in the acceptance guard keep it legal).
        const portSlide = (seg: HugSeg, delta: number) => (): ArchEdgeRoute[] | null => {
          const pts0 = seg.route.points;
          const last = pts0.length - 1;
          if (pts0.length < 3) return null; // straight edge: one end sliding would go diagonal
          const ownIdx = seg.si === 0 ? 0 : (seg.si + 1 === last ? last : -1);
          if (ownIdx < 0) return null; // interior run — mkShift's job
          const nodeId = ownIdx === 0 ? seg.route.edge.from : seg.route.edge.to;
          const n = nodeMap.get(nodeId); const rect = nodeRects.get(nodeId);
          if (!n || !rect) return null;
          const side = nearestSide(rect, pts0[ownIdx]!);
          if (isVertSide(side) !== (direction === 'LR')) return null;
          const want = crossOf(pts0[ownIdx]!) + delta;
          const op = archPortPoint(rect, n.kind, side, want, !!n.icon);
          if (Math.abs(crossOf(op) - want) > 0.5) return null; // clamped — no room in the band
          const ri = edgeRoutes.indexOf(seg.route);
          if (ri < 0) return null;
          const cand = edgeRoutes.map((rr, k) => k === ri
            ? makeRoute(rr.edge, rr.points.map((p) => ({ ...p })))
            : { ...rr });
          const me = cand[ri]!;
          const nb = ownIdx === 0 ? 1 : last - 1;
          me.points[ownIdx]!.x = op.x; me.points[ownIdx]!.y = op.y;
          if (direction === 'LR') me.points[nb]!.y = op.y; else me.points[nb]!.x = op.x;
          me.points = collapseRoute(me.points);
          relabelAll(cand);
          return cand;
        };
        const repairs: (() => ArchEdgeRoute[] | null)[] = [];
        for (const [seg, partner] of [[bestPair.a, bestPair.b], [bestPair.b, bestPair.a]] as const) {
          for (const delta of deltasFor(seg, partner)) repairs.push(mkShift(seg, delta));
        }
        // Port-leg sides: slide the port within its band first; translating
        // the whole node off the corridor is the coarser fallback.
        for (const [seg, partner] of [[bestPair.a, bestPair.b], [bestPair.b, bestPair.a]] as const) {
          if (portOwner(seg)) for (const delta of deltasFor(seg, partner)) {
            repairs.push(portSlide(seg, delta));
          }
        }
        for (const [seg, partner] of [[bestPair.a, bestPair.b], [bestPair.b, bestPair.a]] as const) {
          const owner = portOwner(seg);
          if (owner) for (const delta of deltasFor(seg, partner)) {
            repairs.push(() => tryTranslateCross(owner, delta));
          }
        }
        repairs.push(reroute);
        return repairs;
      }
      if (v.rule === 'I7' && edge) {
        // Every candidate array must SHALLOW-COPY every route: decollideLabels
        // mutates labelX/labelY, and a rejected attempt must not leak label
        // moves into the live edgeRoutes.
        const copyAll = (): ArchEdgeRoute[] => edgeRoutes.map((rr) => ({ ...rr }));
        const reanchor = (): ArchEdgeRoute[] | null => {
          const r = routeOf(edge[0]!, edge[1]!); if (!r || !r.edge.label || r.labelW <= 0) return null;
          const ri = edgeRoutes.indexOf(r);
          const cand = copyAll();
          const me = cand[ri]!;
          // Candidate anchors: every segment midpoint, longest segment first.
          // No minimum-length filter — the audit re-runs on the candidate and
          // is the judge of whether the anchor actually satisfies I7; a hard
          // labelW+28 cutoff left short client edges with no candidates at all.
          const mids: { m: Pt; len: number }[] = [];
          for (let i = 0; i < me.points.length - 1; i++) {
            const a = me.points[i]!, b = me.points[i + 1]!;
            const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
            if (len < 1) continue;
            mids.push({ m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, len });
          }
          mids.sort((x, y) => y.len - x.len);
          // Mirror the audit's I7 measurement exactly: distance from the pill
          // RECTANGLE (not the label center) to each endpoint must clear
          // LABEL_END_PAD — a center-distance filter under-counts by up to
          // labelW/2 and picks anchors the audit still rejects.
          const pillClears = (m: Pt): boolean => {
            const pill = { x: m.x - me.labelW / 2, y: m.y - 8, w: me.labelW, h: 16 };
            for (const ep of [me.points[0]!, me.points[me.points.length - 1]!]) {
              const dx = Math.max(pill.x - ep.x, 0, ep.x - (pill.x + pill.w));
              const dy = Math.max(pill.y - ep.y, 0, ep.y - (pill.y + pill.h));
              if (Math.hypot(dx, dy) < LABEL_END_PAD) return false;
            }
            return true;
          };
          let best: Pt | null = null;
          for (const { m } of mids) {
            if (!pillClears(m)) continue;
            const pill = { x: m.x - me.labelW / 2, y: m.y - 8, w: me.labelW, h: 16 };
            const hits = [...nodeRects.values()].some((n) => n.id !== me.edge.from && n.id !== me.edge.to
              && pill.x < n.x + n.w && n.x < pill.x + pill.w
              && pill.y < n.y + n.h && n.y < pill.y + pill.h);
            if (hits) continue;
            best = m; break;
          }
          if (!best) return null;
          me.labelX = best.x; me.labelY = best.y;
          decollideLabels(cand);
          return cand;
        };
        // ±24, not ±12: the pill is 8px half-height, so a 12px nudge leaves
        // the pill edge 4px from the line — still inside LABEL_END_PAD.
        const perp = (dy: number) => (): ArchEdgeRoute[] | null => {
          const r = routeOf(edge[0]!, edge[1]!); if (!r || !r.edge.label || r.labelW <= 0) return null;
          const ri = edgeRoutes.indexOf(r);
          const cand = copyAll();
          cand[ri]!.labelY += dy;
          decollideLabels(cand);
          return cand;
        };
        return [reanchor, perp(24), perp(-24)];
      }
      // I1/I3/I4a/I8 — invariant-tier, planner-enforced; no cosmetic repair.
      return [];
    };

    // Re-runnable: post-loop stages (separateExternals, zone refit) mutate
    // geometry without an audit guard and can re-break repaired rules, so the
    // loop runs once here and once again after those stages. The budget is
    // shared across passes; the unrepairable set is fresh per pass (a stage
    // shift can unlock a previously stuck repair).
    let budget = 64;
    runRepairLoop = () => {
      dejog();
      let audit = auditArchitecture({ width: 0, height: 0, nodeRects, zoneBoxes, edgeRoutes } as ArchitectureLayout);
      const unrepairable = new Set<string>();
      while (audit.violations.length > 0 && budget > 0) {
        const remaining = audit.violations.filter((v) => !unrepairable.has(keyOf(v)));
        if (remaining.length === 0) break;
        remaining.sort((a, b) => ruleRank(a.rule) - ruleRank(b.rule) || (b.magnitude ?? 0) - (a.magnitude ?? 0));
        const v = remaining[0]!;
        let accepted = false;
        for (const repair of repairsFor(v)) {
          const snap = snapRects();
          const cand = repair();
          if (!cand) { restoreRects(snap); continue; }
          const next = auditArchitecture({ width: 0, height: 0, nodeRects, zoneBoxes, edgeRoutes: cand } as ArchitectureLayout);
          const ok = totalOf(next) < totalOf(audit)
            && RULE_ORDER.every((r) => next.perRule[r] <= audit.perRule[r]
              && magSumOf(next, r) <= magSumOf(audit, r) + 1)
            && next.objectives.crossings <= audit.objectives.crossings
            // The audit has no rule for collinear segment overlaps or shared
            // port points — guard them via the objective scorer directly, or
            // a repair can slide two edges onto one lane/port unseen.
            && next.objectives.overlaps <= audit.objectives.overlaps
            && portsDistinct(cand)
            && minSegOf(cand) >= Math.min(minSegOf(edgeRoutes), 4) - 0.01
            && routesOrthogonal(cand);
          emit(`repair:${v.rule}`, audit.objectives, next.objectives, ok, targetOf(v));
          if (ok) { edgeRoutes = cand; audit = next; budget--; accepted = true; break; }
          restoreRects(snap);
        }
        if (!accepted) unrepairable.add(keyOf(v));
      }
    };
    // De-jog: absorb sub-4px S-jogs (route-grammar floor). The tidy passes
    // patch endpoints+neighbours and can park a run 1px off the adjacent
    // one (e.g. a 1px node translate); RoutedScore has no term for it and
    // the audit no rule, so it needs its own normalization. Snapping one of
    // the two parallel neighbour runs onto the other removes the jog; when
    // the snapped run ends at a port the port slides within its legal band.
    const dejog = () => {
      let audit0 = auditArchitecture({ width: 0, height: 0, nodeRects, zoneBoxes, edgeRoutes } as ArchitectureLayout);
      for (let guard = 0; guard < 16; guard++) {
        let fixed = false;
        outer:
        for (let ri = 0; ri < edgeRoutes.length; ri++) {
          const pts = edgeRoutes[ri]!.points;
          // Tiny jog between pts[j] and pts[j+1], with a parallel run on
          // each side (so both neighbours exist).
          for (let j = 1; j + 2 <= pts.length - 1; j++) {
            const len = Math.abs(pts[j + 1]!.x - pts[j]!.x) + Math.abs(pts[j + 1]!.y - pts[j]!.y);
            if (len < 0.01 || len >= 4) continue;
            const snapX = Math.abs(pts[j + 1]!.x - pts[j]!.x) > 0.01; // the axis the jog spans
            // Snap one neighbour run onto the other's track (both options).
            for (const [moveLo, moveHi, srcIdx] of [[j + 1, j + 2, j], [j - 1, j, j + 1]] as const) {
              const cand = edgeRoutes.map((rr, k) => k === ri
                ? makeRoute(rr.edge, rr.points.map((p) => ({ ...p })))
                : { ...rr });
              const me = cand[ri]!;
              const target = snapX ? pts[srcIdx]!.x : pts[srcIdx]!.y;
              const endIdx = moveHi === pts.length - 1 ? moveHi : (moveLo === 0 ? moveLo : -1);
              if (endIdx >= 0) {
                // The run ends at a port — re-seat it within the legal band.
                const nodeId = endIdx === 0 ? me.edge.from : me.edge.to;
                const n = nodeMap.get(nodeId); const rect = nodeRects.get(nodeId);
                if (!n || !rect) continue;
                const portAbsorbs = snapX ? direction !== 'LR' : direction === 'LR';
                if (!portAbsorbs) continue; // jog along the port's main axis
                const side = nearestSide(rect, pts[endIdx]!);
                const op = archPortPoint(rect, n.kind, side, target, !!n.icon);
                if (Math.abs((direction === 'LR' ? op.y : op.x) - target) > 0.5) continue;
                me.points[endIdx]!.x = op.x; me.points[endIdx]!.y = op.y;
                const inner = endIdx === 0 ? moveHi : moveLo;
                if (snapX) me.points[inner]!.x = target; else me.points[inner]!.y = target;
              } else {
                for (const k of [moveLo, moveHi]) {
                  if (snapX) me.points[k]!.x = target; else me.points[k]!.y = target;
                }
              }
              me.points = collapseRoute(me.points);
              const next = auditArchitecture({ width: 0, height: 0, nodeRects, zoneBoxes, edgeRoutes: cand } as ArchitectureLayout);
              const ok = RULE_ORDER.every((r) => next.perRule[r] <= audit0.perRule[r])
                && next.objectives.crossings <= audit0.objectives.crossings
                && next.objectives.overlaps <= audit0.objectives.overlaps
                && portsDistinct(cand) && routesOrthogonal(cand)
                && minSegOf(cand) > minSegOf(edgeRoutes);
              if (ok) { edgeRoutes = cand; audit0 = next; fixed = true; break outer; }
            }
          }
        }
        if (!fixed) break;
      }
    };
    runRepairLoop();
  }

  // Re-run the corridor separation: router-driven zone growth may have
  // consumed the pre-routing gap between root-zone borders and externals.
  if (separateExternals(edgeRoutes)) {
    const allPts = edgeRoutes.map((r) => r.points);
    for (const route of edgeRoutes) {
      if (!route.edge.label || route.labelW <= 0) continue;
      const anchor = clearLabelAnchor(route.points, allPts, route.labelW);
      route.labelX = anchor.x;
      route.labelY = anchor.y;
    }
    decollideLabels(edgeRoutes);
  }

  // Hotfix 11 F1 (layout side) — the tidy passes above move nodes after the
  // planner's last zone fit; re-fit every box (innermost first) so borders sit
  // at the uniform padding from real content on all four sides.
  {
    const byDepthDesc = [...zones].sort((a, b) => {
      const depth = (z: typeof a): number => {
        let d = 0, cur = z.parentId;
        while (cur) { d++; cur = zoneMap.get(cur)?.parentId; }
        return d;
      };
      return depth(b) - depth(a);
    });
    for (const z of byDepthDesc) {
      const zb = zoneBoxes.get(z.id);
      if (!zb) continue;
      const items: Array<{ x: number; y: number; w: number; h: number }> = [];
      for (const n of nodes) if (n.zoneId === z.id) {
        const r = nodeRects.get(n.id);
        if (r) items.push(shapeBBox(n.kind, r));
      }
      for (const c of zones) if (c.parentId === z.id) {
        const cb = zoneBoxes.get(c.id);
        if (cb) items.push(cb);
      }
      if (items.length === 0) continue;
      const minX = Math.min(...items.map((r) => r.x));
      const minY = Math.min(...items.map((r) => r.y));
      const maxX = Math.max(...items.map((r) => r.x + r.w));
      const maxY = Math.max(...items.map((r) => r.y + r.h));
      zb.x = minX - PADDING_SIDE;
      zb.y = minY - PADDING_TOP;
      zb.w = maxX - minX + PADDING_SIDE * 2;
      zb.h = maxY - minY + PADDING_TOP + PADDING_BOTTOM;
    }
  }

  // Second repair pass: the corridor separation and zone refit above moved
  // geometry with no audit guard — anything they re-broke gets one more
  // fixed-point pass (dejog runs inside via the wrapper). The canvas trim
  // below is a uniform shift of every coordinate and cannot change any rule
  // measurement.
  runRepairLoop?.();

  // 6. Canvas trim (H5.3). Compute the true content bounding box over nodes,
  // zones, edge routes and edge labels, then shift everything to a fixed margin
  // and size the canvas to content + margins. Edge detours (H4) can push a few
  // px past the node grid or into negative space; trimming kills dead margins
  // and guarantees nothing is clipped.
  const MARGIN = 24;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x: number, y: number) => { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); };
  for (const r of nodeRects.values()) { const bb = shapeBBox(nodeMap.get(r.id)?.kind ?? 'node', r); grow(bb.x, bb.y); grow(bb.x + bb.w, bb.y + bb.h); }
  for (const zb of zoneBoxes.values()) {
    grow(zb.x, zb.y); grow(zb.x + zb.w, zb.y + zb.h);
    // Hotfix 07 — badge+label row straddles the top border: reserve its
    // protrusion above the box and the label's on-line right extent.
    const badge = hasBadge(zb.id);
    const label = zoneMap.get(zb.id)?.label ?? '';
    grow(
      zb.x + (badge ? 38 : 12) + maxLineWidth(label, 11.5) + 6,
      zb.y - (badge ? BADGE_PROTRUSION : LABEL_PROTRUSION),
    );
  }
  for (const er of edgeRoutes) {
    for (const p of er.points) grow(p.x, p.y);
    if (er.labelW > 0) { grow(er.labelX - er.labelW / 2, er.labelY - 8); grow(er.labelX + er.labelW / 2, er.labelY + 8); }
  }
  if (!Number.isFinite(minX)) { minX = 0; minY = 0; maxX = 0; maxY = 0; }
  // Shift so the content's top-left sits at (MARGIN, MARGIN).
  const shiftX = MARGIN - minX, shiftY = MARGIN - minY;
  for (const r of nodeRects.values()) { r.x += shiftX; r.y += shiftY; }
  for (const zb of zoneBoxes.values()) { zb.x += shiftX; zb.y += shiftY; }
  for (const er of edgeRoutes) { for (const p of er.points) { p.x += shiftX; p.y += shiftY; } er.labelX += shiftX; er.labelY += shiftY; }
  const contentW = maxX - minX, contentH = maxY - minY;

  // Layers for legend (Hotfix 14 W1). Unknown layer names get a synthesized
  // fallback style so architecture diagrams always render a legend when a
  // layer is in use, even on themes without a palette (e.g. default). Ordering:
  // explicit layers in declaration order first, then default (kind-derived)
  // layers in the fixed taxonomy order. Entry style/label come through the
  // same merge so an explicit `layerstyle` restyles/relabels a default.
  const usedLayers = new Map<string, LayerStyle>();
  {
    const merged = mergedLayerStyles(model);
    // Explicit layers, in the order participantLayers was populated (declaration).
    if (model.participantLayers?.size) {
      for (const layerName of model.participantLayers.values()) {
        const ls = merged[layerName];
        if (ls && !usedLayers.has(layerName)) usedLayers.set(layerName, ls);
      }
    }
    // Default layers with ≥1 member, in taxonomy order (only when `layers auto`).
    if (model.autoLayers) {
      const present = new Set<string>();
      for (const n of model.nodes) {
        const ln = resolveLayer(n, model);
        if (ln) present.add(ln);
      }
      for (const layerName of DEFAULT_LAYER_ORDER) {
        if (!present.has(layerName) || usedLayers.has(layerName)) continue;
        const ls = merged[layerName];
        if (ls) usedLayers.set(layerName, ls);
      }
    }
  }

  const titleH = title ? title.split('\n').length * 20 + 12 : 0;
  // Offset everything down by titleH.
  if (titleH > 0) {
    for (const r of nodeRects.values()) r.y += titleH;
    for (const zb of zoneBoxes.values()) zb.y += titleH;
    for (const er of edgeRoutes) for (const p of er.points) p.y += titleH;
    for (const er of edgeRoutes) er.labelY += titleH;
  }
  const width = contentW + MARGIN * 2;
  const height = contentH + titleH + MARGIN * 2;
  const titleY = title ? titleH - 4 : undefined;

  const output = {
    width,
    height,
    titleY,
    titleText: title,
    nodeRects,
    zoneBoxes,
    edgeRoutes,
    usedLayers,
    stages: resolvedStages.length > 0 ? resolvedStages : undefined,
    direction,
    metrics: rootResult.metrics,
  } as ArchitectureLayout;
  output.routedScore = scoreRoutedLayout(output);
  return output;
}

/** A pass-through segment should keep this much air between itself and a
 *  zone box it is not allowed to enter (≈3× the old de-facto ~10px). */
export const ZONE_LANE_GAP = 32;

/** Max stretch when growing a node to straighten a bend (B3). Shapes stay
 *  recognizable at 1.5×; person/actor are excluded (kept at ratio 1). */
export const RESIZE_MAX_RATIO = 1.5;

/**
 * Pass-attribution trace event (Hotfix 12 B4, engine.md §3). Every
 * score-guarded tidy pass emits one of these per attempt so a regression can
 * name its culprit pass. `trace` is undefined on the production path (zero
 * cost — no event object is built).
 */
export interface TraceEvent {
  pass: string;
  target?: string;
  before: RoutedScore;
  after: RoutedScore;
  accepted: boolean;
}
export type TraceFn = (ev: TraceEvent) => void;

// ─── Shared segment/box geometry predicates ──────────────────────────────
// One source of truth for the geometry the scorer AND the rule audit measure
// (engine.md §4.1: the test must not reimplement the metric it checks). Both
// `scoreRoutedLayout` below and `architecture/audit.ts` call these, so a
// clearance number can never drift between the optimizer and its test.

/** Node-clearance inflation used by the scorer's nodeMargin component (I4a). */
export const NODE_MARGIN = 8;

/** A segment a→b passes through r's interior (I3 node hit). */
export function segHitsNodeInterior(a: Pt, b: Pt, r: { x: number; y: number; w: number; h: number }): boolean {
  const loX = Math.min(a.x, b.x), hiX = Math.max(a.x, b.x);
  const loY = Math.min(a.y, b.y), hiY = Math.max(a.y, b.y);
  return hiX > r.x + 0.5 && loX < r.x + r.w - 0.5
    && hiY > r.y + 0.5 && loY < r.y + r.h - 0.5;
}

/** A segment a→b comes within M px of r's box without entering it (I4a graze). */
export function segNearNode(a: Pt, b: Pt, r: { x: number; y: number; w: number; h: number }, M: number): boolean {
  const loX = Math.min(a.x, b.x), hiX = Math.max(a.x, b.x);
  const loY = Math.min(a.y, b.y), hiY = Math.max(a.y, b.y);
  return hiX > r.x - M + 1 && loX < r.x + r.w + M - 1
    && hiY > r.y - M + 1 && loY < r.y + r.h + M - 1;
}

/** A segment a→b enters zone z's box (I1 zone hit; caller filters to zones
 *  that contain neither endpoint). */
export function segInZoneBox(a: Pt, b: Pt, z: { x: number; y: number; w: number; h: number }): boolean {
  const loX = Math.min(a.x, b.x), hiX = Math.max(a.x, b.x);
  const loY = Math.min(a.y, b.y), hiY = Math.max(a.y, b.y);
  return hiX > z.x + 0.5 && loX < z.x + z.w - 0.5
    && hiY > z.y + 0.5 && loY < z.y + z.h - 0.5;
}

/** A long (> 24px) axis-parallel run a→b hugs zone z's border closer than G px
 *  (I4c zone-lane gap). Perpendicular crossings and short stubs are exempt. */
export function segHugsZoneBorder(a: Pt, b: Pt, z: { x: number; y: number; w: number; h: number }, G: number): boolean {
  const loX = Math.min(a.x, b.x), hiX = Math.max(a.x, b.x);
  const loY = Math.min(a.y, b.y), hiY = Math.max(a.y, b.y);
  const horizontal = Math.abs(a.y - b.y) < 0.25;
  const runLen = horizontal ? hiX - loX : hiY - loY;
  if (runLen <= 24) return false;
  if (horizontal) {
    if (Math.min(hiX, z.x + z.w + G) - Math.max(loX, z.x - G) <= 24) return false;
    return Math.abs(a.y - z.y) < G || Math.abs(a.y - (z.y + z.h)) < G;
  }
  if (Math.min(hiY, z.y + z.h + G) - Math.max(loY, z.y - G) <= 24) return false;
  return Math.abs(a.x - z.x) < G || Math.abs(a.x - (z.x + z.w)) < G;
}

/** The side of rect r that point p sits closest to (shared by the scorer's
 *  offCenter attribution and the audit). */
export function nearestSide(r: { x: number; y: number; w: number; h: number }, p: Pt): Side {
  const dists: [Side, number][] = [
    ['left', Math.abs(p.x - r.x)], ['right', Math.abs(p.x - (r.x + r.w))],
    ['top', Math.abs(p.y - r.y)], ['bottom', Math.abs(p.y - (r.y + r.h))],
  ];
  dists.sort((a, b) => a[1] - b[1]);
  return dists[0]![0];
}

export interface RoutedScore {
  nodeHits: number;
  zoneHits: number;
  /** Segments passing within 8px of a non-endpoint node box — a graze reads
   *  as a hit (Hotfix 11). */
  nodeMargin: number;
  overlaps: number;
  crossings: number;
  bends: number;
  /** Segments outside a forbidden zone but closer than ZONE_LANE_GAP to it. */
  zoneMargin: number;
  /** Node sides carrying exactly one edge whose attachment misses the side
   *  center — a lone arrow should meet the component in the middle. */
  offCenter: number;
  length: number;
  area: number;
}

export function compareRoutedScore(a: RoutedScore, b: RoutedScore): number {
  return a.nodeHits - b.nodeHits
    || a.zoneHits - b.zoneHits
    || a.nodeMargin - b.nodeMargin
    || a.overlaps - b.overlaps
    || a.crossings - b.crossings
    || a.bends - b.bends
    || a.zoneMargin - b.zoneMargin
    || a.offCenter - b.offCenter
    || a.length - b.length
    || a.area - b.area;
}

/** Score the actual emitted orthogonal polylines. Incident endpoints are not
 * crossings; positive-length collinear sharing is an overlap and ranks above
 * a point crossing. Segments passing through unrelated node interiors are the
 * highest-cost defect; segments inside a zone that contains neither endpoint
 * (V6 zone legality — containment is geometric, so nesting works) rank next. */
export function scoreRoutedLayout(layout: ArchitectureLayout): RoutedScore {
  interface Seg { edge: number; a: Pt; b: Pt; vert: boolean; }
  const segs: Seg[] = [];
  let bends = 0, length = 0, nodeHits = 0, zoneHits = 0, zoneMargin = 0, nodeMargin = 0;
  const zoneList = [...layout.zoneBoxes.values()];
  const rectInZone = (r: ArchNodeRect | undefined, z: ArchZoneBox): boolean =>
    !!r && r.x >= z.x - 0.01 && r.x + r.w <= z.x + z.w + 0.01
    && r.y >= z.y - 0.01 && r.y + r.h <= z.y + z.h + 0.01;
  layout.edgeRoutes.forEach((route, edge) => {
    const srcRect = layout.nodeRects.get(route.edge.from);
    const dstRect = layout.nodeRects.get(route.edge.to);
    const forbidden = zoneList.filter((z) => !rectInZone(srcRect, z) && !rectInZone(dstRect, z));
    bends += Math.max(0, route.points.length - 2);
    for (let i = 0; i < route.points.length - 1; i++) {
      const a = route.points[i]!, b = route.points[i + 1]!;
      length += Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      segs.push({ edge, a, b, vert: Math.abs(a.x - b.x) < 0.25 });
      for (const r of layout.nodeRects.values()) {
        if (r.id === route.edge.from || r.id === route.edge.to) continue;
        if (segHitsNodeInterior(a, b, r)) { nodeHits++; continue; }
        if (segNearNode(a, b, r, NODE_MARGIN)) nodeMargin++;
      }
      for (const z of forbidden) {
        if (segInZoneBox(a, b, z)) zoneHits++;
      }
      // Border hugging: a long segment running parallel to ANY zone border
      // (allowed or not, from either side) closer than ZONE_LANE_GAP reads as
      // cramped. Perpendicular crossings and short stubs are exempt.
      for (const z of zoneList) {
        if (segHugsZoneBorder(a, b, z, ZONE_LANE_GAP)) zoneMargin++;
      }
    }
  });
  // Single-attachment sides: a node side carrying exactly one edge should be
  // met at its center. Collect the attachment coordinate per (node, side) and
  // count lone attachments that miss the side midpoint. Shape-restricted port
  // bands (person figure, cylinder caps) may sit off the geometric center —
  // that deviation is constant across candidates, so comparisons still work.
  let offCenter = 0;
  {
    const bySide = new Map<string, { r: ArchNodeRect; vert: boolean; coords: number[] }>();
    const attach = (nodeId: string, p: Pt) => {
      const r = layout.nodeRects.get(nodeId);
      if (!r) return;
      const side = nearestSide(r, p);
      const vert = side === 'left' || side === 'right';
      const key = `${nodeId}:${side}`;
      if (!bySide.has(key)) bySide.set(key, { r, vert, coords: [] });
      bySide.get(key)!.coords.push(vert ? p.y : p.x);
    };
    for (const route of layout.edgeRoutes) {
      if (route.points.length < 2) continue;
      attach(route.edge.from, route.points[0]!);
      attach(route.edge.to, route.points[route.points.length - 1]!);
    }
    for (const { r, vert, coords } of bySide.values()) {
      if (coords.length !== 1) continue;
      const center = vert ? r.y + r.h / 2 : r.x + r.w / 2;
      if (Math.abs(coords[0]! - center) > 4) offCenter++;
    }
  }

  let crossings = 0, overlaps = 0;
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const a = segs[i]!, b = segs[j]!;
      if (a.edge === b.edge) continue;
      if (a.vert === b.vert) {
        const sameTrack = a.vert ? Math.abs(a.a.x - b.a.x) < 0.25 : Math.abs(a.a.y - b.a.y) < 0.25;
        if (!sameTrack) continue;
        const a0 = a.vert ? Math.min(a.a.y, a.b.y) : Math.min(a.a.x, a.b.x);
        const a1 = a.vert ? Math.max(a.a.y, a.b.y) : Math.max(a.a.x, a.b.x);
        const b0 = b.vert ? Math.min(b.a.y, b.b.y) : Math.min(b.a.x, b.b.x);
        const b1 = b.vert ? Math.max(b.a.y, b.b.y) : Math.max(b.a.x, b.b.x);
        if (Math.min(a1, b1) - Math.max(a0, b0) > 0.5) overlaps++;
        continue;
      }
      const v = a.vert ? a : b, h = a.vert ? b : a;
      const vx = v.a.x, hy = h.a.y;
      const insideV = hy > Math.min(v.a.y, v.b.y) + 0.5 && hy < Math.max(v.a.y, v.b.y) - 0.5;
      const insideH = vx > Math.min(h.a.x, h.b.x) + 0.5 && vx < Math.max(h.a.x, h.b.x) - 0.5;
      if (insideV && insideH) crossings++;
    }
  }
  return { nodeHits, zoneHits, nodeMargin, overlaps, crossings, bends, zoneMargin, offCenter, length: Math.round(length), area: layout.width * layout.height };
}

// ─── Hotfix 04: shape-true port zones (P1) + corner keep-out (P2) ──────────

/** Paint-time shape constants — must match the painters in svg.ts. */
const DB_CAP_H = 8;   // cylinder cap height (database, cache)
const QUEUE_CAP_W = 10; // horizontal cylinder cap width (queue)
const STORAGE_FOLD = 12; // storage folded-corner size
const ICON_GLYPH = 56;   // icon node glyph box (must match svg.ts paint)

/** The 56×56 icon glyph box, top-centered in the node rect (matches svg.ts).
 *  Icon nodes size their rect to hold the label beneath the glyph, so ports
 *  must attach to the glyph — not the wider/taller label rect — to sit right
 *  against the drawn icon. */
function iconGlyphBox(r: { x: number; y: number; w: number; h: number }): { x: number; y: number; w: number; h: number } {
  return { x: r.x + (r.w - ICON_GLYPH) / 2, y: r.y, w: ICON_GLYPH, h: ICON_GLYPH };
}

/**
 * Legal port zone for a node kind + side (P1). Returns the [lo, hi] range (on
 * the side's perpendicular axis) where an arrow may land on the drawn outline.
 * The zone is already inset by CORNER_KEEPOUT (P2). Returns null when the side
 * is not legal for that kind (e.g. person top/bottom).
 */
export function legalPortZone(
  kind: ArchNode['kind'],
  r: { x: number; y: number; w: number; h: number },
  side: Side,
  hasIcon = false,
): { lo: number; hi: number } | null {
  const vert = isVertSide(side);
  const len = vert ? r.h : r.w;
  const origin = vert ? r.y : r.x;
  const K = CORNER_KEEPOUT;

  // Icon node: constrain the port band to the glyph box so arrows land against
  // the icon rather than out beside a wide label or below it.
  if (hasIcon) {
    const g = iconGlyphBox(r);
    return vert
      ? { lo: g.y + K, hi: g.y + g.h - K }   // left/right: glyph vertical span
      : { lo: g.x + K, hi: g.x + g.w - K };  // top/bottom: glyph horizontal span
  }

  // Helper: full side inset by K at both ends.
  const full = () => ({ lo: origin + K, hi: origin + len - K });
  // Center-only with small tolerance: a narrow band around the side midpoint
  // so the fan distribution can spread k edges a few px (avoids duplicate ports
  // on shapes like cylinder cap apexes).
  const center = () => ({ lo: origin + len / 2 - 4, hi: origin + len / 2 + 4 });

  switch (kind) {
    case 'database':
    case 'cache': {
      // Cylinder: left/right sides have a straight wall between the caps.
      // top/bottom are the cap apex (center only).
      if (vert) return { lo: r.y + DB_CAP_H * 2, hi: r.y + r.h - DB_CAP_H };
      return center();
    }
    case 'queue': {
      // Horizontal cylinder: top/bottom have a flat middle; left/right are cap apexes.
      if (!vert) return { lo: r.x + QUEUE_CAP_W * 2, hi: r.x + r.w - QUEUE_CAP_W };
      return center();
    }
    case 'storage': {
      // Folded corner: full left side; right side excludes the fold area at top;
      // top excludes the fold area on the right; bottom is full.
      if (side === 'right') return { lo: r.y + K, hi: r.y + r.h - STORAGE_FOLD - K };
      if (side === 'top') return { lo: r.x + K, hi: r.x + r.w - STORAGE_FOLD - K };
      return full();
    }
    case 'person':
    case 'actor': {
      // Figure band (head + shoulders, y+8 .. y+44) on left/right only; never
      // top/bottom. Wide enough for three ports at PORT_PITCH.
      if (!vert) return null;
      return { lo: r.y + 8, hi: r.y + 44 };
    }
    case 'service':
    case 'app':
    case 'function':
    case 'external':
    case 'node':
    default:
      return full();
  }
}


/**
 * Batch edge router (Hotfix 05). Delegates to the channel planner
 * (`graph/channel.ts`): V1 carrier classification, V2 track assignment,
 * V3 layout feedback, V4 port allocation + landing runs. This replaces the
 * H4.1 track spreading, R2 nudging, R3 approach rails and the P1 port-dedup
 * repair — collisions are impossible by construction, not repaired after
 * the fact. `nodeRects` and `zoneBoxes` are shared mutable state: the
 * planner's V3 stage may widen gaps, grow nodes and align endpoints.
 */
function routeArchEdges(
  edges: ArchEdge[],
  nodeRects: Map<string, ArchNodeRect>,
  zoneBoxes: Map<string, ArchZoneBox>,
  nodeMap: Map<string, ArchNode>,
  direction: 'TD' | 'LR',
  optimize: boolean,
): ArchEdgeRoute[] {
  const kindOf = (id: string): ArchNode['kind'] => nodeMap.get(id)?.kind ?? 'node';
  const hasIconOf = (id: string): boolean => !!nodeMap.get(id)?.icon;
  const plan = planEdges(
    [...nodeRects.values()],
    edges.filter((e) => nodeRects.has(e.from) && nodeRects.has(e.to) && e.from !== e.to),
    [...zoneBoxes.values()],
    {
      direction,
      optimize,
      portZone: (id, side) => legalPortZone(kindOf(id), nodeRects.get(id)!, side, hasIconOf(id)),
      portPoint: (id, side, pos) => archPortPoint(nodeRects.get(id)!, kindOf(id), side, pos, hasIconOf(id)),
    },
  );
  const routes = plan.routes.map((r) => makeRoute(r.edge as ArchEdge, r.points));

  // R4.3 — clear-interval label placement. After all routing is done, recompute
  // each label's anchor to avoid edge-edge intersections where a clear interval
  // exists on the label's segment.
  const allPts = routes.map((r) => r.points);
  for (const r of routes) {
    if (!r.edge.label || r.labelW <= 0) continue;
    const anchor = clearLabelAnchor(r.points, allPts, r.labelW);
    r.labelX = anchor.x;
    r.labelY = anchor.y;
  }

  // P5b — global label de-collision: nudge overlapping labels apart.
  decollideLabels(routes);

  return routes;
}

/** A port point on the drawn outline (P1) at `pos` along the side, clamped
 *  into the node's legal port zone. */
function archPortPoint(r: ArchNodeRect, kind: ArchNode['kind'], side: Side, pos: number, hasIcon = false): Pt {
  const zone = legalPortZone(kind, r, side, hasIcon);
  const clamped = zone ? Math.max(zone.lo, Math.min(zone.hi, pos)) : pos;
  // Icon node: land on the glyph box edge, not the label rect edge.
  if (hasIcon) {
    const g = iconGlyphBox(r);
    switch (side) {
      case 'left': return { x: g.x, y: clamped };
      case 'right': return { x: g.x + g.w, y: clamped };
      case 'top': return { x: clamped, y: g.y };
      case 'bottom': return { x: clamped, y: g.y + g.h };
    }
  }
  switch (side) {
    case 'left': return { x: r.x, y: clamped };
    case 'right': return { x: r.x + r.w, y: clamped };
    case 'top': return { x: clamped, y: r.y };
    case 'bottom': return { x: clamped, y: r.y + r.h };
  }
}

/** Build an ArchEdgeRoute with label anchor at the longest segment midpoint. */
/** True when every segment of every route is axis-aligned. Candidate-mutating
 *  passes must never accept a diagonal segment: the router is orthogonal-only,
 *  no audit rule sees orthogonality, and RoutedScore actively rewards the
 *  shorter diagonal — so this is the one guard that can catch a bad endpoint
 *  patch (the Hotfix 13 `resize` diagonal-landing bug). */
function routesOrthogonal(routes: ArchEdgeRoute[]): boolean {
  for (const r of routes) {
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1]!, b = r.points[i]!;
      if (Math.abs(a.x - b.x) > 0.25 && Math.abs(a.y - b.y) > 0.25) return false;
    }
  }
  return true;
}

function makeRoute(e: ArchEdge, points: Pt[]): ArchEdgeRoute {
  let bestI = 0, bestLen = -1;
  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i]!, q = points[i + 1]!;
    const len = Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
    if (len > bestLen) { bestLen = len; bestI = i; }
  }
  const p = points[bestI]!, q = points[bestI + 1]!;
  const labelX = (p.x + q.x) / 2;
  const labelY = (p.y + q.y) / 2;
  const labelW = e.label ? labelHaloWidth(e.label, LABEL_FONT) : 0;
  return { edge: e, points, labelX, labelY, labelW };
}

export { buildPath, round };
