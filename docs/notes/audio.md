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
| Sounds | `sfx/` | 200 ids, rendered once in a worker about 3 s after load (about 60 MB of buffers). |
| Vehicles | `vehicles/` | One AudioWorklet drives up to 12 vehicles: combustion, electric and rolling models with gears, tyres, wind, damage and wet roads. Horns and sirens per class. |
| Radio | `radio/` | Six stations, composed in the worker and played by an AudioWorklet synthesiser. |
| World | `world/` | Wind, leaves, city, crickets, rain, fountains, streams, birds by hour, crowd, leaf blower, sprinklers, train, plane, thunder, tower bells, footsteps, and reactions to every event in `g.events`. |

Without WebAudio (Node tests, old browsers) every call is accepted and does nothing audible. If the worker or a worklet fails to load, a warning is logged and the rest keeps working.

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
| What presenters say | `radio/scripts.ts` |
| Car, phone and outside filtering | `place` in `radio/player.ts` |
| Weather and time of day beds, birds | `bedLevels`, `birdRate` in `world/ambience.ts` |
| Tower bells | `world/bells.ts` |

## Decisions

- **Radio key.** Nothing in the baseline or on the other branches handled `radio`, so audio does, in `late()`. If another system calls `setStation` or `nextStation` in the same frame, audio leaves the key alone. A radio wheel that opens on press and chooses on release would still get one extra step on press: remove the `pressed('radio')` line in `radio/player.ts` if you add one.
- **Double announcements.** An event and a direct `play` of the same unpositioned sound within a fraction of a second play once. For example the `missionEnd` event and `play('missionPassed')`.
- **Footsteps** are worked out from movement until the first `footstep` event arrives, then only events are used.
- **Lenient ids.** `play` accepts variations such as `ui_ok`, `uiClick`, `sfx/door-open`. Unknown ids are silent and logged once at debug level.
- **Tower bells** ring a short original phrase and one stroke per hour of game time; at night the strokes are softer and the phrase is skipped.

## Measured

- Main thread: 0.26 ms per frame on average, 0.40 ms at the 95th percentile, with 20 vehicles, 16 people and the radio on, in headless Chromium on a 4-core container (budget 0.5 ms).
- Audio thread: roughly 25 to 95 ms of CPU per second of audio for a station and 4 to 15 ms per vehicle, same machine.
- Whole songs average between -15 and -17 LUFS on every station. The full mix with 12 engines, a siren and an explosion stays below full scale.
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
- Voices are synthetic babble without words. Mission dialogue is not spoken.
- Radios in other people's cars are silent.
- The leaf blower, train and plane are timed on each player's own machine, so players in a session hear them at different moments.
- Checked against the code of the other eight branches as they were at the time (typecheck and the harness, vehicle and world audio tests pass with `src/audio` dropped in). Nothing was merged.

## Contract additions

None required. `nowPlaying`, `radioText` and `radioVoice` are optional extras.

## Every sound id

`g.audio.play(id, { pos, volume, rate, loop, bus })`. Pass an `Object3D` or a live vector to follow something. "Heard within" applies when `pos` is given. Surfaces for `step.*` match `Surface`, plus `carpet` and `tile`.

200 ids.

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
| `ui.camera` | ui |  | 1 | everywhere |

**Phone**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `phone.ring` | ui | yes | 1 | everywhere |
| `phone.vibrate` | ui |  | 1 | everywhere |
| `phone.dial` | ui |  | 1 | everywhere |
| `phone.hangup` | ui |  | 1 | everywhere |

**Money, progress, stings, wanted level**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `police.radio` | voice |  | 6 | 45 m |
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
| `sting.passed` | music |  | 1 | 110 m |
| `sting.failed` | music |  | 1 | 110 m |
| `sting.busted` | music |  | 1 | 110 m |
| `sting.wasted` | music |  | 1 | 110 m |
| `sting.start` | music |  | 1 | 110 m |
| `star.1` | ui |  | 1 | everywhere |
| `star.2` | ui |  | 1 | everywhere |
| `star.3` | ui |  | 1 | everywhere |
| `star.4` | ui |  | 1 | everywhere |
| `star.5` | ui |  | 1 | everywhere |
| `star.clear` | ui |  | 1 | everywhere |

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
| `car.backfire` | sfx |  | 3 | 198 m |
| `car.gear` | sfx |  | 3 | 88 m |
| `car.brake.air` | sfx |  | 1 | 176 m |
| `car.wreck` | sfx |  | 2 | 450 m |
| `car.land` | sfx |  | 3 | 154 m |
| `car.nitro` | sfx |  | 1 | 132 m |
| `tyre.burst` | sfx |  | 2 | 198 m |
| `bike.bell` | sfx |  | 1 | 154 m |
| `bike.crash` | sfx |  | 3 | 132 m |
| `alarm.car` | sfx | yes | 1 | 160 m |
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
| `horn.police` | sfx | yes | 1 | 260 m |
| `horn.cart` | sfx | yes | 1 | 260 m |
| `horn.motorcycle` | sfx | yes | 1 | 260 m |
| `horn.scooter` | sfx | yes | 1 | 260 m |
| `horn.train` | sfx | yes | 1 | 4000 m |

