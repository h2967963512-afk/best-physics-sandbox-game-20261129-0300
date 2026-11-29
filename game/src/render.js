// Tumbleworks — render.js: everything drawn on the canvas: sky, ground, bodies
// with textured materials, springs, particles, impact flashes, the ghost
// preview, the HUD, the challenge panel and the title / paused / banner screens.
// No images are loaded; every texture is drawn in code.

import { WORLD_W, WORLD_H, GROUND_Y, CHALLENGES, MATERIALS } from './config.js';

const TOOL_NAMES = {
  ball: 'Ball', crate: 'Crate', plank: 'Plank', wheel: 'Wheel',
  spring: 'Spring', rope: 'Rope', erase: 'Erase', boom: 'Boom!', grab: 'Grab',
};

function woodGrain(ctx, body) {
  ctx.save();
  ctx.strokeStyle = 'rgba(90, 55, 15, 0.35)';
  ctx.lineWidth = 1.5;
  const hw = body.w / 2, hh = body.h / 2;
  const lines = Math.max(2, Math.floor(body.w / 34));
  for (let i = 0; i < lines; i++) {
    const y = -hh + ((i + 0.5) / lines) * body.h;
    ctx.beginPath();
    ctx.moveTo(-hw + 4, y);
    ctx.bezierCurveTo(-hw * 0.3, y + 3, hw * 0.3, y - 3, hw - 4, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBody(ctx, body) {
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  const mat = MATERIALS[body.material] || MATERIALS.wood;
  if (body.type === 'circle') {
    const r = body.radius;
    // Rubber tyre ring for wheels, glossy ball otherwise.
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = mat.fill;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = mat.edge;
    ctx.stroke();
    if (body.material === 'rubber') {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
      ctx.fillStyle = '#6d7684';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
      ctx.fillStyle = '#3a3f47';
      ctx.fill();
      // Spokes so rotation reads.
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85);
        ctx.stroke();
      }
    } else {
      // Gloss highlight + a spoke so a rolling ball's spin reads.
      ctx.beginPath();
      ctx.arc(-r * 0.3, -r * 0.35, r * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(r * 0.8, 0);
      ctx.stroke();
      if (body.label === 'weight') {
        ctx.fillStyle = '#2c313a';
        ctx.font = `bold ${Math.round(r * 0.8)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('10t', 0, 1);
      }
    }
  } else {
    const hw = body.w / 2, hh = body.h / 2;
    ctx.beginPath();
    ctx.rect(-hw, -hh, body.w, body.h);
    ctx.fillStyle = mat.fill;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = mat.edge;
    ctx.stroke();
    if (body.material === 'wood') woodGrain(ctx, body);
    if (body.material === 'metal') {
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-hw + 4, -hh + 5);
      ctx.lineTo(hw - 4, -hh + 5);
      ctx.stroke();
      // Rivets.
      ctx.fillStyle = '#5d6b7a';
      for (const [rx, ry] of [[-hw + 8, -hh + 8], [hw - 8, -hh + 8], [-hw + 8, hh - 8], [hw - 8, hh - 8]]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (body.material === 'stone') {
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(-hw + 12 + i * 16, -hh + 8 + (i % 2) * 10, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
  if (body.sleeping) {
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#7fb3ff';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('z', body.x + (body.type === 'circle' ? body.radius : body.w / 2) - 4, body.y - (body.type === 'circle' ? body.radius : body.h / 2) - 4);
    ctx.restore();
  }
}

function drawSpring(ctx, s) {
  if (s.broken) return;
  const ax = s.a.x + (Math.cos(s.a.angle) * s.ax - Math.sin(s.a.angle) * s.ay);
  const ay = s.a.y + (Math.sin(s.a.angle) * s.ax + Math.cos(s.a.angle) * s.ay);
  const bx = s.b.x + (Math.cos(s.b.angle) * s.bx - Math.sin(s.b.angle) * s.by);
  const by = s.b.y + (Math.sin(s.b.angle) * s.bx + Math.cos(s.b.angle) * s.by);
  const len = Math.hypot(bx - ax, by - ay);
  const stretch = (len - s.restLength) / Math.max(1, s.restLength);
  ctx.save();
  if (s.kind === 'rope') {
    ctx.strokeStyle = '#8a6b3a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    // A slack rope sags; a taut one is straight.
    const sag = stretch <= 0.02 ? Math.min(26, len * 0.12) : 0;
    ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + sag, bx, by);
    ctx.stroke();
  } else {
    // Coil: a zig-zag between the anchors, redder the more it is stretched.
    const coils = 7;
    const nx = (bx - ax) / len, ny = (by - ay) / len;
    const px = -ny, py = nx;
    ctx.strokeStyle = stretch > 0.25 ? '#e2574c' : '#c98f2e';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    for (let i = 1; i < coils; i++) {
      const t = i / coils;
      const off = (i % 2 === 0 ? 1 : -1) * 7;
      ctx.lineTo(ax + nx * len * t + px * off, ay + ny * len * t + py * off);
    }
    ctx.lineTo(bx, by);
    ctx.stroke();
  }
  ctx.fillStyle = '#5a4632';
  for (const [x, y] of [[ax, ay], [bx, by]]) {
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawGhost(ctx, world) {
  const g = world.ghost;
  if (!g) return;
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = g.valid ? '#ffffff' : '#ff5a4c';
  ctx.fillStyle = g.valid ? 'rgba(255,255,255,0.35)' : 'rgba(255,90,76,0.35)';
  ctx.lineWidth = 2;
  const dx = g.x1 - g.x0, dy = g.y1 - g.y0;
  const len = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  ctx.translate((g.x0 + g.x1) / 2, (g.y0 + g.y1) / 2);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.rect(-Math.min(len, 320) / 2, -7, Math.min(len, 320), 14);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawBackground(ctx, world) {
  // Sky gradient.
  const sky = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  sky.addColorStop(0, '#7ec3ee');
  sky.addColorStop(0.55, '#a8d8f5');
  sky.addColorStop(1, '#e8f3d8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  // Sun.
  ctx.save();
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath();
  ctx.arc(1120, 90, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,243,176,0.35)';
  ctx.beginPath();
  ctx.arc(1120, 90, 64, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Clouds.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const c of world.decor.clouds) {
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 46 * c.s, 16 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(c.x + 28 * c.s, c.y + 4, 30 * c.s, 12 * c.s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Rolling hills behind the playfield.
  ctx.fillStyle = '#8fbf7f';
  for (const h of world.decor.hills) {
    ctx.beginPath();
    ctx.ellipse(h.x, GROUND_Y + 10, h.r, h.h, 0, Math.PI, 0);
    ctx.fill();
  }
  // Ground.
  const c = world.challenge && world.challenge.id === 'bridge' ? CHALLENGES.bridge : null;
  ctx.fillStyle = '#7a5a33';
  if (c) {
    ctx.fillRect(0, GROUND_Y, c.gapX0, WORLD_H - GROUND_Y);
    ctx.fillRect(c.gapX1, GROUND_Y, WORLD_W - c.gapX1, WORLD_H - GROUND_Y);
  } else {
    ctx.fillRect(0, GROUND_Y, WORLD_W, WORLD_H - GROUND_Y);
  }
  ctx.fillStyle = '#69a84f';
  if (c) {
    ctx.fillRect(0, GROUND_Y, c.gapX0, 14);
    ctx.fillRect(c.gapX1, GROUND_Y, WORLD_W - c.gapX1, 14);
  } else {
    ctx.fillRect(0, GROUND_Y, WORLD_W, 14);
  }
  // Gap warning stripes when the bridge challenge is active.
  if (c) {
    ctx.save();
    ctx.fillStyle = '#e2574c';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('▼ THE GAP ▼', (c.gapX0 + c.gapX1) / 2, GROUND_Y + 52);
    ctx.restore();
  }
}

function drawChallengeOverlays(ctx, world) {
  const ch = world.challenge;
  if (!ch) return;
  ctx.save();
  ctx.textAlign = 'left';
  if (ch.id === 'tower') {
    const c = CHALLENGES.tower;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.strokeRect(c.zoneX0, c.zoneTop, c.zoneX1 - c.zoneX0, GROUND_Y - c.zoneTop);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('BUILD ZONE — 6 crates high', c.zoneX0 + 8, c.zoneTop + 20);
  }
  if (ch.id === 'launch') {
    const c = CHALLENGES.launch;
    ctx.fillStyle = 'rgba(232,179,74,0.25)';
    ctx.fillRect(c.basketX0, c.basketY0, c.basketX1 - c.basketX0, c.basketY1 - c.basketY0);
    ctx.strokeStyle = '#e8b34a';
    ctx.lineWidth = 3;
    ctx.strokeRect(c.basketX0, c.basketY0, c.basketX1 - c.basketX0, c.basketY1 - c.basketY0);
    ctx.fillStyle = '#8a6b1a';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TARGET BASKET', (c.basketX0 + c.basketX1) / 2, c.basketY0 - 10);
    // Start flag on the shelf: the ball rolls from here.
    ctx.fillStyle = '#2e7d4f';
    ctx.beginPath();
    ctx.arc(c.ballStartX, 380, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2e7d4f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(c.ballStartX, 380);
    ctx.lineTo(c.ballStartX, 330);
    ctx.stroke();
    ctx.fillStyle = '#2e7d4f';
    ctx.beginPath();
    ctx.moveTo(c.ballStartX, 330);
    ctx.lineTo(c.ballStartX + 26, 338);
    ctx.lineTo(c.ballStartX, 348);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('START', c.ballStartX, 322);
  }
  ctx.restore();
}

function drawParticles(ctx, world) {
  for (const p of world.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (const f of world.flashes) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, f.life / f.maxLife) * 0.7;
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r * (1.6 - f.life / f.maxLife), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawHUD(ctx, world) {
  ctx.save();
  // Score chip, top-left.
  ctx.fillStyle = 'rgba(10, 25, 40, 0.72)';
  roundRect(ctx, 12, 12, 250, 64, 10);
  ctx.fill();
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`SCORE  ${world.score}`, 26, 40);
  ctx.fillStyle = '#cfe6ff';
  ctx.font = '15px sans-serif';
  ctx.fillText(`Best  ${world.best}    ·    Tool: ${TOOL_NAMES[world.tool] || world.tool}`, 26, 62);
  // Challenge chip, top-right.
  const ch = world.challenge;
  ctx.textAlign = 'right';
  if (ch) {
    const cfg = CHALLENGES[ch.id];
    const phase = ch.phase === 'build' ? 'BUILD' : ch.phase === 'testing' ? 'TESTING…' : ch.phase === 'passed' ? 'PASSED ✓' : 'FAILED ✗';
    ctx.fillStyle = 'rgba(10, 25, 40, 0.72)';
    roundRect(ctx, WORLD_W - 322, 12, 310, 64, 10);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(cfg.name, WORLD_W - 26, 38);
    ctx.fillStyle = ch.phase === 'passed' ? '#8be28b' : ch.phase === 'failed' ? '#ff9a8a' : '#ffd76a';
    ctx.font = '15px sans-serif';
    ctx.fillText(phase, WORLD_W - 26, 60);
  } else {
    ctx.fillStyle = 'rgba(10, 25, 40, 0.55)';
    roundRect(ctx, WORLD_W - 352, 12, 340, 40, 10);
    ctx.fill();
    ctx.fillStyle = '#cfe6ff';
    ctx.font = '15px sans-serif';
    ctx.fillText('Free play — pick a challenge', WORLD_W - 26, 38);
  }
  // Banner (challenge verdict / hints), centre-top.
  const b = world.banner;
  if (b && world.time < b.until) {
    const w = 560, h = 64;
    const x = (WORLD_W - w) / 2, y = 92;
    ctx.fillStyle = b.kind === 'pass' ? 'rgba(20, 90, 40, 0.88)' : b.kind === 'fail' ? 'rgba(120, 30, 20, 0.88)' : 'rgba(10, 25, 40, 0.85)';
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 21px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(b.text, WORLD_W / 2, y + 28);
    ctx.fillStyle = '#dfe9f5';
    ctx.font = '15px sans-serif';
    ctx.fillText(b.sub, WORLD_W / 2, y + 50);
  }
  // Spring-pending hint.
  if (world.input && world.input.springFirst) {
    ctx.fillStyle = 'rgba(10, 25, 40, 0.8)';
    roundRect(ctx, WORLD_W / 2 - 190, WORLD_H - 52, 380, 36, 10);
    ctx.fill();
    ctx.fillStyle = '#ffd76a';
    ctx.font = '15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('First end attached — click a second body', WORLD_W / 2, WORLD_H - 29);
  }
  // Bottom hint line.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '13px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Drag planks to size them · 1–9 tools · Space pause · R restart · G grid snap · M mute', 14, WORLD_H - 12);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTitle(ctx, world) {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 20, 36, 0.45)';
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 84px sans-serif';
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 18;
  ctx.fillText('TUMBLEWORKS', WORLD_W / 2, 250);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('Build it. Break it. Build it better.', WORLD_W / 2, 300);
  ctx.fillStyle = '#eaf3ff';
  ctx.font = '19px sans-serif';
  ctx.fillText('A physics sandbox: balls, crates, planks, wheels, springs and ropes.', WORLD_W / 2, 350);
  ctx.fillText('Three challenges — bridge the gap, stack the tower, roll the ball home.', WORLD_W / 2, 380);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('Click anywhere to start building', WORLD_W / 2, 450);
  ctx.font = '16px sans-serif';
  ctx.fillStyle = '#cfe6ff';
  ctx.fillText('Best score ' + world.best + (Object.keys(world.challengeResults).length ? ' · Challenges passed: ' + Object.values(world.challengeResults).filter((r) => r.passed).length + ' / 3' : ''), WORLD_W / 2, 500);
  ctx.restore();
}

function drawPaused(ctx, world) {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 20, 36, 0.55)';
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED', WORLD_W / 2, WORLD_H / 2 - 10);
  ctx.font = '20px sans-serif';
  ctx.fillStyle = '#cfe6ff';
  ctx.fillText('Space or the Play button to resume · R to restart', WORLD_W / 2, WORLD_H / 2 + 32);
  ctx.restore();
}

/** Draw one frame. `shakePx` is the current screen-shake offset in pixels. */
export function render(ctx, world) {
  ctx.save();
  ctx.clearRect(0, 0, WORLD_W, WORLD_H);
  if (world.shake > 0.01) {
    const mag = world.shake * 7;
    ctx.translate((world.rng() - 0.5) * 2 * mag, (world.rng() - 0.5) * 2 * mag);
  }
  drawBackground(ctx, world);
  drawChallengeOverlays(ctx, world);
  for (const s of world.springs) drawSpring(ctx, s);
  // Static bodies first (ground, walls), then dynamic ones.
  for (const b of world.bodies) if (b.isStatic && b.label !== 'ground' && b.label !== 'ceiling') drawBody(ctx, b);
  for (const b of world.bodies) if (!b.isStatic) drawBody(ctx, b);
  drawParticles(ctx, world);
  drawGhost(ctx, world);
  ctx.restore();
  drawHUD(ctx, world);
  if (world.screen === 'title') drawTitle(ctx, world);
  if (world.screen === 'paused') drawPaused(ctx, world);
}
