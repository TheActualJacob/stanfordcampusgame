# UI notes

Everything in `UiApi` is implemented in `src/ui/`, including `open(screen, onClose)` for the landing page. No shared source file was changed. No contract additions are needed.

**After merging, restart `npm run dev`.** A dev server that was already running when the first `.tsx` file appears answers 504 for a Preact module until it restarts. A cold start and the production build are fine.

## What exists

- HUD: arch radar (health up the left side, stamina up the right), cash, stars, timers, notes, objective, prompts, tips, speedometer, gadget, street and zone names, damage arcs, player list, chat, name tags.
- Full map: pan, zoom, legend filters, place search, waypoint with a road or footpath route.
- Phone: contacts, messages, jobs, deliveries, map, camera, radio, garage, friends, stats, settings, plus any `ui.phoneApp`.
- Menus: pause, settings, controls, credits, lobby, shop list, choices, cards, fades, letterbox, photo mode.
- Keyboard, mouse, gamepad and touch. Touch writes to `input.virtual` and `input.press` only.
- Layout from 320 px phones to 4K, with safe areas and text up to 160 per cent.

## How other systems should call it

- **Prompts.** `ui.help('E: Order a latte')` with no time is a live prompt: call it every frame, and pass `null` to clear. On touch the prompt is a button that presses that key's action.
- **Tips.** Any other text, or any call with a time, is a tip. Write keys as `[Shift]` or `[F]`: they become key caps, gamepad buttons, or touch icons. A mission tip survives the player system clearing its prompt every frame.
- **Notes.** `ui.notify(text, { title })` with a title is also kept as a phone message from that sender. Leave the title out for passing notices.
- **Blips.** The icon name decides the legend group and shape. Names containing `mission`, `delivery`, `race`, `shop`, `home`, `garage`, `police`, `player`, `objective` or `activity` all land where you expect; anything else is a "place". The rules are in `logic/blips.ts`.
- **Routes.** The newest visible blip with `route: true` gets the red route. The player's own waypoint is gold and clears on arrival (24 m driving, 12 m walking).
- **Choices.** `ui.choice` cannot be dismissed. It always resolves with an index.
- **Menus.** `ui.menu` stays open after an item is used. Call `close()` or `refresh()` yourself.
- **Cards.** If nobody calls `ui.big` within half a second of `busted`, `wasted` or `missionEnd`, a plain card appears.
- **Phone apps.** An app whose id matches a built-in one (`contacts`, `messages`, `jobs`, `deliveries`, `map`, `camera`, `radio`, `garage`, `multiplayer`, `stats`, `settings`) replaces it.
- **Garage.** It lists `economy.owned` ids equal to a vehicle spec id, with or without a `vehicle:`, `car:` or `veh:` prefix.
- **Sounds.** Played through `audio.play(id, { bus: 'ui' })`: `ui_move`, `ui_ok`, `ui_back`, `ui_open`, `ui_notify`, `ui_waypoint`, `ui_shutter`, `card_pass`, `card_fail`, `card_busted`, `card_wasted`, `card_info`.
- **Photos.** Each one adds 1 to the `photos` stat.

`logic/layers.ts` is the only code that should touch pointer lock, `input.blocked`, `player.lock('ui')` or menu pausing.

## Landing page

While `landing` has no `init`, `start`, `update` or `late` hook, the UI moves `menu` to `playing` by itself, and opens the lobby for a `?join=` link. Once `landing` has any of those hooks it must call `g.setState('playing')` itself, and read `?join=` if it wants that. No HUD shows before `playing`. Quit saves and reloads the page.

## Tuning

| What | Where |
| --- | --- |
| Colours, fonts | `src/core/theme.css` |
| Radar size | `layout()` in `shell.ts` |
| Radar zoom with speed | `radarScale` in `logic/radar.ts` |
| Map colours and road widths | `map/style.ts` |
| Tile size, levels, cache | `map/tiles.ts` |
| Touch button positions | `--x` and `--y` in `styles/touch.css` |
| What gives way when the screen is crowded | `hud/crowd.ts` |
| Blip palettes | `PALETTES` in `logic/blips.ts` (a test keeps them apart) |

Save keys: `settings`, `ui.messages`, `ui.mapHidden`. `?touch=1` forces the touch layout on a computer.

## Checked

- 58 Node tests in `tests/ui-logic.test.ts` and `tests/ui-system.test.ts`; the full suite, typecheck and production build pass.
- Scripted play in headless Chromium: 65 checks across gamepad, touch and mouse with keyboard, covering playing, pause, map, phone, settings, choices and back.
- Screenshots looked at for the screens at 360x740, 740x360 and 1280x720, and for the main ones at 320x568, 768x1024, 3840x2160 and 160 per cent text.
- UI cost was mostly 0.3 to 0.9 ms a frame with software rendering. It averages 1 to 2 ms in the first seconds while map tiles build, with single frames of 20 to 90 ms on that machine.

## Not verified

- Real GPUs, real phones (iOS Safari, notches, the on-screen keyboard) and a real gamepad. The gamepad was a mock and touch was simulated.
- Pointer lock with a person at the mouse. Headless Chromium only covers part of it.
- Real multiplayer, audio, missions and shops. The UI was run against placeholders and made-up data.
- A screen reader. Labels and roles are there, but nobody has listened to them.

## Known gaps

- Keys cannot be rebound: `KEYS` is a constant in `core/input.ts`.
- Some quality and shadow changes need a reload. The settings page says so.
- Emotes, headlights and siren have no touch button.
- On a phone, in-game text stops growing at 140 per cent (120 in landscape) so it does not cover the game. Menus use the full size.

## For other systems

- Player: ignore the gamepad look stick while `player.locked`, or the camera turns behind an open phone.
- Visual pass: `env.setGrade('phone')` is set while the phone is open.
