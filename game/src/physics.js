// Tumbleworks — physics.js: a small original 2D rigid-body engine, no libraries.
// Bodies are circles and boxes. Collisions use sequential impulses with a few
// velocity iterations plus Baumgarte-style positional correction. Springs and
// ropes connect bodies at anchor points. Bodies fall asleep when still, which
// keeps a chaotic scene fair and cheap. Everything is deterministic given the
// same step sequence: no Math.random, no wall-clock inside the step.

import {
  STEP, VELOCITY_ITERATIONS, POSITION_CORRECTION, SLOP,
  RESTITUTION_VELOCITY, SLEEP_SPEED, SLEEP_TIME, MATERIALS,
} from './config.js';

let nextBodyId = 1;
let nextSpringId = 1;

export function resetIds() { nextBodyId = 1; nextSpringId = 1; }

/** Create a body. opts: {type, x, y, angle, w, h, radius, material, isStatic, label} */
export function createBody(opts) {
  const mat = MATERIALS[opts.material || 'wood'];
  const body = {
    id: nextBodyId++,
    type: opts.type || 'box',
    x: opts.x, y: opts.y,
    vx: 0, vy: 0,
    angle: opts.angle || 0, angVel: 0,
    material: opts.material || 'wood',
    restitution: mat.restitution,
    friction: mat.friction,
    isStatic: !!opts.isStatic,
    sleeping: false,
    sleepTimer: 0,
    label: opts.label || '',
    // Shape
    w: opts.w || 0, h: opts.h || 0, radius: opts.radius || 0,
    mass: 0, invMass: 0, inertia: 0, invInertia: 0,
    // Render helpers, set by the caller when useful.
    hue: opts.hue,
    // Scratch, reused by the solver to avoid allocations.
    _contacts: [],
  };
  if (body.type === 'circle') {
    const area = Math.PI * body.radius * body.radius;
    body.mass = mat.density * area;
    body.inertia = 0.5 * body.mass * body.radius * body.radius;
  } else {
    const area = body.w * body.h;
    body.mass = mat.density * area;
    body.inertia = body.mass * (body.w * body.w + body.h * body.h) / 12;
  }
  if (body.isStatic) {
    body.invMass = 0; body.invInertia = 0;
  } else {
    body.invMass = 1 / body.mass;
    body.invInertia = 1 / body.inertia;
  }
  return body;
}

/** A spring or rope between two bodies at local anchor offsets. */
export function createSpring(a, b, ax, ay, bx, by, kind) {
  const dx = (b.x + bx) - (a.x + ax);
  const dy = (b.y + by) - (a.y + ay);
  return {
    id: nextSpringId++,
    a, b,
    ax, ay, bx, by,
    restLength: Math.hypot(dx, dy),
    kind: kind || 'spring', // 'spring' pulls and pushes; 'rope' only pulls
    broken: false,
  };
}

// ---- geometry helpers -------------------------------------------------------

function rotate(x, y, cos, sin) {
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

/** World-space position of a body-local point. */
export function localToWorld(body, lx, ly) {
  const c = Math.cos(body.angle), s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}

/** Velocity of a world-space point offset (rx, ry) from the body's centre
 * (linear velocity plus the angular contribution). `rx, ry` are already in
 * world space — do NOT rotate them again. (An earlier version treated them
 * as body-local and rotated them a second time, which made the solver
 * compute wrong contact velocities for any rotated body: stacks leaned,
 * crates spun up, balls tunneled.) */
function pointVelocity(body, rx, ry) {
  return { x: body.vx - body.angVel * ry, y: body.vy + body.angVel * rx, rx, ry };
}

function applyImpulse(body, jx, jy, rx, ry) {
  if (body.isStatic || body.invMass === 0) return;
  body.vx += jx * body.invMass;
  body.vy += jy * body.invMass;
  body.angVel += body.invInertia * (rx * jy - ry * jx);
}

// ---- collision detection ----------------------------------------------------

// A contact: {a, b, px, py, nx, ny, pen} — normal points from a to b.
function addContact(contacts, a, b, px, py, nx, ny, pen) {
  contacts.push({ a, b, px, py, nx, ny, pen, jn: 0, jt: 0 });
}

function circleCircle(a, b, contacts) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const distSq = dx * dx + dy * dy;
  const rSum = a.radius + b.radius;
  if (distSq >= rSum * rSum || distSq === 0) {
    if (distSq === 0) addContact(contacts, a, b, a.x, a.y, 1, 0, rSum);
    return;
  }
  const dist = Math.sqrt(distSq);
  const nx = dx / dist, ny = dy / dist;
  addContact(contacts, a, b, a.x + nx * a.radius, a.y + ny * a.radius, nx, ny, rSum - dist);
}

