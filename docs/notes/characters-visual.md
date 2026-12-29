# People

Realistic people with one shared skeleton (64 bones), one animation pack and three levels of detail. Everything outside
`src/characters/` talks to the `CharactersApi` in `core/types.ts` as before.

## What is where

- `index.ts` lists, per-frame budget, level of detail, loading. `person.ts` the `Character`. `boarding.ts` walking to a door, climbing in and out.
- `body/motor.ts` capsule movement: full controller near the player, cheap ground following elsewhere. Kerbs and stairs up to 0.44 m use our own step-up; Rapier's stepping stops below a brisk walk. In swimming pools, where the terrain has no hole, the capsule stays on the ground and only the drawn person floats at the surface (`Motor.pool`, `Person.float`).
- `body/evade.ts` getting out of the way: `dodge(dir, 'step' | 'dive')` and the tumble that `knock()` gives everybody except players. It moves the capsule itself, slides it off an approaching bumper, and never lets anybody end under a car.
- `body/ragdoll.ts` eleven parts, joints with muscle tone set on velocities. Only for players (falls, crashes, bailing out). At most 7 at once, the calmest one freezes first. Further than 90 m a falling clip is used.
- `anim/animator.ts` gaits matched to speed, foot planting and foot IK, lean, look-at, blinking, action layers (`anim/actions.ts`), get-up from back and front, the dives and rolls (`stunt`), sitting out of breath (`spent`).
- `anim/gestures.ts` poses made in code: high five, annoyed, photo, study, carry, glide, kite, bow, shrug. `anim/climb.ts` vault, mantle and climb, with hands and feet on the real edge from `c.data.climb`.
- `anim/seat.ts` seated and riding poses built from contact points (wheel, bars, pedals, deck), so they fit any vehicle spec.
- `render/crowd.ts` + `shader.ts` skinning from one bone texture, instanced per person model. `render/strollers.ts` distant walkers. `render/extras.ts` contact shadows, phone, cup, book, box. `render/preview.ts` one person for menus.
- `looks.ts` all outfits: base model, colours, tags, price, chance.
- `tools/assets/characters/` bakes everything: `fetch.mjs`, `people.mjs [ids]`, `anims.mjs`, `rest.mjs`.
- Lab page: `/dev/characters.html`.

## Nobody gets hurt

- `dodge(dir, how)` returns false when the person cannot do it (in the air, seated, down, swimming, climbing, getting up). A dive is 2.2 m clear after 0.6 s, a step 1 m. The caller emits `dodged`, because only the caller knows the vehicle and the gap.
- `knock()` on anybody but a player: thrown to the side of the car, one or two rolls, standing within 1.5 s, dusts off, then `annoyed`.
- `punch` plays a wave and `kick` a low ball kick. The names stay for old callers.
- Health of anybody but a player never drops below 1. A player at 0 sits down and catches their breath; `ko` is still sent, and gameplay decides where they get up. `c.data.dizzy` shows the same pose for a moment after a long fall.

## Numbers

| | |
|---|---|
| Models | 20 adults, about 57 outfits; hair is only dyed where the hair mask is clean (`DYE` in `looks.ts`) |
| Download | 11.5 MB of 16 MB; the crowd and clips (about 1.7 MB) come first, then the player's model, the rest in the background |
| Levels | full model 7-8.4k triangles up to 7 m, 2.6k up to 24 m, 760 up to 46 m, 170 up to 150 m, dots beyond (distances scale with field of view and quality) |
| Shadows | 760 triangles within 11 m, 170 beyond; each person only in the cascades that cover them, nobody in the widest one or in the rain map |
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
