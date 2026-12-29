# Light, sky and post (src/render)

Read the first section if you tune materials; the rest is for whoever changes the light.

## For materials

- **Light units are already exposed.** Noon sun irradiance is about 3.3, and a grey card (albedo .18) in it lands on mid grey. Night is squeezed up to match, so an emissive value or lamp intensity means the same thing at every hour: emissive radiance 1 is a bright surface, 3-6 a lit window or lamp glass, 10-30 a bulb that blooms. Scale emissives by `uNight`.
- Ambient comes only from `scene.environment` (the live sky, plus light bounced off the ground). There is no hemisphere light. `MeshStandard/Physical`, Lambert and Phong receive it; Basic does not.
- Sun shadows, cloud shadows and haze reach every built-in material through `ShaderChunk`. Custom `ShaderMaterial`s get haze if they set `fog: true`, merge `THREE.UniformsLib.fog` with `UniformsUtils.merge`, and include the four fog chunks. Additive materials should add `defines: { FR_ADDITIVE: 1 }`; premultiplied ones `PREMULTIPLIED_ALPHA`.
- Do not set `renderer.toneMapping`; the finish pass does it. Do not add or remove lights or toggle `castShadow` at runtime (it recompiles every material): keep a fixed pool and set `intensity = 0`.
- **Texture sharpness.** The scene is drawn smaller than the canvas and rebuilt by the temporal filter, so textures need a mip bias. Built-in map lookups have it. A shader that computes its own gradients multiplies them by `exp2(uEnv[12].z)`; `uEnv` is declared in `<common>`.

## Shared values: `uEnv[16]`

One `Float32Array` (`ENV` in `chunks.ts`), shared by reference with every material, so an update costs nothing per material.

| slot | content |
|---|---|
| 0 | direction of the sun or moon that casts shadows |
| 1, 2 | Rayleigh and haze density, haze layer height |
| 3, 4, 5 | horizon colour beside, towards and away from the sun |
| 6, 7 | sun glow in the haze |
| 8, 9 | ground fog and its colour |
| 10, 11 | drifting cloud shadows |
| 12 | shadow noise offset, time, texture mip bias (log2), shadow taps |
| 13 | true sun direction, amount of green taken out of low sun |

## One frame

Sky tables (`atmosphere.ts`, `solar.ts`) -> light (`light.ts`, weather from `weather.ts`) -> clouds, a slice per frame (`clouds.ts`) -> environment map, a face at a time every 1.5 s (`ibl.ts`) -> shadow atlas, 3 cascades, far ones every 2 and 24 frames (`sunlight.ts`) -> scene at `mp` size -> N8AO -> temporal upscaling to canvas size (`temporal.ts`) -> sun shafts -> rain -> bloom, eye adaptation, motion blur, sharpening, grade, tone mapping, vignette (`post.ts`, `adapt.ts`).

## Protecting 60 fps (`pace.ts`)

The canvas never shrinks. Under load it gives up, in order: (1) AO quality, far shadow updates; (2) sun shafts, half the cloud updates; (3) shadow taps; then scene resolution down to `minScale`; last of all AO entirely. Loading, teleports and quality changes are ignored for a few seconds. It works from frame times only, because Safari has no GPU timers. Automated browsers have it off unless the URL has `dres=1`.

## Knobs

| what | where | now |
|---|---|---|
| start hour | `index.ts` `DEFAULT_TOD` | 16.7 |
| sky fill in shade | `index.ts` `tune.fill` | .35 |
| AO strength | `post.ts` | 1.7 |
| exposure | `index.ts` `uExposure` | 1.5 day, 2.25 night |
| eye adaptation limits | `adapt.ts` `uRange`, `index.ts` `tune.open`, `tune.openNight` | .85 to 1.8 day, .85 to 1.35 night |
| moonlight on the ground, on clouds | `light.ts` `.46 * moonUp`, `ml` | .46, .11 |
| city light under clouds | `light.ts` `cloudLow` | .019 .0128 .0082 |
| haze | `light.ts` `E.rayleigh`, `E.haze` | |
| weather moods | `weather.ts` `MOODS` | |
| contrast, saturation, vignette, special looks | `post.ts` `PLAIN`, `LOOKS` | |
| pixels per tier | `quality.ts` `mp`, `out`, `minScale` | high 3.2 / 6 / .87 |

Fill, AO and exposure are what every other material was tuned under. Tell the material owners before changing them.

## Debugging

- `?envdbg=1` exposes `window.__env` (post, light, shadow, weather, clouds, sky, pace, rain, tune, `lod()`).
- `tools/assets/env/cost.mjs` measures each stage at Retina size; run it on a quiet machine. Command in its header.
- `tests/env.pace.test.ts` covers the pacing rules.
