import { settings } from './store';

/** Small synthesized sound effects (no audio files to download). */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const quiet = new Set<string>();
/** Silence while an ad runs or nobody is looking. Each reason is taken back on its own. */
export const setMute = (on: boolean, why = 'ad') => { if (on) quiet.add(why); else quiet.delete(why); if (ctx) void (quiet.size ? ctx.suspend() : ctx.resume()).catch(() => {}); if (on && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); };
export const isQuiet = () => quiet.size > 0;

function ac(): AudioContext | null {
  if (!settings.value.sound || quiet.size) return null;
  if (!ctx) {
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
    } catch { return null; }
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function noise(c: AudioContext, dur: number): AudioBufferSourceNode {
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.2);
  const s = c.createBufferSource();
  s.buffer = buf;
  return s;
}

function tone(c: AudioContext, freq: number, at: number, dur: number, type: OscillatorType = 'sine', vol = 0.2): void {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(master!);
  o.start(at);
  o.stop(at + dur + 0.05);
}

function swish(c: AudioContext, at: number, dur: number, freq: number, vol: number): void {
  const s = noise(c, dur);
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(freq, at);
  f.frequency.exponentialRampToValueAtTime(freq * 0.5, at + dur);
  f.Q.value = 0.9;
  const g = c.createGain();
  g.gain.value = vol;
  s.connect(f).connect(g).connect(master!);
  s.start(at);
}

export const sfx = {
  card() { const c = ac(); if (!c) return; swish(c, c.currentTime, 0.09, 3200, 0.9); tone(c, 180, c.currentTime, 0.05, 'triangle', 0.08); },
  deal() { const c = ac(); if (!c) return; swish(c, c.currentTime, 0.05, 4200, 0.5); },
  collect() { const c = ac(); if (!c) return; swish(c, c.currentTime, 0.22, 1800, 0.7); },
  click() { const c = ac(); if (!c) return; tone(c, 660, c.currentTime, 0.06, 'triangle', 0.08); },
  tick() { const c = ac(); if (!c) return; tone(c, 1180, c.currentTime, 0.05, 'square', 0.04); },
  turn() { const c = ac(); if (!c) return; const t = c.currentTime; tone(c, 784, t, 0.12, 'sine', 0.12); tone(c, 1175, t + 0.08, 0.18, 'sine', 0.1); },
  error() { const c = ac(); if (!c) return; tone(c, 160, c.currentTime, 0.18, 'sawtooth', 0.06); },
  coin() { const c = ac(); if (!c) return; const t = c.currentTime; tone(c, 1568, t, 0.1, 'square', 0.05); tone(c, 2093, t + 0.07, 0.2, 'square', 0.05); },
  win() {
    const c = ac(); if (!c) return;
    const t = c.currentTime;
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(c, f, t + i * 0.09, 0.45, 'triangle', 0.12));
    [1047, 1319, 1568].forEach((f) => tone(c, f, t + 0.5, 0.8, 'sine', 0.07));
  },
  lose() { const c = ac(); if (!c) return; const t = c.currentTime; [392, 349, 311].forEach((f, i) => tone(c, f, t + i * 0.14, 0.35, 'triangle', 0.09)); },
  chip() { const c = ac(); if (!c) return; const t = c.currentTime; tone(c, 2400, t, 0.04, 'square', 0.035); tone(c, 3100, t + 0.03, 0.05, 'square', 0.03); swish(c, t, 0.05, 5200, 0.3); },
  chips() { const c = ac(); if (!c) return; const t = c.currentTime; for (let i = 0; i < 5; i++) tone(c, 2200 + i * 260, t + i * 0.035, 0.04, 'square', 0.03); },
  dice() { const c = ac(); if (!c) return; const t = c.currentTime; for (let i = 0; i < 4; i++) { swish(c, t + i * 0.06, 0.04, 2600 + i * 300, 0.6); tone(c, 220 + i * 40, t + i * 0.06, 0.03, 'triangle', 0.06); } },
  shuffle() { const c = ac(); if (!c) return; const t = c.currentTime; for (let i = 0; i < 7; i++) swish(c, t + i * 0.045, 0.04, 3800, 0.45); },
  pop() { const c = ac(); if (!c) return; const t = c.currentTime; tone(c, 880, t, 0.08, 'sine', 0.12); tone(c, 1320, t + 0.04, 0.08, 'sine', 0.08); },
};
