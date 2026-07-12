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

The cloud packs (aws/gcp/azure) are generated from official vendor zips fetched
from pinned URLs; the zips are gitignored under `tools/icons/assets/`, only the
generated `engine/icons/packs/*.ts` are committed.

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

## Cloud packs (AWS, GCP, Azure — official)

All three cloud packs are generated from official vendor zips fetched
from pinned URLs (AWS Asset Package, Google core+category zips, Azure Public
Service Icons V23). The zips are gitignored under tools/icons/assets/; only
the generated engine/icons/packs/*.ts are committed. To refresh or add icons:

1. Download the official set:
   - AWS — <https://aws.amazon.com/architecture/icons/>
   - GCP — <https://cloud.google.com/icons>
   - Azure — <https://learn.microsoft.com/en-us/azure/architecture/icons/>
2. Unzip into `tools/icons/assets/<pack>/` (one `.svg` per icon, named per the
   vendor tree).
3. Each pack has a normalizer in `build.ts` placing the art on the 4..60
   content box (so all packs align): AWS keeps its colored square (scale 0.7),
   GCP inlines its class-based fills and strips the `<style>`, Azure keeps its
   unique-id gradients. Artwork/colors are unmodified except geometric rescale.
4. Run `bun run tools/icons/build.ts`; the emitted packs are registered in
   `engine/icons/registry.ts` (`ensureCore`).

The AWS pack replaced the former hand-drawn `aws-core` glyphs (that file was
removed). AWS `msk`, `nat-gateway`, `user` and `users` have no Arch_*_64
service icon in the pinned release and stay pending (see `AWS_PENDING`).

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