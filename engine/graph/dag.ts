/**
 * DAG primitives for the auto-arrange pipeline (Phase 1).
 *
 * - `detectBackEdges`: iterative DFS that classifies edges into forward/back.
 *   Back edges (to a node on the DFS stack) are excluded from ranking so the
 *   remaining graph is a DAG.
 * - `longestPathRanks`: longest-path layering via Kahn topological order over
 *   forward edges: `rank(n) = max(rank(pred) + 1, 0)`. Sources rank 0.
 *
 * Pure, deterministic, no I/O. Tie-breaks always resolve by declaration order.
 */
import type { ArrangeEdge, ArrangeItem } from './arrange';

export interface EdgeKeyable {
  from: string;
  to: string;
}

/** Stable string key for an edge (used internally for sets/maps of edges). */
export function edgeKey(e: EdgeKeyable): string {
  return `${e.from}->${e.to}`;
}

/**
 * Classify edges as forward or back via iterative DFS in declaration order.
 *
 * DFS roots are **all items in declaration order** (H2) — not the in-degree-0
 * sources. Declaration order is the author's mental "story order", so DFS
 * enters a cycle at the earliest-declared participant and breaks the edge that
 * loops back to it. Picking in-degree-0 sources as roots could enter a cycle
 * from an unrelated branch and mark the wrong edge as back, rotating the whole
 * diagram (e.g. a normal `CDN -> Viewer` response flipping Core left of the
 * clients that call it). Neighbours are visited in declaration order too.
 *
 * Returns the set of back-edge keys and the forward-edge list (back edges
 * removed).
 *
 * Future refinement (only if a repro still flips): when a cycle offers a
 * choice, prefer breaking edges whose target kind is `person`/`actor`. Not
 * built now — declaration-order roots resolve every known case.
 */
export function detectBackEdges(
  items: ArrangeItem[],
  edges: ArrangeEdge[],
): { back: Set<string>; forward: ArrangeEdge[]; roots: string[] } {
  const ids = new Set(items.map((it) => it.id));
  const adj = new Map<string, string[]>();
  for (const id of ids) {
    adj.set(id, []);
  }
  for (const e of edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) continue;
    adj.get(e.from)!.push(e.to);
  }

  // Roots = every item, visited in declaration order (in-degree is no longer
  // used for root selection; see the doc comment above).
  const roots = items.map((it) => it.id);

  const back = new Set<string>();
  const forward: ArrangeEdge[] = [];
  // Iterative DFS with a color stack: WHITE=unvisited, GRAY=on stack, BLACK=done.
  const WHITE = 0, GRAY = 1, BLACK = 2;
  const color = new Map<string, number>();
  for (const id of ids) color.set(id, WHITE);

  const visit = (start: string) => {
    if (color.get(start) !== WHITE) return;
    // stack entries: [node, childIndex]
    const stack: [string, number][] = [[start, 0]];
    color.set(start, GRAY);
    while (stack.length > 0) {
      const [node, ci] = stack[stack.length - 1]!;
      const children = adj.get(node) ?? [];
      if (ci < children.length) {
        stack[stack.length - 1]![1] = ci + 1;
        const child = children[ci]!;
        const c = color.get(child);
        if (c === WHITE) {
          color.set(child, GRAY);
          stack.push([child, 0]);
        } else if (c === GRAY) {
          // back edge node -> child
          back.add(`${node}->${child}`);
        }
        // BLACK: cross/forward edge — not a back edge
      } else {
        color.set(node, BLACK);
        stack.pop();
      }
    }
  };

  for (const r of roots) visit(r);
  // All items are roots already; this second pass is a no-op kept for safety if
  // roots is ever narrowed again.
  for (const it of items) if (color.get(it.id) === WHITE) visit(it.id);

  for (const e of edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) continue;
    if (back.has(edgeKey(e))) continue;
    forward.push(e);
  }

  return { back, forward, roots };
}

/**
 * Longest-path ranks over forward edges plus rank-only pseudo-edges.
 *
 * `pseudoEdges` are `before` constraints (A before B → rank(A) < rank(B))
 * that participate in ranking but are never drawn or routed.
 *
 * Returns `rank: Map<id, number>` with sources at 0. Unreachable/disconnected
 * nodes also start at 0.
 */
export function longestPathRanks(
  items: ArrangeItem[],
  forward: ArrangeEdge[],
  pseudoEdges: [string, string][] = [],
): Map<string, number> {
  const ids = new Set(items.map((it) => it.id));
  const adj = new Map<string, string[]>();
  const inDeg = new Map<string, number>();
  for (const id of ids) {
    adj.set(id, []);
    inDeg.set(id, 0);
  }
  const addEdge = (from: string, to: string) => {
    if (!ids.has(from) || !ids.has(to)) return;
    adj.get(from)!.push(to);
    inDeg.set(to, (inDeg.get(to) ?? 0) + 1);
  };
  for (const e of forward) addEdge(e.from, e.to);
  for (const [a, b] of pseudoEdges) addEdge(a, b);

  // Kahn topological order, seeded by declaration order for determinism.
  const queue: string[] = [];
  for (const it of items) if ((inDeg.get(it.id) ?? 0) === 0) queue.push(it.id);

  const rank = new Map<string, number>();
  for (const it of items) rank.set(it.id, 0);

  let head = 0;
  while (head < queue.length) {
    const node = queue[head]!;
    head++;
    for (const child of adj.get(node) ?? []) {
      rank.set(child, Math.max(rank.get(child) ?? 0, (rank.get(node) ?? 0) + 1));
      inDeg.set(child, (inDeg.get(child) ?? 0) - 1);
      if ((inDeg.get(child) ?? 0) === 0) queue.push(child);
    }
  }
  return rank;
}

/** Union-find over `sameRank` groups: returns a representative→members map. */
export function sameRankGroups(
  items: ArrangeItem[],
  groups: string[][],
): Map<string, string[]> {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let p = parent.get(x) ?? x;
    while (parent.get(p) && parent.get(p) !== p) p = parent.get(p)!;
    // path compression
    let cur = x;
    while (parent.get(cur) && parent.get(cur) !== p) {
      const next = parent.get(cur)!;
      parent.set(cur, p);
      cur = next;
    }
    return p;
  };
  const union = (a: string, b: string) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  for (const it of items) parent.set(it.id, it.id);
  for (const group of groups) {
    for (let i = 1; i < group.length; i++) union(group[0]!, group[i]!);
  }
  const result = new Map<string, string[]>();
  for (const it of items) {
    const r = find(it.id);
    if (!result.has(r)) result.set(r, []);
    result.get(r)!.push(it.id);
  }
  return result;
}