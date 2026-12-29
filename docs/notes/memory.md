# Memory and the first start

Who owns what: `src/core/squeeze.ts` (packed textures), `free.ts` (arrays), `tight.ts` (render targets, shader texts), `turn.ts` (slices), `shaders.ts` (programs), and the end of `boot()` in `engine.ts`.

## Textures

- Pictures are WebP files. A shader packs them into BC7 while the game loads, one byte per pixel instead of four. Use `squeezed`, `stack` or `squeeze` + `picture`, or `g.assets.tex`. The result has no `image`.
- `mask: true` keeps one channel at half a byte per pixel (street names).
- `raw: true` keeps every pixel. Use it for numbers that a shader compares with a threshold. Four channels that have nothing to do with each other lose the most: relief maps, grunge and landmark art are raw on `high` and `ultra`, the ground's `splat` everywhere except on `low`.
- A self-test packs a small picture at the start. If the chip gets it wrong, everything stays unpacked. `?rawtex=1` does the same, for comparing.
- Phones without BC7 use plain pictures. ASTC is not written yet.
- Safari's `ImageBitmap` loses the colour under transparent pixels, so `picture()` uses an `<img>` there.

## Arrays and workers

- `sendAway(geometry)`, `sendAwayBatch(batch)` and `sendAwayPixels(texture)` drop the script's copy after the upload. Only for things that never change. A geometry that shares such arrays needs a `boundingSphere` of its own, because three would compute it from empty arrays.
- Idle workers stop and start again when there is work: buildings 4 s, sounds 8 s, map 10 s, ground 25 s. In Safari an idle worker keeps its garbage; seven of them held 466 MB.
- Sounds are kept as 16-bit numbers and unpacked when played (`audio/engine/bank.ts`).
- Render targets without mipmaps get a highest level of 0 (`tight.ts`). Otherwise Safari reserves a third more.
- Map tiles are 1 MB each: 28 while driving, 72 while the big map is open.

## Shader programs

- Safari needs 24 ms per program when all are started together, 120 ms when one waits for the other. Never ask a program anything right after starting it.
- The first draw with a program costs Safari more time again, and so does the first draw into a target of another format. Draw the scene into half-float targets like the main one.
- Work that draws while loading goes through `shaders.prepare(f)`: `f` runs twice, dry and for real.
- `shaders.warm(object, undefined, true)` for what the first picture does not need. It is built in the first 20 s of play.

## Measuring

`tools/webkit/wk.swift` for the page's memory, `tools/gpumem.mjs` for textures in Chrome. Compare runs of at least 90 s: garbage from loading moves single readings by 100 MB and more. A leak may only show after 12 minutes, so drive for 15.

## Measured, 29 December, M5 Pro, WebKit, 1512x860 at pixel ratio 2

| | before | after |
|---|---|---|
| high, standing 90 s | 3861 MB | 1942 to 1982 MB |
| medium | 3456 MB | 1556 to 1611 MB |
| low | 2520 MB | 1391 to 1463 MB (built game 1142 to 1212) |
| first start, medium, nothing cached | 14.0 and 14.2 s, longest block 2.8 s | 11.6 and 10.8 s, longest block 0.77 s |
| the same in Chrome | 10.3 and 9.7 s | 8.1 and 8.3 s |

Most of what is left of the start is Metal finishing about 110 programs. Only fewer or smaller programs for the first picture will shorten it much.
