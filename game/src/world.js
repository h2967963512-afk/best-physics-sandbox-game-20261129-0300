// Tumbleworks — world.js: scene state, challenges and scoring.
// The world owns the bodies, springs, particles, the active challenge and its
// verdict. It knows nothing about the DOM; render.js draws it, input.js drives it.

import {
  WORLD_W, WORLD_H, GROUND_Y, GRAVITY_DEFAULT, WIND_DEFAULT,
  CHALLENGES, SCORE, TOOLS,
} from './config.js';
import { makeRng, range, int } from './random.js';
import { createBody, createSpring, stepPhysics, explode, resetIds } from './physics.js';

export const SCREENS = { TITLE: 'title', PLAYING: 'playing', PAUSED: 'paused' };

export function createWorld(seed) {
  resetIds();
  const rng = makeRng(seed ?? 7);
  const world = {
    seed: seed ?? 7,
    rng,
    time: 0,
    screen: SCREENS.TITLE,
    running: false, // simulation advancing
    bodies: [],
    springs: [],
    particles: [],
    flashes: [],
    gravity: GRAVITY_DEFAULT,
    wind: WIND_DEFAULT,
    shake: 0, // 0..1, decays over time
    shakeTimeLeft: 0,
    gridSnap: false,
    muted: false,
    tool: 'ball',
    challenge: null, // {id, phase, timer, partsAtStart, ...}
    banner: null, // {text, sub, kind, until}
    score: 0,
    best: 0,
    challengeResults: {}, // id -> {passed, score}
    stats: { spawned: 0, impacts: 0 },
    events: { impacts: [], springs: [] },
    recentImpacts: [], recentSprings: [],
    decor: makeDecor(rng),
    // Challenge-specific live state, reset by setupChallenge.
    test: null,
    launchBall: null,
    _contacts: [],
  };
  buildStaticScene(world);
  loadBest(world);
  return world;
}

function makeDecor(rng) {
  const clouds = [];
  for (let i = 0; i < 7; i++) {
    clouds.push({ x: range(rng, 0, WORLD_W), y: range(rng, 40, 200), s: range(rng, 0.6, 1.5), v: range(rng, 4, 12) });
  }
  const hills = [];
  for (let i = 0; i < 5; i++) {
    hills.push({ x: range(rng, 0, WORLD_W), r: range(rng, 120, 260), h: range(rng, 40, 110) });
  }
  return { clouds, hills };
}

function buildStaticScene(world) {
  // Ground: one wide static box, plus side walls so nothing escapes.
  world.bodies.push(createBody({ type: 'box', x: WORLD_W / 2, y: GROUND_Y + 36, w: WORLD_W + 400, h: 72, material: 'stone', isStatic: true, label: 'ground' }));
  // Tall side walls and a ceiling above the screen keep blasted bodies in the
  // world; the ceiling is never drawn, the walls show as slivers at the edges.
  world.bodies.push(createBody({ type: 'box', x: -40, y: 360, w: 80, h: 2720, material: 'stone', isStatic: true, label: 'wall-l' }));
  world.bodies.push(createBody({ type: 'box', x: WORLD_W + 40, y: 360, w: 80, h: 2720, material: 'stone', isStatic: true, label: 'wall-r' }));
  world.bodies.push(createBody({ type: 'box', x: WORLD_W / 2, y: -40, w: WORLD_W + 400, h: 80, material: 'stone', isStatic: true, label: 'ceiling' }));
  // A raised shelf high in the middle of the scene for dropping things from.
  // (Kept clear of the launch cannon's line of fire on the left.)
  world.bodies.push(createBody({ type: 'box', x: 650, y: 380, w: 220, h: 22, material: 'wood', isStatic: true, label: 'shelf' }));
}

