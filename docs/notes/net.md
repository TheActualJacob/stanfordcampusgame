# net: optional multiplayer

Up to 12 players share the campus with a five-letter room code. Browsers talk to each other directly; nothing but static hosting is needed. Offline, the system only answers `g.net` with defaults: no connection is opened and the WebRTC library is not even loaded.

## Try it

| What | How |
|---|---|
| Two tabs on one computer | open `/?auto=1&net=tabs&host=BRTVW`, then `/?auto=1&net=tabs&join=BRTVW` |
| Two computers | `/?auto=1&host=1`, then the link from `__game.net.link()` in the console, or the multiplayer screen |
| A network that blocks WebRTC | `node tools/relay.mjs`, then add `&relay=ws://localhost:8787` on both sides |
| Party games | `/play` or the phone app "Play together" opens the menu. Directly: `/ball`, `/flag`, `/hide`, `/freeze`, `/relay`, `/bingo` |
| Other chat commands | `/race` (needs a waypoint, which becomes the finish), `/tag`, `/join`, `/leave`, `/who`, `/people`, `/mute name`, `/unmute name`, `/report name`, and `/remove name` for the host |

`npm test` runs the net tests on simulated networks (about 40 s). They use frozen simple vehicles and characters (`tests/net-world/`), so they test the network and nothing else. More:

- `NET_REAL=1 npx vitest run tests/net` runs all of them on the installed vehicles, characters and player.
- `NET_BROWSER=1 npx vitest run tests/net-browser.test.ts` adds real Chromium tabs (about 3 minutes).
- `NET_PLAY=10 NET_TABS=2,4 npx vitest run tests/net-play.test.ts` lets bots play the whole game in 2 and then 4 tabs, 10 minutes each. `NET_LOG=file` writes progress to a file.
- The browser tests do not draw, because without a graphics card one frame takes more than a second. `NET_DRAW=1` draws too.

## How it works

Files in `src/net/`, from the wire up:

- `transport/`: one interface, four implementations. `webrtc` (default: trystero with public Nostr relays for matchmaking only), `tabs` (BroadcastChannel), `relay` (WebSocket to `tools/relay.mjs`), `memory` (tests: latency, jitter, loss, cut links, frozen peers).
- `mesh.ts`: who is connected. Identity handshake, ping, timeouts, rate limits, and relaying through a third player when two networks refuse a direct connection.
- `session.ts`: who is in the game and who is host. The host keeps the player list; if it leaves, dies or sleeps, the player who has been there longest takes over. A split game merges again under one host.
- `entities.ts`, `ownership.ts`, `adoption.ts`: who simulates what. Each entity has an (epoch, owner) pair; the higher epoch wins and ties go to the lower id, so everybody ends with the same single owner whatever order messages arrive in.
- `sender.ts`, `codec.ts`: 15 to 20 packets per second of quantised states (driving car 26 bytes, walking person 16), chosen by distance and a byte budget; things at rest cost almost nothing.
- `receiver.ts`, `playback.ts`, `timeline.ts`: playback slightly in the past with cubic interpolation, up to 0.25 s of extrapolation, and a delay that adapts to jitter.
- `actions.ts` (gadget shots, bumps, passers-by, dents), `world.ts` (time and weather from the host; uses `env.advance(tod, seconds)` when the lighting system has it), `players.ts` (list, status, chat).
- `gentle.ts`: players cannot harm each other. `people.ts`: mute, hide, report, remove. `words.ts`: the filter for slurs and links.
- `games/`: shared games, see below.
- `running.ts` wires one session together; `net.ts` is the public `NetApi`.

Each client simulates its own player, vehicle, and the traffic and pedestrians it spawned. Getting into someone else's car asks its owner; an empty car straight ahead is claimed just before you hit it, so it reacts at once. When a player leaves, the nearest one adopts their surroundings.

## Players and each other

Every client protects its own player, so a modified peer cannot get around it. While online, `hurt` and `knock` of our own character ignore other players and their vehicles; a bump calls `dodge(dir, 'step')`, or slides us 0.7 m aside if that is missing or refuses. Two players' cars do not collide in the physics engine (the other one would be an immovable wall). They push each other softly, and nobody's car takes damage. Traffic and passers-by of another player still react to us.

Everything a player writes goes through `words.ts` on both ends: chat, names, game titles, order labels. It finds digits and foreign letters in disguise, stretched and spaced words. It knows English slurs only and leaves ordinary swearing alone. A name that fails is replaced by "Player NN".

## Party games

