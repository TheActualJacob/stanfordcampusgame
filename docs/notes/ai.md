# ai notes

`src/ai/` installs `g.ai` and `g.conduct`. Everything below runs headless in `tests/ai.*.test.ts` against the baseline vehicles, characters and player. Nothing here has been seen on a screen.

## What exists

| Part | Files | What it does |
| --- | --- | --- |
| Road network | `road/` | Lane-level graph over the baked map: lane offsets, legal turns, streets that lead nowhere or run through buildings removed, junction clusters with signal plans, A* router (about 0.2 ms a route) |
| Driver | `traffic/driver.ts`, `traffic/pilot.ts` | One `RoadDriver` for traffic, cyclists and missions: car following (IDM), corner speeds, lights, stop signs, right of way, crossings, going round obstacles, backing out, pulling over for sirens |
| Traffic | `traffic/traffic.ts`, `traffic/car.ts` | Population by road class and hour, spawning out of view, driver moods: honk, stop after a crash, get out and complain, come back, flee |
| Between classes | `traffic/classes.ts` | The stream of bicycles at the change of classes |
| Parked vehicles | `traffic/parking.ts` | Deterministic slots along wide residential streets, parking aisles, mapped stalls and bike racks |
| People | `peds/` | Paths, crossings and lights, benches, cafes and plazas, chatting, phones, flee, watch, film, complain, tour groups |
| Getting out of the way | `peds/evade.ts` | Predicts every moving vehicle and moves people clear of all of them; pushes aside whoever is reached anyway |
| Manners | `manners.ts` | Goodwill for stopping at crossings, less for scaring or touching people |
| Conduct | `conduct.ts` | Notices borrowed cars, speeding, red lights and driving where people walk |
| Footpaths through walls | `road/passages.ts` | Finds out which mapped footpaths are really open, and ways round piers |
| Walls and dead ends | `traffic/feelers.ts`, `traffic/offroad.ts` | Rays for walls ahead and behind, only while off the lane or turning; search for a way back to a road |
| Scripted journeys | `tasks.ts` | `g.ai.driveTo` and `g.ai.walkTo` |

Details other systems may rely on:

- Drivers hold their lane with the path's own curvature plus feedback on offset and course (`RoadDriver.steer`), not by aiming at a point ahead. `Pilot.aim` remains for turning round.
- Levels are kept apart: things on a bridge (more than 1.8 m above the terrain) and things below it ignore each other, and a vehicle shoved off its route re-joins a road on its own level. Bridge edges are read live, so ground may rewrite `edge.y`, `pts` and `cum` when it loads.
- `ai.signal(node, edge)` depends only on the node, the edge and `g.net.now()`, so clients agree. It returns `'green'` for nodes without a signal.
- The AI steers only through `vehicle.controls` and `character.move/face/play/knock` plus `characters.board/alight`. The steering learns how much curvature full lock gives per vehicle type and speed, so new vehicle physics should not need retuning.
- Vehicles we create have `data.ai` = `traffic` or `parked`; people have `data.ai` = `ped` or `driver`. A vehicle with role `mission` is never recycled and never counts as stolen.
- `driveTo` works on any vehicle, with or without an occupant. It parks and calls `onArrive` once. With a function as target it keeps following and calls `onArrive` each time it catches up. It never gives up: a car that gets nowhere backs out, passes what is in the way, and then plans around it. In a courtyard or behind a building it searches a grid for a road it can really reach (`traffic/offroad.ts`). Closed in on all sides, it stands still and looks again every 12 seconds, so a caller can notice and move it. A mission may still take the wheel at any time with `stop()`.
- `walkTo` plans around a passage that turns out to be closed. After three failures without getting closer, the person stands still and the task ends without calling `onArrive`.
- `clearArea` removes traffic, parked vehicles and pedestrians. Set `g.ai.enabled = false` first if the area must stay empty.

## Bicycles between classes

From about ten to nine until ten to five, every full hour, riders stream between the dorms, the Quad, White Plaza, the engineering quad, Hewlett and Green Library. A day takes 48 minutes, so one change lasts about 50 seconds with its swell and its end.

