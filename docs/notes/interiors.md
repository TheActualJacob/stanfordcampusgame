# Interiors

Rooms that exist only while somebody is in them. A prompt at a real door, a short fade, and the player stands inside; leaving puts him outside the same door, facing away. `src/interiors/` owns `g.interiors`.

## Rooms

| id | Place | Door | Gameplay prompt it takes over |
|---|---|---|---|
| `dorm` | First home, double room with a loft | dorm at the Wilbur dining hall | `prop:wilbur` |
| `office` | Farm Run's garage office | the co-op | |
| `cafe` | Corner cafe | bookstore, west door | |
| `gear` | The machine shop | product lab, south door | `shop:gadgets` |
| `outfit` | Second thoughts, outfits | bookstore, second west door | `shop:clothes` |
| `library` | Reading room of the old library | west front | |
| `tower` | Entrance hall of the bell tower, with the lift | north door | |
| `flat` | Later home, high up | Escondido Village, tower A | `prop:evgr` |
| `garage` | Six bays with the player's vehicles | hall west of the first home | |

The observation deck is not a room. It is the belfry of the real tower in the real world (`deck.ts`), reached by the lift. A viewpoint only: bars and colliders in all eight arches up to the top, the terrace outside is filled with colliders, no prompt offers a start. `tests/interiors.deck.test.ts` checks all of it.

## How it works

| File | What |
|---|---|
| `doors.ts` | Entries: name, room file, door, gameplay prompt |
| `index.ts` | Enter, exit, loading and unloading, people dissolve when the camera comes close |
| `plan.ts` | What a room file returns: mesh, windows, lamps, spots, people, mirrors |
| `rooms/*.ts` | One file per room, plain geometry code |
| `kit/` | Mesh builder, walls and windows, furniture, clutter, gear, toys, food |
| `surface.ts` | The one material of all rooms |
| `light.ts` | Sun, baked light, lamps, reflections while inside |
| `view.ts` | The view outside: pictures of the real campus from where the window is |
| `mirror.ts` | Real mirrors |
| `links.ts` | The seam to gameplay |
| `deeds.ts` | Prompts inside: sit, sleep, change, look, light switch, counters, staff |
| `deck.ts`, `fleet.ts` | Observation deck, vehicles in the garage |

- A room lies below its own door, at y = -220 - 44 per room. x and z stay the same, so the streets above stay loaded, the net codec covers it, and friends in the same room are simply near each other. Rooms are moved aside where the map has water, because swimming is decided by x and z alone. A floor slab per room is always there, so friends inside do not drop while the room is not built here.
- **One mesh, one material per room.** It is drawn twice: depth first (`room depth`), then shaded, so that every pixel is shaded once. The surface (wood, cloth, tile, picture, lamp ...) is a number per vertex. Do not add materials.
- **Light.** `tools/assets/interiors/bake.mjs` stores per vertex what the sky in the windows, two groups of lamps and the bounced sun at eight hours give. The direct sun is the real one: env switches it off indoors, `light.ts` turns it back on with one tight shadow cascade.
- **The view outside** is one picture per side of the house, taken during the fade. It is taken again when the hour has moved by 0.7 or the weather changed, one side per 0.6 s, and every third frame while somebody looks out of a window. The point it is taken from is `view` in the room file, in world coordinates: move it when the door moves.
- env's `setInterior` is used. In addition `light.ts` hooks `scene.onBeforeRender`, hides the world while the room is drawn, and borrows the `sun` object's `intensity`, `shadow.tune[0].r` and `shadow.plan`. If env ever offers sunlight indoors by itself, that part can go.
- Staff and guests are spawned with `remote: true`, so the network ignores them and every player brings his own.
- Doors, collected things and stickers are parts of the mesh that are left out until `state(own)` says so.

## Changing a room

1. Edit the room file. Everything has to be deterministic: use `m.rnd()`.
2. `node tools/assets/interiors/weigh.mjs <room>` shows what costs triangles. The limit is 150,000.
3. `STALE=1 node tools/assets/interiors/bake.mjs` bakes rooms whose geometry changed (15 to 90 s each). **A change in `kit/` changes every room that uses the piece.** A room with stale light still works, but looks flat and warns in the console.
4. `node tools/assets/interiors/preview.mjs <room> --tod 13 --cam "x,y,z,yaw,pitch,fov"` draws it without a browser.
5. `node tools/assets/interiors/perf.mjs --tiers high,medium --rooms cafe,flat` measures the frame cost in Chrome.
6. In the game: `/?auto=1&inside=dorm&full=1`. `full` shows everything the player could own.

Pictures, labels and screens: `tools/assets/interiors/atlas.mjs` and `atlas-more.mjs`. No university names or marks, no brands, no real people.

Knobs: `TUNE` in `light.ts` (sun, sky, noon, bounce, lamps, view, people), `gain`, `lampGain`, `day` and `warm` per room.

Tests: `tests/interiors.test.ts` (enter, walls, camera, exit, budgets), `interiors.deck.test.ts` (closed deck), `interiors.net.test.ts` (friends in one room), `interiors.town.test.ts` (with the real gameplay system: prompts, bed, seat, counters, a home for sale).
