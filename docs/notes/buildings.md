# Buildings

Turns the baked footprints into detailed, individually shaped buildings at runtime. Nothing is baked for this system and no shared file was edited.

## What works

- **13,861 buildings drawn** out of the ~14,000 in the map. The rest are outlines replaced by their `building:part`s, or parts that add nothing to their outline.
- **Roofs** come from a weighted straight skeleton on the real outline, holes included: hips, gables, valleys, flat-topped hips, skillions, flat roofs with parapets.
- **20 styles** picked from use, size, height, name, year and OSM tags: quad, mission, academic, church, stand, eichler, spanish, craftsman, ranch, modern, shed, apartments, tower, office, shopfront, mission-shop, medical, school, parking, canopy. OSM roof shape, colour and material win over the style.
- **Volumes** give every larger building its own outline: entrance bays with arches or columns, corner pavilions, stair towers, lean-to arcades, window bays, oriels, dormers, chimneys, cupolas, clerestory halls, service shafts, church towers, mission gables, terraces with balustrades. See "How a building is put together".
- **Window rhythm** changes along a facade: end bays, centre bays, stair windows over several storeys, blank bays, pairs, triples, another ground floor, another top floor.
- **Levels.** Near: up to 6 draw calls per 128 m tile, full relief. Mid: 2 draw calls per chunk, windows drawn in the shader, all projecting parts in plain form. Far: the whole map in 1 draw call, with towers and plant rooms of large buildings. Every quarter of a chunk shows exactly one level.
- **Colliders** are trimeshes within 330 m. You can stand on roofs, balconies, terraces, porches and landings, and walk through arcades and entrance bays.
- **Landmarks.** Ids in `g.landmarks.replaces` disappear with their parts, in every level and in the colliders, also when the list grows later.
- Same map and skip list give the same bytes on every client.

## How a building is put together

`design()` in `generate.ts` makes all decisions once, without triangles. Near, mid, far and the colliders draw from that, which is why they agree.

| Step | File | What |
| --- | --- | --- |
| Site | `site.ts` | clean outline, ground line, party walls, street side, front door |
| Style | `styles.ts`, `rhythm.ts` | materials, sizes, ornament; which windows go where |
| Roof | `roof.ts`, `skeleton.ts` | main roof |
| Volumes | `massing.ts` | what stands in front of, on and in the main body; checked against neighbours, roads, paths, trees, slopes and roof planes |
| Facade | `facade.ts` | storeys, bays, doors, openings |
| Drawing | `volume.ts`, `openings.ts`, `details.ts`, `rooftop.ts`, `signs.ts` | geometry for each level |

- **Zones.** `facade.ts` tiles every wall with rectangles (`Zone`) that carry one window grid (`Band`) or none. Near cuts the grid into the wall, mid hands the same numbers to the shader. To change windows, change the zones, never one level.
- **Volumes.** `Vol` is a box in the frame of a wall (s along, d outwards) with its own walls, windows and roof. `lod` says up to which level it shows. A volume calls `claim()`, so the wall behind it stays empty.
- **Paired windows** are one grid cell with bit 128 in the window flags. `PAIR_GAP` in `facade.ts` and `.12` / `.06` in `materials.ts` belong together.
- **Material slots.** Near meshes are merged per material; the slot travels in `aId.w`.
- **Large mouldings** use the slot `Style.cut` (cast stone on masonry, wood on houses).

## Contract addition: `g.buildings`

Added to `Game` by module augmentation in `src/world/buildings/api.ts`, as an optional field, so check that it exists.

| Call | Gives |
| --- | --- |
| `doors(id)` | doors of one building, main door first; empty for landmarks |
| `doorsNear(x, z, r)` | doors of loaded chunks, nearest first |
| `windowsNear(x, z, r)` | x, y, z, heading, width, height, kind per window |
| `ready(x, z, r)` | whether colliders are in place (spawn, teleport) |
| `roofTop(id)` | roof height above sea level, or null |
| `stats()` | counts, triangles, draw calls of what shows now, pending jobs |

## Measured

Node on the M5 Pro, whole map, 348 chunks with buildings, best of several passes on a busy machine. "Before" is the version without volumes, measured in the same session.

| Level | ms average per chunk | Before | Triangles, largest chunk | Triangles, whole map |
| --- | --- | --- | --- | --- |
| near, with its shadow hull | 7.0 to 8.4 | 9.5 to 11.9 | 202,000 | 26.4 M |
| mid | 2.2 to 2.6 | 2.4 to 2.8 | 15,800 | 2.0 M |
| far | 1.0 | 1.5 to 1.8 | 1,730 | 0.21 M (before 0.50 M) |
| colliders | 2.1 to 2.2 | 1.7 to 2.1 | 10,000 | 1.25 M |

