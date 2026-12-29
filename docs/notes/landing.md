# landing: title screen

The first thing a visitor sees: a sunlit sandstone arcade with Palm Drive, the tower and the foothills seen through the arch. The words sit on the wall (landscape) or above and below the arch (portrait).

![Desktop](landing/desktop.jpg)
![Phone states: loading, ready, returning, invited, failed, unsupported](landing/phone-states.jpg)
![Tablet](landing/tablet.jpg)
![Ultrawide](landing/ultrawide.jpg)

## What exists

- **Instant page.** The drawing, title and buttons are plain HTML and inline SVG in `index.html`, so they paint before any script. The engine is a separate download that starts after the first paint.
- **Play works at once.** Pressing it early says "Starting when ready" and starts by itself; pressing again takes it back. The button shows the engine's own loading label and a percentage that never goes backwards.
- **States.** Loading, ready, returning player (Continue, with cash, story missions and time played), invited by `?join=CODE`, join failed, download failed (Try again), unsupported browser, no JavaScript.
- **Actions.** Play or Continue, Play with friends, Settings, Controls, Credits, Start over (asks first, keeps settings). Screens open through `g.ui.open()` when it exists; otherwise the built-in ones in `sheets.ts` appear. These also cover the time before the engine has loaded.
- **Starting.** One movement: the camera walks through the arch while the live game appears behind it. `g.setState('playing')` and `g.audio.resume()` come from the same click. Setting the state back to `menu` brings the title screen back.
- **Input.** Mouse, touch, Tab and arrow keys, Enter or Space from anywhere, Escape, and gamepad (D-pad or stick, A, B, Start).
- `auto=1`, `cam=` and `fly=1` skip all of this and show only a thin progress line.

## Where things are

| File | Job |
| --- | --- |
| `config.ts` | `HERO_MODE`, the skip rule, length of the walk-in |
| `state.ts`, `progress.ts`, `visits.ts`, `support.ts`, `prefs.ts`, `nav.ts` | logic without layout, tested in Node |
| `app.ts` | the controller: DOM, input, handover to the game |
| `sheets.ts` | built-in settings, controls, credits, friends |
| `index.ts`, `cinema.ts` | the part inside the engine: play time, resting the renderer, live camera moves |
| `landing.css` | layout. Everything is sized from `--u` (one drawing unit), `--floor` and `--cx` |
| `art/*.mjs` | the drawing, generated from code |

After changing the drawing run `node src/landing/art/build.mjs`; it rewrites the marked blocks in `index.html` (a test fails if they are out of date). `node src/landing/art/images.mjs` redraws the share image and touch icon. `node src/landing/art/states.mjs` photographs every state at every size and checks contrast, overflow, small targets and console errors.

## Switching to the live 3D view

Set `HERO_MODE` to `'world'` in `src/landing/config.ts`, or try `/?hero=world`. The drawn scenery fades out and the real campus is visible through the arch, centred on it, with four slow moves (Palm Drive, Oval, tower, foothills). The wall and the text stay, so nothing needs re-checking for legibility. The moves are in `cinema.ts`; a test keeps them out of buildings.

## For other systems

- While the title is up, `#ui` is hidden unless a screen was opened through `ui.open()`, and `g.input.blocked` is true. `ui.open()` must call `onClose`; if it does not, the title screen also recovers once `g.ui.captured` has gone false.
- If the player is in a room (`g.net.active`) when the multiplayer screen closes, the game starts. A screen may also call `g.setState('playing')` itself.
- `g.net.join()` should reject on failure; the message shown depends on words such as "not found", "timeout" and "full". Codes from links are upper-cased.
- With the title screen up, this page owns the invitation: `src/landing/index.ts` removes `join` from `g.params` during `init`, so `net` does not join in the background before the visitor has typed a name or chosen "Play alone". Links with `auto=1` leave it to `net` as before.
- **Class names.** Every class and keyframe here starts with `t-`, and a test checks it. `ui` also styles `.layer`, `.facts` and `.lobby`; before the prefix, a merged build lost the arch and showed a blank settings screen, though each branch was fine alone.
- A gamepad start waits (at most a second) for the button to be released, because Start is also pause and A is also jump.
- In illustration mode the title screen wraps `g.render` and draws one frame in thirty, because nothing of it can be seen.
- Save key used: `landing`. Settings added: `nameAsked`.
- No contract changes and no new dependencies.

## Measured here

Production build, headless Chrome: 146 KB before the engine (budget 150). First paint about 0.3 s on simulated cable and 0.95 s on simulated fast 4G with the processor slowed four times. No layout shift. Lowest text contrast in any state 5.5:1.

## Tried with the other systems

The eight other branches, as pushed on 29 December, were merged onto this one in a local throwaway copy (no conflicts, nothing pushed) and typechecked clean. Checked there in Chrome with software rendering: settings, controls, credits and multiplayer opening over the title and returning to it, play by mouse, touch and scripted gamepad, host and join between two tabs, a room that does not answer, "Play alone" from an invitation, and coming back to the menu.

## Not verified, or left open

- **No real devices.** Safari, Firefox, iPhones, Android and real gamepads were not available. Touch and gamepad were driven by a script in Chrome.
- **Smoothness** of the palm sway, parallax and walk-in was not judged; this machine has no GPU.
- **Joining over the internet.** Hosting from the lobby, opening the invite link, typing a name and joining were tested between two tabs with the real `net` and `ui` branches, using the in-browser transport (`?net=bc`). A join between two machines was not.
- **Copy that depends on others.** "Start broke at a scrappy delivery startup", the vehicle list, the line about on-screen touch controls and "no account to make" come from the other briefs. Change them in `index.html` and `sheets.ts` if those systems turn out differently.
- **Share image address.** `og:image` is a path, and several services want a full address. Put the final domain in front of it in `index.html` once it is known.
