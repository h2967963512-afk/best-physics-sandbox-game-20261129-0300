// Tumbleworks — a 2D physics sandbox. config.js: every tuning number in one place.
// World units are pixels; time is seconds; the fixed step is 1/120 s.

export const STEP = 1 / 120;
export const WORLD_W = 1280;
export const WORLD_H = 720;
export const GROUND_Y = 648; // top surface of the ground

export const GRAVITY_DEFAULT = 980;
export const GRAVITY_MIN = 0;
export const GRAVITY_MAX = 2200;
export const WIND_DEFAULT = 0;
export const WIND_MIN = -260;
export const WIND_MAX = 260;

export const MAX_BODIES = 220;
export const MAX_SPRINGS = 120;

// Solver quality: more iterations = stiffer stacks, at the cost of CPU.
export const VELOCITY_ITERATIONS = 6;
export const POSITION_CORRECTION = 0.35;
export const SLOP = 0.5;
export const RESTITUTION_VELOCITY = 120; // only bounce when the impact is this fast
export const SLEEP_SPEED = 6; // px/s below which a body may fall asleep
export const SLEEP_TIME = 0.6; // seconds of stillness before sleeping

// Materials: density (mass per area), restitution, friction, look.
export const MATERIALS = {
  wood:   { density: 0.0016, restitution: 0.18, friction: 0.55, fill: '#b07a3e', edge: '#7a4f22', name: 'wood' },
  metal:  { density: 0.0042, restitution: 0.30, friction: 0.35, fill: '#9aa7b5', edge: '#5d6b7a', name: 'metal' },
  rubber: { density: 0.0012, restitution: 0.72, friction: 0.95, fill: '#3d4450', edge: '#22262e', name: 'rubber' },
  stone:  { density: 0.0030, restitution: 0.08, friction: 0.70, fill: '#8d8d94', edge: '#5c5c63', name: 'stone' },
  ball:   { density: 0.0018, restitution: 0.62, friction: 0.28, fill: '#e2574c', edge: '#8f2f26', name: 'ball' },
};

// Tool defaults.
export const TOOLS = {
  ball:   { radius: 22 },
  crate:  { size: 46 },
  plank:  { thickness: 14, minLength: 40, maxLength: 320 },
  wheel:  { radius: 26 },
  spring: { stiffness: 9000, damping: 60 },
  rope:   { stiffness: 0, damping: 0 }, // rope only pulls, never pushes
};

export const EXPLOSION_RADIUS = 190;
export const EXPLOSION_POWER = 900; // velocity kick (px/s) at the blast centre

// Challenges.
export const CHALLENGES = {
  bridge: {
    id: 'bridge',
    name: 'Bridge the Gap',
    blurb: 'Span the gap with planks and springs, then test it with the weight ball.',
    // The gap in the ground: x from GAP_X0 to GAP_X1. The weight drops at GAP_CX.
    gapX0: 830, gapX1: 1080, gapCX: 955,
    weightRadius: 30, testSeconds: 3,
    passScore: 500,
  },
  tower: {
    id: 'tower',
    name: 'Tower of Six',
    blurb: 'Stack six crates inside the marked zone, then survive the shake.',
    zoneX0: 120, zoneX1: 340, zoneTop: 360,
    blocksNeeded: 6, shakeSeconds: 4,
    passScore: 500,
  },
  launch: {
    id: 'launch',
    name: 'Roll Home',
    blurb: 'Build a track from the shelf down to the basket, then roll the ball home.',
    ballStartX: 740, ballStartY: 340,
    basketX0: 980, basketX1: 1220, basketY0: 520, basketY1: 648,
    passScore: 500,
  },
};

export const SCORE = {
  challengePass: 500,
  partBonusMax: 200, // fewer parts used than the par => bonus
  bridgePar: 8,
  towerPar: 6,
  launchPar: 6,
};
