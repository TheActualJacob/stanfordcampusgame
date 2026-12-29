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

### Frame time, Palm Drive, 25 to 38 people

| | script | drawing | shadows | together | limit |
|---|---|---|---|---|---|
| high, 3024 x 1720 | 0.67 ms (was 1.0) | 0.19 ms | 0.10-0.14 ms | about 1.0 ms | 1 ms |
| medium, 1920 x 1080 | 0.47 ms (was 0.49) | 0.13 ms | 0.03-0.11 ms | about 0.7 ms | 0.5 ms |
| low, 1366 x 768 | 0.45 ms (was 0.34) | 0.1 ms | not clear, 0.02-0.25 ms | about 0.6 ms | 0.25 ms |

- Script time is what our four system functions take per frame. Drawing and shadows were measured by drawing only the people 24 (12) times per frame and dividing; nothing hides them and every cascade is redrawn, so both are upper bounds. They were not measured before the changes.
- `tools/perf.mjs` cannot settle this: with a loaded Mac the same setting took 16.5 to 25.9 ms per frame.
- `medium` and `low` miss their limits, and script time there did not improve. The rest is spread thin (walking, poses, distant walkers, uploads).

### Uploads

Bone matrices go up as blocks of rows with `copyTextureToTexture` from a texture that never reaches the graphics card. Do not use `addUpdateRange` on a data texture for more than one row: three r187 rejects it, and people turn invisible.

## Tuning

- Distances, pose rates per quality level, reach of the full walking controller and ragdoll limit: top of `index.ts`. Distant walkers (count, range, clothes): top of `strollers.ts`. `?nowalkers` turns them off.
- Recolouring masks: `LOOK` in `config.mjs` (waist height, bare skin, `plain`, printed marks to `erase`).
- `c.data.held` closes the right hand around a gadget. `c.object.visible = false` hides the body but keeps its shadow.
- `c.data.carried = true` switches our motor off, for somebody else who moves the person (paraglider). `c.data.dizzy = true` ends a roll in a sit.
- `?bodies` runs the animated boarding path without a renderer.

## Known gaps

- Cars without separate door parts (sedan, SUV, EV at the time of writing): people fade while passing the closed door.
- Nobody calls `g.characters.preview()` yet, so menus show no people.
- Clothes do not move on their own; hair cards are rigid.
- Distant walkers are decoration. They fade out at about 80 m, where the AI's own people take over, and cannot be hit.
