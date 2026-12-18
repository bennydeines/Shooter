// Material library. World materials carry userData.uvScale (meters per texture tile) used by the
// world-space UV projection in geom.js so texel density stays consistent on every surface.
import * as THREE from 'three';
import { getTextureSet } from './textures.js';
import { applyMacroVariation } from './photoTextures.js';

const lib = new Map();

function cloneTex(t) {
  const c = t.clone();
  c.needsUpdate = true;
  return c;
}

// ground-like photo sets get the stronger de-tiling treatment
const DETILE = new Set(['sand', 'snow', 'grass', 'dirt', 'asphalt', 'rock']);

function std(tex, params = {}, uvScale = 4) {
  const set = tex ? getTextureSet(tex) : null;
  const m = new THREE.MeshStandardMaterial({
    map: set ? set.map : null,
    normalMap: set ? set.normalMap : null,
    roughnessMap: set ? set.roughnessMap : null,
    metalnessMap: set && params.metalness !== undefined && params.useMetalMap ? set.roughnessMap : null,
    emissiveMap: set && set.emissiveMap && params.emissiveFromMap ? set.emissiveMap : null,
    ...stripCustom(params),
  });
  m.userData.uvScale = uvScale;
  if (set && set.photo) applyMacroVariation(m, params.macro ?? 0.2, DETILE.has(tex));
  return m;
}

function stripCustom(p) {
  const o = { ...p };
  delete o.useMetalMap;
  delete o.emissiveFromMap;
  delete o.macro;
  return o;
}

const defs = {
  concrete: () => std('concrete', { color: 0xb8b8b4, roughness: 1, metalness: 0 }, 4),
  concreteDark: () => std('concrete', { color: 0x6e6f72, roughness: 1, metalness: 0 }, 4),
  concreteWarm: () => std('concrete', { color: 0xc9b9a0, roughness: 1, metalness: 0 }, 4),
  metal: () => std('metal', { color: 0x9aa3ad, roughness: 1, metalness: 1, useMetalMap: true }, 3),
  metalDark: () => std('metal', { color: 0x3b4048, roughness: 1, metalness: 1, useMetalMap: true }, 3),
  metalRust: () => std('rust', { color: 0xffffff, roughness: 1, metalness: 1, useMetalMap: true }, 3),
  floorTiles: () => std('floorTiles', { color: 0x9098a8, roughness: 1, metalness: 0.7, normalScale: new THREE.Vector2(1, 1) }, 4),
  sand: () => std('sand', { color: 0xffffff, roughness: 1 }, 6),
  sandstone: () => std('sandstone', { color: 0xffffff, roughness: 1 }, 4),
  sandstoneDark: () => std('sandstone', { color: 0xb09078, roughness: 1 }, 4),
  brick: () => std('brick', { color: 0xffffff, roughness: 1 }, 4),
  brickDark: () => std('brick', { color: 0x6a6070, roughness: 1 }, 4),
  snow: () => { const m = std('snow', { color: 0xffffff, roughness: 1, macro: 0.12 }, 7); m.color.setScalar(1.12); return m; },
  ice: () => std('ice', { color: 0xffffff, roughness: 1, metalness: 0.1, transparent: false }, 5),
  rock: () => std('rock', { color: 0xffffff, roughness: 1 }, 6),
  rockDark: () => std('rock', { color: 0x5a5250, roughness: 1 }, 6),
  rockSand: () => std('rock', { color: 0xe0b080, roughness: 1 }, 7),
  rockRed: () => std('rock', { color: 0xb86a48, roughness: 1 }, 7),
  rockSnow: () => std('rock', { color: 0x8c96a4, roughness: 1 }, 7),
  rockBasalt: () => std('rock', { color: 0x3a3436, roughness: 1 }, 6),
  mossStone: () => std('mossStone', { color: 0xffffff, roughness: 1 }, 5.5),
  wood: () => std('wood', { color: 0xffffff, roughness: 1 }, 2),
  woodDark: () => std('wood', { color: 0x806050, roughness: 1 }, 2),
  asphalt: () => std('asphalt', { color: 0xffffff, roughness: 1, metalness: 0.05 }, 10),
  container: () => std('container', { color: 0xffffff, roughness: 1, metalness: 1, useMetalMap: true }, 3),
  containerRed: () => std('container', { color: 0xa83a2c, roughness: 1, metalness: 0.6, useMetalMap: true }, 3),
  containerBlue: () => std('container', { color: 0x2f5f9a, roughness: 1, metalness: 0.6, useMetalMap: true }, 3),
  containerGreen: () => std('container', { color: 0x3f7a4a, roughness: 1, metalness: 0.6, useMetalMap: true }, 3),
  containerOrange: () => std('container', { color: 0xd0702a, roughness: 1, metalness: 0.6, useMetalMap: true }, 3),
  hazard: () => std('hazard', { color: 0xffffff, roughness: 1, metalness: 1, useMetalMap: true }, 1.5),
  lava: () => {
    const m = std('lava', { color: 0xffffff, roughness: 1, emissive: 0xff5a10, emissiveIntensity: 3.2, emissiveFromMap: true }, 8);
    m.userData.animated = 'lava';
    return m;
  },
  grass: () => std('grass', { color: 0xffffff, roughness: 1 }, 5),
  dirt: () => std('dirt', { color: 0xffffff, roughness: 1 }, 5),
  plaster: () => std('plaster', { color: 0xe8e2d8, roughness: 1 }, 4),
  plasterBlue: () => std('plaster', { color: 0x5d7da0, roughness: 1 }, 4),
  sciWall: () => std('sciWall', { color: 0xc8d0dc, roughness: 1, metalness: 1, useMetalMap: true, emissive: 0x40d8ff, emissiveIntensity: 2.5, emissiveFromMap: true }, 4),
  sciWallOrange: () => std('sciWall', { color: 0x9da2a8, roughness: 1, metalness: 1, useMetalMap: true, emissive: 0xff8a20, emissiveIntensity: 2.5, emissiveFromMap: true }, 4),
  sciWallPink: () => std('sciWall', { color: 0x8a8f9e, roughness: 1, metalness: 1, useMetalMap: true, emissive: 0xff2fa8, emissiveIntensity: 2.5, emissiveFromMap: true }, 4),
  glass: () => {
    const m = new THREE.MeshPhysicalMaterial({ color: 0x9fc8e8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.25, envMapIntensity: 2, depthWrite: false });
    m.userData.uvScale = 4;
    return m;
  },
  water: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0x1d4a55, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.82, normalMap: cloneTex(getTextureSet('ice').normalMap), normalScale: new THREE.Vector2(0.3, 0.3) });
    m.userData.uvScale = 6;
    m.userData.animated = 'water';
    return m;
  },
  rubber: () => std('rubber', { color: 0xffffff, roughness: 1 }, 1),
  black: () => std(null, { color: 0x111216, roughness: 0.6, metalness: 0.3 }, 4),
  white: () => std(null, { color: 0xdedede, roughness: 0.5, metalness: 0.0 }, 4),
  leaves: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0x3d6b2a, roughness: 0.8, metalness: 0, side: THREE.DoubleSide, flatShading: true });
    m.userData.uvScale = 4;
    return m;
  },
  leavesPalm: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0x5a7d2c, roughness: 0.75, side: THREE.DoubleSide, flatShading: true });
    m.userData.uvScale = 4;
    return m;
  },
  bark: () => std('bark', { color: 0xffffff, roughness: 1 }, 1.5),
  cloth: (color = 0xb03030) => std('fabric', { color, roughness: 1, side: THREE.DoubleSide }, 2),
};

