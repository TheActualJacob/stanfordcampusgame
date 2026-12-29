# net: optional multiplayer

Up to 12 players share the campus with a five-letter room code. Browsers talk to each other directly; nothing but static hosting is needed. Offline, the system only answers `g.net` with defaults: no connection is opened and the WebRTC library is not even loaded.

## Try it

| What | How |
|---|---|
| Two tabs on one computer | open `/?auto=1&net=tabs&host=BRTVW`, then `/?auto=1&net=tabs&join=BRTVW` |
| Two computers | `/?auto=1&host=1`, then the link from `__game.net.link()` in the console, or the multiplayer screen |
| A network that blocks WebRTC | `node tools/relay.mjs`, then add `&relay=ws://localhost:8787` on both sides |
| Chat commands | `/race` (needs a waypoint, which becomes the finish), `/tag`, `/join`, `/stop`, `/who` |

`npm test` runs the net tests on simulated networks (about 15 s). `NET_BROWSER=1 npx vitest run tests/net-browser.test.ts` adds real Chromium tabs (about a minute; run `npm ci` first after merging, `main` has gained font packages). `NET_REAL=1 npx vitest run tests/net` runs everything on the installed vehicles, characters and player instead of the frozen simple ones in `tests/net-world/`.

## How it works

Files in `src/net/`, from the wire up:

- `transport/`: one interface, four implementations. `webrtc` (default: trystero with public Nostr relays for matchmaking only), `tabs` (BroadcastChannel), `relay` (WebSocket to `tools/relay.mjs`), `memory` (tests: latency, jitter, loss, cut links, frozen peers).
- `mesh.ts`: who is connected. Identity handshake, ping, timeouts, rate limits, and relaying through a third player when two networks refuse a direct connection.
- `session.ts`: who is in the game and who is host. The host keeps the player list; if it leaves, dies or sleeps, the player who has been there longest takes over. A split game merges again under one host.
- `entities.ts`, `ownership.ts`, `adoption.ts`: who simulates what. Each entity has an (epoch, owner) pair; the higher epoch wins and ties go to the lower id, so everybody ends with the same single owner whatever order messages arrive in.
- `sender.ts`, `codec.ts`: 15 to 20 packets per second of quantised states (driving car 26 bytes, walking person 16), chosen by distance and a byte budget; things at rest cost almost nothing.
- `receiver.ts`, `playback.ts`, `timeline.ts`: playback slightly in the past with cubic interpolation, up to 0.25 s of extrapolation, and a delay that adapts to jitter.
- `actions.ts` (shots, knockdowns, injuries, damage), `world.ts` (time and weather from the host), `players.ts` (list, status, chat), `games.ts` (race, golden bike, deliveries).
- `running.ts` wires one session together; `net.ts` is the public `NetApi`.

Each client simulates its own player, vehicle, and the traffic and pedestrians it spawned. Getting into someone else's car asks its owner; an empty car straight ahead is claimed just before you hit it, so it reacts at once. When a player leaves, the nearest one adopts their surroundings.

## Measured

Simulated network with 120 ms latency (one way), up to 40 ms jitter and 5% loss unless stated:

- Driving seen by another player: at most 0.25 m off the true path, 0.28 s behind (median). At rest: a few millimetres to centimetres.
- Upload with 8 players and 184 entities in one street: 12 to 17 KB/s each, below 20 KB/s while a ninth joins. This counts payload; WebRTC adds very roughly 90 bytes per packet (an estimate, not measured), about 10 KB/s at that rate. A quiet street: 1 KB/s.
- CPU: 0.1 to 0.2 ms per frame with 6 players and 135 entities (Node on the build machine, not a phone).
- Real Chromium, two pages on one machine: tabs, `tools/relay.mjs` and WebRTC (with a local matchmaking relay) all connect, drive, chat and survive the host leaving. Joining took 1 to 5 s. Snapshots do use the unordered, lossy data channel.
- Tried in a local merge with all eight other open branches (landing, vehicles, ui, buildings, ground, audio, ai, gameplay; characters and player were still the placeholders). It merged without conflicts, and the net tests and all four browser checks pass there. In an earlier merge with vehicles, ai, gameplay and ui, three 26-second runs with real traffic, including the host leaving, ended with every entity simulated exactly once.

