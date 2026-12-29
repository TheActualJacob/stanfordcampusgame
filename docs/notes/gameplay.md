# Gameplay notes

Missions, side jobs, shops, homes, money and progression. Everything lives in `src/gameplay/` and installs `g.missions` and `g.economy`.

## What exists

| Part | Where | Notes |
|---|---|---|
| Story | `story/act1-3.ts` | 14 missions in three acts, with an ending choice in the last one. Cast in `story/cast.ts`, people who stand around and offer work in `story/givers.ts` |
| Mission engine | `engine/` | Scripts are async functions split into stages. Each stage is a checkpoint: failing offers a retry from there |
| Side work | `activities/` | Delivery shift, two shuttle lines, golf-cart taxi, bike recovery, stunt session, six races, five bike trials, "Handle with care", food truck rush, tour guide |
| Harmless fun | `fountains.ts`, `pranks.ts`, `lostfound.ts`, `campuslife.ts` in `activities/` | Ten fountains in order while dripping, eight pranks with a tidy-up bonus, six lost things with clues, eight campus events with a crowd and a job each |
| Disc golf | `activities/discgolf.ts` | Eighteen holes, the card and the rewards, played with `g.gadgets.golf` |
| Album | `activities/album.ts` | Eighty photo goals for the camera |
| Waiting for the wing | `activities/glider.ts` | Landing targets and air mail, hidden until `g.player.glider` exists |
| Collections | `activities/collections.ts` | Stickers, room, outfits, vehicles driven, acorns, fountains, gold medals; on the phone and on the shelf at home |
| Animals | `wildlife.ts` | Fifteen kinds by ground and hour, at most seven near the player, all known to the camera |
| Rooms | `town/inside.ts` | Menus at named points inside buildings, see below |
| Collecting | `activities/finds.ts` | 50 golden acorns, photo spots, fountains |
| Daily jobs | `activities/daily.ts` | Three a day, picked from the date, so everybody gets the same ones |
| Town | `town/` | Five homes and three ventures (`economy/property.ts`), mechanic, spray shop, clothes, gadgets, food, garage and valet |
| Money | `economy/` | Pay formulas, fees, income, save-safe wallet |
| Written up (`busted`) | `caught.ts`, `activities/service.ts` | Pay the fine, talk your way out (timing game), or a minute of community service. Emits `caught` |
| Wiped out (`wasted`) | `respawn.ts` | A sit-down and a smoothie at the nearest calm place |
| Places left alone | `peace.ts` | `isQuiet` plus memorials, cemeteries, places of worship, small children |
| Goodwill | `economy/goodwill.ts` | 0 to 100 on `g.economy.goodwill`. Anybody may call `addGoodwill(amount, reason)` |
| Flow | `activities/flow.ts` | Score for clean driving. Stand still for 3 s to bank it; a crash or a scared person ends it |
| Fragile cargo | `engine/load.ts`, `activities/fragile.ts` | Rigid bodies on a tray that follows the vehicle. Job "Handle with care" with five loads |
| Small objects | `engine/things.ts` | About fifty simple models for scripts: `m.prop(kind, at)` |
| Co-op | `coop.ts` | Shared races and a small crew bonus on finished jobs |
| Phone | `phone.ts` | Jobs and missions (start, stop, retry, replay), today's challenges and progress, garage valet |

A new game opens with mission 1. A saved game starts at the last home.

## How it was tested

