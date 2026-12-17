// Procedural armored operator model with 2-bone arm IK, locomotion animation and death fall.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { getTextureSet } from '../core/textures.js';

const geoCache = new Map();
function rbox(w, h, d, r = 0.03) {
  const k = `rb${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${r}`;
  if (!geoCache.has(k)) geoCache.set(k, new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2)));
  return geoCache.get(k);
}
function caps(r, len) {
  const k = `cp${r.toFixed(3)}_${len.toFixed(3)}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.CapsuleGeometry(r, len, 4, 10));
  return geoCache.get(k);
}
function cyl(rt, rb, h, seg = 12) {
  const k = `cy${rt}_${rb}_${h}_${seg}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.CylinderGeometry(rt, rb, h, seg));
  return geoCache.get(k);
}
function sph(r, ws = 16, hs = 12) {
  const k = `sp${r}_${ws}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.SphereGeometry(r, ws, hs));
  return geoCache.get(k);
}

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
      metalness: skin.metal, roughness: skin.rough * 2.0, envMapIntensity: 1.2,
    }),
    suit: new THREE.MeshStandardMaterial({ color: skin.secondary, map: fabT.map, normalMap: fabT.normalMap, roughness: 0.9, metalness: 0.05 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.55, metalness: 0.6 }),
    accent: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: accent, emissiveIntensity: 3.2, roughness: 0.3 }),
    visor: new THREE.MeshStandardMaterial({ color: 0x050608, emissive: accent, emissiveIntensity: 1.6, metalness: 1, roughness: 0.08, envMapIntensity: 2 }),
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
    this._build(B);
    this.weapon = null;
  }

  _mesh(geo, mat, parent, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, this.mats[mat]);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.matKey = mat;
    parent.add(m);
    this.meshes.push(m);
    return m;
  }

  _build(B) {
    const k = this.bulk;
    const pads = B.pads;
    const body = new THREE.Group();
    this.root.add(body);
    this.body = body;
    const hips = new THREE.Group();
    hips.position.y = 0.95;
    body.add(hips);
    this.hips = hips;
    this._mesh(rbox(0.34 * k, 0.18, 0.22 * k, 0.04), 'suit', hips, 0, 0, 0);
    this._mesh(rbox(0.36 * k, 0.07, 0.24 * k, 0.02), 'dark', hips, 0, 0.06, 0);
    this._mesh(rbox(0.12 * k, 0.12, 0.05, 0.02), 'armor', hips, 0, -0.02, -0.12 * k);
    // belt pouches
    this._mesh(rbox(0.08, 0.08, 0.06, 0.015), 'dark', hips, 0.17 * k, 0.0, -0.02);
    this._mesh(rbox(0.08, 0.08, 0.06, 0.015), 'dark', hips, -0.17 * k, 0.0, 0.04);

    // legs
    this.legs = [];
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.105 * k, -0.04, 0);
      hips.add(hip);
      this._mesh(caps(0.085 * k, 0.28), 'suit', hip, 0, -0.21, 0);
      this._mesh(rbox(0.15 * k, 0.24, 0.07, 0.03), 'armor', hip, side * 0.01, -0.2, -0.07 * k, 0.05, 0, 0);
      const knee = new THREE.Group();
      knee.position.y = -0.43;
      hip.add(knee);
      this._mesh(sph(0.07 * k), 'dark', knee, 0, 0, -0.02);
      this._mesh(rbox(0.09 * k, 0.07, 0.06, 0.02), 'armor', knee, 0, 0.0, -0.06, 0, 0, 0);
      this._mesh(caps(0.075 * k, 0.26), 'suit', knee, 0, -0.2, 0);
      this._mesh(rbox(0.13 * k, 0.28, 0.08, 0.03), 'armor', knee, 0, -0.2, -0.06 * k);
      this._mesh(rbox(0.11 * k, 0.015, 0.012, 0.005), 'accent', knee, 0, -0.12, -0.105 * k);
      const ankle = new THREE.Group();
      ankle.position.y = -0.43;
      knee.add(ankle);
      this._mesh(rbox(0.13 * k, 0.1, 0.27, 0.035), 'dark', ankle, 0, -0.035, -0.05);
      this._mesh(rbox(0.135 * k, 0.03, 0.2, 0.01), 'armor', ankle, 0, 0.02, -0.04);
      this.legs.push({ hip, knee, ankle, side });
    }

    // spine / torso
    const spine = new THREE.Group();
    spine.position.y = 0.08;
    hips.add(spine);
    this.spine = spine;
    this._mesh(rbox(0.3 * k, 0.22, 0.2 * k, 0.05), 'suit', spine, 0, 0.1, 0);
    this._mesh(rbox(0.46 * k, 0.36, 0.28 * k, 0.07), 'armor', spine, 0, 0.36, 0);
    this._mesh(rbox(0.3 * k, 0.16, 0.06, 0.03), 'armor', spine, 0, 0.42, -0.15 * k);
    this._mesh(rbox(0.22 * k, 0.025, 0.02, 0.008), 'accent', spine, 0, 0.3, -0.155 * k);
    this._mesh(rbox(0.04, 0.12, 0.02, 0.008), 'accent', spine, 0.17 * k, 0.4, -0.13 * k);
    // collar
    this._mesh(rbox(0.32 * k, 0.07, 0.24 * k, 0.03), 'dark', spine, 0, 0.55, 0.0);
    // backpack variants
    this._buildPack(B.pack, spine, k);

    // head
    const neck = new THREE.Group();
    neck.position.set(0, 0.58, 0.0);
    spine.add(neck);
    this.neck = neck;
    this._mesh(cyl(0.06, 0.07, 0.1), 'suit', neck, 0, 0.04, 0);
    const head = new THREE.Group();
    head.position.y = 0.16;
    neck.add(head);
    this.head = head;
    this._buildHelmet(B.helmet, head);

    // arms
    this.arms = [];
    for (const side of [-1, 1]) {
      const sh = new THREE.Group();
      sh.position.set(side * 0.27 * k, 0.47, 0);
      spine.add(sh);
      this._mesh(rbox(0.17 * k * pads, 0.13 * pads, 0.2 * pads, 0.05), 'armor', sh, side * 0.03, 0.04, 0, 0, 0, side * -0.25);
      this._mesh(rbox(0.12 * k * pads, 0.012, 0.16 * pads, 0.005), 'accent', sh, side * 0.06 * pads, 0.105 * pads, 0, 0, 0, side * -0.25);
      const upper = new THREE.Group();
      sh.add(upper);
      this._mesh(caps(0.065 * k, 0.18), 'suit', upper, 0, -0.14, 0);
      this._mesh(rbox(0.1 * k, 0.12, 0.1, 0.025), 'armor', upper, 0, -0.12, 0);
      const elbow = new THREE.Group();
      elbow.position.y = -0.28;
      upper.add(elbow);
      this._mesh(sph(0.055 * k), 'dark', elbow, 0, 0, 0);
      this._mesh(rbox(0.1 * k, 0.2, 0.1 * k, 0.035), 'armor', elbow, 0, -0.12, 0);
      this._mesh(rbox(0.09 * k, 0.012, 0.012, 0.004), 'accent', elbow, 0, -0.06, -0.05 * k);
      const hand = new THREE.Group();
      hand.position.y = -0.26;
      elbow.add(hand);
      this._mesh(rbox(0.075, 0.09, 0.1, 0.025), 'dark', hand, 0, -0.03, -0.01);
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
    const z = 0.17 * k;
    switch (type) {
      case 'heavy':
        this._mesh(rbox(0.42 * k, 0.46, 0.2, 0.05), 'armor', spine, 0, 0.36, z + 0.04);
        this._mesh(cyl(0.04, 0.05, 0.3), 'dark', spine, -0.15 * k, 0.62, z + 0.08);
        this._mesh(cyl(0.04, 0.05, 0.3), 'dark', spine, 0.15 * k, 0.62, z + 0.08);
        this._mesh(rbox(0.3 * k, 0.03, 0.02, 0.01), 'accent', spine, 0, 0.3, z + 0.15);
        break;
      case 'slim':
        this._mesh(rbox(0.26 * k, 0.32, 0.08, 0.03), 'dark', spine, 0, 0.38, z - 0.02);
        this._mesh(rbox(0.02, 0.28, 0.02, 0.008), 'accent', spine, 0, 0.38, z + 0.025);
        break;
      case 'medic':
        this._mesh(rbox(0.34 * k, 0.36, 0.16, 0.04), 'armor', spine, 0, 0.36, z + 0.02);
        this._mesh(rbox(0.16, 0.05, 0.02, 0.01), 'accent', spine, 0, 0.38, z + 0.1);
        this._mesh(rbox(0.05, 0.16, 0.02, 0.01), 'accent', spine, 0, 0.38, z + 0.1);
        break;
      case 'tool':
        this._mesh(rbox(0.36 * k, 0.3, 0.18, 0.03), 'dark', spine, 0, 0.34, z + 0.03);
        this._mesh(cyl(0.012, 0.012, 0.5, 6), 'dark', spine, 0.14 * k, 0.7, z + 0.05);
        this._mesh(sph(0.03), 'accent', spine, 0.14 * k, 0.96, z + 0.05);
        this._mesh(rbox(0.12, 0.08, 0.1, 0.02), 'armor', spine, -0.12 * k, 0.55, z + 0.06);
        break;
      case 'bombs':
        this._mesh(rbox(0.36 * k, 0.32, 0.12, 0.03), 'dark', spine, 0, 0.36, z);
        for (let i = 0; i < 3; i++) this._mesh(cyl(0.045, 0.045, 0.3), 'armor', spine, (-0.1 + i * 0.1) * k, 0.38, z + 0.1);
        for (let i = 0; i < 3; i++) this._mesh(rbox(0.07, 0.012, 0.012, 0.004), 'accent', spine, (-0.1 + i * 0.1) * k, 0.45, z + 0.15);
        break;
      case 'antenna':
        this._mesh(rbox(0.3 * k, 0.34, 0.14, 0.03), 'dark', spine, 0, 0.36, z + 0.01);
        this._mesh(cyl(0.008, 0.012, 0.8, 6), 'dark', spine, -0.12 * k, 0.86, z + 0.05);
        this._mesh(sph(0.02), 'accent', spine, -0.12 * k, 1.26, z + 0.05);
        break;
      case 'coil':
        this._mesh(rbox(0.32 * k, 0.34, 0.14, 0.04), 'armor', spine, 0, 0.36, z + 0.02);
        for (let i = 0; i < 3; i++) this._mesh(cyl(0.06 - i * 0.012, 0.06 - i * 0.012, 0.03), 'accent', spine, 0, 0.5 + i * 0.07, z + 0.12);
        this._mesh(cyl(0.02, 0.02, 0.25), 'dark', spine, 0, 0.56, z + 0.12);
        break;
      default:
        this._mesh(rbox(0.34 * k, 0.36, 0.15, 0.04), 'dark', spine, 0, 0.36, z + 0.01);
        this._mesh(rbox(0.25 * k, 0.1, 0.05, 0.02), 'armor', spine, 0, 0.44, z + 0.09);
        this._mesh(rbox(0.18 * k, 0.015, 0.012, 0.005), 'accent', spine, 0, 0.3, z + 0.085);
    }
  }

  _buildHelmet(type, head) {
    switch (type) {
      case 'heavy':
        this._mesh(rbox(0.3, 0.3, 0.32, 0.07), 'armor', head, 0, 0.0, 0);
        this._mesh(rbox(0.24, 0.035, 0.04, 0.012), 'visor', head, 0, 0.02, -0.16);
        this._mesh(rbox(0.06, 0.2, 0.2, 0.02), 'armor', head, -0.16, -0.02, 0.0);
        this._mesh(rbox(0.06, 0.2, 0.2, 0.02), 'armor', head, 0.16, -0.02, 0.0);
        this._mesh(rbox(0.14, 0.08, 0.06, 0.02), 'dark', head, 0, -0.1, -0.15);
        break;
      case 'sleek':
        this._mesh(sph(0.135, 20, 16), 'armor', head, 0, 0.0, 0);
        this._mesh(rbox(0.2, 0.06, 0.08, 0.025), 'visor', head, 0, 0.01, -0.1);
        this._mesh(rbox(0.03, 0.18, 0.22, 0.012), 'dark', head, 0, 0.06, 0.02);
        this._mesh(rbox(0.012, 0.1, 0.02, 0.005), 'accent', head, 0.11, 0.0, -0.06);
        break;
      case 'medic':
        this._mesh(rbox(0.26, 0.27, 0.28, 0.09), 'armor', head, 0, 0.0, 0);
        this._mesh(rbox(0.22, 0.09, 0.06, 0.03), 'visor', head, 0, 0.0, -0.13);
        this._mesh(rbox(0.05, 0.015, 0.012, 0.005), 'accent', head, 0.135, 0.04, 0.0, 0, Math.PI / 2, 0);
        this._mesh(rbox(0.015, 0.05, 0.012, 0.005), 'accent', head, 0.135, 0.04, 0.0, 0, Math.PI / 2, 0);
        this._mesh(rbox(0.05, 0.015, 0.012, 0.005), 'accent', head, -0.135, 0.04, 0.0, 0, Math.PI / 2, 0);
        this._mesh(rbox(0.015, 0.05, 0.012, 0.005), 'accent', head, -0.135, 0.04, 0.0, 0, Math.PI / 2, 0);
        break;
      case 'goggles':
        this._mesh(sph(0.13), 'suit', head, 0, -0.01, 0);
        this._mesh(rbox(0.28, 0.1, 0.3, 0.04), 'armor', head, 0, 0.08, 0.01);
        this._mesh(cyl(0.04, 0.04, 0.05), 'visor', head, -0.055, 0.02, -0.12, Math.PI / 2, 0, 0);
        this._mesh(cyl(0.04, 0.04, 0.05), 'visor', head, 0.055, 0.02, -0.12, Math.PI / 2, 0, 0);
        this._mesh(rbox(0.26, 0.025, 0.2, 0.01), 'dark', head, 0, 0.02, 0.0);
        break;
      case 'gasmask':
        this._mesh(rbox(0.27, 0.28, 0.29, 0.08), 'armor', head, 0, 0.02, 0);
        this._mesh(rbox(0.2, 0.06, 0.05, 0.02), 'visor', head, 0, 0.04, -0.14);
        this._mesh(rbox(0.14, 0.1, 0.1, 0.03), 'dark', head, 0, -0.08, -0.15);
        this._mesh(cyl(0.035, 0.04, 0.07), 'dark', head, -0.09, -0.1, -0.17, Math.PI / 2.5, 0, 0.4);
        this._mesh(cyl(0.035, 0.04, 0.07), 'dark', head, 0.09, -0.1, -0.17, Math.PI / 2.5, 0, -0.4);
        this._mesh(cyl(0.036, 0.036, 0.012), 'accent', head, -0.1, -0.11, -0.2, Math.PI / 2.5, 0, 0.4);
        this._mesh(cyl(0.036, 0.036, 0.012), 'accent', head, 0.1, -0.11, -0.2, Math.PI / 2.5, 0, -0.4);
        break;
      case 'hood':
        this._mesh(sph(0.13), 'dark', head, 0, 0, 0);
        this._mesh(cyl(0.05, 0.19, 0.34, 12), 'suit', head, 0, 0.02, 0.03, -0.25, 0, 0);
        this._mesh(rbox(0.2, 0.05, 0.05, 0.02), 'visor', head, 0, 0.0, -0.12);
        this._mesh(cyl(0.025, 0.025, 0.06), 'accent', head, 0.07, 0.0, -0.15, Math.PI / 2, 0, 0);
        break;
      case 'crest':
        this._mesh(rbox(0.27, 0.27, 0.29, 0.09), 'armor', head, 0, 0, 0);
        this._mesh(rbox(0.23, 0.07, 0.05, 0.025), 'visor', head, 0, 0.01, -0.135);
        this._mesh(rbox(0.03, 0.1, 0.3, 0.012), 'accent', head, 0, 0.15, 0.02);
        this._mesh(rbox(0.05, 0.06, 0.26, 0.02), 'dark', head, 0, 0.12, 0.02);
        break;
      default: // visor
        this._mesh(rbox(0.26, 0.27, 0.29, 0.1), 'armor', head, 0, 0, 0);
        this._mesh(rbox(0.235, 0.08, 0.05, 0.03), 'visor', head, 0, 0.0, -0.13);
        this._mesh(rbox(0.06, 0.06, 0.1, 0.02), 'dark', head, 0.14, -0.02, 0.0);
        this._mesh(cyl(0.008, 0.008, 0.18, 6), 'dark', head, 0.15, 0.12, 0.04);
        this._mesh(sph(0.012), 'accent', head, 0.15, 0.21, 0.04);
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
    this.root.traverse((o) => o.layers.set(layer));
  }

  setCloak(on) {
    if (this.cloaked === on) return;
    this.cloaked = on;
    const cm = getCloakMat();
    for (const m of this.meshes) {
      m.material = on ? cm : this.mats[m.userData.matKey];
      m.castShadow = !on;
    }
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
