# player and gadgets

`src/player/` installs `g.player` and `g.interact`; `src/gadgets/` installs `g.gadgets`. All models are made in code.

## Player: what exists

| Area | Files in `src/player/` | Summary |
|---|---|---|
| Numbers | `tune.ts` | Every speed, distance and time worth turning |
| Walking | `walk.ts`, `climb.ts` | Acceleration, wide turns at a sprint, a planted foot on reversal, stamina, jump buffer, fall damage; vault to 1.15 m, climb to 2.05 m |
| Empty hands | `gestures.ts` | Wave, high five, knock on doors. Offers the best thing in reach as a prompt with priority -1; the use button does the same. |
| Vehicles | `board.ts`, `drive.ts` | Tap for the driver's seat, hold .36 s for a passenger seat, brakes to a stop before getting out, bails out above 7.5 m/s |
| Camera | `rig.ts`, `collide.ts`, `film.ts` | Near, far, first person, bonnet, film cameras, scripted shots that blend, look-back, trauma shake. A sphere sweep and side feelers keep it out of walls. |
| Aim | `aim.ts` | A round reticle and what lies under it. Nothing leans towards people, on any device. |
| Prompts | `prompts.ts` | Highest `priority` first, then nearest and most in front |
| Places | `spawn.ts` | Free spot next to the wanted one, waits for `g.ground.ready`, returns to the last safe place after falling out of the world |

While `g.player.locked`, a vehicle brakes only if it is still rolling forward and then holds the handbrake, so it never reverses.

First person shows the real body. The eye sits just in front of the head joint (`CAM.eye`).

## Gadgets: what exists

The rules are in `docs/PLAY.md`. Gadgets make people wet, sticky, slippery or startled. Nothing here calls `knock()` or `hurt()`, and `tests/player.gadgets.test.ts` checks that.

| Files in `src/gadgets/` | Summary |
|---|---|
| `defs.ts` | Eleven gadgets: names, prices, refills, flight; `REACT` (pushes, slides, cars) and `CARRY` |
| `shots.ts` | Things in the air, swept through physics in the fixed step; shirts that stay on heads, cars and walls |
| `react.ts` | What happens to people, vehicles and surfaces |
| `carry.ts` | Pick up, carry, throw, tidy into a bin, play catch |
| `loose.ts` | Balls on lawns and litter on paths, always in the same places, at most 26 near the player |
| `peels.ts`, `grapple.ts` | Banana peels, plunger line |
| `hands.ts` | The object in the right hand, also for other players |
| `build.ts`, `models.ts` | The models. Launchers use the toy colours at the top of `models.ts`, never black, grey or metal |

- **A hit:** startled at once, a push that ends within a third of a metre, then cross or amused. A slip slides up to .7 m. A push never goes into a wall or off a ledge.
- **Trouble:** hitting people still reports `gadgetPed` or `hitCop`. It pays nothing.
- **Friends:** each machine moves the people it simulates. A friend's splash wets you on your own screen.
- **Quiet places:** `g.gadgets.current` reads `fists` inside `isQuiet`, whatever is carried is put down, and things in the air end at the edge. The chosen gadget comes back afterwards.
- **Goodwill calls made here:** high five +1 (every 20 s at most), litter in a bin +1, or +2 from more than 4 m, a game of catch +1. Everything else can be heard through `gadgetHit`.

A new save starts with empty hands, ten water balloons and a frisbee. Ownership and refills are saved under `gadgets`.

## Additions to the contract

- `src/player/contract.ts`: `aim`, `view`, `square()`, `kick()`, `crouched`, `climbing`; on `g.gadgets`: `within()`, `carrying`, `putDown()`.
- `src/gadgets/contract.ts`: `g.gadgets.loose.add(kind, x, z)` puts down a ball or a piece of litter. `gone` turns true once it is tidied away.
- Lifting a prop uses `g.props.phys.release()`, which the props system exposes but `PropsApi` does not list. Without it, only loose things can be picked up.
- `c.data.climb = { kind, t }` while climbing and `c.data.held = id` while something is in the hand. The animator could use them for a climbing pose and closed fingers.
- `v.data.blinded`: game time until which the windscreen is covered. AI drivers weave until then; the traffic system could also make them stop.

## Gaps
- The character renderer ignores `object.visible`, so the body stays in the picture when a wall pushes the camera closer than .62 m, and in the bonnet view of bicycles and scooters.
- Fingers do not close around things yet, and there is no climbing pose; see the two hints above.
- Other players see the plunger line in the hand but not the rope, and do not see carried or thrown props, balls and litter.
- The plunger line (as a grappling hook, before its new model) was tried in the browser on two roofs (rise of 17 m and 16 m). A shot at a thin palm trunk missed, and on the church roof the feet sink slightly into the tiles.
- Rumble was only checked through the calls, not on a real controller.
- Swimming was tested headless with made-up water, not reviewed in the lake.

## Tests

`tests/player.move.test.ts`, `player.board.test.ts`, `player.camera.test.ts`, `player.gadgets.test.ts`.