/** The gap challenge needs the ground split: rebuild the ground with a hole. */
function rebuildGroundWithGap(world) {
  const c = CHALLENGES.bridge;
  world.bodies = world.bodies.filter((b) => b.label !== 'ground');
  world.bodies.push(createBody({ type: 'box', x: c.gapX0 / 2, y: GROUND_Y + 36, w: c.gapX0, h: 72, material: 'stone', isStatic: true, label: 'ground' }));
  world.bodies.push(createBody({ type: 'box', x: (c.gapX1 + WORLD_W) / 2 + 200, y: GROUND_Y + 36, w: WORLD_W - c.gapX1 + 400, h: 72, material: 'stone', isStatic: true, label: 'ground' }));
  // Cliff faces at the gap edges so a bridge can rest on them.
  world.bodies.push(createBody({ type: 'box', x: c.gapX0 - 8, y: GROUND_Y - 30, w: 16, h: 60, material: 'stone', isStatic: true, label: 'cliff' }));
  world.bodies.push(createBody({ type: 'box', x: c.gapX1 + 8, y: GROUND_Y - 30, w: 16, h: 60, material: 'stone', isStatic: true, label: 'cliff' }));
}

function restoreFullGround(world) {
  world.bodies = world.bodies.filter((b) => b.label !== 'ground' && b.label !== 'cliff');
  world.bodies.push(createBody({ type: 'box', x: WORLD_W / 2, y: GROUND_Y + 36, w: WORLD_W + 400, h: 72, material: 'stone', isStatic: true, label: 'ground' }));
}

function loadBest(world) {
  try {
    const raw = localStorage.getItem('tumbleworks-best');
    if (raw) world.best = JSON.parse(raw).score || 0;
    const res = localStorage.getItem('tumbleworks-challenges');
    if (res) world.challengeResults = JSON.parse(res);
  } catch { /* storage unavailable: best stays 0 */ }
}

export function saveBest(world) {
  try {
    localStorage.setItem('tumbleworks-best', JSON.stringify({ score: world.best }));
    localStorage.setItem('tumbleworks-challenges', JSON.stringify(world.challengeResults));
  } catch { /* ignore */ }
}

// ---- spawning ---------------------------------------------------------------

export function spawnBody(world, kind, x, y, opts = {}) {
  const rng = world.rng;
  if (world.bodies.length >= 400) return null;
  let body = null;
  if (kind === 'ball') {
    body = createBody({ type: 'circle', x, y, radius: opts.radius || TOOLS.ball.radius, material: 'ball', hue: int(rng, 0, 359) });
  } else if (kind === 'wheel') {
    body = createBody({ type: 'circle', x, y, radius: opts.radius || TOOLS.wheel.radius, material: 'rubber' });
  } else if (kind === 'crate') {
    const s = opts.size || TOOLS.crate.size;
    body = createBody({ type: 'box', x, y, w: s, h: s, angle: opts.angle || 0, material: opts.material || 'wood' });
  } else if (kind === 'plank') {
    body = createBody({ type: 'box', x, y, w: opts.length || 140, h: TOOLS.plank.thickness, angle: opts.angle || 0, material: 'wood' });
  } else if (kind === 'weight') {
    body = createBody({ type: 'circle', x, y, radius: CHALLENGES.bridge.weightRadius, material: 'metal', label: 'weight' });
  }
  if (!body) return null;
  world.bodies.push(body);
  world.stats.spawned++;
  return body;
}

export function removeBody(world, body) {
  world.bodies = world.bodies.filter((b) => b !== body);
  world.springs = world.springs.filter((s) => s.a !== body && s.b !== body);
}

export function addSpring(world, a, ax, ay, b, bx, by, kind) {
  if (world.springs.length >= 200) return null;
  const s = createSpring(a, b, ax, ay, bx, by, kind);
  world.springs.push(s);
  return s;
}

export function clearDynamic(world) {
  // Keep the permanent statics (ground, walls, shelf); drop challenge statics
  // (basket walls, cliff faces) as well as every dynamic body.
  world.bodies = world.bodies.filter((b) => b.isStatic && b.label !== 'basket' && b.label !== 'cliff');
  world.springs = [];
  world.particles = [];
  world.flashes = [];
  world.test = null;
  world.launchBall = null;
  if (world.challenge) world.challenge.phase = 'build';
  world.challenge = null;
  world.banner = null;
  world.score = 0;
  restoreFullGround(world);
}

// ---- challenges -------------------------------------------------------------

