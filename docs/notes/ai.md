# ai notes

`src/ai/` installs `g.ai` and `g.wanted`. Everything below runs headless in `tests/ai.*.test.ts` against the baseline vehicles, characters and player. Nothing here has been seen on a screen.

## What exists

| Part | Files | What it does |
| --- | --- | --- |
| Road network | `road/` | Lane-level graph over the baked map: lane offsets, legal turns, streets that lead nowhere or run through buildings removed, junction clusters with signal plans, A* router (about 0.2 ms a route) |
| Driver | `traffic/driver.ts`, `traffic/pilot.ts` | One `RoadDriver` for traffic, cyclists, police and missions: car following (IDM), corner speeds, lights, stop signs, right of way, crossings, going round obstacles, backing out, pulling over for sirens |
| Traffic | `traffic/traffic.ts`, `traffic/car.ts` | Population by road class and hour, spawning out of view, driver moods: honk, stop after a crash, get out and complain, come back, flee |
| Between classes | `traffic/classes.ts` | The stream of bicycles at the change of classes |
| Parked vehicles | `traffic/parking.ts` | Deterministic slots along wide residential streets, parking aisles, mapped stalls and bike racks |
| People | `peds/` | Paths, crossings and lights, benches, cafes and plazas, chatting, phones, flee, watch, film, complain, phone campus safety, tour groups |
| Getting out of the way | `peds/evade.ts` | Predicts every moving vehicle and moves people clear of all of them; pushes aside whoever is reached anyway |
| Manners | `manners.ts` | Goodwill for stopping at crossings, less for scaring or touching people |
| Wanted | `police/wanted.ts`, `police/crimes.ts` | Heat, stars, witnesses, pursuit, search, cleared, bust |
| Hiding | `police/hiding.ts` | Bench, tour group, shuttle, crowd, new clothes |
| Pursuit | `police/dispatch.ts`, `police/unit.ts` | Units per star, routing plus direct pursuit, boxing in, roadblocks, officers on foot, standing down |
| Footpaths through walls | `road/passages.ts` | Finds out which mapped footpaths are really open, and ways round piers |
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

- Streets named in `MALLS` (`road/graph.ts`, only "Lasuen Mall") are for walking and cycling, although the map has them as residential streets. Ambient cars never use them, no slots for parked cars are made there, calm mission drivers go round if there is another way, hurried ones do not, and both stop in the next street if one is within 42 m, and pursuing officers may follow the player onto them. The bicycles between classes prefer them, and now and then there is a campus cart.
- The player may drive there. It is no crime, but people jump sooner (`EVADE.leadMall`), a scare costs one and a half times as much goodwill, and every few seconds somebody nearby says what they think (`GOODWILL.toldOff`). Carts and two-wheelers are welcome.
- Cars stand along the outer kerb of the ring around the Oval: `RING` finds it by name, class and place. 65 % of the slots are taken by day and 12 % at night, at most 40 cars (`TRAFFIC.ring`). They cost about 0.2 ms a frame in all systems together. Driving cars keep 0.8 m to the inside.
- For gameplay: the spots for cars at White Plaza (44, 286) and Green Library (87, 65) are on the Mall (`tests/ai.mall.test.ts` prints them). The golf-cart taxi and the soup mission use carts there, which is fine. The food truck has White Plaza in its list and would stand on the Mall. Scripted drivers in `gameplay/engine/driver.ts` and the line on the radar use `map.findPath`, which knows nothing of the Mall.

## Footpaths through walls

Mapped footpaths sometimes cross real walls, because footprints are simplified and doors and arcades are drawn as plain lines. `ctx.passages` looks along a path with the physics engine and remembers the result.

- A ball the size of a person is swept along three lines: the middle and 0.75 m to each side. A path is closed only where all three are blocked. Kerbs and low walls above 0.44 m count, stairs do not, ledges do, in both directions.
- Something short in the way, such as the corner piers of Memorial Court, gets a way round it, up to 3 m to the side. People walk exactly that line.
- A path counts as open for good only if `g.buildings.ready` said that the colliders around it were loaded. Without `ready` (baseline buildings) it is looked at again after 8 seconds. Until then it is unknown and treated as open.
- Paths within 170 m of the player are looked at in advance, one per frame, nearest first. In a new place that takes 3 to 5 seconds.
- `passages.route` finds a way without walls. `walkTo`, tour groups, officers on foot and everybody who walks about use it. Walkers go on checking their way as they get closer and change it on the move. If there is no way at all, `walkTo` goes as near as the paths lead and then ends without `onArrive`.
- `graph.blocked(edge)` now also says so for paths found to be closed, so spawning and benches avoid them.

