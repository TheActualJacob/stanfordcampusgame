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
| Glider jobs | `activities/glider.ts` | Four landing targets and three parcels, from the balloon on the Oval or from Alta hill, with a lift in between |
| Bird count | `activities/census.ts` | Four minutes with Fen and `g.wildlife.census()` |
| Collections | `activities/collections.ts` | Stickers, room, outfits, vehicles driven, acorns, fountains, gold medals; on the phone and on the shelf at home |
| Scripted cameras | `engine/sight.ts`, `engine/marks.ts` | Finds a view of both faces past walls, props, cars, trunks, hedges and leaves, in the sun, with something nice behind them |
| Rooms | `town/inside.ts` | What the rooms of `src/interiors` need from gameplay, see below |
| Collecting | `activities/finds.ts` | 50 golden acorns, photo spots, fountains |
| Daily jobs | `activities/daily.ts` | Three a day, picked from the date, so everybody gets the same ones |
| Town | `town/` | Five homes and three ventures (`economy/property.ts`), mechanic, spray shop, clothes, gadgets, food, garage and valet |
| Money | `economy/` | Pay formulas, fees, income, save-safe wallet |
| Written up (`busted`) | `caught.ts`, `activities/service.ts` | Pay the fine, talk your way out (timing game), or a minute of community service. Emits `caught` |
| Wiped out (`wasted`) | `respawn.ts` | A sit-down and a smoothie at the nearest calm place |
| Places left alone | `peace.ts` | `isQuiet` plus memorials, cemeteries, places of worship, small children |
| Goodwill | `economy/goodwill.ts` | 0 to 100 on `g.economy.goodwill`. Anybody may call `addGoodwill(amount, reason)` |
| Flow | `activities/flow.ts` | Score for clean driving. Stand still for 3 s to bank it; a crash or a scared person ends it |
| Fragile cargo | `engine/load.ts`, `activities/fragile.ts` | Rigid bodies on the real load area of the vehicle (`spec.load`). Job "Handle with care" with five loads |
| Small objects | `engine/things.ts`, `engine/models.ts` | `m.prop(kind, at)` for things to hold, find and place; `m.place(kind, at)` for the world's own props with their colliders |
| Not being noticed | `engine/stealth.ts` | One bar, guards with changing rounds, noises, talk. Used by missions 3 and 5 |
| The far west | `activities/west.ts`, `r-dust` in `races.ts` | The long hole, first light, a night at the Dish, a dirt race |
| Mail | `mail.ts` | Everything nobody asked for. Waits while `g.net.inParty`, and while a mission, a job or a scene runs |
| Voice | `voice.ts` | What each speaker said in the last three minutes, so that nobody repeats a line |
| Co-op | `coop.ts` | Shared races and a small crew bonus on finished jobs |
| Phone | `phone.ts` | Jobs and missions (start, stop, retry, replay), today's challenges and progress, garage valet |

A new game opens with mission 1. A saved game starts in front of the last home.

## The first hour

Act 1 driven by the bot from an empty save, reading time not included:

| | At first | After the pacing pass | With missions 3 and 5 rebuilt |
|---|---|---|---|
| Mission 2, soup round | 8:43, longest step 6:07 | 5:21, longest step 2:45 | 5:23, longest step 2:46 |
| Mission 3, the yard | not timed | not timed | 5:44, longest step 2:39 |
| Mission 4, the chase | 4:22 | 1:35 to 3:46 in four runs | 3:32 |
| Mission 5 | 3:31, longest step the tail | 1:44 | 6:18, longest step 0:56 |
| Whole act | 43:51 | 32:38 and 34:41 | 33:40 |
| New jobs per mission | 5, 11, 5, 5, 2 | 4, 4, 5, 5, 6 | 5, 4, 5, 6, 6 |
| Money at the end | $3,412 | $3,206 | $3,234 |

Mission 5 is longer than before, but the objective changes more than a dozen times on the way.

What still feels thin:

1. **The middle of act 2** is mostly driving between people. Missions 7, 9 and 10 have good scenes and long roads.
2. **The warehouse** and the industrial corner beside it are only used in missions 5 and 13.

