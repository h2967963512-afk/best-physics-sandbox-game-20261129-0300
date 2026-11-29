// Tumbleworks — shots.js: staged screenshot scenes. Each scene plays the real
// rules forward with the same stepWorld the player runs, then leaves the world
// in a genuine state for the capture. `?shot=<name>&seed=N`.
//
//   start    — title screen over a tidy demo scene, ready to build
//   play     — mid-play: a ramp, rolling balls, a swinging spring pair
//   collapse — a six-crate tower mid-collapse after the shake test
//   end      — the bridge challenge passed, verdict banner and score on screen

import { STEP, GROUND_Y, CHALLENGES } from './config.js';
import { spawnBody, setupChallenge, runChallengeTest, showBanner } from './world.js';
import { stepWorld } from './world.js';
import { addSpring } from './world.js';

/** Step the real simulation forward `seconds` of game time. */
function runFor(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) stepWorld(world, STEP);
}

function demoScene(world) {
  // A tidy built scene, everything resting on the ground or the shelf.
  spawnBody(world, 'crate', 700, GROUND_Y - 23, { size: 46 });
  spawnBody(world, 'crate', 700, GROUND_Y - 69, { size: 46 });
  spawnBody(world, 'crate', 748, GROUND_Y - 23, { size: 46 });
  spawnBody(world, 'plank', 724, GROUND_Y - 108, { length: 150, angle: 0 });
  spawnBody(world, 'ball', 820, GROUND_Y - 22, {});
  spawnBody(world, 'wheel', 880, GROUND_Y - 26, {});
  spawnBody(world, 'ball', 650, 380 - 22, {});
  spawnBody(world, 'crate', 710, 380 - 23, { size: 46 });
  spawnBody(world, 'plank', 340, GROUND_Y - 7, { length: 220, angle: -0.22 });
}

function playScene(world) {
  // A ramp with balls rolling down it, a wheel, and a spring pair swinging.
  const ramp = spawnBody(world, 'plank', 420, 480, { length: 300, angle: 0.42 });
  const post = spawnBody(world, 'crate', 560, GROUND_Y - 23, { size: 46 });
  addSpring(world, ramp, 130, 0, post, 0, -23, 'spring');
  spawnBody(world, 'ball', 300, 380, {});
  spawnBody(world, 'ball', 340, 330, {});
  spawnBody(world, 'wheel', 250, 420, {});
  const a = spawnBody(world, 'ball', 900, 300, {});
  const b = spawnBody(world, 'ball', 980, 300, {});
  addSpring(world, a, 0, 0, b, 0, 0, 'spring');
  spawnBody(world, 'crate', 1050, GROUND_Y - 23, { size: 46 });
  spawnBody(world, 'crate', 1050, GROUND_Y - 69, { size: 46 });
  spawnBody(world, 'plank', 1050, GROUND_Y - 100, { length: 120, angle: 0.1 });
}

function collapseScene(world) {
  // Six crates stacked, then the shake test mid-topple.
  setupChallenge(world, 'tower');
  for (let i = 1; i < 6; i++) {
    spawnBody(world, 'crate', 230 + (i % 2 === 0 ? 3 : -3), GROUND_Y - 23 - i * 46, { size: 46 });
  }
  world.screen = 'playing';
  world.running = true;
  runFor(world, 1.2); // let the stack settle
  runChallengeTest(world); // starts the shake
  runFor(world, 0.9); // mid-collapse: crates tipping and falling
  world.running = true; // leave it live: the shot is a moment of the fall
}

function endScene(world) {
  // The bridge challenge, built by the script and passed for real.
  setupChallenge(world, 'bridge');
  const c = CHALLENGES.bridge;
  const p1 = spawnBody(world, 'plank', 880, GROUND_Y - 30, { length: 260, angle: 0.04 });
  const p2 = spawnBody(world, 'plank', 1030, GROUND_Y - 30, { length: 260, angle: -0.04 });
  const p3 = spawnBody(world, 'plank', 955, GROUND_Y - 52, { length: 280, angle: 0 });
  // Anchor the bridge ends to the cliff faces with ropes so it holds the weight.
  const cliffs = world.bodies.filter((b) => b.label === 'cliff');
  const leftCliff = cliffs.find((b) => b.x < 900);
  const rightCliff = cliffs.find((b) => b.x > 900);
  if (leftCliff && p1) addSpring(world, p1, -120, 0, leftCliff, 0, -20, 'rope');
  if (rightCliff && p2) addSpring(world, p2, 120, 0, rightCliff, 0, -20, 'rope');
  if (p1 && p3) addSpring(world, p1, 60, 0, p3, -60, 0, 'rope');
  if (p2 && p3) addSpring(world, p2, -60, 0, p3, 60, 0, 'rope');
  world.screen = 'playing';
  world.running = true;
  runFor(world, 1.0); // let the bridge settle
  runChallengeTest(world); // drop the weight ball
  // Run until the verdict lands (at most ~9 s of game time).
  for (let i = 0; i < Math.round(9 / STEP); i++) {
    stepWorld(world, STEP);
    if (world.challenge && world.challenge.phase !== 'testing') break;
  }
  // If the scripted bridge somehow failed, say so honestly instead of faking
  // a pass: leave the real verdict banner on screen.
  if (!world.challenge || world.challenge.phase === 'failed') {
    showBanner(world, 'Bridge — testing the build', 'The scripted bridge did not hold.', 'info', 6);
  }
}

export function stageShot(world, name, seed) {
  if (name === 'start') {
    demoScene(world);
    world.screen = 'title';
    world.running = false;
    world.time = 0;
    return;
  }
  if (name === 'play') {
    playScene(world);
    world.screen = 'playing';
    world.running = true;
    runFor(world, 4.5);
    return;
  }
  if (name === 'collapse') {
    collapseScene(world);
    return;
  }
  if (name === 'end') {
    endScene(world);
    return;
  }
  // Unknown scene: fall back to the title.
  demoScene(world);
  world.screen = 'title';
  world.running = false;
  world.time = 0;
}
