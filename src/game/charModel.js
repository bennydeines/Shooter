// Procedural armored operator model: curved armor shells, tapered limbs, merged into one skinned
// mesh per material (5 draw calls per character), with 2-bone arm IK, locomotion and death fall.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getTextureSet } from '../core/textures.js';

const matCache = new Map();
export function skinMaterials(skin, teamColor = null) {
  const accent = teamColor ?? skin.accent;
  const key = `${skin.name}_${skin.primary}_${accent}`;
  if (matCache.has(key)) return matCache.get(key);
  const armorT = getTextureSet('armor');
  const fabT = getTextureSet('fabric');
  const m = {
    armor: new THREE.MeshStandardMaterial({
      color: skin.primary, map: armorT.map, normalMap: armorT.normalMap, roughnessMap: armorT.roughnessMap,
      metalness: skin.metal, roughness: skin.rough * 2.0, envMapIntensity: 1.2, side: THREE.DoubleSide,
    }),
    suit: new THREE.MeshStandardMaterial({ color: skin.secondary, map: fabT.map, normalMap: fabT.normalMap, roughness: 0.9, metalness: 0.05 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.55, metalness: 0.6, side: THREE.DoubleSide }),
    accent: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: accent, emissiveIntensity: 3.2, roughness: 0.3 }),
    visor: new THREE.MeshStandardMaterial({ color: 0x050608, emissive: accent, emissiveIntensity: 1.15, metalness: 1, roughness: 0.08, envMapIntensity: 2, side: THREE.DoubleSide }),
  };
  m.armor.normalScale.set(0.6, 0.6);
  if (skin.prism) {
    m.accent.userData.prism = true;
    m.visor.userData.prism = true;
    m.armor.userData.prismArmor = true;
  }
  matCache.set(key, m);
  return m;
}

export function updateSkinMaterials(t) {
  for (const m of matCache.values()) {
    if (m.accent.userData.prism) {
      m.accent.emissive.setHSL((t * 0.12) % 1, 1, 0.5);
      m.visor.emissive.setHSL((t * 0.12 + 0.3) % 1, 1, 0.45);
      m.armor.color.setHSL((t * 0.05) % 1, 0.35, 0.22);
    }
  }
}

let cloakMat = null;
function getCloakMat() {
  if (!cloakMat) {
    cloakMat = new THREE.MeshStandardMaterial({ color: 0x0a0c10, metalness: 1, roughness: 0.02, transparent: true, opacity: 0.12, envMapIntensity: 3, depthWrite: false });
  }
  return cloakMat;
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qi = new THREE.Quaternion();
const DOWN = new THREE.Vector3(0, -1, 0);
const _m = new THREE.Matrix4();
const _pm = new THREE.Matrix4();
const _e = new THREE.Euler();

// ---------------------------------------------------------------------------------------------
// Shape helpers (all return fresh indexed BufferGeometries; caller applies transforms)
// ---------------------------------------------------------------------------------------------

// When a character's merged meshes are already cached, _build only needs to create the bones:
// shape helpers then return a shared placeholder instead of generating geometry.
let DRY = false;
const DUMMY = new THREE.BufferGeometry();
// merged per-material geometries per character id (geometry depends only on the character build)
const GEO_CACHE = new Map();
// level of detail for in-game characters: 'high' or 'low' (fewer segments, plain boxes)
let DETAIL = 'high';
let SEGM = 1;
const sg = (n, min = 4) => Math.max(min, Math.round(n * SEGM));

// distance LOD: with 'high' detail each model also gets the low meshes (same skeleton); far away
// characters show the low set, and the low set alone always draws the shadow (shadow-only layer)
export const SHADOW_ONLY_LAYER = 30;
let LOD = true;
const LOD_FAR = 16; // metres from the nearest view camera beyond which the low meshes are shown

/** Chooses the mesh detail for characters created from now on (low for weak GPUs / 3-4 player split). */
export function setCharacterDetail(level) {
  DETAIL = level === 'low' ? 'low' : 'high';
}

export function setCharacterLOD(on) {
  LOD = !!on;
}

/** Tapered, slightly muscular limb hanging from y=0 down to y=-len. */
function limb(rTop, rBot, len, seg = 14, bulge = 0.1) {
  if (DRY) return DUMMY;
  const pts = [];
  const capT = rTop * 0.9;
  const capB = rBot * 0.9;
  const n = 10;
  pts.push(new THREE.Vector2(0.0001, -len - capB * 0.4));
  for (let i = 1; i <= 4; i++) {
    const a = (i / 4) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.sin(a) * rBot, -len - Math.cos(a) * capB * 0.4));
  }
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const r = THREE.MathUtils.lerp(rBot, rTop, t) * (1 + Math.sin(t * Math.PI) * bulge);
    pts.push(new THREE.Vector2(r, -len + t * len));
  }
  for (let i = 0; i <= 4; i++) {
    const a = (Math.PI / 2) * (1 - i / 4);
    pts.push(new THREE.Vector2(Math.max(0.0001, Math.sin(a) * rTop), Math.cos(a) * capT * 0.4));
  }
  return new THREE.LatheGeometry(pts, sg(seg, 6));
}

/** Partial ellipsoid shell (armor plates, visors, pauldrons). */
function shell(rx, ry, rz, phiStart, phiLen, thetaStart, thetaLen, ws = 20, hs = 10) {
  if (DRY) return DUMMY;
  const g = new THREE.SphereGeometry(1, sg(ws, 6), sg(hs, 3), phiStart, phiLen, thetaStart, thetaLen);
  g.scale(rx, ry, rz);
  return g;
}

function ell(rx, ry, rz, ws = 18, hs = 12) {
  return shell(rx, ry, rz, 0, Math.PI * 2, 0, Math.PI, ws, hs);
}

