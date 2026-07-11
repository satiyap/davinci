# Hotfix 04 — Arrowhead landing: shape-true ports + corner keep-out

Two user-reported defects, both "the arrowhead goes crazy at the destination":

1. **User DB (cylinder):** the arrow enters the node's left side near the top, where the
   drawn outline is the curved cap ellipse — the head floats over / pierces the cap. Root
   cause (verified): `architecture/layout.ts:portPoint` attaches edges to the raw **bounding
   rect** for every kind, ignoring the drawn shape.
2. **CDN Edge (external box):** the arrow enters exactly **at the bottom-left corner**. Root
   cause: the port position is the far endpoint's projected coordinate clamped to the side's
   raw extent — a target beyond the side's range clamps to the corner.

A third contributing factor — final segments shorter than the 10px arrow marker, which makes
the head overlap the preceding bend — is fixed by Hotfix 03's R1 jetty rule and is only
*asserted* here (P3), not re-implemented.

A fourth defect, reported after the initial P1–P3 work landed:

4. **Sharp turn before the box (zone-container hook):** on the OTT repro, several edges
   make a tight Z-bend *just inside* the destination zone's border, producing a visible
   "hook" right before the arrowhead. The bend lands at the gap midpoint between the
   source and the *destination node rect*, but when the node sits deep inside a zone
   container the midpoint is close to the zone border — so the last cross segment runs
   along the zone edge and the final stub is a short jog. Examples (post-P1–P3, verified
   on the OTT golden):
   - `Auth → Session`: last seg 32, **prev seg 15.6** — the bend at x=662.2 is only 15.6px
     from the previous bend, a visible kink.
   - `Bus → Reco`: last seg 18, **prev seg 14** — two consecutive ~14px segments form a
     staircase.
   - `Transcoder → Thumb`: last seg 32, **prev seg 14** — same staircase pattern.
   - `Playback → Media`: last seg 18 — the cross channel at x=1441.6 is only 18px from
     the Media left border, so the arrowhead sits in a tight jog.

   Root cause: `routeEdge`'s Z shape places the cross channel at the raw gap midpoint
   between the two *node* ports. When the destination node is inside a zone, the gap
   midpoint can fall very close to the node (short last stub) or very close to a
   preceding bend (short middle segment), because the inter-rank channel between the
   zone border and the node is narrow. The approach-rail pass (R3) only fires for
   fan groups (k ≥ 2); single edges (k=1) keep the raw midpoint, which can be a bad
   position. There is no minimum-length constraint on *interior* (non-terminal)
   segments — R1's JETTY rule only governs the first and last segments.

A fifth defect, reported from the web app:

5. **Labeled parallel edges overlap:** when two or more edges with different labels share
   a parallel-run track (or run close together), their text labels visually collide — the
   `NUDGE_PITCH` (10px) is far smaller than a typical label width (40–70px at 11px font).
   Additionally, labels on *different* edges can land at nearly the same (x, y) anchor when
   their segments happen to cross or run alongside each other. Verified examples (OT repro):
   - `Viewer → TV` ("watch", labelW=41) and `Viewer → Mobile` ("watch", labelW=41) share
     track x≈104.8 — labels only 24px apart center-to-center, but each is 41px wide.
   - `Transcoder → Media` ("rendition", labelW=67.4) and `Transcoder → Thumb` ("frame",
     labelW=41) are on tracks 600.6 and 595.6 — only 5px apart.
   - `GW → Playback` ("stream") and `Auth → UserDB` ("SQL") have label anchors at
     (964.4, 226.0) and (963.3, 226.0) — dx=1.1, dy=0.0: nearly identical positions on
     different edges.

   Root cause: the R2 nudge pitch is a fixed 10px geometric constant — it separates the
   *lines* but not the *text*. The R4.3 clear-interval placement only avoids edge-edge
   intersections on a single edge's own segment; it does not check other edges' label
   anchors. There is no global label de-collision pass.

**Prerequisites & boundaries:** requires [`hotfix-03-implementation.md`](hotfix-03-implementation.md)
merged (this builds on `routeEdge`, `JETTY`, and the R3 fan distribution). **Do not modify
the Hotfix 03 work order or reopen its PR** — all changes here are additive:
`architecture/layout.ts` (port selection), shape painters in `architecture/svg.ts` (zone
metadata), new assertions appended to `engine/route.test.ts`. Rules from
[`implementation-plan.md`](implementation-plan.md) apply (§1.4 determinism, §8 golden
policy). Phase 5 must keep this file's acceptance tests green.

---

## P1 — Shape-true attachment zones (ports on the drawn outline) · size S

