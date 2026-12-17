// Deterministic random + tileable noise helpers used for procedural textures and level dressing.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (t) => t * t * (3 - 2 * t);

export class TileNoise {
  constructor(seed = 1) {
    const rnd = mulberry32(seed);
    this.perm = new Uint16Array(512);
    const p = [];
    for (let i = 0; i < 256; i++) p.push(i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    this.vals = new Float32Array(256);
    for (let i = 0; i < 256; i++) this.vals[i] = rnd();
    this.ptsX = new Float32Array(256);
    this.ptsY = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      this.ptsX[i] = rnd();
      this.ptsY[i] = rnd();
    }
  }

  hash(i, j) {
    return this.perm[(this.perm[i & 255] + (j & 255)) & 511];
  }

  // Value noise in [0,1], tileable with integer period (px, py).
  noise(x, y, px = 256, py = 256) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const x0 = ((xi % px) + px) % px;
    const y0 = ((yi % py) + py) % py;
    const x1 = (x0 + 1) % px;
    const y1 = (y0 + 1) % py;
    const v = this.vals;
    const a = v[this.hash(x0, y0)];
    const b = v[this.hash(x1, y0)];
    const c = v[this.hash(x0, y1)];
    const d = v[this.hash(x1, y1)];
    const u = smooth(xf);
    const w = smooth(yf);
    return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
  }

  // Fractal noise over [0,1)^2 domain coordinates u,v. baseFreq must be an integer for tiling.
  fbm(u, v, baseFreq = 4, octaves = 5, gain = 0.5) {
    let amp = 0.5;
    let f = baseFreq;
    let sum = 0;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += amp * this.noise(u * f, v * f, f, f);
      norm += amp;
      amp *= gain;
      f *= 2;
    }
    return sum / norm;
  }

  // Ridged variant (sharp creases), good for rock and cracks.
  ridged(u, v, baseFreq = 4, octaves = 5) {
    let amp = 0.5;
    let f = baseFreq;
    let sum = 0;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      const n = 1 - Math.abs(this.noise(u * f, v * f, f, f) * 2 - 1);
      sum += amp * n * n;
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return sum / norm;
  }

  // Tileable Worley noise: returns [F1, F2] distances in cell units.
  worley(u, v, freq = 8) {
    const x = u * freq;
    const y = v * freq;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let f1 = 9;
    let f2 = 9;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const cx = xi + i;
        const cy = yi + j;
        const wx = ((cx % freq) + freq) % freq;
        const wy = ((cy % freq) + freq) % freq;
        const h = this.hash(wx, wy);
        const px = cx + this.ptsX[h];
        const py = cy + this.ptsY[h];
        const dx = px - x;
        const dy = py - y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < f1) {
          f2 = f1;
          f1 = d;
        } else if (d < f2) {
          f2 = d;
        }
      }
    }
    return [f1, f2];
  }
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