/** Open cylinder segment (curved plate). theta measured from +Z; front of the body is -Z (theta=PI). */
function arc(rTop, rBot, h, center, width, seg = 12) {
  if (DRY) return DUMMY;
  return new THREE.CylinderGeometry(rTop, rBot, h, sg(seg, 3), 1, true, center - width / 2, width);
}

function rb(w, h, d, r = 0.02, seg = 1) {
  if (DRY) return DUMMY;
  if (SEGM < 1) return new THREE.BoxGeometry(w, h, d);
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.2, h / 2.2, d / 2.2));
}

function cy(rt, rbt, h, seg = 12) {
  if (DRY) return DUMMY;
  return new THREE.CylinderGeometry(rt, rbt, h, sg(seg, 5));
}

function tor(R, r, seg = 24, rs = 6) {
  if (DRY) return DUMMY;
  return new THREE.TorusGeometry(R, r, sg(rs, 3), sg(seg, 8));
}

const FRONT = Math.PI;

/** Merged per-material skinned geometry for a character at a detail level (built once, then cached). */
function bakeCharacterGeometry(charDef, detail) {
  const key = charDef.id + '_' + detail;
  let set = GEO_CACHE.get(key);
  if (set) return set;
  const t = Object.create(CharacterModel.prototype);
  t.def = charDef;
  t.bulk = charDef.build.bulk;
  t.root = new THREE.Group();
  t.bones = [];
  t.parts = [];
  DRY = false;
  SEGM = detail === 'low' ? 0.5 : 1;
  try {
    t._build(charDef.build);
  } finally {
    SEGM = 1;
  }
  t.root.updateMatrixWorld(true);
  set = t._mergeParts();
  GEO_CACHE.set(key, set);
  return set;
}

export class CharacterModel {
  constructor(charDef, skin, teamColor = null, scale = 1) {
    this.def = charDef;
    const B = charDef.build;
    this.bulk = B.bulk;
    this.mats = skinMaterials(skin, teamColor);
    this.root = new THREE.Group();
    this.root.name = 'char_' + charDef.id;
    this.scale = scale * B.height;
    this.root.scale.setScalar(this.scale);
    this.meshes = [];
    this.walkPhase = 0;
    this.deathT = -1;
    this.bones = [];
    this.parts = [];
    this.detail = DETAIL;
    this.lodLevel = 0;
    // geometry lives in GEO_CACHE (baked once per character and detail); here only the bones are built
    DRY = true;
    try {
      this._build(B);
    } finally {
      DRY = false;
    }
    this._finalize();
    this.weapon = null;
  }

  _bone(parent, x = 0, y = 0, z = 0) {
    const b = new THREE.Bone();
    b.position.set(x, y, z);
    if (parent) parent.add(b);
    this.bones.push(b);
    return b;
  }

