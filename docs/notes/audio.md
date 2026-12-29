# Audio

Everything in `src/audio/`. All sound is computed in code: no audio files, no new dependencies, no edits to shared files.

**Nobody has listened to any of this.** It was written and measured in a container without speakers. Levels, tuning, loudness, clicks and CPU cost are measured; whether it is pleasant is not. Start with the listening room below.

## How to listen

- `npm run dev`, then open `http://localhost:5199/src/audio/dev/listen.html`. It plays any section of any song, every engine with sliders, and every sound, through the game's own code. It is not part of the production build.
- In the game: get in a car. Q or D-pad left changes station. The phone's Radio app calls `g.audio.setStation` and works on foot.

## What exists

| Part | Where | In short |
|---|---|---|
| Stage | `engine/` | Context created on the first gesture, suspended when the tab is hidden. Voice pool with priorities, distance, pan, doppler, occlusion by buildings, reverb that follows the surroundings, ducking, limiter. |
| Sounds | `sfx/` | 265 ids, rendered once in a worker in the first seconds after load (under 60 MB unpacked, checked by a test; kept as 16-bit numbers, half of that, see `memory.md`). |
| Vehicles | `vehicles/` | One AudioWorklet drives up to 12 vehicles: combustion, electric and rolling models with gears, tyres, wind, damage and wet roads. Horns per class, chirps and bells for campus safety. |
| Radio | `radio/` | Six stations, composed in the worker and played by an AudioWorklet synthesiser. |
| World | `world/` | Wind, leaves, city, crickets, rain, fountains, streams, birds by hour, crowd, leaf blower, sprinklers, train, plane, thunder, tower bells, footsteps, flow, campus safety, quiet places, and reactions to the events in `g.events`. |

Without WebAudio (Node tests, old browsers) every call is accepted and does nothing audible. If the worker or a worklet fails to load, a warning is logged and the rest keeps working.

## Kind by design

How `docs/PLAY.md` sounds. `tests/audio.kind.test.ts` checks these rules.

- **People** are surprised, not hurt: "oop", "whoa", a soft landing, two seconds later they pat the dust off and grumble or laugh. No screams, no thuds of fists.
- **Cars** give up: bonnet, two coughs, steam, often a horn that sticks and sags, sometimes a wheel that rolls off and settles like a coin.
- **Bursts** are soda: they climb and fizz. Nothing that bursts, pops or launches has a sharp start or energy below 60 Hz.
- **Campus safety** chirps twice and waits. Siren loops are silent for more than 60% of the time and quieter than a car horn. Officers on bicycles ring a bell. The nearest car with its lights on uses a megaphone every 14 to 26 seconds while you have trouble. The fire engine rings a hand bell.
- **Stings:** "written up" is a pen, a stamp and a shrug from a tuba. "Wiped out" is a slide whistle, a spring and cushions. A failed job gets a muted trombone. Each trouble level is a clipboard with one more tick.
- **Quiet places** (`src/core/quiet.ts`): over the last 45 m the radio drops to 6%, the city to 8%, crowd talk to nothing. Presenters, comic voices, stuck horns, chirps, the megaphone, leaf blower, train and plane stay away. Wind, leaves, birds and the tower bells carry on.
- **Radio text** was read line by line. Adverts and bulletins about theft, a confession and the police are gone, as are names that touched real people or offices. All music is instrumental, so there are no lyrics.

Old ids still work and now mean something gentler:

| Old | Now |
|---|---|
| `explosion`, `explosion.small` | `soda.geyser`, `soda.burst` |
| `car.wreck` | `car.breakdown` |
| `hit.punch`, `hit.kick` | `hit.pat`, `hit.ball` |
| `voice.scream`, `voice.angry` | `voice.whoa`, `voice.grumble` |
| `police.radio`, `siren.whoop`, `horn.police` | `safety.radio`, `siren.chirp`, `horn.cruiser` |
| `gadget.firework`, `gadget.zap` | `gadget.fizz`, `gadget.buzzer` |
| `ui.camera` | `camera.shutter` |

## Sounds waiting for their owners

These are played when you call them. Audio already covers the events `dodged`, `photo`, `goodwill`, `flow` and `caught`, so do not play those again.

