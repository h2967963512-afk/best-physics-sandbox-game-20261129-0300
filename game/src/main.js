// Tumbleworks — main.js: boot and the fixed-step loop.
// The loop runs at a fixed 1/120 s step with an accumulator, so the simulation
// is the same no matter the frame rate. `?seed=N` fixes the scene;
// `?shot=start|play|collapse|end&seed=N` stages a screenshot scene (see shots.js).

import { STEP, WORLD_W, WORLD_H } from './config.js';
import { createWorld, stepWorld, setupChallenge, runChallengeTest, spawnBody, addSpring, clearDynamic } from './world.js';
import { render } from './render.js';
import { attachInput } from './input.js';
import { stageShot } from './shots.js';
import { playThud, playCreak, playSnap, playBoing, playSuccess, playFail } from './audio.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 7;
const shot = params.get('shot');

const canvas = document.getElementById('game');
canvas.width = WORLD_W;
canvas.height = WORLD_H;
const ctx = canvas.getContext('2d');

const world = createWorld(seed);

// Wire the DOM toolbar (buttons and sliders live in index.html).
const ui = {
  toolButtons: [...document.querySelectorAll('[data-tool]')],
  challengeButtons: [...document.querySelectorAll('[data-challenge]')],
  pauseBtn: document.getElementById('pauseBtn'),
  restartBtn: document.getElementById('restartBtn'),
  clearBtn: document.getElementById('clearBtn'),
  muteBtn: document.getElementById('muteBtn'),
  gridBtn: document.getElementById('gridBtn'),
  testBtn: document.getElementById('testBtn'),
  freeBtn: document.getElementById('freeBtn'),
  gravitySlider: document.getElementById('gravitySlider'),
  windSlider: document.getElementById('windSlider'),
  gravityLabel: document.getElementById('gravityValue'),
  windLabel: document.getElementById('windValue'),
};
const controls = attachInput(world, canvas, ui);

// Sound hooks: the world collects impacts; the loop turns them into sounds.
// (The world itself stays silent so the simulation is testable without audio.)
let lastImpactSound = 0;
let lastCreak = 0;
function playWorldSounds() {
  const now = world.time;
  for (const hit of world.recentImpacts) {
    if (now - lastImpactSound < 0.05) continue;
    lastImpactSound = now;
    playThud(Math.min(1, hit.speed / 700));
  }
  for (const s of world.recentSprings) {
    if (s.kind === 'snap') playSnap();
    else if (s.kind === 'stretch' && now - lastCreak > 0.5) { lastCreak = now; playCreak(); }
  }
  world.recentImpacts.length = 0;
  world.recentSprings.length = 0;
}

let lastBannerKind = null;
function playBannerSounds() {
  const b = world.banner;
  if (!b) { lastBannerKind = null; return; }
  if (b.kind === lastBannerKind) return;
  lastBannerKind = b.kind;
  if (b.kind === 'pass') playSuccess();
  else if (b.kind === 'fail') playFail();
  else if (b.kind === 'info' && b.text.includes('Rolling')) playBoing();
}

// Staged screenshot scenes run the real simulation forward, then freeze.
if (shot) {
  stageShot(world, shot, seed);
  world.shotReady = true;
  document.title = `Tumbleworks — shot ${shot}`;
} else {
  world.screen = 'title';
}

let accumulator = 0;
let lastTime = performance.now();
let frames = 0;

function frame(now) {
  const elapsed = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  accumulator += elapsed;
  let steps = 0;
  while (accumulator >= STEP && steps < 12) {
    stepWorld(world, STEP);
    playWorldSounds();
    playBannerSounds();
    accumulator -= STEP;
    steps++;
  }
  if (steps === 12) accumulator = 0; // dropped frames: never spiral
  render(ctx, world);
  frames++;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A debug handle for the play-test and for anyone poking at the game in the
// console: the live world, the controls and a few read-only facts.
window.TUMBLEWORKS = {
  world,
  controls,
  setupChallenge: (id) => setupChallenge(world, id),
  runChallengeTest: () => runChallengeTest(world),
  spawnBody: (kind, x, y, opts) => spawnBody(world, kind, x, y, opts),
  addSpring: (a, ax, ay, b, bx, by, kind) => addSpring(world, a, ax, ay, b, bx, by, kind),
  clearDynamic: () => clearDynamic(world),
  version: '1.0.0',
  state() {
    return {
      screen: world.screen,
      running: world.running,
      bodies: world.bodies.length,
      dynamic: world.bodies.filter((b) => !b.isStatic).length,
      springs: world.springs.filter((s) => !s.broken).length,
      score: world.score,
      best: world.best,
      challenge: world.challenge ? { id: world.challenge.id, phase: world.challenge.phase } : null,
      banner: world.banner ? world.banner.text : null,
      time: world.time,
      frames,
    };
  },
};
