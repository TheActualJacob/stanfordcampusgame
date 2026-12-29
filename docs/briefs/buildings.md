# buildings: procedural building generator (`src/world/buildings/`)

Replace the baseline. This session builds the geometry generator and tests; materials and textures come later on a Mac, so isolate them in `materials.ts` (simple placeholder per material slot, metre-scale UVs and any id attributes already correct).

**Generator.** Pure functions runnable in a worker and in Node: `(building, map) → typed arrays per material slot + collider`, deterministic per id. Input is real data: footprints with holes, lidar heights, use, levels, campus flag. Architectural grammars per type:
- campus: Richardsonian/Mission style: sandstone, round-arch windows and arcades, deep eaves, hipped red-tile roofs; plus modern academic variants for newer or larger buildings
- house: Californian ranch, Craftsman, Eichler, Spanish, two-storey; porches, garages facing the street, chimneys, gables and hips
- apartments, dorms, offices, downtown retail with shopfronts and awnings, medical, schools, parking garages with open decks, sheds, canopies, churches, stadium seating
Real relief, not flat textures: inset windows with frames and sills, doors on the street-facing side, cornices, string courses, corner treatment, balconies, roof equipment, gutters. Correct pitched roofs on arbitrary concave footprints (write a robust straight skeleton, or bake roofs in `tools/bake/roofs.mjs` into `public/world/`, with flat-roof fallback), roof height taken from the measured height. Handle courtyards, slopes (walls reach the ground), tiny and huge footprints, `part`/`hasParts`.
**LOD.** Near (full), mid (flat facade data for a shader: window grid parameters as attributes), far (merged boxes/roofs for the whole map in one or two draw calls). Per-window random id attribute for night lights. Window and door positions exported for other systems.
**Runtime.** Workers, `ChunkStreamer`, skip ids in `g.landmarks.replaces`, trimesh colliders for near chunks, enforced budget: 300 draw calls, 900k triangles near set.
**Tests.** Every building in the map: no exceptions, NaN, or inverted normals; roofs cover the footprint area within 2% and stay inside it plus eaves; walls closed; heights within tolerance of measured; near chunk under 80 ms average; memory. Export a few to OBJ/SVG and check them by eye.