function circleBox(circle, box, contacts) {
  // Circle into box-local space, clamp to the box, back to world.
  const c = Math.cos(-box.angle), s = Math.sin(-box.angle);
  const dx = circle.x - box.x, dy = circle.y - box.y;
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  const hw = box.w / 2, hh = box.h / 2;
  const cx = Math.max(-hw, Math.min(hw, lx));
  const cy = Math.max(-hh, Math.min(hh, ly));
  const inside = (lx === cx && ly === cy);
  let nx, ny, pen, px, py;
  if (inside) {
    // Centre inside the box: push out along the smallest penetration axis.
    // The normal points from the circle INTO the box (a to b), so the solver
    // pushes the circle back out the face it came through.
    const pxPen = hw - Math.abs(lx), pyPen = hh - Math.abs(ly);
    const cb = Math.cos(box.angle), sb = Math.sin(box.angle);
    if (pxPen < pyPen) {
      const sgn = lx >= 0 ? 1 : -1;
      nx = -sgn * cb; ny = -sgn * sb; pen = pxPen + circle.radius;
    } else {
      const sgn = ly >= 0 ? 1 : -1;
      nx = sgn * sb; ny = -sgn * cb; pen = pyPen + circle.radius;
    }
    px = circle.x; py = circle.y;
  } else {
    // Closest point on the box, then the normal from the circle toward it.
    const wx = cx * Math.cos(box.angle) - cy * Math.sin(box.angle) + box.x;
    const wy = cx * Math.sin(box.angle) + cy * Math.cos(box.angle) + box.y;
    let ddx = wx - circle.x, ddy = wy - circle.y;
    const d = Math.hypot(ddx, ddy);
    if (d >= circle.radius) return;
    if (d === 0) { ddx = 0; ddy = 1; }
    else { ddx /= d; ddy /= d; }
    nx = ddx; ny = ddy; pen = circle.radius - d;
    px = wx; py = wy;
  }
  // Normal must point from a (circle) to b (box).
  addContact(contacts, circle, box, px, py, nx, ny, pen);
}

function boxCorners(body) {
  const hw = body.w / 2, hh = body.h / 2;
  const c = Math.cos(body.angle), s = Math.sin(body.angle);
  const pts = [];
  for (const [lx, ly] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
    pts.push({ x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c });
  }
  return pts;
}

function pointInBox(p, box) {
  const c = Math.cos(-box.angle), s = Math.sin(-box.angle);
  const dx = p.x - box.x, dy = p.y - box.y;
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  return Math.abs(lx) <= box.w / 2 && Math.abs(ly) <= box.h / 2;
}