- The ways are worked out once with the router, one every four frames, about 200 in all. Only those that pass within 60 m of the player are used. Toward the evening more of them lead home.
- Groups of one to four set off out of sight. Each group has its own pace (0.78 to 1.45 times the usual), and on malls each rider keeps a line of their own.
- Up to 32 riders replace cars and people on foot, so the totals stay within `TRAFFIC.maxCars + maxBikes` and `PEDS.max`. No new ones come while 13 are within 60 m of the player. One who stands counts for more, so nobody joins a queue.
- Before a rider overtakes, the other half has to stay free for 5 seconds at the speed at which they and whoever comes the other way approach each other, the player included. Who is out there when somebody comes goes back at once behind or beside the other bicycle and keeps rolling. For the player they move to the right early and with more room, and brake if it still gets close. Nobody hops off because of a bicycle any more. `tests/ai.oncoming.test.ts` rides against the stream at 8 m/s, from Wilbur along the first ride of the first mission and on the Mall. No contact on 4,180 m in two runs here and in the merged game. At the exit of the roundabout at (88, 166), where both directions share a corner of the map, a player who does not steer may still meet somebody.
- Riders pass slower ones after a look over the shoulder, keep an arm's length from whoever is beside them, keep right when somebody comes towards them, and weave round people on foot. Whoever stands in the way hears a bell and takes a step aside. The player only hears the bell.
- Bicycles of ours do not push each other in the physics (solver group `0x100`, see `slim` in `traffic/car.ts`). Before, they hooked into one another in a crowd and never came free. They still collide with everything else, and the group is taken off when somebody else takes the bike.
- There is no stream in the inner Quad, where cycling is not possible, nor downtown.
- Fixed on the way: a rider who had fallen off and got on again stood there for ever.

## Lasuen Mall and the Oval

- Streets named in `MALLS` (`road/graph.ts`, only "Lasuen Mall") are for walking and cycling, although the map has them as residential streets. Ambient cars never use them, no slots for parked cars are made there, calm mission drivers go round if there is another way, hurried ones do not, and both stop in the next street if one is within 42 m. The bicycles between classes prefer them, and now and then there is a campus cart.
- The player may drive there. It is no crime, but people jump sooner (`EVADE.leadMall`), a scare costs one and a half times as much goodwill, and every few seconds somebody nearby says what they think (`GOODWILL.toldOff`). Carts and two-wheelers are welcome.
- Cars stand along the outer kerb of the ring around the Oval: `RING` finds it by name, class and place. 65 % of the slots are taken by day and 12 % at night, at most 40 cars (`TRAFFIC.ring`). They cost about 0.2 ms a frame in all systems together. Driving cars keep 0.8 m to the inside.
- For gameplay: the spots for cars at White Plaza (44, 286) and Green Library (87, 65) are on the Mall (`tests/ai.mall.test.ts` prints them). The golf-cart taxi and the soup mission use carts there, which is fine. The food truck has White Plaza in its list and would stand on the Mall. Scripted drivers in `gameplay/engine/driver.ts` and the line on the radar use `map.findPath`, which knows nothing of the Mall.

## Footpaths through walls

Mapped footpaths sometimes cross real walls, because footprints are simplified and doors and arcades are drawn as plain lines. `ctx.passages` looks along a path with the physics engine and remembers the result.

- A ball the size of a person is swept along three lines: the middle and 0.75 m to each side. A path is closed only where all three are blocked. Kerbs and low walls above 0.44 m count, stairs do not, ledges do, in both directions.
- Something short in the way, such as the corner piers of Memorial Court, gets a way round it, up to 3 m to the side. People walk exactly that line.
- A path counts as open for good only if `g.buildings.ready` said that the colliders around it were loaded. Without `ready` (baseline buildings) it is looked at again after 8 seconds. Until then it is unknown and treated as open.
- Paths within 170 m of the player are looked at in advance, one per frame, nearest first. In a new place that takes 3 to 5 seconds.
- `passages.route` finds a way without walls. `walkTo`, tour groups and everybody who walks about use it. Walkers go on checking their way as they get closer and change it on the move. If there is no way at all, `walkTo` goes as near as the paths lead and then ends without `onArrive`.
- `graph.blocked(edge)` now also says so for paths found to be closed, so spawning and benches avoid them.

## Nobody gets hurt (docs/PLAY.md)

