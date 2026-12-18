// Procedural PBR texture generator for surfaces without a photographic set (sci-fi panels, lava,
// hazard stripes, armor, fabric...). Photo sets (photoTextures.js) take precedence by name.
// Output: albedo, normal, roughness(+metal), emissive.
import * as THREE from 'three';
import { TileNoise, clamp, lerp, smoothstep } from './noise.js';
import { getPhotoSet } from './photoTextures.js';

const N = new TileNoise(1337);
const N2 = new TileNoise(4242);

const frac = (x) => x - Math.floor(x);
const hash2 = (i, j) => {
  const h = N.hash(i & 255, j & 255);
  return N.vals[h];
};

function makeDataTex(data, size, srgb) {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generic generator. fn(u, v, o) writes o.r,o.g,o.b (0..1 sRGB), o.h height (0..1), o.rough, o.metal,
 * and optionally o.er,o.eg,o.eb emissive.
 */
function generate(size, fn, { normalStrength = 2.0, emissive = false } = {}) {
  const n = size * size;
  const col = new Uint8Array(n * 4);
  const rm = new Uint8Array(n * 4);
  const nrm = new Uint8Array(n * 4);
  const em = emissive ? new Uint8Array(n * 4) : null;
  const height = new Float32Array(n);
  const o = { r: 0, g: 0, b: 0, h: 0.5, rough: 0.8, metal: 0, er: 0, eg: 0, eb: 0 };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      o.h = 0.5;
      o.rough = 0.8;
      o.metal = 0;
      o.er = o.eg = o.eb = 0;
      fn(x / size, y / size, o);
      const i = y * size + x;
      const k = i * 4;
      col[k] = clamp(o.r, 0, 1) * 255;
      col[k + 1] = clamp(o.g, 0, 1) * 255;
      col[k + 2] = clamp(o.b, 0, 1) * 255;
      col[k + 3] = 255;
      rm[k] = 255;
      rm[k + 1] = clamp(o.rough, 0.02, 1) * 255;
      rm[k + 2] = clamp(o.metal, 0, 1) * 255;
      rm[k + 3] = 255;
      height[i] = o.h;
      if (em) {
        em[k] = clamp(o.er, 0, 1) * 255;
        em[k + 1] = clamp(o.eg, 0, 1) * 255;
        em[k + 2] = clamp(o.eb, 0, 1) * 255;
        em[k + 3] = 255;
      }
    }
  }
  // Height -> tangent-space normal (wrapping, so it tiles).
  const s = normalStrength * size / 256;
  for (let y = 0; y < size; y++) {
    const ym = ((y - 1 + size) % size) * size;
    const yp = ((y + 1) % size) * size;
    const yr = y * size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[yr + xp] - height[yr + xm]) * 0.5 * s;
      const dy = (height[yp + x] - height[ym + x]) * 0.5 * s;
      let nx = -dx;
      let ny = -dy;
      let nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
      const k = (yr + x) * 4;
      nrm[k] = (nx * 0.5 + 0.5) * 255;
      nrm[k + 1] = (ny * 0.5 + 0.5) * 255;
      nrm[k + 2] = (nz * 0.5 + 0.5) * 255;
      nrm[k + 3] = 255;
    }
  }
  const out = {
    map: makeDataTex(col, size, true),
    normalMap: makeDataTex(nrm, size, false),
    roughnessMap: makeDataTex(rm, size, false),
  };
  if (em) out.emissiveMap = makeDataTex(em, size, true);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Recipes
// ---------------------------------------------------------------------------------------------

function blockPattern(u, v, rows, cols, offset = 0.5) {
  const ry = v * rows;
  const row = Math.floor(ry);
  const fy = ry - row;
  const shift = (row % 2) * offset;
  const rx = u * cols + shift;
  const colI = Math.floor(rx);
  const fx = rx - colI;
  const edge = Math.min(fx, 1 - fx) / cols * rows; // normalize so mortar is equal width both axes
  const edgeY = Math.min(fy, 1 - fy);
  return { row, col: ((colI % cols) + cols) % cols, fx, fy, edge: Math.min(edge, edgeY) };
}

