# UI notes

Everything in `UiApi` is implemented in `src/ui/`, including `open(screen, onClose)` for the landing page. No shared source file was changed. One optional method is added, `ui.feed`, by module augmentation in `src/ui/api.ts` (the way `net` does it).

**After merging, restart `npm run dev`.** A dev server that was already running when the first `.tsx` file appears answers 504 for a Preact module until it restarts. A cold start and the production build are fine.

## What exists

- HUD: arch radar (cool up the left side, stamina up the right), cash, goodwill, five clipboards for trouble, timers, notes, objective, prompts, tips, speedometer with the flow score, gadget, street and area names, player list, chat, name tags.
- Full map: pan, zoom, legend filters, place search, waypoint with a road or footpath route.
- Phone: contacts, messages, jobs, deliveries, map, camera, radio, garage, friends, stats, settings, plus any `ui.phoneApp`. Album, disc golf, pranks, collections and party games appear once something provides them.
- Settings: every key and mouse button can be changed, calm mode turns trouble off, and hints can be switched off or shown again.
- Hints: one short tip the first time something comes up.
- Menus: pause, settings, controls, credits (every model and texture on one line, from the `CREDITS.json` lists), lobby, shop list, choices, cards, fades, letterbox, photo mode.
- Keyboard, mouse, gamepad and touch. Touch writes to `input.virtual` and `input.press` only.
- Layout from 320 px phones to 4K, with safe areas and text up to 160 per cent.

## New parts and how to switch them on

Each part stays hidden until its data exists. `ui.feed` takes a reader that is called often, so return an object you already keep, or `null` to hide the part. A reader that throws is reported once and switched off. The exact shapes are in `src/ui/api.ts`. All of them now have a real source.

| Part | Comes from |
| --- | --- |
| Goodwill sun | `g.economy.goodwill`; the little plus or minus comes from the `goodwill` event |
| Flow score over the speedometer | gameplay, `ui.feed('flow')`; the end of a run from the `flow` event |
| Cargo | gameplay, `ui.feed('cargo')` |
| Talking your way out | gameplay: `ui.choice(...)`, then `ui.feed('talk')`. The player presses interact while the needle is in the gold |
| Album | The `photo` event files each photo. The list of what is missing comes from gameplay's `ui.feed('album')`, or from `g.gadgets.photo.list()` without it. One photo is shown once, under the name on that list |
| Disc golf card, pranks, collections | gameplay, `ui.feed('golf' / 'pranks' / 'collections')` |
| Party games | Running games from `g.net.games`; what can be opened from net's `ui.feed('party')`. The race and the golden bike are always added while online |

- **Calm mode** is `g.settings.calm`. The UI already clears trouble and asks for immunity while it is on. Chases that a mission starts by itself (`pursuit.ts`) have to read the setting.
- **Words.** `logic/words.ts` turns whole old labels ("Busted", "Fists", "Glitter bomb") into the new ones, and leaves statistics about people being knocked over or scared out of the phone. Sentences from other systems are shown as written. A test scans `src/ui` for the excluded words.
- **Areas.** `logic/areas.ts` names the area at any point: quiet places first, then parks and the golf course from their outlines, then a table of ellipses placed on map features. Between two of them the nearer edge in metres decides. The table was checked against every named building within 1.7 km. A `zone` event overrides it. Inside a room the line shows the room's name from `g.interiors.list()`.
- **Changed keys.** `remap.ts` turns the pressed key into the one `core/input.ts` listens for, so no other system needs to know. Keep writing the standard key in prompts (`E: ...`, `[F]`): the player sees their own. Two jobs that share a key, such as interact and horn, move together.

## Hints

`logic/hints.ts` holds the list: walk, ride, pedal, drive, route, deliver, cargo, somebody jumped clear, losing your cool, phone, hands, run, trouble, camera, disc golf, gliding, gadgets, party.

- Each shows once (twice if it was cut short), one at a time, and never over a scene, a menu, a card, a mission's own tip, the talking panel or during a party game. A new one waits until nobody is talking. Doing the thing first counts as knowing it, and so does a prompt that already names the key.
- The walking tip is only for people who stand still for five seconds. In the opening the bike is in front of the player, so most never see it.
- To add one, write a line in `HINTS`: `when`, optionally `done` and `wait`, and the text. Keys are tokens such as `[F]`, `[Move]` and `[Look]`, so they become the player's own key, a gamepad button or a thumb icon. `pad` and `touch` give a different sentence.
- The facts a hint can use are in `HintWorld`, filled by `teach()` in `core.ts`.
- Plain "WASD" and "Press F" in other systems' tips become keys too (`markKeys`).