- `tests/gameplay.*`: every mission and side job is run to a pass, and to a fail for each reason its script can fail. Each is also cancelled, written up and wiped out half way, and must leave nothing behind (vehicles, people, blips, locks).
- Most of those runs use a bot that jumps from step to step. `tests/gameplay.driver.ts` is a second bot that never teleports: it only uses pedals, steering and buttons. `gameplay.driven.test.ts` runs a few missions with it. It turns back after a wrong turn and honks at couriers. It does not look out for traffic.
- `GP_NOISE=80 npx vitest run tests/gameplay.driven.test.ts -t noisy` drives s07 80 times with up to 5% random steering. None fail; before the bot learned to turn back it was 32 of 80. In the same test without traffic, s03, s08, s10, s12, s13 and the lake trial never failed either, and s11 failed 7 of 48 ("They boxed you in").
- `GP_AI=1 npx vitest run tests/gameplay.act1` puts the real `src/ai` traffic into the test world.
- All nine open branches were merged locally (thrown away, never pushed). No conflicts, typecheck clean, all gameplay tests pass on the real vehicles.
- On that merge the driving bot finished **all 14 missions**, with at least 28% of the clock left on every timed one (clocks were measured one merge earlier). It also won all six races on that earlier merge; they were not driven again after the vehicles branch last changed. The three `fast` races need about 27 m/s on the straights; at 17 m/s the bot lost them.

With the real AI traffic switched on, the story, side job and race tests all pass, on both their pass and fail paths.

On this branch alone, with the baseline cars, the driving bot failed s01, s02, s09 and s14 when tried. s01 and s14 were made easier afterwards and not driven there again. The baseline handling throws passengers and soup about. With the vehicles branch all of them pass, so **merge the vehicles branch before judging difficulty.**

## Tuning

| What | Where | Now |
|---|---|---|
| Pay, tips, patience, fees, day length | `TUNE` in `economy/model.ts` | |
| Home and venture prices and income | `PROPERTIES` in `economy/property.ts` | $2,000 to $60,000, each pays itself back in 4 to 12 hours |
| Daily share if you keep the co-op at the end | `COOP_SHARE` | $2,000 |
| Story rewards and medal times | `reward`, `gold` in `story/act*.ts` | $150 to $30,000. Gold is about 85% of the driving bot's time |
| Shift length, strikes, order distance | `SHIFT` in `activities/delivery.ts` | 8 minutes, 3 strikes |
| Races and trials: stops, purse, pace | `RACES` in `activities/races.ts` | `pace` is the rivals' speed in m/s, and sets the gold time |
| Rivals waiting and pushing | `send` in `race()`, `engine/pursuit.ts` | 18% slower when ahead, 10% faster when behind |
| Stunt goals | `STUNT_GOALS` in `activities/stunts.ts` | 600, 1,500, 3,000 |
| Acorns, photos, fountains | top of `activities/finds.ts` | |
| Co-op race lobby, crew bonus | `COOP` in `coop.ts` | 45 s, 15% up to $60 |
| What behaviour is worth, and what liking buys | `GOODWILL` in `economy/goodwill.ts` | Tips x0.5 to x1.5, waves from 70, free coffee a day from 75 |
| Flow points, multiplier, pay | `FLOW` in `activities/flow.ts` | $1 per 12 points, at most $400 a run |
| Loads: friction, rims, pieces; when soup spills | `LOADS`, `SPILL` in `engine/load.ts` | |
| Talking your way out | `TALK` in `caught.ts` | Two of three; harder with each recent try |
| Mission clocks | `m.clock(...)` in the scripts | `m.allow(stops, pace, slack)` works it out from the real route |

`simulateCurve` in `economy/model.ts` estimates how money grows. Half the time spent on side work gives: story done after about 7 hours, everything bought after about 14.2 hours, $226,000 earned in total. It assumes one story mission every half hour. This is a model, not a playtest.

## Decisions

