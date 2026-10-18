'use client';

/**
 * Tiny synthesized sound effects (Web Audio): no audio files to download or license.
 * The AudioContext is created lazily on first use, after a user gesture has happened.
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let enabled = true;

export function setSoundEnabled(on: boolean) {
  enabled = on;
}

function audio(): AudioContext | null {
  if (!enabled || typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function tone(freq: number, start: number, dur: number, opts: { type?: OscillatorType; gain?: number; slide?: number } = {}) {
  const a = audio();
  if (!a || !master) return;
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t);
  if (opts.slide) osc.frequency.exponentialRampToValueAtTime(freq * opts.slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.3, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(start: number, dur: number, opts: { freq?: number; q?: number; gain?: number; type?: BiquadFilterType } = {}) {
  const a = audio();
  if (!a || !master) return;
  const t = a.currentTime + start;
  const len = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = opts.type ?? 'bandpass';
  filter.frequency.value = opts.freq ?? 3000;
  filter.Q.value = opts.q ?? 0.8;
  const g = a.createGain();
  g.gain.value = opts.gain ?? 0.5;
  src.connect(filter).connect(g).connect(master);
  src.start(t);
}

export const sfx = {
  /** One card sliding off the deck. */
  deal(i = 0) {
    noise(i * 0.07, 0.06, { freq: 4200, q: 0.6, gain: 0.35 });
  },
  /** Board card flipped face up. */
  flip(i = 0) {
    noise(i * 0.11, 0.05, { freq: 2600, q: 1.2, gain: 0.45 });
    tone(900, i * 0.11, 0.03, { type: 'triangle', gain: 0.05 });
  },
  /** Chips clacking onto the felt. */
  chips(n = 3) {
    for (let i = 0; i < n; i++) {
      const s = i * 0.045 + Math.random() * 0.015;
      tone(2400 + Math.random() * 1400, s, 0.05, { type: 'square', gain: 0.035 });
      noise(s, 0.03, { freq: 6000, q: 2, gain: 0.25 });
    }
  },
  /** Knuckles on the table. */
  check() {
    tone(180, 0, 0.08, { type: 'sine', gain: 0.4, slide: 0.6 });
    tone(170, 0.11, 0.08, { type: 'sine', gain: 0.35, slide: 0.6 });
  },
  fold() {
    noise(0, 0.18, { freq: 1200, q: 0.4, gain: 0.3, type: 'lowpass' });
  },
  allIn() {
    this.chips(8);
    tone(220, 0.05, 0.4, { type: 'sawtooth', gain: 0.05, slide: 2 });
  },
  /** Your turn. */
  turn() {
    tone(880, 0, 0.14, { type: 'sine', gain: 0.22 });
    tone(1320, 0.12, 0.22, { type: 'sine', gain: 0.18 });
  },
  /** Timer running low. */
  tick() {
    tone(1600, 0, 0.04, { type: 'square', gain: 0.04 });
  },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.35, { type: 'triangle', gain: 0.18 }));
    this.chips(6);
  },
  shuffle() {
    for (let i = 0; i < 9; i++) noise(i * 0.035, 0.04, { freq: 3500 + Math.random() * 1500, q: 0.7, gain: 0.22 });
  },
  pop() {
    tone(600, 0, 0.08, { type: 'sine', gain: 0.18, slide: 1.8 });
  },
};