export function setupChallenge(world, id) {
  clearDynamic(world);
  const cfg = CHALLENGES[id];
  world.challenge = { id, phase: 'build', timer: 0, partsAtStart: 0, result: null };
  if (id === 'bridge') rebuildGroundWithGap(world);
  if (id === 'launch') {
    // A basket: two low walls and a floor on the right.
    const b = CHALLENGES.launch;
    world.bodies.push(createBody({ type: 'box', x: b.basketX0 - 8, y: (b.basketY0 + b.basketY1) / 2, w: 16, h: b.basketY1 - b.basketY0, material: 'metal', isStatic: true, label: 'basket' }));
    world.bodies.push(createBody({ type: 'box', x: b.basketX1 + 8, y: (b.basketY0 + b.basketY1) / 2, w: 16, h: b.basketY1 - b.basketY0, material: 'metal', isStatic: true, label: 'basket' }));
  }
  if (id === 'tower') {
    // A starter crate so the player is not starting from nothing.
    spawnBody(world, 'crate', 230, GROUND_Y - 24, { size: 46 });
  }
  world.challenge.partsAtStart = countPlayerParts(world);
  showBanner(world, cfg.name, cfg.blurb, 'info', 4);
  return world.challenge;
}

export function countPlayerParts(world) {
  return world.bodies.filter((b) => !b.isStatic).length;
}

export function showBanner(world, text, sub, kind, seconds) {
  world.banner = { text, sub: sub || '', kind: kind || 'info', until: world.time + (seconds ?? 3) };
}

/** The big action button: Test / Shake / Launch, depending on the challenge. */
export function runChallengeTest(world) {
  const ch = world.challenge;
  if (!ch || ch.phase !== 'build') return;
  if (ch.id === 'bridge') {
    const c = CHALLENGES.bridge;
    const weight = spawnBody(world, 'weight', c.gapCX, 120, {});
    world.test = { kind: 'bridge', weight, timer: 0, passed: null };
    ch.phase = 'testing';
    showBanner(world, 'Testing the bridge…', 'Hold the weight for 3 seconds.', 'info', 3.5);
  } else if (ch.id === 'tower') {
    world.shake = 1;
    world.shakeTimeLeft = CHALLENGES.tower.shakeSeconds;
    world.test = { kind: 'tower', timer: 0, passed: null };
    ch.phase = 'testing';
    showBanner(world, 'Shake test!', 'Keep the tower standing for 4 seconds.', 'info', 4);
  } else if (ch.id === 'launch') {
    const c = CHALLENGES.launch;
    const ball = spawnBody(world, 'ball', c.ballStartX, c.ballStartY, { radius: 20 });
    ball.vx = 220; // a firm nudge off the shelf, onto the player's track
    world.launchBall = ball;
    world.test = { kind: 'launch', ball, timer: 0, passed: null };
    ch.phase = 'testing';
    showBanner(world, 'Rolling…', 'Guide the ball into the basket.', 'info', 3);
  }
}

function finishChallenge(world, passed) {
  const ch = world.challenge;
  if (!ch) return;
  const cfg = CHALLENGES[ch.id];
  const par = ch.id === 'bridge' ? SCORE.bridgePar : ch.id === 'tower' ? SCORE.towerPar : SCORE.launchPar;
  const used = Math.max(0, countPlayerParts(world) - ch.partsAtStart);
  const partBonus = passed ? Math.max(0, SCORE.partBonusMax - Math.max(0, used - par) * 25) : 0;
  const gained = passed ? SCORE.challengePass + partBonus : 0;
  world.score += gained;
  if (world.score > world.best) { world.best = world.score; }
  ch.phase = passed ? 'passed' : 'failed';
  ch.result = { passed, score: gained, used };
  world.challengeResults[ch.id] = { passed, score: gained, at: Date.now() };
  saveBest(world);
  if (passed) {
    showBanner(world, `${cfg.name} — PASSED!`, `+${gained} points · ${used} parts used`, 'pass', 6);
  } else {
    showBanner(world, `${cfg.name} — not quite`, 'Break it, rebuild it, try again.', 'fail', 6);
  }
  world.test = null;
  world.shake = 0;
  world.shakeTimeLeft = 0;
}

