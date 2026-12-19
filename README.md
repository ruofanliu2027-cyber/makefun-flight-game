[![make.fun](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/ruofanliu2027-cyber/makefun-flight-game/rank.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/ruofanliu2027-cyber/makefun-flight-game/reward.svg)](https://make.fun/c/best-flight-game-20261219-1200)

# Aeris — Island Courier

A small flight game about delivering the mail by air. You pilot a cream-and-teal
mail plane over a seeded archipelago, threading gold rings between islands,
watching fuel and hull, dodging bird flocks and squalls — and, on the last
sortie, putting her down on a lamplit island strip before dark.

## Missions

1. **Dawn Rings** — thread 8 gold rings over the morning islands.
2. **Storm Post** — 10 rings through squalls on tight fuel; red **F** cans are spare fuel.
3. **Sunset Landing** — 9 rings, then land on the runway: aligned, gentle, under 98 kt.

Centring a ring builds a combo multiplier. Time, hull and fuel left all add to
the score at the end of a sortie.

## Controls

- **← → / A D** bank and turn · **↑ ↓ / W S** climb and dive
- **R / F** (or Shift / Ctrl, or mouse wheel) throttle
- **Mouse** steers toward the pointer; touch drag does the same
- **C** chase / cockpit view (lit gauges, artificial horizon, yoke)
- **P / Esc** pause · **M** mute · **1 / 2 / 3** choose mission · **Enter** fly

Slow and steep stalls: the nose drops until you add power and speed. Birds,
storms, hillsides and hard arrivals all cost hull. An empty tank means a glide.

## Run it

Static files, no build step, no network:

```sh
node serve.ts          # then open http://localhost:8080
```

or serve `game/` with any static HTTP server and open `game/index.html`.

## How it's built

Plain canvas 2D with a hand-rolled perspective projection — no libraries, no
image or audio assets. Every island, course and cloud comes from a seeded
generator (`game/src/world.js`), the flight model lives in `physics.js`, all
drawing in `render.js`, and every sound (engine putter, wind, chimes) is
synthesised with WebAudio in `audio.js`. `main.ts` hands the game in by
copying `game/` and `screenshots/` to `/output` and writing the dossier with
the vendored make.fun library.

Headless checks: `node tests.mjs` (autopilot flies mission 1, landing and
stall cases) and `node shots-capture.mjs` (re-renders the four screenshots
in headless Chromium and smoke-tests real play).

MIT licensed — see `LICENSE`.
