// Tumbleworks — input.js: mouse and keyboard tools, plus the DOM toolbar.
// Click/drag on the canvas to build; the toolbar above the canvas picks the
// tool, the challenge and the simulation controls. All coordinates are world
// coordinates (the canvas is 1280x720 internally, scaled by CSS).

import { WORLD_W, WORLD_H, GROUND_Y, TOOLS, CHALLENGES } from './config.js';
import { spawnBody, removeBody, addSpring, clearDynamic, setupChallenge, runChallengeTest, explodeAt, showBanner } from './world.js';
import { bodyAtPoint, bodyNearPoint, wakeBody } from './physics.js';
import { unlockAudio, setMuted, isMuted, playClick, playExplosion } from './audio.js';

const TOOL_KEYS = { 1: 'ball', 2: 'crate', 3: 'plank', 4: 'wheel', 5: 'spring', 6: 'rope', 7: 'erase', 8: 'boom', 9: 'grab' };
const GRID = 20;

function toLocal(body, wx, wy) {
  const c = Math.cos(-body.angle), s = Math.sin(-body.angle);
  const dx = wx - body.x, dy = wy - body.y;
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

/** Clamp a local anchor point onto the body's shape, so a near-miss click
 * still anchors on the body's edge instead of floating beside it. */
function clampAnchor(body, lx, ly) {
  if (body.type === 'circle') {
    const d = Math.hypot(lx, ly);
    if (d > body.radius) { lx *= body.radius / d; ly *= body.radius / d; }
    return { x: lx, y: ly };
  }
  return {
    x: Math.max(-body.w / 2, Math.min(body.w / 2, lx)),
    y: Math.max(-body.h / 2, Math.min(body.h / 2, ly)),
  };
}

function snap(world, v) {
  return world.gridSnap ? Math.round(v / GRID) * GRID : v;
}

export function attachInput(world, canvas, ui) {
  const state = {
    mouseDown: false,
    dragStart: null, // {x, y}
    dragCurrent: null,
    springFirst: null, // {body, lx, ly}
    grabBody: null,
    lastMouse: null,
  };
  world.input = state;

  function toWorld(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * WORLD_W,
      y: ((e.clientY - rect.top) / rect.height) * WORLD_H,
    };
  }

  function setTool(tool) {
    world.tool = tool;
    state.springFirst = null;
    state.grabBody = null;
    world.ghost = null;
    playClick();
    for (const btn of ui.toolButtons) btn.classList.toggle('active', btn.dataset.tool === tool);
  }

  function togglePause() {
    if (world.screen === 'title') { startPlaying(); return; }
    world.running = !world.running;
    world.screen = world.running ? 'playing' : 'paused';
    ui.pauseBtn.textContent = world.running ? '⏸ Pause' : '▶ Play';
  }

  function startPlaying() {
    world.screen = 'playing';
    world.running = true;
    ui.pauseBtn.textContent = '⏸ Pause';
  }

  function restart() {
    clearDynamic(world);
    world.score = 0;
    startPlaying();
    showBanner(world, 'Fresh sandbox', 'Build something and break it.', 'info', 2.5);
  }

  // ---- canvas mouse ---------------------------------------------------------
  canvas.addEventListener('pointerdown', (e) => {
    unlockAudio();
    if (world.screen === 'title') { startPlaying(); return; }
    canvas.setPointerCapture(e.pointerId);
    const p = toWorld(e);
    state.mouseDown = true;
    state.lastMouse = p;
    const tool = world.tool;
    if (tool === 'plank') {
      state.dragStart = { x: snap(world, p.x), y: snap(world, p.y) };
      state.dragCurrent = state.dragStart;
    } else if (tool === 'spring' || tool === 'rope') {
      // Springs and ropes may anchor to static bodies (cliffs, walls) too,
      // and a click within 45 px of a body grabs it (see bodyNearPoint).
      const body = bodyNearPoint(world.bodies, p.x, p.y, 45, true);
      if (!body) { state.springFirst = null; return; }
      const l = toLocal(body, p.x, p.y);
      const local = clampAnchor(body, l.x, l.y);
      if (!state.springFirst) {
        state.springFirst = { body, lx: local.x, ly: local.y };
        playClick();
      } else {
        const first = state.springFirst;
        if (first.body !== body) {
          addSpring(world, first.body, first.lx, first.ly, body, local.x, local.y, tool);
          playClick();
        }
        state.springFirst = null;
      }
    } else if (tool === 'erase') {
      const body = bodyAtPoint(world.bodies, p.x, p.y);
      if (body) { removeBody(world, body); playClick(); }
    } else if (tool === 'boom') {
      explodeAt(world, p.x, p.y);
      playExplosion();
    } else if (tool === 'grab') {
      const body = bodyAtPoint(world.bodies, p.x, p.y);
      if (body) { state.grabBody = body; wakeBody(body); }
    } else {
      // Spawn tools: ball, crate, wheel place immediately on click.
      const x = snap(world, p.x), y = snap(world, p.y);
      const b = spawnBody(world, tool, x, y);
      if (b) playClick();
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = toWorld(e);
    state.lastMouse = p;
    if (!state.mouseDown) return;
    if (world.tool === 'plank' && state.dragStart) {
      state.dragCurrent = { x: snap(world, p.x), y: snap(world, p.y) };
      const dx = state.dragCurrent.x - state.dragStart.x;
      const dy = state.dragCurrent.y - state.dragStart.y;
      const len = Math.hypot(dx, dy);
      world.ghost = {
        kind: 'plank',
        x0: state.dragStart.x, y0: state.dragStart.y,
        x1: state.dragCurrent.x, y1: state.dragCurrent.y,
        valid: len >= TOOLS.plank.minLength,
      };
    } else if (world.tool === 'grab' && state.grabBody) {
      const b = state.grabBody;
      wakeBody(b);
      b.vx = (p.x - b.x) * 14;
      b.vy = (p.y - b.y) * 14;
      b.angVel *= 0.9;
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    state.mouseDown = false;
    if (world.tool === 'plank' && state.dragStart && state.dragCurrent) {
      const dx = state.dragCurrent.x - state.dragStart.x;
      const dy = state.dragCurrent.y - state.dragStart.y;
      const len = Math.hypot(dx, dy);
      if (len >= TOOLS.plank.minLength) {
        const clamped = Math.min(len, TOOLS.plank.maxLength);
        const angle = Math.atan2(dy, dx);
        const cx = state.dragStart.x + (Math.cos(angle) * clamped) / 2;
        const cy = state.dragStart.y + (Math.sin(angle) * clamped) / 2;
        const b = spawnBody(world, 'plank', cx, cy, { length: clamped, angle });
        if (b) playClick();
      } else {
        const b = spawnBody(world, 'plank', state.dragStart.x, state.dragStart.y, { length: 140, angle: 0 });
        if (b) playClick();
      }
    }
    state.dragStart = null;
    state.dragCurrent = null;
    state.grabBody = null;
    world.ghost = null;
  });

  canvas.addEventListener('pointerleave', () => {
    state.mouseDown = false;
    state.dragStart = null;
    state.dragCurrent = null;
    state.grabBody = null;
    world.ghost = null;
  });

  // ---- keyboard ---------------------------------------------------------------
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    const key = e.key.toLowerCase();
    if (TOOL_KEYS[e.key]) { setTool(TOOL_KEYS[e.key]); return; }
    if (key === ' ') { e.preventDefault(); togglePause(); }
    else if (key === 'r') restart();
    else if (key === 'g') {
      world.gridSnap = !world.gridSnap;
      ui.gridBtn.classList.toggle('active', world.gridSnap);
    } else if (key === 'm') {
      setMuted(!isMuted());
      ui.muteBtn.textContent = isMuted() ? '🔇 Muted' : '🔊 Sound';
    } else if (key === 'escape') togglePause();
    else if (key === 'enter' && world.screen === 'title') startPlaying();
  });

  // ---- toolbar ----------------------------------------------------------------
  for (const btn of ui.toolButtons) {
    btn.addEventListener('click', () => { unlockAudio(); setTool(btn.dataset.tool); });
  }
  ui.pauseBtn.addEventListener('click', () => { unlockAudio(); togglePause(); });
  ui.restartBtn.addEventListener('click', () => { unlockAudio(); restart(); });
  ui.clearBtn.addEventListener('click', () => { unlockAudio(); clearDynamic(world); playClick(); });
  ui.muteBtn.addEventListener('click', () => {
    unlockAudio();
    setMuted(!isMuted());
    ui.muteBtn.textContent = isMuted() ? '🔇 Muted' : '🔊 Sound';
  });
  ui.gridBtn.addEventListener('click', () => {
    world.gridSnap = !world.gridSnap;
    ui.gridBtn.classList.toggle('active', world.gridSnap);
  });
  for (const btn of ui.challengeButtons) {
    btn.addEventListener('click', () => {
      unlockAudio();
      setupChallenge(world, btn.dataset.challenge);
      startPlaying();
      for (const b of ui.challengeButtons) b.classList.toggle('active', b === btn);
      ui.testBtn.textContent = btn.dataset.challenge === 'bridge' ? '🧪 Test bridge'
        : btn.dataset.challenge === 'tower' ? '🫨 Shake test' : '🎲 Roll the ball!';
      ui.testBtn.disabled = false;
    });
  }
  ui.testBtn.addEventListener('click', () => { unlockAudio(); runChallengeTest(world); });
  ui.gravitySlider.addEventListener('input', () => {
    world.gravity = Number(ui.gravitySlider.value);
    ui.gravityLabel.textContent = `${Math.round(world.gravity)}`;
  });
  ui.windSlider.addEventListener('input', () => {
    world.wind = Number(ui.windSlider.value);
    ui.windLabel.textContent = `${Math.round(world.wind)}`;
  });
  ui.freeBtn.addEventListener('click', () => {
    unlockAudio();
    clearDynamic(world);
    startPlaying();
    for (const b of ui.challengeButtons) b.classList.remove('active');
    ui.testBtn.disabled = true;
    ui.testBtn.textContent = '🧪 Test';
  });

  // Expose the controls the main loop and the tests need.
  return { setTool, togglePause, startPlaying, restart };
}
