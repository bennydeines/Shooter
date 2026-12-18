// Procedural audio: every sound effect is synthesized at startup into AudioBuffers; playback is
// positional relative to the nearest local listener (split-screen aware). Includes a generative
// synthwave music engine.
import { mulberry32 } from './noise.js';

const SR = 44100;

function makeBuf(ctx, data) {
  const b = ctx.createBuffer(1, data.length, SR);
  b.copyToChannel(data, 0);
  return b;
}

function finish(out, { drive = 1.4, gain = 0.9, reverb = 0.25, room = 0.05 } = {}) {
  // cheap room: several decaying delay taps
  if (reverb > 0) {
    const taps = [0.011, 0.019, 0.029, 0.041, 0.053, 0.071, 0.097, 0.13].map((t) => Math.floor(t * SR * (1 + room * 8)));
    const src = out.slice();
    for (let k = 0; k < taps.length; k++) {
      const d = taps[k];
      const g = reverb * Math.pow(0.72, k);
      for (let i = d; i < out.length; i++) out[i] += src[i - d] * g * (k % 2 ? -1 : 1);
    }
  }
  let peak = 0;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  const norm = peak > 0 ? 1 / peak : 1;
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * norm * drive) * gain;
  // tiny fade out
  const f = Math.min(400, out.length);
  for (let i = 0; i < f; i++) out[out.length - 1 - i] *= i / f;
  return out;
}

function gunshot(p, seed = 1) {
  const rnd = mulberry32(seed);
  const n = Math.floor(SR * p.len);
  const out = new Float32Array(n);
  let lp = 0;
  let lp2 = 0;
  let phase = 0;
  let hpPrev = 0;
  let hpOut = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const white = rnd() * 2 - 1;
    const fc = p.lp1 + (p.lp0 - p.lp1) * Math.exp(-t / p.lpDecay);
    const a = 1 - Math.exp((-2 * Math.PI * fc) / SR);
    lp += a * (white - lp);
    lp2 += a * (lp - lp2);
    const noiseEnv = Math.exp(-t / p.noiseDecay) * (1 - Math.exp(-t / 0.0006));
    const crack = white * Math.exp(-t / (p.crackDecay || 0.002)) * p.crack;
    const f = p.f1 + (p.f0 - p.f1) * Math.exp(-t / p.fDecay);
    phase += (2 * Math.PI * f) / SR;
    const body = Math.sin(phase) * Math.exp(-t / p.bodyDecay) * p.body;
    let s = crack + lp2 * noiseEnv * p.noise + body;
    if (p.mech) s += (rnd() * 2 - 1) * Math.exp(-Math.abs(t - p.mech) / 0.002) * 0.3;
    // gentle highpass to remove DC
    hpOut = 0.995 * (hpOut + s - hpPrev);
    hpPrev = s;
    out[i] = hpOut;
  }
  return finish(out, { drive: p.drive || 1.6, gain: p.gain || 0.9, reverb: p.reverb ?? 0.3, room: p.room ?? 0.1 });
}

function synthTone(len, fn, opts) {
  const n = Math.floor(SR * len);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = fn(i / SR, i);
  return finish(out, opts);
}

function noiseFn(seed) {
  const r = mulberry32(seed);
  return () => r() * 2 - 1;
}

