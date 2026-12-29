# Feel

Getting in and out of vehicles, small vehicles, and how people behave around the player. This work crosses system borders; the lists below help when branches are merged.

## Getting in and out

- `src/characters/boarding.ts` picks the way in (door, side, path round the bodywork), walks it, opens the door and climbs. The climb starts from the exact spot and heading of the person (`c.door`, `c.turn`), so nothing jumps.
- `src/characters/anim/seat.ts`: `climbIn` is the climb, played backwards for getting out. `measure` is every seated and riding pose. `Ride` remembers a foot on the ground, a push and a squat.
- `src/characters/contract.ts` adds `g.characters.reach(c, v, seat)` (null: no door can be reached) and `g.characters.quit(c)` (change of mind).
- `src/player/board.ts` chooses the vehicle, writes the prompt and handles cancelling.
- `src/player/hire.ts` turns a prop scooter or bike into a real vehicle when somebody takes it. `g.props.phys` has `around`, `take` and `give` for that. The net message `hire` removes it from the stand of friends nearby.

## Edits in src/ai and the vehicle physics

| File | Change |
|---|---|
| `ai/traffic/driver.ts` | Drivers wait while `v.data.hail` is in the future: somebody is at their door |
| `ai/police/crimes.ts` | Taking a parked scooter, e-bike or board is no theft; a bicycle counts half |
| `vehicles/index.ts` | `swing()` leaves doors alone that a person has just used (`doorAt`) |
| `vehicles/vehicle.ts` | `doorAt`, `riseFrom()`, and `standUp()` is drawn as a swing upright (`lift`) |
| `vehicles/contract.ts` | `standUp`, `riseFrom` |
| `vehicles/recovery.ts` | `STAND`: parked two-wheelers lean on their side stand |
| `vehicles/cycle.ts` | Lean while standing still; less drive on steep banks (`steep`), because take-off is quicker now |
| `vehicles/tuning.ts` | `sprint` of bicycle, e-bike, scooter and skateboard |

The skateboard's `sprint` of 2.82 s is a narrow choice: below about 2.8 the 4 m drop in `vehicles.terrain.test.ts` stops it dead at one spot on a terrain grid line, above about 2.85 the sprint test fails. The cause of the first is not found.

## Tests

`tests/feel.boarding.test.ts`, `tests/feel.hire.test.ts`. They play the climb for real (`bodies=1`).
