# tools/icons — icon-pack ingestion pipeline (hotfix-09)

Fetches, normalizes, themes and emits the engine icon packs, plus a review
contact sheet. The engine is zero-runtime-dependency, so only the *output*
(`engine/icons/packs/*.ts`) is committed; this directory holds the generator.

## Quick start

```bash
bun run tools/icons/build.ts
```

This builds every pack whose source assets are available and (re)writes:

- `engine/icons/packs/tech.ts` — tech pack (Simple Icons, CC0-1.0)
- `tools/icons/contact-sheet.html` — review UI (light + dark, grouped by pack)

The cloud packs (aws/gcp/azure) are `pending-assets`: their manifest + allowlist
are recorded in `manifest.ts`, but the generator skips them until the official
vendor artwork is dropped into `tools/icons/assets/<pack>/`.

## Manifest

`manifest.ts` pins each pack's source URL, version, license and per-icon specs
(`ref`, source slug, brand hex, aliases, license). Re-runs are reproducible
because Simple Icons is pinned to release `16.26.0`.

## Tech pack (ready)

Source: Simple Icons `16.26.0` (CC0-1.0 collection). Each icon is a single
monochrome `<path>` in a 24×24 viewBox. The pipeline:

1. Fetch `<slug>.svg` from the pinned release.
2. Extract the single path `d` (assert exactly one path, strip `<title>`).
3. Theme onto the davinci 64×64 tile: brand-filled rounded square (`rx 11`) +
   the path scaled 24→56 inside the 4px-padding content box.
4. Pick the glyph color by WCAG non-text contrast: white by default, dark
   (`#1E293B`) when white falls below 3:1 (Vault, ClickHouse).
5. Emit `tech.ts` with a source/license header and a per-icon license table.

## Cloud packs (pending official assets)

`gcp` and `azure` require the official vendor icon packages, which are
license-gated binary zips that cannot be vendored here. To generate one:

1. Download the official set:
   - AWS — <https://aws.amazon.com/architecture/icons/>
   - GCP — <https://cloud.google.com/icons>
   - Azure — <https://learn.microsoft.com/en-us/azure/architecture/icons/>
2. Unzip into `tools/icons/assets/<pack>/` (one `.svg` per icon, named per the
   vendor tree).
3. Fill in each manifest icon's `source` field with the vendor file basename
   and implement the pack-specific normalizer (flatten groups/transforms, run
   svgo, rescale to 64×64 with 4px padding, prefix ids, budget-check ~4KB/icon).
   GCP/Azure marks are *bare glyphs* and need a neutral plate
   (`#FFFFFF` fill, `#E2E8F0` 1px stroke); AWS icons carry their own gradient
   squares. Keep official artwork/colors unmodified per vendor guidelines.
4. Set the pack `status` to `ready` and run `bun run tools/icons/build.ts`.
5. Register the emitted pack in `engine/icons/registry.ts` (`ensureCore`) and add
   aliases.

The pack fully replaces the former hand-drawn `aws-core` glyphs (that file
was removed); a diagram must never mix the two styles. msk, nat-gateway, user and users have no Arch_*_64 service icon in
the pinned release and stay pending (see `AWS_PENDING` in manifest.ts).

## Contact sheet

`contact-sheet.html` renders every ingested icon at 56px on the davinci canvas,
grouped by pack, labeled with its `pack.ref`, with a light/dark toggle. Pending
packs show dashed placeholders. This is the review gate: a pack's icons are
committed only after the sheet is approved.

## PNG smoke

Every icon survives the CLI's PNG rasterizer — verified by rendering
`examples/arch-tech-stack.dsl`:

```bash
cli/dist/davinci examples/arch-tech-stack.dsl -f png -s 1 -o /tmp/tech@1x.png
cli/dist/davinci examples/arch-tech-stack.dsl -f png -s 2 -o /tmp/tech@2x.png
```

The engine test `render-all-icons smoke` in `engine/icons.test.ts` also renders
one node per tech icon and asserts each emits a 64×64 inner `<svg>`.