function buildLibrary(ctx) {
  const L = {};
  const G = (name, p, seed) => (L[name] = makeBuf(ctx, gunshot(p, seed)));
  G('pistol', { len: 0.55, crack: 1.0, noise: 1.0, noiseDecay: 0.05, lp0: 9000, lp1: 900, lpDecay: 0.03, f0: 220, f1: 70, fDecay: 0.03, body: 0.7, bodyDecay: 0.05, reverb: 0.35 }, 11);
  G('revolver', { len: 0.9, crack: 1.2, noise: 1.2, noiseDecay: 0.09, lp0: 8000, lp1: 500, lpDecay: 0.05, f0: 160, f1: 45, fDecay: 0.05, body: 1.0, bodyDecay: 0.11, reverb: 0.45, drive: 2.0 }, 12);
  G('smg', { len: 0.32, crack: 0.8, noise: 0.9, noiseDecay: 0.035, lp0: 10000, lp1: 1200, lpDecay: 0.02, f0: 260, f1: 90, fDecay: 0.02, body: 0.5, bodyDecay: 0.035, reverb: 0.2 }, 13);
  G('rifle', { len: 0.6, crack: 1.1, noise: 1.1, noiseDecay: 0.06, lp0: 9000, lp1: 700, lpDecay: 0.035, f0: 180, f1: 55, fDecay: 0.035, body: 0.9, bodyDecay: 0.07, reverb: 0.35, drive: 1.9 }, 14);
  G('burst', { len: 0.5, crack: 1.0, noise: 1.0, noiseDecay: 0.05, lp0: 11000, lp1: 1000, lpDecay: 0.03, f0: 210, f1: 70, fDecay: 0.03, body: 0.8, bodyDecay: 0.06, reverb: 0.3 }, 15);
  G('shotgun', { len: 1.0, crack: 1.4, noise: 1.6, noiseDecay: 0.12, lp0: 7000, lp1: 380, lpDecay: 0.06, f0: 120, f1: 40, fDecay: 0.06, body: 1.2, bodyDecay: 0.14, reverb: 0.5, drive: 2.2 }, 16);
  G('dmr', { len: 0.85, crack: 1.3, noise: 1.2, noiseDecay: 0.08, lp0: 10000, lp1: 600, lpDecay: 0.04, f0: 170, f1: 50, fDecay: 0.04, body: 1.0, bodyDecay: 0.09, reverb: 0.45, drive: 2.0 }, 17);
  G('sniper', { len: 1.6, crack: 1.6, noise: 1.4, noiseDecay: 0.15, lp0: 12000, lp1: 300, lpDecay: 0.07, f0: 130, f1: 35, fDecay: 0.07, body: 1.3, bodyDecay: 0.2, reverb: 0.6, room: 0.4, drive: 2.4 }, 18);
  G('lmg', { len: 0.5, crack: 1.0, noise: 1.2, noiseDecay: 0.055, lp0: 8000, lp1: 600, lpDecay: 0.035, f0: 150, f1: 50, fDecay: 0.035, body: 1.0, bodyDecay: 0.07, reverb: 0.3, drive: 2.0 }, 19);
  G('launcher', { len: 0.6, crack: 0.3, noise: 0.8, noiseDecay: 0.06, lp0: 2500, lp1: 300, lpDecay: 0.04, f0: 110, f1: 40, fDecay: 0.06, body: 1.4, bodyDecay: 0.08, reverb: 0.3 }, 20);
  G('turret', { len: 0.3, crack: 0.9, noise: 0.8, noiseDecay: 0.03, lp0: 12000, lp1: 2000, lpDecay: 0.02, f0: 320, f1: 120, fDecay: 0.02, body: 0.4, bodyDecay: 0.03, reverb: 0.2 }, 21);

  // energy weapons
  const nz = noiseFn(31);
  L.plasma = makeBuf(ctx, synthTone(0.35, (t) => {
    const f = 1400 * Math.exp(-t * 14) + 180;
    return (Math.sin(2 * Math.PI * f * t) * 0.6 + Math.sign(Math.sin(2 * Math.PI * f * 0.5 * t)) * 0.25 + nz() * 0.15) * Math.exp(-t * 11);
  }, { reverb: 0.25, drive: 1.6 }));
  L.railgun = makeBuf(ctx, synthTone(1.3, (t) => {
    const f = 90 + 2400 * Math.exp(-t * 9);
    const crack = nz() * Math.exp(-t * 60);
    return (Math.sin(2 * Math.PI * f * t) * 0.5 + Math.sin(2 * Math.PI * f * 1.51 * t) * 0.3 + crack + nz() * 0.25 * Math.exp(-t * 5)) * Math.exp(-t * 2.8);
  }, { reverb: 0.55, room: 0.4, drive: 2.0 }));
  L.charge = makeBuf(ctx, synthTone(0.5, (t) => {
    const f = 300 + t * 2200;
    return Math.sin(2 * Math.PI * f * t) * 0.4 * Math.min(1, t * 8) + nz() * 0.05;
  }, { reverb: 0.1, drive: 1.0, gain: 0.5 }));
  L.rocket = makeBuf(ctx, synthTone(1.2, (t) => {
    const thump = Math.sin(2 * Math.PI * (80 * Math.exp(-t * 8) + 40) * t) * Math.exp(-t * 10);
    return thump * 0.8 + nz() * (0.6 * Math.exp(-t * 2.5)) * (0.5 + 0.5 * Math.sin(t * 90));
  }, { reverb: 0.35, drive: 1.8 }));

  // explosion
  {
    const r = noiseFn(41);
    let lp = 0;
    let lp2 = 0;
    L.explosion = makeBuf(ctx, synthTone(2.6, (t) => {
      const fc = 150 + 5000 * Math.exp(-t * 7);
      const a = 1 - Math.exp((-2 * Math.PI * fc) / SR);
      lp += a * (r() - lp);
      lp2 += a * (lp - lp2);
      const boom = Math.sin(2 * Math.PI * (55 * Math.exp(-t * 3) + 28) * t) * Math.exp(-t * 2.2);
      const crack = r() * Math.exp(-t * 40);
      return lp2 * 2.6 * Math.exp(-t * 1.4) + boom * 1.2 + crack * 0.8;
    }, { reverb: 0.55, room: 0.5, drive: 2.6 }));
  }
  // impacts & feedback
  L.impact = makeBuf(ctx, synthTone(0.12, (t) => nz() * Math.exp(-t * 80) + Math.sin(2 * Math.PI * 1800 * t) * Math.exp(-t * 120) * 0.3, { reverb: 0.1, gain: 0.5 }));
  L.ricochet = makeBuf(ctx, synthTone(0.4, (t) => Math.sin(2 * Math.PI * (3200 - t * 3000) * t) * Math.exp(-t * 9) * 0.5 + nz() * Math.exp(-t * 60) * 0.4, { reverb: 0.2, gain: 0.35 }));
  L.hit = makeBuf(ctx, synthTone(0.08, (t) => (Math.sin(2 * Math.PI * 2600 * t) * 0.6 + Math.sin(2 * Math.PI * 1300 * t) * 0.4) * Math.exp(-t * 55), { reverb: 0, gain: 0.55, drive: 1 }));
  L.headshot = makeBuf(ctx, synthTone(0.35, (t) => (Math.sin(2 * Math.PI * 1960 * t) * 0.5 + Math.sin(2 * Math.PI * 2940 * t) * 0.3 + Math.sin(2 * Math.PI * 3920 * t) * 0.2) * Math.exp(-t * 12), { reverb: 0.1, gain: 0.6, drive: 1 }));
  L.kill = makeBuf(ctx, synthTone(0.3, (t) => (Math.sin(2 * Math.PI * 880 * t) * Math.exp(-t * 20) + Math.sin(2 * Math.PI * 1320 * t) * Math.exp(-Math.max(0, t - 0.07) * 18) * (t > 0.07 ? 1 : 0)) * 0.6, { reverb: 0.15, gain: 0.6, drive: 1 }));
  L.hurt = makeBuf(ctx, synthTone(0.25, (t) => Math.sin(2 * Math.PI * (140 - t * 200) * t) * Math.exp(-t * 14) + nz() * Math.exp(-t * 30) * 0.4, { reverb: 0.05, gain: 0.7 }));
  L.flesh = makeBuf(ctx, synthTone(0.15, (t) => nz() * Math.exp(-t * 35) * 0.6 + Math.sin(2 * Math.PI * 180 * t) * Math.exp(-t * 30), { reverb: 0.05, gain: 0.6 }));
  L.step = makeBuf(ctx, synthTone(0.12, (t) => (Math.sin(2 * Math.PI * (90 - t * 200) * t) * 0.8 + nz() * 0.3 * Math.exp(-t * 60)) * Math.exp(-t * 35), { reverb: 0.05, gain: 0.45 }));
  L.jump = makeBuf(ctx, synthTone(0.15, (t) => nz() * Math.exp(-t * 30) * 0.4 + Math.sin(2 * Math.PI * 120 * t) * Math.exp(-t * 25) * 0.4, { reverb: 0.05, gain: 0.35 }));
  L.land = makeBuf(ctx, synthTone(0.2, (t) => (Math.sin(2 * Math.PI * (70 - t * 120) * t) + nz() * 0.4 * Math.exp(-t * 40)) * Math.exp(-t * 20), { reverb: 0.05, gain: 0.6 }));
  L.empty = makeBuf(ctx, synthTone(0.06, (t) => nz() * Math.exp(-t * 200) + Math.sin(2 * Math.PI * 3000 * t) * Math.exp(-t * 150), { reverb: 0, gain: 0.4 }));
  L.reload = makeBuf(ctx, synthTone(0.5, (t) => {
    const c1 = Math.exp(-Math.abs(t - 0.02) * 400);
    const c2 = Math.exp(-Math.abs(t - 0.32) * 300);
    return (nz() * 0.6 + Math.sin(2 * Math.PI * 2200 * t) * 0.4) * (c1 + c2 * 1.2);
  }, { reverb: 0.05, gain: 0.45 }));
  L.shell = makeBuf(ctx, synthTone(0.18, (t) => (nz() * 0.5 + Math.sin(2 * Math.PI * 1200 * t) * 0.5) * Math.exp(-t * 60), { reverb: 0.05, gain: 0.4 }));
  L.pump = makeBuf(ctx, synthTone(0.35, (t) => {
    const c1 = Math.exp(-Math.abs(t - 0.03) * 250);
    const c2 = Math.exp(-Math.abs(t - 0.2) * 250);
    return (nz() * 0.7 + Math.sin(2 * Math.PI * 900 * t) * 0.3) * (c1 + c2);
  }, { reverb: 0.05, gain: 0.5 }));
  L.switch = makeBuf(ctx, synthTone(0.15, (t) => (nz() * 0.5 + Math.sin(2 * Math.PI * 1500 * t) * 0.4) * Math.exp(-t * 50), { reverb: 0, gain: 0.3 }));
  L.slash = makeBuf(ctx, synthTone(0.3, (t) => {
    const env = Math.sin(Math.min(1, t / 0.25) * Math.PI);
    return nz() * env * 0.6 * (0.5 + 0.5 * Math.sin(t * 200));
  }, { reverb: 0.1, gain: 0.5 }));
  L.slashHeavy = makeBuf(ctx, synthTone(0.4, (t) => {
    const env = Math.sin(Math.min(1, t / 0.35) * Math.PI);
    return nz() * env * 0.5 + Math.sin(2 * Math.PI * (600 + t * 900) * t) * env * 0.2;
  }, { reverb: 0.2, gain: 0.55 }));
  L.smash = makeBuf(ctx, synthTone(0.5, (t) => (Math.sin(2 * Math.PI * (90 * Math.exp(-t * 6) + 30) * t) * 1.2 + nz() * Math.exp(-t * 25)) * Math.exp(-t * 6), { reverb: 0.3, gain: 0.7, drive: 2 }));
  L.bounce = makeBuf(ctx, synthTone(0.1, (t) => (Math.sin(2 * Math.PI * 1400 * t) * 0.5 + nz() * 0.3) * Math.exp(-t * 60), { reverb: 0.05, gain: 0.35 }));
  L.pickup = makeBuf(ctx, synthTone(0.35, (t) => {
    const f = t < 0.08 ? 660 : t < 0.16 ? 880 : 1320;
    return Math.sin(2 * Math.PI * f * t) * Math.exp(-((t % 0.08) * 20)) * 0.6;
  }, { reverb: 0.15, gain: 0.5, drive: 1 }));
  L.heal = makeBuf(ctx, synthTone(0.9, (t) => [523, 659, 784, 1046].reduce((s, f, k) => s + Math.sin(2 * Math.PI * f * t) * (t > k * 0.08 ? 1 : 0) * Math.exp(-(t - k * 0.08) * 4), 0) * 0.3, { reverb: 0.4, gain: 0.55, drive: 1 }));
  L.cloak = makeBuf(ctx, synthTone(0.7, (t) => Math.sin(2 * Math.PI * (900 - t * 1100) * t) * Math.exp(-t * 3) * 0.4 + nz() * 0.2 * Math.exp(-t * 6), { reverb: 0.4, gain: 0.5 }));
  L.shield = makeBuf(ctx, synthTone(0.9, (t) => (Math.sin(2 * Math.PI * 110 * t) * 0.5 + Math.sin(2 * Math.PI * 220 * t + Math.sin(t * 40)) * 0.3) * Math.min(1, t * 10) * Math.exp(-t * 2), { reverb: 0.3, gain: 0.6 }));
  L.dash = makeBuf(ctx, synthTone(0.45, (t) => (nz() * 0.6 + Math.sin(2 * Math.PI * (200 + t * 1500) * t) * 0.4) * Math.exp(-t * 6), { reverb: 0.2, gain: 0.6 }));
  L.scan = makeBuf(ctx, synthTone(1.2, (t) => Math.sin(2 * Math.PI * 1200 * t) * Math.exp(-t * 4) * 0.4 + Math.sin(2 * Math.PI * 600 * t) * Math.exp(-Math.max(0, t - 0.3) * 4) * (t > 0.3 ? 0.3 : 0), { reverb: 0.6, room: 0.5, gain: 0.5, drive: 1 }));
  L.adrenaline = makeBuf(ctx, synthTone(0.6, (t) => Math.sin(2 * Math.PI * (200 + t * 600) * t) * 0.5 * Math.exp(-t * 3) + Math.sin(2 * Math.PI * 60 * t) * Math.exp(-t * 8), { reverb: 0.2, gain: 0.6 }));
  L.deploy = makeBuf(ctx, synthTone(0.6, (t) => (nz() * 0.3 + Math.sin(2 * Math.PI * (400 + Math.sin(t * 60) * 100) * t) * 0.4) * Math.exp(-t * 4), { reverb: 0.2, gain: 0.55 }));
  L.throw = makeBuf(ctx, synthTone(0.25, (t) => nz() * Math.sin(Math.min(1, t / 0.2) * Math.PI) * 0.5, { reverb: 0.05, gain: 0.4 }));
  L.capture = makeBuf(ctx, synthTone(0.8, (t) => [392, 523, 659].reduce((s, f, k) => s + Math.sin(2 * Math.PI * f * t) * (t > k * 0.12 ? 1 : 0) * Math.exp(-(t - k * 0.12) * 3), 0) * 0.35, { reverb: 0.4, gain: 0.55, drive: 1 }));
  L.lost = makeBuf(ctx, synthTone(0.8, (t) => [523, 415, 311].reduce((s, f, k) => s + Math.sin(2 * Math.PI * f * t) * (t > k * 0.12 ? 1 : 0) * Math.exp(-(t - k * 0.12) * 3), 0) * 0.35, { reverb: 0.4, gain: 0.55, drive: 1 }));
  L.ui = makeBuf(ctx, synthTone(0.06, (t) => Math.sin(2 * Math.PI * 1800 * t) * Math.exp(-t * 70), { reverb: 0, gain: 0.25, drive: 1 }));
  L.uiOk = makeBuf(ctx, synthTone(0.18, (t) => (Math.sin(2 * Math.PI * 1200 * t) + Math.sin(2 * Math.PI * 1800 * t) * (t > 0.05 ? 1 : 0)) * Math.exp(-t * 20) * 0.5, { reverb: 0.1, gain: 0.4, drive: 1 }));
  L.uiBack = makeBuf(ctx, synthTone(0.15, (t) => Math.sin(2 * Math.PI * (900 - t * 2000) * t) * Math.exp(-t * 20) * 0.5, { reverb: 0.05, gain: 0.35, drive: 1 }));
  L.countdown = makeBuf(ctx, synthTone(0.3, (t) => Math.sin(2 * Math.PI * 880 * t) * Math.exp(-t * 10), { reverb: 0.2, gain: 0.5, drive: 1 }));
  L.go = makeBuf(ctx, synthTone(0.7, (t) => (Math.sin(2 * Math.PI * 1320 * t) + Math.sin(2 * Math.PI * 660 * t)) * Math.exp(-t * 4) * 0.5, { reverb: 0.3, gain: 0.6, drive: 1 }));
  L.wave = makeBuf(ctx, synthTone(2.0, (t) => (Math.sin(2 * Math.PI * 110 * t) + Math.sin(2 * Math.PI * 164.8 * t) * 0.6 + Math.sin(2 * Math.PI * 55 * t)) * Math.min(1, t * 4) * Math.exp(-t * 1.2) * 0.4, { reverb: 0.5, room: 0.6, gain: 0.7 }));
  L.spawn = makeBuf(ctx, synthTone(0.5, (t) => Math.sin(2 * Math.PI * (300 + t * 900) * t) * Math.exp(-t * 6) * 0.4 + nz() * 0.1 * Math.exp(-t * 10), { reverb: 0.3, gain: 0.45 }));
  L.death = makeBuf(ctx, synthTone(0.6, (t) => Math.sin(2 * Math.PI * (200 * Math.exp(-t * 3)) * t) * Math.exp(-t * 4) * 0.6 + nz() * Math.exp(-t * 15) * 0.4, { reverb: 0.3, gain: 0.55 }));
  L.beep = makeBuf(ctx, synthTone(0.1, (t) => Math.sin(2 * Math.PI * 2000 * t) * Math.exp(-t * 30), { reverb: 0, gain: 0.35, drive: 1 }));

  // ---- tactical equipment
  {
    const r = noiseFn(77);
    let lp = 0;
    L.flashbang = makeBuf(ctx, synthTone(1.5, (t) => {
      const fc = 300 + 7000 * Math.exp(-t * 14);
      const a = 1 - Math.exp((-2 * Math.PI * fc) / SR);
      lp += a * (r() - lp);
      const crack = r() * Math.exp(-t * 35);
      const boom = Math.sin(2 * Math.PI * (95 * Math.exp(-t * 6) + 38) * t) * Math.exp(-t * 4.5);
      return crack * 1.3 + lp * Math.exp(-t * 3.5) * 1.2 + boom;
    }, { reverb: 0.55, room: 0.45, drive: 2.8, gain: 1 }));
  }
  L.ring = makeBuf(ctx, synthTone(3.2, (t) => (Math.sin(2 * Math.PI * 3900 * t) + Math.sin(2 * Math.PI * 4170 * t) * 0.35) * Math.min(1, t * 6) * Math.exp(-t * 0.9) * 0.3, { reverb: 0, gain: 0.3, drive: 1 }));
  {
    const r = noiseFn(91);
    let lp = 0;
    L.smokepop = makeBuf(ctx, synthTone(2.4, (t) => {
      const a = 1 - Math.exp((-2 * Math.PI * (1800 + 2500 * Math.exp(-t * 2))) / SR);
      lp += a * (r() - lp);
      const pop = Math.sin(2 * Math.PI * 140 * t) * Math.exp(-t * 30) * 0.8;
      return pop + lp * Math.min(1, t * 20) * Math.exp(-t * 1.1) * 0.9;
    }, { reverb: 0.25, gain: 0.55, drive: 1.2 }));
  }
  {
    const r = noiseFn(101);
    let lp = 0;
    L.fire = makeBuf(ctx, synthTone(1.1, (t) => {
      const a = 1 - Math.exp((-2 * Math.PI * 900) / SR);
      lp += a * (r() - lp);
      const pop = r() > 0.9985 ? r() * 3 : 0;
      return lp * 0.9 * (0.7 + 0.3 * Math.sin(t * 9)) + pop;
    }, { reverb: 0.15, gain: 0.5, drive: 1.3 }));
  }
  {
    const r = noiseFn(113);
    L.glass = makeBuf(ctx, synthTone(0.9, (t) => {
      const burst = r() * Math.exp(-t * 25);
      let tinkle = 0;
      for (let k = 0; k < 6; k++) {
        const t0 = 0.02 + k * 0.06;
        if (t > t0) tinkle += Math.sin(2 * Math.PI * (3200 + k * 650) * (t - t0)) * Math.exp(-(t - t0) * 30) * 0.4;
      }
      const whoosh = r() * Math.min(1, t * 8) * Math.exp(-t * 3) * 0.5;
      return burst + tinkle + whoosh;
    }, { reverb: 0.3, gain: 0.7, drive: 1.5 }));
  }
  L.whistle = makeBuf(ctx, synthTone(1.4, (t) => Math.sin(2 * Math.PI * (1700 - t * 700) * t) * Math.min(1, t * 3) * (0.4 + t * 0.4) * 0.5, { reverb: 0.4, room: 0.5, gain: 0.5, drive: 1 }));
  {
    const r = noiseFn(127);
    L.stim = makeBuf(ctx, synthTone(0.5, (t) => (t < 0.01 ? r() : 0) + r() * Math.exp(-Math.abs(t - 0.08) * 40) * 0.6 + r() * 0.25 * Math.exp(-t * 6) * (t > 0.08 ? 1 : 0), { reverb: 0.1, gain: 0.5, drive: 1.2 }));
  }
  {
    const r = noiseFn(131);
    L.wire = makeBuf(ctx, synthTone(0.8, (t) => {
      let s = 0;
      for (let k = 0; k < 5; k++) {
        const t0 = k * 0.11;
        if (t > t0) s += Math.sin(2 * Math.PI * (1400 + k * 380) * (t - t0)) * Math.exp(-(t - t0) * 18) * 0.35;
      }
      return s + r() * 0.15 * Math.exp(-t * 4);
    }, { reverb: 0.2, gain: 0.5, drive: 1.3 }));
  }
  L.alarm = makeBuf(ctx, synthTone(0.7, (t) => Math.sin(2 * Math.PI * (Math.floor(t * 8) % 2 ? 1500 : 1100) * t) * 0.5 * Math.exp(-t * 1.5), { reverb: 0.1, gain: 0.45, drive: 1 }));
  return L;
}

