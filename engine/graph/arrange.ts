/**
 * Auto-arrange pipeline (interface frozen in Phase 1, §1.4 of the plan).
 *
 * The FAST tier (Phase 1/2): longest-path ranks, two barycenter sweeps, greedy
 * coordinate assignment with a parent-centering pass. The TIDY tier (Phase 5)
 * upgrades the internals behind this same interface.
 *
 * Deterministic: every tie-break resolves by declaration order, so a one-line
 * DSL edit produces a *local* layout change, not a global reshuffle.
 *
 * Pure computation — no DOM, no I/O, no randomness. Same input ⇒ identical output.
 */

export interface ArrangeItem {
  id: string;
  w: number;
  h: number;
  /**
   * Hierarchical-port pin (Hotfix 12 B2). A pinned item is fixed at the flow
   * extreme (`rank: 'min'` = the rank facing the flow start, one before rank 0;
   * `rank: 'max'` = one past the last rank) at cross-axis coordinate `cross`.
   * It participates in crossing counting and barycenter ordering so real items
   * order themselves to match their external connections, but it is excluded
   * from the position output and from `metrics.area`. This is the minimal
   * ELK-style border-port mechanic; no other arrange semantics change.
   */
  pin?: { rank: 'min' | 'max'; cross: number };
}
export interface ArrangeEdge {
  from: string;
  to: string;
  weight?: number;
}
export interface ArrangeConstraints {
  sameRank: string[][];
  before: [string, string][];
  order: string[][];
  align: string[][];
  /** Spatial bands (Hotfix 14 W2): ordered groups of item ids. For consecutive
   *  bands (A, B) the ranks are separated so `maxRank(A) < minRank(B)` — a
   *  first-class rank separator per boundary, not expanded before-pairs. */
  bands?: string[][];
}
export interface ArrangeOptions {
  direction: 'TD' | 'LR';
  quality: 'fast' | 'tidy';
  rankGap: number;
  nodeGap: number;
  /** Internal deterministic starting order used by routed multi-start callers. */
  seed?: ArrangeSeed;
}
export type ArrangeSeed = 'declaration' | 'reverse' | 'topology' | 'topology-reverse';
export interface ArrangeResult {
  pos: Map<string, { x: number; y: number; rank: number }>;
  backEdges: Set<ArrangeEdge>;
  waypoints: Map<ArrangeEdge, { x: number; y: number }[]>;
  metrics: { crossings: number; edgeLength: number; bends: number; area: [number, number] };
}

import { detectBackEdges, longestPathRanks, sameRankGroups } from './dag';

const DEFAULT_OPTS: ArrangeOptions = {
  direction: 'TD',
  quality: 'tidy',
  rankGap: 44,
  nodeGap: 36,
};

/** Mean of a rank's order indices for the nodes in `ids` (for barycenter). */
function baryOf(ids: string[], positions: Map<string, number>): number {
  if (ids.length === 0) return 0;
  let sum = 0;
  for (const id of ids) sum += positions.get(id) ?? 0;
  return sum / ids.length;
}

/** Enforce `order` constraints within a rank: keep each group consecutive and
 *  in declared relative order, by stable re-insertion at the group's mean. */
function enforceOrder(
  rankIds: string[],
  orderGroups: string[][],
): string[] {
  if (orderGroups.length === 0) return rankIds;
  const present = new Set(rankIds);
  // Members that are locked relative to each other (by group).
  const locked = new Set<string>();
  for (const g of orderGroups) for (const id of g) if (present.has(id)) locked.add(id);

  // Build "free" nodes and "blocks" (each order group becomes a block).
  const blocks: { ids: string[]; bary: number }[] = [];
  const free: string[] = [];
  const used = new Set<string>();
  // Preserve declaration order of rank for stable block extraction.
  for (const id of rankIds) {
    if (used.has(id)) continue;
    const group = orderGroups.find((g) => g.includes(id));
    if (group) {
      const ids = group.filter((x) => present.has(x));
      if (ids.length > 0) {
        blocks.push({ ids, bary: rankIds.indexOf(ids[0]!) });
        for (const x of ids) used.add(x);
      }
    } else {
      free.push(id);
    }
  }
  // Merge free + blocks, sorted by their original rank position (stable).
  type Unit = { ids: string[]; pos: number };
  const units: Unit[] = [];
  for (const id of free) units.push({ ids: [id], pos: rankIds.indexOf(id) });
  for (const b of blocks) units.push({ ids: b.ids, pos: b.bary });
  units.sort((a, b) => a.pos - b.pos);
  const result: string[] = [];
  for (const u of units) for (const id of u.ids) if (present.has(id) && !result.includes(id)) result.push(id);
  // Append any leftover (e.g. ids not covered) in original order.
  for (const id of rankIds) if (!result.includes(id)) result.push(id);
  return result;
}