| For | Call |
|---|---|
| Camera zoom | `play('camera.zoom')` while the lens moves, `set({ rate })` for speed, then `stop()`. `camera.focus` when it locks. |
| Shutter | Nothing if you send `photo`. An extra `play('ui_shutter')` within 0.7 s is dropped. |
| Animals you can photograph | `bird.*`, `owl.*`, `deer.snort`, `squirrel` at the animal. The best subject of a photo also answers once. |
| Frisbee | `frisbee.fly` with `pos` set to the disc's object, stop on landing. `disc.chains` for the basket, `disc.tray` for the rim, `hit.wood` for trees. Throw and catch come from the gadget events. |
| Paraglider | `glider.open`, then `glider.wind` with `rate` from 0.7 to 1.5 by speed. `vario.up` with `rate = 1 + climb / 5` (m/s) raises pitch and pace together, `vario.down` when sinking. |
| Kite | `kite.flutter` at the kite, `rate` by wind. |
| Cargo | `cargo.wobble` and `cargo.slosh` as it shifts (at most four a second), `cargo.fall` when lost. |
| Party games | `party.join`, `countdown`, `party.whistle`, `party.score`, `party.score.other`, `party.freeze`, `party.thaw`, `party.whistle.end`. |
| Cart ball | `ball.bounce` with `volume` by speed, `crowd.sport` as a loop at the pitch, `crowd.goal` on a goal. |
| Hands | `highfive`, `door.knock`, `note.stick`, `page.turn`, `duck.squeak`. |
| Community service | `service.recycle`, `service.water` (loop), `service.sweep`. |

## Radio

| id | Name | Style |
|---|---|---|
| `palm` | Palm Drive FM | Synthwave, 98 to 114 bpm |
| `stacks` | The Stacks | Lo-fi hip-hop, 74 to 86 bpm, swung |
| `fountain` | Fountain Hop 99 | Disco and funk, 112 to 121 bpm |
| `dish` | The Dish | Atmospheric drum and bass, 171 to 175 bpm |
| `office` | Office Hours | Baroque chamber music, no drums |
| `lowtide` | Low Tide 1650 | Surf rock, 150 to 168 bpm |

- **Shared clock.** Programmes depend only on the time: `g.net.now()` in a session, wall time alone. Each block is four songs and four talk breaks. Songs are new for every seed and do not run out; titles come from lists of 12 to 14 per station, so titles repeat with different music.
- **Where it plays.** In any motor vehicle, on the phone (thinner sound), and from a car you just left (muffled, up to 48 m or 40 s). Bicycles, e-bikes, scooters and skateboards have no radio. Each car remembers its station; a new car plays whatever the last driver left on, unless you turned the radio off. The title screen plays Palm Drive FM quietly.
- **Presenters** are subtitles. They stay silent while a mission is active.
- **`radio` event.** Sent with the station name when tuning. About four seconds later, and at each new song, it is sent again with the same station id and `name` set to "Title, Artist", so the HUD line shows what is playing.
- **`g.audio.nowPlaying`** is an extra beyond the contract (`FullAudioApi` in `system.ts`): station, title, artist, start and end.

## Settings read

| Key | Default | Effect |
|---|---|---|
| `volume.*` | | Squared, so sliders feel even. Interface and ambience follow `sfx`. |
| `radioText` | on | Set to `false` to hide presenter subtitles. |
| `radioVoice` | off | Set to `true` to have them read aloud with the browser's speech synthesis. |

The last two are plain extra keys in `Settings`; there is no menu entry for them yet.

## Tuning

| To change | Edit |
|---|---|
| Loudness, range, priority of one sound | its entry in `sfx/*.ts` (`volume`, `ref`, `max`, `priority`, `limit`) |
| Other names for a sound | `ALIASES` in `sfx/catalogue.ts` |
| Bus levels, pause and menu behaviour, limiter | `engine/mixer.ts` |
| Voices per quality level | `VOICES` in `engine/stage.ts`, `SLOTS` in `vehicles/manager.ts` |
| Engine character | `vehicles/profiles.ts` |
| Loudness of a station | `trim` in `radio/stations/index.ts` |
| Balance inside a station | the `gain`, `reverb`, `pan` of each track at the end of `compose` in `radio/stations/<id>.ts` |
| Instruments and drum kits | `radio/synth/patches.ts`, `radio/synth/kits.ts` |
| Chords, rhythms, song form, tempo | the constants at the top of each station file |
| What presenters say | `radio/scripts.ts` (words are checked by `tests/audio.kind.test.ts`) |
| Who reacts how to being bumped, dodging, photos, goodwill | `world/reactions.ts` |
| Reach and depth of the quiet places | `HUSH` in `world/quiet.ts`, `hush` in `radio/player.ts`, `bedLevels` |
| Megaphone and bell timing | `world/safety.ts` |
| Car, phone and outside filtering | `place` in `radio/player.ts` |
| Weather and time of day beds, birds | `bedLevels`, `birdRate` in `world/ambience.ts` |
| Tower bells | `world/bells.ts` |