function boxBox(a, b, contacts) {
  // SAT on the four face axes; the smallest overlap axis is the normal.
  const axes = [];
  for (const body of [a, b]) {
    const c = Math.cos(body.angle), s = Math.sin(body.angle);
    axes.push({ x: c, y: s });
    axes.push({ x: -s, y: c });
  }
  const ca = boxCorners(a), cb = boxCorners(b);
  let minPen = Infinity, minAxis = null;
  for (const ax of axes) {
    let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
    for (const p of ca) { const d = p.x * ax.x + p.y * ax.y; minA = Math.min(minA, d); maxA = Math.max(maxA, d); }
    for (const p of cb) { const d = p.x * ax.x + p.y * ax.y; minB = Math.min(minB, d); maxB = Math.max(maxB, d); }
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= 0) return; // separating axis: no collision
    if (overlap < minPen) { minPen = overlap; minAxis = ax; }
  }
  // Normal points from a to b.
  let nx = minAxis.x, ny = minAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
  // Contact points: corners of either box inside the other. Keep the two
  // farthest apart along the tangent (the leftmost and rightmost for a stack),
  // NOT the two deepest: the deepest pair can be an asymmetric diagonal,
  // which feeds a one-sided impulse into the stack and leans it over.
  const pts = [];
  for (const p of ca) if (pointInBox(p, b)) pts.push(p);
  for (const p of cb) if (pointInBox(p, a)) pts.push(p);
  if (pts.length === 0) {
    // Edge-to-edge graze: use the midpoint between centres as the contact.
    pts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  let kept = pts;
  if (pts.length > 2) {
    const tx = -ny, ty = nx;
    let minP = pts[0], maxP = pts[0], minD = Infinity, maxD = -Infinity;
    for (const p of pts) {
      const d = p.x * tx + p.y * ty;
      if (d < minD) { minD = d; minP = p; }
      if (d > maxD) { maxD = d; maxP = p; }
    }
    kept = minP === maxP ? [minP] : [minP, maxP];
  }
  for (const p of kept) addContact(contacts, a, b, p.x, p.y, nx, ny, minPen);
}

export function detectCollisions(bodies, contacts) {
  contacts.length = 0;
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      if (a.isStatic && b.isStatic) continue;
      if (a.sleeping && b.sleeping) continue;
      // Cheap broad phase: bounding circles.
      const ra = a.type === 'circle' ? a.radius : Math.hypot(a.w, a.h) / 2;
      const rb = b.type === 'circle' ? b.radius : Math.hypot(b.w, b.h) / 2;
      const dx = b.x - a.x, dy = b.y - a.y;
      if (dx * dx + dy * dy > (ra + rb) * (ra + rb)) continue;
      if (a.type === 'circle' && b.type === 'circle') circleCircle(a, b, contacts);
      else if (a.type === 'circle') circleBox(a, b, contacts);
      else if (b.type === 'circle') {
        // Keep the normal pointing from a to b: detect with roles swapped, then flip.
        const before = contacts.length;
        circleBox(b, a, contacts);
        for (let k = before; k < contacts.length; k++) {
          const c = contacts[k];
          c.a = a; c.b = b; c.nx = -c.nx; c.ny = -c.ny;
        }
      } else boxBox(a, b, contacts);
    }
  }
  return contacts;
}

// ---- solver -----------------------------------------------------------------

function pairKey(a, b) {
  return a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
}

/**
 * Warm starting: reuse last step's accumulated contact impulses so a stack
 * does not have to re-establish its supporting impulses from scratch every
 * step. Without this, sequential impulses propagate down a stack with a lag
 * and the stack leans and topples on its own — the failure the tower
 * challenge hit. Stored per body pair; a pair with no contact this step is
 * dropped, so stale impulses never linger after bodies separate.
 */
function applyWarmStart(contacts, warm) {
  const counts = new Map();
  for (const c of contacts) {
    const key = pairKey(c.a, c.b);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const c of contacts) {
    const stored = warm.get(pairKey(c.a, c.b));
    if (!stored) continue;
    const n = counts.get(pairKey(c.a, c.b));
    const jn = stored.jn / n, jt = stored.jt / n;
    const tx = -c.ny, ty = c.nx;
    const jx = jn * c.nx + jt * tx, jy = jn * c.ny + jt * ty;
    const ra = { x: c.px - c.a.x, y: c.py - c.a.y };
    const rb = { x: c.px - c.b.x, y: c.py - c.b.y };
    applyImpulse(c.a, -jx, -jy, ra.x, ra.y);
    applyImpulse(c.b, jx, jy, rb.x, rb.y);
    // Seed the accumulators so the friction clamp has a budget immediately.
    c.jn = jn;
    c.jt = jt;
  }
}

