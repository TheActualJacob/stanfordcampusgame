# player and gadgets

`src/player/` installs `g.player` and `g.interact`; `src/gadgets/` installs `g.gadgets`. All models are made in code.

## Player: what exists

| Area | Files in `src/player/` | Summary |
|---|---|---|
| Numbers | `tune.ts` | Every speed, distance and time worth turning |
| Walking | `walk.ts`, `climb.ts` | Acceleration, wide turns at a sprint, a planted foot on reversal, stamina, jump buffer; a long fall costs Cool and ends in a roll and a dizzy moment (`c.data.dizzy`), never limp; vault to 1.15 m, climb to 2.05 m |
| Empty hands | `gestures.ts` | Wave, high five, knock on doors. Offers the best thing in reach as a prompt with priority -1; the use button does the same. |
| Vehicles | `board.ts`, `drive.ts` | Tap for the driver's seat, hold .36 s for a passenger seat, brakes to a stop before getting out, bails out above 7.5 m/s |
| Camera | `rig.ts`, `collide.ts`, `film.ts` | Near, far, first person, bonnet, film cameras, scripted shots that blend, look-back, trauma shake. A sphere sweep and side feelers keep it out of walls. |
| Aim | `aim.ts` | A round reticle and what lies under it. Nothing leans towards people, on any device. |
| Prompts | `prompts.ts` | Highest `priority` first, then nearest and most in front |
| Places | `spawn.ts` | Free spot next to the wanted one, waits for `g.ground.ready`, returns to the last safe place after falling out of the world |

While `g.player.locked`, a vehicle brakes only if it is still rolling forward and then holds the handbrake, so it never reverses.

First person shows the real body. The eye sits just in front of the head joint (`CAM.eye`).

## Gadgets: what exists

The rules are in `docs/PLAY.md`. Gadgets make people wet, sticky, slippery or startled. Nothing here calls `knock()` or `hurt()`, and `tests/player.gadgets.test.ts` checks that.

| Files in `src/gadgets/` | Summary |
|---|---|
| `defs.ts` | Fifteen gadgets: names, prices, refills, flight; `REACT` (pushes, slides, cars) and `CARRY` |
| `shots.ts` | Things in the air, swept through physics in the fixed step; shirts that stay on heads, cars and walls |
| `react.ts` | What happens to people, vehicles and surfaces |
| `carry.ts` | Pick up, carry, throw, tidy into a bin, play catch |
| `loose.ts` | Balls on lawns and litter on paths, always in the same places, at most 26 near the player |
| `peels.ts`, `grapple.ts` | Banana peels, plunger line |
| `golf.ts`, `disc.ts` | Disc golf: throws, baskets, lies and holes; the flight itself |
| `glider.ts`, `wing.ts` | Paraglider: take-off, landing, picture and sound; the physics of wing and air |
| `ballooning.ts` | The hot-air balloon |
| `kite.ts` | The kite |
| `finder.ts`, `subjects.ts`, `judge.ts` | The camera: finder and shutter, what it recognises, how it scores |
| `hands.ts` | The object in the right hand, also for other players |
| `build.ts`, `models.ts` | The models. Launchers use the toy colours at the top of `models.ts`, never black, grey or metal |

- **A hit:** startled at once, a push that ends within a third of a metre, then cross or amused. A slip slides up to .7 m. A push never goes into a wall or off a ledge.
- **Goodwill:** hitting people with a gadget costs goodwill (`economy/goodwill.ts`) and pays nothing.
- **Friends:** each machine moves the people it simulates. A friend's splash wets you on your own screen.
- **Belfry of Hoover Tower:** only the camera comes out up there.
- **Quiet places:** `g.gadgets.current` reads `fists` inside `isQuiet`, whatever is carried is put down, and things in the air end at the edge. The chosen gadget comes back afterwards.
- **Goodwill calls made here:** high five +1 (every 20 s at most), litter in a bin +1, or +2 from more than 4 m, a game of catch +1. Everything else can be heard through `gadgetHit`.

The camera: hold aim to look through it, wheel or `[` `]` or RB to zoom, jump for 1x, 2x, 4x, 8x, attack for the shutter. Attack without aiming takes a quick photo. The gold frame means it has focused.

Paraglider: attack on an open slope in the hills runs and takes off. Left and right turn, forward is faster, back brakes. Full brake just before the ground is the flare; held longer, the wing stalls. A full turn held for three seconds is a spiral. Hawks circle where the air rises.

Kite: attack sends it up and brings it in. Hold aim to steer it with left and right; it draws a line of light. The wheel lets out line.

Plunger line: holds up to 24 m above the ground, never on Hoover Tower or in quiet places. On any roof "Let yourself down" lowers the player along the wall.