All levels together at `high`, counted in every direction (the camera draws less), from chunk data:

| Place | near | mid | far | sum | draw calls | shadow hull |
| --- | --- | --- | --- | --- | --- | --- |
| Downtown (700, -1900) | 430k | 260k | 185k | 875k | 115 | 60k |
| Houses (1500, -1500) | 248k | 297k | 182k | 727k | 119 | 30k |
| Main Quad (-60, -330) | 185k | 85k | 199k | 469k | 97 | 24k |
| Worst spot of the map | 475k | 290k | 181k | 945k | 117 | 70k |

The near radius shrinks where the sum would pass 900k (0.3 % of the map).

## Shadows

Near meshes do not cast. Each tile has one more mesh, `buildings-cast-<tile>`, with positions only: walls with open arches, reveals of windows and doors, eaves, and every projecting part. It is about a seventh of the near triangles. Its draw range is empty except during the shadow pass (`caster()` in `index.ts`). Shadows are drawn from back faces, so everything in the hull needs an underside; code that builds it checks `m.cast`.

## Tests

`npx vitest run tests/buildings` takes about 25 s and covers every building, not a sample, unless noted.

- `roof`: every footprint is covered exactly once by the skeleton, checked by independent point sampling.
- `near`: finite, front-facing, closed shell, roof covers the footprint within 2 % and stays inside it plus eaves.
- `levels`: measured height of the main body, walls without gaps, time, memory, determinism.
- `parts`: near, mid and the shadow hull have the same outline (every second or third building), light gets into arcades, far keeps the skyline, every near window exists in the mid grid with the same lamp, zones tile the walls, volumes stay in bounds and off roads and trees, doors stay free, porches can be walked under and stood on.
- `runtime`: budget of all levels together, one level per tile, landmark skipping, colliders created and freed, doors (every 7th building).
- `export`: one OBJ per style. `OBJ=1 npx vitest run tests/buildings.export` writes them to `shots/buildings/` (not committed).

## Tuning

- `TUNING` in `index.ts`: near, mid and collider radius, triangle budget for all levels together. `QUALITY` scales them for low, medium and ultra. The near radius shrinks by itself when the budget is spent.
- `massing.ts`: chances per style are plain tables at the top of `block()`. `rhythm.ts`: window variants per style. `ornament()` in `styles.ts`: piers, sun shelves, fins, brackets, balcony rails.
- `signs.ts`: word lists for the invented shop names.
- `styles.ts`: everything about a style in one record (floor height, bay width, window size, roof slope, eaves, tints). `HISTORIC` lists the names that always get sandstone and tile.
- `catalog.ts`: `HEIGHT_FIX` for single buildings, `plausibleHeight` for small ones.
- `?buildings=full` builds the meshes without a DOM; by default headless runs only build colliders and doors.

## Decisions

- **Heights.** 368 buildings (2.7 %) differ from the bake. 269 are small unnamed houses and sheds whose lidar height looked like a tree, 98 are parts that had only a default height and take their outline's. The Main Quad is set to 9.5 m because its measurement included the church.
- **Stadium.** The sloped tiers of Stanford Stadium are drawn as stepped grandstands facing the field.
- **Heights and volumes.** The measured height belongs to the main body. Towers, chimneys and plant rooms rise above it, by at most 7.5 m (church towers 16 m).
- **Not on roofs of parking decks:** only solar canopies, no machines.
- Interiors, fences and vegetation are not part of this system.

## Known gaps

- Outside stairs have ramp colliders of about 38 degrees; nobody has climbed them with the player yet.
- The frame time of buildings was measured once (downtown, `high`) and the noise was larger than the effect.
- 116 of 10,623 buildings that should have a main door have none, mostly on steep slopes where the wall is too low for one.
- Parking structures have open decks but no ramps, and cannot be driven into.
- Awnings, signs, brackets, dormers and window bays above the ground have no colliders.
- Driveways lie 4.5 cm above the ground; blades of grass can poke through. They are only made where a garage faces a street less than 15 m away.
- The roof overhang on gable ends (up to 0.4 m) is missing at mid level, and mid has no soffits.
- Far outlines of small buildings are boxes with the right area and roof form.
- A building belongs to the tile of its centroid, so a very large one changes level with that tile.
- Styles are guesses from map data. A named campus building has the right outline and height, not its real facade.
- Lines in these modules are long, like in `src/core`. Run a formatter first if you plan to edit them heavily.
