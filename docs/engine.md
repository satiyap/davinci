# The Davinci render engine — what it must do, and how it should think

This doc is the contract for the layout/render algorithm. It exists because we
kept fixing one visual defect and regressing another ("loopy regressions").
The cure is to write down the **bare minimum set of rules** the output must
satisfy — independent of how any particular pass is implemented. Passes may
come and go; the rules may not.

Diagnosis, honestly stated: every regression loop so far traced back to a
**missing rule**, not to the architecture. Zone fit wasn't an enforced
invariant, so a growth pass silently broke it; contained nodes weren't covered
by the centering rule, so landing jogs appeared; label padding had no test, so
it drifted. So the strategy is: freeze the rulebook first, fix root causes
inside the proven architecture second, and hold a rewrite in reserve as a
contingency justified by data (see §5).

This first version covers **architecture diagrams** only. Sequence and
workflow sections will follow the same template.

---

## 1. The two-tier contract

Everything the engine does falls into one of two tiers. The distinction is the
whole point of this doc:

- **Invariants (I-rules)** — properties of the final SVG that must hold on
  *every* diagram. Each one is enforced by a test over the shipped examples
  and repro fixtures. A change that breaks an I-rule is a bug, full stop, no
  matter how much it improves anything else.
- **Objectives (O-rules)** — quantities we minimize, in a fixed priority
  order. Trade-offs between objectives are allowed *only* in this order
  (a change may worsen a lower objective to improve a higher one, never the
  reverse). The order **is** the calibration of "what kind of render engine we
  want": it says a diagram with one more crossing but no line grazing a node
  is better than the opposite.

When a new user-reported defect arrives, the first question is: *which rule
does this violate?* If none, the fix starts by adding the rule (and its test),
then making the engine satisfy it — exactly the hotfix-doc-first process from
Hotfix 11, made permanent.

### 1.1 Invariants (must always hold)

| # | Rule | Enforced by |
|---|---|---|
| I1 | **Zone legality.** A line may pass through a zone's box only if one of its endpoints is inside that zone (nesting counts geometrically). | `zoneHits === 0` per fixture in `architecture.test.ts` |
| I2 | **Zone fit.** Every zone box is the bounding box of its direct members plus fixed padding: 20 px left/right/bottom, 30 px top (header strip), measured within ±2 px. Padding is sized so a 10 px arrowhead lands clearly *inside* the border. | zone-fit test in `architecture.test.ts` |
| I3 | **No collisions.** No line passes through a node it doesn't terminate at; no two nodes or zones overlap. | `nodeHits === 0`; arrange non-overlap tests |
| I4 | **Clearance.** A line segment keeps ≥ 8 px from any foreign node (`nodeMargin`), ≥ 12 px from parallel lines (`TRACK_CLEAR`), and long runs keep ≥ 32 px from zone borders they merely pass (`ZONE_LANE_GAP`). Person/actor nodes carry a *stronger* per-shape requirement layered on top of the general 8 px rule: routed edges keep ≥ 16 px from a human figure (`personClearance`). The two numbers are not contradictory — 16 px is the special case, 8 px the default. | nodeMargin score + inflated-box test; lane-gap tests |
| I5 | **No landing jogs.** The final approach into a node is a straight run of at least JETTY-scale length (≥ 36 px) — no short stub bend right before the arrowhead. Symmetric for departures. A separate 12 px *mangled-head guard* is a hard renderer-sanity floor (distinct from this aesthetic rule): it guarantees the marker is never drawn on a degenerate stub, and it stays enforced universally even where the 36 px aesthetic rule is still being paid down (see the B1 ratchet baseline). | landing-jog tests in `arrange.test.ts` |
| I6 | **Lone-edge centering.** If exactly one line attaches to a node side, it attaches at that side's center (± 4 px). Prefer moving/aligning the *component* so the line is straight over bending the line. | `offCenter` score; centering tests |
| I7 | **Readable labels.** A line label straddles its line (centered on it), sits over a background pill so the line doesn't strike through the glyphs, and keeps ≥ 14 px from arrowheads and other objects. | label tests in `route.test.ts` |
| I8 | **Fan nesting.** Edges fanning out of (or into) the same node must not cross *each other*. | V6.2 sibling-fan test in `arrange.test.ts` |
| I9 | **Band separators.** When `arrange band` is active (Hotfix 14 W2), for each consecutive band pair (A, B) every member of A ranks before every member of B along the rank axis (`maxRank(A) < minRank(B)`). One violation unit per band boundary, scored by the spacing race / repair loop as a first-class constraint (a hard rule, like a user `before`). | `perRule.I9` in `audit.ts`; band tests in `architecture.test.ts` |