/** Stable sort of a rank by barycenter, preserving existing order for ties. */
function sortByBary(
  rankIds: string[],
  bary: Map<string, number>,
): string[] {
  return [...rankIds].sort((a, b) => {
    const ba = bary.get(a) ?? 0;
    const bb = bary.get(b) ?? 0;
    if (ba !== bb) return ba - bb;
    return 0; // stable: keep prior order (Array.sort is stable in modern engines)
  });
}

function arrangeCore(
  items: ArrangeItem[],
  edges: ArrangeEdge[],
  constraints: ArrangeConstraints,
  optsIn: Partial<ArrangeOptions> = {},
  sweeps: number,
  doTranspose: boolean,
  seed: ArrangeSeed = 'declaration',
): ArrangeResult {
  const opts: ArrangeOptions = { ...DEFAULT_OPTS, ...optsIn };
  // For direction LR, internally swap each item's w/h so the TD pipeline
  // spaces ranks by max width and within-rank by height; we transpose the
  // final positions back. This keeps text horizontal (no SVG rotation).
  const swap = opts.direction === 'LR';
  const layItems = swap ? items.map((it) => ({ id: it.id, w: it.h, h: it.w, pin: it.pin })) : items;
  const itemMap = new Map(layItems.map((it) => [it.id, it]));

  // B2 hierarchical ports. Pinned items are border-projected virtual ports:
  // they order real siblings by their external connections but never occupy a
  // real slot. When absent (the common case) every path below is byte-identical
  // to the pre-B2 engine.
  const pinItems = layItems.filter((it) => it.pin);
  const hasPins = pinItems.length > 0;
  const isPin = (id: string): boolean => !!itemMap.get(id)?.pin;
  // Fixed within-rank order for each pole, by ascending cross (monotone with
  // the final cross-axis after the LR transpose; see ArrangeItem.pin).
  const minPins = pinItems.filter((it) => it.pin!.rank === 'min')
    .sort((a, b) => a.pin!.cross - b.pin!.cross).map((it) => it.id);
  const maxPins = pinItems.filter((it) => it.pin!.rank === 'max')
    .sort((a, b) => a.pin!.cross - b.pin!.cross).map((it) => it.id);
  const hasMin = minPins.length > 0;

  const idList = layItems.filter((it) => !it.pin).map((it) => it.id);

  // 1. Back-edge detection.
  const { back, forward } = detectBackEdges(layItems, edges);
  const backEdgeSet = new Set<ArrangeEdge>();
  for (const e of edges) if (back.has(`${e.from}->${e.to}`)) backEdgeSet.add(e);

  // 2. Ranking (longest path), with sameRank union-find + before pseudo-edges.
  const groups = sameRankGroups(items, constraints.sameRank);
  // Determine representative per group and a rank for the group (max of members).
  const repToMembers = groups;
  const memberToRep = new Map<string, string>();
  for (const [rep, members] of repToMembers) for (const m of members) memberToRep.set(m, rep);

  // Build pseudo-edges from `before`, mapping ids to their group representatives.
  const pseudo: [string, string][] = [];
  for (const [a, b] of constraints.before) {
    const ra = memberToRep.get(a) ?? a;
    const rb = memberToRep.get(b) ?? b;
    if (itemMap.has(ra) && itemMap.has(rb) && !isPin(ra) && !isPin(rb)) pseudo.push([ra, rb]);
  }
  // Map forward edges to representatives. Pins never constrain rank (they are
  // fixed at the poles), so edges touching a pin are excluded from ranking;
  // they still drive barycenter ordering + crossings via succs/preds below.
  const repForward: ArrangeEdge[] = forward
    .filter((e) => !isPin(e.from) && !isPin(e.to))
    .map((e) => ({
      from: memberToRep.get(e.from) ?? e.from,
      to: memberToRep.get(e.to) ?? e.to,
      weight: e.weight,
    }));

  const repItems: ArrangeItem[] = [];
  const seenRep = new Set<string>();
  for (const it of layItems) {
    if (it.pin) continue; // pins are not ranked
    const rep = memberToRep.get(it.id) ?? it.id;
    if (seenRep.has(rep)) continue;
    seenRep.add(rep);
    const members = repToMembers.get(rep) ?? [it.id];
    // Representative item: width = max member width, height = max member height
    // (members of a same-rank group occupy one slot side by side actually —
    // but for ranking we treat the group as one rank; coordinate assignment
    // lays members out individually within the rank). Use the first member's
    // size as a placeholder; real sizes are applied per-id below.
    let maxW = 0, maxH = 0;
    for (const m of members) {
      const mi = itemMap.get(m);
      if (mi) { maxW = Math.max(maxW, mi.w); maxH = Math.max(maxH, mi.h); }
    }
    repItems.push({ id: rep, w: maxW, h: maxH });
  }

  const repRank = longestPathRanks(repItems, repForward, pseudo);

  // H3 — source tightening. Longest-path ranking pins every source at rank 0,
  // so a pure-source node whose only target sits many ranks to the right gets
  // dragged to the far edge, producing canvas-width edges (e.g. Media
  // Processing feeding Media Store). One fixed-point pass pulls each source
  // rightward to just before its nearest successor: rank(src) = min(rank(succ))
  // - 1. This is the cheap subset of dot's network-simplex tightening; full
  // slack minimization for interior nodes stays Phase 5+.
  {
    const repSuccs = new Map<string, string[]>();
    const repInDeg = new Map<string, number>();
    for (const it of repItems) { repSuccs.set(it.id, []); repInDeg.set(it.id, 0); }
    const addRep = (from: string, to: string) => {
      if (!repSuccs.has(from) || !repInDeg.has(to)) return;
      repSuccs.get(from)!.push(to);
      repInDeg.set(to, (repInDeg.get(to) ?? 0) + 1);
    };
    for (const e of repForward) addRep(e.from, e.to);
    for (const [a, b] of pseudo) addRep(a, b);

    // Iterate to a fixed point (a pulled source can expose a new one). Bounded
    // by rank count for determinism/termination.
    const maxIters = repItems.length + 1;
    for (let iter = 0; iter < maxIters; iter++) {
      let moved = false;
      for (const it of repItems) {
        if ((repInDeg.get(it.id) ?? 0) !== 0) continue; // sources only
        const succs = repSuccs.get(it.id) ?? [];
        if (succs.length === 0) continue; // isolated: leave at its rank
        let minSucc = Infinity;
        for (const s of succs) minSucc = Math.min(minSucc, repRank.get(s) ?? 0);
        const target = minSucc - 1;
        if (target > (repRank.get(it.id) ?? 0)) { repRank.set(it.id, target); moved = true; }
      }
      if (!moved) break;
    }
  }

  // Assign each member the group's (representative's) rank.
  const rank = new Map<string, number>();
  for (const it of layItems) {
    if (it.pin) continue; // pins get their pole ranks below
    const rep = memberToRep.get(it.id) ?? it.id;
    rank.set(it.id, repRank.get(rep) ?? 0);
  }

  // B2 — shift real ranks to make room for pin poles. min pins occupy rank 0
  // (one before the real flow start); real items shift down by 1. max pins go
  // one past the last real rank. When there are no pins this is a no-op and
  // the geometry is byte-identical to the pre-B2 engine.
  const realMaxRank = Math.max(0, ...Array.from(rank.values()));
  const shift = hasMin ? 1 : 0;
  if (hasPins) {
    for (const id of idList) rank.set(id, (rank.get(id) ?? 0) + shift);
    for (const id of minPins) rank.set(id, 0);
    const maxPole = realMaxRank + shift + 1;
    for (const id of maxPins) rank.set(id, maxPole);
  }

  // Hotfix 14 W2 — band separators. For each consecutive band pair (A, B),
  // enforce maxRank(A) < minRank(B): bump every B member ranked ≤ maxRank(A)
  // up to maxRank(A)+1. Processed left-to-right so a three-band chain
  // cascades (the bumped B raises the bar for C). This is a first-class rank
  // separator per boundary (one pass per boundary), not O(n²) expanded
  // before-pairs; barycenter ordering below then runs on the separated ranks.
  // No-op when there are no bands, so byte-stability holds.
  if (constraints.bands && constraints.bands.length >= 2) {
    for (let b = 0; b < constraints.bands.length - 1; b++) {
      const aRanks = constraints.bands[b]!
        .map((id) => rank.get(id)).filter((r): r is number => r !== undefined);
      if (aRanks.length === 0) continue;
      const maxA = Math.max(...aRanks);
      for (const id of constraints.bands[b + 1]!) {
        const r = rank.get(id);
        if (r !== undefined && r <= maxA) rank.set(id, maxA + 1);
      }
    }
  }

  // Build ranks → ordered id lists (declaration order initially).
  const maxRank = Math.max(0, ...Array.from(rank.values()));
  const ranks: string[][] = Array.from({ length: maxRank + 1 }, () => []);
  // Pins first at their pole (fixed cross order), then real items after.
  for (const id of minPins) ranks[0]!.push(id);
  for (const id of idList) ranks[rank.get(id) ?? 0]!.push(id);
  for (const id of maxPins) ranks[rank.get(id) ?? 0]!.push(id);

  // Predecessor/successor adjacency (by original forward edges, on real ids).
  const preds = new Map<string, string[]>();
  const succs = new Map<string, string[]>();
  for (const it of layItems) {
    preds.set(it.id, []);
    succs.set(it.id, []);
  }
  for (const e of forward) {
    if (itemMap.has(e.from) && itemMap.has(e.to)) {
      succs.get(e.from)!.push(e.to);
      preds.get(e.to)!.push(e.from);
    }
  }

  // Tidy may start from a declaration-independent topology order. Explicit
  // `arrange order` groups are re-applied after seeding and remain binding.
  if (seed !== 'declaration') {
    const topologyKey = (id: string): string => {
      const ps = [...(preds.get(id) ?? [])].sort();
      const ss = [...(succs.get(id) ?? [])].sort();
      return `${String(ps.length).padStart(4, '0')}:${String(ss.length).padStart(4, '0')}:${ps.join(',')}>${ss.join(',')}:${id}`;
    };
    for (let r = 0; r <= maxRank; r++) {
      if (seed === 'reverse') ranks[r] = [...ranks[r]!].reverse();
      else {
        ranks[r] = [...ranks[r]!].sort((a, b) => topologyKey(a).localeCompare(topologyKey(b)));
        if (seed === 'topology-reverse') ranks[r]!.reverse();
      }
      ranks[r] = enforceOrder(ranks[r]!, constraints.order);
    }
  }

  // 3. Within-rank ordering: alternating down/up barycenter sweeps, each
  // optionally followed by an adjacent-pair transpose pass that swaps when it
  // reduces crossings. The fast tier = 2 sweeps, no transpose; the tidy tier =
  // up to `sweeps` sweeps with transpose, keeping the best-scoring ordering.
  const posInRank = (r: number, id: string) => ranks[r]!.indexOf(id);
  const setRank = (r: number, ids: string[]) => { ranks[r] = enforceOrder(ids, constraints.order); };
  // A pure-pin pole rank keeps its fixed cross order (pins never reorder); real
  // items in other ranks barycenter toward it. No-op when there are no pins.
  const isPinRank = (r: number): boolean =>
    hasPins && ranks[r]!.length > 0 && ranks[r]!.every((id) => isPin(id));

  let bestOrder = ranks.map((r) => [...r]);
  let bestCrossings = countCrossings(ranks, succs, rank);
  let sweepsWithoutImprovement = 0;

  for (let sweep = 0; sweep < sweeps; sweep++) {
    const down = sweep % 2 === 0;
    if (down) {
      for (let r = 1; r <= maxRank; r++) {
        if (isPinRank(r)) continue;
        const cur = ranks[r]!;
        const positions = new Map<string, number>();
        for (const id of cur) {
          const p = preds.get(id) ?? [];
          positions.set(id, baryOf(p, new Map(p.map((x) => [x, posInRank(r - 1, x)]))));
        }
        setRank(r, sortByBary(cur, positions));
      }
    } else {
      for (let r = maxRank - 1; r >= 0; r--) {
        if (isPinRank(r)) continue;
        const cur = ranks[r]!;
        const positions = new Map<string, number>();
        for (const id of cur) {
          const su = succs.get(id) ?? [];
          positions.set(id, baryOf(su, new Map(su.map((x) => [x, posInRank(r + 1, x)]))));
        }
        setRank(r, sortByBary(cur, positions));
      }
    }

    if (doTranspose) {
      // Tidy-tier crossing descent. Try every pair, not only adjacent pairs:
      // accepting adjacent improvements alone gets stuck in common fan-out
      // layouts where moving one node past two siblings is beneficial but
      // either individual adjacent swap is neutral. Keep descending until a
      // complete pass finds no improvement. This is intentionally the costly
      // quality tier; the fast tier never enters this block.
      const exhaustive = idList.length <= 80;
      for (let iter = 0; iter < (exhaustive ? Math.max(4, idList.length) : 4); iter++) {
        let improved = false;
        for (let r = 0; r <= maxRank; r++) {
          if (isPinRank(r)) continue;
          const cur = ranks[r]!;
          for (let i = 0; i < cur.length - 1; i++) {
            const end = exhaustive ? cur.length : Math.min(cur.length, i + 2);
            for (let j = i + 1; j < end; j++) {
              const before = countCrossings(ranks, succs, rank);
              const swapped = [...cur];
              [swapped[i], swapped[j]] = [swapped[j]!, swapped[i]!];
              ranks[r] = enforceOrder(swapped, constraints.order);
              const after = countCrossings(ranks, succs, rank);
              if (after < before) {
                improved = true;
                // Continue from the accepted order, so later candidates see
                // the improvement instead of the stale pre-swap rank.
                cur.splice(0, cur.length, ...ranks[r]!);
              } else {
                ranks[r] = enforceOrder(cur, constraints.order);
              }
            }
          }
        }
        if (!improved) break;
      }
    }

    const crossings = countCrossings(ranks, succs, rank);
    if (crossings < bestCrossings) {
      bestCrossings = crossings;
      bestOrder = ranks.map((r) => [...r]);
      sweepsWithoutImprovement = 0;
    } else {
      sweepsWithoutImprovement++;
    }
    if (sweepsWithoutImprovement >= 2) break; // early stop
  }
  // Restore the best-scoring ordering.
  for (let r = 0; r <= maxRank; r++) ranks[r] = enforceOrder(bestOrder[r] ?? [], constraints.order);

  // 4. Coordinates (TB): rank y + per-rank greedy x, then parent-centering.
  const rankHeight = (r: number) => {
    let h = 0;
    for (const id of ranks[r] ?? []) h = Math.max(h, itemMap.get(id)?.h ?? 0);
    return h;
  };

  const marginTop = 0;
  const rankY: number[] = [];
  {
    let y = marginTop;
    for (let r = 0; r <= maxRank; r++) {
      rankY.push(y);
      y += rankHeight(r) + opts.rankGap;
    }
  }

  // Per-rank x assignment: greedy left-to-right.
  const pos = new Map<string, { x: number; y: number; rank: number }>();
  const rankWidths: number[] = [];
  for (let r = 0; r <= maxRank; r++) {
    const ids = ranks[r] ?? [];
    let x = 0;
    for (const id of ids) {
      const it = itemMap.get(id)!;
      pos.set(id, { x, y: rankY[r]!, rank: r });
      x += it.w + opts.nodeGap;
    }
    rankWidths.push(ids.length > 0 ? x - opts.nodeGap : 0);
  }

  // Parent-centering pass: nudge a node toward the mean x of its successors
  // when they all share one rank and the slot is free.
  for (let r = 0; r < maxRank; r++) {
    const ids = ranks[r] ?? [];
    for (const id of ids) {
      const s = succs.get(id) ?? [];
      if (s.length === 0) continue;
      const succRanks = new Set(s.map((x) => rank.get(x) ?? 0));
      if (succRanks.size !== 1) continue;
      const sr = s[0]! && (rank.get(s[0]!) ?? 0);
      const meanX = s.reduce((acc, x) => acc + (pos.get(x)?.x ?? 0), 0) / s.length;
      const me = pos.get(id)!;
      const it = itemMap.get(id)!;
      const desiredCenter = meanX + (s.length > 0 ? ((itemMap.get(s[0]!)?.w ?? 0) - it.w) / 2 : 0);
      if (Number.isFinite(desiredCenter)) {
        // check no overlap with neighbors at desiredCenter
        if (slotFree(ids, id, desiredCenter, it.w, pos, opts.nodeGap)) {
          pos.set(id, { x: desiredCenter, y: me.y, rank: me.rank });
        }
      }
      void sr;
    }
  }

  // Re-run greedy x per rank after centering (resolve any collisions left).
  for (let r = 0; r <= maxRank; r++) {
    const ids = ranks[r] ?? [];
    // sort by current x then declaration order
    const sorted = [...ids].sort((a, b) => (pos.get(a)?.x ?? 0) - (pos.get(b)?.x ?? 0));
    let x = 0;
    for (const id of sorted) {
      const it = itemMap.get(id)!;
      const p = pos.get(id)!;
      pos.set(id, { x: Math.max(x, p.x), y: p.y, rank: p.rank });
      x = pos.get(id)!.x + it.w + opts.nodeGap;
    }
    rankWidths[r] = ids.length > 0 ? (x - opts.nodeGap) : 0;
  }

  // 5. `align` constraints: best-effort — set members to the mean x if no overlap.
  // (Fast tier; tidy tier does this properly. We never error here; warnings are
  // emitted by the caller if needed.)
  for (const group of constraints.align) {
    const xs = group.map((id) => pos.get(id)?.x).filter((v): v is number => v !== undefined);
    if (xs.length < 2) continue;
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    for (const id of group) {
      const p = pos.get(id);
      if (!p) continue;
      pos.set(id, { x: mean, y: p.y, rank: p.rank });
    }
    // re-resolve collisions within each affected rank
    const affectedRanks = new Set(group.map((id) => pos.get(id)?.rank ?? 0));
    for (const r of affectedRanks) {
      const ids = ranks[r] ?? [];
      const sorted = [...ids].sort((a, b) => (pos.get(a)?.x ?? 0) - (pos.get(b)?.x ?? 0));
      let x = 0;
      for (const id of sorted) {
        const it = itemMap.get(id)!;
        const p = pos.get(id)!;
        pos.set(id, { x: Math.max(x, p.x), y: p.y, rank: p.rank });
        x = pos.get(id)!.x + it.w + opts.nodeGap;
      }
    }
  }

  // 6. Normalize so the minimum x and y are 0 (top-left origin).
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const id of idList) {
    const p = pos.get(id)!;
    const it = itemMap.get(id)!;
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x + it.w);
    maxY = Math.max(maxY, p.y + it.h);
  }
  if (Number.isFinite(minX)) {
    for (const id of idList) {
      const p = pos.get(id)!;
      pos.set(id, { x: p.x - minX, y: p.y - minY, rank: p.rank });
    }
    maxX -= minX;
    maxY -= minY;
  }

  // 7. direction LR: transpose axes (swap x/y), widths/heights stay logical.
  if (opts.direction === 'LR') {
    for (const id of idList) {
      const p = pos.get(id)!;
      pos.set(id, { x: p.y, y: p.x, rank: p.rank });
    }
    [maxX, maxY] = [maxY, maxX];
  }

  // 8. Metrics.
  const crossings = countCrossings(ranks, succs, rank);
  let edgeLength = 0;
  let bends = 0;
  for (const e of forward) {
    if (isPin(e.from) || isPin(e.to)) continue; // ports carry no real geometry
    const a = pos.get(e.from), b = pos.get(e.to);
    const ia = itemMap.get(e.from), ib = itemMap.get(e.to);
    if (!a || !b || !ia || !ib) continue;
    const ax = a.x + ia.w / 2, ay = a.y + ia.h / 2;
    const bx = b.x + ib.w / 2, by = b.y + ib.h / 2;
    edgeLength += Math.abs(bx - ax) + Math.abs(by - ay);
    if (a.rank !== b.rank && (Math.abs(ax - bx) > 1 && Math.abs(ay - by) > 1)) bends++;
  }

  // B2 — pins are virtual border ports: drop them from the position output so
  // callers only ever see real items. No-op when there are no pins.
  for (const it of pinItems) pos.delete(it.id);

  return {
    pos,
    backEdges: backEdgeSet,
    waypoints: new Map(),
    metrics: {
      crossings,
      edgeLength: Math.round(edgeLength),
      bends,
      area: [Math.max(0, maxX), Math.max(0, maxY)] as [number, number],
    },
  };
}