Golf discs: hold attack to charge, let go to throw. Wheel, `[` `]` or left and right while charging tilt the disc, jump changes it. The line shows the first part of the flight only.

A new save starts with empty hands, a camera, ten water balloons and a frisbee. Ownership and refills are saved under `gadgets`.

## For gameplay: calls and events

Everything is optional on the types, so write `g.gadgets.photo?.add(...)`.

### Camera (stable)

```ts
// after every photo; score is 0..100, best subject first, at most four, none below 22
g.events.on('photo', e => { e.score; e.subjects /* { kind, id, name, score }[] */; e.pos });

g.gadgets.photo?: {
  add(s: PhotoSubject): () => void;          // returns a remover
  list(): { id: string; name: string; kind: SubjectKind; hint?: string }[]; // for album goals and ui.feed('album')
  readonly last: { score; subjects; parts: { subject, framing, light, luck, sharp } /* 0..1 */; zoom; pos; time } | null;
}
type SubjectKind = 'landmark' | 'vehicle' | 'person' | 'friend' | 'sky' | 'animal' | 'thing';
interface PhotoSubject {
  id: string; kind: SubjectKind; name: string; hint?: string;
  h: number; w: number;                      // half the height and half the width, metres
  rare?: number;                             // 0 everyday .. 1 once in a term, default .3
  at(out: THREE.Vector3): THREE.Vector3 | null; // write the centre into out; null while it is not there
}
```

- Known from the start: every place in `g.landmarks.places` (`place:<id>`), every vehicle (`vehicle:<spec id>`, `vehicle:air`), `friend`, `friend:air`, `sky:sunrise`, `sky:sunset`, `sky:stars`, and people doing something (`person:dance`, `cheer`, `highfive`, `wave`, `clap`, `laugh`, `study`, `kite`, `throw`, `glide`).
- Subjects in quiet places never count, whoever adds them. Frightened or falling people are never a subject.
- Marks: subject 38, framing 24, light 22, luck 16, times sharpness. 75 is a very good photo. The rules are in `judge.ts`.
- `g.economy.stat('photos')` goes up by one per photo. The camera pays nothing by itself.

### Disc golf (stable)

```ts
g.gadgets.golf?: {
  start(h: HoleSpec): GolfHole;              // stops a hole that is still running
  readonly hole: GolfHole | null;
  basket(x: number, z: number): { remove(): void };   // one to practise at, any time
  readonly discs: readonly DiscKind[];       // driver, midrange, putter
  readonly wind: { x: number; z: number; speed: number };  // m/s, blowing towards (x, z)
}
interface HoleSpec { id?: string; name?: string; tee: { x: number; z: number; heading?: number }; basket: { x: number; z: number }; par: number;
  out?(x: number, z: number): boolean;       // out of bounds
  limit?: number }                           // throws before it ends without a result, default 10
interface GolfHole { spec; throws: number; penalties: number; lie: { x: number; z: number }; left: number /* m to the basket */;
  state: 'ready' | 'flying' | 'over'; result: Promise<GolfResult>; stop(): void }
interface GolfResult { id?; name?; par: number; score: number /* throws + penalties */; throws: number; penalties: number;
  holed: boolean; word: string /* 'Hole in one', 'Birdie', 'Par', ... */; list: { disc: string; metres: number; landed: string }[] }

g.events.on('golfHole', (r: GolfResult) => {});   // the same as the promise
g.events.on('disc', e => { e.by; e.disc; e.metres; e.landed /* a surface, 'basket', 'water' or 'quiet' */ });
```

- `start` puts up the basket and the mat, gives and selects the discs, shows both on the map and offers "Go to your disc". The caller only brings the player to the tee, reads the result and starts the next hole. The gadget the player had before comes back afterwards.
- Good lengths: par 2 up to 45 m, par 3 up to 95 m, par 4 up to 170 m. A full driver goes 80 to 110 m.
- Water, out of bounds and quiet places cost one penalty; the next throw comes from the last dry spot. Keep holes at least 20 m away from quiet places.
- The basket disappears 6 s after the hole. For baskets that always stand there, keep one from `basket()` as well.

### Paraglider (stable)

Flights start only from open slopes in the hills and from the balloon (docs/PLAY.md, rule 8). The code refuses everything else: roofs, bridges, ledges, falls, and `launchSite` on ground that is not such a slope.