### 1.2 Objectives (minimize, in this order)

1. **O1 Crossings** — line×line intersections. Current OTT baseline ≤ 10.
2. **O2 Bends** — total turns across all lines.
3. **O3 Length** — total line length (prefer short direct runs).
4. **O4 Symmetry/balance** — centered attachments beyond the lone-edge case,
   even distribution of ports along a side.
5. **O5 Shared trunks** — multiple same-label lines into (out of) one node
   merge into a trunk that forks near the far ends, with the label on the
   shared section. *(Aspirational — unimplemented; today the engine only
   nests fans, it does not merge them. Promote to implemented when built.)*

**Non-goal: canvas compactness.** Product direction (Hotfix 13): rule
conformance is preferred over tightness — a roomy diagram that satisfies the
rules beats a compact one that doesn't, or even one that merely ties.
Whole-canvas area is at most a last-place tie-breaker inside `RoutedScore`
and must never be traded against any rule or objective above. Zone-level
tightness is a different thing and stays enforced, as invariant I2 (zone
fit); the content-vs-canvas ratio tests guard only against pathological
empty-canvas bugs, not against roomy layouts.

The invariants always outrank every objective. Within objectives, the order
above is strict — and it matches the `RoutedScore` comparison order in
`engine/architecture/layout.ts` (nodeHits, zoneHits, nodeMargin ⇒ invariants;
then overlaps, crossings, bends, zoneMargin, offCenter, length, with area
trailing as the last-place tie-breaker per the non-goal above). The
`zoneMargin` and `offCenter` components sit between bends and length: they are
low-cost balance/clearance tie-breakers, ranked above raw length and area.

### 1.3 Repair moves (the sanctioned toolbox)

When a rule is violated or an objective can be improved, the engine prefers
**geometry changes over routing tricks**, in this order:

