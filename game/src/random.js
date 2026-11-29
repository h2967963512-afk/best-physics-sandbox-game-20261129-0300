// Tumbleworks — random.js: a small seeded RNG so `?seed=N` replays the same scene.
// mulberry32 is deterministic across engines; every scene decision goes through it.

export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [min, max] from rng. */
export function int(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/** Float in [min, max) from rng. */
export function range(rng, min, max) {
  return min + rng() * (max - min);
}

/** Pick one element from an array with rng. */
export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}
