# ground: how it looks

Materials, curbs and gutters, grass and litter, water surfaces. Geometry is described in `ground.md`.

## What exists

| Part | File |
|---|---|
| Builds one MeshStandardMaterial per slot from a GLSL body | `src/world/ground/materials/index.ts` |
| Cheaper lighting: haze and cloud shadow per vertex, no mirror lookup on dull ground, diffuse light only for soil, grass and blades | `materials/lean.ts` |
| One mesh and one material for all dry surfaces of a distant chunk | `merge.ts`, `DISTANT` in `glsl/surfaces.ts` |
| Tile size, colour, bump and roughness of each texture | `materials/slots.ts` |
| Loading; a file that fails becomes a plain colour, with a warning in the console | `materials/textures.ts` |
| Maps that follow the camera (below) | `materials/fields.ts` |
| Shared GLSL: texture lookup without visible tiling, puddles, joints, dirt spilling over borders | `materials/glsl/common.ts` |
| Curb face, curb top, gutter pan, curb paint | `materials/glsl/kerb.ts` |
| Asphalt, concrete, pavers, lawn, open ground, courts, paint, metal, wood | `materials/glsl/surfaces.ts` |
| Lake, pools, creeks | `materials/glsl/water.ts` |
| Curb lines and their rounded face; painted zones | `gen/curbs.ts`, `gen/zones.ts` |
| Grass, border tufts, weeds, clippings, seed heads, flowers, leaves, pebbles | `grass/index.ts`, `grass/kinds.ts`, `grass/tiles.ts` |
| Textures and their sources (CC0) | `public/assets/ground/`, `CREDITS.json`; built by `tools/assets/ground/{fetch,pack,splat,marks}.mjs` |

### Maps that follow the camera

They let a shader know what lies nearby without extra data in the ground meshes. Each is redrawn only when the camera has moved a step or a chunk has changed.

- **cover** (205 m, 0.2 m per texel, 4× MSAA): lawn, open ground, height above the terrain, closeness of walls. Whatever is neither lawn nor open ground is hard. The antialiased coverage gives the place of a border to a few centimetres; border tufts are pulled onto it in the vertex shader.
- **ways** (512 m, 0.5 m): distance along and across the road or path under a point. Lanes, wheel tracks, joints and mowing stripes come from it.
- **kerb** (256 m, 0.25 m): distance along and across the nearest curb line, and its painted zone.

`ways` and `kerb` are read without filtering and refined with the direction stored in the texel, so lines are exact at any distance.

### Curbs

The painter reports road edges that have something raised behind them. `buildCurbs` joins them, merges straight runs (within 2 mm) and gives them a rounded, slightly leaning face. The gutter pan is not geometry: the asphalt and concrete shaders draw it from the distance to the curb line, so it follows every corner. The straight sliver of concrete that used to run on past street corners came from the old gutter strips and cannot occur any more.

Where a street changes its width or bends, its edge jogs by a few centimetres. The running length goes on across such steps (`startsOf`, up to 14 cm), or every step would show an extra joint.

Red paint stands at mapped hydrants (4.6 m), mapped bus stops (9 m) and about a third of street corners; yellow in front of about a third of shops and offices.

### What a pixel costs

At eye height nine tenths of the ground on screen are nearer than 50 m, so a cheap distant shader alone saves little. What helped:

- Broad noise and the aerial colour are read per vertex (`vGA`, `vGMac`); each remaining noise is one bent read (`gUvB`, `gUvC`) instead of two.
- Two copies of a texture are read only where one gives way to the next (`gTex`).
- Borders, walls and curbs are looked up only where a blurred read of the cover map says that something is near, and layers with a share below 7 % are not read at all.
- A blade first asks whether its kind can grow at its place at all (`may` in `kinds.ts`); most candidates end there.
- Anisotropic filtering is the dearest single number (`ANISO` in `textures.ts`): 8 instead of 4 costs about 2 ms at `high`.

Measured on Palm Drive (151,-760), ground and grass drawn alone in alternation with an empty scene, 28 December:

| Quality | Time | Calls | Triangles |
|---|---|---|---|
| high (3.2 MP) | 5.4 ms before, about 3.5 ms now; the same surfaces with one plain lit material cost 1.5 ms | 79 | 502k |
| medium (1.9 MP) | 1.6 ms | 61 | 326k |
| low (1.1 MP) | 0.9 ms | 30 | 208k |

`tools/perf.mjs` swings by up to 4 ms between equal runs on a busy machine, so take the mean of several pairs. For small changes, compare with a plain lit material in the same page.

## Tuning

- Cost against looks, per quality: `NEAR` in `index.ts` (radius of detailed chunks), `DETAIL` in `materials/index.ts` (range of normal maps, texture copies), `ANISO` in `materials/textures.ts`, `DENSITY` and `REACH` in `grass/index.ts`.