## Nobody gets hurt (docs/PLAY.md)

- Everybody on foot who would be touched by a vehicle within 1.55 s picks a spot that is clear of every moving vehicle, whether a turning one keeps turning or straightens up, with no wall, bench or person in between, and off the road if possible. With time they hop aside with `move()`. Within 0.95 s of contact they may dive instead with `Character.dodge(dir, 'dive')`, or with `move()` while `dodge` is missing. The plan counts on the whole movement: a dive leaps 2.2 m and rolls on to 3.3 m, a step goes 1.45 m (`EVADE.own`). If the characters system changes that, change it here too. This covers pedestrians, officers and mission characters, not players or remote characters. Law-abiding traffic stops by itself, so people react to it only at 0.55 s.
- `gadgetFired` alarms people and drivers nearby, except for discs, frisbees, kites and cameras (`HARMLESS`).
- `dodged` is emitted once per person when it is over, with the vehicle and the smallest gap. People never count as near misses.
- Riders on bicycles, scooters and motorcycles swerve first, and hop off below 1.15 s if they land clear.
- If a vehicle reaches somebody anyway, they are pushed sideways with `knock()` before the vehicles system sees a hit: no damage, up again within two seconds, and the vehicle keeps 70 % of its speed (`slowBy` if it exists).
- Whoever directs a character every frame should stop while `dodge` runs. Our own code asks `ctx.evading(c)`.
- Goodwill goes through `g.economy.addGoodwill(amount, reason)` if it exists, with the reasons `scare` (-0.3 for a step, -1.5 for a dive), `bump` (-6) and `crossing` (+1.5, once per crossing and 25 s). A dive also reports `recklessDriving`, a bump reports `hitPed`. Above 55 goodwill bystanders start to look the other way, up to 80 % of them at 100. Below 50 they are quicker on the phone.
- Officers never knock anybody over and never ram. They follow, draw level with 1.1 m of room, get in front, block the road, and ask the player to stop through `g.ui.subtitle('Campus safety', ...)`. The lines are at the top of `police/dispatch.ts`. Gadget hits slow an officer or their vehicle to 40 % for 4 seconds and raise trouble.
- `g.ai.askOut(vehicle)`: the driver of an ambient car pulls up, gets out, waves and walks off. Resolves false if it is not one of ours.

## Hiding in plain sight

| Cover | How | Officers see |
| --- | --- | --- |
| Bench | Player action `study` anywhere, or `sit` within 2.2 m of a bench | 12 % as far |
| Shuttle | Passenger in a `bus` with a driver | 10 % |
| Tour group | Walking within 4 m of a group | 20 % |
| Crowd | Walking with five or more people within 5.5 m | 40 % |
| Clothes | `setLook` while out of sight | 30 % |

It has to begin out of sight, being spotted spoils it for 8 seconds, and the search goes cold 1.4 times faster meanwhile. `g.ai.cover()` returns the current one for the HUD, or null. Shuttles in traffic stop at the mapped bus stops for 8 seconds, 14 when the player stands there. Tours run from 9 to 18 h outside downtown and never stop at a quiet place.

## Wanted system