| Game | Players | Where | Notes |
|---|---|---|---|
| Cart ball | 2 teams | level pitch or the Oval | first to 5 or 4 minutes, then next goal wins |
| Splash flag | 2 teams | lawn or pitch | first to 3 flags or 5 minutes; soaked players dry off at their base |
| Hide and seek | 1 seeker per 4 to 5 | zone of 70 m around campus buildings | bin, bush, scooter or sign; whoever is found helps to search |
| Freeze tag | 1 catcher per 4 to 5 | lawn or pitch | roles rotate over 2 to 4 rounds |
| Relay delivery | together up to 3, then 2 teams | 4 to 6 legs along streets and paths | another vehicle per leg |
| Photo bingo | everybody alone | anywhere | uses the camera's `photo` event; first full row wins |

One party game runs at a time. Nobody is taken to one in the middle of a job, a chase or a talk with campus safety. `tests/net-exits.test.ts` leaves and calls off every game at ten different moments. The starter opens a lobby, others press interact (or `/join`), and it starts after 20 s or with "Start now". Late guests can join any time. Players are taken to the field and offered the way back afterwards. Nothing costs or pays money. Balloons and the camera are lent and returned.

How it is built (`src/net/games/`): `engine.ts` is the referee on the session host. Players report what happened, the host checks it against what it sees, applies `rules` and sends the difference. Everybody holds a full copy, so the next host carries on. Each game file has two parts: `Rules` for the host, and a `Play` for our own side. To add a game, write both and add it to `index.ts`, `PARTY` in `model.ts` and `PartyKind` in `api.ts`.

Before the start everybody stands still for about ten seconds: first a title card with their team or role, then for six seconds one sentence with the goal and the two keys that matter (`rule()` in each game, shown by `Kit.explain`). Key names in brackets become the player's own keys, gamepad buttons or thumb controls. Later rounds only explain a role that is new to the player.

Who is who (`outfit.ts`, `party.ts`): everybody starts the game in the same red jacket, so in a session whoever still wears it gets one of twelve outfits, close to the colour of their name tag, and has the jacket back afterwards. In games of two teams, shirts, name tags and map arrows take the colour of the team, for onlookers too. In hide and seek, seekers and onlookers never see the name or map arrow of a hider, and the camera does not name people in disguise. Hiders see the name of a seeker only while they see the seeker (45 m, nothing in between).

Fields (`fields.ts`) are fitted into real lawns and pitches: level, clear of buildings, roads, water, fountains, flower beds, walls, hedges and fences, and at least 60 m from every quiet place. A running game may have a few trees and benches, but not at the bases, in the middle or where people start. The beds in the middle of the Oval are built larger than the map has them, so they are listed by hand (`BEDS`). Parked bikes, kiosks and bus shelters are placed by the props system and are not known here; there may be one or two on a field. `tests/net-fields.test.ts` checks all fields.

The ball (`shared-ball.ts`) has one owner by the same rule as vehicles. The owner simulates it and hands it to whoever will reach it first; a player who touches it takes it; the host picks it up after 0.9 s of silence. The picture never moves more than 12 cm per step beyond its speed. Flags and parcels have one place in the host's copy, so they cannot be in two hands.

Tuning: `PITCH`, `BALL`, `SPLASH`, `HIDE`, `FREEZE`, `RELAY`, `BINGO` at the top of each file.

## Measured

Simulated network with 120 ms latency (one way), up to 40 ms jitter and 5% loss unless stated:

- Driving seen by another player: at most 0.25 m off the true path, 0.28 s behind (median). At rest: a few millimetres to centimetres.
- Upload with 8 players and 184 entities in one street: 12 to 17 KB/s each, below 20 KB/s while a ninth joins. This counts payload; WebRTC adds very roughly 90 bytes per packet (an estimate, not measured), about 10 KB/s at that rate. A quiet street: 1 KB/s.
- Party games with 12 players: the busiest player uploads 4 to 13 KB/s, 20 KB/s at most for two seconds.
- Cart ball: never more than 0.6 s without exactly one owner of the ball, also with 6 and 12 players.
- CPU: 0.1 to 0.2 ms per frame with 6 players and 135 entities (Node on the build machine, not a phone).
- Real Chromium, two pages on one machine: tabs, `tools/relay.mjs` and WebRTC (with a local matchmaking relay) all connect, drive, chat and survive the host leaving. Joining took 1 to 5 s. Snapshots do use the unordered, lossy data channel.
- Long sessions with bots on the whole merged game (all systems, no drawing), WebRTC between separate Chromium windows on one machine: one session with two tabs (11 min), four with four tabs (7 to 14 min) and one with three (6 min). Driving in a group, riding along, taking over the wheel, group deliveries, the story's delivery shift, every party game, gadgets, chat, guests and hosts who leave and come back. 55 to 60 steps per second in every tab. Positions of other players matched once their usual delay was taken off. No car or person was simulated twice for more than 6 s or by nobody for more than 20 s. A tab uploads 2 to 4 KB/s on average, 15 KB/s at most. Memory stays at 160 to 175 MB after 13 minutes. Problems found and fixed on the way: a crash in the physics engine when a vehicle disappeared under somebody, players taken to a game while campus safety was talking to them, a black screen after calling a game off early. Seen once and not explained: a player who had been driving stood on foot after a group drive.

