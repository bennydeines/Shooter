// Photographic PBR texture sets (CC0, Poly Haven — polyhaven.com), pre-processed into small WebP files
// (albedo with baked AO, OpenGL normal map, packed roughness/metalness) and inlined into the build.
// Also provides the shared "macro variation" shader patch that breaks up visible tiling.
import * as THREE from 'three';
import { TileNoise } from './noise.js';

const files = import.meta.glob('../assets/tex/*.webp', { eager: true, query: '?url', import: 'default' });

const urls = new Map(); // set name -> { d, n, r }
for (const [path, url] of Object.entries(files)) {
  const m = path.match(/\/([A-Za-z]+)_([dnr])\.webp$/);
  if (!m) continue;
  if (!urls.has(m[1])) urls.set(m[1], {});
  urls.get(m[1])[m[2]] = url;
}

const sets = new Map();
const allTextures = [];
let anisotropy = 4;

function tex(url, srgb) {
  const t = new THREE.Texture();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    t.image = img;
    t.needsUpdate = true;
  };
  img.src = url;
  t.userData.ready = new Promise((res) => {
    img.addEventListener('load', res, { once: true });
    img.addEventListener('error', res, { once: true });
  });
  allTextures.push(t);
  return t;
}

export function hasPhotoSet(name) {
  return urls.has(name);
}

export function getPhotoSet(name) {
  if (sets.has(name)) return sets.get(name);
  const u = urls.get(name);
  if (!u) return null;
  const set = { map: tex(u.d, true), normalMap: tex(u.n, false), roughnessMap: tex(u.r, false), photo: true };
  sets.set(name, set);
  return set;
}

/** Starts decoding every photo texture; resolves when all are ready (used before building a map). */
export function preloadPhotoTextures() {
  const ps = [];
  for (const name of urls.keys()) {
    const s = getPhotoSet(name);
    ps.push(s.map.userData.ready, s.normalMap.userData.ready, s.roughnessMap.userData.ready);
  }
  return Promise.all(ps);
}

export function setPhotoAnisotropy(n) {
  if (n === anisotropy) return;
  anisotropy = n;
  for (const t of allTextures) {
    t.anisotropy = n;
    if (t.image) t.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------------------------
// Macro variation: two octaves of a large-scale tileable noise modulate albedo brightness and
// tint, and ground materials additionally blend in a second, rotated and rescaled sample of the
// albedo so the photo's repeat pattern disappears at distance.
// ---------------------------------------------------------------------------------------------

let macroTex = null;
function getMacroTexture() {
  if (macroTex) return macroTex;
  const S = 256;
  const N = new TileNoise(9137);
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const a = N.fbm(u, v, 4, 5, 0.55);
      const b = N.fbm(u + 0.37, v + 0.71, 8, 4, 0.5);
      const k = (y * S + x) * 4;
      data[k] = Math.max(0, Math.min(255, a * 255));
      data[k + 1] = Math.max(0, Math.min(255, b * 255));
      data[k + 2] = 0;
      data[k + 3] = 255;
    }
  }
  macroTex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  macroTex.wrapS = macroTex.wrapT = THREE.RepeatWrapping;
  macroTex.magFilter = THREE.LinearFilter;
  macroTex.minFilter = THREE.LinearMipmapLinearFilter;
  macroTex.generateMipmaps = true;
  macroTex.needsUpdate = true;
  return macroTex;
}

/**
 * Patches a MeshStandardMaterial with macro variation. strength: brightness swing (0.2 = ±20 %).
 * detile: also blend a rotated second albedo sample (for big ground surfaces).
 */
export function applyMacroVariation(mat, strength = 0.22, detile = false) {
  const macro = getMacroTexture();
  mat.userData.macro = { strength, detile };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.macroMap = { value: macro };
    shader.uniforms.macroStrength = { value: strength };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D macroMap;
uniform float macroStrength;`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  vec2 macroUv = vMapUv * 0.071;
  vec4 mac = texture2D( macroMap, macroUv );
  float mac2 = texture2D( macroMap, vMapUv * 0.017 + vec2( 0.31, 0.57 ) ).r;
  ${detile ? `vec2 ruv = mat2( 0.8, -0.6, 0.6, 0.8 ) * vMapUv * 0.61 + vec2( 0.13, 0.71 );
  vec4 alt = texture2D( map, ruv );
  sampledDiffuseColor = mix( sampledDiffuseColor, alt, smoothstep( 0.35, 0.65, mac.g ) * 0.75 );` : ''}
  float m = ( mac.r * 0.65 + mac2 * 0.35 ) * 2.0 - 1.0;
  sampledDiffuseColor.rgb *= 1.0 + m * macroStrength;
  sampledDiffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.04, 1.0, 0.95 ), mac.g * macroStrength * 2.0 );
  diffuseColor *= sampledDiffuseColor;
#endif`,
      );
  };
  mat.customProgramCacheKey = () => `macro_${detile ? 1 : 0}`;
  mat.needsUpdate = true;
  return mat;
}