function storeWarmStart(contacts, warm) {
  const next = new Map();
  for (const c of contacts) {
    const key = pairKey(c.a, c.b);
    const e = next.get(key) ?? { jn: 0, jt: 0 };
    e.jn += c.jn;
    e.jt += c.jt;
    next.set(key, e);
  }
  warm.clear();
  for (const [k, v] of next) warm.set(k, v);
}

function solveContacts(contacts, onImpact) {
  for (let iter = 0; iter < VELOCITY_ITERATIONS; iter++) {
    for (const c of contacts) {
      const { a, b } = c;
      const ra = { x: c.px - a.x, y: c.py - a.y };
      const rb = { x: c.px - b.x, y: c.py - b.y };
      const va = pointVelocity(a, ra.x, ra.y);
      const vb = pointVelocity(b, rb.x, rb.y);
      const rvx = vb.x - va.x, rvy = vb.y - va.y;
      const vn = rvx * c.nx + rvy * c.ny;
      const rnA = ra.x * c.ny - ra.y * c.nx;
      const rnB = rb.x * c.ny - rb.y * c.nx;
      const kn = a.invMass + b.invMass + a.invInertia * rnA * rnA + b.invInertia * rnB * rnB;
      if (kn === 0) continue;
      // Normal impulse with restitution on the first iteration only.
      let dj = -(vn - (iter === 0 && vn < -RESTITUTION_VELOCITY
        ? -Math.min(a.restitution, b.restitution) * vn : 0)) / kn;
      const oldJn = c.jn;
      c.jn = Math.max(0, oldJn + dj);
      dj = c.jn - oldJn;
      applyImpulse(a, -dj * c.nx, -dj * c.ny, ra.x, ra.y);
      applyImpulse(b, dj * c.nx, dj * c.ny, rb.x, rb.y);
      if (iter === 0 && vn < -RESTITUTION_VELOCITY && onImpact) {
        onImpact(c, -vn);
      }
      // Friction (tangent) impulse.
      const tx = -c.ny, ty = c.nx;
      const vt = rvx * tx + rvy * ty;
      const rtA = ra.x * ty - ra.y * tx;
      const rtB = rb.x * ty - rb.y * tx;
      const kt = a.invMass + b.invMass + a.invInertia * rtA * rtA + b.invInertia * rtB * rtB;
      if (kt === 0) continue;
      const mu = Math.sqrt(a.friction * b.friction);
      let djt = -vt / kt;
      const maxFriction = mu * c.jn;
      const oldJt = c.jt;
      c.jt = Math.max(-maxFriction, Math.min(maxFriction, oldJt + djt));
      djt = c.jt - oldJt;
      applyImpulse(a, -djt * tx, -djt * ty, ra.x, ra.y);
      applyImpulse(b, djt * tx, djt * ty, rb.x, rb.y);
    }
  }
  // Positional correction: push overlapping bodies apart along the normal.
  for (const c of contacts) {
    const { a, b } = c;
    const totalInv = a.invMass + b.invMass;
    if (totalInv === 0) continue;
    const correction = Math.max(c.pen - SLOP, 0) * POSITION_CORRECTION / totalInv;
    const cx = c.nx * correction, cy = c.ny * correction;
    if (!a.isStatic) { a.x -= cx * a.invMass; a.y -= cy * a.invMass; }
    if (!b.isStatic) { b.x += cx * b.invMass; b.y += cy * b.invMass; }
  }
}

