# Buildings

Turns the baked footprints into detailed buildings at runtime. Nothing is baked for this system and no shared file was edited.

## What works

- **13,861 buildings drawn** out of the ~14,000 in the map. The rest are outlines replaced by their `building:part`s, or parts that add nothing to their outline.
- **Roofs** come from a weighted straight skeleton on the real outline, holes included: hips, gables, valleys, flat-topped hips, skillions, flat roofs with parapets. Eaves, soffits, fascias, gutters, rafter tails and ridge caps follow the same outline.
- **20 styles** picked from use, size, height, name, year and OSM tags: quad, mission, academic, church, stand, eichler, spanish, craftsman, ranch, modern, shed, apartments, tower, office, shopfront, mission-shop, medical, school, parking, canopy. OSM roof shape, colour and material win over the style.
- **Facades** have real openings with reveals, frames, sills and arches, plus walk-through arcades, balconies, porches, garage doors, shopfronts, awnings and rooftop equipment. Party walls get no windows. The front faces the best-matching road.
- **Levels.** Near: 14 material slots, full relief. Mid: 2 draw calls per chunk, windows drawn in the shader. Far: the whole map in 1 draw call. Exactly one level shows per chunk.
- **Colliders** are trimeshes within 330 m. You can stand on roofs and walk through arcades.
- **Landmarks.** Ids in `g.landmarks.replaces` disappear with their parts, in every level and in the colliders, also when the list grows later.
- Same map and skip list give the same bytes on every client.

## Contract addition: `g.buildings`

Added to `Game` by module augmentation in `src/world/buildings/api.ts`, as an optional field, so check that it exists.

| Call | Gives |
| --- | --- |
| `doors(id)` | doors of one building, main door first; empty for landmarks |
| `doorsNear(x, z, r)` | doors of loaded chunks, nearest first |
| `windowsNear(x, z, r)` | x, y, z, heading, width, height, kind per window |
| `ready(x, z, r)` | whether colliders are in place (spawn, teleport) |
| `roofTop(id)` | roof height above sea level, or null |
| `stats()` | counts, triangles, draw calls, pending jobs |

## Measured

Node, whole map, 348 chunks with buildings, on the shared cloud container:

| Level | ms average | ms p95 | Triangles, largest chunk | Triangles, whole map | Largest chunk |
| --- | --- | --- | --- | --- | --- |
| near | 26–27 | 60–64 | 227,916 | 21.9 M | 17.3 MB |
| mid | 9 | 21 | 10,995 | 1.25 M | 1.3 MB |
| far | 7 | 16–19 | 4,545 | 0.50 M | 0.4 MB (40 MB whole map) |
| colliders | 8 | 19–20 | 6,561 | 0.75 M | 0.2 MB |

- Generation runs in workers. On the main thread, creating one Rapier collider took 2.8 ms (median), 5.4 ms (p95), 13 ms (worst). Copying a job took 0.8 ms, 2.0 ms and 34 ms; the 34 ms is a single outlier that I did not look into.
- At four dense spots, near and mid together stayed under about 683k triangles and 127 draw calls. Limits are 900k and 300.

## Tests

`npx vitest run tests/buildings` takes about 30 s and covers every building, not a sample, unless noted.

- `roof`: every footprint is covered exactly once by the skeleton, checked by independent point sampling.
- `near`: finite, front-facing, closed shell, roof covers the footprint within 2 % and stays inside it plus eaves.
- `levels`: measured height, walls without gaps, time, memory, determinism.
- `runtime`: budget, one level per chunk, landmark skipping, colliders created and freed, doors (every 7th building).
- `export`: one OBJ per style. `OBJ=1 npx vitest run tests/buildings.export` writes them to `shots/buildings/` (not committed).

## Tuning

- `TUNING` in `index.ts`: near, mid and collider radius, triangle budget. The near radius shrinks by itself when the budget is spent.
- `styles.ts`: everything about a style in one record (floor height, bay width, window size, roof slope, eaves, tints). `HISTORIC` lists the names that always get sandstone and tile.
- `catalog.ts`: `HEIGHT_FIX` for single buildings, `plausibleHeight` for small ones.
- `?buildings=full` builds the meshes without a DOM; by default headless runs only build colliders and doors.

## For the material pass

Everything is in `materials.ts`, and all of it is a placeholder. Its header comment lists each attribute. In short:

- `createMaterials(g)` returns `near[]` (one per slot, in the order of `SLOTS` in `types.ts`), `facade`, `roof`, `far`.
- UVs are in metres. Walls: u along the wall, v is height. Roofs: u along the eave, v up the slope. Flat roofs: world x, z.
- Vertex colour is a **linear** tint per building part, so base textures should be close to white.
- `aId` holds a window random, window kind, building hash and slot. Use the hash to vary buildings.
- Keep `fr_rand` in the mid shader identical to `windowRandom` in `facade.ts`. That is what stops lit windows from jumping between near and mid.
- Mid windows are flat colour in the shader. Fake reveals or interiors belong there.
- Night windows follow `g.env.uniforms.uNight`.

## Decisions

- **Heights.** 368 buildings (2.7 %) differ from the bake. 269 are small unnamed houses and sheds whose lidar height looked like a tree, 98 are parts that had only a default height and take their outline's. The Main Quad is set to 9.5 m because its measurement included the church.
- **Stadium.** The sloped tiers of Stanford Stadium are drawn as stepped grandstands facing the field.
- Interiors, signs with text and vegetation are not part of this system.

## Known gaps

- 116 of 10,623 buildings that should have a main door have none, mostly on steep slopes where the wall is too low for one.
- Parking structures have open decks but no ramps, and cannot be driven into.
- Mid level has no porches, awnings or arcade depth, so these pop in at about 140 m.
- Far outlines are simplified; single footprints can be off by up to about 10 % in area.
- A building belongs to the chunk of its centroid, so a very large one changes level with that chunk.
- Styles are guesses from map data. A named campus building has the right outline and height, not its real facade.
- Lines in these modules are long, like in `src/core`. Run a formatter first if you plan to edit them heavily.

## Not verified

- **Frame rate and look on a real GPU.** Only software rendering was available. Budgets were checked by counting triangles and draw calls.
- **Shadows, z-fighting and shimmer** at distance and in motion.
- **Night with the real sky.** Lit windows were checked by setting `uNight` to 1 by hand; the baseline `env` never changes it.
- **Level changes while driving fast.** The tests jump between places; nobody has watched the pop-in.
- **Together with the other seven systems.** Only `env`, `ground` and `buildings` baselines were run in the browser.
