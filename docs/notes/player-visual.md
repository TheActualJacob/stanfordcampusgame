# player and gadgets

`src/player/` installs `g.player` and `g.interact`; `src/gadgets/` installs `g.gadgets`. All models are made in code.

## Player: what exists

| Area | Files in `src/player/` | Summary |
|---|---|---|
| Numbers | `tune.ts` | Every speed, distance and time worth turning |
| Walking | `walk.ts`, `climb.ts` | Acceleration, wide turns at a sprint, a planted foot on reversal, stamina, jump buffer, fall damage; vault to 1.15 m, climb to 2.05 m |
| Fists | `melee.ts` | String of three, homes in on the person in front, reports `assault` or `hitCop` |
| Vehicles | `board.ts`, `drive.ts` | Tap for the driver's seat, hold .36 s for a passenger seat, brakes to a stop before getting out, bails out above 7.5 m/s |
| Camera | `rig.ts`, `collide.ts`, `film.ts` | Near, far, first person, bonnet, film cameras, scripted shots that blend, look-back, trauma shake. A sphere sweep and side feelers keep it out of walls. |
| Aim | `aim.ts` | Reticle target, light assist on a mouse and more on a pad |
| Prompts | `prompts.ts` | Highest `priority` first, then nearest and most in front |
| Places | `spawn.ts` | Free spot next to the wanted one, waits for `g.ground.ready`, returns to the last safe place after falling out of the world |

While `g.player.locked`, a vehicle brakes only if it is still rolling forward and then holds the handbrake, so it never reverses.

First person shows the real body. The eye sits just in front of the head joint (`CAM.eye`).

## Gadgets: what exists

| Files in `src/gadgets/` | Summary |
|---|---|
| `defs.ts` | Eleven gadgets: prices, ammunition, flight, reactions (`REACT`) |
| `shots.ts` | Projectiles, swept through physics in the fixed step; shirts that stay on heads, cars and walls |
| `react.ts` | What happens to people, vehicles and surfaces |
| `peels.ts`, `grapple.ts` | Banana peels, grappling hook |
| `hands.ts` | The object in the right hand, also for other players |
| `build.ts`, `models.ts` | The models |

A new save starts with fists, ten water balloons and a frisbee. Ownership and ammunition are saved under `gadgets`.

Shots from other players (`fireRemote`) are drawn and move only vehicles simulated here. The shooter's machine decides what happens to people.

## Additions to the contract

- `src/player/contract.ts`: `aim`, `view`, `square()`, `kick()`, `crouched`, `climbing`.
- `c.data.climb = { kind, t }` while climbing and `c.data.held = id` while something is in the hand. The animator could use them for a climbing pose and closed fingers.
- `v.data.blinded`: game time until which the windscreen is covered. AI drivers weave until then; the traffic system could also make them stop.

## Gaps
- The character renderer ignores `object.visible`, so the body stays in the picture when a wall pushes the camera closer than .62 m, and in the bonnet view of bicycles and scooters.
- Fingers do not close around things yet, and there is no climbing pose; see the two hints above.
- Other players see the grappling hook in the hand but not the rope.
- The grappling hook was tried in the browser on two roofs (rise of 17 m and 16 m). A shot at a thin palm trunk missed, and on the church roof the feet sink slightly into the tiles.
- Rumble was only checked through the calls, not on a real controller.
- Swimming was tested headless with made-up water, not reviewed in the lake.

## Tests

`tests/player.move.test.ts`, `player.board.test.ts`, `player.camera.test.ts`, `player.gadgets.test.ts`.