function solveSprings(springs, dt, stiffness, damping, onStretch) {
  // Springs and ropes are solved as constraints (Baumgarte bias), exactly
  // like contacts: an impulse that removes the separating velocity plus a
  // small bias that drives the length back to rest. A constraint can only
  // remove error, never inject energy, so a wedged spring can no longer
  // catapult a body out of the world — the failure the old force-based
  // version had (a stiff rope yanking a plank around its anchor).
  for (const s of springs) {
    if (s.broken) continue;
    const a = s.a, b = s.b;
    if (a.sleeping && b.sleeping) continue;
    const wa = localToWorld(a, s.ax, s.ay);
    const wb = localToWorld(b, s.bx, s.by);
    let dx = wb.x - wa.x, dy = wb.y - wa.y;
    const len = Math.hypot(dx, dy) || 0.0001;
    dx /= len; dy /= len;
    const stretch = len - s.restLength;
    // Ropes only pull when stretched; springs pull and push.
    if (s.kind === 'rope' && stretch <= 0) continue;
    // Springs snap if stretched far past their rest length.
    if (s.kind === 'spring' && stretch > s.restLength * 1.6) {
      s.broken = true;
      if (onStretch) onStretch(s, 'snap');
      continue;
    }
    if (onStretch && Math.abs(stretch) > s.restLength * 0.25) onStretch(s, 'stretch');
    const va = pointVelocity(a, wa.x - a.x, wa.y - a.y);
    const vb = pointVelocity(b, wb.x - b.x, wb.y - b.y);
    const vrel = (vb.x - va.x) * dx + (vb.y - va.y) * dy;
    // Effective mass along the axis, including the lever arms at the anchors.
    const ra = { x: wa.x - a.x, y: wa.y - a.y };
    const rb = { x: wb.x - b.x, y: wb.y - b.y };
    const rnA = ra.x * dy - ra.y * dx;
    const rnB = rb.x * dy - rb.y * dx;
    const k = a.invMass + b.invMass + a.invInertia * rnA * rnA + b.invInertia * rnB * rnB;
    if (k === 0) continue;
    // Bias velocity: close 8% of the length error per step.
    const bias = (0.08 / dt) * stretch;
    let lambda = -(vrel + bias) / k;
    // A rope can only pull the bodies together (lambda <= 0); a spring may push too.
    if (s.kind === 'rope') lambda = Math.min(0, lambda);
    // Absolute impulse cap: a huge stretch must not become a huge kick.
    lambda = Math.max(-4000, Math.min(4000, lambda));
    applyImpulse(a, -lambda * dx, -lambda * dy, ra.x, ra.y);
    applyImpulse(b, lambda * dx, lambda * dy, rb.x, rb.y);
  }
}

// ---- the step ---------------------------------------------------------------

/**
 * Advance the world one fixed step. `world` holds {bodies, springs, gravity, wind,
 * shake} and `events` collects impact reports for sound/particles: {impacts: []}.
 * Returns nothing; mutates bodies in place.
 */
export function stepPhysics(world, events) {
  const dt = STEP;
  const { bodies, springs } = world;
  const contacts = world._contacts || (world._contacts = []);

  // Wake sleeping bodies that a spring touches, then integrate forces.
  for (const b of bodies) {
    if (b.isStatic || b.sleeping) continue;
    b.vy += world.gravity * dt;
    b.vx += world.wind * dt;
    if (world.shake > 0) {
      // A ground shake: every body feels the SAME acceleration at a given
      // moment (a real quake shakes the ground, not each crate differently),
      // so a neat stack sways together and a sloppy one comes apart.
      b.vx += (Math.sin(world.time * 14) * world.shake * 80) * dt;
      b.vy += (Math.cos(world.time * 11) * world.shake * 30) * dt;
    }
    // Light air drag so things settle instead of sliding forever.
    b.vx *= (1 - 0.02 * dt);
    b.vy *= (1 - 0.005 * dt);
    b.angVel *= (1 - 0.05 * dt);
  }

  solveSprings(springs, dt, 9000, 60, (s, kind) => {
    if (events) events.springs.push({ spring: s, kind });
  });

  detectCollisions(bodies, contacts);
  // Wake bodies that a moving body is about to hit.
  for (const c of contacts) {
    const speed = Math.abs((c.b.vx - c.a.vx) * c.nx + (c.b.vy - c.a.vy) * c.ny);
    if (speed > 40) {
      if (c.a.sleeping) wakeBody(c.a);
      if (c.b.sleeping) wakeBody(c.b);
    }
  }
  const warm = world._warm || (world._warm = new Map());
  applyWarmStart(contacts, warm);
  solveContacts(contacts, (c, speed) => {
    if (events && speed > 90) {
      events.impacts.push({ x: c.px, y: c.py, speed, a: c.a, b: c.b });
    }
  });
  storeWarmStart(contacts, warm);

  // Integrate positions.
  for (const b of bodies) {
    if (b.isStatic || b.sleeping) continue;
    // Safety net: a body must never carry a non-finite or absurd velocity
    // (a wedged contact can otherwise eject it out of the world).
    if (!Number.isFinite(b.vx) || !Number.isFinite(b.vy) || !Number.isFinite(b.angVel)) {
      b.vx = 0; b.vy = 0; b.angVel = 0;
    }
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > 2500) { b.vx *= 2500 / speed; b.vy *= 2500 / speed; }
    if (Math.abs(b.angVel) > 40) b.angVel = Math.sign(b.angVel) * 40;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle += b.angVel * dt;
    // Sleep when still for long enough.
    const speedSq = b.vx * b.vx + b.vy * b.vy;
    if (speedSq < SLEEP_SPEED * SLEEP_SPEED && Math.abs(b.angVel) < 0.08) {
      b.sleepTimer += dt;
      if (b.sleepTimer > SLEEP_TIME) {
        b.sleeping = true;
        b.vx = 0; b.vy = 0; b.angVel = 0;
      }
    } else {
      b.sleepTimer = 0;
    }
  }
}