```ts
g.player.glider?: { readonly active: boolean; lend?(on: boolean): void };   // what the glider jobs use

g.gadgets.glider?: {
  launchSite(s: LaunchSite): { remove(): void };  // "Take off" and a mark on the map; works without owning a glider
  takeoff(s?: LaunchSite): boolean;               // runs down the slope the player stands on; false if it is not one
  readonly flight: FlightInfo | null;             // live values, null while nobody flies
  thermals(x: number, z: number, r: number): { x; z; r; up /* m/s */; top /* m above ground */ }[];
}
interface LaunchSite { id: string; name: string; x: number; z: number; heading: number /* down the slope */;
  lift?: number }  // metres ahead where there is always rising air
interface FlightInfo { height; clearance; speed; climb; heading; bank; stalled: boolean; seconds; metres; best; site: string | null }

g.events.on('glideStart', e => { e.by; e.site; e.pos });
g.events.on('glideEnd', e => { e.by; e.site; e.metres; e.seconds; e.best /* m above ground */; e.drop /* m/s */;
  e.clean /* stayed on the feet */; e.on /* a surface, 'roof' or 'water' */; e.pos });
```

- Built in: `alta` (Alta Road hill), `dish` (ridge by the Dish), `alpine` (Alpine Road ridge), and `balloon` as the site of flights that start there.
- An open slope is at least 42 m above sea level, falls 10 per cent or more without a drop, and has no building within 28 m (`HILL` in `defs.ts`).
- Every take-off has lift about 130 m ahead. Turning in it gains the height for a long flight. A full turn held for three seconds becomes a spiral, the quick way down over a target.
- For landing targets, compare `glideEnd.pos` with the target and ask for `clean`.
- The camera works in the air. Everything else in the hand waits until after the landing.

### Balloon on the Oval (stable)

```ts
g.gadgets.balloon?: { readonly at: { x; z }; readonly pos: THREE.Vector3; readonly height: number; readonly riding: boolean;
  readonly mode: 'rest' | 'up' | 'top' | 'down' };
g.events.on('balloon', e => { e.by; e.mode });   // only while the player is in the basket
```

It stands at (42, -206), rises to 150 m in about 50 s, stays up to 150 s, drifts 36 m with the wind and comes back to the same spot. "Glide off" appears at the gate, on the side of the Quad, from 70 m up. The change to the wing happens behind a short fade, so nobody is ever seen stepping out. Friends in the basket follow whoever got in first, by position alone; nothing extra is sent.

### Kite (stable)

```ts
g.gadgets.kite?: { pos: THREE.Vector3; line: number; height: number; steering: boolean; loops: number } | null;
g.events.on('kiteLoop', e => { e.by; e.loops });
```

### Balls and litter (stable)

```ts
g.gadgets.loose?: { kinds: string[]; add(kind: string, x: number, z: number, y?: number): LooseThing | null };
interface LooseThing { readonly pos: THREE.Vector3; readonly gone: boolean; remove(): void }
g.gadgets.carrying?: { name: string; big: boolean } | null;
```

`kind`: `soccer`, `basketball`, `beachball`, `cup`, `can`, `bottle`, `paper`, `pizza`. `gone` turns true once it is tidied away. `add` returns null for an unknown kind.

### Goodwill given here (stable)

`g.economy.addGoodwill?.(amount, reason)` with `(1, 'High five')` at most every 20 s, `(1, 'Tidied up')`, `(2, 'Tidied up')` from more than 4 m, and `(1, 'A game of catch')`. `g.economy.stat('tidied', 1)` counts litter.

## Additions to the contract

- `src/player/contract.ts`: `aim`, `view`, `square()`, `kick()`, `crouched`, `climbing`; on `g.gadgets`: `within()`, `carrying`, `putDown()`.
- `src/gadgets/contract.ts`: `g.gadgets.loose.add(kind, x, z)` puts down a ball or a piece of litter. `gone` turns true once it is tidied away.
- Lifting a prop uses `g.props.phys.release()`, which the props system exposes but `PropsApi` does not list. Without it, only loose things can be picked up.
- `c.data.climb = { kind, t }` while climbing and `c.data.held = id` while something is in the hand. The animator could use them for a climbing pose and closed fingers.
- `v.data.blinded`: game time until which the windscreen is covered. AI drivers weave until then; the traffic system could also make them stop.

## Gaps
- The character renderer ignores `object.visible`, so the body stays in the picture when a wall pushes the camera closer than .62 m, and in the bonnet view of bicycles and scooters.
- Fingers do not close around things yet, and there is no climbing pose; see the two hints above.
- Other players see the plunger line in the hand but not the rope, and do not see carried or thrown props, balls and litter.
- The plunger line (as a grappling hook, before its new model) was tried in the browser on two roofs (rise of 17 m and 16 m). A shot at a thin palm trunk missed, and on the church roof the feet sink slightly into the tiles.
- Rumble was only checked through the calls, not on a real controller.
- Swimming was tested headless with made-up water, not reviewed in the lake.

## Tests

`tests/player.move.test.ts`, `player.board.test.ts`, `player.camera.test.ts`, `player.gadgets.test.ts`, `player.photo.test.ts`, `player.golf.test.ts`, `player.glide.test.ts` (also the balloon and the way off roofs), `player.kite.test.ts`.
