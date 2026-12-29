# vehicles

Replaces the baseline and installs `g.vehicles`. All 18 spec ids, prices, masses, sizes and spawn weights are the baseline's.

## What exists

| Area | Files in `src/vehicles/` | Summary |
|---|---|---|
| Handling numbers | `tuning.ts` | One row per vehicle; engine power, drag, springs and inertia are derived from it |
| Four wheels | `car.ts`, `wheels.ts`, `tyres.ts`, `drivetrain.ts` | Own raycast suspension, weight transfer, slip curves, combined braking and cornering, surface and rain grip, gears, traction, ABS and stability aids, handbrake slides, air control |
| Bikes, scooters, boards | `cycle.ts` | Lean model, pedal strokes, hops, wheelies, falling over |
| Damage | `damage.ts`, `crash.ts` | Health from the velocity change of each crash, part states, smoke, 9 s of overheating, then a breakdown. Worn vehicles are slower and pull to one side. |
| Breaking down | `breakdown.ts` | Steam, a wheel that rolls away, coasting to a stop, everyone climbs out. The model opens the bonnet, audio does the noise. |
| People | `people.ts` | Vehicles give way: people go sideways, the vehicle slows or stops, nobody is touched or hurt |
| Cargo | `load` in `specs.ts`, `body.ts` | Solid load areas on pickup, vans, carts and bikes |
| Behaviour | `vehicle.ts`, `lights.ts`, `upgrades.ts`, `recovery.ts`, `score.ts`, `effects.ts` | Pedals and parking, lamps, alarm, upgrades, getting unstuck, airtime, drift and near miss events, marks and smoke |
| Multiplayer | `remote.ts` | Follows snapshots, blends errors out, coasts to a stop when they end |
| Looks | `model.ts`, `models/` | See `vehicles-visual.md` |

The suspension is custom instead of Rapier's vehicle controller. It holds vehicles still on slopes without creeping and gives each wheel its own surface.

## Measured

Headless, dry asphalt, speeds in m/s (26.8 m/s = 60 mph).

| id | sprint target | sprint | top speed in spec | speed after 1.3 km | stop | cornering, g | roll or lean |
|---|---|---|---|---|---|---|---|
| sedan | 26.8 m/s in 8.2 s | 8.4 s | 48 | 45.6 | 37 m from 27 | 1.00 | 3° |
| compact | 26.8 m/s in 9.2 s | 9.4 s | 42 | 40.8 | 37 m from 27 | 0.98 | 3° |
| ev | 26.8 m/s in 4.4 s | 4.3 s | 62 | 59.1 | 36 m from 27 | 1.08 | 2° |
| suv | 26.8 m/s in 8.6 s | 8.7 s | 46 | 43.9 | 39 m from 27 | 0.96 | 5° |
| pickup | 26.8 m/s in 8.3 s | 8.9 s | 45 | 43.6 | 42 m from 27 | 0.85 | 4° |
| sports | 26.8 m/s in 4.1 s | 4.4 s | 78 | 65.1 | 29 m from 27 | 1.17 | 1° |
| van | 26.8 m/s in 12.5 s | 12.5 s | 38 | 37.0 | 42 m from 27 | 0.89 | 5° |
| icecream | 22 m/s in 13.5 s | 13.9 s | 30 | 30.0 | 40 m from 26 | 0.81 | 9° |
| shuttle | 20 m/s in 16.5 s | 16.9 s | 27 | 27.0 | 33 m from 23 | 0.72 | 7° |
| firetruck | 26.8 m/s in 20 s | 20.2 s | 34 | 33.5 | 43 m from 27 | 0.81 | 5° |
| cruiser | 26.8 m/s in 5.4 s | 5.4 s | 60 | 54.0 | 35 m from 27 | 1.11 | 2° |
| golfcart | 10 m/s in 5 s | 4.7 s | 13 | 13.3 | 8 m from 11 | 0.47 | 26° |
| utility | 10 m/s in 4.4 s | 4.2 s | 14 | 14.3 | 10 m from 12 | 0.83 | 9° |
| bicycle | 8 m/s in 3.3 s | 3.1 s | 11 | 11.2 | 6 m from 9 | 0.62 | 32° |
| ebike | 11 m/s in 3.8 s | 3.6 s | 16 | 16.2 | 14 m from 14 | 0.67 | 34° |
| scooter | 8 m/s in 2.5 s | 2.4 s | 11 | 11.2 | 6 m from 9 | 0.61 | 16° |
| skateboard | 6 m/s in 2.82 s | 2.4 s | 9 | 9.6 | 7 m from 8 | 0.62 | 12° |
| motorcycle | 26.8 m/s in 3.9 s | 3.7 s | 58 | 54.6 | 35 m from 27 | 0.94 | 43° |

