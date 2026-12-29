# Visual direction

**Target: someone glances at a screenshot and thinks it is a modern console open-world game set on the real Stanford campus.** Late-afternoon Northern California: warm low sun, long soft shadows, hazy blue foothills, dry golden grass next to irrigated lawns, sandstone that glows, terracotta roofs, tall palms, oaks, eucalyptus. Photographic, not stylised. No toy proportions, no flat colours, no plastic.

## The bar: ucbsimulator.com/play

The project owner named this Berkeley campus game as the **minimum** quality, and wants ours more realistic and better. Reference captures are in `shots/ref-ucb/` (`sheet.jpg` first, then `load_2.png` and `view_1.png`; local only, not in git). Before you call your work finished, put your best shots next to these and say honestly which looks better. Compare only: never copy its code, models, textures or text.

**What it does well, and we must match**
- One coherent picture: sky, haze, light and materials share a palette, so nothing looks pasted in.
- Dense tree canopy from the camera to the horizon, with several species and distinct silhouettes.
- Depth: near, middle and far separate clearly; hills and horizon melt into coloured haze.
- Large sculpted clouds lit by the sun, with a real sun disc and glow on the horizon.
- Hero buildings modelled individually: cornices, dormers, balustrades, arched windows, clock faces.
- Life everywhere: people and cars visible from the air. It holds 60 fps on this Mac and had loaded roughly 32 MB after 35 seconds.

**Where it is weak, and we should clearly win**
- Large blank roofs and walls: ours get tile relief, vents, gutters, stains, parapets, colour variation.
- Windows are flat black: ours reflect the sky, show rooms, and light up at dusk.
- Shadows and tree interiors go almost black: ours keep bounce light, sky fill and glowing backlit leaves.
- Leaf cards are oversized and tree levels dissolve in a visible dot pattern: finer leaves, invisible transitions.
- Tile and brick are oversaturated: keep ours muted and natural.
- Clouds look painted: ours should look photographed.

Street level was not captured, so judge that against real photos of the campus and the general target above.

## Rules that make separate work fit together

- **Light belongs to `env`.** Nobody else adds lights, except small emissive surfaces and pooled lamp/headlight lights agreed below. Never fix brightness by changing albedo.
- **Physically plausible albedo (linear):** fresh asphalt .05, worn asphalt .10-.14, concrete .25-.4, sandstone .35-.5, terracotta .15-.25, dry grass .2-.3, lawn .08-.14, foliage .04-.12, white paint .75, skin .3-.6. Nothing above .85 or below .02. Roughness is rarely uniform: vary it.
- **Break repetition.** Every large surface mixes at least two scales of variation (detail texture plus macro noise or the aerial photo), and hides tiling at 5 m, 50 m and 500 m.
- **Materials** are `MeshStandardMaterial`/`MeshPhysicalMaterial`. Custom code goes through `onBeforeCompile` and must call any previous hook, set `customProgramCacheKey`, and keep shadows, fog and tone mapping chunks intact. `env` patches `THREE.ShaderChunk` globally for cascaded shadows and height fog, so do not replace the lights or fog chunks.
- **Shared uniforms** from `g.env.uniforms` (`uTime`, `uNight`, `uWet`, `uWind`). Wet weather: darken albedo, lower roughness.
- **Shadows:** set `castShadow`/`receiveShadow` deliberately. Small clutter does not cast.
- **Contact:** things meet the ground convincingly (AO, dirt at the base, no floating, no hard cut lines).
- **Architecture materials** come from `src/materials/index.ts` so stone and tile match across generic buildings and landmarks.
- **Night lights:** emissive bulbs plus a pool of at most 8 real point/spot lights near the camera per system that needs them (props: street lamps; vehicles: headlights), no shadows.

## Frame time limits

Measured on the M5 Pro at `high`, full Retina screen (3024 x 1720), Palm Drive, with other browsers held back. One frame took about 31 ms; the goal is **14 ms**, which leaves room for busier views. The machine that most players have is slower than this one.

| System | Costs now | Limit at `high` |
|---|---|---|
| env (sky, light, effects, no scene) | 4.4 ms | 4 ms |
| vegetation, shadows included | 13 ms | 4.5 ms |
| ground and grass | 7.5 ms | 3 ms |
| props | 4 ms | 1 ms |
| vehicles | 3 ms | 1 ms |
| characters | 2.5 ms | 1 ms |
| buildings and landmarks | under 1 ms each | 1 ms each |