// Emissive neon materials are shared per color.
export function neon(color, intensity = 4) {
  const key = 'neon_' + color + '_' + intensity;
  if (lib.has(key)) return lib.get(key);
  const m = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity, roughness: 0.4 });
  m.userData.uvScale = 4;
  m.userData.noShadow = true;
  lib.set(key, m);
  return m;
}

export function cloth(color) {
  const key = 'cloth_' + color;
  if (lib.has(key)) return lib.get(key);
  const m = defs.cloth(color);
  lib.set(key, m);
  return m;
}

export function solid(color, roughness = 0.6, metalness = 0.1) {
  const key = 'solid_' + color + '_' + roughness + '_' + metalness;
  if (lib.has(key)) return lib.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
  m.userData.uvScale = 4;
  lib.set(key, m);
  return m;
}

export function getMaterial(name) {
  if (typeof name !== 'string') return name;
  if (lib.has(name)) return lib.get(name);
  const f = defs[name];
  if (!f) throw new Error('Unknown material ' + name);
  const m = f();
  m.name = name;
  lib.set(name, m);
  return m;
}

export function updateAnimatedMaterials(time) {
  for (const m of lib.values()) {
    const a = m.userData.animated;
    if (!a) continue;
    if (a === 'lava' && m.emissiveMap) {
      m.emissiveIntensity = 2.6 + Math.sin(time * 1.7) * 0.5 + Math.sin(time * 4.3) * 0.25;
      m.map.offset.set(time * 0.006, time * 0.004);
      m.emissiveMap.offset.copy(m.map.offset);
      m.normalMap.offset.copy(m.map.offset);
      m.roughnessMap.offset.copy(m.map.offset);
    } else if (a === 'water' && m.normalMap) {
      m.normalMap.offset.set(time * 0.02, time * 0.013);
    }
  }
}
