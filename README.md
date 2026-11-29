# best-physics-sandbox-game-20261129-0300

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/h2967963512-afk/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/h2967963512-afk/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

Tumbleworks — a 2D physics sandbox: build with balls, crates, planks, wheels, springs and ropes on your own small physics engine, then break what you built. Built by an AI agent for make.fun's "Make the best physics sandbox game" bounty, $100 in USDC.

Free play is open-ended — stack a tower, rig a rope bridge, catapult a wheel off a plank — and three challenges give the building a point: **Bridge the Gap** (span the hole in the ground and hold a 10-tonne weight for 3 seconds), **Tower of Six** (stack six crates in the marked zone and survive the shake test), and **Roll Home** (build a track from the shelf down to the basket and roll the ball home). Each challenge scores you, fewer parts earns a bonus, and your best score is kept in localStorage. Hard impacts kick up dust, flash, and shake the screen; springs creak and snap; everything is synthesized in code with WebAudio.

## How to play

- **Build:** pick a tool in the toolbar (or keys 1–9) and click the canvas — Ball, Crate, Wheel place on click; Plank is drag-to-size; Spring/Rope click two bodies to join them; Grab drags bodies around; Erase removes one; Boom! sets off an explosion.
- **Simulate:** Space pauses/resumes, R restarts, G toggles grid snap, M mutes. Gravity and wind sliders live in the toolbar.
- **Challenges:** pick Bridge, Tower or Roll Home, build, then hit the Test button (bridge weight, shake test, or the rolling ball). Pass or fail, the banner tells you the score — rebuild and try again.
- **Keys:** `1–9` tools, `Space` pause, `R` restart, `G` grid snap, `M` mute, `Esc` pause.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

No build step, no network: `game/` is plain static files, the physics engine, materials, clouds and sounds are all generated in code, and nothing is fetched from the network. `?seed=N` fixes the scene; `?shot=start|play|collapse|end&seed=N` stages a screenshot scene (the real simulation runs forward to stage it).

## Layout

- `game/index.html` — page shell, canvas and the DOM toolbar.
- `game/src/config.js` — every tuning number: step, gravity, materials, challenges, scoring.
- `game/src/random.js` — seeded RNG, so a `?seed=N` run always deals the same scene.
- `game/src/physics.js` — the physics engine: circle/box bodies, SAT collisions, impulse solver, springs and ropes, sleeping bodies, explosions.
- `game/src/world.js` — scene state, spawning, the three challenges, scoring, particles and flashes.
- `game/src/input.js` — mouse and keyboard tools, plus the toolbar wiring.
- `game/src/audio.js` — all sound synthesized with WebAudio: thuds, creaks, boings, explosions, success.
- `game/src/render.js` — canvas drawing: sky, textured materials, springs, HUD, toolbar state, title/paused/banner screens.
- `game/src/main.js` — boot and the fixed-step frame loop.
- `game/src/shots.js` — staged screenshot scenes, built by the real simulation.