Each shape painter exports a **legal port zone** per side (companion to H5's `shapeBBox`),
and `portPoint` + the R3 fan distribution clamp into it:

| Kind | left/right sides | top | bottom |
|---|---|---|---|
| rect-ish (service, app, external, node, function) | full side | full side | full side |
| database / cache (cylinder, cap height `capH`) | `y + capH*2 … y + h − capH` | center only (cap apex) | center only |
| queue (horizontal cylinder) | center only (cap apex) | `x + capW*2 … x + w − capW` | same |
| gateway (hexagon) | the two side vertices only | flat top segment (middle 50%) | flat bottom segment |
| storage | full left; right side `y … y + h − foldSize` | `x … x + w − foldSize` | full |
| person | figure mid-height ± 8px only | none (never top) | none (label lives there) |

If the R3 symmetric distribution would place a port outside the legal zone, clamp to the
zone edge and let the approach rail absorb the offset (the rail bends, the port stays legal).
The path's final point lies exactly on the drawn outline; with R1's jetty the marker body
always sits on empty canvas, tip touching the border.

"Full side" above is before P2's corner inset — P2 applies on top of every zone.

## P2 — Corner keep-out + adjacent-side switch · size S

`CORNER_KEEPOUT = 10` (export next to `JETTY` in `route.ts`): every port zone is inset 10px
from each end of its side. Port position clamps into the inset zone — never onto a corner.

Additionally, when the far endpoint's projection clamps by **more than half the side
length**, do not clamp at all: **switch to the adjacent side** facing the far endpoint. The
target is really "around the corner", and the neighboring side yields an interior port and a
cleaner Z route (this is what fixes the CDN case properly instead of just sliding the arrow
10px off the corner).

Side-switch determinism: evaluate candidates in fixed order (right, left, bottom, top),
pick the first whose projection lands inside its inset zone; if none, keep the original side
with the clamped port.

## P3 — Regression assertions (append to `engine/route.test.ts`) · size S

Run over every architecture example + the OTT repro (and workflow examples where noted):

- [ ] **Mangled-head guard:** every final segment ≥ 12px — strictly longer than the 10px
      arrow marker (workflow + architecture). Guaranteed by 03's jetty; asserted so Phase 5
      can never regress it silently.
- [ ] **Port-zone guard:** every path endpoint lies inside its node's legal zone per the P1
      table — cylinders: no endpoint within `2·capH` of the bbox top/bottom on left/right
      sides; hexagons: endpoints only at side vertices or flat segments; person: side
      entries only, at shoulder height.
- [ ] **Corner guard:** no path endpoint within 10px of any shape corner (the CDN regression).
- [ ] Side-switch sanity: construct a fixture where the far endpoint projects past a corner
      (small node far below-right of a wide node) and assert the edge attaches to the
      adjacent side, not the clamped corner region.

## P4 — Interior-segment minimum + zone-aware channel placement · size S

Fixes defect 4 (sharp turns / hooks just inside the zone border). Two cooperating rules:

### P4a — Interior-segment minimum ("no short jogs")

R1's JETTY rule enforces a minimum on the *first* and *last* segments, but interior
(middle) segments can still be arbitrarily short — producing the visible staircases
(`Auth→Session` 15.6px middle, `Bus→Reco` 14px middle, `Transcoder→Thumb` 14px middle).

Rule: **every segment** (not just terminals) must be ≥ `MIN_SEG = 8`px. When
`routeEdge` would produce a segment shorter than `MIN_SEG`, the router merges the
offending bend into its neighbor (collapsing the short jog) and re-derives the
channel so the remaining path is still orthogonal and clear.

Implementation: a post-processing pass `mergeShortSegments(points, obstacles)`
that scans the polyline for any segment < `MIN_SEG`, removes the bend that creates
it, and reconnects the neighbors orthogonally. If the merge would create a
diagonal (non-orthogonal) connection, it shifts the bend to the nearest valid
channel instead of removing it. At most 2 merges per edge (same budget as
`avoidObstacles`). Run after `routeEdge` returns, before `applyApproachRails`.

### P4b — Zone-aware channel placement (push the cross channel into the inter-rank gap)

When the destination node sits deep inside a zone container, the raw gap midpoint
between the source and destination *node rects* can fall close to the destination
node — producing a short last stub and a long cross segment that runs along the
zone border. The fix: when choosing the Z cross-channel coordinate, prefer a
position that is ≥ `JETTY` from **both** terminal borders (already enforced by R1)
**and** that sits in the inter-rank gap between the two nodes' containing zone
borders (or the source node border, whichever is closer).

Concretely: compute the gap between the source's right border (for LR) and the
destination's *zone's* left border. If that gap is > `2·JETTY`, place the cross
channel at the midpoint of the **zone-to-zone** gap, not the node-to-node gap.
This pushes the bend out of the zone interior and into the empty channel between
zones, where it belongs. If the zone-to-zone gap is too small (< `2·JETTY`), fall
back to the node-to-node midpoint (R1 behavior).

For edges that don't cross a zone boundary (both endpoints in the same zone, or
neither in a zone), this rule is a no-op — the node-to-node midpoint is already
correct.

### Acceptance — appended to P3 assertions in `engine/route.test.ts`

- [ ] **No short interior segments:** every non-terminal segment ≥ 8px (architecture +
      workflow). The `Auth→Session` 15.6px → merged to ≥ 8px or collapsed; `Bus→Reco`
      and `Transcoder→Thumb` staircases gone.