  /** Queue a rigid part attached to a bone (local transform). */
  _p(geo, mat, bone, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    if (DRY) {
      if (geo !== DUMMY) geo.dispose();
      return;
    }
    _e.set(rx, ry, rz, 'XYZ');
    _q.setFromEuler(_e);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.clone(), new THREE.Vector3(sx, sy, sz));
    this.parts.push({ geo, mat, bone, m });
  }

  _finalize() {
    // bind pose world matrices relative to the root
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);
    this.meshes = this._skinned(bakeCharacterGeometry(this.def, this.detail), true);
    this.lowMeshes = null;
    if (this.detail === 'high' && LOD) {
      // low set: shadow-only until the character is far enough to show it instead of the high set
      this.lowMeshes = this._skinned(bakeCharacterGeometry(this.def, 'low'), true);
      for (const m of this.meshes) m.castShadow = false;
      for (const m of this.lowMeshes) {
        m.layers.set(SHADOW_ONLY_LAYER);
        m.userData.lod = true;
      }
    }
    this.parts = null;
  }

  _skinned(set, shadow) {
    const out = [];
    for (const [mat, geo] of set) {
      const mesh = new THREE.SkinnedMesh(geo, this.mats[mat]);
      mesh.castShadow = shadow && mat !== 'accent';
      mesh.receiveShadow = true;
      mesh.userData.matKey = mat;
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6);
      this.root.add(mesh);
      mesh.bind(this.skeleton); // bind matrix = root's bind-time world matrix
      out.push(mesh);
    }
    return out;
  }

  /** Distance LOD: 0 = high meshes visible, 1 = low meshes visible. dist = to nearest view camera. */
  updateLOD(dist) {
    if (!this.lowMeshes) return;
    const lvl = this.lodLevel ? (dist < LOD_FAR - 2 ? 0 : 1) : dist > LOD_FAR ? 1 : 0;
    if (lvl === this.lodLevel) return;
    this.lodLevel = lvl;
    const mask = this.root.layers.mask;
    for (const m of this.meshes) m.visible = lvl === 0;
    for (const m of this.lowMeshes) {
      if (lvl === 1) m.layers.mask = mask;
      else m.layers.set(SHADOW_ONLY_LAYER);
    }
  }

  /** Bakes all queued parts into one rigidly skinned geometry per material. */
  _mergeParts() {
    const rootInv = new THREE.Matrix4().copy(this.root.matrixWorld).invert();
    const groups = new Map();
    for (const p of this.parts) {
      // RoundedBoxGeometry is non-indexed, everything else indexed: merge as non-indexed
      let g = p.geo;
      if (g.index) {
        g = p.geo.toNonIndexed();
        p.geo.dispose();
      }
      _pm.multiplyMatrices(rootInv, p.bone.matrixWorld).multiply(p.m);
      g.applyMatrix4(_pm);
      for (const key of Object.keys(g.attributes)) if (key !== 'position' && key !== 'normal' && key !== 'uv') g.deleteAttribute(key);
      const n = g.attributes.position.count;
      const bi = this.bones.indexOf(p.bone);
      const si = new Uint16Array(n * 4);
      const sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        si[i * 4] = bi;
        sw[i * 4] = 1;
      }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      if (!groups.has(p.mat)) groups.set(p.mat, []);
      groups.get(p.mat).push(g);
    }
    const out = [];
    for (const [mat, geos] of groups) {
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      merged.userData.shared = true; // shared by every instance of this character: never dispose
      out.push([mat, merged]);
    }
    return out;
  }

  _build(B) {
    const k = this.bulk;
    const pads = B.pads;
    const P = this._p.bind(this);
    const body = this._bone(null);
    this.root.add(body);
    this.body = body;
    const hips = this._bone(body, 0, 0.95, 0);
    this.hips = hips;

    // ---- pelvis & belt
    P(ell(0.165 * k, 0.12, 0.12 * k), 'suit', hips, 0, -0.03, 0);
    P(tor(0.16, 0.028, 28, 6), 'dark', hips, 0, 0.05, 0, Math.PI / 2, 0, 0, k, 0.78 * k, 1);
    P(rb(0.11 * k, 0.07, 0.035, 0.012), 'armor', hips, 0, 0.05, -0.128 * k);
    P(rb(0.05, 0.014, 0.01, 0.004), 'accent', hips, 0, 0.05, -0.148 * k);
    P(rb(0.1 * k, 0.12, 0.035, 0.015), 'armor', hips, 0, -0.06, -0.11 * k, -0.12, 0, 0);
    for (const s of [-1, 1]) {
      P(rb(0.075, 0.085, 0.06, 0.015), 'dark', hips, s * 0.17 * k, 0.0, 0.035);
      P(rb(0.1, 0.15, 0.025, 0.012), 'armor', hips, s * 0.155 * k, -0.07, -0.05 * k, 0.05, s * 0.5, s * 0.22);
    }
    P(rb(0.2 * k, 0.09, 0.05, 0.015), 'dark', hips, 0, 0.0, 0.12 * k);

    // ---- legs
    this.legs = [];
    for (const side of [-1, 1]) {
      const hip = this._bone(hips, side * 0.105 * k, -0.04, 0);
      P(limb(0.088 * k, 0.064 * k, 0.42, 14, 0.12), 'suit', hip, 0, 0, 0);
      P(arc(0.097 * k, 0.082 * k, 0.24, FRONT - side * 0.45, 2.0), 'armor', hip, 0, -0.17, 0);
      P(rb(0.012, 0.16, 0.006, 0.003), 'accent', hip, side * 0.05 * k, -0.17, -0.083 * k, 0, side * -0.5, 0);
      if (side > 0) {
        P(rb(0.05, 0.16, 0.09, 0.015), 'dark', hip, 0.1 * k, -0.16, 0.01);
        P(rb(0.03, 0.1, 0.06, 0.01), 'armor', hip, 0.125 * k, -0.16, 0.0);
      } else {
        P(rb(0.04, 0.1, 0.08, 0.012), 'dark', hip, -0.095 * k, -0.2, 0.0);
      }
      const knee = this._bone(hip, 0, -0.43, 0);
      P(ell(0.06 * k, 0.06, 0.06 * k), 'dark', knee, 0, 0, 0);
      P(shell(0.078 * k, 0.085, 0.062, Math.PI, Math.PI, 0.1, Math.PI * 0.85, 14, 8), 'armor', knee, 0, 0.0, -0.032);
      P(rb(0.04, 0.012, 0.01, 0.004), 'accent', knee, 0, 0.0, -0.096);
      P(limb(0.07 * k, 0.05 * k, 0.4, 14, 0.14), 'suit', knee, 0, 0, 0);
      P(arc(0.077 * k, 0.061 * k, 0.3, FRONT, 2.1), 'armor', knee, 0, -0.21, 0);
      P(rb(0.014, 0.2, 0.006, 0.003), 'accent', knee, 0, -0.2, -0.074 * k);
      const ankle = this._bone(knee, 0, -0.43, 0);
      P(cy(0.062, 0.068, 0.09, 12), 'dark', ankle, 0, 0.02, 0.0);
      P(rb(0.12 * k, 0.1, 0.25, 0.04, 2), 'dark', ankle, 0, -0.035, -0.045);
      P(rb(0.128 * k, 0.026, 0.268, 0.01), 'dark', ankle, 0, -0.082, -0.047);
      P(rb(0.11 * k, 0.05, 0.11, 0.02), 'armor', ankle, 0, 0.008, -0.11, 0.35, 0, 0);
      P(rb(0.1 * k, 0.008, 0.008, 0.003), 'accent', ankle, 0, -0.068, -0.178);
      this.legs.push({ hip, knee, ankle, side });
    }

    // ---- torso
    const spine = this._bone(hips, 0, 0.08, 0);
    this.spine = spine;
    const prof = [[0.0001, -0.02], [0.12, 0.0], [0.135, 0.08], [0.148, 0.16], [0.175, 0.26], [0.198, 0.36], [0.205, 0.44], [0.19, 0.5], [0.15, 0.555], [0.075, 0.595], [0.0001, 0.6]].map(([r, y]) => new THREE.Vector2(r, y));
    P(new THREE.LatheGeometry(prof, sg(22, 8)), 'suit', spine, 0, 0, 0, 0, 0, 0, k, 1, 0.72 * k);
    const heavy = k >= 1.1;
    if (heavy) {
      // heavy armor: curved breastplate, back shell, segmented abdomen
      P(shell(0.23 * k, 0.33, 0.19 * k, Math.PI, Math.PI, Math.PI * 0.24, Math.PI * 0.33, 26, 10), 'armor', spine, 0, 0.36, -0.005);
      P(shell(0.226 * k, 0.32, 0.172 * k, 0, Math.PI, Math.PI * 0.26, Math.PI * 0.36, 22, 8), 'armor', spine, 0, 0.36, 0.0);
      P(rb(0.05 * k, 0.16, 0.03, 0.012), 'dark', spine, 0, 0.44, -0.182 * k);
      P(cy(0.026, 0.026, 0.012, 6), 'accent', spine, 0, 0.47, -0.198 * k, Math.PI / 2, 0, 0);
      for (const s of [-1, 1]) P(rb(0.1, 0.012, 0.008, 0.004), 'accent', spine, s * 0.1 * k, 0.335, -0.172 * k, 0, s * -0.42, s * 0.3);
      for (let i = 0; i < 3; i++) {
        P(arc(0.15 + i * 0.008, 0.146 + i * 0.008, 0.055, FRONT, 1.9, 12), i % 2 ? 'dark' : 'armor', spine, 0, 0.07 + i * 0.065, 0, 0, 0, 0, k, 1, 0.84 * k);
      }
    } else {
      // plate carrier over the combat suit
      const fz = 0.148 * k;
      P(rb(0.31 * k, 0.27, 0.05, 0.022, 2), 'armor', spine, 0, 0.39, -fz, -0.04, 0, 0);
      P(rb(0.3 * k, 0.28, 0.05, 0.022, 2), 'armor', spine, 0, 0.39, fz, 0.04, 0, 0);
      P(rb(0.2 * k, 0.012, 0.008, 0.004), 'accent', spine, 0, 0.505, -fz - 0.028, -0.04, 0, 0);
      for (const s of [-1, 1]) {
        // cummerbund & shoulder straps
        P(arc(0.205, 0.19, 0.17, s > 0 ? Math.PI / 2 : -Math.PI / 2, 1.5, 10), 'dark', spine, 0, 0.33, 0, 0, 0, 0, k, 1, 0.78 * k);
        P(rb(0.07 * k, 0.03, 0.29 * k, 0.012), 'dark', spine, s * 0.105 * k, 0.548, 0, 0, 0, s * 0.18);
      }
      // magazine pouches
      for (let i = -1; i <= 1; i++) {
        P(rb(0.075 * k, 0.1, 0.045, 0.012), 'suit', spine, i * 0.088 * k, 0.315, -fz - 0.045, -0.04, 0, 0);
        P(rb(0.08 * k, 0.03, 0.05, 0.01), 'dark', spine, i * 0.088 * k, 0.37, -fz - 0.046, -0.04, 0, 0);
      }
      // radio + patch
      P(rb(0.05, 0.07, 0.035, 0.01), 'dark', spine, 0.095 * k, 0.455, -fz - 0.04);
      P(rb(0.008, 0.05, 0.008, 0.003), 'accent', spine, 0.095 * k, 0.455, -fz - 0.058);
      P(cy(0.02, 0.02, 0.01, 6), 'accent', spine, -0.09 * k, 0.46, -fz - 0.03, Math.PI / 2, 0, 0);
      // lower torso band
      P(new THREE.CylinderGeometry(0.15, 0.138, 0.1, sg(18, 8), 1, true), 'dark', spine, 0, 0.17, 0, 0, 0, 0, k, 1, 0.76 * k);
    }
    // collar
    P(tor(0.1, 0.035, 22, 6), 'dark', spine, 0, 0.575, 0, Math.PI / 2, 0, 0, k, 0.85 * k, 1);
    this._buildPack(B.pack, spine, k);

    // ---- head
    const neck = this._bone(spine, 0, 0.58, 0);
    this.neck = neck;
    P(cy(0.052, 0.064, 0.12, 12), 'suit', neck, 0, 0.04, 0);
    P(cy(0.056, 0.056, 0.03, 12), 'dark', neck, 0, 0.07, 0);
    const head = this._bone(neck, 0, 0.16, 0);
    this.head = head;
    this._buildHelmet(B.helmet, head);

    // ---- arms
    this.arms = [];
    for (const side of [-1, 1]) {
      const sh = this._bone(spine, side * 0.27 * k, 0.47, 0);
      P(ell(0.07 * k, 0.07, 0.075), 'suit', sh, 0, -0.02, 0);
      const upper = this._bone(sh, 0, 0, 0);
      P(limb(0.066 * k, 0.056 * k, 0.27, 12, 0.14), 'suit', upper, 0, -0.01, 0);
      // pauldron: cap + two lames, follows the upper arm
      const out = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      const lr = (0.075 + 0.025 * pads) * k;
      P(shell(0.1 * k * pads + 0.02, 0.075 * pads, 0.105 * pads + 0.02, 0, Math.PI * 2, 0, Math.PI * 0.5, 16, 6), 'armor', sh, side * 0.03, 0.03, 0, 0, 0, side * -0.32);
      P(rb(0.01, 0.01, 0.11 * pads + 0.03, 0.004), 'accent', sh, side * (0.06 * pads + 0.03), 0.06 + 0.02 * pads, 0, 0, 0, side * -0.55);
      P(arc(lr, lr + 0.004, 0.055, out, 2.5, 12), 'armor', upper, side * 0.018, -0.02, 0, 0, 0, side * -0.12);
      P(arc(lr - 0.006, lr - 0.002, 0.05, out, 2.3, 12), 'dark', upper, side * 0.01, -0.068, 0, 0, 0, side * -0.06);
      P(arc(0.074 * k, 0.067 * k, 0.12, side > 0 ? Math.PI / 2 : -Math.PI / 2, 2.4, 10), 'armor', upper, 0, -0.12, 0);
      const elbow = this._bone(upper, 0, -0.28, 0);
      P(ell(0.054 * k, 0.054, 0.054 * k), 'dark', elbow, 0, 0, 0);
      P(limb(0.058 * k, 0.044 * k, 0.24, 12, 0.18), 'suit', elbow, 0, 0, 0);
      P(limb(0.066 * k, 0.054 * k, 0.15, 12, 0.08), 'armor', elbow, 0, -0.05, 0);
      P(rb(0.01, 0.1, 0.006, 0.003), 'accent', elbow, side * 0.063 * k, -0.12, 0, 0, 0, 0);
      const hand = this._bone(elbow, 0, -0.26, 0);
      P(rb(0.07, 0.085, 0.095, 0.026, 2), 'dark', hand, 0, -0.03, -0.008);
      P(rb(0.066, 0.045, 0.05, 0.016), 'dark', hand, 0, -0.075, -0.03, 0.45, 0, 0);
      P(rb(0.058, 0.02, 0.06, 0.008), 'armor', hand, side * 0.005, -0.02, -0.045);
      this.arms.push({ sh, upper, elbow, hand, side, a: 0.28, b: 0.27 });
    }

    // weapon mount (in spine space), pitches with aim
    const mount = new THREE.Group();
    mount.position.set(0.12 * k, 0.33, -0.12);
    spine.add(mount);
    this.mount = mount;
    const gun = new THREE.Group();
    gun.position.set(0, 0, -0.2);
    mount.add(gun);
    this.gunHolder = gun;
  }

  _buildPack(type, spine, k) {
    const P = this._p.bind(this);
    const z = 0.15 * k;
    switch (type) {
      case 'heavy':
        P(rb(0.42 * k, 0.46, 0.2, 0.06, 2), 'armor', spine, 0, 0.36, z + 0.06);
        P(cy(0.045, 0.055, 0.34, 12), 'dark', spine, -0.15 * k, 0.62, z + 0.1);
        P(cy(0.045, 0.055, 0.34, 12), 'dark', spine, 0.15 * k, 0.62, z + 0.1);
        P(cy(0.05, 0.05, 0.02, 12), 'accent', spine, -0.15 * k, 0.8, z + 0.1);
        P(cy(0.05, 0.05, 0.02, 12), 'accent', spine, 0.15 * k, 0.8, z + 0.1);
        P(rb(0.32 * k, 0.025, 0.02, 0.008), 'accent', spine, 0, 0.26, z + 0.165);
        P(rb(0.3 * k, 0.12, 0.05, 0.02), 'dark', spine, 0, 0.45, z + 0.17);
        break;
      case 'slim':
        P(rb(0.24 * k, 0.32, 0.08, 0.035, 2), 'dark', spine, 0, 0.38, z + 0.0);
        P(rb(0.02, 0.28, 0.02, 0.008), 'accent', spine, 0, 0.38, z + 0.045);
        P(cy(0.012, 0.012, 0.62, 6), 'dark', spine, 0.07, 0.42, z + 0.07, 0, 0, 0.55);
        P(rb(0.03, 0.16, 0.03, 0.01), 'dark', spine, -0.1, 0.69, z + 0.07, 0, 0, 0.55);
        break;
      case 'medic':
        P(rb(0.34 * k, 0.36, 0.16, 0.05, 2), 'armor', spine, 0, 0.36, z + 0.04);
        P(rb(0.16, 0.05, 0.02, 0.01), 'accent', spine, 0, 0.38, z + 0.125);
        P(rb(0.05, 0.16, 0.02, 0.01), 'accent', spine, 0, 0.38, z + 0.125);
        for (const s of [-1, 1]) P(cy(0.035, 0.035, 0.22, 10), 'dark', spine, s * 0.19 * k, 0.33, z + 0.03);
        break;
      case 'tool':
        P(rb(0.36 * k, 0.3, 0.18, 0.04, 2), 'dark', spine, 0, 0.34, z + 0.05);
        P(cy(0.012, 0.012, 0.5, 6), 'dark', spine, 0.14 * k, 0.7, z + 0.07);
        P(ell(0.03, 0.03, 0.03), 'accent', spine, 0.14 * k, 0.96, z + 0.07);
        P(rb(0.12, 0.08, 0.1, 0.02), 'armor', spine, -0.12 * k, 0.55, z + 0.08);
        P(tor(0.05, 0.012, 16, 6), 'armor', spine, 0.02, 0.3, z + 0.15);
        break;
      case 'bombs':
        P(rb(0.36 * k, 0.32, 0.12, 0.035, 2), 'dark', spine, 0, 0.36, z + 0.02);
        for (let i = 0; i < 3; i++) {
          P(cy(0.045, 0.045, 0.3, 12), 'armor', spine, (-0.1 + i * 0.1) * k, 0.38, z + 0.12);
          P(cy(0.047, 0.047, 0.02, 12), 'accent', spine, (-0.1 + i * 0.1) * k, 0.47, z + 0.12);
        }
        break;
      case 'antenna':
        P(rb(0.3 * k, 0.34, 0.14, 0.035, 2), 'dark', spine, 0, 0.36, z + 0.03);
        P(cy(0.008, 0.012, 0.8, 6), 'dark', spine, -0.12 * k, 0.86, z + 0.07);
        P(ell(0.02, 0.02, 0.02), 'accent', spine, -0.12 * k, 1.26, z + 0.07);
        P(rb(0.1, 0.14, 0.04, 0.012), 'armor', spine, 0.08 * k, 0.4, z + 0.11);
        P(cy(0.02, 0.02, 0.12, 8), 'accent', spine, 0.08 * k, 0.4, z + 0.135, Math.PI / 2, 0, 0);
        break;
      case 'coil':
        P(rb(0.32 * k, 0.34, 0.14, 0.045, 2), 'armor', spine, 0, 0.36, z + 0.04);
        for (let i = 0; i < 4; i++) P(tor(0.065 - i * 0.01, 0.012, 18, 6), 'accent', spine, 0, 0.42 + i * 0.06, z + 0.14, Math.PI / 2, 0, 0);
        P(cy(0.022, 0.022, 0.3, 8), 'dark', spine, 0, 0.52, z + 0.14);
        break;
      default:
        P(rb(0.34 * k, 0.36, 0.15, 0.045, 2), 'dark', spine, 0, 0.36, z + 0.03);
        P(rb(0.25 * k, 0.1, 0.05, 0.02), 'armor', spine, 0, 0.44, z + 0.12);
        P(rb(0.18 * k, 0.015, 0.012, 0.005), 'accent', spine, 0, 0.3, z + 0.11);
        P(cy(0.035, 0.035, 0.2, 10), 'dark', spine, 0.16 * k, 0.3, z + 0.06);
    }
  }

  _buildHelmet(type, head) {
    const P = this._p.bind(this);
    // visor band: front arc of an ellipsoid; c = vertical center (theta), h = band height (theta)
    const visor = (rx, ry, rz, width, c, h, y = 0, z = 0) => P(shell(rx, ry, rz, Math.PI * 1.5 - width / 2, width, c - h / 2, h, 22, 6), 'visor', head, 0, y, z);
    switch (type) {
      case 'heavy':
        P(ell(0.155, 0.16, 0.168, 20, 14), 'armor', head, 0, 0.0, 0.005);
        P(shell(0.162, 0.13, 0.172, Math.PI * 0.95, Math.PI * 1.1, Math.PI * 0.55, Math.PI * 0.32, 18, 6), 'dark', head, 0, -0.02, 0);
        visor(0.163, 0.165, 0.176, 1.6, Math.PI * 0.47, 0.22);
        for (const s of [-1, 1]) {
          P(rb(0.05, 0.17, 0.17, 0.025), 'armor', head, s * 0.155, -0.03, 0.01);
          P(rb(0.008, 0.08, 0.012, 0.004), 'accent', head, s * 0.182, -0.03, -0.04);
        }
        P(rb(0.14, 0.05, 0.25, 0.02), 'armor', head, 0, 0.15, 0.01);
        break;
      case 'sleek':
        P(ell(0.135, 0.148, 0.155, 22, 16), 'armor', head, 0, 0.0, 0.005);
        visor(0.142, 0.155, 0.162, 2.2, Math.PI * 0.5, 0.42);
        P(rb(0.02, 0.07, 0.24, 0.01), 'dark', head, 0, 0.13, 0.02);
        P(rb(0.008, 0.02, 0.2, 0.004), 'accent', head, 0, 0.165, 0.02);
        for (const s of [-1, 1]) P(rb(0.01, 0.06, 0.012, 0.004), 'accent', head, s * 0.13, -0.02, -0.08);
        break;
      case 'medic':
        P(ell(0.14, 0.152, 0.155, 20, 14), 'armor', head, 0, 0.005, 0.005);
        visor(0.147, 0.158, 0.163, 2.0, Math.PI * 0.53, 0.5);
        for (const s of [-1, 1]) {
          P(cy(0.045, 0.045, 0.03, 14), 'dark', head, s * 0.14, -0.01, 0.0, 0, 0, Math.PI / 2);
          P(rb(0.006, 0.04, 0.012, 0.003), 'accent', head, s * 0.158, -0.01, 0.0);
          P(rb(0.006, 0.012, 0.04, 0.003), 'accent', head, s * 0.158, -0.01, 0.0);
        }
        break;
      case 'goggles':
        P(ell(0.13, 0.14, 0.145, 18, 14), 'suit', head, 0, -0.01, 0);
        P(shell(0.145, 0.15, 0.158, 0, Math.PI * 2, 0, Math.PI * 0.42, 20, 8), 'armor', head, 0, 0.005, 0.005);
        P(rb(0.27, 0.035, 0.03, 0.012), 'dark', head, 0, 0.02, -0.11);
        for (const s of [-1, 1]) {
          P(cy(0.042, 0.046, 0.05, 16), 'dark', head, s * 0.055, 0.02, -0.13, Math.PI / 2, 0, 0);
          P(cy(0.036, 0.036, 0.01, 16), 'visor', head, s * 0.055, 0.02, -0.158, Math.PI / 2, 0, 0);
        }
        P(shell(0.12, 0.1, 0.13, Math.PI * 1.15, Math.PI * 0.7, Math.PI * 0.58, Math.PI * 0.3, 14, 6), 'dark', head, 0, -0.02, -0.01);
        break;
      case 'gasmask':
        P(ell(0.138, 0.148, 0.152, 20, 14), 'armor', head, 0, 0.01, 0.005);
        visor(0.145, 0.155, 0.16, 1.5, Math.PI * 0.43, 0.22, 0.01);
        P(shell(0.13, 0.12, 0.15, Math.PI * 1.1, Math.PI * 0.8, Math.PI * 0.55, Math.PI * 0.35, 16, 6), 'dark', head, 0, -0.03, -0.01);
        for (const s of [-1, 1]) {
          P(cy(0.035, 0.042, 0.08, 14), 'dark', head, s * 0.085, -0.1, -0.15, Math.PI / 2.4, 0, s * -0.45);
          P(cy(0.037, 0.037, 0.014, 14), 'accent', head, s * 0.1, -0.115, -0.185, Math.PI / 2.4, 0, s * -0.45);
        }
        P(cy(0.03, 0.03, 0.05, 10), 'dark', head, 0, -0.11, -0.15, Math.PI / 2, 0, 0);
        break;
      case 'hood':
        P(ell(0.128, 0.138, 0.142, 18, 12), 'dark', head, 0, 0, 0);
        P(shell(0.17, 0.2, 0.18, 0, Math.PI * 2, 0, Math.PI * 0.62, 20, 10), 'suit', head, 0, 0.02, 0.025, -0.15, 0, 0);
        P(shell(0.14, 0.13, 0.15, Math.PI * 1.1, Math.PI * 0.8, Math.PI * 0.52, Math.PI * 0.38, 14, 6), 'armor', head, 0, -0.02, -0.005);
        P(rb(0.13, 0.012, 0.01, 0.004), 'visor', head, 0, 0.01, -0.142);
        P(cy(0.022, 0.026, 0.06, 10), 'accent', head, 0.075, 0.01, -0.14, Math.PI / 2, 0, 0);
        break;
      case 'crest':
        P(ell(0.14, 0.15, 0.158, 20, 14), 'armor', head, 0, 0, 0.005);
        visor(0.148, 0.157, 0.166, 1.9, Math.PI * 0.5, 0.26);
        P(shell(0.145, 0.12, 0.16, Math.PI * 1.1, Math.PI * 0.8, Math.PI * 0.6, Math.PI * 0.3, 16, 6), 'dark', head, 0, -0.02, -0.005);
        P(rb(0.03, 0.12, 0.3, 0.012), 'dark', head, 0, 0.13, 0.02);
        P(rb(0.012, 0.13, 0.28, 0.005), 'accent', head, 0, 0.16, 0.02);
        break;
      default: // visor
        P(ell(0.138, 0.15, 0.158, 22, 16), 'armor', head, 0, 0, 0.005);
        visor(0.146, 0.157, 0.166, 2.1, Math.PI * 0.5, 0.42);
        P(shell(0.15, 0.16, 0.168, Math.PI * 1.5 - 1.15, 2.3, Math.PI * 0.4, 0.1, 22, 2), 'dark', head, 0, 0, 0);
        P(shell(0.143, 0.12, 0.162, Math.PI * 1.15, Math.PI * 0.7, Math.PI * 0.62, Math.PI * 0.28, 16, 6), 'dark', head, 0, -0.02, -0.005);
        P(cy(0.045, 0.045, 0.04, 14), 'dark', head, 0.14, -0.01, 0.01, 0, 0, Math.PI / 2);
        P(cy(0.046, 0.046, 0.008, 14), 'accent', head, 0.162, -0.01, 0.01, 0, 0, Math.PI / 2);
        P(cy(0.006, 0.008, 0.2, 6), 'dark', head, 0.15, 0.12, 0.05);
        P(ell(0.01, 0.01, 0.01), 'accent', head, 0.15, 0.22, 0.05);
    }
  }

  setWeapon(model) {
    if (this.weapon) this.gunHolder.remove(this.weapon);
    this.weapon = model;
    if (model) {
      this.gunHolder.add(model);
      model.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.layers.mask = this.root.layers.mask;
        }
      });
    }
  }

  setLayer(layer) {
    this.root.traverse((o) => {
      if (o.userData.lod && this.lodLevel === 0) o.layers.set(SHADOW_ONLY_LAYER);
      else o.layers.set(layer);
    });
  }

  setCloak(on) {
    if (this.cloaked === on) return;
    this.cloaked = on;
    const cm = getCloakMat();
    const shadowSet = this.lowMeshes || this.meshes;
    for (const m of this.meshes) m.material = on ? cm : this.mats[m.userData.matKey];
    if (this.lowMeshes) for (const m of this.lowMeshes) m.material = on ? cm : this.mats[m.userData.matKey];
    for (const m of shadowSet) m.castShadow = !on && m.userData.matKey !== 'accent';
    if (this.weapon) this.weapon.visible = !on;
  }

  setVisible(v) {
    this.root.visible = v;
  }

  /** Two-bone IK: positions arm so the hand reaches target (in spine space). */
  _ik(arm, target, poleX) {
    const S = _v1.copy(arm.sh.position);
    const toT = _v2.copy(target).sub(S);
    let d = toT.length();
    const a = arm.a;
    const b = arm.b;
    d = Math.min(Math.max(d, 0.08), a + b - 0.005);
    toT.normalize();
    const cosA = (a * a + d * d - b * b) / (2 * a * d);
    const A = Math.acos(Math.min(1, Math.max(-1, cosA)));
    // pole: down and outward
    const pole = _v3.set(poleX, -1, 0.25);
    pole.sub(toT.clone().multiplyScalar(pole.dot(toT))).normalize();
    const elbowDir = toT.clone().multiplyScalar(Math.cos(A)).add(pole.multiplyScalar(Math.sin(A))).normalize();
    // shoulder group stays unrotated; upper arm rotates so -Y points to elbow
    arm.upper.quaternion.setFromUnitVectors(DOWN, elbowDir);
    const E = elbowDir.clone().multiplyScalar(a).add(S);
    const toHand = target.clone().sub(E).normalize();
    _qi.copy(arm.upper.quaternion).invert();
    toHand.applyQuaternion(_qi);
    arm.elbow.quaternion.setFromUnitVectors(DOWN, toHand);
  }

  /**
   * Animate. state: { speed (m/s), moveAngle (rad rel. to facing), onGround, crouch (0..1), pitch,
   *   sprint, firing kick (0..1), reload (0..1 or -1), melee (0..1 or -1), dt, landing }
   */
  animate(s, dt) {
    if (this.deathT >= 0) {
      this._animateDeath(dt);
      return;
    }
    const k = this.bulk;
    const speed = s.speed;
    const moving = speed > 0.4 && s.onGround;
    const cadence = s.sprint ? 1.65 : 1.25;
    this.walkPhase += dt * speed * cadence * (s.crouch > 0.5 ? 1.3 : 1);
    const ph = this.walkPhase;
    const amp = moving ? Math.min(1, speed / 6) : 0;
    this._amp = THREE.MathUtils.lerp(this._amp || 0, amp, Math.min(1, dt * 10));
    const A = this._amp;
    const back = Math.cos(s.moveAngle) < -0.3 ? -1 : 1;
    const side = Math.sin(s.moveAngle);
    const crouch = s.crouch;
    // hips
    const bob = Math.abs(Math.sin(ph)) * 0.05 * A;
    this.hips.position.y = 0.95 - crouch * 0.38 + bob - (s.onGround ? 0 : -0.02);
    this.hips.rotation.y = side * 0.35 * A * back;
    this.body.rotation.z = Math.sin(ph) * 0.03 * A;
    // legs
    for (const L of this.legs) {
      const p = ph + (L.side > 0 ? Math.PI : 0);
      let thigh = Math.sin(p) * 0.75 * A * back;
      let knee = Math.max(0, -Math.cos(p)) * 1.1 * A + 0.05;
      if (!s.onGround) {
        thigh = -0.6 + (L.side > 0 ? 0.2 : -0.1);
        knee = 1.1;
      }
      // crouch
      thigh -= crouch * 1.0;
      knee += crouch * 1.75;
      L.hip.rotation.set(thigh, 0, L.side * 0.04 + side * 0.1 * A * (L.side > 0 ? 1 : -1) * 0);
      L.knee.rotation.x = knee;
      L.ankle.rotation.x = -(thigh + knee) * 0.75;
    }
    // spine: lean forward slightly when sprinting, partial pitch
    const pitch = s.pitch;
    const sprintLean = s.sprint ? 0.25 : 0.06;
    this.spine.rotation.x = -crouch * 0.25 * 0 + sprintLean * A + pitch * 0.3;
    this.spine.rotation.y = -this.hips.rotation.y;
    this.neck.rotation.x = pitch * 0.55 - this.spine.rotation.x * 0.5;
    // weapon mount: aim pitch + recoil + sprint lowering
    const sprintDown = s.sprint && A > 0.3 ? 1 : 0;
    this._sd = THREE.MathUtils.lerp(this._sd || 0, sprintDown, Math.min(1, dt * 8));
    let mx = pitch * 0.72 - this._sd * 0.6;
    let my = this._sd * 0.6;
    let mz = 0;
    const kick = s.kick || 0;
    this.mount.position.set(0.12 * k - this._sd * 0.06, 0.33 - this._sd * 0.08, -0.12 + kick * 0.05);
    if (s.reload >= 0) {
      mx += Math.sin(s.reload * Math.PI) * -0.5;
      mz += Math.sin(s.reload * Math.PI) * 0.6;
    }
    if (s.melee >= 0) {
      const m = s.melee;
      const sw = m < 0.3 ? -m / 0.3 : -1 + ((m - 0.3) / 0.7) * 2.2;
      my += sw * 1.1;
      mx += 0.2 + Math.sin(m * Math.PI) * 0.4;
      mz += Math.sin(m * Math.PI) * 0.8;
    }
    this.mount.rotation.set(mx + kick * 0.15, my, mz, 'YXZ');
    this.mount.updateMatrix();
    // hands IK onto weapon
    const w = this.weapon;
    this.gunHolder.updateMatrix();
    _m.multiplyMatrices(this.mount.matrix, this.gunHolder.matrix);
    const rTarget = new THREE.Vector3(0, -0.02, 0.02).applyMatrix4(_m);
    this._ik(this.arms[1], rTarget, 0.8);
    const fg = w && w.userData.foregrip;
    if (fg && s.reload < 0) {
      const lTarget = fg.clone().applyMatrix4(_m);
      this._ik(this.arms[0], lTarget, -0.8);
    } else {
      // relaxed / reloading left arm
      const rel = s.reload >= 0 ? new THREE.Vector3(-0.05, 0.15, -0.25) : new THREE.Vector3(-0.32 * k, -0.05, -0.08 + Math.sin(ph) * 0.12 * A);
      this._ik(this.arms[0], rel, -0.6);
    }
  }

  /** Start death fall. dir: world-space horizontal direction of the killing hit. */
  die(dirX = 0, dirZ = 1, explosive = false) {
    this.deathT = 0;
    const local = new THREE.Vector3(dirX, 0, dirZ).applyAxisAngle(new THREE.Vector3(0, 1, 0), -this.root.rotation.y);
    this._fallX = Math.atan2(-local.z, 1) > 0 ? 1 : 1;
    this._fallDir = local.z < 0 ? -1 : 1; // fall forward/backward relative to body
    this._fallSide = Math.sign(local.x) * Math.min(1, Math.abs(local.x));
    this._explosive = explosive;
    this._spin = explosive ? (Math.random() - 0.5) * 4 : 0;
  }

  _animateDeath(dt) {
    this.deathT += dt;
    const t = Math.min(1, this.deathT / 0.55);
    const e = t * t * (3 - 2 * t);
    const fall = (Math.PI / 2) * 0.96;
    this.body.rotation.x = this._fallDir * -fall * e * -1;
    this.body.rotation.z = this._fallSide * 0.4 * e;
    this.body.position.y = 0.0 + Math.sin(e * Math.PI) * (this._explosive ? 0.5 : 0.08) - e * 0.72 * 0;
    this.hips.position.y = THREE.MathUtils.lerp(this.hips.position.y, 0.55, Math.min(1, dt * 6));
    if (this._explosive) this.root.rotation.y += this._spin * dt * (1 - t);
    for (const L of this.legs) {
      L.hip.rotation.x = THREE.MathUtils.lerp(L.hip.rotation.x, -0.3 * L.side, dt * 4);
      L.knee.rotation.x = THREE.MathUtils.lerp(L.knee.rotation.x, 0.4, dt * 4);
    }
    for (const a of this.arms) {
      a.upper.quaternion.slerp(_q.setFromEuler(new THREE.Euler(-1.2 * this._fallDir, 0, a.side * 0.8)), Math.min(1, dt * 5));
      a.elbow.quaternion.slerp(_q.identity(), Math.min(1, dt * 5));
    }
    this.spine.rotation.x = THREE.MathUtils.lerp(this.spine.rotation.x, 0.2 * this._fallDir, dt * 4);
    this.neck.rotation.x = THREE.MathUtils.lerp(this.neck.rotation.x, -0.4 * this._fallDir, dt * 3);
    // sink after a while
    if (this.deathT > 3.2) this.root.position.y -= dt * 0.6;
  }

  reset() {
    this.deathT = -1;
    this.body.rotation.set(0, 0, 0);
    this.body.position.set(0, 0, 0);
  }
}
