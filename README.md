# 🔥 Ember Isle — Survive the Night

[![make.fun bounty](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![make.fun rank](https://make.fun/badge/best-survival-game-20261130-2200/Limit99/makefun-survival-game/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![make.fun reward](https://make.fun/badge/best-survival-game-20261130-2200/Limit99/makefun-survival-game/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)

An original survival game built for the [Make the best survival game](https://make.fun/bounty/best-survival-game-20261130-2200) bounty on make.fun.

## The game

Shipwrecked on **Ember Isle**, you have nothing but the clothes on your back. Gather
**wood**, **stone**, **berries** and **leaves**; craft a **campfire** to cook and keep the
**dusk wolves** at bay, a **shelter** to sleep through the night, a **spear** to hunt the
isle hares — and defend yourself — and a **torch** to carry light into the dark. Hunger
drains, the cold bites at night, and each dawn the wolves grow bolder. How many days can
you survive?

- **Day/night cycle** — daylight is safe gathering time; dusk warns you; night belongs to the wolves.
- **Weather** — sudden rain slows you and shrinks your firelight.
- **Gather → craft → survive** — every craft spends one resource to save another: wood for a fire is wood not spent on a shelter.
- **Cooking** — raw meat is a risky meal; cook it at a campfire for a real dinner.
- **Warnings before danger** — wolves spawn just off screen with a howl, and a red edge-arrow points at the nearest one.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` with any static server).
No network requests, no build step, no cookies — everything runs from the files in `game/`.

| Input | Action |
|---|---|
| WASD / Arrows | Move (or click a spot to walk there) |
| E or Click a node | Gather / chop / pick |
| Space or Click a creature | Attack with spear (or fists) |
| 1–5 | Craft: campfire, shelter, spear, torch, bandage |
| Q | Eat a berry (cooked meat first, if you have it) |
| C | Cook raw meat at a lit campfire |
| Z | Sleep in a shelter (night only — skips to dawn) |
| P / M | Pause / mute |

## Files

- `game/index.html` + `game/css/style.css` — page and HUD styling
- `game/js/config.js` — every tuning number in one place
- `game/js/random.js` — seeded random helpers (one seed replays a world)
- `game/js/world.js` — the island, its nodes, weather, and the day/night clock
- `game/js/player.js` — movement, gathering, eating, sleeping, hunger and cold
- `game/js/creatures.js` — isle hares and dusk wolves
- `game/js/crafting.js` — the five recipes and what they cost
- `game/js/hud.js` — bars, clock, inventory, craft panel, toasts, screens
- `game/js/audio.js` — generated WebAudio sounds (no audio files)
- `game/js/shots.js` — screenshot scenes (`?shot=day|night|craft|storm&seed=…`)
- `game/js/main.js` — game loop, input, camera, and all canvas rendering

## Screenshots

Real renders of the game in a browser (see `shots.json` for the scene each one stages):

1. `1-day.jpg` — morning gathering in full daylight
2. `2-night.jpg` — deep night: campfire lit, wolves circling, torch in hand
3. `3-craft.jpg` — midday with a full pouch and every recipe affordable
4. `4-storm.jpg` — rain at dusk, shelter built, a wolf at the tree line

## License

MIT — see [LICENSE](LICENSE).