## How other systems should call it

- **Prompts.** `ui.help('E: Order a latte')` with no time is a live prompt: call it every frame, and pass `null` to clear. On touch the prompt is a button that presses that key's action.
- **Tips.** Any other text, or any call with a time, is a tip. Write keys as `[Shift]` or `[F]`: they become key caps, gamepad buttons, or touch icons. A mission tip survives the player system clearing its prompt every frame.
- **Notes.** At most two are up at a time. While a card or a full page is up, and in the first moments of play, they wait and then come one after the other. A note with the icon `flow` right after the `flow` event is not shown: the speedometer already says it.
- **Messages.** A note is also kept as a phone message when its title is somebody who gives stories or favours, or when its icon is `message`, `chat`, `note` or `person`. Receipts, scores and events are not.
- **New stories.** When a story or favour opens, the UI sends a text from its giver, once. It waits until the player is free, and until a party game is over.
- **Players.** Everybody else in the lobby's list opens a small menu: mute, hide, report with a reason, or, for the host, remove after a question. It is `logic/people.ts` on top of `g.net.people`.
- **Map icons.** `balloon` is the hot-air balloon, `door` a room you can walk into, `viewpoint` a view. On the map only: in the hand and in menus `balloon` is a water balloon and `door` is the way out.
- **Blips.** The icon name decides the legend group and shape. Names containing `mission`, `delivery`, `race`, `shop`, `home`, `garage`, `police`, `player`, `objective` or `activity` all land where you expect; anything else is a "place". The rules are in `logic/blips.ts`.
- **Leading the way.** `ui.setWaypoint()` from another system clears silently on arrival. Only a place the player picked says "You have arrived".
- **Routes.** The newest visible blip with `route: true` gets the red route. With several drops of one job, it leads to the nearest. The player's own waypoint is gold and clears on arrival (24 m driving, 12 m walking).
- **Choices.** `ui.choice` cannot be dismissed. It always resolves with an index.
- **Menus.** `ui.menu` stays open after an item is used. Call `close()` or `refresh()` yourself.
- **Cards.** If nobody calls `ui.big` within half a second of `busted`, `wasted` or `missionEnd`, a plain card appears.
- **Panels outside our root.** `<html>` carries `hud-touch` (thumbs own the bottom corners), `hud-short` (a phone on its side) and `hud-busy` (a phone, map or menu is open). The glider readout and the photo score card are placed with them, in `styles/hud.css`.
- **Phone apps.** Gameplay's `gp-jobs` and `gp-garage` take the Jobs and Garage slots, and Deliveries hides then. Long pages of other systems appear a few rows per frame.
- **Phone apps by id.** An app whose id matches a built-in one (`contacts`, `messages`, `jobs`, `deliveries`, `map`, `camera`, `radio`, `garage`, `multiplayer`, `stats`, `settings`) replaces it.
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
| Work per frame while driving | `tiles.work(...)` in `shell.ts` |
| Rows per frame in lists | `per` on `Rows`, `useGrow` in `menus/kit.tsx` |
| Touch button positions | `--x` and `--y` in `styles/touch.css` |
| What gives way when the screen is crowded | `hud/crowd.ts` |
| Blip palettes | `PALETTES` in `logic/blips.ts` (a test keeps them apart) |

Save keys: `settings` (changed keys are in `keys`, hints in `hints`), `ui.messages`, `ui.mapHidden`, `ui.album`, `ui.hints` (tips already seen), `ui.told` (stories already announced). Album pictures are in IndexedDB, `farm-run-album`. `?touch=1` forces the touch layout on a computer.

## Checked

- 112 Node tests in `tests/ui-*.test.ts`. `ui-first` plays the first mission with the real systems and checks which hint comes when, and that no note appears under a card. Typecheck and the production build pass.
- Scripted play in headless Chromium: 93 checks across gamepad, touch, mouse and keyboard, and changed keys.
- With the real systems, looked at on a phone size and a desktop size: flow, fragile cargo, trouble, talking, camera and album with a real photo, disc golf card, pranks, collections, jobs, garage, gliding, the balloon, two rooms, credits. See `ui/phone.jpg` and `ui/desktop.jpg`.
- Hide and seek between two tabs of one browser: found, joined, started, and the phone closes when it begins.