Fast cars and the motorcycle are still gaining speed after 1.3 km. The strip is real terrain with grades under 2%, so numbers move by a few percent when the map does.

- **Load:** 60 mixed vehicles driving near the Main Quad take about 1.4 ms per step including Rapier, in a cloud container. 60 parked ones take 0.03 ms.
- **Climbing:** from a standstill, scooters get up 50% on asphalt and on grass, bicycles and e-bikes 50% and 40%, all slowly. Skateboards manage 35% and 25%, sedans the same, golf carts 25% on asphalt. Motorcycles climb everything tried.
- **Hard landings:** 45 drops per vehicle from 0.6, 2 and 4 m at various headings. All end on the wheels with their speed kept, except 6 of the shuttle's, which scrape the nose and lose about half of it.
- **People:** 216 passes at 1 to 35 m/s with 7 vehicle types and the real characters, half of them unable to jump. The closest was 0.35 m between the bumper and the middle of a person, at walking pace. A sedan slows from 10 to 8 m/s, from 20 to 16 and from 35 to about 26. Ten minutes of wild driving through crowds of 45 put nobody inside the outline of a moving vehicle and hurt nobody.
- **Soak:** 3 runs of 30 simulated minutes with 6 vehicles each and random inputs, covering all 18 types. No NaN, nothing under the ground, nothing outside the world.

## Tuning

Everything is in `src/vehicles/tuning.ts`: change a row, reload, drive.

| To change | Field |
|---|---|
| Acceleration | `sprint: [m/s, seconds]`; power and drag are solved from this and `topSpeed` |
| Top speed | `topSpeed` in `specs.ts` |
| Overall grip, and grip left in a slide | `grip`, `slide` |
| Tail-happy or safe | `rear` (below 1 slides sooner), `esc`, `tc`, `counter` (automatic opposite lock) |
| Steering speed and bite | `turnIn`, `turnOut`, `bite`, `lock` |
| Float, bounce, body roll | `ride` (Hz), `damp`, `arb`, `flat` (0 rolls fully, 1 not at all) |
| Tippiness | `tip`, `com` |
| Boost push | `boost` (m/s²) |
| Bikes and boards | `lean`, `flick`, `tight`, `hop`, `wheelie`, `throwAt`, `climb` (steepest slope at a crawl) |
| Crash resistance | `tough` |
| Load areas | `load` in `specs.ts` |
| Giving way to people | `ASIDE`, `look`, `HARD` in `people.ts` |
| Timing of a breakdown | `BREAKDOWN` in `breakdown.ts` |

Elsewhere: surface grip in `tyres.ts` (`SURFACES`), crash cost in `damage.ts` (`impactDamage`), upgrade steps in `upgrades.ts` (`STEP`), stunt thresholds in `score.ts`, pedal curve and detail distances in `vehicle.ts` (`pedal`, `MID`, `FAR`).

## Additions to the contract

`contract.ts` adds optional members to `Vehicle` by module augmentation, so `src/core` is untouched: `parts`, `lights`, `wheels`, `indicator`, `fallen`, `lean`, `steerAngle`, `steerLimit`, `wheelbase`, `boostCharge`, `stride`, `removed`, `airTime`, `alarm`, `upgrade()`, `setDoor()`. Upgrades also work by writing `v.upgraded.engine = 2`.

`VehicleNetState.f` bits: 0 siren, 1 horn, 2-3 headlights (auto, on, off), 4 handbrake, 5 boost, 6-7 indicator (auto, left, right, hazard).

## Terrain traps

Four quirks of the physics engine shaped this code. `tests/vehicles.terrain.test.ts` and `tests/vehicles.cargo.test.ts` cover them.

- **Rays miss the terrain along its grid lines**, within about 0.1 mm of each 4 m line. `Contacts.cast` in `wheels.ts` tries again a few millimetres away before it accepts a miss. `Physics.raycast` in core does the same for everybody else.
- **A hull that hits the terrain can catch on the seams between cells** and stop dead. `landing()` in `rigid.ts` stops a fall within the wheel travel that is left, so the hull stays clear. Its limit was too low for a 4 m drop on a skateboard, which stopped dead in 2 of 240 landings; that is what `feel.md` ran into. The board's `sprint` can now be chosen freely.
- **The riding hull of a bike starts above its wheels**, so that it rolls over kerbs. While a bike lies on the ground, a second collider covers the wheels; without it they sank into walls.
- **Continuous collision detection freezes a body at its first contact of a step.** With cargo touching a thin bed wall the vehicle stood still while the cargo flew through. Vehicles with a load area switch it on only when they are fast for their length and something is close ahead.