export function wakeBody(body) {
  body.sleeping = false;
  body.sleepTimer = 0;
}

/** Radial blast: push every dynamic body away from (x, y). The kick is a
 * velocity change (at most ~900 px/s at the centre), so a blast is dramatic
 * without ever catapulting a body out of the world. */
export function explode(world, x, y, radius, power) {
  const kick = (power ?? 900);
  for (const b of world.bodies) {
    if (b.isStatic) continue;
    const dx = b.x - x, dy = b.y - y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > radius + (b.type === 'circle' ? b.radius : Math.hypot(b.w, b.h) / 2)) continue;
    wakeBody(b);
    const falloff = 1 - d / (radius * 1.6);
    const dv = kick * Math.max(0.15, falloff);
    b.vx += (dx / d) * dv;
    b.vy += (dy / d) * dv - dv * 0.35; // a little upward lift
    b.angVel += (Math.sin(b.id * 3.1) * dv) / 3000;
  }
}

/** Distance from a point to a body's shape (0 when the point is inside). */
export function distanceToBody(b, x, y) {
  if (b.type === 'circle') return Math.max(0, Math.hypot(x - b.x, y - b.y) - b.radius);
  const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
  const dx = x - b.x, dy = y - b.y;
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  const qx = Math.max(Math.abs(lx) - b.w / 2, 0);
  const qy = Math.max(Math.abs(ly) - b.h / 2, 0);
  return Math.hypot(qx, qy);
}

/** Nearest body within `tolerance` px of the point (or null). Used by the
 * spring/rope tools so a click just beside a body still grabs it — a plank
 * sags fast, and a tool that only accepts pixel-perfect clicks is unusable. */
export function bodyNearPoint(bodies, x, y, tolerance, includeStatic = false) {
  let best = null, bestD = tolerance;
  for (const b of bodies) {
    if (b.isStatic && !includeStatic) continue;
    const d = distanceToBody(b, x, y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}

/** Point-in-body test for picking with the mouse (circles and boxes). Static
 * bodies are skipped unless `includeStatic` is set (springs and ropes may
 * anchor to cliffs and walls). */
export function bodyAtPoint(bodies, x, y, includeStatic = false) {
  for (let i = bodies.length - 1; i >= 0; i--) {
    const b = bodies[i];
    if (b.isStatic && !includeStatic) continue;
    if (b.type === 'circle') {
      const dx = x - b.x, dy = y - b.y;
      if (dx * dx + dy * dy <= b.radius * b.radius) return b;
    } else if (pointInBox({ x, y }, b)) {
      return b;
    }
  }
  return null;
}
