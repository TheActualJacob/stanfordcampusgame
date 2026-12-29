# Landmarks: the campus core

Main Quad, Memorial Church, Memorial Court, Hoover Tower, Green Library (both wings), Art Gallery and the Oval, modelled in code. Everything is original: no copied models, textures or artwork. Sources were public facts, the map footprints and public aerial imagery.

## Where things are

| File in `src/world/landmarks/` | What it holds |
| --- | --- |
| `frame.ts` | Campus grid: `u` runs along the Quad front, `v` runs from the Oval to the church. `wor(u,v)` and `loc(x,z)` convert. `Frame` places things on a wall: `s` along, `y` up, `d` outwards. |
| `mesh.ts` | `Builder` (geometry per material slot), `Solid` (collision shapes). No scene objects, runs in Node. |
| `kit.ts` | Shared parts: arcades, wedge stones, carved arches, windows, doors, steps, medallions. |
| `roof.ts` | Hipped tile roofs over a union of rectangles, eaves, ridge tiles. Returns the wall lines below. |
| `quad.ts`, `church.ts`, `hoover.ts`, `library.ts`, `court.ts` | The buildings and open spaces. |
| `figures.ts` | Reads the baked figures. |
| `materials.ts` | One material per slot. Stone, tile, wood, metal and bronze are the shared library plus tint, sky visibility and lantern glow per vertex. |
| `batch.ts` | One multi-draw mesh per material; the core is cut into 44 m cells with three levels of detail. |
| `instances.ts` | Columns, eave tiles, balusters, bedding plants as instances. |

Generated assets are in `public/assets/landmarks/`; the scripts are in `tools/assets/landmarks/` (`carve.mjs`, `mosaic.mjs`, `figures.mjs`). Run them from the project root.

## Rules worth knowing

- A building is drawn here only if its id is in `REPLACED` in `index.ts`. The generic system skips those ids.
- Heights come from `g.map` at run time. `floorOf()` gives the arcade floor, about 28.1 m.
- Colliders are made from the middle level of detail. Anything added with `b.solid` counts.
- A detail that is only for close range goes behind `kit.hi`. Far cells use `b.plain`: flat windows, no wall thickness.
- Random variation must come from `at(x, z)` in `kit.ts`, so all levels show the same stones and curtains.
- Shadow maps draw the faces turned away from the sun. A building must therefore be closed: `roofs()` adds a ceiling at eave height and glass casts shadows. Without them sunlight falls through the building onto the arcade floor.
- Lantern light is computed in `materials.ts` from the lamp row of each wall (`b.lamp`). There are no light objects.
- The inner court is paved by `paving()` in `court.ts`, `LAID` = 0.10 m above the terrain, with its own collider and openings at the eight planted circles. The ground system still draws dry open ground and brick paths underneath, and its longer blades can reach through. It should plant and draw nothing inside this outline (x, z), except in the circles (map areas of kind `wood`): (-126.18, -57.24), (45.60, -11.34), (26.44, 60.35), (-145.33, 14.45).
- In the Quad, wall ends that meet in an inward corner need a return of one wall thickness (`T`) on the walkway side, see `arcadeWall`.
- The balustrades follow the `wall` lines of the map. The props system also draws a plain stone wall there; the balustrade sits on its outer face.
- What photos show and the model must keep: the church front has plain sandstone with four small mosaics between the arches, and the great mosaic starts above the windows; the arcade floors are dark slate and light stone on the diagonal; the tower is pale, almost without visible windows, with three thin grooves on each side (`b.gain` brightens its stone).
- `libraryCourt()` in `library.ts` is the round court with the bowl fountain. It uses no material of its own: the water is polished stone in the colour of a pool. The ground paves the circle (`library court` in `ground/gen/fixes.ts`) and leaves the fountain out (`MODELLED` in `ground/gen/areas.ts`).

## Checking

- `npx vitest run tests/landmarks.test.ts`: geometry, budgets, determinism, and a player who walks the arcades and steps.
- Review camera with the whole tower in view: `285,2,-112,117,22` (x, height, z, yaw, pitch), beside the fountain roundabout.
- Add `lmlog=1` to the address for counts. `landmarks=full` builds the visuals in Node.
