# How Farm Run plays: big, silly and kind

Farm Run is an open-world campus driving and delivery game. The fun comes from speed, physics, mischief, exploring and friends. **Nobody is ever hurt, and the game never rewards trying.** In public, call it "an open-world campus driving and delivery game", and never compare it to a crime game.

## Rules for everything in the game

1. **People cannot be run over.** They see cars coming and jump clear. If a car still touches someone, they tumble to the side, never under the wheels, get up within two seconds, dust themselves off and complain. No blood, no limp bodies, no screams of pain, no sirens for injuries.
2. **Hitting people never pays.** It costs goodwill and tips, and brings trouble. There are no counters, medals or missions for it.
3. **No fighting.** Empty hands wave, high-five, knock on doors, pick things up and throw them. No punching or kicking of people, by anyone.
4. **Gadgets are toys.** Bright colours, wet, sticky or silly results. No word on screen like gun, weapon, bomb, ammo, kill, attack, shoot or target practice on people. Say refill, splash, launch.
5. **Cars break down, they do not blow up.** Steam, a popped bonnet, a stuck horn, a wheel rolling away. No fireballs. Small flames only from an engine with nobody near it, and foam puts them out.
6. **Campus safety are people doing their job,** a bit tired and mostly right. You outrun, outwit or talk to them. You never defeat them, and slowing them down with gadgets raises trouble and pays nothing.
7. **Quiet places:** Memorial Church, the Stanford Mausoleum, the Angel of Grief and their immediate surroundings (`src/core/quiet.ts`). No missions, races, gadgets, collectables, jokes or props to knock over. Gadgets put themselves away there. Buildings can never be damaged anywhere.
8. **Nobody jumps from a building.** No launching, climbing over a railing or stepping off a tower, roof edge, bridge or window as something the game offers or rewards. The deck of Hoover Tower is enclosed, as in reality. Flights start from hills and from the hot-air balloon. Roofs that can be reached have an easy way down.
9. **No real-world scares:** no lockdowns, evacuations, bomb threats, weapons rumours, stalking, drugs, or real staff, students and student groups. Officers never draw anything.
10. **Names:** no university logos, seals, mascots or slogans. The place line in the HUD shows the area of campus ("The Oval", "West Campus", "Escondido Village"), not the university's name.

Code may keep internal names (`wanted`, `busted`, `wasted`, `fists`, `hurt`). Only what players see and hear has to change.

## New words on screen

| Before | Now |
|---|---|
| Wanted stars | Trouble: five clipboards |
| Busted | Written up |
| Wasted | Wiped out |
| Health | Cool (it runs out, you sit down for a minute) |
| Fists | Hands |
| Ammo | Refills |
| Glitter bomb | Glitter popper |
| Lockdown (mission s13) | Parking freeze |
| Dead Heat (trial) | gone; a new trial through the arboretum, away from the mausoleum |
| Knocked out by another player | Soaked, bumped or bamboozled by <name> |

## What makes it more fun than fighting

**Goodwill.** One number from 0 to 100, shown as a small sun. It rises when you deliver cleanly, stop for people at crossings, return lost things, tidy up and help strangers. It falls when people have to jump. High goodwill brings bigger tips, shortcuts opened for you, free coffee, people waving, and bystanders who do not report you. Low goodwill means small tips and quick complaints.

**Flow.** Driving well is a score: drifts, jumps, slipstreams, threading through cones, clean junctions, long runs without touching anything. Near misses count with cars and objects only, never with people. A crash or a scared pedestrian ends the run.

**Fragile cargo.** Soup without lids, a wedding cake, a tower of boxes, a nervous goldfish, forty balloons that want to fly away. Cargo has real physics on the back of the vehicle, and what arrives decides the pay.

**Talking your way out.** When campus safety catches you: pay the fine, tell a story (a short timing game that gets harder each time), or do a minute of community service, such as sorting recycling, picking up scooters or watering a flower bed. Service raises goodwill.

**Hiding in plain sight.** Sit on a bench with a book, join a tour group, step onto a shuttle, change your outfit, walk through an arcade with a crowd. Each lowers the chance of being recognised.

## New things to do

| Activity | What it is | Owner |
|---|---|---|
| Camera and album | A camera gadget with zoom. Photos are scored for subject, framing, light and luck. 80 subjects: landmarks, birds, owls, squirrels, deer at the Dish, odd vehicles, sunsets, friends in mid-air. Album in the phone, saved locally | player, gameplay, ui |
| Disc golf | 18 holes across campus with real frisbee flight, wind, par and a scorecard | player, gameplay |
| Paraglider | Launch from the foothills, or from a hot-air balloon that rises over the Oval. Thermals, landing targets, glider deliveries | player, gameplay |
| Kites | Fly one on the Oval, and write trails in the evening sky | player |
| Fountain hopping | Every fountain in one afternoon, in the right order, dripping | gameplay |
| Harmless pranks | A checklist: rubber ducks in a fountain, a scarf for a statue, one hundred sticky notes on a cart, a garden gnome that travels. Always tidied up afterwards for a bonus | gameplay |
| Lost and found | Lost dogs, laptops, a tuba. Follow clues, bring them home | gameplay, ai |
| Food truck rush | Orders come in, drive, park, serve, before the queue gives up | gameplay |
| Tour guide | Drive a cart of visitors and answer their questions at each stop from what you have seen | gameplay |
| Campus life | Market morning, concert on the lawn, film night, game-day picnic, rain party. Each changes the crowd and opens small jobs | gameplay, ai, props |
| Birdwatching and stargazing | Dawn at the lake, night at the Dish | gameplay, player |
| Collections | Outfits, vehicles, stickers, room decorations, all shown at home | gameplay, ui |

**With friends**

| Game | What it is |
|---|---|
| Hide and seek | Hiders may turn into a bin, a bush, a scooter or a sign |
| Cart ball | Football with golf carts and a huge ball, on the Oval or a pitch |
| Splash flag | Two teams, water balloons, a flag each. A soaked player walks back to base to dry off |
| Tag | Exists; add freeze tag and "the floor is grass" |
| Relay | One order, four riders, four kinds of vehicle |
| Photo bingo | Everyone gets the same card, first row wins |

Everybody joins these by choice. Outside a game, splashing another player does nothing but make them wet.

## Shared code

All additions in `src/core/types.ts` and `src/core/events.ts` are optional, so each part works before the others arrive:

- `Character.dodge?(dir, how)`: jump clear, `'step'` or `'dive'`. Traffic and pedestrians call it about a second before a car would reach them. Without it, fall back to `move()`.
- New actions: `dive`, `tumble`, `highfive`, `annoyed`, `photo`, `study`, `carry`, `glide`, `kite`, `bow`, `shrug`.
- `g.economy.goodwill?` (0 to 100) and `g.economy.addGoodwill?(amount, reason)`. Everybody may call it, gameplay owns the rules.
- Events: `dodged`, `photo`, `goodwill`, `flow`, `caught`.
- `isQuiet(x, z)` in `src/core/quiet.ts`: true near the quiet places.
