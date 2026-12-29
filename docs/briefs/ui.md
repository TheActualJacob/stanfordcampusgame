# ui: HUD, radar, map, phone, menus (`src/ui/`)

Installs `g.ui`. Mounts in `#ui` (pointer-events are off on the root; enable per panel). 2D, so software-rendered screenshots are good enough to check layout.

**HUD.** Rotating radar drawn from `g.map` (roads by class, buildings, water, parks, paths, blips, route line, north, police search area, other players) with cached tiles, health/stamina, cash with animated changes, stars, gadget and ammo, objective, prompts, speedometer, vehicle and street/zone names, timers and bars, damage direction, multiplayer name list and chat.
**Full map.** Pan, zoom, legend with filters, labels, waypoint with road route (`map.findPath`), fast redraw.
**Phone.** Contacts, messages, deliveries, jobs, camera (photo mode), radio, garage, multiplayer, stats, settings; other systems add apps with `ui.phoneApp`.
**Menus.** Title screen over the live world, pause, settings (quality, audio, controls, accessibility: text size, colour-blind blips, reduced motion, subtitles), shop/list menu used by `ui.menu`, dialogue choices, mission passed/failed cards, busted/wasted, fades, letterbox, help, credits (OpenStreetMap, Overture, USGS, NAIP attribution must be visible), multiplayer lobby (host, join by code, share link, player list, errors). Everything works with keyboard, mouse, gamepad and touch; focus handling; `captured`, `input.blocked` and pointer lock always end up right.
**Touch.** On-screen stick, look area and context buttons for phones, through `input.virtual` and `input.press`.
**Style.** Own identity, not a copy of any game: warm California dusk, cream text on dark translucent panels, one cardinal red accent and a muted gold, confident typography. You may add `@fontsource-variable/*` packages (only you may touch `package.json`). No emoji; draw a small SVG icon set. Responsive from 360 px phones to 4K, safe areas respected. All text from players or peers is inserted as text, never HTML.
**Tests.** State logic, routing, radar projection and formatting in Node; screenshot each screen at phone and desktop sizes and look at them; check for overflow and console errors. HUD update under 1 ms.