**Sirens**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `siren.wail` | sfx | yes | 1 | 520 m |
| `siren.yelp` | sfx | yes | 1 | 520 m |
| `siren.fire` | sfx | yes | 1 | 700 m |
| `siren.hilo` | sfx | yes | 1 | 450 m |
| `siren.whoop` | sfx |  | 1 | 300 m |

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
| `hit.body` | sfx |  | 4 | 132 m |
| `hit.punch` | sfx |  | 4 | 110 m |
| `hit.kick` | sfx |  | 3 | 110 m |
| `hit.soft` | sfx |  | 3 | 110 m |
| `hit.wood` | sfx |  | 3 | 132 m |
| `hit.metal` | sfx |  | 3 | 154 m |
| `hit.sign` | sfx |  | 2 | 154 m |
| `hit.plastic` | sfx |  | 3 | 132 m |
| `hit.foliage` | sfx |  | 3 | 110 m |
| `hit.hydrant` | sfx |  | 1 | 198 m |
| `explosion` | sfx |  | 2 | 700 m |
| `explosion.small` | sfx |  | 2 | 400 m |
| `whoosh` | sfx |  | 3 | 154 m |
| `whoosh.fast` | sfx |  | 3 | 154 m |
| `nearmiss` | sfx |  | 2 | 154 m |
| `throw` | sfx |  | 3 | 154 m |

**People**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `voice.oof` | voice |  | 6 | 60 m |
| `voice.yelp` | voice |  | 6 | 60 m |
| `voice.scream` | voice |  | 4 | 90 m |
| `voice.hey` | voice |  | 6 | 60 m |
| `voice.grunt` | voice |  | 6 | 60 m |
| `voice.gasp` | voice |  | 3 | 60 m |
| `voice.laugh` | voice |  | 6 | 60 m |
| `voice.talk` | voice |  | 6 | 60 m |
| `voice.ask` | voice |  | 6 | 60 m |
| `voice.angry` | voice |  | 6 | 60 m |
| `voice.cheer` | voice |  | 6 | 60 m |
| `crowd.murmur` | ambience | yes | 1 | 80 m |
| `crowd.cheer` | ambience |  | 2 | 250 m |
| `crowd.gasp` | ambience |  | 2 | 264 m |
| `crowd.applause` | ambience |  | 2 | 264 m |

**Movement**

| id | bus | loops | variants | heard within |
|---|---|---|---|---|
| `step.asphalt` | sfx |  | 5 | 28 m |
| `step.asphalt.run` | sfx |  | 5 | 28 m |
| `step.concrete` | sfx |  | 5 | 28 m |
| `step.concrete.run` | sfx |  | 5 | 28 m |
| `step.brick` | sfx |  | 5 | 28 m |
| `step.brick.run` | sfx |  | 5 | 28 m |
| `step.grass` | sfx |  | 5 | 28 m |
| `step.grass.run` | sfx |  | 5 | 28 m |
| `step.turf` | sfx |  | 5 | 28 m |
| `step.turf.run` | sfx |  | 5 | 28 m |
| `step.dirt` | sfx |  | 5 | 28 m |
| `step.dirt.run` | sfx |  | 5 | 28 m |
| `step.sand` | sfx |  | 5 | 28 m |
| `step.sand.run` | sfx |  | 5 | 28 m |
| `step.gravel` | sfx |  | 5 | 28 m |
| `step.gravel.run` | sfx |  | 5 | 28 m |
| `step.wood` | sfx |  | 5 | 28 m |
| `step.wood.run` | sfx |  | 5 | 28 m |
| `step.metal` | sfx |  | 5 | 28 m |
| `step.metal.run` | sfx |  | 5 | 28 m |
| `step.water` | sfx |  | 5 | 28 m |
| `step.water.run` | sfx |  | 5 | 28 m |
| `step.carpet` | sfx |  | 5 | 28 m |
| `step.carpet.run` | sfx |  | 5 | 28 m |
| `step.tile` | sfx |  | 5 | 28 m |
| `step.tile.run` | sfx |  | 5 | 28 m |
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
| `gadget.firework` | sfx |  | 2 | 154 m |
| `gadget.airhorn` | sfx |  | 1 | 154 m |
| `gadget.zap` | sfx |  | 3 | 154 m |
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