## An hour of play

A bot played one hour of game time at 1280x720, at 1512x860 (from mission 6 to the end of the story) and at 390x844 by touch, about two and a half times faster than real time. An observer in the page looked about four times a second for blocks that overlap, texts that stay or repeat, and too much text at once. What it found on our side is fixed. Vegetation and audio were off.

- Texts at the same time: two or fewer for 86 to 91 per cent of the time, five for 0.2 per cent at most.
- No overlap lasted longer than 2.2 s in the hour, apart from cards, which cover things on purpose. In a second pass of 20 minutes each, after the fixes and also in a narrow window of 480x800, there was none but half a second while the thumb buttons change.
- Gliding, disc golf and photo jobs were left out, because the bot cannot do them.

## Frame time

Map tiles and routes are made in a worker (`map/raster.worker.ts`). If a worker cannot start, the page does the same work in small slices.

Measured from browser traces as processor time on the page's main thread, without garbage collection, at 1280x720 in the build container:

| What | Cost in one frame |
| --- | --- |
| Driving at 28 m/s with a route, 1,678 frames | 0.5 ms on average, 1.45 ms at most |
| A phone screen that was open before | 1.3 to 2.2 ms (script, style and layout, with the HUD) |
| The first visit to the home screen, Messages or Jobs | 3.5 to 3.9 ms, in one or two frames |
| The first visit to other screens | 2.2 to 2.8 ms |

So the 2 ms goal is met while driving, but **not for the first visit to a phone screen**. By the clock 1 to 2 frames in 100 were longer than 2 ms while driving, because the container paused the browser: a fixed dummy loop showed such pauses too. Opening the phone was measured standing still, with made-up messages and jobs, and the other systems silent.

## Not verified

- Real GPUs, real phones (iOS Safari, notches, the on-screen keyboard) and a real gamepad. The gamepad was a mock and touch was simulated. Frame times on a slow phone are unknown.
- Cart ball, splash flag, freeze tag, the relay and bingo on screen. They use the same page as hide and seek, but only that one was played.
- Real multiplayer between machines.
- Printed letters on keyboards that are not QWERTY: tested in Node, not on such a keyboard.
- A screen reader. Labels and roles are there, but nobody has listened to them.

## Known gaps

- Gamepad buttons cannot be changed. Escape, Enter, the arrows and the number row are fixed.
- Party games are listed only while online, because `net.games` does not exist before that.
- Some quality and shadow changes need a reload. The settings page says so.
- Emotes, headlights and siren have no touch button.
- On a phone, in-game text stops growing at 140 per cent (120 in landscape) so it does not cover the game. Menus use the full size.

## For other systems

- World and vehicles: `src/world/landmarks/index.ts` tags a collider with `surface: 'stone'`, which is neither in `Surface` nor in the grip table (`vehicles/tyres.ts`). A bicycle on it throws ("Cannot read properties of undefined (reading 'roll')", four times in one of the hours).
- Gameplay: some lines come back too often. In one food truck rush, "I will be back. Tomorrow. And later today." came seven times, sometimes three seconds apart. The two Hastily courier lines came three times each in "Perishable".
- Gameplay: "Kitchen with a door: for sale, $30,000" and other offers show as prompts in the middle of a job. On a phone that is a big red button.
- Gameplay: on an upright phone the speaker in a scene can stand half outside the picture.
- Gameplay: the Jobs page and the disc golf objective give metres whatever the units setting says.
- Player: the balloon's blip uses the icon `flag`. `balloon` now draws a hot-air balloon on the map.
- Interiors: rooms have no blips yet. `door` is ready.
- Player: from about 215 m, with Hoover Tower plainly in view, the finder said "Nothing in particular" on both an upright and a wide screen. From about 115 m it was recognised. The cause was not looked for.
- Player: ignore the gamepad look stick while `player.locked`, or the camera turns behind an open phone.
- Everybody: a `?sys=` run needs `env` in the list, or the ground shaders fail to compile.