export class Audio {
  constructor() {
    this.ctx = null;
    this.lib = null;
    this.listeners = [];
    this.voices = [];
    this.sfxVol = 0.8;
    this.musicVol = 0.45;
    this.music = null;
    this.ready = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC({ sampleRate: SR });
    this.master = this.ctx.createGain();
    this.comp = this.ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.003;
    this.comp.release.value = 0.15;
    this.sfx = this.ctx.createGain();
    this.sfx.gain.value = this.sfxVol;
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = this.musicVol;
    this.sfx.connect(this.comp);
    this.musicBus.connect(this.master);
    this.comp.connect(this.master);
    this.master.connect(this.ctx.destination);
    this.lib = buildLibrary(this.ctx);
    this.ready = true;
  }

  setVolumes(sfx, music) {
    this.sfxVol = sfx;
    this.musicVol = music;
    if (this.sfx) this.sfx.gain.value = sfx;
    if (this.musicBus) this.musicBus.gain.value = music;
  }

  /** listeners: [{x,y,z,yaw}] */
  setListeners(ls) {
    this.listeners = ls;
  }

  play(name, pos = null, o = {}) {
    if (!this.ready || !this.lib[name]) return;
    const ctx = this.ctx;
    let vol = o.vol ?? 1;
    let pan = 0;
    let lowpass = 20000;
    if (pos && this.listeners.length) {
      let best = null;
      let bd = Infinity;
      for (const l of this.listeners) {
        const d = Math.hypot(pos.x - l.x, pos.y - l.y, pos.z - l.z);
        if (d < bd) {
          bd = d;
          best = l;
        }
      }
      const ref = o.ref ?? 6;
      const maxD = o.maxDist ?? 120;
      if (bd > maxD) return;
      vol *= ref / (ref + Math.max(0, bd - ref) * 1.1);
      vol *= 1 - Math.pow(bd / maxD, 2);
      if (vol < 0.01) return;
      const dx = pos.x - best.x;
      const dz = pos.z - best.z;
      const rightX = Math.cos(best.yaw);
      const rightZ = -Math.sin(best.yaw);
      const dl = Math.hypot(dx, dz) || 1;
      pan = ((dx * rightX + dz * rightZ) / dl) * Math.min(1, bd / 3) * 0.85;
      if (this.listeners.length > 1) pan *= 0.5;
      lowpass = Math.max(900, 20000 * Math.exp(-bd / 45));
    }
    // voice limit
    if (this.voices.length > 40) {
      const v = this.voices.shift();
      try {
        v.stop();
      } catch (e) {
        /* already stopped */
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = this.lib[name];
    const rv = o.rateVar ?? 0.06;
    src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * rv);
    const g = ctx.createGain();
    g.gain.value = vol;
    let node = src;
    if (lowpass < 19000) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lowpass;
      node.connect(f);
      node = f;
    }
    node.connect(g);
    if (pan !== 0 && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      p.connect(this.sfx);
    } else g.connect(this.sfx);
    src.start();
    this.voices.push(src);
    src.onended = () => {
      const i = this.voices.indexOf(src);
      if (i >= 0) this.voices.splice(i, 1);
    };
    return src;
  }

