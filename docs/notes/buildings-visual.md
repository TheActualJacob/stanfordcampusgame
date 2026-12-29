# Building and architectural materials

Geometry of the generic buildings is described in `buildings.md`. This note is about how they look, and about the shared library in `src/materials`.

## Shared library (`src/materials`)

`material(g, name, { tint, seed, doubleSide, vertexColors, scale, weather })` returns a cached `MeshStandardMaterial`. UVs in metres; without UVs a world mapping is used.

| File | What |
|---|---|
| `index.ts` | The 28 names, base colours, roughness, which surface function each uses |
| `glsl.ts` | Surface functions: ashlar, brick, stucco, concrete, panels, siding, wood, barrel tile (parallax and self shadow), shingles, flat roofs, metal, cloth, dressed stone, marble, terrazzo, mosaic, pavers, patina; then weathering and rain |
| `rooms.ts` | Windows: room behind the glass, furniture, curtains and blinds, lamps, mirrored treeline |
| `patch.ts` | `applySurface`, the only place that touches three.js shader chunks |
| `textures.ts` | Texture arrays, grunge, terrain height, room pictures. A file that fails to load leaves its layer plain |

Patterns are computed from metres, so nothing repeats. Photographs only add grain. Every function fades to its own average when a pixel is larger than the pattern.

`g.map.heights` is copied to a texture when the first material is made. It gives each material its height above ground, for dirt and splashes.

## Generic buildings (`src/world/buildings/materials.ts`)

Vertex attributes are listed in the header of that file. Near walls and the mid facade run the same wall function on the same attributes. Paired windows are one cell with a post in the middle (bit 128 of the window flags, `fr_fold` in the mid shader). Near glass and mid windows run the same room function and use the same random number, so lights and curtains stay the same when the level changes. The far level guesses storeys from the world position.

`outskirts.ts` draws the houses and road ends past the north and east border: about 60,000 triangles in 30 meshes with the material of the far level, shown within 1.5 km. They have no colliders and are not counted in `stats()`.

`RESIDENCE` in `styles.ts` lists halls of residence that the map files under other uses. They get cream stucco under tiles instead of rough stone; `ARCHED` ones have round windows. In `outskirts.ts` only the first rows (60 m) have windows of their own, the garage wings reach to 110 m.

## Tuning

- `LOOK` in `buildings/materials.ts`: `weather` (dirt), `glass` (reflectance of homes and of other buildings), `lamps` (night interiors).
- `TILE`, `BRICK`, `SAND`, `CREAM`, `HOUSE` in `styles.ts`: colours per building.
- `FAR_TONE` in `volume.ts` and `glassShare` in `generate.ts`: brightness of the far level.
- `fr_lit` in `rooms.ts`: share of lit windows, near and mid. `FAR_CODE` in `buildings/materials.ts` has its own `.47` for the horizon; keep them equal.
- Shop signs and lanterns beside front doors are marked by a room class (`SIGN` in `signs.ts`) and lit in `WALL_CODE`. `porchlights.ts` paints the light of the lanterns on wall and ground; `PORCH_ON` is the share of homes that have it on.
- `day` in `fr_room`: brightness of rooms by day.
- `SKYLINE` in `rooms.ts`: treeline and daylit ground mirrored in glass, also used by `landmarks2`.
- Quality: `low` drops rooms and tile parallax and halves textures; `medium`, `high` and `ultra` change the tile parallax steps (9, 14, 22).

## Measured

Mean brightness of the same building pixels, one level at a time, relative to near (downtown, campus, a street of houses, El Camino):

| | 13:00 | 21:00 |
|---|---|---|
| mid | 0.99 to 1.04 | 1.00 to 1.12 |
| far | 0.97 to 1.15 | 0.69 to 1.73 |

Wait at least 15 s after `setTod` at night before comparing: the sky probe settles slowly and the first shot is too bright.

Download 5.7 MB. Texture memory about 120 MB at `high` by calculation: two arrays of six 1024 layers 67 MB, two 2048 room pictures 45 MB, grunge 6 MB, terrain 3 MB. Not measured on the GPU.

## Gaps

- The far level at night is only right on average: shop streets are too dark, streets of houses too bright.
- Small relief is near only and appears at 140 m: sills, dentils, rafter tails, letters on signs, iron bars.
- A change of quality in the settings menu reaches these materials after a reload.
- Open tile ends at the eaves cast a straight shadow.
- The `homes` view of `tools/hero.sh` (1100, -1500) stands inside a shop, so walls look like floating slabs. Move the camera, the geometry is fine.

## Assets

`node tools/assets/buildings/fetch.mjs`, then `bake.mjs`, then `rooms.mjs` (command in its header) rebuild `public/assets/buildings`. Sources are CC0 and listed in `CREDITS.json`. The rooms are path-traced from `rooms.data.js`, no outside material.

## Review tools

- `tools/assets/buildings/styles.mjs`: one close-up per building style, any times of day.
- `tools/assets/buildings/board.mjs`: swatches of the shared materials.