- Everybody on foot who would be touched by a vehicle within 1.55 s picks a spot that is clear of every moving vehicle, whether a turning one keeps turning or straightens up, with no wall, bench or person in between, and off the road if possible. With time they hop aside with `move()`. Within 0.95 s of contact they may dive instead with `Character.dodge(dir, 'dive')`, or with `move()` while `dodge` is missing. The plan counts on the whole movement: a dive leaps 2.2 m and rolls on to 3.3 m, a step goes 1.45 m (`EVADE.own`). If the characters system changes that, change it here too. This covers pedestrians, officers and mission characters, not players or remote characters. Law-abiding traffic stops by itself, so people react to it only at 0.55 s.
- `gadgetFired` alarms people and drivers nearby, except for discs, frisbees, kites and cameras (`HARMLESS`).
- `dodged` is emitted once per person when it is over, with the vehicle and the smallest gap. People never count as near misses.
- Riders on bicycles, scooters and motorcycles swerve first, and hop off below 1.15 s if they land clear.
- If a vehicle reaches somebody anyway, they are pushed sideways with `knock()` before the vehicles system sees a hit: no damage, up again within two seconds, and the vehicle keeps 70 % of its speed (`slowBy` if it exists).
- Whoever directs a character every frame should stop while `dodge` runs. Our own code asks `ctx.evading(c)`.
- Goodwill goes through `g.economy.addGoodwill(amount, reason)` if it exists, with the reasons `scare` (-0.3 for a step, -1.5 for a dive), `bump` (-6) and `crossing` (+1.5, once per crossing and 25 s). A dive also reports `recklessDriving`, a bump reports `hitPed`. Above 55 goodwill bystanders start to look the other way, up to 80 % of them at 100. Below 50 they are quicker on the phone.
- `g.ai.askOut(vehicle)`: the driver of an ambient car pulls up, gets out, waves and walks off. Resolves false if it is not one of ours.

## Conduct

Nobody comes after the player. Until January 2027 there was a wanted level with witnesses, officers, roadblocks and hiding places; it is in the git history up to `16b75d5` (`src/ai/police`).

- `conduct.ts` notices four things and sends them as `misdeed`: `stealCar` (a car with a driver, or a parked one; shared scooters, e-bikes and boards are free), `recklessDriving`, `redLight` and `pathDriving`. What each costs in goodwill is in `src/gameplay/economy/goodwill.ts`.
- Others may call `g.conduct.report(what, pos)`. The same thing reported twice within a moment counts once. `g.conduct.immune(seconds)` switches it off for scenes, races and party games.
- Traffic makes way for any vehicle with its siren on (`ctx.hearSirens`), which today is the fire engine.
- Shuttles in traffic stop at the mapped bus stops for 8 seconds, 14 when the player is near.

## Multiplayer

- Numbers are topped up against everybody's entities near the player, and nothing with `remote === true` is ever steered. When an entity stops being remote it is adopted; when one of ours becomes remote it is let go.
- Parked vehicles use the net id `park:<slot>`, identical on every client. If a vehicle with that id already exists the slot counts as filled.

## Tuning

All numbers are in `src/ai/config.ts`: `TRAFFIC` (counts, distances, density per road class, patience), `SIGNALS`, `PEDS`, `EVADE`, `GOODWILL`, `TOURS`, `SHUTTLE`. Hour and zone curves are in `src/ai/zones.ts`. Driver temper is `CALM` and `HURRIED` in `traffic/driver.ts`. `g.ai.density` and the quality setting scale the counts.

## Measured

Headless in a cloud container, baseline systems unless noted.