## Decisions

- **Radio key.** Nothing in the baseline or on the other branches handled `radio`, so audio does, in `late()`. If another system calls `setStation` or `nextStation` in the same frame, audio leaves the key alone. A radio wheel that opens on press and chooses on release would still get one extra step on press: remove the `pressed('radio')` line in `radio/player.ts` if you add one.
- **Double announcements.** An event and a direct `play` of the same unpositioned sound within a fraction of a second play once. For example the `missionEnd` event and `play('missionPassed')`.
- **Footsteps** are worked out from movement until the first `footstep` event arrives, then only events are used.
- **Lenient ids.** `play` accepts variations such as `ui_ok`, `uiClick`, `sfx/door-open`. Unknown ids are silent and logged once at debug level.
- **Flow notes** rise one step for each drift, jump or near miss of your own vehicle, and start over after nine seconds, a scare or the `flow` event. Only the end of a run has an event, so the build-up is audio's own count.
- **Photo scores** are read as 0 to 100: 40 gets a small chime, 75 a big one. If scores use another scale, change `photoChime` in `world/reactions.ts`.
- **Tower bells** ring a short original phrase and one stroke per hour of game time; at night the strokes are softer and the phrase is skipped.

## Measured

- Main thread: 0.20 ms per frame on average in the full game beside Memorial Church; 0.26 ms, and 0.40 ms at the 95th percentile, in an earlier test with 20 vehicles, 16 people and the radio on. Headless Chromium on a 4-core container, budget 0.5 ms.
- Audio thread: roughly 25 to 95 ms of CPU per second of audio for a station and 4 to 15 ms per vehicle, same machine.
- Whole songs average between -15 and -17 LUFS on every station. The full mix with 12 engines, a soda geyser, a crash, a goal and the radio stays below full scale.
- Instruments are within 14 cents of pitch, except four that are detuned on purpose.
- Basses land on the chord root at chord changes and melodies stay inside the chord's scale, on every seed tested.
- The production build was served and played all six stations.

Tests: `tests/audio.*.test.ts`. `audio.browser` renders the real worklets in Chromium and is skipped where no browser is installed.

## Not verified, and known gaps

- Nothing has been judged by ear: musical quality, realism of engines and voices, comfort over a long session, balance of radio against engine.
- Not tried on a Mac, in Safari, in Firefox, on phones or with Bluetooth output. Only headless Chromium was available.
- The fallbacks for a worker or worklet that fails to load are written but were not exercised in a browser.
- `radioVoice` was not tried; the container has no voices installed. Browser speech bypasses the mixer, so it is not muffled or ducked, and is only cut off when the station changes.
- Two players in one session hearing the same song was tested through the clock function, not with two connected clients.
- Whether the comic sounds are funny. That needs ears.
- The sounds in "Sounds waiting for their owners" were rendered, measured and played once each on the listening page in headless Chromium, but not inside their activities, which did not exist yet.
- Voices are synthetic babble without words. Mission dialogue is not spoken.
- Radios in other people's cars are silent.
- The leaf blower, train and plane are timed on each player's own machine, so players in a session hear them at different moments.
- The non-violent update was built on `integration` as of commit 1dbb44f.

## Contract additions

None required. Uses the additions in `docs/PLAY.md`. `nowPlaying`, `radioText` and `radioVoice` are optional extras.

## Every sound id

`g.audio.play(id, { pos, volume, rate, loop, bus })`. Pass an `Object3D` or a live vector to follow something. "Heard within" applies when `pos` is given. Surfaces for `step.*` match `Surface`, plus `carpet` and `tile`.

265 ids.

