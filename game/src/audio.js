// Tumbleworks — audio.js: every sound is synthesized with WebAudio, no audio files.
// A tiny synth: thuds (filtered noise + a falling sine), creaks (wobbling
// sawtooth), boings, explosions and a success arpeggio. Created lazily on the
// first user gesture so the browser's autoplay policy is happy.

let ctx = null;
let master = null;
let muted = false;

function ensureCtx() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  return ctx;
}

/** Call from any user gesture; safe to call repeatedly. */
export function unlockAudio() {
  const c = ensureCtx();
  if (c && c.state === 'suspended') c.resume();
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.5;
}
export function isMuted() { return muted; }

function noiseBuffer(seconds) {
  const c = ensureCtx();
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

function playNoise({ duration, filterFreq, type, gain, decay }) {
  const c = ensureCtx();
  if (!c || muted) return;
  const t = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(duration);
  const filter = c.createBiquadFilter();
  filter.type = type || 'lowpass';
  filter.frequency.value = filterFreq || 800;
  const g = c.createGain();
  g.gain.setValueAtTime(gain || 0.3, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + (decay || duration));
  src.connect(filter).connect(g).connect(master);
  src.start(t);
  src.stop(t + duration);
}

function playTone({ freq, freqEnd, type, duration, gain, when }) {
  const c = ensureCtx();
  if (!c || muted) return;
  const t = c.currentTime + (when || 0);
  const osc = c.createOscillator();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t + duration);
  const g = c.createGain();
  g.gain.setValueAtTime(gain || 0.2, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + duration);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + duration + 0.02);
}

/** Impact thud; strength 0..1 from the collision speed. */
export function playThud(strength) {
  const s = Math.min(1, Math.max(0.05, strength));
  playNoise({ duration: 0.12 + s * 0.08, filterFreq: 300 + s * 500, gain: 0.12 + s * 0.35 });
  playTone({ freq: 140 + s * 60, freqEnd: 55, type: 'sine', duration: 0.14, gain: 0.15 + s * 0.2 });
}

/** Wood creak when a spring is stretched hard or a stack groans. */
export function playCreak() {
  const c = ensureCtx();
  if (!c || muted) return;
  const t = c.currentTime;
  const osc = c.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(90, t);
  osc.frequency.linearRampToValueAtTime(140, t + 0.18);
  osc.frequency.linearRampToValueAtTime(70, t + 0.32);
  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 500;
  filter.Q.value = 6;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.08, t + 0.06);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
  osc.connect(filter).connect(g).connect(master);
  osc.start(t);
  osc.stop(t + 0.36);
}

export function playBoing() {
  playTone({ freq: 180, freqEnd: 420, type: 'sine', duration: 0.22, gain: 0.18 });
}

export function playSnap() {
  playNoise({ duration: 0.08, filterFreq: 2400, type: 'highpass', gain: 0.22 });
}

export function playExplosion() {
  playNoise({ duration: 0.7, filterFreq: 500, gain: 0.5, decay: 0.7 });
  playTone({ freq: 90, freqEnd: 30, type: 'sine', duration: 0.5, gain: 0.35 });
}

export function playClick() {
  playTone({ freq: 660, type: 'square', duration: 0.05, gain: 0.06 });
}

export function playSuccess() {
  [523, 659, 784, 1047].forEach((f, i) => playTone({ freq: f, type: 'triangle', duration: 0.28, gain: 0.16, when: i * 0.11 }));
}

export function playFail() {
  [330, 262, 196].forEach((f, i) => playTone({ freq: f, type: 'triangle', duration: 0.25, gain: 0.12, when: i * 0.13 }));
}
