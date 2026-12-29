# audio: sound engine, radio, effects (`src/audio/`)

Installs `g.audio`. Everything synthesised with WebAudio in code: no audio files, no samples, no copyrighted melodies.

**Mixer.** Buses (sfx, music, voice, ui, ambience) with settings, ducking, limiter, distance attenuation, cheap panning, occlusion hint, reverb by place, voice limits and priority, suspend/resume on state and autoplay rules.
**Vehicles.** An AudioWorklet or oscillator engine model per class driven by `rpm`, `throttle`, `gear`, `speed`: petrol four and six, V8, diesel shuttle, electric whine, golf cart hum, bicycle freewheel, skateboard rumble. Tyre squeal from slip, wind, surface rumble, horns per class, siren patterns, brakes, crashes scaled by impulse, glass, doors. Only the nearest dozen are audible.
**World.** Footsteps per surface, birds, crickets at night, wind, rain, fountains, distant city, crowd murmur, bells on the hour from the tower, doors, UI sounds, gadget sounds, stings for mission passed/failed, busted, stars gained.
**Radio.** Six stations of genuinely listenable generative music in clearly different styles, each with proper song structure (intro, sections, fills, endings), chord progressions, basslines, drums, melodies with motifs, swing and mixing, plus short written DJ/ad scripts shown as text and optionally spoken with SpeechSynthesis. Clock-seeded so all players hear the same thing. Radio only in vehicles (and phone), filtered when heard from outside, tuning noise between stations.
**API.** Cover every id other systems will likely call: publish the full list in `docs/notes/audio.md`; unknown ids must not throw. Subscribe to `g.events` so most sounds just happen.
**Tests.** Pure logic (composition, scheduling, voice allocation) in Node; render stations and engine loops with OfflineAudioContext in headless Chromium and assert no clipping, NaN, silence or DC offset, sensible loudness, and CPU cost.