function updateChallenge(world, dt) {
  const ch = world.challenge;
  if (!ch || ch.phase !== 'testing' || !world.test) return;
  const t = world.test;
  t.timer += dt;
  if (t.kind === 'bridge') {
    const c = CHALLENGES.bridge;
    const w = t.weight;
    const fell = !w || w.y > GROUND_Y + 80 || w.x < c.gapX0 - 120 || w.x > c.gapX1 + 120;
    const holding = w && w.y < GROUND_Y - 10 && Math.abs(w.vy) < 60;
    if (fell) finishChallenge(world, false);
    else if (holding && t.timer >= c.testSeconds) finishChallenge(world, true);
    else if (t.timer > 8) finishChallenge(world, false);
  } else if (t.kind === 'tower') {
    const c = CHALLENGES.tower;
    const inZone = world.bodies.filter((b) => !b.isStatic && b.x > c.zoneX0 && b.x < c.zoneX1);
    // Top edge of the highest body in the zone (a 6-crate stack tops out at y 372).
    const top = inZone.length > 0 ? Math.min(...inZone.map((b) => b.y - (b.type === 'circle' ? b.radius : b.h / 2))) : Infinity;
    // Pass if at least five of the six crates are still stacked in the zone:
    // a neat tower survives the rumble, a sloppy one sheds more than one.
    const standing = inZone.length >= c.blocksNeeded - 1 && top < c.zoneTop + 70;
    if (t.timer >= c.shakeSeconds) finishChallenge(world, standing);
  } else if (t.kind === 'launch') {
    const c = CHALLENGES.launch;
    const ball = t.ball;
    if (!ball) { finishChallenge(world, false); return; }
    const inBasket = ball.x > c.basketX0 && ball.x < c.basketX1 && ball.y > c.basketY0 && ball.y < c.basketY1 && Math.abs(ball.vx) < 200;
    if (inBasket) finishChallenge(world, true);
    else if (t.timer > 10 || ball.y > GROUND_Y + 60) finishChallenge(world, false);
  }
}

// ---- particles / flashes ------------------------------------------------------

function addParticles(world, x, y, n, color, speed) {
  for (let i = 0; i < n; i++) {
    const a = world.rng() * Math.PI * 2;
    const v = (0.3 + world.rng() * 0.7) * (speed || 120);
    world.particles.push({
      x, y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      life: 0.5 + world.rng() * 0.5, maxLife: 1,
      size: 2 + world.rng() * 4, color,
    });
  }
  if (world.particles.length > 400) world.particles.splice(0, world.particles.length - 400);
}

function handleEvents(world) {
  // Stash a copy for the main loop's sound hooks, then clear the live lists.
  world.recentImpacts = world.events.impacts.slice();
  world.recentSprings = world.events.springs.slice();
  for (const hit of world.events.impacts) {
    world.stats.impacts++;
    if (hit.speed > 260) {
      addParticles(world, hit.x, hit.y, 6, '#cbb89a', hit.speed * 0.4);
      world.flashes.push({ x: hit.x, y: hit.y, life: 0.18, maxLife: 0.18, r: 10 + hit.speed * 0.03 });
      if (hit.speed > 520) world.shake = Math.max(world.shake, 0.35);
    }
  }
  for (const s of world.events.springs) {
    if (s.kind === 'snap') {
      const wa = s.spring.a;
      addParticles(world, wa.x, wa.y, 8, '#e8b34a', 160);
    }
  }
  world.events.impacts.length = 0;
  world.events.springs.length = 0;
}

// ---- main world step ----------------------------------------------------------

export function stepWorld(world, dt) {
  world.time += dt;
  if (world.shakeTimeLeft > 0) {
    world.shakeTimeLeft -= dt;
    if (world.shakeTimeLeft <= 0) world.shake = 0;
  }
  if (world.running) {
    stepPhysics(world, world.events);
    handleEvents(world);
  }
  updateChallenge(world, dt);
  // Particles drift and fade even while paused (they are cosmetic).
  for (const p of world.particles) {
    p.life -= dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy += 300 * dt;
  }
  world.particles = world.particles.filter((p) => p.life > 0);
  for (const f of world.flashes) f.life -= dt;
  world.flashes = world.flashes.filter((f) => f.life > 0);
  // Clouds drift.
  for (const c of world.decor.clouds) {
    c.x += c.v * dt;
    if (c.x > WORLD_W + 120) c.x = -120;
  }
}

export function explodeAt(world, x, y) {
  explode(world, x, y, 190, 900);
  addParticles(world, x, y, 26, '#ff9a3c', 320);
  addParticles(world, x, y, 14, '#5a5a5a', 200);
  world.flashes.push({ x, y, life: 0.3, maxLife: 0.3, r: 70 });
  world.shake = Math.max(world.shake, 0.6);
}