## Tuning

Everything is in `src/net/config.ts` with a comment per value. Most useful: `SEND.uploadBudget` (24 KB/s per player, split over the others), `updateRate()` (updates by distance), `INTEREST` (how far things are sent), `PLAYBACK` (delay against smoothness), `OWNERSHIP.jackSpeed` (above 4 m/s nobody can pull you out), `LIMITS` (what a peer may send). Bump `PROTOCOL` on any wire change, and append to the lists in `codec.ts`, never reorder them.

Build-time settings: `VITE_TURN_URLS`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL` (these are public in a static build, so use a rate-limited account), `VITE_NOSTR_RELAYS` (own matchmaking relays), `VITE_RELAY_URL` (default address for `?net=relay`).

## For other systems

- `g.net.people`: `mute`, `hide`, `report`, `remove`, `muted`, `hidden`, `reports()`, `menu()`. The player list in the ui offers these.
- `g.net.inParty` is true while our player is in a running party game, from the way to the field until the score table is gone. Stories, messages and hints should wait so long. It is false in the lobby, and undefined without this system.
- `g.net.games.open(kind)`, `.go(id)`, `.menu()` start party games; `.on(cb)` reports every change.
- `players.get(id).char` is null for a hidden player, and for hiders while we are seeking. Draw no name tag or arrow then.
- `g.net.players` includes yourself (`id === g.net.selfId`) while online and is empty offline.
- Only simulate what is not `remote`. Spawn and remove as usual; net follows the events. If two clients create the same `netId`, one copy is removed.
- `vehicle.data.netLock = true`, or role `mission`, keeps others from taking a vehicle. `vehicle.data.netImportant = true` sends it to everybody at any distance.
- `g.net.send(type, data)` carries up to 12 KB of JSON, 40 messages per second. Receivers get plain data from an untrusted player: check it, and never pay out money because of it without a cap.
- Added to the contract by module augmentation in `src/net/api.ts`, so no shared file changed: `g.net.error` (readable reason of the last failure), `g.net.link()` (share link), `g.net.games` (shared race, tag and delivery), `g.net.traffic`.
- Changed in other folders, all additive: `Character.shirt?(color)` dyes what somebody wears on top, on this screen only (`src/characters/person.ts`, declared in `contract.ts`); the camera skips characters whose `object` is not visible (`src/gadgets/subjects.ts`); a vehicle that was removed under somebody's feet no longer crashes the physics engine (`src/characters/body/motor.ts`).

## For the integration and visual pass

- The ui's share link drops `?net=` and `?relay=`. That only matters when a relay is used; `g.net.link?.()` keeps them.
- Net draws the score table (`.net-board`), the bingo card (`.net-card`) and simple props of the games (cones, goals, flags, ice, disguises). They use the shared colours. Name tags, player list and chat belong to the ui. The race and golden bike displays use `ui.stat`, `ui.blip` and `ui.big`, and have not been looked at on a real screen.
- `gameplay` has its own shared races over `g.net.send`. `g.net.games` is a second, host-checked version behind the chat commands; keep whichever feels better.

## Not verified

- **Public matchmaking relays.** The build machine cannot open WebSockets to the internet, so the default Nostr relays are untested here. To check from a normal computer: `NET_BROWSER=1 NET_PUBLIC=1 npx vitest run tests/net-browser.test.ts`.
- **Real NAT traversal.** Not tested between two homes. Without TURN, expect some pairs to fail (strict company, school and mobile networks). If a third player can reach both, they relay automatically; with only two players, use TURN or the relay.
- Phones, Safari and Firefox, more than four real browsers at once (twelve players only in simulated games), and sessions longer than about a quarter of an hour.
- Moving pictures: this machine has no graphics card, so only still pictures of splash flag, cart ball, hide and seek, photo bingo and all outfits were looked at here (one drawing tab, one bot). Relay delivery and the disguises have not been looked at here.
- Real people. Bots find races and stuck states, not whether a game is fun or its rules are clear.
- Real background tab throttling. Sleeping is tested with simulated timers.

## Known limits

- There is no cheat protection. Peers cannot reach your save, cash, player character or the car you are driving, and everything they send is checked, capped and rate limited. Damage they send to our player is ignored. A modified client can still claim the host role (time, weather, player list, shared games), take ambient cars, or claim photos in bingo. Removing a player works until they reload the page, and the next host does not know about it.
- A player who drops out for more than about 9 s is treated as gone. When they return, both sides merge; cars parked in the same spot are thinned out.
- Distant cars are updated 2 to 4 times a second and shown up to 0.7 s late.
- Ramming another player's car: their game decides how it moves, so on your screen it reacts about a third of a second late.
