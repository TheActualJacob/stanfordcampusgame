# Vehicle visuals

All 18 specs are drawn by one renderer, `src/vehicles/models/`. `src/vehicles/model.ts` keeps the old interface: `buildModel` returns a `FleetVehicle`, or the box model (`models/simple.ts`) in Node, in tests, and if the files fail to load.

## How it draws

- `load.ts` reads `public/assets/vehicles/*.bin` (meshopt) and the texture layers and joins them into one vertex and index buffer.
- `fleet.ts` keeps one `Fleet` per scene and draws all vehicles in three multi-draw calls: `vehicles:solid` (clear coat and flake, only the nearest few), `vehicles:plain` (everything else, and all shadows) and `vehicles:glass` (only the nearest few). Every entry of a multi-draw still costs the driver a draw, so a standing or distant vehicle is one entry: resting wheels and dark panes are baked in behind the body.
- Three more instanced draws: `vehicles:contact` (dark patch under each vehicle), `vehicles:halo` and `vehicles:beam` (lamps, no scene lights).
- Vehicle nodes are plain `Object3D`s. Their matrices are copied into a texture, 20 slots per vehicle (`SLOT`); parked vehicles skip this. Eight texels per vehicle hold paint, dirt, lamps, damage and size.
- Levels per quality are in `TIERS`, read every frame, so changing quality works at once. Metres at a 50° view:

| Quality | Detailed | Middle to | Drawn to | Clear coat | Shadows to |
|---|---|---|---|---|---|
| low | 1 vehicle, 9 m | 26 | 450 | no | 70 |
| medium | 2, 13 m | 40 | 700 | yes | 160 |
| high | 4, 18 m | 60 | 900 | yes | 300 |
| ultra | 9, 27 m | 90 | 1200 | yes | 420 |

- `material.ts` patches three materials. Clear coat code must sit inside `#ifdef USE_CLEARCOAT`, or `low` does not compile. Surface grain must fade once it is finer than a pixel (`GRAIN`), or it turns into rings.

## Broken down, not burnt

Rule 5 of `docs/PLAY.md`. A wrecked car gets a popped bonnet, dents, a hanging front bumper, dull dusty paint and dead lamps; nothing is charred. Panes crack and then drop out whole (above .9 damage).

One front wheel is missing and the body sags onto that corner. If the physics marks a wheel in `parts.wheels[i]` with `lost`, `off` or `gone`, that wheel is hidden instead and the model adds no sag of its own.

## Standing on the ground

- `contact.ts` darkens the ground under each vehicle by how much of it stands (`grounded`). Parked and remote vehicles never test their wheels, so `asleep` and `remote` count as standing.
- Two-wheelers have a side stand in the `door1` group. It folds back while `driver` is set. Its foot is flat on the ground at the parked lean (`STAND` in `recovery.ts`, `LEAN` in `cycles.mjs`); change both together.
- The build scales the simplified tyres back to the rig's radius, so the lowest point is at y = 0 at every level.
- **Known problem, not in these files:** `src/ai/traffic/parking.ts` puts street slots .82 m from the kerb (`e.w / 2 - 0.82`), but half the track of the pickup, SUV, EV, sports car and van is .82 to .86 m. Their wheel centres land on the kerb top and `restPose` tilts them up to 4.4°. About 1.15 m would clear every parked car.

## Building the files

`node tools/assets/vehicles/build.mjs [ids]` reads `tools/raw/vehicles/` and writes `public/assets/vehicles/` with `CREDITS.json`.

| File | Contents |
|---|---|
| `vehicles.mjs` | cars; `DOORS` outlines for bodies modelled in one piece |
| `works.mjs` | van, ice cream truck, shuttle, fire engine, cruiser, carts |
| `cycles.mjs` | two-wheelers and boards; the bicycle is all code |
| `kit.mjs` | doors (`cutDoor`), bonnets (`cutHood`), filled badge holes (`fillHoles`), plates, lettering, cabins, seats, steering |
| `wheels.mjs` | wheel styles with tyres, discs and calipers |
| `art.mjs` | number plates and decals |

A recipe returns `{ parts, wheels, wheelAt, steer, doors, flaps, budget, … }`. `part.group` decides what moves (`door0`–`door3`, `hood`, `trunk`, `bumperF`, `bumperR`, `steer`). `part.keep` decides the levels it survives in (0 near only, 1 middle, 2 far). `extra.livery` fixes the paint colour, `extra.beacon: 'amber'` colours the light bar's glow (both on the cruiser). On bicycles the crank set uses `door0` and turns with `stride`.

## Reviewing

`/dev/vehicles.html` shows every vehicle by day, dusk, night and overcast, with buttons for lamps, sirens, doors, damage and a stand-in driver. Scripts use `window.V`.
