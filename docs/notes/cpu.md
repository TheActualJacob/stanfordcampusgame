# Processor time

Main thread per frame, and frames that take too long. Measured with `tools/perf.mjs --cpu 5`, which slows the processor to a fifth to stand in for an old laptop. Tables of the last measurement are at the end.

## Rules that keep it fast

- **Nothing over 5 ms in one piece** while somebody plays (25 ms on an old laptop, on top of a normal frame). Work that comes up when a new place gets near runs in steps: a generator that yields every millisecond or two, and a caller that does a few steps per frame. `Builder.costly` in `src/world/landmarks2/kit/builder.ts` notes costly shapes and makes them later.
- **What `low` is spared is in one table**, `src/core/thrift.ts`. The other levels hold what the game always did; `tests/thrift.test.ts` keeps it so. No level changes how a vehicle drives that a player sits in.
- **An empty draw is not free.** three switches the program and sends every uniform before it notices that there is nothing to draw. `src/core/shaders.ts` leaves such draws out, except a draw range of 0: the props batch adds its own draws to that one.
- **`toLocaleString` makes a formatter every time** (5 ms). Keep one `Intl.NumberFormat`.
- **World.step() of Rapier walks every collider in script** to find soft bodies. `Physics.step` calls the pipeline directly. If somebody ever adds soft bodies, that has to change back.

## How to measure

- Judge by `tools/perf.mjs` only, before and after right behind each other. The same code gave 15 and 23 ms within twenty minutes, because of other work on the Mac.
- To decide about one change, switch it on and off in turns within one page. Savings under about 1 ms drown in the noise of traffic even then.
- A profile that starts or stops makes one frame of one to two seconds. Leave the first seconds out.

## One wedged pedestrian

Downtown sometimes needed 10 ms on `low` and sometimes 33, in the same place. The cause was a single person at (493, -1742) who wanted to walk on and could not: Rapier's character controller was called for them 60 times a second and takes ten times longer when somebody is wedged in. The longer frames brought up to four physics steps each, which made them longer still. `Motor.jammed` in `src/characters/body/motor.ts` now gives such a person a try only every eighth step until they move or want to go elsewhere, on every level, never players. `tests/characters.jam.test.ts` guards it. The slow phase did not come up in the closing measurements, neither with nor without the change, so its effect in the browser is not measured.

Why that person is stuck there is not solved. It is a case for the footpath checks in `src/ai/road/passages.ts`.

## What `low` does less of

All in `src/core/thrift.ts`. Tried on and off one by one, the single entries saved less than the noise; seven of them together about 1.3 ms of 17 downtown at `--cpu 5`. The crowd and the shorter near ground could not be switched live and are only in the table of the whole job.

| | `low` was | `low` is |
|---|---|---|
| Shadows near the camera redrawn every n frames, moving fast, middle distance | 2, 1, 3 | 3, 2, 6 |
| Share of the people and vehicles around the player | 60 % | 35 % |
| Drivers and people on foot think less often | drivers beyond 120 m, people beyond 55 m | both beyond 40 m, drivers half as often |
| Vehicles look at the ground every second step; every fourth, with fewer substeps | beyond 55 and 120 m | beyond 22 and 50 m, never the player's own |
| Poses at 30, 16 and 10 a second, by size | 10, 32, 70 | 8, 20, 45 |
| Animals move every third frame | beyond 70 m and out of sight | beyond 25 m out of sight, 45 m in sight |
| Wheels, doors and lamps every third frame | beyond 80 m | beyond 30 m |
| Ground in full detail | 120 m | 70 m |
| Sky light, display, sizes of glow | every frame, every frame, 7 | every third, every second, 5 |

With 35 % there are about 19 people on foot around the Quad. Three tests that count heads (`ai.people`, `feel.people`) would fail at `low`; they run at `high`. The tests for walls, crossings, pavements and crowds pass at `low` as well.

## Changes in folders that belong to others

| File | What | Why |
|---|---|---|
| `src/ai/context.ts` | `budget` comes from the table | crowd on `low` |
| `src/ai/traffic/traffic.ts`, `src/ai/peds/people.ts` | distances and rates of thinking come from the table | same |
| `src/gameplay/engine/sight.ts` | the camera search looks at promising positions first and stops when none can win any more | 43 % fewer rays, the same answer in 272 of 272 searches |
| `src/gameplay/economy/model.ts` | one shared number formatter | 5 ms for every new amount |
| `src/ui/shell.ts` | the display is updated every second frame on `low` | |

`src/ai/traffic/parking.ts` is the traffic session's version: one cell per frame. The slowest single cell takes 8.1 ms at normal speed, 49 of 1,296 are over 4 ms.

## Tried and taken back

- **Spreading the camera search of a scene over frames.** At a roadside it tries up to 24 places. That takes seconds then, and the two people stand in the road meanwhile. `tests/gameplay.sight.test.ts` caught it.

## Known gaps

- **The Oval looks emptier on `low`**, where every new game starts: 17 people within 60 m instead of 32. If that is too few, raise `crowd` in the table.
- **The first story scene** still freezes once, about 6 s after Play: 276 ms at `--cpu 5` (477 before). A real cure needs fewer candidates or cheaper rays.
- **The character controller of Rapier** costs 50 to 80 µs a call at normal speed. The player uses it in every step, even standing still.
- **A slow frame brings more physics steps, and those make the next one slower.** The cap is five steps per frame. Fewer steps on `low` would change how vehicles drive, so it was left alone.
- **Class change at Lasuen Mall** has not been measured with the stream of bicycles running.

## Closing measurement

`tools/perf.mjs --tiers low,medium --cpu 5`, 29 December, 03:21 to 03:28, nothing else running, all four browser slots held. Two frozen copies of the same state, one without this work, in the order after, before, before, after. Main thread per frame, both runs.

| | before | after | goal |
|---|---|---|---|
| `low` campus | 13.5, 13.6 ms | 9.3, 9.5 ms | 12 |
| `low` downtown | 15.1, 14.4 | 11.4, 11.9 | 12 |
| `low` Palm Drive | 11.9, 11.8 | 9.4, 9.4 | 12 |
| `medium` campus | 18.2, 18.5 | 17.1, 16.6 | 16 |
| `medium` downtown | 18.2, 17.7 | 18.4, 15.9 | 16 |
| `medium` Palm Drive | 15.7, 15.9 | 16.7, 15.9 | 16 |

Earlier runs of the same night, with other work on the Mac, gave 9 to 39 ms for the same code.