- Start markers keep at least 8 m from each other and from every spot the story uses, so two prompts never compete.
- Homes and shops hide their prompt while a mission is waiting for the button next to them.
- **Calm mode** (`g.settings.calm`): no trouble starts and nobody comes after the player. Escapes become a rush to a place across campus, the ice cream escort has no couriers but melts, faster while the truck waits, and people the player has to catch up with drive gently and cannot get away. `m.calm` and `m.rush()` in `engine/steps.ts`.
- Drivers in missions ask `g.ai` first. If the vehicle has not moved after 2.5 s, a small built-in path follower takes over, so no mission can hang on a jammed car or on the AI stub.
- A stolen vehicle sells for scrap value, at most $220. Otherwise theft would beat every job.
- Being knocked out by another player costs nothing and keeps the mission (asked for in the net notes).
- Event sites, golf tees and baskets, and landing circles were chosen against the planted trees in `veg.bin`; a test repeats the check. Objects scattered at run time feel for trunks and walls with short rays. Landmark models that are not in the map data can still be in the way.
- `oval` in `places.ts` is the roadside under the oaks, where the story and races were tuned. The open lawn is `lawn`.
- Races drop parts of a route that go up a street and straight back down, so nobody meets the field head-on.
- In the ice cream escort (s07) Dot slows down once the player is 100 m behind, and more past 150 m. The mission fails after 25 s beyond 300 m. Before this the truck never waited and the limit was 14 s beyond 240 m, so one corner missed by 9 s failed 5 of 21 runs, and the countdown could not be beaten from further back. Now none of 21 fail, and the mistake costs ice cream instead. Driving off for good still fails.
- When couriers hunt the player (s11, s12), one of them close by counts half towards being boxed in, so it takes 8 s instead of 4, and a hint says to back out.
- **Contact never pays** (docs/PLAY.md). Chases are won by staying close, the escort by honking. Bumping, gadgets and knocked-over riders do nothing for the player, and chased cars do not break. Touching a mission opponent still brings no trouble for 1.5 s, so an accident cannot end a mission.
- Trouble no longer raises delivery pay, and people who jump aside do not count as near misses here. The AI still sends `nearMiss` for them (`src/ai/peds/people.ts`); it should not.
- **Goodwill for other systems.** The AI can let witnesses look away when `g.economy.goodwill` is high, and let shortcuts open. Gameplay does neither: witnesses and gates are not its own. People wave or shake their heads at the player on foot (`wave`, `annoyed`).
- Cargo uses collision bit 256, which nobody else uses. It touches its tray, the ground and buildings, never a vehicle, so it cannot disturb the driving. The tray is a rack behind a rider, the bed of a cart or pickup, or the roof.
- One jump alone no longer pays; it counts towards flow.
- Talking works while a mission runs: its clock stands still, and it goes on if the story is good. Fine and service end the mission, with the usual retry.
- `src/core/quiet.ts` covers three places. Gameplay also stays away from memorial stones, cemeteries, places of worship and the contemplative garden near Lagunita. The other systems may want the same list: it is `playful()` in `peace.ts`.
- Chased drivers slow down with time, so every chase ends within about three minutes if the player keeps up.
- `enter` takes the nearest vehicle. When that is not the one a mission wants, a second button names the right one.
- Conversations are always filmed from one side, so nobody swaps places on screen. Back skips a scene.
- No firearms anywhere.

## What gameplay expects from others

### Rooms

Gameplay owns the street prompt of every room in this table. It appears, or changes to "go in", as soon as the room exists, and calls `g.interiors.enter(id)`. So please register the room under this id, put its door at this position, and add no prompt of your own there.

Inside, gameplay asks `g.interiors.spot?.(id, name)` for the points in the last column (world coordinates, or `null`) and puts its own prompts there, with a radius of 1.8 m. A room counts as built when its first point exists. `src/gameplay/contract.ts` declares `spot`; `src/gameplay/town/inside.ts` says what each point does.

| Id | Room | Door x, z, heading | Points |
|---|---|---|---|
| `home-wilbur` | Wilbur double | 606.7, 338.5, 1.82 | `bed`, `wardrobe`, `shelf`, `desk` |
| `home-hill` | Faculty house on the hill | 510.5, 1299.3, -1.84 | `bed`, `wardrobe`, `shelf`, `desk` |
| `office` | Farm Run | 77.3, 508.3, -1.22 | `board`, `dot`, `shelf` |
| `cafe` | The café | -133.2, 379.3, -0.34 | `counter` |
| `shop-clothes` | Bookstore: clothes | 106.4, 334.5, -2.16 | `counter`, `mirror` |
| `shop-gadgets` | Machine shop | -148.0, 255.8, -1.28 | `counter` |
| `library` | The reading room | 50.7, 73.8, -0.62 | `seat`, `desk` |
| `tower` | The tower | 239.6, -56.4, 1.49 | `view` |
| `garage` | Garage | -1144.1, -511.0, 0.96 | `desk` |

