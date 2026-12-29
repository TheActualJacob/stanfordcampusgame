# People

Realistic people with one shared skeleton (64 bones), one animation pack and three levels of detail. Everything outside
`src/characters/` talks to the `CharactersApi` in `core/types.ts` as before.

## What is where

- `index.ts` lists, per-frame budget, level of detail, loading. `person.ts` the `Character`. `boarding.ts` walking to a door, climbing in and out.
- `body/motor.ts` capsule movement: full controller near the player, cheap ground following elsewhere. Kerbs and stairs up to 0.44 m use our own step-up; Rapier's stepping stops below a brisk walk.
- `body/ragdoll.ts` eleven parts, joints with muscle tone set on velocities. At most 7 at once, the calmest one freezes first. Further than 90 m a falling clip is used.
- `anim/animator.ts` gaits matched to speed, foot planting and foot IK, lean, look-at, blinking, action layers (`anim/actions.ts`), get-up from back and front.
- `anim/seat.ts` seated and riding poses built from contact points (wheel, bars, pedals, deck), so they fit any vehicle spec.
- `render/crowd.ts` + `shader.ts` skinning from one bone texture, instanced per person model. `render/strollers.ts` distant walkers. `render/extras.ts` contact shadows, phone, cup. `render/preview.ts` one person for menus.
- `looks.ts` all outfits: base model, colours, tags, price, chance.
- `tools/assets/characters/` bakes everything: `fetch.mjs`, `people.mjs [ids]`, `anims.mjs`, `rest.mjs`.
- Lab page: `/dev/characters.html`.

## Numbers

| | |
|---|---|
| Models | 20 adults, about 57 outfits; hair is only dyed where the hair mask is clean (`DYE` in `looks.ts`) |
| Download | 11.5 MB of 16 MB; the crowd and clips (about 1.7 MB) come first, then the player's model, the rest in the background |
| Levels | full model 7-8.4k triangles up to 9 m, 2.6k up to 34 m, 760 up to 150 m, 170 beyond (distances scale with field of view and quality) |
| Animation of 70 people | about 0.2 ms per frame in Node |
| Draw calls | about 3 per person model in view near the camera, plus one for everybody further away and one for distant walkers |

## Tuning

- Distances and ragdoll limit: top of `index.ts`. Distant walkers (count, range, clothes): top of `strollers.ts`. `?nowalkers` turns them off.
- Recolouring masks: `LOOK` in `config.mjs` (waist height, bare skin, `plain`, printed marks to `erase`).
- `c.data.held` closes the right hand around a gadget. `c.object.visible = false` hides the body but keeps its shadow.
- `?bodies` runs the animated boarding path without a renderer.

## Known gaps

- Cars without separate door parts (sedan, SUV, EV at the time of writing): people fade while passing the closed door.
- Clothes do not move on their own; hair cards are rigid.
- Distant walkers are decoration. They fade out at about 80 m, where the AI's own people take over, and cannot be hit.
