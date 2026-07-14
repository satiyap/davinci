/**
 * Spatial bands (Hotfix 14 W2, `arrange band`).
 *
 * A band is a layer whose members occupy an ordered range along the rank axis:
 * `arrange band clients, services, data` means every member of `clients` ranks
 * before every member of `services`, and so on. This turns a layer from a
 * color into a place (the classic client/service/data tiering).
 *
 * Membership resolves through the single `resolveLayer` choke point (W1), then
 * each member maps up the zone tree to its ROOT representative — the top-level
 * item the root arrange actually orders — exactly as `before` endpoints are
 * mapped. A representative claimed by two bands (a zone straddling two banded
 * layers) keeps the EARLIER band and warns `DV4006`. A band layer with no
 * members drops with `DV4005`; if <2 bands survive, the whole hint drops.
 *
 * The compiled constraint is a first-class rank separator per boundary
 * (`maxRank(A) < minRank(B)`), not O(n²) expanded `before` pairs — see
 * `graph/arrange.ts` band handling and the I9 audit rule.
 */
import type { ArchitectureModel, ArchZone, Diagnostic } from '../types';
import { diag, ErrorCodes } from '../core/diagnostics';
import { resolveLayer } from './default-layers';

/**
 * Resolve a `zone:<ref>` reference to a zone (Hotfix 15 W0). `ref` is the text
 * after `zone:` with any surrounding quotes already stripped by the parser.
 *
 * Resolution order:
 *   1. exact alias match (`zone "…" as Alias` → `zone:Alias`)
 *   2. exact quoted-label match (`zone:"Serving path"`)
 *   3. unquoted ref matching exactly one zone label verbatim
 * Multiple label matches → `ambiguous`; no match → `unknown`. Every `zone:`
 * consumer (staged items, scopes) goes through this ONE function.
 */
export function resolveZoneRef(
  ref: string,
  model: ArchitectureModel,
): { zone: ArchZone } | { error: 'unknown' | 'ambiguous' } {
  const r = ref.trim();
  if (!r) return { error: 'unknown' };
  // 1. alias
  const byAlias = model.zones.find((z) => z.alias === r);
  if (byAlias) return { zone: byAlias };
  // 2/3. label match (quoted or verbatim resolve the same way once quotes are
  // stripped): exactly one label match wins, multiple → ambiguous.
  const byLabel = model.zones.filter((z) => z.label === r);
  if (byLabel.length === 1) return { zone: byLabel[0]! };
  if (byLabel.length > 1) return { error: 'ambiguous' };
  return { error: 'unknown' };
}

/** One resolved stage within a scope sequence (Hotfix 15 W2). */
export interface ResolvedStage {
  /** Scope-child representative ids ordered into this stage (separator + I9). */
  reps: string[];
  /** Underlying member NODE ids (for stripe extents + I9 geometry). */
  members: string[];
  /** True when the ORIGINAL stage was exactly one layer item (stripe candidate). */
  singleLayer: boolean;
  /** The layer name when `singleLayer` (stripe styling/label). */
  layerName?: string;
}

/** A resolved staged sequence for one scope. */
export interface ResolvedScopeSequence {
  /** Scope container id (`ArchZone.id`), or undefined for the top level. */
  scope?: string;
  /** Surviving ordered stages (≥2). */
  stages: ResolvedStage[];
}

/** Map a node up the zone tree to the representative that is a DIRECT child of
 *  `container` (undefined = root). Returns undefined when the node is not
 *  within the container at all. Mirrors `repOf` in layout.ts. */
function repInScope(model: ArchitectureModel, nodeId: string, container: string | undefined): string | undefined {
  const node = model.nodes.find((n) => n.id === nodeId);
  if (!node) return undefined;
  if (node.zoneId === container) return nodeId; // direct child (or top-level when container undefined)
  if (!node.zoneId) return container === undefined ? nodeId : undefined;
  const zoneById = new Map(model.zones.map((z) => [z.id, z]));
  let cur: string | undefined = node.zoneId;
  while (cur) {
    const z = zoneById.get(cur);
    if (!z) return undefined;
    if (z.parentId === container) return z.id;
    cur = z.parentId;
  }
  return undefined; // container is not an ancestor of the node
}

