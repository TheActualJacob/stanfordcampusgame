# ground: notes

Everything lives in `src/world/ground/`. Installs `g.ground`. No shared file was changed and no dependency added.

## What exists

| Part | File |
|---|---|
| System: streaming, levels of detail, colliders, `g.ground` | `index.ts` |
| Worker pool and worker; the slim map they work from | `pool.ts`, `worker.ts`, `gen/slim.ts` |
| `surfaceAt`, `waterAt` | `query.ts` |
| Looks, see `ground-visual.md` | `materials.ts`, `materials/`, `grass/` |
| Road graph → streets, junction corners, sidewalks, ramps | `gen/net.ts` |
| Streets and areas → convex shapes per chunk | `gen/shapes.ts`, `gen/areas.ts` |
| Painter: splits each terrain triangle among the shapes, reports curb lines, adds verge slopes | `gen/paint.ts`, `gen/convex.ts` |
| Curb lines, their rounded faces, painted zones | `gen/curbs.ts`, `gen/zones.ts` |
| Lane lines, stop lines, arrows, crosswalks, parking bays | `gen/markings.ts` |
| Sports pitches, courts, infields | `gen/pitches.ts` |
| Bridge profiles and structures, railway, steps, water | `gen/decks.ts`, `gen/bridges.ts`, `gen/rails.ts`, `gen/steps.ts`, `gen/water.ts` |
| Far terrain sheet | `gen/far.ts` |
| Checker used by the tests, SVG plotter | `debug/check.ts`, `debug/plot.ts` |

Three levels: full detail on the 4 m physics grid with colliders (radius 225 m at `high`), the same surfaces on a 16 m grid without curbs or markings (1 km), and one 32 m sheet for the whole map plus a ring of made-up hills and bay beyond the border. Skirts hide the seams between levels.

The workers never load the map. The main thread packs what the generator needs into flat arrays (`packMap`, about 12 MB) and hands them over. Something new that the generator reads from the map must be added to `gen/slim.ts`; `tests/ground.slim.test.ts` compares chunks made from both maps. There are two workers, one on machines with little memory or few cores or a touch screen, and one goes when nothing was asked for 12 s.

A chunk always arrives: after an error another worker tries, then the main thread, and at last it comes as bare terrain (`plainChunk`). A worker that stays silent for 30 s is replaced by the others.

The generator is pure: `generateChunk(makeSource(map), chunkAt(i, j), lod)` gives typed arrays per material slot, in Node or in a worker.

## Measured (Node, this container)

- All 400 chunks pass the limits in `violations()` (`debug/check.ts`); `tests/ground.map1..4` run them in four files side by side.
- Generation: about 32 ms per chunk on its own, 50 to 55 ms with four processes competing for four cores. Coarse chunks: 5 ms.
- Carriageways never go below the physics terrain; paint sits 12 mm above it; raised surfaces 13 cm.
- Chunk borders: 2 m out of 195 km differ, by 8 mm, on verge slopes.
- Painted road is 0.97 × mapped length × width; the rest is junction overlap counted once.
- Busiest 3×3 block (downtown Palo Alto, by the station): 391k triangles. Typical blocks: 150k to 250k.
- `surfaceAt`: about 0.1 µs once a tile exists; the first query in a 64 m tile builds it (about 1 ms).
- `makeSource`: 0.5 to 0.8 s, once per thread. On the main thread it runs behind the loading screen.

## Tuning knobs

- `index.ts`: `NEAR`, `NEAR_MARGIN`, `MID`, `START_RADIUS`. Keep `NEAR + NEAR_MARGIN` under 256 or the near set can grow from 9 chunks to 12 (`ultra` accepts that).
- `gen/net.ts`: `CURB_H`, `CURB_W`, `GUTTER_W`, `WALK_W`, `VERGE_MAX`, `RAMP_RUN`, `RAMP_DEPTH`; corner radii in `cornerShape` callers; the curve tolerance in `simplify(...)`, which is the cheapest way to trade triangles for smoother bends.
- `gen/markings.ts`: line widths, dash lengths, parking bay size. `gen/decks.ts`: `MIN_GAP`, the clearance from which a bridge becomes a structure.
- `gen/water.ts`: pool and creek depths, `LEVEL` for lakes. `gen/steps.ts`: `MIN_RISE`.

