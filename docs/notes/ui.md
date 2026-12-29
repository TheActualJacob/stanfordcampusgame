# UI notes

Everything in `UiApi` is implemented in `src/ui/`, including `open(screen, onClose)` for the landing page. No shared source file was changed. One optional method is added, `ui.feed`, by module augmentation in `src/ui/api.ts` (the way `net` does it).

**After merging, restart `npm run dev`.** A dev server that was already running when the first `.tsx` file appears answers 504 for a Preact module until it restarts. A cold start and the production build are fine.

## What exists

- HUD: arch radar (cool up the left side, stamina up the right), cash, goodwill, five clipboards for trouble, timers, notes, objective, prompts, tips, speedometer with the flow score, gadget, street and area names, player list, chat, name tags.
- Full map: pan, zoom, legend filters, place search, waypoint with a road or footpath route.
- Phone: contacts, messages, jobs, deliveries, map, camera, radio, garage, friends, stats, settings, plus any `ui.phoneApp`. Album, disc golf, pranks, collections and party games appear once something provides them.
- Settings: every key and mouse button can be changed, and calm mode turns trouble off.
- Menus: pause, settings, controls, credits, lobby, shop list, choices, cards, fades, letterbox, photo mode.
- Keyboard, mouse, gamepad and touch. Touch writes to `input.virtual` and `input.press` only.
- Layout from 320 px phones to 4K, with safe areas and text up to 160 per cent.

## New parts and how to switch them on

Each part stays hidden until its data exists. `ui.feed` takes a reader that is called often, so return an object you already keep, or `null` to hide the part. A reader that throws is reported once and switched off. The exact shapes are in `src/ui/api.ts`.

| Part | Comes from |
| --- | --- |
| Goodwill sun | `g.economy.goodwill`; the little plus or minus comes from the `goodwill` event |
| Flow score over the speedometer | `ui.feed?.('flow', () => ({ score, combo, label }))`; the end of a run from the `flow` event |
| Cargo | `ui.feed?.('cargo', () => ({ name, condition, left, total }))`. A meter whose id ends in `cargo` (gameplay's `gp:cargo`) is used instead when there is one |
| Talking your way out | `ui.choice(...)` for fine, story or service, then `ui.feed?.('talk', () => ({ line, needle, from, to, round, rounds }))`. The player presses interact while the needle is in the gold. You own the rules and the timing |
| Album | The `photo` event files each photo with its score. `ui.feed?.('album', () => ({ subjects }))` adds the list of what is missing. Photos from photo mode go in without a score |
| Disc golf card | `ui.feed?.('golf', ...)` |
| Pranks checklist | `ui.feed?.('pranks', ...)` |
| Collections | `ui.feed?.('collections', ...)` |
| Party games | `ui.feed?.('party', ...)`. Net's golden bike and waypoint race are listed too, while online |

- **Calm mode** is `g.settings.calm`. The UI already clears trouble and asks for immunity while it is on. Chases that a mission starts by itself (`pursuit.ts`) have to read the setting.
- **Words.** `logic/words.ts` turns whole old labels ("Busted", "Fists", "Glitter bomb") into the new ones, and leaves statistics about people being knocked over out of the phone. Sentences from other systems are shown as written. A test scans `src/ui` for the excluded words.
- **Areas.** `logic/areas.ts` names the area at any point: quiet places first, then parks and the golf course from their outlines, then a table of ellipses placed on map features. A `zone` event overrides it.
- **Changed keys.** `remap.ts` turns the pressed key into the one `core/input.ts` listens for, so no other system needs to know. Keep writing the standard key in prompts (`E: ...`, `[F]`): the player sees their own. Two jobs that share a key, such as interact and horn, move together.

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
- **Sounds.** Played through `audio.play(id, { bus: 'ui' })`: `ui_move`, `ui_ok`, `ui_back`, `ui_open`, `ui_notify`, `ui_waypoint`, `ui_shutter`, `card_pass`, `card_fail`, `card_busted`, `card_wasted`. The audio system maps these to its own sounds.
- **Photos.** Each one taken in photo mode adds 1 to the `photos` stat.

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

Save keys: `settings` (changed keys are in `keys`), `ui.messages`, `ui.mapHidden`, `ui.album`. Album pictures are in IndexedDB, `farm-run-album`. `?touch=1` forces the touch layout on a computer.

## Checked

- 80 Node tests in `tests/ui-*.test.ts`. Typecheck and the production build pass.
- Scripted play in headless Chromium: 65 checks across gamepad, touch and mouse with keyboard, and 30 for changing keys and calm mode with the real `ai` and `gadgets`.
- The whole game with every system on `integration`: title, settings from the title, play, first scene, phone, no console errors.
- Screenshots looked at: the new parts at 360x740, 740x360, 320x568 and 1280x720 (see `ui/phone.jpg` and `ui/desktop.jpg`, with made-up data). The older screens also from 320x568 to 3840x2160 and at 160 per cent text, before this change.
- UI cost was mostly 0.3 to 0.9 ms a frame with software rendering. It averages 1 to 2 ms in the first seconds while map tiles build, with single frames of 20 to 90 ms on that machine.

## Not verified

- The new parts with real data. Goodwill, flow, cargo, talking, golf, pranks, collections and the album list were fed made-up data.
- Real GPUs, real phones (iOS Safari, notches, the on-screen keyboard) and a real gamepad. The gamepad was a mock and touch was simulated.
- Printed letters on keyboards that are not QWERTY: tested in Node, not on such a keyboard.
- Real multiplayer between machines.
- A screen reader. Labels and roles are there, but nobody has listened to them.

## Known gaps

- Gamepad buttons cannot be changed. Escape, Enter, the arrows and the number row are fixed.
- Party games are listed only while online, because `net.games` does not exist before that.
- Some quality and shadow changes need a reload. The settings page says so.
- Emotes, headlights and siren have no touch button.
- On a phone, in-game text stops growing at 140 per cent (120 in landscape) so it does not cover the game. Menus use the full size.

## For other systems

- Player: ignore the gamepad look stick while `player.locked`, or the camera turns behind an open phone.
- Visual pass: `env.setGrade('phone')` is set while the phone is open. Gameplay also sets the `busted` and `wasted` grades behind the paper cards, so those should be friendly too.
- Gameplay still sends old words inside sentences and menus, such as "Medical bill", "Knocked out by another player", "Health 80" and "lose your stars". The UI does not rewrite sentences.