/** Map a zone up the tree to the representative that is a DIRECT child of
 *  `container`. When the zone itself is the direct child, returns its id.
 *  Otherwise returns the ancestor that is the direct child (the "correct
 *  representative" a `zone:` item should have named), or undefined. */
function zoneRepInScope(model: ArchitectureModel, zoneId: string, container: string | undefined): string | undefined {
  const zoneById = new Map(model.zones.map((z) => [z.id, z]));
  let cur: string | undefined = zoneId;
  while (cur) {
    const z = zoneById.get(cur);
    if (!z) return undefined;
    if (z.parentId === container) return z.id;
    cur = z.parentId;
  }
  return undefined;
}

/** All member NODE ids of a zone (transitive), for stripe/I9 extents. */
function zoneMemberNodes(model: ArchitectureModel, zoneId: string): string[] {
  const kids = new Set<string>();
  const collect = (zid: string) => {
    const z = model.zones.find((x) => x.id === zid);
    if (!z) return;
    for (const nid of z.nodeIds) kids.add(nid);
    for (const c of z.children) collect(c);
  };
  collect(zoneId);
  return [...kids];
}

/**
 * Resolve `hints.stagedSequences` into per-scope resolved stages + emit
 * conflict/lint diagnostics (Hotfix 15 W2, generalizing Hotfix-14 bands).
 *
 * When `diagnostics` is provided (parser call), DV4006 (two stages claim one
 * rep; explicit zone beats member-derived) and DV4007 (staged unlayered node)
 * are emitted, and item-drop DV4002 for out-of-scope `zone:` refs. Called again
 * from layout without `diagnostics` it is a pure, idempotent recompute.
 */
