# Farm Run

Open-world campus chaos on a real map of Stanford, in the browser. Drive, deliver, flee campus safety, and (optionally) bring friends.
Unofficial fan project, not affiliated with or endorsed by Stanford University.

**Status: early foundation.** The real map data, engine core and system contracts are in place; the game systems are being built on top.

## Run it

Needs Node 22+ and a recent Chrome, Edge, Firefox or Safari.

```bash
npm install
npm run dev
```

Then open http://localhost:5199.

## Contributing

Read `docs/ARCHITECTURE.md`, then the brief for the system you want to work on in `docs/briefs/`. `npm test` plays the real game headless in Node.

## Layout

- `src/core/types.ts`: the contracts between systems. Start here.
- `src/core/registry.ts`: every system and its load order. Each lives in its own folder.
- `public/world/`: baked map (terrain, roads, 14k buildings, 20k trees). Rebuild with `npm run bake`.
- `tools/bake/`: the bake pipeline. Raw inputs are not committed; fetch them with `tools/bake/fetch.sh osm`, `dem` and `naip`, plus `tools/bake/heights.sh`.
- `tools/shot.mjs`: headless screenshots and scripted play for testing (dev server must be running).

Dev URL options are documented at the top of `src/core/engine.ts`, for example `/?fly=1&at=0,100`.

## Data credits

Map data © OpenStreetMap contributors (ODbL). Building heights from Overture Maps (USGS lidar, Microsoft ML Buildings). Elevation: USGS 3DEP. Aerial imagery: USDA NAIP.
