# Landmarks 2: plaza, stadium, museum, halls, dish, downtown

Fifteen places outside the campus core, modelled in code. No copied models, textures or artwork, and no downloaded files. Sources were public facts, the map footprints and public photographs that were only looked at.

## What exists

| File in `src/world/landmarks2/sites/` | Site ids | What it holds |
| --- | --- | --- |
| `claw.ts` | `plaza-fountain` | White Plaza fountain: bronze blades, scooped pool, seating bays |
| `oldunion.ts` | `old-union` | Hall with twin domed towers, wings, arcades, palm courtyard |
| `bookstore.ts`, `tresidder.ts` | `bookstore`, `student-union` | The other two plaza fronts |
| `stadium.ts` | `stadium` | Sunken bowl, field, press box, scoreboards, light towers, gates, tunnel |
| `museum.ts` | `museum` | Front with columns, rotunda, wings, sculpture garden, bronze doors |
| `engineering.ts` | `engineering-center`, `computer-science` | Stone octagon with loggias; round bay and stone arch |
| `hall.ts` | `memorial-hall` | Theatre, arched porch, round fountain garden |
| `halls.ts` | `concert-hall`, `alumni-center`, `pavilion` | Oval drum of shells; gabled precast building; maroon arena |
| `dish.ts` | `dish` | 46 m radio dish at (-890, 2116) |
| `station.ts` | `station` | Depot and platforms at (393, -1776) |
| `theatre.ts` | `theatre` | Picture house with a neon marquee at (598, -1986) |

The shared parts are in `kit/`: `builder.ts` (geometry per material), `arch.ts` (walls, openings, roofs), `mass.ts`, `ground.ts`, `water.ts`, `furniture.ts`, `plants.ts`, `sculpt.ts` (figures from smooth volumes). `lights.ts` lights walls at night without scene lights. `materials.ts` and `special.ts` hold the looks.

## Rules worth knowing

- Each site is one function that runs three times: colliders (`b.visual` false), near model (one mesh per material), far model (one vertex-coloured mesh).
- A new site is added to `SITES` in `sites/index.ts`. List every map id it covers in `replaces`, including small roof shapes and building parts, or the generic system draws them on top.
- Openings: `fill: 'void'` draws the sides of the hole. `'none'` only cuts it, so it leaves a see-through gap between two wall layers. An opening that starts at or below the wall's base becomes a notch; start doors 3 cm below the floor to hide the sill.
- A wall layer that stands proud of another must run past the corners by the same amount.
- Vertex colour multiplies the material. For `glass` it is data: random, share lit, random, room size. Rooms of .8 and up are lobbies, and the value also carries their floor height; set `floor` on an opening whose sill is not at the floor. For `water`, red is foam.
- Plain paints share two materials (`foldPaint`). Colour is in the vertices and roughness in their alpha.
- Pool levels must match `waterAt()` of the ground system: 27.403 m at the engineering fountain, 25.67 m at Memorial Hall.
- University Avenue passes under the station's platforms, and so does the old foot tunnel. What stands above either may reach at most .72 m below the platform, or it shows in the ceiling: `platform(..., .72)` for those stretches. Heights come from `hAt`, which gives the ground above an underpass. A test drives every public road near a site.
- Signs are plain and invented. Do not add donor names, team marks or university marks.

## Tuning

- `near` in a site: metres beyond its radius at which the near model is used. `REACH` in `index.ts` scales it by quality (low .35, medium .65, high 1, ultra 1.08). Near models are freed 900 m further out.
- The bowl and the tunnel are cut into the terrain by `tools/bake/carves.json`. Changing them needs a new bake of the height map.
- Budget: 80 draw calls and 350k triangles near. `tests/landmarks2.test.ts` measures every site and walks a 15 m grid for the worst spots at high and ultra. White Plaza is the tightest: 79 calls.

## Known gaps

- The concert hall terrace has flower strips from the vegetation system growing through the paving.
- A ring sculpture from the props system stands in front of the museum steps, and a tree hides part of the museum sign.
- Trees hide the fountain in the `plaza` hero view and most of the stadium in the `stadium` one.
- The ground system draws dry grass in the Old Union courtyard, which is a green lawn in reality, and lawn by the bookstore where the real plaza is brick.
- Buildings have no interiors. Walls are drawn from outside only, so a camera inside a footprint sees loose trim.
- Downtown has one modelled building, the picture house. The rest of University Avenue is generic.
- The foot tunnel at the station has no stairs into the depot, because the depot has no interior.

## Checking

`npx vitest run tests/landmarks2.test.ts`, then `tools/hero.sh` (plaza, stadium, hills) and close-ups with `tools/shot.mjs --cams`.
