# Light, sky and post (src/render)

Read the first section if you tune materials; the rest is for whoever changes the light.

## For materials

- **Light units are already exposed.** Noon sun irradiance is about 3.3, and a grey card (albedo .18) in it lands on mid grey. Night is squeezed up to match, so an emissive value or lamp intensity means the same thing at every hour: emissive radiance 1 is a bright surface, 3-6 a lit window or lamp glass, 10-30 a bulb that blooms. Scale emissives by `uNight`.
- Ambient comes only from `scene.environment` (the live sky, plus light bounced off the ground). There is no hemisphere light. `MeshStandard/Physical`, Lambert and Phong receive it; Basic does not.
- Sun shadows, cloud shadows and haze reach every built-in material through `ShaderChunk`. Custom `ShaderMaterial`s get haze if they set `fog: true`, merge `THREE.UniformsLib.fog` with `UniformsUtils.merge`, and include the four fog chunks. Additive materials should add `defines: { FR_ADDITIVE: 1 }`; premultiplied ones `PREMULTIPLIED_ALPHA`.
- Do not set `renderer.toneMapping`; the finish pass does it. Do not add or remove lights or toggle `castShadow` at runtime (it recompiles every material): keep a fixed pool and set `intensity = 0`. Dark point and spot lights are then skipped per pixel (`skipDarkLights` in `chunks.ts`).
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
| 14 | sunset colours: strength, the same whatever the weather, share of a full-night lamp that shows on the ground, ground air in shadow |
| 15 | frame number 0 to 63, for noise |

## One frame

Sky tables (`atmosphere.ts`, `solar.ts`) -> light (`light.ts`, weather from `weather.ts`) -> clouds, a slice per frame (`clouds.ts`) -> environment map, a face at a time every 1.5 s (`ibl.ts`) -> shadow atlas, 3 cascades, the farther two every 3 and 90 frames (`sunlight.ts`) -> scene at `mp` size -> N8AO -> temporal upscaling to canvas size (`temporal.ts`) -> sun shafts -> rain -> bloom, eye adaptation, motion blur, sharpening, grade, tone mapping, vignette (`post.ts`, `adapt.ts`).

## Protecting 60 fps (`pace.ts`)

The canvas never shrinks. Under load it gives up, in order: (1) AO quality, far shadow updates; (2) sun shafts, half the cloud updates; (3) shadow taps; then scene resolution down to `minScale`; last of all AO entirely. On `medium` and `low` the near shadows are redrawn every other frame while the camera moves slowly. Loading, teleports and quality changes are ignored for a few seconds. It works from frame times only, because Safari has no GPU timers. Automated browsers have it off unless the URL has `dres=1`.

## Automatic quality (`autoquality.ts`)

Works until the player picks a quality in the settings; after that it never changes it again.

1. Before anything loads: by GPU name, or by a short test drawing where the browser hides the name (Safari).
2. About 4 s after loading: three readings of real frames. Over 21 ms it moves down, under 15 ms (estimated for the next tier) up.
3. During play: if `pace.ts` has had nothing left to give up for 8 s and drawing alone takes over 16 ms, one tier down. At most once a minute. It does not move up again until the next start.

Phones and integrated graphics never get more than `medium`; `ultra` is never automatic. The record is in `settings.graphics`. Automated browsers have it off unless the URL has `autoq=1`; `q=` in the URL overrides it.

## Batches (`batches.ts`)

Fills and uploads all lists of visible parts before a pass begins, and gives every view textures of its own. The rule and the reason are in docs/VISUALS.md. `__env.feed(false)` switches it off for measuring.

## Render targets

At `high` on a 3024x1720 canvas (scene 2372x1349): two colour histories 83 MB, motion 21 MB, two scene buffers 51 MB, one scene depth 13 MB, shadow atlas 34 MB (16 bit, no colour), clouds 47 MB, bloom 9 MB.

- `Post.share()` removes three buffers the libraries make by default. It relies on no pass drawing into the buffer whose depth it reads: a new pass must draw into a target of its own, and get its depth from `composer.inputBuffer.depthTexture` instead of setting `needsDepthTexture`.
- The colour histories and scene buffers stay half float. The 4-byte format without alpha has steps of 1.6% (3% in blue): blends of 4% per frame would get stuck in the history, and plain blue sky would show bands.

