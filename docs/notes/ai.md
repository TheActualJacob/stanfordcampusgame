# ai notes

`src/ai/` installs `g.ai` and `g.wanted`. Everything below runs headless in `tests/ai.*.test.ts` against the baseline vehicles, characters and player. Nothing here has been seen on a screen.

## What exists

| Part | Files | What it does |
| --- | --- | --- |
| Road network | `road/` | Lane-level graph over the baked map: lane offsets, legal turns, streets that lead nowhere or run through buildings removed, junction clusters with signal plans, A* router (about 0.2 ms a route) |
| Driver | `traffic/driver.ts`, `traffic/pilot.ts` | One `RoadDriver` for traffic, cyclists, police and missions: car following (IDM), corner speeds, lights, stop signs, right of way, crossings, going round obstacles, backing out, pulling over for sirens |
| Traffic | `traffic/traffic.ts`, `traffic/car.ts` | Population by road class and hour, spawning out of view, driver moods: honk, stop after a crash, get out and complain, come back, flee |
| Parked vehicles | `traffic/parking.ts` | Deterministic slots along wide residential streets, parking aisles, mapped stalls and bike racks |
| People | `peds/` | Paths, crossings and lights, benches, cafes and plazas, chatting, phones, dive, flee, watch, film, complain, phone campus safety |
| Wanted | `police/wanted.ts`, `police/crimes.ts` | Heat, stars, witnesses, pursuit, search, cleared, bust |
| Pursuit | `police/dispatch.ts`, `police/unit.ts` | Units per star, routing plus direct pursuit, boxing in, roadblocks, officers on foot, standing down |
| Walls and dead ends | `traffic/feelers.ts`, `traffic/offroad.ts` | Rays for walls ahead and behind, only while off the lane or turning; search for a way back to a road |
| Scripted journeys | `tasks.ts` | `g.ai.driveTo` and `g.ai.walkTo` |

Details other systems may rely on:

- Drivers hold their lane with the path's own curvature plus feedback on offset and course (`RoadDriver.steer`), not by aiming at a point ahead. `Pilot.aim` remains for turning round and for police closing in.
- Levels are kept apart: things on a bridge (more than 1.8 m above the terrain) and things below it ignore each other, and a vehicle shoved off its route re-joins a road on its own level. Bridge edges are read live, so ground may rewrite `edge.y`, `pts` and `cum` when it loads.
- `ai.signal(node, edge)` depends only on the node, the edge and `g.net.now()`, so clients agree. It returns `'green'` for nodes without a signal.
- The AI steers only through `vehicle.controls` and `character.move/face/play/knock` plus `characters.board/alight`. The steering learns how much curvature full lock gives per vehicle type and speed, so new vehicle physics should not need retuning.
- Vehicles we create have `data.ai` = `traffic`, `parked` or `police`; people have `data.ai` = `ped`, `driver` or `cop`. A vehicle with role `mission` is never recycled and never counts as stolen.
- `driveTo` works on any vehicle, with or without an occupant. It parks and calls `onArrive` once. With a function as target it keeps following and calls `onArrive` each time it catches up. It never gives up: a car that gets nowhere backs out, passes what is in the way, and then plans around it. In a courtyard or behind a building it searches a grid for a road it can really reach (`traffic/offroad.ts`). Closed in on all sides, it stands still and looks again every 12 seconds, so a caller can notice and move it. A mission may still take the wheel at any time with `stop()`.
- `walkTo` plans around a passage that turns out to be closed. After three failures without getting closer, the person stands still and the task ends without calling `onArrive`.
- `clearArea` removes traffic, parked vehicles and pedestrians, and officers only when the player is not wanted. Set `g.ai.enabled = false` first if the area must stay empty.

## Wanted system

- Heat needs a witness. An officer with a view counts at once. A bystander or driver with a view phones it in, which takes 2 to 3 seconds; knocking or scaring the caller stops the call. Hitting or ramming an officer always counts.
- Crimes are detected here from events (`knocked`, `hurt`, `gadgetHit`, `vehicleEnter`, `impact`, `vehicleWrecked`, `propHit`) and from how the player drives. Other systems may still call `g.wanted.report()`; the same crime reported twice within a moment counts once.
- Stars: 1 bike officers, 2 golf carts, 3 cruisers, 4 more cruisers and a roadblock, 5 the lot.
- Officers know only what they have seen. Out of sight for 2 to 4.5 seconds turns the pursuit into a search around the last sighting, then the search goes cold after 11 to 40 seconds unseen. That clock runs at 40 % speed until an officer has actually looked at the last known position. Changing vehicle, colour or going on foot unseen cuts the range at which officers recognise the player to 30 %.
- Going indoors (`g.interiors.current`) counts as hiding.
- After `busted` crimes are ignored for 8 seconds. `respawn` and `wasted` clear everything.

