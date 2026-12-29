# vehicles

Replaces the baseline and installs `g.vehicles`. All 18 spec ids, prices, masses, sizes and spawn weights are the baseline's.

## What exists

| Area | Files in `src/vehicles/` | Summary |
|---|---|---|
| Handling numbers | `tuning.ts` | One row per vehicle; engine power, drag, springs and inertia are derived from it |
| Four wheels | `car.ts`, `wheels.ts`, `tyres.ts`, `drivetrain.ts` | Own raycast suspension, weight transfer, slip curves, combined braking and cornering, surface and rain grip, gears, traction, ABS and stability aids, handbrake slides, air control |
| Bikes, scooters, boards | `cycle.ts` | Lean model, pedal strokes, hops, wheelies, falling over |
| Damage | `damage.ts`, `crash.ts` | Health from the velocity change of each crash, part states, smoke, 9 s of fire, wreck. Worn vehicles are slower and pull to one side. |
| People | `people.ts` | Knockdowns and injuries by overlap. Vehicles pass through people and lose only a little speed. |
| Behaviour | `vehicle.ts`, `lights.ts`, `upgrades.ts`, `recovery.ts`, `score.ts`, `effects.ts` | Pedals and parking, lamps, alarm, upgrades, getting unstuck, airtime, drift and near miss events, marks and smoke |
| Multiplayer | `remote.ts` | Follows snapshots, blends errors out, coasts to a stop when they end |
| Looks | `model.ts` | Placeholder meshes behind the `VehicleModel` interface |

The suspension is custom instead of Rapier's vehicle controller. It holds vehicles still on slopes without creeping and gives each wheel its own surface.

## Measured

Headless, dry asphalt, speeds in m/s (26.8 m/s = 60 mph).

| id | sprint target | sprint | top speed in spec | top speed | stop | cornering, g | roll or lean |
|---|---|---|---|---|---|---|---|
| sedan | 26.8 m/s in 8.2 s | 8.5 s | 48 | 47.2 | 38 m from 27 | 1.00 | 3° |
| compact | 26.8 m/s in 9.2 s | 9.5 s | 42 | 41.6 | 38 m from 27 | 0.98 | 3° |
| ev | 26.8 m/s in 4.4 s | 4.4 s | 62 | 61.0 | 36 m from 27 | 1.08 | 2° |
| suv | 26.8 m/s in 8.6 s | 8.7 s | 46 | 45.2 | 39 m from 27 | 0.96 | 5° |
| pickup | 26.8 m/s in 8.3 s | 8.9 s | 45 | 44.5 | 39 m from 27 | 0.85 | 4° |
| sports | 26.8 m/s in 4.1 s | 4.5 s | 78 | 72.7 | 32 m from 27 | 1.17 | 1° |
| van | 26.8 m/s in 12.5 s | 12.6 s | 38 | 37.6 | 42 m from 27 | 0.89 | 5° |
| icecream | 22 m/s in 13.5 s | 14.0 s | 30 | 30.1 | 39 m from 26 | 0.81 | 9° |
| shuttle | 20 m/s in 16.5 s | 17.1 s | 27 | 27.1 | 33 m from 23 | 0.72 | 7° |
| firetruck | 26.8 m/s in 20 s | 20.9 s | 34 | 33.8 | 43 m from 27 | 0.81 | 5° |
| cruiser | 26.8 m/s in 5.4 s | 5.4 s | 60 | 57.9 | 35 m from 27 | 1.11 | 2° |
| golfcart | 10 m/s in 5 s | 5.0 s | 13 | 13.1 | 8 m from 11 | 0.47 | 26° |
| utility | 10 m/s in 4.4 s | 4.4 s | 14 | 14.1 | 9 m from 12 | 0.83 | 9° |
| bicycle | 8 m/s in 5.2 s | 5.1 s | 11 | 11.1 | 7 m from 9 | 0.62 | 32° |
| ebike | 11 m/s in 5.2 s | 5.2 s | 16 | 16.2 | 14 m from 14 | 0.67 | 34° |
| scooter | 8 m/s in 4 s | 3.9 s | 11 | 11.1 | 7 m from 9 | 0.61 | 16° |
| skateboard | 6 m/s in 4.2 s | 3.5 s | 9 | 9.1 | 6 m from 8 | 0.62 | 12° |
| motorcycle | 26.8 m/s in 3.9 s | 3.7 s | 58 | 56.6 | 36 m from 27 | 0.94 | 43° |

