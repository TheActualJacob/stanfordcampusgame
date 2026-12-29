# fx

Installs `g.fx`. Everything is generated in code or baked by our own scripts; no third-party assets.

## What exists

| Area | Files in `src/fx/` | Summary |
|---|---|---|
| Recipes | `recipes.ts` | What each of the 17 `FxKind`s is made of, plus exhaust, compressed air and the soda geyser |
| Particles | `pool.ts`, `materials.ts`, `depth.ts` | Ring-buffer pools moved on the GPU (position from birth state), soft against scene depth. Smoke 1400 (sorted), water 1100, sparks 900, cards 800 |
| Marks | `marks.ts` | 48 decals draped on the ground on a 7 × 7 grid, and a 2200-segment ribbon for skid marks, coloured by surface |
| Solids | `solids.ts` | 140 lumps of debris that bounce; 170 blobs of foam, paint and water that stick to walls, people and vehicles |
| Glow | `glow.ts` | 12 multiplicative glow spheres that brighten nearby surfaces. They are not lights. |
| Ambient | `ambient.ts` | Exhaust, and leaves kicked up by cars, of the kind that grows there |

Smoke uses baked six-direction lighting, so it takes sun, sky and backlight from the scene. Flames are a flipbook. Fog, tone mapping and shadows use the scene's own shader chunks.

Textures: `public/assets/fx/` (628 KB), baked by `tools/assets/fx/*.mjs`.

## Additions to the contract

All optional, declared in `src/fx/contract.ts`: `trauma`, `stick()`, `flash()`, `air()`, `stats()`.

## Tuning

- Colour of dust per surface: `SOIL` in `recipes.ts`. Rise, drag and wind per kind: the `Flow` presets at the end of that file.
- Counts scale with the quality setting through `Recipes.density`.
- Camera shake: `fx.shake(0..1)` adds trauma, it fades at 1.35 per second, and the camera squares it.

## Budget

Shared by fx and gadgets: 40 draw calls, 50k triangles, 1 MB.

- Stress test (every kind at 200 per second, a geyser every 10 frames, all decals, four skid lines): fx used 8 draw calls and 17k triangles.
- Ordinary play measured in the browser: 1 to 6 draw calls and under 2.1k triangles.
- Gadgets stop drawing the surplus when both together would pass 50k. `tests/player.gadgets.test.ts` checks this with 96 objects in the air.

## Reviewed

Shots in `shots/fx/` (local): tyre smoke, sparks, geyser, fire, steam, water, splash, foam, confetti, leaves, money and glass at 13:00, 17:40 against the sun, 19:30, 23:00 and in rain.

## Nothing blows up

The shared names stay, the pictures changed (docs/PLAY.md, rule 5):

- `explosion` is a geyser: a splash, steam and confetti, then 1.7 s of white fountain. `color` tints a part of the drops. No flash, fireball, soot or embers.
- The `scorch` decal draws a wet patch.
- `fire` turns to steam while anybody is within 4 m, whoever started it.

## Gaps

- Confetti, leaves and banknotes are real size, so they are hard to see beyond about 10 m.
- Glow spheres brighten surfaces but cast no shadows, because only env may add lights.
- A splash on a car is modest. There is no running water on paint or glass.