## Multiplayer

- Numbers are topped up against everybody's entities near the player, and nothing with `remote === true` is ever steered. When an entity stops being remote it is adopted; when one of ours becomes remote it is let go.
- Parked vehicles use the net id `park:<slot>`, identical on every client. If a vehicle with that id already exists the slot counts as filled.
- Heat, stars and officers belong to each client's own player.

## Tuning

All numbers are in `src/ai/config.ts`: `TRAFFIC` (counts, distances, density per road class, patience), `SIGNALS`, `PEDS`, `CRIME_HEAT`, `WANTED` (star thresholds, sight, evade and bust times), `DISPATCH` (units per star), `POLICE` (speeds, distances). Hour and zone curves are in `src/ai/zones.ts`. Driver temper is `CALM` and `HURRIED` in `traffic/driver.ts`. `g.ai.density` and the quality setting scale the counts.

## Measured

Headless in a cloud container, baseline systems unless noted.

| What | Result |
| --- | --- |
| AI cost with 50 vehicles, 120 people and a five-star response | median 0.3 ms, 95th percentile about 0.6 ms, worst frame about 7 ms (first spawns in a new place) |
| Loading | about 0.35 s to prepare the road network, measured while other tests were running |
| Lane keeping, 95th percentile distance from the lane centre | 0.2 to 0.35 m with the baseline vehicles, 0.25 to 0.41 m with the physics from the vehicles branch |
| Idle player caught | about 15 to 25 s after the stars appear |
| Player moved out of reach in one jump | cleared after about 13 s at one star, 60 s at three, 105 s at five |

Lane figures leave out cars that are deliberately going round something. The vehicles branch and the ground branch were merged locally for that check only; nothing from them is on this branch.

## Known gaps

- Pursuit balance is untested by a human. The numbers were set with an idle player, a hidden player and a stand-in driver that is worse than a person.
- El Camino Real is the slowest place: queues form behind people on the long crossings and clear again after a light or two.
- Signals follow a generic two-phase plan per junction, without protected left turns or detection of waiting cars.
- The I-280 main carriageways carry no traffic. They run off the map, and traffic only uses roads it can drive on forever. Alpine Road beside them does.
- Trains, buses with stops, and dogs do not exist. Shuttles drive like large cars.
- People use paths, sidewalks and crossings. They do not enter buildings.
- `walkTo` from the inner Quad cannot succeed while the Quad is a generic building with solid walls. The person tries other exits, then stops. `ai.tasks.test.ts`, "walkTo gets there", fails in the merged game for that reason until the detailed Quad with open arches is in.
- A car put down in a courtyard that is closed on all sides stays there. Nothing teleports it; missions have their own fallback for that.
- Looking for a way out of a courtyard takes up to a few seconds of game time, during which the car stands still. It costs about 2 ms per decision, twelve times a second, for one car at a time.
- Boxing in needs room. On narrow campus paths cruisers stay behind and officers go on foot.

## Not verified

- Anything visual or audible: poses, animation blending, sirens, how a crowd reads from the player's camera.
- Frame rate in a browser.
- Real multiplayer. Remote entities were simulated in one process.
- The real underpasses, first hand. The session that merges the branches reports that on the corrected terrain traffic uses both levels at Palm Drive / El Camino Real and at Alma Street / Embarcadero Road without jams.
- The characters, player and missions systems from the other branches. Boarding that takes several seconds is handled, but was only tested with the instant baseline.

## For the visual pass

- Actions used: `phone`, `talk`, `laugh`, `sit`, `drink`, `idleLook`, `yell`, `point`, `scared`. `sit` is played at the bench position from the map, so a seat offset may be needed.
- Officers use looks tagged `cop`.
- `data.ai` tells traffic, parked and police vehicles apart, for lights and drivers.

## Contract additions

None. No shared file was changed.