After each story mission a notice says what is new on the map, and during act 1 the route to the next person is set by itself. Long drives have small talk (`m.chatter`). When a mission ends more than 450 m from the next person, Lorraine offers a lift for $5 in the Farm Run app (`town/lift.ts`).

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
- Cargo uses collision bit 256, which nobody else uses. It touches its tray, the ground and buildings, never a vehicle, so it cannot disturb the driving. It stands in `spec.load`; racks that are too small get a board on top, and vehicles without a load area carry it on the roof. In the two closed vans nothing falls out, but it can still tip over. Things hold still until the felt push exceeds 60% of their friction (`GRIP`): without that, the physics engine lets a stack creep about a millimetre a second, and the length of the trip decided the result. Measured with the driving bot: gentle driving is gold on cart, pickup and van, harder driving costs a box or a cake tier.
- One jump alone no longer pays; it counts towards flow.
- Talking works while a mission runs: its clock stands still, and it goes on if the story is good. Fine and service end the mission, with the usual retry.
- `src/core/quiet.ts` covers three places. Gameplay also stays away from memorial stones, cemeteries, places of worship and the contemplative garden near Lagunita. The other systems may want the same list: it is `playful()` in `peace.ts`.
- Chased drivers slow down with time, so every chase ends within about three minutes if the player keeps up.
- `enter` takes the nearest vehicle. When that is not the one a mission wants, a second button names the right one.
- Conversations are always filmed from one side, so nobody swaps places on screen. Back skips a scene.
- **Deliveries go to a person** (`m.customer` in `engine/steps.ts`), in the story, on shifts and in "Handle with care". They wait beside the road, wave from 38 m and catch the bag.
- Nobody talks in the middle of a road, nothing is parked beside a mission vehicle (the enter key takes the nearest one), and after a scene the view turns to what to get on.
- **Nobody jumps from a building** (docs/PLAY.md, rule 8). A glider job only counts a flight that began on a hill or in the balloon, and a landing on a roof pays nothing. A car jump scores only if it left the ground, not a deck, roof or bridge (`footing.ts`). A picture of somebody falling is no album goal.
- No firearms anywhere.

## Missions 3 and 5

**Mission 3, the yard** (`story/yard.ts`). A fenced corner behind the workshops with a gate, a gap in the back, a desk and confiscated scooters. Three ways to the cart, all marked on the map:

- *Ask nicely.* Officer Pell asks three questions. The answers are in the radio talk on the way there. All three right: they wave you out.
- *The leaves.* Fen's cart takes you in, and both officers stay outside with Fen for 45 s.
- *Quietly.* Crouch, use what stands in the yard, set off the alarm of the brown car or press every button on the vending machine.

Being noticed brings two stars, never an end. In calm mode it brings nothing.

`Watch` in `engine/stealth.ts` is the general part: `new Watch(m, { guards, talk, onFull, reason? })`. A guard has several rounds and picks the next one, pauses and looks about, meets the other one to talk (and then sees only what is within 5 m), goes to noises (`noise(at, r)`; horns, gadgets and knocked-over props make them too) and turns when somebody runs within 8 m. All numbers are in `STEALTH`.

**Mission 5, the van** (`story/research.ts`). About four and a half minutes, something new every 25 s on average: he stops, comes straight back past you, waits for a guided tour, gets out, looks round three times. The three disguises play differently: the flag brings five visitors who hide you if you walk, the overalls hide whoever stands still, the jacket makes him ask for your opinion. The 2 km to the depot are cut. Measured with real traffic: 273 s from start to finish by the test bot.

## The far west

- **The long hole** (`longhole`, by day): 350 m of disc golf from the lake to the golf shop against Dev, who takes the path by bike. The line was searched against every planted tree. With the real discs the test bot throws 95 m, needs six on a par 6 and 1:53, about 14 s less than Dev.
- **First light** (`dawn`, 5:06 to 7:48): Fen names a bird that is really there (`g.wildlife.near`), rarest first. Running startles them.
- **A night at the Dish** (`dishnight`, 20:30 to 4:30): under the real dish at (-890, 2116). No road leads there, only paths, so a bike is best. The view is the aerial: clicks run together near a voice.
- **Dust to Dust** (`r-dust`): 1.4 km round the lake, 60% of it dirt, against three bikes.

The place `dish` in `places.ts` is the trailhead, 1.7 km east of the dish itself.

## Saving for something