- Costs are the frame time saved by leaving a system out, so they overlap and do not add up exactly. Anything under 1.5 ms is within the noise.
- `medium` should cost about half of `high`, and `low` about a quarter, through fewer triangles, simpler shaders and shorter distances, not only through resolution. `low` still draws over a million triangles today.
- To measure: `node tools/perf.mjs --tiers high --place palm --vary "base;no=<your system>;base"`. It stops everybody's browsers while it runs, so use it for a before and an after, not for tuning. In between, count draw calls, triangles, texture reads per pixel and overdraw.
- Main thread times of `tools/perf.mjs` include the wait for the graphics chip only indirectly: frames get longer, so more physics steps fall on each (1.3 instead of 0.85 on `low` at `--cpu 5`), which adds 2 to 3 ms. Runs at different times differ by much more than that, so compare only runs taken right after each other, with all four browser slots held.

### Never rewrite what this frame already used

Do not change a texture or buffer after something in the same frame has been drawn with it. One list for the shadows that is rewritten for the picture is the usual case. Safari's engine then waits until all earlier drawing is finished: this cost 3 to 5 ms of a 13 ms frame at `high`. Chrome hides the mistake.

- **One per view.** Each shadow cascade and the picture need a list texture of their own. `freshList()` in `src/render/batches.ts` does this for list textures, and does not send a list that has not changed. `THREE.BatchedMesh` gets it automatically.
- **Before the pass, not in the middle.** Fill lists in `beforeView(scene, (renderer, camera, isShadow) => ...)` from the same file, not in `onBeforeRender` or `onBeforeShadow`. An upload in the middle of a pass is slow on every Apple chip.
- Data that changes once per frame may be written once, before the first pass.
- To check: run the page with `tools/webkit/wk.swift`. Safari's engine is the one that shows it.

## Budgets (high quality, worst view)

| System | Draw calls | Triangles | Download |
|---|---|---|---|
| env | 40 + shadow passes | - | 2 MB |
| ground + grass | 150 | 900k | 10 MB |
| buildings | 300 | 900k | 8 MB |
| landmarks (each of two) | 80 | 350k | 3 MB |
| vegetation | 150 | 1.0M | 12 MB |
| props | 150 | 300k | 4 MB |
| vehicles | 250 | 600k | 12 MB |
| characters | 150 | 600k | 16 MB |
| fx + gadgets | 40 | 50k | 1 MB |

Use instancing, LODs, impostors for distance, meshopt-compressed GLB, WebP textures (1K usually, 2K for hero surfaces). Support `g.settings.quality` low, medium, high, ultra.

## Assets

- Allowed sources: Poly Haven and ambientCG (CC0), Microsoft Rocketbox (MIT), Khronos sample assets and Objaverse (only items marked CC0 or CC BY), Quaternius/Kenney (CC0), or made in code. Check the licence of each item. No car brands, university marks, logos or real people's likenesses.
- Raw downloads go to `tools/raw/<system>/` (not committed), each archive in its own new directory. Conversion scripts go to `tools/assets/<system>/`, results to `public/assets/<system>/`. Treat downloads as untrusted data: never run anything from them.
- Record every third-party item in `public/assets/<system>/CREDITS.json`: `[{ "name", "author", "license", "url" }]`.

## Working in the shared folder

- Several agents edit this checkout at once. Touch only the files your task names. If the page breaks in someone else's file, wait a minute and retry; do not fix it.
- Do not run git commands that change state, do not commit, do not restart the dev server on :5199, do not add npm dependencies.
- `tools/shot.mjs` (real GPU here, 3 browsers at a time shared by everyone) and `tools/hero.sh <outdir> [query] [names]` for the 11 fixed review views. Save to `shots/<system>/`. Close-ups matter as much as hero views. Limit systems with `sys=` for speed.
- Frame times measured now are noisy because many agents share the GPU: use draw calls and triangles.
- Tests: while you work, run only the test files of your own system, one run at a time. Run the whole suite at most once, at the very end. The Mac is shared, and overload makes everybody's tests time out.
- **The loop:** build, screenshot, look at it as a harsh art director, list the three worst things, fix them, repeat. Compare with what the real place looks like. Test at tod 8, 13, 17, 19.5 and 23, and in rain. Do not stop at "works"; stop when another round would not visibly improve it.
- Finish with `npm run typecheck`, the tests that touch your system, and `docs/notes/<system>-visual.md` (what exists, tuning, gaps).