- Colours: `slots.ts` (linear albedo). Dry and green tones: `gDryTone`, `gLawnTone` in `common.ts`; ground and blades share them.
- Grass: `density`, `half` (metres at which density halves) and `reach` per kind in `kinds.ts`; `DENSITY` and `REACH` per quality in `grass/index.ts`. `low` draws only lawn and field blades.
- Tall dry stalks: the `tall` factor in `grass/index.ts`. They need open ground in an 18 m neighbourhood and no irrigation in the aerial photo.
- Border: `edge`, `clip` and `weed` in `kinds.ts`; bare strip: `rim` in LAWN and `edge` in TERRAIN; dirt on the hard side: `gSpill`.
- Curbs: `PROFILE`, `STRAY` in `gen/curbs.ts`; joint spacing `G_POUR`; silt, leaf mould and damp in `gPanAt`; zones in `gen/zones.ts`.
- Puddles: `gPuddle`; share of the ground covered grows with `uWet`, and gutters and wheel tracks fill first.

## Things to know

- Under the lid of an underpass the vertex alpha holds the share of the sky. Below about .5 the lookups by place (lanes, borders, curbs, puddles) are off, and `LAMPLIT` in `materials/index.ts` adds a little even light, because only the nearest four lamps are real. Raise it if the middle of the tunnel is too dark at night.
- Standing blades are drawn as transparent objects without depth, far to near. Ambient occlusion cannot resolve something that thin and would turn it black.
- `userData.treatAsOpaque` on blades, paint and water keeps N8AO from drawing them a second time.
- Blade normals stay within about 10° of vertical. More tilt turns half of them black in low sun.
- `gFoot` is the true pixel size and drives line antialiasing; `gDx`/`gDy` carry the texture bias of the upscaler (`uEnv[12].z`).
- Textures are uploaded and their unpacked pictures freed at once, and chunk geometry gives up its arrays after upload (`release` in `index.ts`). Code that wants to read ground triangles must use the colliders or `map.height`.
- **Paving the map does not know** is in `gen/fixes.ts`: the approach to the Quad, White Plaza, the engineering quad, the stadium, downtown, California Avenue, the shopping center. Outlines are traced from `public/world/ground.webp` and have the lowest priority of all areas. `street` also paves the strip between curb and sidewalk, `whole` hides paths that cross the square, `beds` leaves out round beds. The plant bake reads the same list.
- **Watered lawns** the photo does not show are in `WATERED` in `tools/assets/ground/splat.mjs`. Run that script after a change there or a new world bake. `splat.webp` is three masks compared with thresholds, not a picture.
- **Beyond the border** the town goes on on the north and east side. For the first 560 m real trees (`src/world/vegetation/outside.ts`) and simple houses with road ends (`src/world/buildings/outskirts.ts`) stand on flat land; where they end, `town` in `gen/far.ts` lifts the sheet to their tree tops and `gDistance` paints crowns and roofs. All four use one street grid (turned .663 rad, 84 by 190 m): change them together. In the south-west `mountains` makes the ridges and `forest` says how wooded each vertex is (creeks, shaded slopes, high ridges); it travels in the first texture coordinate of the far sheet. The colours out there are warmer than the ground is, because several kilometres of air add blue.
- **The cover map ends about 100 m from the camera.** `gCoverAt` returns zeros out there, which means "not known" and not "no grass". Anything that reacts to missing cover (worn edges, dry rims) must be scaled by `gCoverIn(p)`. Without it every meadow and lawn between 100 and 260 m was covered in bare soil.
- Paving joints follow `gAxis`: 15 degrees on campus, 38 downtown, 33 round California Avenue.
- Driveways belong to the buildings. `Fields.driveways` draws them into the cover map as hard ground, so no grass grows there.
- After an edit to a shader string, open the page once before anything else: `tsc` and the tests do not compile GLSL, and a mistake leaves the ground out completely.
- Main Quad: the landmarks pave the inner court. `gen/court.ts` lays plain paving under it and keeps paths and grass out, except in the eight round beds.
- Vertex alpha of the near dry surfaces (blue for curbs) is the share of the sky in view, for places under a lid. It dims light from the sky only; 255 is open. Distant chunks keep the layer number there.
- `gHeight` is the upper surface. What lies below it gets nothing from the maps that follow the camera, and stays dry: `gOpen` in `common.ts`. It goes by height (`vGUp` under -2) and by the sky share (.5 or less is under the lid, .55 or more is an open ramp).
- Rain: asphalt and concrete turn glossy, soil and grass only darker (negative `low` in `gWetten`). Glossy soil mirrored the white sky and looked pale.
- `public/world/ground.webp` is the far ground colour (`gAerial`). There is no second aerial photo.
- **Malls** (`isMall` in `gen/fixes.ts`, every street whose name ends in Mall) carry no road lines and no painted curbs. The street props give them bollards at the ends, benches and bike racks instead of car signs.