## Sunrise and sunset

- `SunAndSky.mood` (0 to 1, from the sun's height) drives everything special. It is 0 from about 11 degrees up, so midday is untouched.
- Colours: `frMood()` in `chunks.ts`, used by the sky and by the haze, so both always match: orange towards the sun, rose opposite, violet overhead. Bright parts are held back so they keep their colour.
- After sunset `frAirLight()` darkens the air near the ground, so hills and low clouds become dark shapes in front of the glow.
- Clouds are lit from slightly below (`low` in `light.ts`). The mid-level deck is `alto()` in `clouds.ts`.
- Shadows lean to blue in the environment map (`ENVCAP` in `sky.ts`), and by a small lift and gain in the grade (`index.ts`).
- `evening.ts` holds five kinds of evening, chosen by `env.day`. Look at one with `?day=0` to `?day=4`; day 0 has the burning clouds.
- Lamps and windows follow `light.lamps`, which starts a little before `light.night`. `env.night` is `lamps`.

## Time of day (`clock.ts`)

Time runs unevenly: sunrise 4 minutes (5:18 to 7:24), day 25, golden hour and sunset 7 (17:24 to 18:57), blue hour 3, night 9 (from 19:45). `dayLength` still scales the whole day. `env.advance(tod, seconds)` returns the later hour and depends on nothing else but `dayLength`; `env.day` counts midnights. `tod + seconds / dayLength * 24` is wrong now.

## Start-up and clouds

- `Post.warm()` draws one frame with rain and shafts on during `init()`, so all 22 programs of this folder are built before other systems queue theirs, and none is built during play. A new pass is covered if it draws in that frame.
- A cloud panorama is painted over about 100 frames. It keeps the light it started with (`Clouds.live` is copied when a panorama starts) and is shown times `gain`, so tiles match and clouds dim in step with the sky at dusk.

## Knobs

| what | where | now |
|---|---|---|
| start hour | `index.ts` `DEFAULT_TOD` | 7.7 |
| sky fill in shade | `index.ts` `tune.fill` | .35 |
| AO strength | `post.ts` | 1.7 |
| exposure | `index.ts` `uExposure` | 1.5 day, 2.25 night |
| eye adaptation limits | `adapt.ts` `uRange`, `index.ts` `tune.open`, `tune.openNight` | .85 to 1.8 day, .85 to 1.35 night |
| moonlight on the ground, on clouds | `light.ts` `.46 * moonUp`, `ml` | .46, .11 |
| city light under clouds | `light.ts` `cloudLow` | .019 .0128 .0082 |
| haze | `light.ts` `E.rayleigh`, `E.haze` | |
| weather moods | `weather.ts` `MOODS` | |
| contrast, saturation, vignette, special looks | `post.ts` `PLAIN`, `LOOKS` | |
| shade at night | `index.ts` `tune.fillNight` (extra sky light), `tune.moonShade` (moonlight that gets through trees) | .5, .2 |
| lift of bright parts at midday | `index.ts` `tune.pop` | .95 |
| "Written up", "Wiped out" looks | `post.ts` `LOOKS.busted`, `LOOKS.wasted`: `milk` is the pale veil, `glow` the bloom | |
| pixels per tier | `quality.ts` `mp`, `out`, `minScale` | high 3.2 / 6 / .87 |

Fill, AO and exposure are what every other material was tuned under. Tell the material owners before changing them.

## Debugging

- `?envdbg=1` exposes `window.__env` (post, light, shadow, weather, clouds, sky, pace, rain, tune, `lod()`).
- `tools/assets/env/cost.mjs` measures each stage at Retina size; run it on a quiet machine. Command in its header.
- `?envcut=shade,fog,ao,shafts` (any of them) leaves a stage out, for measuring.
- `tools/webkit/wk.swift` runs the page in Safari's engine.
- Tests: `env.pace` (giving things up and taking them back), `env.quality` (automatic choice), `env.sky` (time jumps), `env.lights` (dark lights are skipped), `env.clock` (uneven time, evenings), `env.shadow` (which shadows are redrawn), `env.batches` (a list per view).
- `tools/check-picture.mjs` looks for black or blown-out pictures. Run it after every change to the sky or the post chain.
