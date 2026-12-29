# Architecture

Farm Run: an open-world campus driving and delivery game on the real Stanford campus, in the browser. Static hosting (free Vercel tier), optional peer-to-peer multiplayer.
Vite + TypeScript, Three.js (WebGL2), Rapier physics, plain DOM/Preact for UI.

## How it fits together

- `src/core/types.ts` is the contract. Every system installs its API on `g` (the `Game`) and talks to others only through `g.*` and `g.events` (`src/core/events.ts`). Never import another system's files.
- `src/core/registry.ts` lists systems. Each module default-exports `(g) => System`. The factory must install its API synchronously; load things in `init()`; cross-system setup goes in `start()`.
- Loop: `fixed(1/60)` → physics step → `postFixed` (0..n times), then `update(dt)`, `late(dt)`, render. Read `input.pressed()` in `update()` only.
- Missing systems are no-op stubs (`src/core/stubs.ts`), so any subset runs: `/?sys=ground,vehicles,characters,player`.
- Several folders hold a BASELINE (vehicles, characters, player, ground, buildings): crude but contract-complete, so everyone can test against something real. The owner replaces it.

## World

- Metres. +X east, +Y up, +Z south. Origin at the Main Quad. Heading `h`: forward = `(cos h, 0, sin h)`, `rotation.y = -h`. Models face +X, origin at ground contact.
- World square 5120 m from (-2624, -2592), 256 m chunks (`src/core/streaming.ts`).
- `g.map` (`src/core/mapdata.ts`): terrain, road/path graph (30k edges, lanes, one-ways, signals, stops), 14k buildings with real heights, areas, 20k trees, street furniture, POIs, A* `findPath`, spatial queries. Read this file before writing any world or AI code.
- Terrain, physics and `map.height()` share the same triangulation. `physics.groundY()` also sees bridges and buildings. Where a road runs under the ground (University Avenue), `map.height()` is the low road; place things with `map.top()`.
- Everything generated must be deterministic from ids/positions (`src/core/rng.ts`), so all multiplayer clients see the same world.

## Ownership rules

- Edit only your own folders: `src/<your system>/`, `public/assets/<system>/`, `tests/<system>*.test.ts`, `docs/notes/<system>.md`.
- Shared files (`src/core/*`, `package.json`, `index.html`, `src/style.css`): do not edit. If you are blocked without a change, make the smallest additive one and list it in your notes.
- No new dependencies unless your brief allows it.

## Tone and content rules

- Satirical, warm, PG-13. No firearms, blood or gore. People get knocked down, complain and get up. Player weapons are campus gadgets (water balloons, T-shirt cannon, foam, ...).
- Real place names are fine. No real living people, no university or company logos, no other game's names, art, music or UI copies.
- Text on screen: short, plain, sentence case, no emoji.

## Testing

- `npm test` runs headless simulations in Node through `tests/harness.ts` (real map, real physics, no browser). This is the main tool: write tests that simulate minutes of play and assert outcomes.
- `npm run typecheck` must stay clean.
- `tools/shot.mjs` takes browser screenshots. On Linux it uses software rendering: very slow, fine for UI or a console-error check, useless for judging looks or frame rate.

## Budgets

60 fps on a mid-range laptop. Per frame at full load: AI 2.5 ms, vehicles 2 ms, characters 2 ms, UI 1 ms, audio 0.5 ms, net 0.5 ms. Whole download under 80 MB, and under 25 MB before you can play. Avoid per-frame allocation in hot paths.