- [ ] **Zone-channel guard:** for every Z route where the destination is inside a zone
      and the source is outside (or in a different zone), the cross channel lies in the
      gap between the source border and the destination zone border, not inside the
      destination zone.

### Order & golden policy

P4 lands as an additive patch to the P1–P2 work (no changes to P1/P2 code, only
new logic in `routeEdge` / `mergeShortSegments` and the channel-selection in
`routeArchEdges`). Goldens: architecture + OTT repro will change (the hooks are
removed); workflow + sequence goldens should remain byte-identical (workflow has
no zones; the interior-segment minimum may merge a few collinear points but the
rendered SVG should be unchanged).

## P5 — Label separation for parallel and crossing edges · size S

Fixes defect 5 (labeled edges overlap). Two cooperating rules:

### P5a — Label-aware nudge pitch

The R2 parallel-run nudge uses a fixed `NUDGE_PITCH = 10`px. For labeled edges,
the pitch must be at least `max(labelW_i) + 8`px (label width + 4px padding on each
side) so the text rectangles don't overlap. When a track group contains labeled
edges, compute the effective pitch as:

```
pitch = max(NUDGE_PITCH, max_labelW_in_group + 8)
```

This only widens the spacing — it never narrows it below 10px. The center-symmetric
offset formula stays the same (`0, ±P, ±2P …`); only `P` changes per group.
Unlabeled edges in the same group use the same (possibly widened) pitch for visual
consistency.

Implementation: in `offsetParallelRuns`, after grouping by track, scan each
group for labeled edges and compute the effective pitch. Apply the JETTY guard as
today (skip a nudge that would erode a terminal stub).

### P5b — Global label de-collision pass

After all routing and label placement is done, run a final `decollideLabels`
pass over all edge routes that checks every pair of labeled edges for overlap
(anchor distance < `(labelW_a + labelW_b) / 2 + 4` on the cross-axis and < `16px`
on the along-axis). When two labels collide:

1. Try to shift each label along its own segment to a clear interval (reuse the
   R4.3 `clearLabelAnchor` logic, but add the *other label's* anchor as an
   additional intersection point).
2. If shifting along the segment doesn't resolve the collision (the segment is
   too short or all intervals are blocked), nudge the label perpendicular to the
   segment by `±(minLabelW / 2 + 4)` — placing it above/below the line instead of
   on it.
3. Deterministic order: sort colliding pairs by `(min(labelY), min(labelX),
   edgeFrom)`, resolve the first pair, re-scan, repeat. At most 3 passes.

The pass lives in `architecture/layout.ts` and `workflow/layout.ts` (or a shared
helper in `route.ts`), run as the very last step before returning the layout.

### Acceptance — appended to P3/P4 assertions in `engine/route.test.ts`

- [ ] **No label overlap:** for every pair of labeled edges with different labels,
      the label anchors are separated by at least `(labelW_a + labelW_b) / 2 + 4`px
      on the cross-axis or `16px` on the along-axis (architecture + workflow).
- [ ] **Label-aware pitch:** for every parallel-run group containing labeled edges,
      the track spacing ≥ `max(labelW) + 8`px (or `NUDGE_PITCH`, whichever is larger).

### Order & golden policy

P5 lands as an additive patch after P4. Goldens: architecture + OTT repro will
change (labels move to avoid collisions); workflow goldens may change if labeled
parallel edges exist; sequence goldens byte-identical.

One PR: P1 + P2 + P3 (they are one behavior — "where an arrow may land").
P4 is a follow-up patch to the same PR (additive, no P1–P3 changes).
P5 is a further follow-up patch (additive, no P1–P4 changes).

- [ ] All P3 assertions green over the full corpus.
- [ ] All P4 assertions green over the full corpus.
- [ ] All P5 assertions green over the full corpus.
- [ ] Hotfix 03's `route.test.ts` assertions untouched and green.
- [ ] Golden regeneration in one reviewed commit (architecture goldens + OTT repro; workflow
      goldens should be byte-identical — workflow shapes have no curved/corner port hazards;
      investigate if they change). Sequence goldens byte-identical.
- [ ] Visual re-check of the two defect screenshots' regions: User DB entry lands on the
      straight cylinder wall; CDN Edge entry lands mid-side with a full-length final segment.
- [ ] Visual re-check of the OTT repro: no sharp hooks or staircases just inside zone
      borders — `Auth→Session`, `Bus→Reco`, `Transcoder→Thumb`, `Playback→Media` all have
      smooth approaches with all segments ≥ 8px.
- [ ] Visual re-check of the OTT repro: no two labels with different text overlap —
      `Viewer→TV`/`Viewer→Mobile` ("watch") labels are separated by ≥ labelW + 8;
      `Transcoder→Media` ("rendition") / `Transcoder→Thumb` ("frame") labels don't
      collide; `GW→Playback` ("stream") / `Auth→UserDB` ("SQL") labels are moved apart.