**Interface**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `ui.hover` | ui |  | 1 | everywhere |
| `ui.click` | ui |  | 1 | everywhere |
| `ui.select` | ui |  | 1 | everywhere |
| `ui.back` | ui |  | 1 | everywhere |
| `ui.open` | ui |  | 1 | everywhere |
| `ui.close` | ui |  | 1 | everywhere |
| `ui.error` | ui |  | 1 | everywhere |
| `ui.notify` | ui |  | 1 | everywhere |
| `ui.message` | ui |  | 1 | everywhere |
| `ui.tick` | ui |  | 1 | everywhere |
| `ui.type` | ui |  | 4 | everywhere |
| `ui.map` | ui |  | 2 | everywhere |
| `ui.waypoint` | ui |  | 1 | everywhere |

**Phone**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `phone.ring` | ui | yes | 1 | everywhere |
| `phone.vibrate` | ui |  | 1 | everywhere |
| `phone.dial` | ui |  | 1 | everywhere |
| `phone.hangup` | ui |  | 1 | everywhere |

**Money, progress, stings, trouble**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `cash.gain` | ui |  | 1 | everywhere |
| `cash.spend` | ui |  | 1 | everywhere |
| `pickup` | ui |  | 1 | everywhere |
| `collect` | ui |  | 1 | everywhere |
| `unlock` | ui |  | 1 | everywhere |
| `heal` | ui |  | 1 | everywhere |
| `checkpoint` | ui |  | 1 | everywhere |
| `countdown` | ui |  | 1 | everywhere |
| `countdown.go` | ui |  | 1 | everywhere |
| `timer.warn` | ui |  | 1 | everywhere |
| `sting.start` | music |  | 1 | 110 m |
| `star.clear` | ui |  | 1 | everywhere |
| `sting.busted` | music |  | 1 | 110 m |
| `sting.wasted` | music |  | 1 | 110 m |
| `sting.failed` | music |  | 1 | 110 m |
| `sting.passed` | music |  | 1 | 110 m |
| `star.1` | ui |  | 1 | everywhere |
| `star.2` | ui |  | 1 | everywhere |
| `star.3` | ui |  | 1 | everywhere |
| `star.4` | ui |  | 1 | everywhere |
| `star.5` | ui |  | 1 | everywhere |
| `ticket.write` | ui |  | 2 | everywhere |
| `ticket.stamp` | ui |  | 1 | everywhere |

**Camera and album**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `camera.shutter` | ui |  | 1 | everywhere |
| `camera.zoom` | ui | yes | 1 | everywhere |
| `camera.focus` | ui |  | 1 | everywhere |
| `photo.good` | ui |  | 1 | everywhere |
| `photo.great` | ui |  | 1 | everywhere |
| `page.turn` | ui |  | 3 | everywhere |

**Disc golf, gliders, kites**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `frisbee.throw` | sfx |  | 3 | 110 m |
| `frisbee.fly` | sfx | yes | 1 | 60 m |
| `frisbee.catch` | sfx |  | 3 | 110 m |
| `disc.chains` | sfx |  | 3 | 198 m |
| `disc.tray` | sfx |  | 2 | 154 m |
| `glider.open` | sfx |  | 1 | 110 m |
| `glider.wind` | sfx | yes | 1 | 132 m |
| `vario.up` | ui | yes | 1 | everywhere |
| `vario.down` | ui | yes | 1 | everywhere |
| `kite.flutter` | sfx | yes | 1 | 90 m |

**Goodwill and flow**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `goodwill.up` | ui |  | 1 | everywhere |
| `goodwill.down` | ui |  | 1 | everywhere |
| `flow.build` | ui |  | 1 | everywhere |
| `flow.bank` | ui |  | 1 | everywhere |
| `flow.break` | ui |  | 1 | everywhere |

**Party games**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `party.whistle` | ui |  | 1 | everywhere |
| `party.whistle.end` | ui |  | 1 | everywhere |
| `party.score` | ui |  | 1 | everywhere |
| `party.score.other` | ui |  | 1 | everywhere |
| `party.join` | ui |  | 1 | everywhere |
| `party.freeze` | ui |  | 1 | everywhere |
| `party.thaw` | ui |  | 1 | everywhere |
| `ball.bounce` | sfx |  | 3 | 160 m |
| `crowd.sport` | ambience | yes | 1 | 200 m |
| `crowd.goal` | ambience |  | 1 | 260 m |