const recipes = {
  concrete: {
    size: 512,
    fn(u, v, o) {
      const n1 = N.fbm(u, v, 4, 5);
      const n2 = N.fbm(u, v, 32, 3);
      const stain = N2.fbm(u, v, 2, 4);
      const pit = N.noise(u * 128, v * 128, 128, 128) > 0.9 ? 1 : 0;
      let b = 0.5 + 0.2 * (n1 - 0.5) + 0.08 * (n2 - 0.5) - 0.12 * smoothstep(0.55, 0.8, stain) - pit * 0.08;
      o.r = b * 1.0;
      o.g = b * 0.99;
      o.b = b * 0.97;
      o.h = n2 * 0.5 + n1 * 0.5 - pit * 0.25;
      o.rough = 0.86 - 0.12 * stain;
    },
    normalStrength: 1.5,
  },

  metal: {
    size: 512,
    fn(u, v, o) {
      const gx = frac(u * 2);
      const gy = frac(v * 2);
      const seam = Math.min(gx, 1 - gx, gy, 1 - gy);
      const seamH = smoothstep(0.004, 0.018, seam);
      // rivets
      const rx = Math.min(gx, 1 - gx);
      const ry = Math.min(gy, 1 - gy);
      const rd = Math.hypot(rx - 0.045, ry - 0.045);
      const rivet = rd < 0.014 ? Math.sqrt(1 - (rd / 0.014) ** 2) : 0;
      const n = N.fbm(u, v, 4, 5);
      const scratch = smoothstep(0.72, 0.9, N.noise(u * 6, v * 160, 6, 160)) * smoothstep(0.4, 0.7, N2.fbm(u, v, 4, 3));
      const panelTint = hash2(Math.floor(u * 2), Math.floor(v * 2)) * 0.06;
      const b = 0.55 + 0.12 * (n - 0.5) + panelTint + scratch * 0.18;
      o.r = b * 0.97;
      o.g = b * 0.99;
      o.b = b * 1.02;
      if (seam < 0.012) {
        o.r *= 0.4;
        o.g *= 0.4;
        o.b *= 0.4;
      }
      o.h = seamH * 0.8 + rivet * 0.5 + n * 0.08;
      o.rough = 0.42 + 0.22 * n - scratch * 0.2;
      o.metal = 1;
    },
    normalStrength: 4,
  },

  floorTiles: {
    size: 512,
    fn(u, v, o) {
      const gx = frac(u * 4);
      const gy = frac(v * 4);
      const e = Math.min(gx, 1 - gx, gy, 1 - gy);
      const bevel = smoothstep(0.0, 0.05, e);
      const ci = Math.floor(u * 4);
      const cj = Math.floor(v * 4);
      const tint = hash2(ci + 11, cj + 7);
      // inner groove pattern
      const inner = Math.abs(Math.min(gx, 1 - gx) - 0.22) < 0.012 || Math.abs(Math.min(gy, 1 - gy) - 0.22) < 0.012 ? 1 : 0;
      const n = N.fbm(u, v, 8, 4);
      const b = 0.32 + tint * 0.06 + (n - 0.5) * 0.08;
      o.r = b * 0.95;
      o.g = b * 0.98;
      o.b = b * 1.05;
      if (e < 0.012) {
        o.r *= 0.35;
        o.g *= 0.35;
        o.b *= 0.35;
      }
      o.h = bevel * 0.7 - inner * 0.2 + n * 0.05;
      o.rough = 0.38 + 0.25 * n + inner * 0.2;
      o.metal = 0.6;
    },
    normalStrength: 4,
  },

  sand: {
    size: 512,
    fn(u, v, o) {
      const warp = N.fbm(u, v, 3, 4);
      const rip = 0.5 + 0.5 * Math.sin((v * 22 + warp * 4 + u * 2) * Math.PI * 2);
      const fine = N.noise(u * 200, v * 200, 200, 200);
      const n = N2.fbm(u, v, 4, 5);
      const b = 0.88 + 0.14 * (n - 0.5) + 0.05 * (fine - 0.5);
      o.r = 0.86 * b;
      o.g = 0.7 * b;
      o.b = 0.5 * b;
      o.h = rip * 0.55 + fine * 0.15 + n * 0.3;
      o.rough = 0.95;
    },
    normalStrength: 1.6,
  },

  sandstone: {
    size: 512,
    fn(u, v, o) {
      const bp = blockPattern(u, v, 8, 4);
      const tint = hash2(bp.row * 7 + 3, bp.col * 13 + 1);
      const ero = N.fbm(u, v, 8, 5);
      const mortar = 1 - smoothstep(0.015, 0.04, bp.edge);
      const strata = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 48 + ero * 5);
      let b = 0.86 + tint * 0.14 + (ero - 0.5) * 0.18 + strata * 0.04;
      b *= 1 - mortar * 0.35;
      o.r = 0.82 * b;
      o.g = 0.65 * b;
      o.b = 0.45 * b;
      o.h = (1 - mortar) * 0.7 + ero * 0.3;
      o.rough = 0.88;
    },
    normalStrength: 3,
  },

  brick: {
    size: 512,
    fn(u, v, o) {
      const bp = blockPattern(u, v, 16, 8);
      const tint = hash2(bp.row * 5 + 9, bp.col * 3 + 2);
      const n = N.fbm(u, v, 16, 4);
      const mortar = 1 - smoothstep(0.03, 0.08, bp.edge);
      const b = 0.75 + tint * 0.35 + (n - 0.5) * 0.25;
      o.r = lerp(0.48 * b, 0.42, mortar);
      o.g = lerp(0.2 * b, 0.4, mortar);
      o.b = lerp(0.15 * b, 0.38, mortar);
      o.h = (1 - mortar) * 0.8 + n * 0.2;
      o.rough = 0.85;
    },
    normalStrength: 3,
  },

  snow: {
    size: 512,
    fn(u, v, o) {
      const n = N.fbm(u, v, 3, 5);
      const f = N2.fbm(u, v, 24, 3);
      const sp = N.noise(u * 256, v * 256, 256, 256) > 0.965 ? 1 : 0;
      const b = 0.9 + 0.08 * (n - 0.5);
      o.r = 0.9 * b;
      o.g = 0.94 * b;
      o.b = 1.0 * b;
      o.h = n * 0.8 + f * 0.2;
      o.rough = 0.72 - sp * 0.5;
    },
    normalStrength: 1.2,
  },

  ice: {
    size: 512,
    fn(u, v, o) {
      const [f1, f2] = N.worley(u, v, 6);
      const crack = 1 - smoothstep(0.0, 0.05, f2 - f1);
      const n = N.fbm(u, v, 4, 4);
      o.r = 0.62 + crack * 0.3 + n * 0.08;
      o.g = 0.8 + crack * 0.15 + n * 0.06;
      o.b = 0.93 + crack * 0.07;
      o.h = 0.6 - crack * 0.4 + n * 0.1;
      o.rough = 0.12 + crack * 0.3 + n * 0.1;
    },
    normalStrength: 2,
  },

  rock: {
    size: 512,
    fn(u, v, o) {
      const r = N.ridged(u, v, 4, 6);
      const [f1, f2] = N2.worley(u, v, 5);
      const crack = 1 - smoothstep(0.0, 0.08, f2 - f1);
      const n = N.fbm(u, v, 8, 4);
      const b = 0.36 + r * 0.32 + (n - 0.5) * 0.15 - crack * 0.15;
      o.r = b * 1.0;
      o.g = b * 0.94;
      o.b = b * 0.86;
      o.h = r * 0.7 + n * 0.3 - crack * 0.4;
      o.rough = 0.9;
    },
    normalStrength: 4,
  },

  mossStone: {
    size: 512,
    fn(u, v, o) {
      const bp = blockPattern(u, v, 6, 3);
      const tint = hash2(bp.row * 3 + 1, bp.col * 17 + 4);
      const ero = N.fbm(u, v, 8, 5);
      const mortar = 1 - smoothstep(0.02, 0.06, bp.edge);
      const mossN = N2.fbm(u, v, 4, 5);
      const moss = clamp(smoothstep(0.45, 0.65, mossN) + mortar * 0.6, 0, 1);
      let b = 0.6 + tint * 0.2 + (ero - 0.5) * 0.25;
      b *= 1 - mortar * 0.4;
      o.r = lerp(0.62 * b, 0.2 * b, moss);
      o.g = lerp(0.6 * b, 0.36 * b, moss);
      o.b = lerp(0.55 * b, 0.12 * b, moss);
      o.h = (1 - mortar) * 0.7 + ero * 0.3 + moss * 0.05;
      o.rough = 0.9;
    },
    normalStrength: 3.5,
  },

  wood: {
    size: 512,
    fn(u, v, o) {
      const planks = 4;
      const px = u * planks;
      const pi = Math.floor(px);
      const fx = px - pi;
      const seam = Math.min(fx, 1 - fx);
      const off = hash2(pi * 31, 5);
      const grain = N.noise(u * 16, (v + off) * 2, 16, 2) * 0.6 + N.noise(u * 64, (v + off) * 4, 64, 4) * 0.4;
      const ring = 0.5 + 0.5 * Math.sin((grain * 12 + u * 30) * Math.PI);
      const b = 0.75 + 0.25 * ring + hash2(pi, 9) * 0.15;
      o.r = 0.5 * b;
      o.g = 0.33 * b;
      o.b = 0.19 * b;
      if (seam < 0.02) {
        o.r *= 0.4;
        o.g *= 0.4;
        o.b *= 0.4;
      }
      o.h = smoothstep(0, 0.03, seam) * 0.7 + ring * 0.15;
      o.rough = 0.75;
    },
    normalStrength: 3,
  },

  asphalt: {
    size: 1024,
    fn(u, v, o) {
      const n = N.fbm(u, v, 4, 4);
      const sp = N.noise(u * 400, v * 400, 400, 400);
      const puddle = smoothstep(0.56, 0.62, N2.fbm(u, v, 2, 5));
      let b = 0.13 + (n - 0.5) * 0.05 + (sp - 0.5) * 0.06;
      b *= 1 - puddle * 0.45;
      o.r = b;
      o.g = b;
      o.b = b * 1.06;
      o.h = (sp * 0.5 + n * 0.5) * (1 - puddle);
      o.rough = lerp(0.82, 0.04, puddle);
    },
    normalStrength: 1.2,
  },

  container: {
    size: 512,
    fn(u, v, o) {
      const cor = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 24);
      const rust = smoothstep(0.6, 0.78, N.fbm(u, v, 4, 6));
      const dirt = N2.fbm(u, v, 8, 3);
      const b = 0.85 + (dirt - 0.5) * 0.2;
      o.r = lerp(b, 0.42, rust);
      o.g = lerp(b, 0.2, rust);
      o.b = lerp(b, 0.1, rust);
      o.h = cor * 0.9 + rust * 0.1;
      o.rough = lerp(0.5, 0.92, rust);
      o.metal = 1 - rust;
    },
    normalStrength: 3,
  },

  hazard: {
    size: 256,
    fn(u, v, o) {
      const s = frac((u + v) * 4) < 0.5;
      const wear = smoothstep(0.62, 0.72, N.fbm(u, v, 4, 5));
      if (s) {
        o.r = 0.92;
        o.g = 0.68;
        o.b = 0.05;
      } else {
        o.r = o.g = o.b = 0.05;
      }
      o.r = lerp(o.r, 0.45, wear);
      o.g = lerp(o.g, 0.45, wear);
      o.b = lerp(o.b, 0.46, wear);
      o.metal = wear;
      o.rough = lerp(0.6, 0.35, wear);
      o.h = 0.5 - wear * 0.1;
    },
  },

  lava: {
    size: 512,
    fn(u, v, o) {
      const [f1, f2] = N.worley(u, v, 6);
      const edge = f2 - f1;
      const glow = 1 - smoothstep(0.0, 0.18, edge);
      const n = N2.fbm(u, v, 4, 5);
      const hot = clamp(glow * 1.2 + (n - 0.55) * 1.5, 0, 1);
      o.r = lerp(0.09, 0.3, hot);
      o.g = lerp(0.07, 0.08, hot);
      o.b = lerp(0.06, 0.02, hot);
      o.er = hot;
      o.eg = hot * hot * 0.55;
      o.eb = hot * hot * hot * 0.12;
      o.h = 1 - hot * 0.8 + n * 0.1;
      o.rough = lerp(0.95, 0.6, hot);
    },
    emissive: true,
    normalStrength: 3,
  },

  grass: {
    size: 512,
    fn(u, v, o) {
      const n = N.fbm(u, v, 4, 5);
      const blades = N.noise(u * 256, v * 64, 256, 64);
      const dry = smoothstep(0.55, 0.75, N2.fbm(u, v, 3, 4));
      const b = 0.75 + (n - 0.5) * 0.4 + (blades - 0.5) * 0.25;
      o.r = lerp(0.2, 0.42, dry) * b;
      o.g = lerp(0.36, 0.38, dry) * b;
      o.b = lerp(0.1, 0.16, dry) * b;
      o.h = blades * 0.6 + n * 0.4;
      o.rough = 0.92;
    },
    normalStrength: 2,
  },

  dirt: {
    size: 512,
    fn(u, v, o) {
      const n = N.fbm(u, v, 6, 5);
      const pebble = N.worley(u, v, 24)[0];
      const peb = 1 - smoothstep(0.15, 0.35, pebble);
      const b = 0.7 + (n - 0.5) * 0.4 + peb * 0.15;
      o.r = 0.42 * b;
      o.g = 0.32 * b;
      o.b = 0.22 * b;
      o.h = n * 0.6 + peb * 0.4;
      o.rough = 0.95;
    },
    normalStrength: 2.5,
  },

  armor: {
    size: 512,
    fn(u, v, o) {
      const gx = frac(u * 3);
      const gy = frac(v * 3);
      const line = Math.min(Math.abs(gx - 0.5), Math.abs(gy - 0.5));
      const panel = smoothstep(0.004, 0.012, line);
      const n = N.fbm(u, v, 8, 4);
      const wear = smoothstep(0.66, 0.8, N2.fbm(u, v, 6, 5));
      const b = 0.92 + (n - 0.5) * 0.08;
      o.r = lerp(b, 0.6, wear);
      o.g = lerp(b, 0.6, wear);
      o.b = lerp(b, 0.62, wear);
      o.h = panel * 0.6 + n * 0.1;
      o.rough = lerp(0.38 + n * 0.15, 0.3, wear);
      o.metal = wear * 0.8;
    },
    normalStrength: 2.5,
  },

  fabric: {
    size: 256,
    fn(u, v, o) {
      const w = Math.sin(u * Math.PI * 2 * 64) * Math.sin(v * Math.PI * 2 * 64);
      const n = N.fbm(u, v, 8, 3);
      const b = 0.85 + w * 0.06 + (n - 0.5) * 0.15;
      o.r = o.g = o.b = b;
      o.h = 0.5 + w * 0.4;
      o.rough = 0.92;
    },
    normalStrength: 2,
  },

  carbon: {
    size: 256,
    fn(u, v, o) {
      const cx = Math.floor(u * 32);
      const cy = Math.floor(v * 32);
      const fx = frac(u * 32);
      const fy = frac(v * 32);
      const dir = (cx + cy) % 2 === 0;
      const t = dir ? Math.sin(fy * Math.PI) : Math.sin(fx * Math.PI);
      const b = 0.08 + t * 0.07;
      o.r = b;
      o.g = b;
      o.b = b * 1.1;
      o.h = t;
      o.rough = 0.28 + (1 - t) * 0.2;
      o.metal = 0.2;
    },
    normalStrength: 1.5,
  },

  sciWall: {
    size: 512,
    fn(u, v, o) {
      const gy = frac(v * 2);
      const gx = frac(u * 1);
      const seam = Math.min(gy, 1 - gy, gx, 1 - gx);
      const strip = Math.abs(gy - 0.5) < 0.018 ? 1 : 0;
      const recess = Math.abs(gy - 0.5) < 0.06 ? 1 : 0;
      const n = N.fbm(u, v, 4, 5);
      const vent = gy > 0.12 && gy < 0.3 && gx > 0.1 && gx < 0.4 && frac(v * 2 * 24) < 0.5 ? 1 : 0;
      const b = 0.42 + (n - 0.5) * 0.12 - vent * 0.15;
      o.r = b * 0.95;
      o.g = b;
      o.b = b * 1.06;
      o.h = smoothstep(0.004, 0.02, seam) * 0.6 - recess * 0.3 - vent * 0.2 + n * 0.05;
      o.rough = 0.45 + n * 0.2;
      o.metal = 0.8;
      o.er = o.eg = o.eb = strip;
    },
    emissive: true,
    normalStrength: 4,
  },

  plaster: {
    size: 512,
    fn(u, v, o) {
      const n = N.fbm(u, v, 4, 6);
      const f = N2.fbm(u, v, 32, 3);
      const crack = 1 - smoothstep(0.0, 0.025, N.worley(u, v, 4)[1] - N.worley(u, v, 4)[0]);
      const stain = smoothstep(0.55, 0.8, N2.fbm(u, v, 2, 4));
      const b = 0.88 + (n - 0.5) * 0.12 - stain * 0.18 - crack * 0.2;
      o.r = b;
      o.g = b * 0.97;
      o.b = b * 0.92;
      o.h = n * 0.4 + f * 0.6 - crack * 0.3;
      o.rough = 0.9;
    },
    normalStrength: 1.5,
  },

  rubber: {
    size: 256,
    fn(u, v, o) {
      const n = N.fbm(u, v, 16, 3);
      const knurl = (frac(u * 48) < 0.5) !== (frac(v * 48) < 0.5) ? 1 : 0;
      o.r = o.g = o.b = 0.1 + n * 0.04;
      o.h = knurl * 0.5 + n * 0.2;
      o.rough = 0.85;
    },
    normalStrength: 2,
  },
};

const cache = new Map();

/** photo=false forces the procedural version (e.g. small weapon parts with object-space UVs). */
export function getTextureSet(name, photo = true) {
  if (photo) {
    const p = getPhotoSet(name);
    if (p) return p;
  }
  if (cache.has(name)) return cache.get(name);
  const r = recipes[name];
  if (!r) throw new Error('Unknown texture recipe ' + name);
  const set = generate(r.size, r.fn, { normalStrength: r.normalStrength ?? 2, emissive: !!r.emissive });
  cache.set(name, set);
  return set;
}

export function textureNames() {
  return Object.keys(recipes);
}

// Small canvas-based textures for effects (soft particles, flares, decals).
export function makeCanvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', size = 128) {
  return makeCanvasTexture(size, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, inner);
    gr.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.6)'));
    gr.addColorStop(1, outer);
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
  });
}