`economy/goal.ts`. One goal at a time (`state.d.goal`), written as `veh:ebike`, `home:coop`, `gad:glider`, `look:tweed` or `kit:bag`. A new game starts with the e-bike for $900: Dot says so in the first scene, the bar is on the HUD while roaming until two goals are reached, later only when money comes in, and the Savings app shows its picture, the bar and the way. Choosing something too expensive in any shop makes it the goal. After a purchase the game suggests one thing to drive, one to live in and one to play with (`suggest()`).

- **Pictures:** `public/assets/gameplay/goals/*.webp`, taken in the game with `tools/assets/gameplay/goals.mjs` and cropped by `webp.py`. A vehicle without a picture still works.
- **Courier kit** (`economy/kit.ts`): six small things for $30 to $80 that change tips, patience, grip, breath and what the radar shows. Sold in the Savings app and at the job board in the office.
- **The shelf** at home fills by itself (rooms). Juno writes when the first, third, sixth and twelfth medal stand on it (`SHELF` in `town/inside.ts`).

## Regulars

`story/regulars.ts` is the text, `activities/regulars.ts` the machinery, `state.d.people` the memory.

- Twelve people, five deliveries each. Nell is known after mission 1 and Teo after mission 2. The others are met through somebody (`meets`), or after a story mission at the latest (`from`).
- One of them writes when the player has had `CALLING` seconds to themselves: 20 after the first mission, 30 after others, 70 after a delivery. One text at a time. The one who waited longest goes first, and only at an hour that suits the delivery (`hours`).
- A delivery cannot fail by being late. It is remembered: the next greeting is `good`, `late` or `hurt`.
- Between deliveries they stand at home or at one of their `haunts` by the hour. Saying hello is worth one goodwill, three times a day. A third of the orders in a shift come from people you know (`CALLING.shift`).
- The fifth delivery leaves something for the shelf (`gift:<id>`, set "From people"). Mabel's stand stays open at White Plaza from 10 to 16. Ines's last one lights a comet over the hills.
- To add a delivery, add a `Beat`. `tests/gameplay.people.test.ts` plays all of them and checks that everybody who speaks is there.

## What gameplay expects from others

### Rooms

`src/interiors` owns the rooms and everything in them. Gameplay owns who may go in and what is for sale.

| Site | Room | Outside | At the counter |
|---|---|---|---|
| `prop:wilbur` | `dorm` | "Go in" once it is yours | |
| `prop:evgr` | `flat` | "Go in" once it is yours, before that the offer to buy | |
| `shop:gadgets` | `gear` | "Go in" | Machine shop |
| `shop:clothes` | `outfit` | "Go in" | Clothes |
| `food:corner` | `cafe` | no prompt of its own, only the mark on the map | Corner cafe |

- The list is `ROOM_OF` in `town/doors.ts`. Gameplay moves these prompts to the real doors as soon as `g.interiors.list()` has them, and calls `g.interiors.enter(id)`. Called from inside a room, the same site opens its menu.
- **`gp.service`** (`RoomService` in `town/inside.ts`) is the stable interface for rooms: `sleep(room)` and `open('gadgets' | 'clothes' | 'cafe' | 'garage' | 'shelf' | 'jobs')`. `src/interiors/service.ts` uses it, and reads what the player owns from `gp.kit.state.d` for the shelves and bays.
- The co-op, Row and hill homes and all other food places have no room. Their labels say "sleep, save, garage" or "food", and a test checks that nothing else promises one.
- Every home has a place at the kerb where a vehicle can be put away from the driver's seat.

Gameplay adds these to spots the rooms already have:

| Room | Spot | What happens |
|---|---|---|
| `dorm`, `flat` | `shelf` | The camera goes to the shelf and the list of finds opens |
| `office` | `board` | The job board: start a delivery shift, or set a waypoint to any open job |
| `library` | `desk` | Lost and found. Reading for 8 s also counts, and makes everybody stop looking for you |
| `garage` | `bench` (theirs) | The garage menu can also put away what stands outside the door |
| tower deck | none | The first visit pays $100 |

### Phone

`MissionInfo.text` holds what the next person in the story writes (`story/calls.ts`). The phone still says "Come and find me, I will explain." for everybody; it could use this instead.

### While friends play a party game

