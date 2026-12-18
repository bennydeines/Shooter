// Procedural weapon models. Coordinate frame: grip (right hand) at origin, barrel along -Z, Y up, meters.
// Each model exposes userData: muzzle (Vector3), sightY (sight line height), foregrip (left hand anchor),
// and named moving parts (slide, bolt, pump, mag, drum, barrels) for animation.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getTextureSet } from '../core/textures.js';

let MATS = null;
function mats() {
  if (MATS) return MATS;
  const metal = getTextureSet('metal', false);
  const carbon = getTextureSet('carbon');
  const rubber = getTextureSet('rubber');
  const wood = getTextureSet('wood', false);
  const mk = (p) => new THREE.MeshStandardMaterial(p);
  MATS = {
    gunmetal: mk({ color: 0x3a3e46, metalness: 1, roughness: 1, roughnessMap: metal.roughnessMap, normalMap: metal.normalMap, normalScale: new THREE.Vector2(0.4, 0.4) }),
    steel: mk({ color: 0x8a9098, metalness: 1, roughness: 0.32 }),
    chrome: mk({ color: 0xd8dce2, metalness: 1, roughness: 0.16 }),
    polymer: mk({ color: 0x1d1f23, metalness: 0.15, roughness: 1, roughnessMap: rubber.roughnessMap, normalMap: rubber.normalMap, normalScale: new THREE.Vector2(0.5, 0.5) }),
    carbon: mk({ color: 0xffffff, map: carbon.map, metalness: 0.3, roughness: 1, roughnessMap: carbon.roughnessMap, normalMap: carbon.normalMap }),
    tan: mk({ color: 0x9c8a66, metalness: 0.1, roughness: 0.75 }),
    olive: mk({ color: 0x4e5a3a, metalness: 0.1, roughness: 0.7 }),
    orange: mk({ color: 0xe86a1a, metalness: 0.2, roughness: 0.45 }),
    white: mk({ color: 0xe8ecf0, metalness: 0.2, roughness: 0.35 }),
    red: mk({ color: 0xb02020, metalness: 0.3, roughness: 0.4 }),
    wood: mk({ color: 0xffffff, map: wood.map, roughness: 1, roughnessMap: wood.roughnessMap, normalMap: wood.normalMap, metalness: 0 }),
    lens: mk({ color: 0x0a1a30, metalness: 1, roughness: 0.05, envMapIntensity: 2.5 }),
    glowCyan: mk({ color: 0x000000, emissive: 0x30e8ff, emissiveIntensity: 4 }),
    glowRed: mk({ color: 0x000000, emissive: 0xff2020, emissiveIntensity: 5 }),
    glowPurple: mk({ color: 0x000000, emissive: 0xb050ff, emissiveIntensity: 4 }),
    glowOrange: mk({ color: 0x000000, emissive: 0xff7020, emissiveIntensity: 4 }),
    glowGreen: mk({ color: 0x000000, emissive: 0x50ff80, emissiveIntensity: 4 }),
    blade: mk({ color: 0xc8ccd2, metalness: 1, roughness: 0.18 }),
    hazard: mk({ color: 0xffffff, map: getTextureSet('hazard').map, metalness: 0.5, roughness: 0.5 }),
  };
  return MATS;
}

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  rbox: new RoundedBoxGeometry(1, 1, 1, 2, 0.12),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
  cyl8: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  cyl6: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  cone: new THREE.CylinderGeometry(0, 0.5, 1, 16),
  sph: new THREE.SphereGeometry(0.5, 16, 12),
  torus: new THREE.TorusGeometry(0.5, 0.12, 8, 20),
};

function prep(g) {
  const n = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
  n.clearGroups();
  return n;
}

class GunBuilder {
  constructor() {
    this.parts = new Map(); // part -> Map(matKey -> geos[])
    this.m = mats();
    this._mat = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
  }