What the points do: `bed` sleeps and saves, `wardrobe`, `mirror` and the clothes `counter` open the outfits, `shelf` opens the collections, `desk` saves at home, lists vehicles in the garage and starts lost and found in the library, `board` lists jobs, `dot` starts a delivery shift, `seat` reads for two hours, `view` is the deck of the tower. The exit is yours.

Nice to have: a place for each earned thing of the `room` set (`ROOM` in `collections.ts`, sixteen ids). `g.ui.feed('collections')` or `gp.collections.set('room')` says which are owned.

### Glider and camera

`src/gameplay/contract.ts` declares what the glider jobs look for: `g.player.glider` with `active` (in the air under the wing) and optionally `lend(on)` (hand the pack over for a job). If the real calls differ, only `glider.ts` needs a small change. The camera is used through the `photo` event and `g.gadgets.photo.add`.

A photo goal counts from 25 points. Goals that a photo fulfils are added to the event's `subjects`, so the album on the phone files them.

## Contracts

No changes to `src/core`, `package.json`, `index.html` or `src/style.css`. No new dependencies.

Things this relies on from others:

- Events: `airtime`, `drift`, `nearMiss`, `impact`, `gadgetHit`, `knocked`, `ko`, `busted`, `wasted`. Stunt scoring earns nothing until the vehicles system sends the first three.
- Prop kind `barrier`, screen grades `busted` and `wasted` (internal names only).
- Sounds: `notify`, `checkpoint`, `countdown`, `go`, `deliver`, `pickup`, `order`, `door`, `camera`, `gate`, `bells`, `purchase`, `collect`, `splash`, `missionPassed`, `missionFailed`. The audio branch has them.
- Blip icons: mission, job, race, delivery, activity, objective, vehicle, target, friend, enemy, guard, racer, gate, finish, search, camera, bus, person, pickup, drop, home, venture, bike, mechanic, clothes, gadget, food, fountain. In the ui branch, `enemy`, `guard`, `gate`, `finish`, `drop` and `venture` have no rule and land under "Places"; colours still show.
- Notice icons: cash, note, stunt, daily, acorn, photo, save, sleep, paint, upgrade, map.

## Not verified

- **The new models are plain.** Small objects and animals (`engine/things.ts`) are built from boxes, balls and cones. They read well from a few metres, but next to the rest of the world they look simple. Replacing one means changing one entry. Market, club fair, dance, picnic, concert, film night, cargo and flamingos were looked at in still pictures; pranks in progress, the disc golf course and the glider targets were not.
- `sit` is a chair pose, so seated crowds get a stool. A pose for sitting on the ground would suit the rugs.
- **How any of it looks.** No GPU here. This branch and the full merge were both booted in a software renderer: they start, mission 1 begins, and there are no errors. The opening conversation was looked at in still frames, on the merge, and is framed properly. The other scenes, markers and movement need a look on a real screen.
- **How hard it feels to a person.** The bots do not get lost, distracted or impatient. The clocks and gold times are a starting point.
- **Real wanted level and campus safety.** Missions that raise heat were tested with a fake. Only s07 was driven with the real one.
- **Real gadgets.** Gadget hits were sent as events, not thrown. The gadget system is still the stub.
- **Real network play.** Shared races were tested with two worlds joined by a fake connection.
- **Playing for hours.** The longest single run was about 18 minutes of game time.
- **A whole round of disc golf.** Rounds were played with a stand-in; with the real discs only the start of the course was tried, by a bot that throws badly. Par follows the lengths in the player notes.
- **The glider jobs** were played with a stand-in, because the wing is not connected yet.
- `net` has its own races behind chat commands. Keep whichever feels better; both can be present.