- Heat needs a witness. An officer with a view counts at once. A bystander or driver with a view phones it in, which takes 2 to 3 seconds; anything that makes the caller jump stops the call. Hitting or ramming an officer always counts.
- Crimes are detected here from events (`knocked`, `hurt`, `gadgetHit`, `vehicleEnter`, `impact`, `vehicleWrecked`, `propHit`) and from how the player drives. Other systems may still call `g.wanted.report()`; the same crime reported twice within a moment counts once. What friends (`kind` `remote`) do to each other is no crime.
- Stars: 1 bike officers, 2 golf carts, 3 cruisers and a roadblock, 4 more cruisers, 5 the lot.
- Once they have seen the player drive a car, one star brings a cruiser and a bike and two stars two cruisers and a bike (`DISPATCH_CAR`). They go after somebody at 18 m/s at most at one star, 23 at two, 38 from three on.
- Driving straight on is no way out. During a search, drivers and passers-by who see the wanted car do more than 8 m/s on a busy road (up to tertiary) phone in which way it went (`TIPS`), and the player hears that. In residential streets nobody does, nor for a slow car, a different car or a player people like.
- Whoever closes in from behind is never faster than what they can brake away in the room that is left (`POLICE.brake`). Before, a cruiser arriving at 28 m/s touched the car in one of eight runs. Now there is no contact in 24 runs, and 23 of the cars were stopped.
- The chase is meant to be clever, not rough. Every other unit and officer does not follow but makes for a point ahead of the player and waits there, across the path or the lane. When they lose a moving car they hurry to where it should be by now, and new units appear around that spot, not around the last sighting. Units stuck or left behind are replaced by others from ahead. They use a megaphone, say when they lose the player, and grumble when they give up.
- Officers know only what they have seen. Out of sight for 2 to 4.5 seconds turns the pursuit into a search around the last sighting, then the search goes cold after 11 to 40 seconds unseen. That clock runs at 40 % speed until an officer has actually looked at the last known position. Changing vehicle, colour or going on foot unseen cuts the range at which officers recognise the player to 30 %.
- Going indoors (`g.interiors.current`) counts as hiding.
- After `busted` crimes are ignored for 8 seconds. `respawn` and `wasted` clear everything.

## Multiplayer

- Numbers are topped up against everybody's entities near the player, and nothing with `remote === true` is ever steered. When an entity stops being remote it is adopted; when one of ours becomes remote it is let go.
- Parked vehicles use the net id `park:<slot>`, identical on every client. If a vehicle with that id already exists the slot counts as filled.
- Heat, stars and officers belong to each client's own player.

## Tuning

All numbers are in `src/ai/config.ts`: `TRAFFIC` (counts, distances, density per road class, patience), `SIGNALS`, `PEDS`, `CRIME_HEAT`, `WANTED` (star thresholds, sight, evade and bust times), `DISPATCH` (units per star), `POLICE` (speeds, distances), `EVADE`, `GOODWILL`, `HIDING`, `TOURS`, `SHUTTLE`. Hour and zone curves are in `src/ai/zones.ts`. Driver temper is `CALM` and `HURRIED` in `traffic/driver.ts`. `g.ai.density` and the quality setting scale the counts.

## Measured

Headless in a cloud container, baseline systems unless noted.

| What | Result |
| --- | --- |
| AI cost with 50 vehicles, 120 people and a five-star response | median 0.3 ms, 95th percentile about 0.6 ms, worst frame about 7 ms (first spawns in a new place) |
| Loading | about 0.35 s to prepare the road network, measured while other tests were running |
| Lane keeping, 95th percentile distance from the lane centre | 0.2 to 0.35 m with the baseline vehicles, 0.25 to 0.41 m with the physics from the vehicles branch |
| Chase of a stand-in driver, share of the time | in the merged game, four runs at three to five stars: somebody within 25 m 41 to 63 %, somebody ahead 43 to 60 %, stopped after 14 to 26 s. Before heading off, in one traced run, all units were 70 to 260 m away. The stand-in stops politely for a blocked lane, so a person will last longer |
| Footpaths walled off, whole map, integration branch f8d584e | 703 of 22961, 463 of them inside the world border (`tests/ai.passages-map.test.ts`, `PASSAGES=1` lists them all). 3.2 of 653 km of paths are cut off, most of it at the border |
| People sent between random points around the Quad, Memorial Court, engineering quad, museum and Green Library, landmarks loaded | before: 58 of 70 arrived. Now: 181 of 182, and the last one started in a closed yard |
| Check by walking: people sent along paths called open | 348 of 348 got through |
| Looking along one path | median 0.35 ms, worst 9 ms |
| Escondido Mall at the change of classes, merged with integration f8d584e | 24 to 28 riders pass within 25 m in 70 s, 5 or 6 in between. 6 to 28 % of them stand at any moment over nine seeds, 15 % on average, most of them near the crossing at (-84, 118) |
| Stand-in drives straight on at 13 m/s, merged game | before: got away at one and two stars. Now at two stars somebody is within 25 m for 54 to 83 % of the time in four runs on El Camino, and nobody gets away. At one star it varies: 0 to 55 %, one of four got away |
| Stand-in who keeps turning into side streets, about 12 m/s on average, merged game | one star: 3 of 8 got away, 3 still on the run after two minutes. Two stars: 2 of 8 got away. Three stars: caught in all 4. A person has more ways out: other cars, on foot, hiding |
| Idle player caught | 11 to 36 s after the stars appear, over 16 runs |
| Car driven straight at people at 30 mph, on pavements, crossings and in crowds | see `tests/ai.dodge-*.test.ts`: 0 contacts in 106 attempts with the baseline systems. With the finished characters, vehicles, player and social code merged locally: 1 in 226, a cyclist knocked off his bike |
| The same with a driver who keeps steering at them until 4 to 8 m away | 1 contact in 75, measured with the baseline systems before the last improvements |
| Player moved out of reach in one jump | cleared after about 13 s at one star, 60 s at three, 105 s at five |