`g.net.inParty` stops everything that speaks up by itself: starting points and story people, texts from regulars, shop prompts, the savings bar, mission starts (also from the phone). Messages that come up meanwhile wait in `kit.mail` and arrive afterwards, one every six seconds, eight at most. The same mailbox holds news, texts and offers back during missions, jobs and scenes, and homes are not "for sale" then. Anything new that nobody asked for should use `kit.mail.post()`; what the player just achieved uses `kit.mail.result()`, which only waits for parties.

### Nobody says a thing twice

`kit.voice` remembers every line for three minutes, per speaker. Background talk leaves out lines that are still fresh, a scene that starts again after a retry goes on where it was, and random remarks use `voice.take()`, which gives an unused one or nothing. Write at least as many remarks as people who will make them.

### Camera

A photo goal counts from 25 points. Goals that a photo fulfils are added to the event's `subjects`, so the album on the phone files them.

### Objects still missing

All 44 small objects have a proper shape now (`engine/models.ts`, built with `src/interiors/kit`). They have no colliders. What would still help, most useful first:

1. **`g.props.place` with a colour and a tilt.** Bins for sorting need three given colours, and fallen scooters have to lie down. Both use my own models because of this.
2. **Placed lamps that shine.** `place('lamp_path', ...)` stands there dark: only lamps of the map get light. Night scenes at the lake and in the hills would gain a lot.
3. **A sandwich board with free text.** The one that exists always says "soup of the day".
4. **A stage and a film screen** for the lawn, with colliders. Mine are only to look at.
5. **A sign on a post** with free text as a prop. Mine has the text but nothing to bump into.
6. **A pose for sitting on the ground.** `sit` is a chair pose, so people on rugs and at the lake sit on nothing or on a stool.

### Small things for others

- **Rooms:** the bell at the library desk has `r: 0.9`, but the counter keeps people 1.0 to 1.2 m away on the visitors' side. Gameplay adds 0.35 to its own prompt there.

- **UI:** a line of speech stays on screen for a few seconds after a scene was skipped. There is no call to clear it; `ui.hush()` would do.

## Contracts

No changes to `src/core`, `package.json`, `index.html` or `src/style.css`. No new dependencies.

Things this relies on from others:

- Events: `airtime`, `drift`, `nearMiss`, `impact`, `gadgetHit`, `knocked`, `ko`, `busted`, `wasted`. Stunt scoring earns nothing until the vehicles system sends the first three.
- Prop kind `barrier`, screen grades `busted` and `wasted` (internal names only).
- Sounds: `notify`, `checkpoint`, `countdown`, `go`, `deliver`, `pickup`, `order`, `door`, `camera`, `gate`, `bells`, `purchase`, `collect`, `splash`, `missionPassed`, `missionFailed`. The audio branch has them.
- Blip icons: mission, job, race, delivery, activity, objective, vehicle, target, friend, enemy, guard, racer, gate, finish, search, camera, bus, person, pickup, drop, home, venture, bike, mechanic, clothes, gadget, food, fountain. In the ui branch, `enemy`, `guard`, `gate`, `finish`, `drop` and `venture` have no rule and land under "Places"; colours still show.
- Notice icons: cash, note, stunt, daily, acorn, photo, save, sleep, paint, upgrade, map.

## Not verified

- **How any of it looks.** No GPU here. This branch and the full merge were both booted in a software renderer: they start, mission 1 begins, and there are no errors. The opening conversation was looked at in still frames, on the merge, and is framed properly. The other scenes, markers and movement need a look on a real screen.
- **How hard it feels to a person.** The bots do not get lost, distracted or impatient. The clocks and gold times are a starting point.
- **Real wanted level and campus safety.** Missions that raise heat were tested with a fake. Only s07 was driven with the real one.
- **Real network play.** Shared races were tested with two worlds joined by a fake connection.
- **Playing for hours.** The longest single run was about 18 minutes of game time.
- **A whole round of disc golf.** Rounds were played with a stand-in; with the real discs only the start of the course was tried, by a bot that throws badly. Par follows the lengths in the player notes.
- **The glider jobs by hand.** An autopilot flew every target and parcel with the real wing and air, in 100 to 200 seconds each, landing 6 to 22 m from the middle.
- `net` has its own races behind chat commands. Keep whichever feels better; both can be present.