export function resolveStages(model: ArchitectureModel, diagnostics?: Diagnostic[]): ResolvedScopeSequence[] {
  const seqs = model.hints.stagedSequences;
  if (!seqs || seqs.length === 0) return [];

  // Members per layer via the resolveLayer choke point.
  const membersByLayer = new Map<string, string[]>();
  for (const n of model.nodes) {
    const ln = resolveLayer(n, model);
    if (!ln) continue;
    if (!membersByLayer.has(ln)) membersByLayer.set(ln, []);
    membersByLayer.get(ln)!.push(n.id);
  }

  const out: ResolvedScopeSequence[] = [];
  const nodeById = new Map(model.nodes.map((n) => [n.id, n]));

  for (const seq of seqs) {
    const scope = seq.scope;
    // A claim: which stage wants which rep, and whether via an explicit zone:
    // item (wins over member-derived). Also track member node ids per stage.
    interface Claim { rep: string; stage: number; explicit: boolean; }
    const claims: Claim[] = [];
    const stageMembers: string[][] = seq.stages.map(() => []);
    const stageSingleLayer: boolean[] = seq.stages.map(() => false);
    const stageLayerName: (string | undefined)[] = seq.stages.map(() => undefined);

    for (let si = 0; si < seq.stages.length; si++) {
      const stage = seq.stages[si]!;
      if (stage.length === 1 && stage[0]!.kind === 'layer') {
        stageSingleLayer[si] = true;
        stageLayerName[si] = stage[0]!.ref;
      }
      for (const item of stage) {
        if (item.kind === 'layer') {
          const mem = membersByLayer.get(item.ref) ?? [];
          for (const nid of mem) {
            const rep = repInScope(model, nid, scope);
            if (rep === undefined) continue; // member not inside this scope
            claims.push({ rep, stage: si, explicit: false });
            stageMembers[si]!.push(nid);
          }
        } else if (item.kind === 'node') {
          const rep = repInScope(model, item.ref, scope);
          if (rep === undefined) continue;
          claims.push({ rep, stage: si, explicit: false });
          stageMembers[si]!.push(item.ref);
          // DV4007 discipline lint: a staged node with no layer.
          const node = nodeById.get(item.ref);
          if (node && diagnostics && !resolveLayer(node, model)) {
            diagnostics.push(diag(0, ErrorCodes.DV4007, 'warning',
              `arrange: node "${item.ref}" is staged but belongs to no layer — it will be positioned but not color-grouped.`));
          }
        } else {
          // zone: item. Resolve, then require it be a direct child of the scope.
          const res = resolveZoneRef(item.ref, model);
          if ('error' in res) {
            if (diagnostics) diagnostics.push(diag(0, ErrorCodes.DV4005, 'warning',
              `arrange: zone:${item.ref} is ${res.error} — item dropped.`));
            continue;
          }
          const zid = res.zone.id;
          const rep = zoneRepInScope(model, zid, scope);
          if (rep === undefined) {
            if (diagnostics) diagnostics.push(diag(0, ErrorCodes.DV4002, 'warning',
              `arrange: zone:${item.ref} is not inside the target scope — item dropped.`));
            continue;
          }
          if (rep !== zid) {
            if (diagnostics) diagnostics.push(diag(0, ErrorCodes.DV4002, 'warning',
              `arrange: zone:${item.ref} is not a direct child of the scope; use its representative "${rep}" instead — item dropped.`));
            continue;
          }
          claims.push({ rep: zid, stage: si, explicit: true });
          stageMembers[si]!.push(...zoneMemberNodes(model, zid));
        }
      }
    }

    // Resolve per-rep winner: explicit zone beats member-derived; tie → earliest
    // stage. Losing claims in a different stage emit DV4006 (once per rep).
    const byRep = new Map<string, Claim[]>();
    for (const c of claims) {
      if (!byRep.has(c.rep)) byRep.set(c.rep, []);
      byRep.get(c.rep)!.push(c);
    }
    const repStage = new Map<string, number>();
    const warned = new Set<string>();
    for (const [rep, cs] of byRep) {
      let win = cs[0]!;
      for (const c of cs) {
        if (c.explicit && !win.explicit) win = c;
        else if (c.explicit === win.explicit && c.stage < win.stage) win = c;
      }
      repStage.set(rep, win.stage);
      if (diagnostics && !warned.has(rep)) {
        const conflicting = cs.some((c) => c.stage !== win.stage);
        if (conflicting) {
          warned.add(rep);
          const zone = model.zones.find((z) => z.id === rep);
          const where = zone ? `zone "${zone.label}"` : `"${rep}"`;
          const suggest = zone ? ` (state its placement explicitly with zone:${zone.alias ?? zone.label})` : '';
          diagnostics.push(diag(0, ErrorCodes.DV4006, 'warning',
            `arrange: ${where} is claimed by more than one stage — the ${win.explicit ? 'explicit zone: placement' : 'earlier stage'} wins${suggest}.`));
        }
      }
    }

    // Build resolved stages: reps assigned to their winning stage, members kept
    // per stage (dedup). Drop stages that end up empty, then the whole sequence
    // if <2 survive.
    const repsPerStage: string[][] = seq.stages.map(() => []);
    for (const [rep, si] of repStage) repsPerStage[si]!.push(rep);
    const resolved: ResolvedStage[] = [];
    for (let si = 0; si < seq.stages.length; si++) {
      const reps = repsPerStage[si]!;
      if (reps.length === 0) continue;
      resolved.push({
        reps,
        members: [...new Set(stageMembers[si]!)],
        singleLayer: stageSingleLayer[si]!,
        layerName: stageLayerName[si],
      });
    }
    if (resolved.length < 2) continue;
    out.push({ scope, stages: resolved });
  }

  return out;
}
