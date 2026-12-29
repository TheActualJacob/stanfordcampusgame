# ground: how it looks

Materials, curbs and gutters, grass and litter, water surfaces. Geometry is described in `ground.md`.

## What exists

| Part | File |
|---|---|
| Builds one MeshStandardMaterial per slot from a GLSL body | `src/world/ground/materials/index.ts` |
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

Red paint stands at mapped hydrants (4.6 m), mapped bus stops (9 m) and about a third of street corners; yellow in front of about a third of shops and offices.

## Tuning

- Colours: `slots.ts` (linear albedo). Dry and green tones: `gDryTone`, `gLawnTone` in `common.ts`; ground and blades share them.
- Grass: `density`, `half` (metres at which density halves) and `reach` per kind in `kinds.ts`; `DENSITY` and `REACH` per quality in `grass/index.ts`. `low` draws only lawn and field blades.
- Tall dry stalks: the `tall` factor in `grass/index.ts`. They need open ground in an 18 m neighbourhood and no irrigation in the aerial photo.
- Border: `edge`, `clip` and `weed` in `kinds.ts`; bare strip: `rim` in LAWN and `edge` in TERRAIN; dirt on the hard side: `gSpill`.
- Curbs: `PROFILE`, `STRAY` in `gen/curbs.ts`; joint spacing `G_POUR`; silt, leaf mould and damp in `gPanAt`; zones in `gen/zones.ts`.
- Puddles: `gPuddle`; share of the ground covered grows with `uWet`, and gutters and wheel tracks fill first.

## Things to know

- Standing blades are drawn as transparent objects without depth, far to near. Ambient occlusion cannot resolve something that thin and would turn it black.
- `userData.treatAsOpaque` on blades, paint and water keeps N8AO from drawing them a second time.
- Blade normals stay within about 10° of vertical. More tilt turns half of them black in low sun.
- `gFoot` is the true pixel size and drives line antialiasing; `gDx`/`gDy` carry the texture bias of the upscaler (`uEnv[12].z`).
- `public/world/ground.webp` is the far ground colour (`gAerial`). There is no second aerial photo.
