# Props (src/world/props)

Street furniture, signs, signals, fences, bikes, cafe terraces, poles and wires, railway equipment. About 104,000 pieces of 104 kinds, placed by rules from the map; the same map always gives the same town.

## Files

| file | what |
|---|---|
| `kinds.ts` | every kind: how it holds (`loose`, `fixed`, `solid`, `ghost`), mass, collider shapes, detail distances, shadow class, lamp position. No assets needed, so tests and the headless game behave like the browser |
| `layout/plan.ts` | shared plan: streets joined into chains, zone lookup, `free()` (road, path, tree, building, water, other props), buckets per chunk |
| `layout/street.ts` | once at start, in slices: signals, stop and yield signs, street names, lamps, poles and wires, parking signs, meters, manholes, road works |
| `layout/area.ts` | per chunk, in steps of 1-3 ms: mapped furniture, plazas, club fairs, cafes, bikes at buildings, bins, bollards, fences and walls, railway, guard rails |
| `batch.ts` | drawing. One vertex buffer for all kinds, instances in a float texture, one multi-draw per pass (solid, mesh, glass, shadow) |
| `material.ts`, `looks.ts` | one shader with 16 detail layers, wear, soil, dust, wetness, light slots; tints and prints per kind |
| `physics.ts` | colliders near the player, the switch to a flying body, hydrant water, tidying up |
| `lights.ts`, `wires.ts` | pooled lamps, pools of light, distant lamps; sagging lines |
| `tools/assets/props/` | `node tools/assets/props/build.ts` (models), `atlas.mjs` (signs, posters, lettering), `textures.mjs` (surfaces) |

## Placing things from a mission

`g.props.place(kind, x, z, heading)` returns `{ remove() }`. `g.props.kinds` lists all names. Short names: `arch checkpoint_arch haybale hay tyres barricade bin bike table chair umbrella truck flag lamp sign box planter fence`. For races: `cone drum barrier barrier_jersey checkpoint ramp crate hay_bale tyre_stack`.

`propHit { kind, pos, by }` fires when something is knocked loose and again when a lying piece is hit hard.

## Rules worth knowing

- Signals poll `g.ai.signal` five times a second. The walk sign shows when traffic on the crossed leg has red.
- Rideable bikes: the AI parks 2-5 at each mapped `bicycle_parking` point, .75 m apart. `area.ts` repeats that rule to put racks between them. If `ai/traffic/parking.ts` changes its spacing or heading, change `case 'bicycle_parking'` too, or parked bikes will knock props over.
- `SCULPTED` in `area.ts`: no generic artwork where the landmark systems model the real piece. Nothing upright (drinking fountains, kiosks, cabinets) goes beside them either: it reads as one more statue. Within 170 m of any landmark, every prop is also tested against the static colliders that exist at start and left out if it would stand inside one. That includes wall and fence panels, so a balustrade replaces the plain wall of the map. Heights there come from `g.physics.groundY()`, because the sites lay paving on top of the terrain.
- Vehicles convert a prop just before contact, so a bin does not stop a car. `fixed` kinds need `brk` m/s first. `solid` kinds never move. Parked vehicles need 2.5 m/s, so a spawn overlap does not throw things.
- Ramps are static, because vehicle wheels only feel ground and static colliders.
- Damping grows with time, otherwise a round bin rolls down the street for minutes.
- Lamp output is set for equal light on the ground whatever the height (`cd` in `lights.ts`).
- Painted pools multiply the picture, so overlapping ones would multiply each other and burn the ground out. `Lights.share` dims them until their product equals the sum.

- `batch.ts` adds its draws after three's own (empty) draw call and needs our program to be bound. `src/core/shaders.ts` leaves that call out while a shader is still being built, so `draw()` checks the program first.

## Tuning

`index.ts`: `REACH` (streaming radius), `DETAIL` (detail distance), `LIGHTS` (real lights: low 0, medium 2, high 4, ultra 6). `kinds.ts`: `lod0`, `lod1`, `far` in metres for quality high. `physics.ts`: `REACH` 95 m, `MAX` 70 flying bodies.

## Frame time

- Drawing the props is cheap: one multi-draw per pass, 30-60 kinds and 30-115k triangles in view, mostly 5-60k more in shadows, 156k at worst when several shadow maps are redrawn in one frame. Shadows off made no measurable difference on Palm Drive.
- The cost was in the pooled lamps. three runs the full light model for every point light on every lit pixel of every material in the game, even at intensity 0. `skipDarkLights()` in `lights.ts` guards that loop in `ShaderChunk.lights_fragment_begin`; the picture is identical. It is a shared shader, so it would sit better in `src/render/chunks.ts`. If three changes the loop, a console warning says so and the cost comes back.
- At night a lit pixel still pays for each lamp that reaches it. That is why `high` has only 4 real lights and all other lamps use painted pools.
- `material.ts` `FINE`: relief and grime are drawn within 45 m on high, 20 m on medium, not at all on low.
- Shadows follow the quality level: on low the simplest models cast them and small things cast none.
- Debug switches: `proplights=0..8`, `propshadow=0`.
- `lamp_wall` hangs in the underpasses (`underpass()` in `layout/area.ts`) and has `day: true` in `kinds.ts`: it takes part in the pool of real lights by day too, and has its own painted pools. `DARK` in `lights.ts` sets its strength.

## Checked

- Shaders compile at low, medium, high and ultra at 21 and 23 o'clock, clear and rain, in Chrome; in WebKit (`tools/webkit/wk.swift`) at high by night and medium by day. All materials are named `props.*`. In three r187 `vColor` is a `vec4`: `vec4( vColor * x, 1. )` does not compile.
- `tests/props.layout.test.ts`, `props.physics.test.ts`, `props.lights.test.ts`.

## Measured

`tools/perf.mjs`, Palm Drive, 28 December, other programs running. With props minus without: high 3.1 ms before the change. After it, high and low differ by less than two identical runs do (high 19 to 28 ms, low 7.6 to 10.5 ms), so no figure can be given; medium 0.5 ms, with a spread of 0.4 ms. Repeat on a quiet machine before relying on the 1 ms at high.

## Gaps

- On low there are no real lamp lights: only the ground is lit under a lamp, not people, walls or tents.
- Painted pools of light ignore obstacles, so light can reach the ground behind a wall.
- Three named places were not found in the map and get no special furniture: Memorial Auditorium, Frost, Law School.
- Bent or broken versions do not exist: a lamp post falls over in one piece.
- The generic sculptures are three designs in different colours.