  add(shape, sx, sy, sz, x, y, z, mat, part = 'body', rx = 0, ry = 0, rz = 0) {
    const g = prep(G[shape]);
    this._e.set(rx, ry, rz, 'XYZ');
    this._q.setFromEuler(this._e);
    this._mat.compose(new THREE.Vector3(x, y, z), this._q, new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(this._mat);
    if (!this.parts.has(part)) this.parts.set(part, new Map());
    const pm = this.parts.get(part);
    if (!pm.has(mat)) pm.set(mat, []);
    pm.get(mat).push(g);
    return this;
  }

  // helpers: cylinder along Z axis
  tube(r, len, x, y, z, mat, part, seg = 'cyl') {
    return this.add(seg, r * 2, len, r * 2, x, y, z, mat, part, Math.PI / 2, 0, 0);
  }

  /** Picatinny rail on top: base + ribs, centered at (y top surface, z), length along Z. */
  rail(len, y, z, w = 0.024, mat = 'gunmetal', part = 'body') {
    this.add('box', w * 0.8, 0.005, len, 0, y + 0.0025, z, mat, part);
    const n = Math.max(2, Math.floor(len / 0.011));
    for (let i = 0; i < n; i++) this.add('box', w, 0.005, 0.0055, 0, y + 0.0065, z - len / 2 + (i + 0.5) * (len / n), mat, part);
    return this;
  }

  /** Thin colored stripes on both sides of a receiver of half-width hw. */
  stripes(hw, y, z, len, mat = 'orange', h = 0.007, part = 'body') {
    this.add('box', 0.002, h, len, hw + 0.001, y, z, mat, part);
    this.add('box', 0.002, h, len, -hw - 0.001, y, z, mat, part);
    return this;
  }

  build(pivots = {}) {
    const root = new THREE.Group();
    for (const [part, pm] of this.parts) {
      const grp = new THREE.Group();
      grp.name = part;
      const piv = pivots[part];
      if (piv) grp.position.copy(piv);
      for (const [mk, geos] of pm) {
        const merged = mergeGeometries(geos, false);
        if (piv) merged.translate(-piv.x, -piv.y, -piv.z);
        const mesh = new THREE.Mesh(merged, this.m[mk]);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        grp.add(mesh);
        for (const g of geos) g.dispose();
      }
      if (part === 'body') {
        for (const c of [...grp.children]) root.add(c);
      } else {
        root.add(grp);
        root.userData[part] = grp;
      }
    }
    return root;
  }
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);

const BUILDERS = {
  pistol(b) {
    b.add('rbox', 0.032, 0.036, 0.2, 0, 0.055, -0.07, 'gunmetal', 'slide');
    b.add('box', 0.034, 0.008, 0.06, 0, 0.074, -0.03, 'orange', 'slide');
    b.add('box', 0.006, 0.01, 0.006, 0, 0.078, -0.165, 'glowGreen', 'slide');
    b.add('box', 0.02, 0.01, 0.008, 0, 0.078, 0.025, 'gunmetal', 'slide');
    b.add('rbox', 0.03, 0.03, 0.17, 0, 0.025, -0.07, 'polymer');
    b.add('rbox', 0.032, 0.115, 0.05, 0, -0.035, 0.0, 'polymer', 'body', 0.22, 0, 0);
    b.add('box', 0.024, 0.004, 0.05, 0, 0.0, -0.04, 'polymer');
    b.add('box', 0.024, 0.02, 0.004, 0, -0.008, -0.066, 'polymer');
    b.tube(0.008, 0.03, 0, 0.055, -0.18, 'steel');
    b.add('box', 0.026, 0.014, 0.04, 0, -0.098, 0.016, 'gunmetal', 'mag', 0.22, 0, 0);
    const g = b.build();
    g.userData.muzzle = V(0, 0.055, -0.2);
    g.userData.sightY = 0.08;
    g.userData.foregrip = V(-0.015, -0.03, 0.0);
    g.userData.oneHand = true;
    return g;
  },
  revolver(b) {
    b.tube(0.011, 0.17, 0, 0.06, -0.15, 'chrome');
    b.add('box', 0.012, 0.02, 0.16, 0, 0.075, -0.14, 'chrome');
    b.add('box', 0.004, 0.012, 0.004, 0, 0.09, -0.215, 'glowRed');
    b.add('rbox', 0.03, 0.06, 0.08, 0, 0.04, -0.03, 'gunmetal');
    b.tube(0.026, 0.05, 0, 0.055, -0.045, 'steel', 'drum', 'cyl6');
    b.add('rbox', 0.034, 0.11, 0.05, 0, -0.035, 0.03, 'wood', 'body', 0.35, 0, 0);
    b.add('box', 0.01, 0.025, 0.015, 0, 0.085, 0.012, 'gunmetal');
    b.add('box', 0.022, 0.025, 0.004, 0, 0.0, -0.04, 'gunmetal');
    const g = b.build({ drum: V(0, 0.055, -0.045) });
    g.userData.muzzle = V(0, 0.06, -0.24);
    g.userData.sightY = 0.092;
    g.userData.foregrip = V(-0.015, -0.03, 0.0);
    g.userData.oneHand = true;
    return g;
  },
  machinepistol(b) {
    b.add('rbox', 0.038, 0.05, 0.2, 0, 0.04, -0.07, 'gunmetal');
    b.rail(0.11, 0.065, -0.06, 0.02);
    b.stripes(0.019, 0.045, -0.07, 0.14);
    b.add('rbox', 0.032, 0.11, 0.045, 0, -0.035, 0.0, 'polymer', 'body', 0.15, 0, 0);
    b.add('box', 0.026, 0.16, 0.03, 0, -0.08, -0.055, 'polymer', 'mag', 0.05, 0, 0);
    b.tube(0.01, 0.06, 0, 0.045, -0.2, 'steel');
    b.add('box', 0.012, 0.012, 0.012, 0, 0.082, -0.14, 'glowRed');
    b.add('box', 0.02, 0.05, 0.025, 0, -0.02, -0.15, 'polymer');
    const g = b.build();
    g.userData.muzzle = V(0, 0.045, -0.235);
    g.userData.sightY = 0.088;
    g.userData.foregrip = V(-0.02, -0.04, -0.14);
    return g;
  },
  smg(b) {
    b.add('rbox', 0.05, 0.07, 0.3, 0, 0.04, -0.1, 'gunmetal');
    b.add('rbox', 0.045, 0.05, 0.16, 0, 0.035, -0.3, 'polymer');
    for (let i = 0; i < 4; i++) b.add('box', 0.047, 0.012, 0.018, 0, 0.045, -0.24 - i * 0.035, 'gunmetal');
    b.tube(0.012, 0.08, 0, 0.04, -0.42, 'steel');
    b.add('rbox', 0.036, 0.11, 0.05, 0, -0.04, 0.01, 'polymer', 'body', 0.2, 0, 0);
    b.add('box', 0.03, 0.17, 0.035, 0, -0.08, -0.13, 'gunmetal', 'mag', 0.12, 0, 0);
    b.add('box', 0.025, 0.07, 0.03, 0, -0.03, -0.28, 'polymer');
    b.add('rbox', 0.03, 0.05, 0.2, 0, 0.03, 0.15, 'polymer');
    b.add('box', 0.04, 0.08, 0.03, 0, 0.0, 0.25, 'polymer');
    // red dot
    b.add('rbox', 0.03, 0.035, 0.06, 0, 0.095, -0.08, 'gunmetal');
    b.add('box', 0.02, 0.022, 0.004, 0, 0.1, -0.11, 'lens');
    b.add('box', 0.004, 0.004, 0.002, 0, 0.1, -0.09, 'glowRed');
    b.rail(0.1, 0.075, 0.0, 0.022);
    b.stripes(0.025, 0.055, -0.12, 0.18);
    b.add('box', 0.012, 0.012, 0.03, 0.03, 0.06, 0.02, 'gunmetal');
    const g = b.build();
    g.userData.muzzle = V(0, 0.04, -0.47);
    g.userData.sightY = 0.1;
    g.userData.foregrip = V(-0.01, -0.06, -0.28);
    return g;
  },
  ar(b) {
    b.add('rbox', 0.05, 0.075, 0.34, 0, 0.045, -0.12, 'gunmetal');
    b.add('rbox', 0.052, 0.06, 0.3, 0, 0.05, -0.42, 'polymer');
    for (let i = 0; i < 6; i++) b.add('box', 0.054, 0.01, 0.025, 0, 0.082, -0.3 - i * 0.045, 'gunmetal');
    for (let i = 0; i < 5; i++) b.add('box', 0.056, 0.022, 0.012, 0, 0.05, -0.31 - i * 0.05, 'gunmetal');
    b.tube(0.011, 0.2, 0, 0.05, -0.64, 'steel');
    b.tube(0.018, 0.06, 0, 0.05, -0.75, 'gunmetal', 'body', 'cyl8');
    b.add('rbox', 0.036, 0.12, 0.05, 0, -0.045, 0.02, 'polymer', 'body', 0.25, 0, 0);
    b.add('box', 0.032, 0.16, 0.05, 0, -0.09, -0.17, 'gunmetal', 'mag', 0.22, 0, 0);
    b.add('box', 0.033, 0.06, 0.05, 0, -0.18, -0.2, 'gunmetal', 'mag', 0.45, 0, 0);
    b.add('rbox', 0.04, 0.07, 0.22, 0, 0.03, 0.17, 'polymer');
    b.add('rbox', 0.045, 0.12, 0.05, 0, -0.005, 0.27, 'polymer');
    b.add('box', 0.02, 0.07, 0.03, 0, -0.01, -0.42, 'polymer');
    // holo sight
    b.add('box', 0.044, 0.015, 0.09, 0, 0.09, -0.07, 'gunmetal');
    b.add('box', 0.044, 0.05, 0.008, 0, 0.12, -0.11, 'gunmetal');
    b.add('box', 0.044, 0.05, 0.008, 0, 0.12, -0.03, 'gunmetal');
    b.add('box', 0.006, 0.05, 0.08, -0.019, 0.12, -0.07, 'gunmetal');
    b.add('box', 0.006, 0.05, 0.08, 0.019, 0.12, -0.07, 'gunmetal');
    b.add('box', 0.034, 0.038, 0.002, 0, 0.12, -0.108, 'lens');
    b.add('box', 0.003, 0.003, 0.001, 0, 0.12, -0.105, 'glowRed');
    b.rail(0.13, 0.0825, 0.055, 0.024);
    b.stripes(0.025, 0.06, -0.14, 0.22);
    b.add('box', 0.002, 0.03, 0.07, 0.026, 0.05, -0.05, 'steel'); // ejection port cover
    b.add('box', 0.016, 0.012, 0.03, 0.032, 0.068, 0.04, 'gunmetal'); // charging handle
    const g = b.build();
    g.userData.muzzle = V(0, 0.05, -0.79);
    g.userData.sightY = 0.12;
    g.userData.foregrip = V(-0.01, -0.03, -0.4);
    return g;
  },
  burst(b) {
    // bullpup
    b.add('rbox', 0.058, 0.1, 0.62, 0, 0.04, -0.06, 'white');
    b.add('rbox', 0.06, 0.04, 0.5, 0, -0.015, -0.08, 'polymer');
    b.tube(0.012, 0.14, 0, 0.055, -0.44, 'steel');
    b.add('rbox', 0.036, 0.11, 0.05, 0, -0.06, -0.12, 'polymer', 'body', 0.22, 0, 0);
    b.add('box', 0.032, 0.14, 0.05, 0, -0.06, 0.1, 'gunmetal', 'mag', 0.1, 0, 0);
    b.add('box', 0.062, 0.02, 0.3, 0, 0.065, -0.12, 'glowCyan');
    // integrated scope
    b.tube(0.022, 0.18, 0, 0.13, -0.08, 'gunmetal');
    b.add('box', 0.018, 0.04, 0.05, 0, 0.1, -0.08, 'gunmetal');
    b.add('cyl', 0.04, 0.004, 0.04, 0, 0.13, -0.171, 'lens', 'body', Math.PI / 2, 0, 0);
    b.add('box', 0.02, 0.05, 0.03, 0, -0.03, -0.32, 'polymer');
    const g = b.build();
    g.userData.muzzle = V(0, 0.055, -0.52);
    g.userData.sightY = 0.13;
    g.userData.foregrip = V(-0.01, -0.06, -0.32);
    return g;
  },
  shotgun(b) {
    b.tube(0.016, 0.62, 0, 0.06, -0.36, 'gunmetal');
    b.tube(0.014, 0.5, 0, 0.025, -0.3, 'steel');
    b.add('rbox', 0.05, 0.07, 0.2, 0, 0.045, -0.02, 'gunmetal');
    b.add('rbox', 0.05, 0.048, 0.16, 0, 0.02, -0.32, 'wood', 'pump');
    for (let i = 0; i < 4; i++) b.add('box', 0.052, 0.006, 0.01, 0, 0.02, -0.26 - i * 0.04, 'polymer', 'pump');
    b.add('rbox', 0.036, 0.1, 0.05, 0, -0.04, 0.07, 'wood', 'body', 0.3, 0, 0);
    b.add('rbox', 0.042, 0.08, 0.3, 0, 0.0, 0.25, 'wood', 'body', -0.12, 0, 0);
    b.add('box', 0.044, 0.1, 0.02, 0, -0.02, 0.4, 'polymer');
    b.add('box', 0.006, 0.01, 0.006, 0, 0.082, -0.66, 'glowOrange');
    b.add('box', 0.054, 0.02, 0.08, 0, 0.085, -0.02, 'gunmetal');
    for (let i = 0; i < 4; i++) b.add('box', 0.015, 0.012, 0.03, 0.028, 0.04, 0.02 + i * 0.035, 'red');
    const g = b.build({ pump: V(0, 0.02, -0.32) });
    g.userData.muzzle = V(0, 0.06, -0.68);
    g.userData.sightY = 0.095;
    g.userData.foregrip = V(-0.01, -0.01, -0.32);
    return g;
  },
  autoshotgun(b) {
    b.add('rbox', 0.065, 0.1, 0.45, 0, 0.04, -0.15, 'olive');
    b.tube(0.02, 0.2, 0, 0.055, -0.45, 'gunmetal', 'body', 'cyl8');
    b.add('box', 0.07, 0.015, 0.3, 0, 0.096, -0.15, 'gunmetal');
    b.add('cyl', 0.13, 0.06, 0.13, 0, -0.05, -0.15, 'polymer', 'mag', 0, 0, Math.PI / 2);
    b.add('rbox', 0.036, 0.11, 0.05, 0, -0.04, 0.04, 'polymer', 'body', 0.25, 0, 0);
    b.add('rbox', 0.05, 0.09, 0.22, 0, 0.02, 0.2, 'olive');
    b.add('box', 0.03, 0.06, 0.035, 0, -0.02, -0.33, 'polymer');
    b.add('rbox', 0.035, 0.035, 0.07, 0, 0.12, -0.1, 'gunmetal');
    b.add('box', 0.004, 0.004, 0.002, 0, 0.125, -0.136, 'glowGreen');
    const g = b.build();
    g.userData.muzzle = V(0, 0.055, -0.56);
    g.userData.sightY = 0.125;
    g.userData.foregrip = V(-0.01, -0.05, -0.33);
    return g;
  },
  dmr(b) {
    b.add('rbox', 0.052, 0.08, 0.38, 0, 0.045, -0.12, 'tan');
    b.add('rbox', 0.05, 0.06, 0.34, 0, 0.045, -0.46, 'polymer');
    b.tube(0.012, 0.3, 0, 0.05, -0.75, 'steel');
    b.tube(0.02, 0.07, 0, 0.05, -0.9, 'gunmetal', 'body', 'cyl6');
    b.add('rbox', 0.036, 0.12, 0.05, 0, -0.045, 0.03, 'polymer', 'body', 0.25, 0, 0);
    b.add('box', 0.034, 0.12, 0.06, 0, -0.07, -0.16, 'gunmetal', 'mag', 0.08, 0, 0);
    b.add('rbox', 0.045, 0.09, 0.28, 0, 0.02, 0.2, 'tan');
    b.add('box', 0.035, 0.03, 0.12, 0, 0.08, 0.18, 'polymer');
    // scope
    b.tube(0.022, 0.26, 0, 0.13, -0.12, 'gunmetal');
    b.tube(0.03, 0.06, 0, 0.13, -0.27, 'gunmetal');
    b.tube(0.027, 0.05, 0, 0.13, 0.03, 'gunmetal');
    b.add('cyl', 0.054, 0.004, 0.054, 0, 0.13, -0.301, 'lens', 'body', Math.PI / 2, 0, 0);
    b.add('box', 0.02, 0.05, 0.03, 0, 0.095, -0.2, 'gunmetal');
    b.add('box', 0.02, 0.05, 0.03, 0, 0.095, -0.04, 'gunmetal');
    b.add('cyl', 0.02, 0.03, 0.02, 0.03, 0.13, -0.12, 'gunmetal', 'body', 0, 0, Math.PI / 2);
    const g = b.build();
    g.userData.muzzle = V(0, 0.05, -0.94);
    g.userData.sightY = 0.13;
    g.userData.foregrip = V(-0.01, -0.01, -0.45);
    return g;
  },
  sniper(b) {
    b.add('rbox', 0.055, 0.085, 0.4, 0, 0.045, -0.1, 'olive');
    b.tube(0.016, 0.75, 0, 0.06, -0.68, 'gunmetal');
    b.add('box', 0.05, 0.03, 0.08, 0, 0.06, -1.07, 'gunmetal');
    b.add('box', 0.054, 0.012, 0.03, 0, 0.06, -1.07, 'polymer');
    b.add('rbox', 0.05, 0.05, 0.36, 0, 0.02, -0.42, 'olive');
    b.add('rbox', 0.036, 0.12, 0.05, 0, -0.045, 0.05, 'polymer', 'body', 0.3, 0, 0);
    b.add('box', 0.034, 0.08, 0.07, 0, -0.04, -0.13, 'gunmetal', 'mag');
    b.add('rbox', 0.045, 0.12, 0.3, 0, 0.0, 0.25, 'olive');
    b.add('box', 0.04, 0.035, 0.14, 0, 0.075, 0.22, 'polymer');
    b.add('box', 0.05, 0.14, 0.03, 0, -0.02, 0.41, 'polymer');
    // bolt
    b.tube(0.008, 0.05, 0.035, 0.06, 0.02, 'chrome', 'bolt');
    b.add('sph', 0.02, 0.02, 0.02, 0.06, 0.06, 0.02, 'chrome', 'bolt');
    // big scope
    b.tube(0.026, 0.34, 0, 0.145, -0.12, 'gunmetal');
    b.tube(0.04, 0.09, 0, 0.145, -0.32, 'gunmetal');
    b.tube(0.032, 0.07, 0, 0.145, 0.07, 'gunmetal');
    b.add('cyl', 0.074, 0.004, 0.074, 0, 0.145, -0.366, 'lens', 'body', Math.PI / 2, 0, 0);
    b.add('box', 0.024, 0.07, 0.03, 0, 0.1, -0.22, 'gunmetal');
    b.add('box', 0.024, 0.07, 0.03, 0, 0.1, -0.0, 'gunmetal');
    b.add('cyl', 0.024, 0.035, 0.024, 0, 0.18, -0.1, 'gunmetal');
    b.add('cyl', 0.024, 0.035, 0.024, 0.035, 0.145, -0.1, 'gunmetal', 'body', 0, 0, Math.PI / 2);
    // bipod folded
    b.add('box', 0.012, 0.012, 0.22, -0.018, 0.0, -0.6, 'gunmetal');
    b.add('box', 0.012, 0.012, 0.22, 0.018, 0.0, -0.6, 'gunmetal');
    const g = b.build({ bolt: V(0.035, 0.06, 0.02) });
    g.userData.muzzle = V(0, 0.06, -1.12);
    g.userData.sightY = 0.145;
    g.userData.foregrip = V(-0.01, -0.02, -0.42);
    return g;
  },
  lmg(b) {
    b.add('rbox', 0.075, 0.11, 0.45, 0, 0.05, -0.12, 'gunmetal');
    b.tube(0.032, 0.4, 0, 0.06, -0.55, 'polymer', 'body', 'cyl8');
    for (let i = 0; i < 6; i++) b.add('box', 0.068, 0.012, 0.02, 0, 0.06, -0.4 - i * 0.055, 'gunmetal');
    b.tube(0.014, 0.2, 0, 0.06, -0.82, 'steel');
    b.tube(0.022, 0.06, 0, 0.06, -0.93, 'gunmetal', 'body', 'cyl6');
    b.add('rbox', 0.04, 0.13, 0.055, 0, -0.05, 0.04, 'polymer', 'body', 0.25, 0, 0);
    b.add('rbox', 0.1, 0.12, 0.13, -0.06, -0.06, -0.15, 'olive', 'mag');
    b.add('box', 0.101, 0.015, 0.131, -0.06, -0.06, -0.15, 'gunmetal', 'mag');
    b.add('rbox', 0.05, 0.1, 0.28, 0, 0.02, 0.24, 'polymer');
    b.add('box', 0.02, 0.06, 0.18, 0, 0.14, -0.2, 'gunmetal');
    b.add('box', 0.02, 0.02, 0.06, 0, 0.17, -0.14, 'gunmetal');
    b.add('box', 0.03, 0.09, 0.04, 0, -0.04, -0.4, 'polymer');
    b.add('rbox', 0.036, 0.04, 0.07, 0, 0.125, -0.03, 'gunmetal');
    b.add('box', 0.004, 0.004, 0.002, 0, 0.13, -0.066, 'glowOrange');
    b.add('box', 0.078, 0.012, 0.1, 0, 0.094, 0.05, 'gunmetal');
    b.rail(0.09, 0.1, 0.05, 0.03);
    b.stripes(0.039, 0.085, 0.05, 0.1);
    const g = b.build();
    g.userData.muzzle = V(0, 0.06, -0.97);
    g.userData.sightY = 0.13;
    g.userData.foregrip = V(-0.01, -0.07, -0.4);
    return g;
  },
  plasma(b) {
    b.add('rbox', 0.06, 0.09, 0.5, 0, 0.05, -0.15, 'white');
    b.add('rbox', 0.064, 0.05, 0.3, 0, 0.11, -0.2, 'gunmetal');
    for (let i = 0; i < 4; i++) b.add('torus', 0.07, 0.07, 0.07, 0, 0.05, -0.36 - i * 0.05, i % 2 ? 'glowPurple' : 'gunmetal');
    b.tube(0.02, 0.24, 0, 0.05, -0.46, 'gunmetal', 'body', 'cyl8');
    b.tube(0.012, 0.26, 0, 0.05, -0.46, 'glowPurple');
    b.add('rbox', 0.036, 0.11, 0.05, 0, -0.04, 0.02, 'polymer', 'body', 0.2, 0, 0);
    b.add('rbox', 0.04, 0.08, 0.1, 0, -0.04, -0.15, 'gunmetal', 'mag');
    b.add('box', 0.042, 0.04, 0.06, 0, -0.04, -0.15, 'glowPurple', 'mag');
    b.add('rbox', 0.05, 0.08, 0.2, 0, 0.03, 0.18, 'white');
    b.add('box', 0.066, 0.01, 0.2, 0, 0.138, -0.2, 'glowPurple');
    b.add('box', 0.004, 0.004, 0.002, 0, 0.15, -0.3, 'glowCyan');
    const g = b.build();
    g.userData.muzzle = V(0, 0.05, -0.6);
    g.userData.sightY = 0.15;
    g.userData.foregrip = V(-0.01, -0.03, -0.32);
    return g;
  },
  grenadelauncher(b) {
    b.tube(0.04, 0.3, 0, 0.06, -0.36, 'gunmetal', 'body', 'cyl8');
    b.tube(0.03, 0.31, 0, 0.06, -0.36, 'polymer');
    b.add('cyl', 0.16, 0.12, 0.16, 0, 0.04, -0.12, 'olive', 'drum', Math.PI / 2, 0, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.add('cyl', 0.035, 0.125, 0.035, Math.cos(a) * 0.05, 0.04 + Math.sin(a) * 0.05, -0.12, 'gunmetal', 'drum', Math.PI / 2, 0, 0);
    }
    b.add('rbox', 0.05, 0.06, 0.2, 0, 0.03, 0.05, 'gunmetal');
    b.add('rbox', 0.036, 0.11, 0.05, 0, -0.04, 0.05, 'polymer', 'body', 0.25, 0, 0);
    b.add('rbox', 0.04, 0.08, 0.22, 0, 0.02, 0.22, 'olive');
    b.add('box', 0.03, 0.08, 0.035, 0, -0.01, -0.34, 'polymer');
    b.add('box', 0.05, 0.05, 0.03, 0, 0.13, -0.3, 'gunmetal');
    b.add('box', 0.004, 0.004, 0.002, 0, 0.15, -0.316, 'glowGreen');
    const g = b.build({ drum: V(0, 0.04, -0.12) });
    g.userData.muzzle = V(0, 0.06, -0.52);
    g.userData.sightY = 0.15;
    g.userData.foregrip = V(-0.01, -0.04, -0.34);
    return g;
  },
  rocket(b) {
    b.tube(0.075, 0.95, 0, 0.1, -0.2, 'olive', 'body', 'cyl');
    b.tube(0.085, 0.12, 0, 0.1, -0.66, 'gunmetal');
    b.tube(0.085, 0.12, 0, 0.1, 0.26, 'gunmetal');
    b.add('cone', 0.1, 0.16, 0.1, 0, 0.1, -0.78, 'red', 'mag', -Math.PI / 2, 0, 0);
    b.add('rbox', 0.04, 0.12, 0.05, 0, -0.02, 0.0, 'polymer', 'body', 0.2, 0, 0);
    b.add('rbox', 0.035, 0.1, 0.045, 0, -0.01, -0.3, 'polymer');
    b.add('rbox', 0.06, 0.07, 0.14, -0.1, 0.16, -0.15, 'gunmetal');
    b.add('box', 0.04, 0.045, 0.004, -0.1, 0.16, -0.222, 'lens');
    b.add('box', 0.004, 0.004, 0.002, -0.1, 0.16, -0.219, 'glowRed');
    b.add('box', 0.16, 0.025, 0.25, 0, 0.18, -0.2, 'hazard');
    const g = b.build();
    g.userData.muzzle = V(0, 0.1, -0.75);
    g.userData.sightY = 0.16;
    g.userData.sightX = -0.1;
    g.userData.foregrip = V(-0.01, -0.01, -0.3);
    return g;
  },
  railgun(b) {
    b.add('rbox', 0.07, 0.1, 0.42, 0, 0.05, -0.08, 'gunmetal');
    b.add('box', 0.014, 0.05, 0.6, -0.03, 0.06, -0.55, 'chrome');
    b.add('box', 0.014, 0.05, 0.6, 0.03, 0.06, -0.55, 'chrome');
    b.add('box', 0.02, 0.02, 0.6, 0, 0.06, -0.55, 'glowCyan');
    for (let i = 0; i < 5; i++) b.add('box', 0.09, 0.09, 0.025, 0, 0.06, -0.3 - i * 0.1, 'gunmetal');
    b.add('rbox', 0.036, 0.12, 0.05, 0, -0.04, 0.04, 'polymer', 'body', 0.25, 0, 0);
    b.add('rbox', 0.06, 0.07, 0.12, 0, -0.05, -0.15, 'white', 'mag');
    b.add('box', 0.062, 0.02, 0.08, 0, -0.05, -0.15, 'glowCyan', 'mag');
    b.add('rbox', 0.05, 0.09, 0.22, 0, 0.02, 0.22, 'gunmetal');
    b.tube(0.025, 0.2, 0, 0.14, -0.08, 'gunmetal');
    b.add('cyl', 0.05, 0.004, 0.05, 0, 0.14, -0.181, 'lens', 'body', Math.PI / 2, 0, 0);
    b.add('box', 0.03, 0.06, 0.035, 0, -0.01, -0.36, 'polymer');
    const g = b.build();
    g.userData.muzzle = V(0, 0.06, -0.86);
    g.userData.sightY = 0.14;
    g.userData.foregrip = V(-0.01, -0.04, -0.36);
    return g;
  },
  minigun(b) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.tube(0.012, 0.7, Math.cos(a) * 0.035, 0.03 + Math.sin(a) * 0.035, -0.5, 'gunmetal', 'barrels');
    }
    b.tube(0.06, 0.04, 0, 0.03, -0.75, 'steel', 'barrels');
    b.tube(0.06, 0.04, 0, 0.03, -0.4, 'steel', 'barrels');
    b.add('rbox', 0.14, 0.15, 0.32, 0, 0.03, -0.02, 'gunmetal');
    b.add('rbox', 0.12, 0.14, 0.16, 0.1, -0.06, 0.0, 'olive', 'mag');
    b.add('rbox', 0.04, 0.12, 0.05, 0, -0.08, 0.1, 'polymer', 'body', 0.2, 0, 0);
    b.add('box', 0.03, 0.03, 0.2, 0, 0.13, -0.05, 'gunmetal');
    const g = b.build({ barrels: V(0, 0.03, -0.5) });
    g.userData.muzzle = V(0, 0.03, -0.88);
    g.userData.sightY = 0.15;
    g.userData.foregrip = V(-0.08, 0.1, -0.1);
    return g;
  },
  knife(b) {
    b.add('rbox', 0.022, 0.03, 0.11, 0, 0, 0.0, 'polymer');
    b.add('box', 0.05, 0.012, 0.012, 0, 0, -0.06, 'gunmetal');
    b.add('box', 0.004, 0.035, 0.17, 0, 0.004, -0.15, 'blade');
    b.add('box', 0.0045, 0.008, 0.12, 0, 0.022, -0.13, 'gunmetal');
    const g = b.build();
    g.userData.muzzle = V(0, 0, -0.24);
    g.userData.sightY = 0.05;
    g.userData.foregrip = null;
    g.userData.melee = true;
    return g;
  },
  katana(b) {
    b.add('rbox', 0.03, 0.03, 0.24, 0, 0, 0.06, 'polymer');
    b.add('cyl', 0.07, 0.012, 0.07, 0, 0, -0.07, 'chrome', 'body', Math.PI / 2, 0, 0);
    b.add('box', 0.006, 0.032, 0.72, 0, 0.0, -0.44, 'blade');
    b.add('box', 0.008, 0.008, 0.72, 0, -0.016, -0.44, 'glowCyan');
    b.add('box', 0.0065, 0.018, 0.06, 0, 0.0, -0.82, 'blade', 'body', 0.35, 0, 0);
    const g = b.build();
    g.userData.muzzle = V(0, 0, -0.84);
    g.userData.sightY = 0.05;
    g.userData.foregrip = V(0, 0, 0.14);
    g.userData.melee = true;
    return g;
  },
  hammer(b) {
    b.add('cyl', 0.035, 0.75, 0.035, 0, 0, -0.25, 'polymer', 'body', Math.PI / 2, 0, 0);
    b.add('rbox', 0.12, 0.14, 0.24, 0, 0, -0.62, 'gunmetal', 'body', 0, Math.PI / 2, 0);
    b.add('box', 0.125, 0.06, 0.245, 0, 0, -0.62, 'hazard', 'body', 0, Math.PI / 2, 0);
    b.add('box', 0.13, 0.02, 0.06, 0, 0.0, -0.62, 'glowOrange', 'body', 0, Math.PI / 2, 0);
    const g = b.build();
    g.userData.muzzle = V(0, 0, -0.7);
    g.userData.sightY = 0.05;
    g.userData.foregrip = V(0, 0, -0.15);
    g.userData.melee = true;
    return g;
  },
  frag(b) {
    b.add('sph', 0.07, 0.085, 0.07, 0, 0, 0, 'olive');
    b.add('box', 0.02, 0.06, 0.012, 0.025, 0.02, 0, 'gunmetal', 'body', 0, 0, -0.3);
    b.add('torus', 0.03, 0.03, 0.03, 0, 0.05, 0, 'steel');
    const g = b.build();
    g.userData.muzzle = V(0, 0, 0);
    g.userData.sightY = 0;
    return g;
  },
};

export function buildWeaponModel(id) {
  const fn = BUILDERS[id] || BUILDERS.pistol;
  const g = fn(new GunBuilder());
  g.name = 'weapon_' + id;
  return g;
}

export function weaponMaterials() {
  return mats();
}