/**
 * Auto-arrange entry point. Dispatches to the fast or tidy tier based on
 * `opts.quality` (default `tidy` since Phase 5). The fast tier stays maintained
 * as the DV4004 fallback and the `arrange quality fast` per-diagram override.
 */
export function arrange(
  items: ArrangeItem[],
  edges: ArrangeEdge[],
  constraints: ArrangeConstraints,
  optsIn: Partial<ArrangeOptions> = {},
): ArrangeResult {
  const opts: ArrangeOptions = { ...DEFAULT_OPTS, ...optsIn };
  const TIDY_ITEM_CAP = 500; // over this, fall back to fast (DV4004 equivalent)
  if (opts.quality === 'tidy' && items.length <= TIDY_ITEM_CAP) {
    // Small/medium diagrams get deterministic multi-start search. Declaration
    // order is one candidate, never a hidden constraint; topology/reverse
    // seeds escape local minima. Larger tidy diagrams retain one start to keep
    // the documented safety cap useful.
    const seeds: ArrangeSeed[] = opts.seed
      ? [opts.seed]
      : items.length <= 80
        ? ['declaration', 'topology', 'topology-reverse', 'reverse']
        : ['declaration'];
    const candidates = seeds.map((seed) => arrangeCore(items, edges, constraints, opts, 8, true, seed));
    const area = (r: ArrangeResult) => r.metrics.area[0] * r.metrics.area[1];
    candidates.sort((a, b) =>
      a.metrics.crossings - b.metrics.crossings
      || a.metrics.bends - b.metrics.bends
      || a.metrics.edgeLength - b.metrics.edgeLength
      || area(a) - area(b));
    return candidates[0]!;
  }
  return arrangeCore(items, edges, constraints, opts, 2, false, 'declaration');
}

