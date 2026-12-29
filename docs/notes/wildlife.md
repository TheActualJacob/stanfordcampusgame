# Wildlife

`src/wildlife/` draws and runs every animal and installs `g.wildlife`. Models are sculpted in code by `tools/assets/wildlife/` and packed into `public/assets/wildlife/wildlife.bin`. There are no outside models, so `CREDITS.json` is empty.

## Calls for gameplay (stable)

`g.wildlife` is optional: write `g.wildlife?.find(...)`. Types are in `src/wildlife/contract.ts`.

```ts
find(kind, near: {x, z}, r = 120): Sighting | null;      // nearest one
near(at: {x, z}, r, kind = 'any'): Sighting[];           // all of them, nearest first
where(kind, near?): { x, z, r } | null;                  // a place that suits it at this hour, among the places loaded so far
kinds(): { id, name, hint, rare, bird, seen }[];         // for check lists; `seen` is kept in the save
startle(x, z, r): void;                                  // something loud
census({ birds = true, r = 60 }): Census;                // { counts, total, kinds, seconds, stop() }
lostDog({ x, z, name?, breed? }): LostDog;
```

- `kind` is an id from `kinds()`, or `'bird'`, `'dog'`, `'owl'`, `'any'`. Any part of an id works.
- `Sighting`: `{ id, kind, name, pos, distance, state, alarm }`. `pos`, `state` and `alarm` are live. `alarm` is 0 at ease, 1 about to leave.
- **Bird census:** `const c = g.wildlife.census()`. Each bird counts once, when the player has had a clear look at it within `r` metres. Only one census runs at a time.
- **Lost dog:** `LostDog` is `{ name, breed, pos, state, trust, follow(), stay(), home({x, z}), bark(), remove() }`. It waits until the player calls it (a prompt appears within 1.8 m) or until `follow()`. `trust` is the seconds it has followed. More than 45 m away from the player it stops and waits again. `home()` sends it to its owner, where it stays and wags. Breeds: `retriever`, `collie`, `terrier`, `corgi`.

Events: `sighting { kind, name, id, first, pos }` when the player has a good look at an animal, and `dogGreeted { name, breed, lost, pos }`.

Goodwill given here: +1 the first time the player pets a dog.

**Camera:** every species is a subject with the id `animal:<id>`, its rarity and a hint. The names match the patterns in `src/gameplay/activities/album.ts`.

## Dogs and their owners

About one pedestrian in nine has a dog, chosen by a hash of `netId`, so it is the same for every player. The dog writes `c.data.dog = { x, z, side, sniff, greet, lead }` on its owner and removes it when it leaves. `src/ai/peds/social.ts` reads it: people stop and look down while the dog sniffs, and wait while it is being greeted.

## Who lives where

`population.ts` cuts the map into 64 m cells. What a cell holds follows from its ground, trees, roofs, flowers and water, and from its number, so it never changes. `residents.ts` adds water birds, hummingbirds, butterflies, lizards and hares by cell, and herds, soaring birds and roamers for the whole map. `species.ts` has the hours, the reaction to rain, shyness and speeds.

| Shared by all players | Own on each machine |
|---|---|
| Herds, coyotes, hawks, vultures, barn owls: place from seed and `g.net.now()`. Dogs on leads: from the owner. | Squirrels, small birds, ducks, hares, butterflies, lizards: same homes, but each machine moves its own. |

A startled herd moves its home and sends `wildlife.home`. Somebody who joins later sees it at the old place until it is startled again.

Hawks and vultures circle in `g.gadgets.glider.thermals()`, where paragliders climb.

## Nobody gets hurt

`senses.ts` watches vehicles, runners and bangs, and animals leave early. `Critter.guard()` runs after everything else on every frame: if a car is less than a second away and would touch an animal, it is moved aside or upwards in time. `tests/wildlife.safe.test.ts` aims cars, bikes and buses that pass through everything at animals of every kind and checks every frame.

## How bodies work

- `rig.ts`: two skeletons, one for four legs and one for birds.
- `quad.ts`, `bird.ts`: gaits, postures and wings in code. Feet are planted in the world and stay there until they step (`tests/wildlife.motion.test.ts`).
- `shader.ts`: one material and one shadow material for all species. Hair, feathers and eyes are drawn in the shader; the nearest few animals get layers of hair.
- `herd.ts`: one instanced draw per species and level.
- `land.ts` reads `public/world/veg.bin` for tree positions, because the vegetation system has no handle for single trees. If the layout of that file changes, this reader has to follow.

## Rebuilding the models

```
node tools/assets/wildlife/branches.ts        # after the tree models change: where birds sit and squirrels climb
node tools/assets/wildlife/build.ts [id ...]  # all, or only these; the rest comes from tools/raw/wildlife
node tools/assets/wildlife/preview.ts out.png '[{"id":"crow","cam":[90,6,1]}]'   # quick look without a browser, no hair
```

`tools/assets/wildlife/view.html` shows contact sheets with the real shader; the command is at the top of `view.ts`.