## For the other systems

- **`edge.y`, `edge.pts` and `edge.cum` of bridge edges are rewritten when ground initialises** (`writeDecks`). The line on the map is the same with extra points, at most 6 m apart; `y` is the finished deck. Read bridge edges after `init`, and do not cache `pts` lengths before it.
- `ground.height()` is terrain only, as the contract says. Use `physics.groundY()` on or under bridges, on curbs and on steps.
- Curb, sidewalk, verge, deck, parapet, railing, pool coping, step and track bed colliders arrive with the chunk. `ready(x, z, r)` covers them. All of them report the surface `concrete`; use `surfaceAt` for sound and grip.
- `waterAt` depth is nominal for pools (1.5 m), fountains (0.35) and creeks (0.15): the physics terrain is a height field and has no hole there, so nothing can really sink. Lakes report the true depth over the terrain.
- `buildNet(map).signals` holds the junction nodes run by traffic lights, including lights that are mapped at the stop lines. Props and traffic may find it useful.

## For the material pass

- One mesh per slot and chunk. Slots: `terrain lawn turf soil sand gravel asphalt concrete paver court paint water metal wood`.
- `uv` is world metres (x, z) on flat faces, and length × height on walls. `color` is an sRGB tint, white where the material's own colour should show; pitches, tracks, courts, golf and farms rely on it.
- `water`: vertex alpha is depth, 0 to 1 for 0 to 4 m, for shore fade and colour.
- `paint` needs its polygon offset kept, or an equivalent.
- `terrain` uses the aerial photo; the far sheet shares that material, so any detail texture has to fade out with distance.
- Worth adding: wear and patches on asphalt, joints on concrete, grass blades at the edges of `lawn`, blending where `lawn` meets `terrain`.

## Decisions

- **Painter instead of Clipper.** Unioning polygons with `clipper2-js` was far too slow. Splitting each terrain triangle among convex shapes gives an exact cover (checked to 0.01 m² per chunk), so there are no gaps, overlaps or z-fighting between surfaces.
- **Three grade separations are flat.** The terrain data shows no height difference at Palm Drive / El Camino Real, University Avenue / Alma Street / Caltrain and Embarcadero Road / Alma Street. **There is therefore no drivable underpass at any of them, including El Camino Real over University Avenue, which the brief names.** They are painted as crossings at one level, with the bridge on top and the lower road's markings interrupted. Raising a deck here would lift whole junctions off `map.height`, which every other system trusts. The proper fix is in the bake: dig the lower roads about 5.5 m into `height.bin`. Bridges then rise by themselves, because decks are computed from the terrain.
- Bridges with real clearance (13, over San Francisquito Creek, around I-280 and on campus) are full structures.
- Only flights that really rise in the terrain (about 23 of 160) get treads, with a ramp as collider. The rest stay flat paths.

## Known gaps

- Lagunita uses its mapped outline with a gravel edge, because flooding it to a level spilled over in the terrain data.
- Slivers of a few centimetres remain where a road changes width, and about 14 m of 246 km of curb face touches a carriageway.
- Verge slopes on steep banks can be up to 18 cm off the terrain where they bridge a crease.
- Turn arrows are inferred from the lane count; `turn:lanes` is not in the baked map.
- Large junctions and slip roads have no guide lines or hatching.

## Not verified

- Anything about looks on a real GPU: colours, shimmer of thin lines at a distance, visible steps between levels. Only software-rendered stills at 960 × 540 were checked (the Oval, pools, a fountain, creeks, a car park, a footbridge, steps, the station).
- Frame rate, upload hitches and worker timing on real machines.
- Traffic following the rewritten `edge.y`, because traffic is being rebuilt in another branch.