/**
 * Count layered edge crossings, including edges that skip ranks.
 *
 * The old scorer only considered edges whose endpoints occupied adjacent
 * ranks. That made long architecture edges invisible to `tidy`, even though
 * their routed segments cross several intermediate bands. Here each edge is
 * treated as a straight monotone segment in rank/order space. Two edges cross
 * when their relative order reverses anywhere in their shared rank interval.
 * Shared endpoints are excluded: a fan-in/fan-out at a node is not a crossing.
 * O(E²), deliberately acceptable for the <=500-node tidy tier.
 */
function countCrossings(
  ranks: string[][],
  succs: Map<string, string[]>,
  rank: Map<string, number>,
): number {
  const order = new Map<string, number>();
  for (const ids of ranks) {
    const scale = Math.max(1, ids.length - 1);
    ids.forEach((id, i) => order.set(id, i / scale));
  }
  interface LayerEdge { from: string; to: string; r0: number; r1: number; p0: number; p1: number; }
  const edges: LayerEdge[] = [];
  for (const [from, tos] of succs) {
    for (const to of tos) {
      const rf = rank.get(from), rt = rank.get(to);
      const pf = order.get(from), pt = order.get(to);
      if (rf === undefined || rt === undefined || pf === undefined || pt === undefined || rf === rt) continue;
      if (rf < rt) edges.push({ from, to, r0: rf, r1: rt, p0: pf, p1: pt });
      else edges.push({ from: to, to: from, r0: rt, r1: rf, p0: pt, p1: pf });
    }
  }
  const at = (e: LayerEdge, r: number) => e.p0 + (e.p1 - e.p0) * ((r - e.r0) / (e.r1 - e.r0));
  let total = 0;
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const a = edges[i]!, b = edges[j]!;
      if (a.from === b.from || a.from === b.to || a.to === b.from || a.to === b.to) continue;
      const lo = Math.max(a.r0, b.r0), hi = Math.min(a.r1, b.r1);
      if (hi <= lo) continue;
      const d0 = at(a, lo) - at(b, lo);
      const d1 = at(a, hi) - at(b, hi);
      if (d0 * d1 < -1e-9) total++;
    }
  }
  return total;
}

/** Whether placing `id` at `desiredX` (width w) avoids overlap with rank siblings. */
function slotFree(
  ids: string[],
  id: string,
  desiredX: number,
  w: number,
  pos: Map<string, { x: number; y: number; rank: number }>,
  gap: number,
): boolean {
  for (const other of ids) {
    if (other === id) continue;
    const p = pos.get(other);
    if (!p) continue;
    if (Math.abs(p.x - desiredX) < w + gap) {
      // crude overlap check using left edges; good enough for a best-effort nudge
      if (!(desiredX + w + gap <= p.x || p.x + 9999 <= desiredX)) return false;
    }
  }
  return true;
}
