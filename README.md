# LABYRINTH — Maze Runner

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/pebzremote-debug/embermaze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/pebzremote-debug/embermaze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

Entered in the make.fun bounty [Make the best maze game](https://make.fun/bounty/best-maze-game-20261212-1200) on [make.fun](https://make.fun).

A complete, original maze game that plays offline in a desktop browser from
its own static files. Race through a procedural labyrinth to the golden
EXIT gate: the map fills in as you explore, stars add bonus score, and
every run is timed, counted, and scored.

![Menu](screenshots/1-menu.jpg)
![Exploring the maze](screenshots/2-play.jpg)
![The map filling in](screenshots/3-map.jpg)
![Level clear](screenshots/4-win.jpg)

## How to play

Open `game/index.html` in a desktop browser — it works straight from
`file://`, with no server and no network request. Or serve it:

```sh
node serve.ts        # then open http://localhost:8080
```

- **Move** — arrow keys / WASD, swipe, or the on-screen pad
- **Hint** — H (shows the route for 2.5s, costs 3 seconds)
- **Pause** — P · **Restart** — R

Reach the golden EXIT gate (bottom-right). From level 3 the gate is
locked — pick up the key first. Stars are worth +150 each. Score =
1000 − time×4 − moves×2 + stars×150. The MAP panel fills in as you
explore and always marks the EXIT; the compass under it points the way.
Best time per mode and level is remembered in `localStorage`.

## Modes

| Mode | What changes |
|------|--------------|
| Classic | Endless levels; the maze grows from 11×11 to 31×31 |
| Fog of War | You only see a few cells around you; the map is your memory |
| Blitz 90s | Beat the clock while the Warden hunts you through the maze |

Every maze is generated fresh from a seed (recursive backtracker with
light braiding, so there are real route choices) and verified solvable
by BFS pathfinding, which also powers the hint, the key placement, and
the Warden.

## What's inside

- `game/index.html` — the whole game in one self-contained file (no
  libraries, no image or audio files, no network requests; art is canvas
  drawing and sound is synthesized WebAudio).
- `main.ts` — Node 22 entrypoint: copies `game/` and `screenshots/` to
  the output directory and writes `dossier.json` with the vendored
  library.
- `vendor/makefun-game.ts` — the make.fun game library, copied unchanged.
- `screenshots/` — four real renders of the game (menu, exploring, map
  filling in, level clear), reproducible via `shots.json` query strings.
- `serve.ts` — a tiny static server for local play.
- `LAPORAN.md` — build report: how to run, design decisions, test
  results, known limitations.

Deterministic states for screenshots and checks:
`game/index.html?shot=menu|play|map|win&seed=7` walks the real maze with
the real movement and visibility rules, and `?test=1` runs the in-page
logic checks.

## License

MIT — see [LICENSE](LICENSE). All art, sound, names, and code are
original to this entry; `vendor/makefun-game.ts` is the make.fun kit
library, copied unchanged as the bounty requires.