## For the other systems

**ai**
- To follow a path of curvature `k`: `steer = atan(wheelbase * k) / steerLimit`.
- Cars brake at about 1 g, against almost 2 g in the baseline. Trucks and carts need more room.
- Brake held for 0.2 s after stopping becomes reverse. Wait with the handbrake.
- When a driver leaves the seat, the controls reset once. Driving on without a body works.
- Vehicles stop for people by themselves in the last third of a second. AI should still brake earlier.

**gameplay**
- **Load areas:** `vehicle.spec.load` gives the floor centre, room, wall heights and capacity, in vehicle space. World position of a point: `p.applyQuaternion(v.quat).add(v.pos)`. Put a dynamic body in the group `G.PROP` there and friction does the rest.
- A box or stack of width `w` and height `h` tips over at `w / h` g. Boxes with friction 0.55 start to slide at about 0.57 g. Half brake is about 0.7 g, a gentle stop 0.25 g.
- Cargo in other people's parked cars needs `data.cargo = true`, or it falls through once the player is 75 m away. `teleport`, `flip` and `repair` do not move cargo.
- `tray()` in `engine/load.ts` still guesses where things ride (0.95 m on a pickup, on the roof of a van). `spec.load` has the measured floors.

**player**
- `keys.ts` handles lights (H), siren (B) and recover (R) for the driver. Lights and siren stay untouched if another system changes them in the same frame.
- Bicycles hop on a handbrake tap, boards on hold and release. Motorcycles wheelie on boost, bicycles on boost plus handbrake.
- Boarding a fallen bike stands it up.

**net**
- A remote vehicle is kinematic: a local car bounces off it, and it moves only when its owner's next snapshot says so.

**characters, ai**
- With the ai system running, `ai/peds/evade.ts` moves everybody but the players. About a third of a second before contact the vehicle brakes and calls `dodge(dir, 'step' | 'dive')` as a last chance. It leaves the push to the ai, so a bump costs goodwill and brings trouble. Over 212 drives straight at people: 1 contact and nobody hurt, against 1 contact in 237 and 12 people hurt with the vehicles from before.
- Without ai, and for players, the vehicle does it all: `dodge`, or `knock(velocity, 1.6)` with 2 to 3 m/s sideways and nothing upwards, and `move()` sideways until they are clear. Below 2.4 m/s it is a step or `move()` only.
- The vehicle watches where they really are. If they do not move, it stops in front of them.
- People who walk on their own pass into the side of parked cars, because the cheap walking mode does not test for vehicles. Moving vehicles make them step back.
- `vehicle.sway` is how far a crash throws the people inside, in metres, for seated poses. Nobody reads it yet.

**audio, fx**
- `impact.strength` is a velocity change in m/s. Contact with people has `b.kind === 'character'` and is rare now: only when somebody steps out right in front.
- The horn sticks and the wheel is heard rolling only in some of the breakdowns, because audio decides that by chance. The wheel itself always rolls away, except on skateboards and when there is a wall on both sides.

## For the visual pass

- `buildModel` in `model.ts` is the only door to the meshes, see `vehicles-visual.md`. Models face +X, right is +Z, origin on the ground.
- `update` receives the wheels (travel, steer, roll), lamp states with blinking applied, and part damage. `parts.version` changes only when something visible did.
- `parts.wheels[i].lost` marks the wheel that rolled away. The loose one is a simple mesh from `breakdown.ts`, because the wheels of the real models are baked into the fleet's buffer.
- `load` in `specs.ts` was measured on the models by casting rays into their geometry. If a bed changes, measure again. The utility cart's bed is full of cones and a toolbox that cargo passes through; an empty version would help.
- `beam.ts` holds the one real headlight, for the player's vehicle. Its brightness is a guess.
- The shuttle has no door mesh yet. Its boarding point is `DOOR_X` in `specs.ts`.

## Not verified

- **Feel.** The numbers match their targets, but nobody has driven this with a keyboard or gamepad at 60 fps. Expect to adjust `turnIn`, `counter` and `bite` first.
- **Looks.** Breakdowns and cargo were looked at in a software-rendered browser. How people jump clear and roll off bikes was tested in simulation only.
- **Real network.** Tested with simulated delay and loss only.
- **Speed on a Mac.** All timings come from a cloud container.

## Known gaps

- Panels dent but do not come off.
- Vehicles do not float or sink. Deep water slows them and ruins the engine.
- Scooters fall at kerbs of about 25 cm, and boards have to hop them.