1. **Move** a component (translation passes; contained nodes included, bounded
   to their zone's padded interior).
2. **Swap** two sibling components (scored sibling swaps).
3. **Resize** a component so ports align and a bend disappears, bounded by a
   max stretch ratio so shapes stay recognizable. *(Implemented — Hotfix 12
   B3; `RESIZE_MAX_RATIO = 1.5`, person/actor excluded.)*
4. Only then: reroute the line.

---

## 2. The current architecture (what actually runs)

A global optimizer, in phases. Knowing this shape is what makes defects
attributable:

1. **Arrange** (`graph/arrange.ts` + `architecture/layout.ts`): global rank
   assignment (Sugiyama-style), zones arranged recursively as super-nodes;
   12 seeded plans raced via multi-start; winners picked by `RoutedScore`.
2. **Route** (`graph/channel.ts`): the channel planner — carriers/tracks,
   border keep-outs, zone-legality windows, port groups, straightening and
   snap passes, budgeted swap/permutation optimization.
3. **Tidy** (`architecture/layout.ts`): score-guarded whole-diagram repair —
   node translation, Z-snap, lone-attachment recentering, sibling swaps,
   zone re-fit, canvas trim. **Hotfix 13 W2** adds an audit-driven repair
   loop after the existing passes — the audit itself picks the worst violation
   and tries the §1.3 repair menu until a strict Pareto improvement is found,
   terminating at a fixed point (unrepairable violations are recorded, never
   patched cosmetically).
4. **Spacing race** (Hotfix 13 W1, `layoutArchitecture`): the whole
   multi-start is raced over four spacing presets and the winner is chosen by
   **rule conformance first** (fewest I-rule violations, then `RoutedScore`
   with `area` excluded). Spacing is a search dimension, not a user choice —
   `arrange spacing` and `arrange quality` are no longer DSL directives (the
   engine always races spacing and always uses the tidy tier), so quality takes
   the time it takes and the user never tunes knobs.
5. **Parallel-lane separation** (Hotfix 13 W3, `graph/channel.ts`): after the
   route optimize passes, a separation sweep nudges cross-carrier lanes that
   landed within `TRACK_CLEAR` of each other apart by `TRACK_PITCH`, scored by
   a `parallelHugs` term ranked just above crossings.

Known structural weakness (the root cause behind most placement inversions):
the recursive container arrange **drops cross-boundary edges**, so a zone's
members are placed blind to their outside connections. Hotfix 12 B2 attacks
this directly with a score-guarded round-2 arrange that projects external
endpoints as pinned border ports; the sibling-swap pass remains as a backstop
for inversions round 2 cannot express.

---

## 3. Locality of blame (a requirement, not an architecture)

The property we actually need to stop regression whack-a-mole is: **when a
defect appears, it must be attributable to one rule and one pass.** That is a
*debuggability requirement* on the current engine, not a reason to rewrite it:

- Every I-rule has a per-fixture test, so a violation names the rule.
- The engine should be able to report, for a given geometry decision, which
  pass produced it (e.g. a debug trace of pass-by-pass score deltas per
  fixture). Build this into the test tooling as needed.
- Objective baselines (e.g. OTT crossings ≤ 10) are recorded per fixture, so
  an emergent global trade — like the crossings 5 → 9 shift in Hotfix 11 — is
  *visible and documented*, never silent.

---

## 4. Roadmap (ordered)

1. **Freeze the rulebook.** Any new defect report gets classified against
   §1.1/§1.2 first; new classes become new I-rules with tests *before* the
   fix lands. *(Landed — Hotfix 12 B1: `engine/architecture/audit.ts` measures
   every I-rule using the optimizer's own geometry, and
   `architecture.test.ts` runs a per-fixture × per-rule matrix ratcheted
   against `engine/testdata/rule-baseline.json`.)*
2. **Cross-boundary-aware zone arrange.** Feed dropped cross-boundary edges
   into container arrangement as port constraints on the zone's border
   (ELK-style hierarchical ports). This kills the placement-inversion class
   at the source instead of repairing it with sibling swaps. *(Landed —
   Hotfix 12 B2: `ArrangeItem.pin` border ports + a score-guarded round-2
   arrange, admitted only when it regresses no I-rule. Sibling swaps remain as
   a backstop.)*
3. **Resize-to-straighten.** Add component resizing to the repair toolbox
   (§1.3): grow a node so two ports align and a bend disappears. *(Landed —
   Hotfix 12 B3: a tidy resize pass bounded by `RESIZE_MAX_RATIO`, person/actor
   excluded, score- and rule-guarded.)*
4. **Trunk merge (O6).** Same-label fan edges share a physical trunk with a
   single label on the shared run, forking near the far end. *(Unimplemented —
   deferred to its own hotfix; it changes routing topology.)*
5. **Pass-attribution tooling (§3).** Per-fixture, per-pass score traces so
   any regression names its culprit pass. *(Landed — Hotfix 12 B4: an optional
   `trace` hook on every score-guarded pass + `engine/scripts/trace.ts`.)*

---

## 5. Contingency: the layered-sweep rewrite

An alternative architecture was considered: build the diagram as a
left-to-right (or top-to-bottom) sweep of thin layers — seed the first two
layers, then grow one layer at a time, optimizing locally as each layer lands
(zone-local layout, lone-edge centering, fan funnel/fork, corridor threading),
repairing by move/swap/resize, with a bounded ripple into directly-connected
layers only.

Its rules were absorbed into §1 (I5, I6, I8, O6, and the §1.3 repair order all
come from it). The sweep **as an architecture** is deliberately deferred:

- A one-directional greedy sweep is myopic: where a node in layer 2 belongs
  depends on layer 8. The placement inversions we hit came precisely from
  deciding with local information; the sweep would bake that in. The layout
  literature (Sugiyama, Graphviz, ELK) converged on global ranking plus
  *bidirectional* sweeps run to convergence for exactly this reason.
- Zones span layers, so zone boxes — which routing must respect (I1/I2) —
  aren't known until their last member lands; layer-final routing is illusory.
- A rewrite trades battle-tested heuristics for a fresh set of unknown bugs,
  while the observed regressions were missing *rules*, not architectural
  emergence.

**Trigger for revisiting:** if, after the rulebook is frozen and roadmap items
1–2 have landed, defect reports still arrive as whack-a-mole regressions
(fixing one rule breaks another repeatedly, with pass attribution showing
cross-pass interference rather than missing rules), that is the evidence the
architecture itself is the bottleneck — then design the sweep properly, behind
the frozen rulebook, so every step is provably non-regressing.

---

## 6. Change discipline

- A PR that touches layout/routing must state which rules it affects.
- I-rule tests are never weakened to make a change pass. Objective baselines
  (e.g. OTT crossings ≤ 10) may move only with a written justification in a
  hotfix doc, as in `hotfix-11-implementation.md`.
- Every user-visible defect class gets a fixture under `engine/testdata/repro/`
  and an assertion tied to its rule number.