| What | Result |
| --- | --- |
| AI cost with 50 vehicles, 120 people, measured while officers still came after the player | median 0.3 ms, 95th percentile about 0.6 ms, worst frame about 7 ms (first spawns in a new place) |
| Loading | about 0.35 s to prepare the road network, measured while other tests were running |
| Lane keeping, 95th percentile distance from the lane centre | 0.2 to 0.35 m with the baseline vehicles, 0.25 to 0.41 m with the physics from the vehicles branch |
| Footpaths walled off, whole map, integration branch f8d584e | 703 of 22961, 463 of them inside the world border (`tests/ai.passages-map.test.ts`, `PASSAGES=1` lists them all). 3.2 of 653 km of paths are cut off, most of it at the border |
| People sent between random points around the Quad, Memorial Court, engineering quad, museum and Green Library, landmarks loaded | before: 58 of 70 arrived. Now: 181 of 182, and the last one started in a closed yard |
| Check by walking: people sent along paths called open | 348 of 348 got through |
| Looking along one path | median 0.35 ms, worst 9 ms |
| Escondido Mall at the change of classes, merged with integration f8d584e | 24 to 28 riders pass within 25 m in 70 s, 5 or 6 in between. 6 to 28 % of them stand at any moment over nine seeds, 15 % on average, most of them near the crossing at (-84, 118) |
| Car driven straight at people at 30 mph, on pavements, crossings and in crowds | see `tests/ai.dodge-*.test.ts`: 0 contacts in 106 attempts with the baseline systems. With the finished characters, vehicles, player and social code merged locally: 1 in 226, a cyclist knocked off his bike |
| The same with a driver who keeps steering at them until 4 to 8 m away | 1 contact in 75, measured with the baseline systems before the last improvements |

Lane figures leave out cars that are deliberately going round something. The vehicles branch and the ground branch were merged locally for that check only; nothing from them is on this branch.

## Known gaps

- El Camino Real is the slowest place: queues form behind people on the long crossings and clear again after a light or two.
- Signals follow a generic two-phase plan per junction, without protected left turns or detection of waiting cars.
- The I-280 main carriageways carry no traffic. They run off the map, and traffic only uses roads it can drive on forever. Alpine Road beside them does.
- Trains, buses with stops, and dogs do not exist. Shuttles drive like large cars.
- People use paths, sidewalks and crossings. They do not enter buildings.
- A car put down in a courtyard that is closed on all sides stays there. Nothing teleports it; missions have their own fallback for that.
- Looking for a way out of a courtyard takes up to a few seconds of game time, during which the car stands still. It costs about 2 ms per decision, twelve times a second, for one car at a time.

## Not verified

- Anything visual or audible: poses, animation blending, sirens, how a crowd reads from the player's camera.
- Frame rate in a browser.
- Real multiplayer. Remote entities were simulated in one process.
- Real multiplayer with friends during a change of classes.
- The real underpasses, first hand. The session that merges the branches reports that on the corrected terrain traffic uses both levels at Palm Drive / El Camino Real and at Alma Street / Embarcadero Road without jams.
- The characters, player and missions systems from the other branches. Boarding that takes several seconds is handled, but was only tested with the instant baseline.

## For the visual pass

- Actions used: `phone`, `talk`, `laugh`, `sit`, `drink`, `idleLook`, `point`, `scared`, `wave`, and from docs/PLAY.md `dive`, `annoyed`, `shrug`, `photo`. `sit` is played at the bench position from the map, so a seat offset may be needed.
- `data.ai` tells traffic and parked vehicles apart, for lights and drivers.

## Contract additions

- `src/ai/contract.ts` declares `Character.dodge`, `g.economy.goodwill`, `addGoodwill` and the `dodged` event exactly as `src/core` does on the integration branch, so both compile alone and merged.
- New and optional on `g.ai`: `askOut(vehicle)` and `cover()`.
- `src/core/quiet.ts` is an unchanged copy of the file on the integration branch, needed by the tours.

## Wishes for other systems

- **player**: treat a car with a driver (`data.ai` is `traffic`) like a mission car when boarding: passenger seat only, never `force`. Until then the driver is still pulled out by `characters.board(..., { force: true })`. Use `askOut` where the player should get the car.
- **player**: a way to sit on a bench with a book (`play('study', { hold: true })`).
- **vehicles**: riders thrown off in a crash (`throwRiders`), people in a crash and people run into by a bicycle still get `hurt()`. `peds/evade.ts` gives the health back to everybody but players, but the event still fires. A scooter hit by a car was once measured at 151 m/s.
- **vehicles**: riderless scooters and bicycles knocked about by a car still brush people at walking pace, about 1 in 15 attempts. They could count as harmless below 3 m/s.
- **vehicles**: `hitPeople` still hurts whoever our push misses. Pushing sideways without damage there as well would close the gap.