## Tuning

Everything is in `src/net/config.ts` with a comment per value. Most useful: `SEND.uploadBudget` (24 KB/s per player, split over the others), `updateRate()` (updates by distance), `INTEREST` (how far things are sent), `PLAYBACK` (delay against smoothness), `OWNERSHIP.jackSpeed` (above 4 m/s nobody can pull you out), `LIMITS` (what a peer may send). Bump `PROTOCOL` on any wire change, and append to the lists in `codec.ts`, never reorder them.

Build-time settings: `VITE_TURN_URLS`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL` (these are public in a static build, so use a rate-limited account), `VITE_NOSTR_RELAYS` (own matchmaking relays), `VITE_RELAY_URL` (default address for `?net=relay`).

## For other systems

- `g.net.players` includes yourself (`id === g.net.selfId`) while online and is empty offline.
- Only simulate what is not `remote`. Spawn and remove as usual; net follows the events. If two clients create the same `netId`, one copy is removed.
- `vehicle.data.netLock = true`, or role `mission`, keeps others from taking a vehicle. `vehicle.data.netImportant = true` sends it to everybody at any distance.
- `g.net.send(type, data)` carries up to 12 KB of JSON, 40 messages per second. Receivers get plain data from an untrusted player: check it, and never pay out money because of it without a cap.
- Added to the contract by module augmentation in `src/net/api.ts`, so no shared file changed: `g.net.error` (readable reason of the last failure), `g.net.link()` (share link), `g.net.games` (shared race, tag and delivery), `g.net.traffic`.

## For the integration and visual pass

- The ui's share link drops `?net=` and `?relay=`. That only matters when a relay is used; `g.net.link?.()` keeps them.
- The ui offers "List it publicly". `host({ public })` does nothing: a public list needs a server or a shared lobby room, and neither exists. Hide the checkbox.
- Net draws nothing itself. Name tags, player list and chat belong to the ui. The race and golden bike displays use `ui.stat`, `ui.blip` and `ui.big`, and have not been looked at on a real screen.
- Being run over by another player's car is felt by your own game and can still knock you out. `gameplay` should waive the medical bill and keep the mission when `ko.by` is remote, otherwise a rude player can cost you money that way.
- `gameplay` has its own shared races over `g.net.send`. `g.net.games` is a second, host-checked version behind the chat commands; keep whichever feels better.

## Not verified

- **Public matchmaking relays.** The build machine cannot open WebSockets to the internet, so the default Nostr relays are untested here. To check from a normal computer: `NET_BROWSER=1 NET_PUBLIC=1 npx vitest run tests/net-browser.test.ts`.
- **Real NAT traversal.** Not tested between two homes. Without TURN, expect some pairs to fail (strict company, school and mobile networks). If a third player can reach both, they relay automatically; with only two players, use TURN or the relay.
- Phones, Safari and Firefox, more than two real browsers at once, and real sessions longer than about a minute.
- Real background tab throttling. Sleeping is tested with simulated timers.

## Known limits

- There is no cheat protection. Peers cannot reach your save, cash, player character or the car you are driving, and everything they send is checked, capped and rate limited. Damage they send never lands the final blow, because blacking out costs money and the mission. A modified client can still claim the host role (time, weather, player list, shared games), take ambient cars, or hurt you at a capped rate when near.
- A player who drops out for more than about 9 s is treated as gone. When they return, both sides merge; cars parked in the same spot are thinned out.
- Distant cars are updated 2 to 4 times a second and shown up to 0.7 s late.
- Ramming another player's car: their game decides how it moves, so on your screen it reacts about a third of a second late.