The sports car was still gaining speed when the 1.3 km test strip ended.

- **Load:** 60 mixed vehicles driving near the Main Quad take about 1.0 ms per step including Rapier, in a cloud container. 60 parked ones take 0.03 ms.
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
| Bikes and boards | `lean`, `flick`, `tight`, `hop`, `wheelie`, `throwAt` |
| Crash resistance | `tough` |

Elsewhere: surface grip in `tyres.ts` (`SURFACES`), crash cost in `damage.ts` (`impactDamage`), upgrade steps in `upgrades.ts` (`STEP`), stunt thresholds in `score.ts`, pedal curve and detail distances in `vehicle.ts` (`pedal`, `MID`, `FAR`).

## Additions to the contract

`contract.ts` adds optional members to `Vehicle` by module augmentation, so `src/core` is untouched: `parts`, `lights`, `wheels`, `indicator`, `fallen`, `lean`, `steerAngle`, `steerLimit`, `wheelbase`, `boostCharge`, `stride`, `removed`, `airTime`, `alarm`, `upgrade()`, `setDoor()`. Upgrades also work by writing `v.upgraded.engine = 2`.

`VehicleNetState.f` bits: 0 siren, 1 horn, 2-3 headlights (auto, on, off), 4 handbrake, 5 boost, 6-7 indicator (auto, left, right, hazard).

## For the other systems

**ai**
- To follow a path of curvature `k`: `steer = atan(wheelbase * k) / steerLimit`.
- Cars brake at about 1 g, against almost 2 g in the baseline. Trucks and carts need more room.
- Brake held for 0.2 s after stopping becomes reverse. Wait with the handbrake.
- When a driver leaves the seat, the controls reset once. Driving on without a body works.
- **One ai test fails with this system:** `ai.soak-quad`, lane keeping, 1.05 m against a limit of 1.0 m. This comes from a local trial merge of all open branches. Faster steering made no difference. The pure-pursuit look-ahead in `driver.ts` (about 6 m at 5 m/s) cuts tight corners, so a shorter one there should help; I have not tried it.

**player**
- `keys.ts` handles lights (H), siren (B) and recover (R) for the driver. Lights and siren stay untouched if another system changes them in the same frame.
- Bicycles hop on a handbrake tap, boards on hold and release. Motorcycles wheelie on boost, bicycles on boost plus handbrake.
- Boarding a fallen bike stands it up.

**net**
- A remote vehicle is kinematic: a local car bounces off it, and it moves only when its owner's next snapshot says so.

**audio, fx**
- `impact.strength` is a velocity change in m/s. Hits on people have `b.kind === 'character'`.

## For the visual pass

- Replace `buildModel` in `model.ts`; nothing else touches meshes. Models face +X, right is +Z, origin on the ground.
- `update` receives the wheels (travel, steer, roll), lamp states with blinking applied, and part damage. `parts.version` changes only when something visible did.
- `beam.ts` holds the one real headlight, for the player's vehicle. Its brightness is a guess.
- The shuttle has no door mesh yet. Its boarding point is `DOOR_X` in `specs.ts`.

## Not verified

- **Feel.** The numbers match their targets, but nobody has driven this with a keyboard or gamepad at 60 fps. Expect to adjust `turnIn`, `counter` and `bite` first.
- **Looks.** Lamps, dents, smoke, skid marks and doors were checked as state, not by eye.
- **Real network.** Tested with simulated delay and loss only.
- **Speed on a Mac.** All timings come from a cloud container.

## Known gaps

- Panels dent but do not come off.
- Vehicles do not float or sink. Deep water slows them and ruins the engine.
- Scooters fall at kerbs of about 25 cm, and boards have to hop them.
