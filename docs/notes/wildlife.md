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

- `kind` is an id from `kinds()`, or `'bird'`, `'dog'`, `'owl'`, `'any'`. Any part of an id works, and so do `'duck'`, `'rabbit'`, `'hummingbird'` and `'butterfly'`.
- `Sighting`: `{ id, kind, name, pos, distance, state, alarm }`. `pos`, `state` and `alarm` are live. `alarm` is 0 at ease, 1 about to leave.
- **Bird census:** `const c = g.wildlife.census()`. Each bird counts once, when the player has had a clear look at it within `r` metres. Only one census runs at a time.
- **Lost dog:** `LostDog` is `{ name, breed, pos, state, trust, follow(), stay(), home({x, z}), bark(), remove() }`. It waits until the player calls it (a prompt appears within 1.8 m) or until `follow()`. `trust` is the seconds it has followed. More than 45 m away from the player it stops and waits again. `home()` sends it to its owner, where it stays and wags. Breeds: `retriever`, `collie`, `terrier`, `corgi`.

Events: `sighting { kind, name, id, first, pos }` when the player has a good look at an animal, and `dogGreeted { name, breed, lost, pos }`.

Goodwill given here: +1 the first time the player pets a dog.

**Camera:** every species is a subject with the id `animal:<id>` (dogs: `animal:dog:<breed>`), its rarity and a hint. Together they can fill all 16 animal pages of `src/gameplay/activities/album.ts`; `tests/wildlife.hooks.test.ts` tries its patterns.

**Anti-aliasing:** `movers` lists up to five boxes round animals on the move. `src/render/index.ts` reads it, so that they do not turn half transparent.

**Errors:** an animal that fails is taken away and the others go on. The first one is written to the console with its kind and stack, and `stats.lost` counts them. It should stay 0.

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

`senses.ts` watches vehicles, runners and bangs, and animals leave early. `Critter.guard()` runs after everything else on every frame: if a car is less than a second away and would touch an animal, it is moved aside or upwards in time. `tests/wildlife.safe.test.ts` aims cars, bikes and buses that pass through everything at them, at 4 to 38 m/s, and checks nose, middle and tail in every frame: squirrels, robins, crows, deer, turkeys, cows, coyotes, ducks, hares, egrets, lizards, pigeons, gulls, burrowing owls, and dogs on leads and lost. `SHOW=1` prints the smallest gaps. Hawks, vultures, barn owls, hummingbirds and butterflies are in the air and are only checked when a car happens to pass.

## How bodies work

- `rig.ts`: two skeletons, one for four legs and one for birds.
- `quad.ts`, `bird.ts`: gaits, postures and wings in code. Feet are planted in the world and stay there until they step (`tests/wildlife.motion.test.ts`).
- `shader.ts`: one material and one shadow material for all species. Hair, feathers and eyes are drawn in the shader; the nearest few animals get layers of hair.
- `herd.ts`: one instanced draw per species and level.
- `tools/assets/wildlife/beast.ts` makes deer and dogs from a list of measurements. The hare, the cow and the coyote (`animals/hills.ts`, `animals/range.ts`) are sculpted one by one, because the common recipe did not suit them.
- `land.ts` reads `public/world/veg.bin` for tree positions, because the vegetation system has no handle for single trees. If the layout of that file changes, this reader has to follow.

## Cost

| | Budget at `high` | Measured |
|---|---|---|
| Main thread | 1 ms for everything | 0.1 to 0.4 ms |
| Whole frame, dearest view (four dogs at arm's length) | 1 ms | 0.6 ms, middle half of the samples -0.4 to 2.0 ms |
| Draw calls | 30 | 3 to 15 |
| Triangles | 120k | 5k to 79k |
| Download | 3 MB | 2.1 MB |

The frame times come from `tools/cost.mjs` and a longer version of it, on a Mac that was busy with other work. `medium` and `low` came out at zero within the noise. The table `TIER` in `index.ts` sets how many animals are alive, drawn, haired and in shadow at each quality.

## Tuning

- `species.ts`: size, hours, shyness (`near`, `room`), speeds, rarity, hint.
- `population.ts`, `residents.ts`: how many live where.
- `TIER` in `index.ts`: numbers for each quality. `Walkers.share` in `dogs.ts`: how many people have a dog.
- Colours and proportions: `tools/assets/wildlife/animals/`.

## Known gaps

- No bobcat and no porch cats: their faces were not good enough.
- Gulls and robins borrow the sounds of the crow and the finch. The random birds in `src/audio` play as well.
- Squirrels climb trunks, not branches, and their tail may cross a limb.
- Deer, coyotes and dogs wade through shallow water; none of them swims.

## Outside this folder

One line in `src/core/registry.ts`, after props.

## Rebuilding the models

```
node tools/assets/wildlife/branches.ts        # after the tree models change: where birds sit, and the true shape of every trunk and big limb
node tools/assets/wildlife/build.ts [id ...]  # all, or only these; the rest comes from tools/raw/wildlife
node tools/assets/wildlife/preview.ts out.png '[{"id":"crow","cam":[90,6,1]}]'   # quick look without a browser, no hair
```

`tools/assets/wildlife/view.html` shows contact sheets with the real shader; the command is at the top of `view.ts`.