Lane figures leave out cars that are deliberately going round something. The vehicles branch and the ground branch were merged locally for that check only; nothing from them is on this branch.

## Known gaps

- Pursuit balance is untested by a human. The numbers were set with an idle player, a hidden player and a stand-in driver that is worse than a person.
- El Camino Real is the slowest place: queues form behind people on the long crossings and clear again after a light or two.
- Signals follow a generic two-phase plan per junction, without protected left turns or detection of waiting cars.
- The I-280 main carriageways carry no traffic. They run off the map, and traffic only uses roads it can drive on forever. Alpine Road beside them does.
- Trains, buses with stops, and dogs do not exist. Shuttles drive like large cars.
- People use paths, sidewalks and crossings. They do not enter buildings.
- A car put down in a courtyard that is closed on all sides stays there. Nothing teleports it; missions have their own fallback for that.
- Looking for a way out of a courtyard takes up to a few seconds of game time, during which the car stands still. It costs about 2 ms per decision, twelve times a second, for one car at a time.
- Boxing in needs room. On narrow campus paths cruisers stay behind and officers go on foot.

## Not verified

- Anything visual or audible: poses, animation blending, sirens, how a crowd reads from the player's camera.
- Frame rate in a browser.
- Real multiplayer. Remote entities were simulated in one process.
- Real multiplayer with friends during a change of classes.
- The real underpasses, first hand. The session that merges the branches reports that on the corrected terrain traffic uses both levels at Palm Drive / El Camino Real and at Alma Street / Embarcadero Road without jams.
- The characters, player and missions systems from the other branches. Boarding that takes several seconds is handled, but was only tested with the instant baseline.

## For the visual pass

- Actions used: `phone`, `talk`, `laugh`, `sit`, `drink`, `idleLook`, `point`, `scared`, `wave`, and from docs/PLAY.md `dive`, `annoyed`, `shrug`, `photo`. `sit` is played at the bench position from the map, so a seat offset may be needed.
- Officers use looks tagged `cop`.
- `data.ai` tells traffic, parked and police vehicles apart, for lights and drivers.

## Contract additions

- `src/ai/contract.ts` declares `Character.dodge`, `g.economy.goodwill`, `addGoodwill` and the `dodged` event exactly as `src/core` does on the integration branch, so both compile alone and merged.
- New and optional on `g.ai`: `askOut(vehicle)` and `cover()`.
- `src/core/quiet.ts` is an unchanged copy of the file on the integration branch, needed by the tours.

## Wishes for other systems

- **player**: treat a car with a driver (`data.ai` is `traffic` or `police`) like a mission car when boarding: passenger seat only, never `force`. Until then the driver is still pulled out by `characters.board(..., { force: true })`. Use `askOut` where the player should get the car.
- **player**: a way to sit on a bench with a book (`play('study', { hold: true })`).
- **vehicles**: riders thrown off in a crash (`throwRiders`), people in a crash and people run into by a bicycle still get `hurt()`. `peds/evade.ts` gives the health back to everybody but players, but the event still fires. A scooter hit by a car was once measured at 151 m/s.
- **vehicles**: riderless scooters and bicycles knocked about by a car still brush people at walking pace, about 1 in 15 attempts. They could count as harmless below 3 m/s.
- **vehicles**: `hitPeople` still hurts whoever our push misses. Pushing sideways without damage there as well would close the gap.
- **ui**: show `g.ai.cover()` while the player is wanted.
