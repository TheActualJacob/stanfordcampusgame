# Vegetation: notes

Everything lives in `src/world/vegetation/` (runtime), `tools/assets/vegetation/` (models, textures, placement rules) and `tools/bake/veg.mjs`. No shared file was changed and no dependency added.

## What exists

| Part | File |
|---|---|
| Species table, texture layers, shared constants | `species.ts` |
| Reads `veg.bin`, buckets plants into 32 m cells (also runs in Node) | `data.ts` |
| Reads `plants.bin` and the leaf and bark texture arrays | `plants.ts` |
| Vertex, leaf, bark and card shading | `shaders.ts` |
| Far cards, baked on the GPU at load from the full models | `cards.ts` |
| Choosing and drawing plants, shadows, triangle governor | `forest.ts` |
| System, quality table, trunk colliders | `index.ts` |
| Tree, palm and shrub generators, leaf layouts, packer | `tools/assets/vegetation/gen/` |
| Placement rules | `tools/assets/vegetation/place/place.ts` |

12 tree species in 41 variants, 8 understory kinds in 17 variants. About 112,000 trees and 143,000 understory plants, all placed at build time from `map.bin` and `ground.webp`.

## Rebuilding

- `node tools/bake/veg.mjs [--debug dir]`: placement. Run it again after `map.bin`, `height.bin` or `ground.webp` change. `--debug` writes overlays on the photo.
- `node tools/assets/vegetation/build.mjs mesh`: models (Node only).
- `node tools/assets/vegetation/build.mjs leaf:oak bark:redwood`: single texture layers (needs the dev server, Chrome and the scans in `tools/raw/vegetation/`, listed in `CREDITS.json`).
- `node tools/assets/vegetation/build.mjs encode`: compress the stored layers again. Watch the total: the limit is 12 MB.

The order of species, variants and layers is stored in the binaries. After changing it, rebuild both.

## How it draws

- Tree leaves are drawn twice: depth only with the alpha test (`leaf depth`), then lit once per visible pixel where the depth is equal (`trees`). Wood is a separate opaque draw. On Metal the two depths are exactly equal (`invariant gl_Position`). On other systems the lit pass tests alpha again and allows a small difference; `?vegsafe` forces that path here for testing.
- Leaves and cards have their own light model in `shaders.ts` (`LIGHT`, `SUN`): one shadow cascade, 4 taps at most, haze and cloud shadow from the vertices. Wood keeps env's full shadow filter.
- Levels change by growing and shrinking leaf cards about their stems, never by dithering. Bands are in `BAND` (`shaders.ts`), in metres divided by tree size.
- The nearest trees draw their leaves a third time, turned about each stem, so crowns have depth. This costs triangles but no download.
- Far trees are camera-facing cards with 36 views per model. Their list is rebuilt only after the camera moved 4 m or turned 3 degrees.
- All lists are chosen and uploaded in `Forest.prepare`, from `scene.onBeforeRender`, before the first pass. Uploading in the middle of a pass is expensive on tile-based GPUs. `Ids.push` sets every unpack value itself and unbinds the pixel buffer: three skips values that its own copy says are set, so relying on it fails when other code changed them.
- Shadows: single twigs near the player (`fine` in `TIER`, 20 m at high), clumps up to 95 m, cards beyond. Casters are drawn from the sun outward, so what is hidden from it is not shaded. The map nearest the player is redrawn every frame and is the most expensive single part: watch it first.
- Past the last shadow cascade a far tree shades itself from its own normal and crown darkness (`vegBeyond`), faded in over the edge like env does. Without it the forest turns bright past about 500 m.
- Leaf cards seen nearly edge-on fade out near the camera (`vegBoost`); they would smear leaves into strokes.
- Shrubs and flowers fade between `LOW.fade` and `LOW.gone` (`shaders.ts`), times each plant's own range.
- `build.mjs encode` raises light and dark inside each leaf spray (`SPREAD`, per species) and keeps the average colour.
- `flat` values are the same at all three corners of every triangle, as Safari needs. The packer keeps it so: a triangle never mixes layers.
- Plants follow the slope at their foot. Near the camera they also stand on raised lawns and verges, read from the ground system's cover map (`gCover`, taken from the compiled terrain material in `index.ts`). If that uniform is renamed, plants fall back to the bare terrain and sink up to 13 cm into raised ground. An official handle from the ground system would be better.
- Litter under trees is part of the tree model. It disappears over pavement.

## Placement by hand

In `place.ts`: `VIEWS` are lines of sight to landmarks that no crown may enter. `sites.ts` runs the builders of `landmarks2` and keeps plants off their paving, so run the bake again after changing one of those sites. `lifted` stretches trees that reach over a walk or street. A belt of trees stands along the border where the town goes on. On shopping streets planes replace oaks, redwoods and other spreading trees (`BROAD`).

`COURT` is the inner court of the Main Quad. No tree is read out of the photo there; the eight round beds get at least four trees each and planned low planting. `WALKS` lists doorways that must stay clear, with crowns counted (now: the front of the Art Gallery). Add a line there for other doors.

`DOORS` in `place.ts` keeps plants out of the camera's way in front of every door in `src/interiors/doors.ts`; after moving or adding a door, run `node tools/bake/veg.mjs`. Trees past the border (`outside.ts`, about 12,000) are made when the page loads and are not in `veg.bin`; the cell grid therefore starts at `X0`, `Z0`, not at the corner of the world.

Near the end of `place.ts` stands a short list of trees that everybody knows from photos: the palms at Computer Science and the dark conifer beside the museum. The plants of one hedge share one tone (`tone` in `put`), otherwise a hedge looks like a patchwork.

## Tuning

- `window.__veg.look`: x light through leaves, y leaf sheen, z crown darkening (0 = flat), w alpha cut of far cards.
- `window.__veg.detail`: level-of-detail distance. `window.__veg.stats`: draws, triangles (depth pass not counted), cards, main thread ms. `window.__veg.skip = { main, cards, under, s0, s1, s2 }` leaves parts out, for profiling; `skip.sun` sorts casters by distance from the camera again.
- Quality: `TIER` in `index.ts` (shader tier, detail, triangle target, twig shadows, card resolution). It can change while playing, except the card resolution. Triangles are what costs most now; the number of draws hardly matters.
- Crown darkness: the `.47 + .53 * pow(ao, .6)` lines and `.48 + .8 * a` in `shaders.ts`. The same numbers appear in the near and the card shader; change them together or trees change tone when they switch level.

Crown darkness was agreed with env: N8AO 1.7, sky fill +35% and eye adaptation stay as they are, and the rest is done here.

## Gaps

- Trunk colliders are plain cylinders without the root flare. Hedges are boxes, one per metre.
- Colliders start from the bare terrain; trunks reach 20 cm higher to make up for raised lawns.
- Palm fronds do not get the second leaf set.
- Full crown shade seen from right below a big tree is dark. That is close to a real camera, but the inside of a crown shows leaf cards more than the outside does.
- On GPUs other than Apple's the leaves use the fallback path (`?vegsafe`). It was checked for looks on this Mac only, and its cost was not measured.
- `fine`, the distance of twig shadows, is short: at a low sun, shadows from trees more than 20 m away are made of clumps.