**Cargo and community service**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `grill.sizzle` | sfx | yes | 1 | 30 m |
| `cargo.wobble` | sfx |  | 4 | 110 m |
| `cargo.slosh` | sfx |  | 3 | 110 m |
| `cargo.fall` | sfx |  | 2 | 110 m |
| `service.recycle` | sfx |  | 4 | 110 m |
| `service.water` | sfx | yes | 1 | 30 m |
| `service.sweep` | sfx |  | 3 | 110 m |

**Hands and props**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `highfive` | sfx |  | 3 | 110 m |
| `dustoff` | sfx |  | 3 | 110 m |
| `door.knock` | sfx |  | 2 | 110 m |
| `note.stick` | sfx |  | 3 | 110 m |
| `duck.squeak` | sfx |  | 5 | 110 m |

**Breakdowns and soda**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `soda.geyser` | sfx |  | 2 | 260 m |
| `soda.burst` | sfx |  | 3 | 160 m |
| `steam.hiss` | sfx |  | 2 | 140 m |
| `car.breakdown` | sfx |  | 3 | 180 m |
| `horn.stuck` | sfx |  | 3 | 160 m |
| `wheel.roll` | sfx |  | 2 | 90 m |
| `car.backfire` | sfx |  | 3 | 70 m |
| `tyre.burst` | sfx |  | 2 | 154 m |

**Campus safety**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `bike.bell` | sfx |  | 1 | 154 m |
| `siren.chirp` | sfx |  | 2 | 170 m |
| `siren.wail` | sfx | yes | 1 | 200 m |
| `siren.yelp` | sfx | yes | 1 | 200 m |
| `siren.hilo` | sfx | yes | 1 | 200 m |
| `siren.fire` | sfx | yes | 1 | 200 m |
| `alarm.car` | sfx | yes | 1 | 110 m |
| `safety.radio` | voice |  | 3 | 45 m |
| `safety.megaphone` | voice |  | 4 | 150 m |

**Vehicles**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `car.door.open` | sfx |  | 2 | 88 m |
| `car.door.close` | sfx |  | 3 | 110 m |
| `truck.door.close` | sfx |  | 2 | 132 m |
| `bus.door` | sfx |  | 1 | 132 m |
| `car.locked` | sfx |  | 2 | 88 m |
| `car.unlock` | sfx |  | 1 | 110 m |
| `car.start` | sfx |  | 3 | 110 m |
| `car.start.electric` | sfx |  | 1 | 66 m |
| `car.stop` | sfx |  | 1 | 110 m |
| `car.gear` | sfx |  | 3 | 88 m |
| `car.brake.air` | sfx |  | 1 | 176 m |
| `car.land` | sfx |  | 3 | 154 m |
| `car.nitro` | sfx |  | 1 | 132 m |
| `bike.crash` | sfx |  | 3 | 132 m |
| `truck.reverse` | sfx | yes | 1 | 70 m |

**Horns**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `horn.compact` | sfx | yes | 1 | 260 m |
| `horn.sedan` | sfx | yes | 1 | 260 m |
| `horn.sports` | sfx | yes | 1 | 260 m |
| `horn.suv` | sfx | yes | 1 | 260 m |
| `horn.pickup` | sfx | yes | 1 | 260 m |
| `horn.van` | sfx | yes | 1 | 260 m |
| `horn.bus` | sfx | yes | 1 | 260 m |
| `horn.truck` | sfx | yes | 1 | 260 m |
| `horn.fire` | sfx | yes | 1 | 260 m |
| `horn.cruiser` | sfx | yes | 1 | 260 m |
| `horn.cart` | sfx | yes | 1 | 260 m |
| `horn.motorcycle` | sfx | yes | 1 | 260 m |
| `horn.scooter` | sfx | yes | 1 | 260 m |
| `horn.train` | sfx | yes | 1 | 4000 m |