  ui(name = 'ui') {
    this.play(name, null, { vol: 0.8, rateVar: 0.02 });
  }

  // ---------------------------------------------------------------------------------------------
  // Generative synthwave music
  // ---------------------------------------------------------------------------------------------

  startMusic(style = 'menu') {
    if (!this.ready) return;
    this.stopMusic();
    const ctx = this.ctx;
    const bpm = style === 'menu' ? 96 : 118;
    const beat = 60 / bpm;
    const step = beat / 4;
    const progressions = {
      menu: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
      battle: [[52, 55, 59], [48, 52, 55], [50, 53, 57], [47, 50, 54]],
    };
    const prog = progressions[style] || progressions.menu;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.gain.linearRampToValueAtTime(style === 'menu' ? 0.9 : 0.5, ctx.currentTime + 2);
    out.connect(this.musicBus);
    const delay = ctx.createDelay(1);
    delay.delayTime.value = step * 3;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const dl = ctx.createBiquadFilter();
    dl.type = 'lowpass';
    dl.frequency.value = 2500;
    delay.connect(dl);
    dl.connect(fb);
    fb.connect(delay);
    dl.connect(out);
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    const noiseBuf = ctx.createBuffer(1, SR, SR);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    let stepIdx = 0;
    let next = ctx.currentTime + 0.1;
    const rng = mulberry32(99);
    const arpPattern = [0, 1, 2, 1, 0, 2, 1, 2];
    const voice = (type, freq, t, dur, vol, cutoff, dest = out, attack = 0.005) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(cutoff, t);
      f.frequency.exponentialRampToValueAtTime(Math.max(200, cutoff * 0.25), t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(f);
      f.connect(g);
      g.connect(dest);
      o.start(t);
      o.stop(t + dur + 0.05);
    };
    const drum = (kind, t, vol) => {
      if (kind === 'kick') {
        const o = ctx.createOscillator();
        o.frequency.setValueAtTime(150, t);
        o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
        const g = ctx.createGain();
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
        o.connect(g);
        g.connect(out);
        o.start(t);
        o.stop(t + 0.35);
      } else {
        const s = ctx.createBufferSource();
        s.buffer = noiseBuf;
        const f = ctx.createBiquadFilter();
        f.type = kind === 'hat' ? 'highpass' : 'bandpass';
        f.frequency.value = kind === 'hat' ? 7000 : 1800;
        const g = ctx.createGain();
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'hat' ? 0.05 : 0.18));
        s.connect(f);
        f.connect(g);
        g.connect(out);
        s.start(t, Math.random() * 0.5);
        s.stop(t + 0.2);
      }
    };
    const tick = () => {
      while (next < ctx.currentTime + 0.25) {
        const bar = Math.floor(stepIdx / 16);
        const s16 = stepIdx % 16;
        const chord = prog[bar % prog.length];
        // bass: 8th notes
        if (s16 % 2 === 0) voice('sawtooth', mtof(chord[0] - 24), next, step * 1.8, 0.16, 900);
        // pad at bar start
        if (s16 === 0) {
          for (const n of chord) {
            voice('sawtooth', mtof(n) * 1.003, next, step * 16, 0.035, 1600, out, 0.8);
            voice('sawtooth', mtof(n) * 0.997, next, step * 16, 0.035, 1600, out, 0.8);
          }
        }
        // arp 16ths
        if (style === 'battle' || bar % 2 === 1 || s16 % 2 === 0) {
          const n = chord[arpPattern[s16 % 8]] + (s16 >= 8 ? 12 : 0);
          voice('square', mtof(n + 12), next, step * 0.9, 0.025, 3000 + rng() * 1500, delay);
        }
        // drums
        if (style === 'battle') {
          if (s16 % 4 === 0) drum('kick', next, 0.55);
          if (s16 === 4 || s16 === 12) drum('snare', next, 0.25);
          if (s16 % 2 === 1) drum('hat', next, 0.08);
        } else if (bar >= 2) {
          if (s16 === 0 || s16 === 10) drum('kick', next, 0.4);
          if (s16 === 8) drum('snare', next, 0.15);
          if (s16 % 4 === 2) drum('hat', next, 0.05);
        }
        stepIdx++;
        next += step;
      }
    };
    tick();
    const timer = setInterval(tick, 60);
    this.music = { timer, out };
  }

  stopMusic() {
    if (!this.music) return;
    const m = this.music;
    clearInterval(m.timer);
    const t = this.ctx.currentTime;
    m.out.gain.cancelScheduledValues(t);
    m.out.gain.setValueAtTime(m.out.gain.value, t);
    m.out.gain.linearRampToValueAtTime(0, t + 1);
    setTimeout(() => m.out.disconnect(), 1200);
    this.music = null;
  }
}

export const audio = new Audio();