**Impacts**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `crash.small` | sfx |  | 4 | 154 m |
| `crash.medium` | sfx |  | 4 | 220 m |
| `crash.big` | sfx |  | 3 | 400 m |
| `crash.scrape` | sfx | yes | 1 | 132 m |
| `glass.break` | sfx |  | 3 | 154 m |
| `glass.crack` | sfx |  | 3 | 110 m |
| `glass.bottle` | sfx |  | 2 | 110 m |
| `hit.body` | sfx |  | 4 | 110 m |
| `hit.pat` | sfx |  | 4 | 88 m |
| `hit.ball` | sfx |  | 3 | 132 m |
| `hit.soft` | sfx |  | 3 | 110 m |
| `hit.wood` | sfx |  | 3 | 132 m |
| `hit.metal` | sfx |  | 3 | 154 m |
| `hit.sign` | sfx |  | 2 | 154 m |
| `hit.plastic` | sfx |  | 3 | 132 m |
| `hit.foliage` | sfx |  | 3 | 110 m |
| `hit.hydrant` | sfx |  | 1 | 198 m |
| `whoosh` | sfx |  | 3 | 154 m |
| `whoosh.fast` | sfx |  | 3 | 154 m |
| `nearmiss` | sfx |  | 2 | 154 m |
| `throw` | sfx |  | 3 | 154 m |

**People**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `voice.oof` | voice |  | 4 | 60 m |
| `voice.yelp` | voice |  | 6 | 60 m |
| `voice.whoa` | voice |  | 6 | 60 m |
| `voice.hey` | voice |  | 6 | 60 m |
| `voice.grunt` | voice |  | 4 | 60 m |
| `voice.gasp` | voice |  | 3 | 60 m |
| `voice.laugh` | voice |  | 5 | 60 m |
| `voice.giggle` | voice |  | 4 | 60 m |
| `voice.sigh` | voice |  | 4 | 60 m |
| `voice.talk` | voice |  | 5 | 60 m |
| `voice.ask` | voice |  | 4 | 60 m |
| `voice.grumble` | voice |  | 6 | 60 m |
| `voice.cheer` | voice |  | 6 | 60 m |
| `crowd.murmur` | ambience | yes | 1 | 80 m |
| `crowd.cheer` | ambience |  | 2 | 250 m |
| `crowd.gasp` | ambience |  | 2 | 264 m |
| `crowd.applause` | ambience |  | 2 | 264 m |
| `crowd.laugh` | ambience |  | 2 | 120 m |

**Movement**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `step.asphalt` | sfx |  | 4 | 28 m |
| `step.asphalt.run` | sfx |  | 4 | 28 m |
| `step.concrete` | sfx |  | 4 | 28 m |
| `step.concrete.run` | sfx |  | 4 | 28 m |
| `step.brick` | sfx |  | 4 | 28 m |
| `step.brick.run` | sfx |  | 4 | 28 m |
| `step.grass` | sfx |  | 4 | 28 m |
| `step.grass.run` | sfx |  | 4 | 28 m |
| `step.turf` | sfx |  | 4 | 28 m |
| `step.turf.run` | sfx |  | 4 | 28 m |
| `step.dirt` | sfx |  | 4 | 28 m |
| `step.dirt.run` | sfx |  | 4 | 28 m |
| `step.sand` | sfx |  | 4 | 28 m |
| `step.sand.run` | sfx |  | 4 | 28 m |
| `step.gravel` | sfx |  | 4 | 28 m |
| `step.gravel.run` | sfx |  | 4 | 28 m |
| `step.wood` | sfx |  | 4 | 28 m |
| `step.wood.run` | sfx |  | 4 | 28 m |
| `step.metal` | sfx |  | 4 | 28 m |
| `step.metal.run` | sfx |  | 4 | 28 m |
| `step.water` | sfx |  | 4 | 28 m |
| `step.water.run` | sfx |  | 4 | 28 m |
| `step.carpet` | sfx |  | 4 | 28 m |
| `step.carpet.run` | sfx |  | 4 | 28 m |
| `step.tile` | sfx |  | 4 | 28 m |
| `step.tile.run` | sfx |  | 4 | 28 m |
| `land` | sfx |  | 3 | 88 m |
| `jump` | sfx |  | 3 | 66 m |
| `splash` | sfx |  | 3 | 154 m |
| `splash.big` | sfx |  | 2 | 264 m |
| `swim` | sfx |  | 3 | 88 m |

**Gadgets and items**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `gadget.empty` | sfx |  | 2 | 154 m |
| `gadget.balloon` | sfx |  | 2 | 154 m |
| `gadget.balloon.hit` | sfx |  | 4 | 154 m |
| `gadget.cannon` | sfx |  | 3 | 154 m |
| `gadget.cannon.hit` | sfx |  | 3 | 154 m |
| `gadget.foam` | sfx | yes | 1 | 154 m |
| `gadget.foam.hit` | sfx |  | 3 | 154 m |
| `gadget.paint` | sfx |  | 3 | 154 m |
| `gadget.paint.hit` | sfx |  | 4 | 154 m |
| `gadget.fizz` | sfx |  | 2 | 154 m |
| `gadget.airhorn` | sfx |  | 1 | 154 m |
| `gadget.buzzer` | sfx |  | 3 | 154 m |
| `gadget.bubble` | sfx |  | 3 | 154 m |
| `gadget.sticky` | sfx |  | 3 | 154 m |
| `gadget.pop` | sfx |  | 3 | 154 m |
| `gadget.skateboard` | sfx |  | 3 | 154 m |
| `gadget.whistle` | sfx |  | 1 | 154 m |
| `eat` | sfx |  | 2 | 66 m |
| `drink` | sfx |  | 2 | 66 m |
| `coffee` | sfx |  | 1 | 88 m |
| `repair` | sfx |  | 2 | 132 m |
| `spray` | sfx |  | 1 | 110 m |
| `gadget.glitter` | sfx |  | 2 | 154 m |
| `gadget.tennis` | sfx |  | 3 | 110 m |
| `gadget.tennis.hit` | sfx |  | 3 | 110 m |
| `gadget.slip` | sfx |  | 2 | 110 m |
| `gadget.grapple` | sfx |  | 1 | 110 m |

**Birds and animals**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `bird.chickadee` | ambience |  | 3 | 110 m |
| `bird.junco` | ambience |  | 3 | 110 m |
| `bird.finch` | ambience |  | 3 | 110 m |
| `bird.dove` | ambience |  | 3 | 110 m |
| `bird.jay` | ambience |  | 3 | 110 m |
| `bird.crow` | ambience |  | 3 | 180 m |
| `bird.woodpecker` | ambience |  | 3 | 160 m |
| `bird.owl` | ambience |  | 3 | 180 m |
| `bird.mallard` | ambience |  | 2 | 110 m |
| `bird.heron` | ambience |  | 2 | 110 m |
| `bird.hawk` | ambience |  | 2 | 220 m |
| `bird.quail` | ambience |  | 2 | 110 m |
| `bird.hummingbird` | ambience |  | 2 | 30 m |
| `owl.barn` | ambience |  | 2 | 110 m |
| `owl.screech` | ambience |  | 2 | 160 m |
| `owl.burrowing` | ambience |  | 2 | 140 m |
| `deer.snort` | sfx |  | 2 | 60 m |
| `dog.bark` | ambience |  | 3 | 140 m |
| `squirrel` | ambience |  | 2 | 40 m |

**Beds and weather**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `amb.crickets` | ambience | yes | 1 | 220 m |
| `amb.wind` | ambience | yes | 1 | 110 m |
| `amb.leaves` | ambience | yes | 1 | 110 m |
| `amb.city` | ambience | yes | 1 | 110 m |
| `amb.rain` | ambience | yes | 1 | 110 m |
| `amb.rain.roof` | ambience | yes | 1 | 110 m |
| `amb.fountain` | ambience | yes | 1 | 70 m |
| `amb.stream` | ambience | yes | 1 | 45 m |
| `amb.room` | ambience | yes | 1 | 110 m |
| `amb.leafblower` | ambience | yes | 1 | 240 m |
| `amb.sprinkler` | ambience | yes | 1 | 50 m |
| `thunder` | ambience |  | 3 | 6000 m |

**Bells, doors, distant things**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `bell.hour` | ambience |  | 1 | 1500 m |
| `bell.chime` | ambience |  | 1 | 1300 m |
| `bell.small` | sfx |  | 1 | 220 m |
| `train.pass` | ambience |  | 1 | 1200 m |
| `plane` | ambience |  | 1 | 9000 m |
| `door.wood.open` | sfx |  | 2 | 110 m |
| `door.wood.close` | sfx |  | 2 | 132 m |
| `door.auto` | sfx |  | 1 | 110 m |
