// Procedural weapon models. Coordinate frame: grip (right hand) at origin, barrel along -Z, Y up, meters.
// Each model exposes userData: muzzle (Vector3), sightY/sightX (sight line), eyeZ (where the eye sits when aiming,
// measured along +Z from the grip), foregrip (left hand anchor) and named moving parts
// (slide, bolt, pump, mag, drum, barrels) for animation.
//
// Sights are built open: optics are hollow housings with thin glass and an emissive reticle on the sight line,
// iron sights are notch/aperture + post. Nothing solid may sit on the line between eye and reticle.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getTextureSet } from '../core/textures.js';

const PI = Math.PI;

let MATS = null;
function mats() {
  if (MATS) return MATS;
  const metal = getTextureSet('metal', false);
  const rubber = getTextureSet('rubber');
  const fabric = getTextureSet('fabric', false);
  const wood = getTextureSet('wood', false);
  const mk = (p) => new THREE.MeshStandardMaterial(p);
  const metalN = new THREE.Vector2(0.25, 0.25);
  const polyN = new THREE.Vector2(0.45, 0.45);
  const basic = (c, extra = {}) => new THREE.MeshBasicMaterial({ color: c, ...extra });
  MATS = {
    // hard-anodized aluminium (receivers, handguards, optics)
    black: mk({ color: 0x26282b, metalness: 0.55, roughness: 0.85, roughnessMap: metal.roughnessMap, normalMap: metal.normalMap, normalScale: metalN }),
    // phosphated / nitrided steel
    gunmetal: mk({ color: 0x35383d, metalness: 0.9, roughness: 0.9, roughnessMap: metal.roughnessMap, normalMap: metal.normalMap, normalScale: metalN }),
    steel: mk({ color: 0x6d7279, metalness: 1, roughness: 0.36 }),
    blued: mk({ color: 0x20252c, metalness: 1, roughness: 0.3 }),
    chrome: mk({ color: 0xc4c8cd, metalness: 1, roughness: 0.18 }),
    polymer: mk({ color: 0x1c1d1f, metalness: 0.05, roughness: 0.95, roughnessMap: rubber.roughnessMap, normalMap: rubber.normalMap, normalScale: polyN }),
    fde: mk({ color: 0x6b5c44, metalness: 0.05, roughness: 0.9, roughnessMap: rubber.roughnessMap, normalMap: rubber.normalMap, normalScale: polyN }),
    fdeMetal: mk({ color: 0x6f6149, metalness: 0.15, roughness: 0.8, roughnessMap: metal.roughnessMap, normalMap: metal.normalMap, normalScale: metalN }),
    odg: mk({ color: 0x4a5040, metalness: 0.05, roughness: 0.9, roughnessMap: rubber.roughnessMap, normalMap: rubber.normalMap, normalScale: polyN }),
    odgDark: mk({ color: 0x353a2e, metalness: 0.2, roughness: 0.7 }),
    rubber: mk({ color: 0x141414, metalness: 0, roughness: 0.97, roughnessMap: rubber.roughnessMap, normalMap: rubber.normalMap }),
    canvas: mk({ color: 0x555b45, metalness: 0, roughness: 1, normalMap: fabric.normalMap, roughnessMap: fabric.roughnessMap }),
    cord: mk({ color: 0x1b1d26, metalness: 0, roughness: 1, normalMap: fabric.normalMap, roughnessMap: fabric.roughnessMap }),
    ray: mk({ color: 0xd8d2c0, metalness: 0, roughness: 0.8 }),
    wood: mk({ color: 0x9c7c5e, map: wood.map, roughness: 0.85, roughnessMap: wood.roughnessMap, normalMap: wood.normalMap, metalness: 0 }),
    brass: mk({ color: 0xb5903f, metalness: 1, roughness: 0.32 }),
    copper: mk({ color: 0xa8653a, metalness: 1, roughness: 0.35 }),
    shellRed: mk({ color: 0x7e1d18, metalness: 0, roughness: 0.55 }),
    insertRed: mk({ color: 0xd8401c, emissive: 0x3a0c04, metalness: 0, roughness: 0.5 }),
    blade: mk({ color: 0xc2c6cb, metalness: 1, roughness: 0.22 }),
    // coated objective / ocular lenses of magnified optics (viewed from outside only)
    lens: mk({ color: 0x0d1b2c, metalness: 1, roughness: 0.06, envMapIntensity: 2 }),
    // see-through glass of red dots / holographic sights
    glass: mk({ color: 0xb0c8dc, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.09, depthWrite: false, envMapIntensity: 1.4 }),
    glassTint: mk({ color: 0x8aa2ff, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.13, depthWrite: false, envMapIntensity: 1.4 }),
    reticle: basic(new THREE.Color(2.0, 0.05, 0.03)),
    fiber: basic(new THREE.Color(1.9, 0.12, 0.04)),
    tritium: basic(new THREE.Color(0.3, 1.5, 0.42)),
    slot: basic(0x070707),
    bore: basic(0x000000),
  };
  return MATS;
}

/** Thick-walled tube (outer radius 0.5, inner radius 0.5*ratio, height 1) along Y. */
function pipeGeo(ratio) {
  const ri = 0.5 * ratio;
  const outer = prep(new THREE.CylinderGeometry(0.5, 0.5, 1, 28, 1, true));
  const inner = flip(prep(new THREE.CylinderGeometry(ri, ri, 1, 28, 1, true)));
  const capT = new THREE.RingGeometry(ri, 0.5, 28);
  capT.rotateX(-PI / 2);
  capT.translate(0, 0.5, 0);
  const capB = new THREE.RingGeometry(ri, 0.5, 28);
  capB.rotateX(PI / 2);
  capB.translate(0, -0.5, 0);
  return mergeGeometries([outer, inner, prep(capT), prep(capB)], false);
}

function flip(g) {
  for (const name of ['position', 'normal', 'uv']) {
    const a = g.attributes[name];
    const s = a.itemSize;
    for (let i = 0; i < a.count; i += 3) {
      for (let k = 0; k < s; k++) {
        const t = a.array[(i + 1) * s + k];
        a.array[(i + 1) * s + k] = a.array[(i + 2) * s + k];
        a.array[(i + 2) * s + k] = t;
      }
    }
  }
  const n = g.attributes.normal.array;
  for (let i = 0; i < n.length; i++) n[i] = -n[i];
  return g;
}

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  rbox: new RoundedBoxGeometry(1, 1, 1, 2, 0.12),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
  cyl24: new THREE.CylinderGeometry(0.5, 0.5, 1, 28),
  cyl8: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  cyl6: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  cone: new THREE.CylinderGeometry(0, 0.5, 1, 16),
  taper: new THREE.CylinderGeometry(0.5, 0.36, 1, 28),
  sph: new THREE.SphereGeometry(0.5, 16, 12),
  torus: new THREE.TorusGeometry(0.5, 0.12, 8, 24),
  ret_ring: new THREE.TorusGeometry(0.5, 0.05, 4, 40),
  circle: new THREE.CircleGeometry(0.5, 16),
};

function prep(g) {
  const n = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
  n.clearGroups();
  return n;
}

/** Extruded blade profile; u runs forward (-Z), v up, thickness along X. */
function bladeGeo(kind, len, h, thick) {
  const s = new THREE.Shape();
  if (kind === 'katana') {
    const c = len * 0.035; // sori (curvature)
    s.moveTo(0, -h / 2);
    s.quadraticCurveTo(len * 0.5, -h / 2 + c * 0.35, len * 0.92, -h * 0.32 + c);
    s.lineTo(len, h * 0.12 + c);
    s.quadraticCurveTo(len * 0.975, h * 0.5 + c, len * 0.9, h * 0.5 + c * 0.95);
    s.quadraticCurveTo(len * 0.5, h / 2 + c * 0.4, 0, h / 2);
    s.lineTo(0, -h / 2);
  } else {
    s.moveTo(0, -h * 0.45);
    s.lineTo(len * 0.6, -h * 0.45);
    s.quadraticCurveTo(len * 0.92, -h * 0.42, len, h * 0.16);
    s.lineTo(len * 0.7, h * 0.5);
    s.lineTo(0, h * 0.5);
    s.lineTo(0, -h * 0.45);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.45, bevelSize: thick * 0.4, bevelSegments: 1, curveSegments: 10 });
  g.translate(0, 0, -thick / 2);
  g.rotateY(PI / 2);
  return g;
}

class GunBuilder {
  constructor() {
    this.parts = new Map(); // part -> Map(matKey -> geos[])
    this.m = mats();
    this._mat = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
  }

  /** shape: key of G or a BufferGeometry. */
  add(shape, sx, sy, sz, x, y, z, mat, part = 'body', rx = 0, ry = 0, rz = 0) {
    const g = prep(typeof shape === 'string' ? G[shape] : shape);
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

  /** Cylinder along Z. */
  tube(r, len, x, y, z, mat, part, seg = 'cyl') {
    return this.add(seg, r * 2, len, r * 2, x, y, z, mat, part, PI / 2, 0, 0);
  }

  /** Thick-walled hollow tube along Z. */
  pipe(ro, ri, len, x, y, z, mat, part) {
    const key = 'pipe' + (ri / ro).toFixed(3);
    if (!G[key]) G[key] = pipeGeo(ri / ro);
    return this.add(key, ro * 2, len, ro * 2, x, y, z, mat, part, PI / 2, 0, 0);
  }

  /** Flat disc facing Z (bore, lens). */
  disc(r, x, y, z, mat = 'bore', part) {
    return this.add('cyl24', r * 2, 0.001, r * 2, x, y, z, mat, part, PI / 2, 0, 0);
  }

  /** Picatinny rail sitting on surface y; top of the rail is y + 0.009. */
  rail(len, y, z, w = 0.022, mat = 'black', part = 'body') {
    this.add('box', w * 0.78, 0.005, len, 0, y + 0.0025, z, mat, part);
    const n = Math.max(2, Math.floor(len / 0.01));
    for (let i = 0; i < n; i++) this.add('box', w, 0.0042, 0.0052, 0, y + 0.0068, z - len / 2 + (i + 0.5) * (len / n), mat, part);
    return this;
  }

  /** M-LOK slots on both sides of a handguard with half width hw. */
  mlok(hw, y, z0, n, step, len = 0.026, part = 'body') {
    for (let i = 0; i < n; i++) {
      const z = z0 - i * step;
      this.add('box', 0.0006, 0.0075, len, hw + 0.0003, y, z, 'slot', part);
      this.add('box', 0.0006, 0.0075, len, -hw - 0.0003, y, z, 'slot', part);
    }
    return this;
  }

  /** Holographic sight on a rail (base = rail top). Returns sight-line height. */
  holo(base, zc, x = 0, part = 'body') {
    const w = 0.034;
    const h = 0.027;
    const L = 0.072;
    const t = 0.0035;
    const clampH = 0.008;
    const bodyH = 0.015;
    const yb = base + clampH + bodyH;
    const sy = yb + h / 2;
    this.add('box', 0.026, clampH, 0.03, x, base + clampH / 2, zc, 'black', part);
    this.add('cyl', 0.01, 0.01, 0.01, x + 0.017, base + clampH / 2, zc, 'steel', part, 0, 0, PI / 2);
    this.add('rbox', w + 2 * t, bodyH, L + 0.028, x, base + clampH + bodyH / 2, zc + 0.012, 'black', part);
    // hood: two side walls + roof, window open front and back
    this.add('box', t, h + t, L, x - w / 2 - t / 2, sy + t / 2, zc, 'black', part);
    this.add('box', t, h + t, L, x + w / 2 + t / 2, sy + t / 2, zc, 'black', part);
    this.add('rbox', w + 2 * t, t * 1.5, L + 0.004, x, sy + h / 2 + t * 0.75, zc, 'black', part);
    this.add('box', w, h, 0.0012, x, sy, zc - L / 2 + 0.004, 'glass', part);
    this.add('box', w, h, 0.0012, x, sy, zc + L / 2 - 0.004, 'glass', part);
    // reticle: ring + centre dot, just behind the front window
    this.add('ret_ring', 0.0095, 0.0095, 0.0095, x, sy, zc - L / 2 + 0.0055, 'reticle', part);
    this.add('circle', 0.0021, 0.0021, 1, x, sy, zc - L / 2 + 0.0055, 'reticle', part);
    // buttons at the rear of the base
    this.add('box', 0.007, 0.006, 0.004, x - 0.009, base + clampH + bodyH * 0.5, zc + L / 2 + 0.026, 'rubber', part);
    this.add('box', 0.007, 0.006, 0.004, x + 0.009, base + clampH + bodyH * 0.5, zc + L / 2 + 0.026, 'rubber', part);
    return sy;
  }

  /** Open reflex sight (thin frame around a tilted glass). Returns sight-line height. */
  reflex(base, zc, x = 0, part = 'body') {
    const w = 0.028;
    const h = 0.022;
    const bodyH = 0.011;
    this.add('rbox', w + 0.008, bodyH, 0.048, x, base + bodyH / 2, zc, 'black', part);
    const yb = base + bodyH;
    const sy = yb + 0.002 + h / 2;
    const zf = zc - 0.017;
    const tilt = 0.1;
    this.add('box', 0.0035, h + 0.004, 0.009, x - w / 2 - 0.00175, sy, zf, 'black', part, tilt, 0, 0);
    this.add('box', 0.0035, h + 0.004, 0.009, x + w / 2 + 0.00175, sy, zf, 'black', part, tilt, 0, 0);
    this.add('rbox', w + 0.007, 0.004, 0.011, x, sy + h / 2 + 0.002, zf + 0.0012, 'black', part, tilt, 0, 0);
    this.add('box', w, h, 0.0012, x, sy, zf, 'glassTint', part, tilt, 0, 0);
    this.add('circle', 0.0026, 0.0026, 1, x, sy, zf + 0.0016, 'reticle', part);
    this.add('box', 0.007, 0.0045, 0.004, x, yb + 0.002, zc + 0.016, 'black', part); // emitter
    this.add('cyl', 0.008, 0.004, 0.008, x + w / 2 + 0.004, base + bodyH / 2, zc + 0.006, 'steel', part, 0, 0, PI / 2);
    return sy;
  }

  /** Tube-style red dot on a riser. Returns sight-line height. */
  tubeDot(base, zc, x = 0, part = 'body') {
    const ro = 0.019;
    const ri = 0.0155;
    const L = 0.052;
    const mountH = 0.011;
    const sy = base + mountH + ro;
    this.add('box', 0.024, mountH + 0.004, 0.032, x, base + (mountH + 0.004) / 2, zc, 'black', part);
    this.add('cyl', 0.009, 0.01, 0.009, x + 0.016, base + 0.004, zc, 'steel', part, 0, 0, PI / 2);
    this.pipe(ro, ri, L, x, sy, zc, 'black', part);
    this.pipe(ro + 0.0012, ri + 0.0005, 0.008, x, sy, zc - L / 2 + 0.004, 'black', part);
    this.pipe(ro + 0.0008, ri + 0.0008, 0.006, x, sy, zc + L / 2 - 0.003, 'rubber', part);
    this.add('cyl', 0.013, 0.012, 0.013, x, sy + ro + 0.005, zc + 0.002, 'black', part);
    this.add('cyl', 0.013, 0.012, 0.013, x + ro + 0.005, sy, zc + 0.002, 'black', part, 0, 0, PI / 2);
    this.add('cyl24', ri * 2, 0.001, ri * 2, x, sy, zc - L / 2 + 0.006, 'glassTint', part, PI / 2, 0, 0);
    this.add('circle', 0.0024, 0.0024, 1, x, sy, zc - L / 2 + 0.0075, 'reticle', part);
    return sy;
  }

  /** Magnified scope (used with a full-screen scope overlay when aiming). */
  scope({ y, z, len, tube = 0.015, obj = 0.024, eye = 0.021, base, rings }, part = 'body') {
    const zf = z - len / 2;
    const zr = z + len / 2;
    this.tube(tube, len * 0.6, 0, y, z, 'black', part, 'cyl24');
    const ol = len * 0.26;
    this.add('taper', obj * 2, ol, obj * 2, 0, y, zf + ol / 2, 'black', part, -PI / 2, 0, 0);
    const el = len * 0.22;
    this.add('taper', eye * 2, el, eye * 2, 0, y, zr - el / 2, 'black', part, PI / 2, 0, 0);
    this.pipe(obj + 0.0012, obj * 0.86, 0.012, 0, y, zf + 0.006, 'black', part);
    this.disc(obj * 0.87, 0, y, zf + 0.004, 'lens', part);
    this.pipe(eye + 0.002, eye * 0.78, 0.014, 0, y, zr - 0.007, 'rubber', part);
    this.disc(eye * 0.78, 0, y, zr - 0.005, 'lens', part);
    this.pipe(tube * 1.28, tube, 0.016, 0, y, zr - el - 0.008, 'gunmetal', part); // magnification ring
    const tz = z - len * 0.03;
    this.add('rbox', tube * 2.5, tube * 1.6, len * 0.17, 0, y, tz, 'black', part);
    this.add('cyl', 0.024, 0.02, 0.024, 0, y + tube + 0.01, tz, 'black', part);
    this.add('cyl', 0.026, 0.006, 0.026, 0, y + tube + 0.022, tz, 'gunmetal', part);
    this.add('cyl', 0.022, 0.018, 0.022, tube + 0.01, y, tz, 'black', part, 0, 0, PI / 2);
    this.add('cyl', 0.02, 0.014, 0.02, -tube - 0.008, y, tz, 'black', part, 0, 0, PI / 2);
    for (const rz of rings) {
      this.pipe(tube + 0.0035, tube, 0.016, 0, y, rz, 'black', part);
      const h = y - tube - base;
      this.add('box', 0.02, h + 0.002, 0.016, 0, base + h / 2, rz, 'black', part);
      this.add('box', 0.03, 0.007, 0.018, 0, base + 0.0035, rz, 'black', part);
    }
  }

  /** Rear aperture (ghost ring) on a small tower. */
  aperture(sy, z, baseY, x = 0, part = 'body') {
    this.pipe(0.0085, 0.0045, 0.005, x, sy, z, 'black', part);
    const top = sy - 0.0085 + 0.002;
    this.add('box', 0.012, top - baseY, 0.008, x, (top + baseY) / 2, z, 'black', part);
    this.add('box', 0.003, sy + 0.004 - baseY, 0.012, x - 0.0125, (baseY + sy + 0.004) / 2, z, 'black', part);
    this.add('box', 0.003, sy + 0.004 - baseY, 0.012, x + 0.0125, (baseY + sy + 0.004) / 2, z, 'black', part);
  }

  /** Front sight post on a tower, with protective wings. */
  frontPost(sy, z, baseY, x = 0, part = 'body') {
    const towerTop = sy - 0.009;
    this.add('box', 0.012, towerTop - baseY, 0.012, x, (towerTop + baseY) / 2, z, 'black', part);
    this.add('box', 0.0028, 0.009, 0.0035, x, sy - 0.0045, z, 'black', part);
    this.add('box', 0.0028, 0.013, 0.009, x - 0.0085, sy - 0.0025, z, 'black', part);
    this.add('box', 0.0028, 0.013, 0.009, x + 0.0085, sy - 0.0025, z, 'black', part);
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
        const mat = this.m[mk];
        const mesh = new THREE.Mesh(merged, mat);
        const solid = !mat.transparent && !mat.isMeshBasicMaterial;
        mesh.castShadow = solid;
        mesh.receiveShadow = solid;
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

// ---------------------------------------------------------------------------------------------
// Shared sub-assemblies
// ---------------------------------------------------------------------------------------------

function pistolGrip(b, z = 0.012, mat = 'polymer', rake = -0.32, panel = true) {
  b.add('rbox', 0.03, 0.105, 0.045, 0, -0.034, z, mat, 'body', rake, 0, 0);
  if (panel) b.add('box', 0.0306, 0.06, 0.03, 0, -0.04, z + 0.003, 'rubber', 'body', rake, 0, 0);
}

/** Trigger guard + trigger below a receiver whose bottom is at yb. */
function triggerGuard(b, z = -0.035, yb = 0.005, mat = 'black') {
  b.add('box', 0.011, 0.0035, 0.056, 0, yb - 0.017, z - 0.002, mat);
  b.add('box', 0.011, 0.02, 0.004, 0, yb - 0.008, z - 0.03, mat);
  b.add('box', 0.004, 0.016, 0.005, 0, yb - 0.007, z + 0.002, 'steel', 'body', 0.2, 0, 0);
}

/** Slotted flash hider starting at z0 going forward. Returns the muzzle z. */
function flashHider(b, y, z0, r = 0.011, len = 0.05) {
  b.tube(r, len, 0, y, z0 - len / 2, 'black', 'body', 'cyl8');
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2 + PI / 4;
    b.add('box', 0.0024, 0.0024, len * 0.55, Math.cos(a) * r * 0.94, y + Math.sin(a) * r * 0.94, z0 - len * 0.62, 'slot', 'body', 0, 0, a);
  }
  b.disc(r * 0.62, 0, y, z0 - len - 0.0006);
  return z0 - len;
}

/** Ported muzzle brake. Returns the muzzle z. */
function muzzleBrake(b, y, z0, r = 0.013, len = 0.06) {
  b.add('rbox', r * 2, r * 1.8, len, 0, y, z0 - len / 2, 'black');
  for (let i = 0; i < 3; i++) b.add('box', r * 2 + 0.0008, r * 1.05, len * 0.12, 0, y, z0 - len * (0.25 + i * 0.25), 'slot');
  b.disc(r * 0.55, 0, y, z0 - len - 0.0006);
  return z0 - len;
}

function barrelFlutes(b, r, y, z, len) {
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    b.add('box', 0.0016, 0.0016, len, Math.cos(a) * r, y + Math.sin(a) * r, z, 'slot', 'body', 0, 0, a);
  }
}

/** AR-pattern upper details: ejection port, deflector, forward assist, charging handle. */
function arUpperDetails(b, hw, yTop, zPort, zRear) {
  b.add('box', 0.0012, 0.016, 0.052, hw + 0.0004, yTop - 0.021, zPort, 'gunmetal');
  b.add('box', 0.004, 0.009, 0.012, hw + 0.0015, yTop - 0.01, zPort + 0.034, 'black');
  b.add('cyl8', 0.011, 0.024, 0.011, hw + 0.004, yTop - 0.016, zPort + 0.064, 'black', 'body', PI / 2, 0, 0);
  b.add('box', 0.03, 0.007, 0.012, 0, yTop - 0.004, zRear + 0.004, 'black');
  b.add('box', 0.008, 0.006, 0.03, 0, yTop - 0.004, zRear - 0.01, 'black');
}

// ---------------------------------------------------------------------------------------------
// Weapons
// ---------------------------------------------------------------------------------------------

const BUILDERS = {
  // ---------------- Secondaries ----------------
  pistol(b) {
    // slide with serrations, ejection port and 3-dot sights
    b.add('rbox', 0.026, 0.03, 0.19, 0, 0.058, -0.075, 'gunmetal', 'slide');
    for (let i = 0; i < 6; i++) b.add('box', 0.0268, 0.02, 0.0016, 0, 0.056, 0.012 - i * 0.0036, 'black', 'slide');
    for (let i = 0; i < 4; i++) b.add('box', 0.0268, 0.016, 0.0016, 0, 0.056, -0.132 - i * 0.0036, 'black', 'slide');
    b.add('box', 0.014, 0.0012, 0.036, 0.004, 0.0731, -0.045, 'slot', 'slide');
    b.add('box', 0.011, 0.0016, 0.03, 0.003, 0.0735, -0.046, 'steel', 'slide');
    b.add('box', 0.024, 0.003, 0.009, 0, 0.0745, 0.012, 'black', 'slide');
    b.add('box', 0.0085, 0.008, 0.009, -0.0075, 0.077, 0.012, 'black', 'slide');
    b.add('box', 0.0085, 0.008, 0.009, 0.0075, 0.077, 0.012, 'black', 'slide');
    b.add('box', 0.0035, 0.0076, 0.006, 0, 0.0768, -0.158, 'black', 'slide');
    b.add('circle', 0.0022, 0.0022, 1, 0, 0.0782, -0.1549, 'tritium', 'slide');
    b.add('circle', 0.002, 0.002, 1, -0.0075, 0.0776, 0.0166, 'tritium', 'slide');
    b.add('circle', 0.002, 0.002, 1, 0.0075, 0.0776, 0.0166, 'tritium', 'slide');
    b.tube(0.0068, 0.012, 0, 0.061, -0.171, 'steel', 'slide');
    b.disc(0.0045, 0, 0.061, -0.1772, 'bore', 'slide');
    // polymer frame, accessory rail, grip
    b.add('rbox', 0.028, 0.022, 0.165, 0, 0.034, -0.068, 'polymer');
    b.add('box', 0.022, 0.008, 0.045, 0, 0.019, -0.125, 'polymer');
    for (let i = 0; i < 3; i++) b.add('box', 0.0226, 0.0035, 0.004, 0, 0.0162, -0.11 - i * 0.012, 'slot');
    b.add('rbox', 0.03, 0.105, 0.046, 0, -0.03, 0.008, 'polymer', 'body', -0.36, 0, 0);
    b.add('box', 0.0306, 0.06, 0.032, 0, -0.035, 0.01, 'rubber', 'body', -0.36, 0, 0);
    b.add('rbox', 0.026, 0.018, 0.03, 0, 0.036, 0.03, 'polymer');
    b.add('box', 0.009, 0.004, 0.05, 0, 0.004, -0.05, 'polymer');
    b.add('box', 0.009, 0.024, 0.005, 0, 0.014, -0.076, 'polymer', 'body', 0.25, 0, 0);
    b.add('box', 0.004, 0.017, 0.005, 0, 0.016, -0.04, 'black', 'body', 0.2, 0, 0);
    b.add('box', 0.002, 0.004, 0.018, -0.0145, 0.041, -0.04, 'black');
    b.add('box', 0.002, 0.003, 0.008, -0.0145, 0.036, -0.07, 'black');
    // magazine (in the grip, drops on reload)
    b.add('box', 0.022, 0.1, 0.032, 0, -0.03, 0.006, 'gunmetal', 'mag', -0.36, 0, 0);
    b.add('rbox', 0.03, 0.01, 0.046, 0, -0.084, 0.028, 'polymer', 'mag', -0.36, 0, 0);
    const g = b.build();
    g.userData.muzzle = V(0, 0.061, -0.18);
    g.userData.sightY = 0.081;
    g.userData.eyeZ = 0.34;
    g.userData.foregrip = V(-0.015, -0.03, 0.0);
    g.userData.oneHand = true;
    return g;
  },

  revolver(b) {
    // frame: recoil shield, barrel shank, top strap with rear notch, bottom under the cylinder
    b.add('rbox', 0.03, 0.06, 0.022, 0, 0.048, 0.006, 'blued');
    b.add('rbox', 0.026, 0.036, 0.016, 0, 0.058, -0.053, 'blued');
    b.add('box', 0.02, 0.008, 0.07, 0, 0.079, -0.025, 'blued');
    b.add('box', 0.0065, 0.005, 0.01, -0.0055, 0.0855, 0.006, 'blued');
    b.add('box', 0.0065, 0.005, 0.01, 0.0055, 0.0855, 0.006, 'blued');
    b.add('box', 0.022, 0.01, 0.05, 0, 0.022, -0.025, 'blued');
    // barrel with full underlug, rib and ramp front sight with red insert
    b.add('rbox', 0.018, 0.03, 0.15, 0, 0.06, -0.135, 'blued');
    b.add('box', 0.008, 0.004, 0.15, 0, 0.077, -0.135, 'blued');
    b.add('box', 0.0028, 0.012, 0.018, 0, 0.0825, -0.2, 'blued');
    b.add('box', 0.003, 0.004, 0.0006, 0, 0.085, -0.1907, 'insertRed');
    b.disc(0.0045, 0, 0.063, -0.2105);
    // cylinder (rotates) with flutes and chamber mouths
    b.tube(0.02, 0.04, 0, 0.05, -0.025, 'blued', 'drum');
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2 + PI / 6;
      b.add('box', 0.005, 0.005, 0.03, Math.cos(a) * 0.0195, 0.05 + Math.sin(a) * 0.0195, -0.025, 'slot', 'drum', 0, 0, a);
      const c = a - PI / 6;
      b.disc(0.0045, Math.cos(c) * 0.0125, 0.05 + Math.sin(c) * 0.0125, -0.0452, 'bore', 'drum');
    }
    // hammer (kept below the sight line), grip, round trigger guard
    b.add('box', 0.0055, 0.014, 0.01, 0, 0.068, 0.02, 'blued', 'body', -0.4, 0, 0);
    b.add('rbox', 0.032, 0.1, 0.044, 0, -0.022, 0.03, 'wood', 'body', -0.42, 0, 0);
    b.add('box', 0.012, 0.03, 0.02, 0, 0.022, 0.012, 'blued', 'body', -0.42, 0, 0);
    b.add('torus', 0.034, 0.034, 0.034, 0, 0.012, -0.02, 'blued', 'body', 0, PI / 2, 0);
    b.add('box', 0.004, 0.018, 0.005, 0, 0.012, -0.012, 'steel', 'body', 0.2, 0, 0);
    const g = b.build({ drum: V(0, 0.05, -0.025) });
    g.userData.muzzle = V(0, 0.063, -0.212);
    g.userData.sightY = 0.088;
    g.userData.eyeZ = 0.34;
    g.userData.foregrip = V(-0.015, -0.03, 0.0);
    g.userData.oneHand = true;
    return g;
  },

  machinepistol(b) {
    b.add('rbox', 0.03, 0.034, 0.2, 0, 0.057, -0.072, 'gunmetal', 'slide');
    for (let i = 0; i < 5; i++) b.add('box', 0.0306, 0.022, 0.0016, 0, 0.056, 0.015 - i * 0.0036, 'black', 'slide');
    b.add('box', 0.008, 0.008, 0.008, -0.0072, 0.078, 0.018, 'black', 'slide');
    b.add('box', 0.008, 0.008, 0.008, 0.0072, 0.078, 0.018, 'black', 'slide');
    b.add('box', 0.0032, 0.008, 0.005, 0, 0.078, -0.162, 'black', 'slide');
    b.add('box', 0.0025, 0.009, 0.008, -0.0068, 0.0785, -0.162, 'black', 'slide');
    b.add('box', 0.0025, 0.009, 0.008, 0.0068, 0.0785, -0.162, 'black', 'slide');
    b.add('circle', 0.002, 0.002, 1, 0, 0.0795, -0.1594, 'tritium', 'slide');
    b.add('box', 0.0122, 0.0016, 0.04, 0.005, 0.0745, -0.06, 'slot', 'slide');
    b.add('rbox', 0.03, 0.028, 0.19, 0, 0.03, -0.065, 'polymer');
    b.tube(0.0068, 0.03, 0, 0.058, -0.187, 'steel');
    for (let i = 0; i < 3; i++) b.add('cyl', 0.0142, 0.0012, 0.0142, 0, 0.058, -0.19 - i * 0.004, 'slot', 'body', PI / 2, 0, 0);
    b.disc(0.0045, 0, 0.058, -0.2025);
    // integrated front grip
    b.add('rbox', 0.026, 0.075, 0.032, 0, -0.012, -0.135, 'polymer', 'body', 0.12, 0, 0);
    pistolGrip(b, 0.01, 'polymer', -0.25);
    triggerGuard(b, -0.045, 0.016, 'polymer');
    // extended magazine through the grip
    b.add('box', 0.022, 0.18, 0.03, 0, -0.068, 0.019, 'gunmetal', 'mag', -0.25, 0, 0);
    b.add('rbox', 0.028, 0.01, 0.038, 0, -0.159, 0.042, 'polymer', 'mag', -0.25, 0, 0);
    // folded wire stock on the right side
    b.tube(0.004, 0.17, 0.021, 0.04, -0.06, 'steel');
    b.add('rbox', 0.006, 0.07, 0.02, 0.021, 0.02, -0.15, 'polymer');
    const g = b.build();
    g.userData.muzzle = V(0, 0.058, -0.205);
    g.userData.sightY = 0.082;
    g.userData.eyeZ = 0.3;
    g.userData.foregrip = V(0, -0.03, -0.135);
    return g;
  },

  // ---------------- Primaries ----------------
  smg(b) {
    b.add('rbox', 0.04, 0.056, 0.26, 0, 0.05, -0.08, 'black');
    b.rail(0.22, 0.078, -0.08);
    b.add('box', 0.0012, 0.016, 0.045, 0.0206, 0.056, -0.05, 'slot');
    b.tube(0.0055, 0.13, -0.022, 0.07, -0.2, 'black');
    b.add('box', 0.014, 0.008, 0.01, -0.03, 0.072, -0.255, 'black');
    b.add('rbox', 0.044, 0.046, 0.15, 0, 0.046, -0.285, 'polymer');
    b.mlok(0.022, 0.045, -0.24, 3, 0.045);
    b.tube(0.008, 0.035, 0, 0.05, -0.3775, 'gunmetal');
    flashHider(b, 0.05, -0.395, 0.0105, 0.04);
    b.add('rbox', 0.032, 0.03, 0.05, 0, 0.012, -0.12, 'black');
    b.add('box', 0.0235, 0.16, 0.034, 0, -0.07, -0.124, 'gunmetal', 'mag', 0.06, 0, 0);
    b.add('rbox', 0.028, 0.01, 0.04, 0, -0.154, -0.129, 'polymer', 'mag', 0.06, 0, 0);
    pistolGrip(b, 0.012);
    triggerGuard(b, -0.035, 0.022);
    // collapsible stock
    b.add('rbox', 0.034, 0.04, 0.03, 0, 0.05, 0.065, 'black');
    b.tube(0.0045, 0.2, -0.012, 0.055, 0.17, 'steel');
    b.tube(0.0045, 0.2, 0.012, 0.055, 0.17, 'steel');
    b.add('rbox', 0.038, 0.1, 0.022, 0, 0.035, 0.275, 'rubber');
    b.add('rbox', 0.03, 0.02, 0.07, 0, 0.068, 0.25, 'polymer');
    const sy = b.tubeDot(0.087, -0.075);
    const g = b.build();
    g.userData.muzzle = V(0, 0.05, -0.437);
    g.userData.sightY = sy;
    g.userData.eyeZ = 0.24;
    g.userData.foregrip = V(0, 0.001, -0.29);
    return g;
  },

  ar(b) {
    b.add('rbox', 0.032, 0.05, 0.2, 0, 0.03, -0.05, 'black');
    b.add('rbox', 0.036, 0.04, 0.074, 0, -0.004, -0.112, 'black');
    b.add('rbox', 0.036, 0.038, 0.205, 0, 0.069, -0.058, 'black');
    b.rail(0.19, 0.088, -0.058);
    arUpperDetails(b, 0.018, 0.088, -0.05, 0.045);
    b.add('box', 0.002, 0.005, 0.014, -0.0165, 0.035, 0.0, 'gunmetal', 'body', 0.6, 0, 0);
    b.add('cyl', 0.009, 0.004, 0.009, 0.018, 0.012, -0.075, 'gunmetal', 'body', 0, 0, PI / 2);
    b.add('box', 0.002, 0.016, 0.01, -0.0185, 0.032, -0.06, 'gunmetal');
    // free-float M-LOK handguard
    b.add('rbox', 0.044, 0.046, 0.33, 0, 0.066, -0.325, 'black');
    b.rail(0.31, 0.089, -0.325);
    b.mlok(0.022, 0.064, -0.2, 5, 0.06);
    b.add('box', 0.0075, 0.0006, 0.026, 0, 0.0429, -0.26, 'slot');
    b.add('box', 0.0075, 0.0006, 0.026, 0, 0.0429, -0.38, 'slot');
    b.tube(0.0085, 0.11, 0, 0.066, -0.545, 'gunmetal');
    flashHider(b, 0.066, -0.6, 0.0105, 0.052);
    // curved magazine
    b.add('box', 0.0235, 0.1, 0.06, 0, -0.065, -0.114, 'gunmetal', 'mag', 0.1, 0, 0);
    b.add('box', 0.0235, 0.076, 0.06, 0, -0.1505, -0.13, 'gunmetal', 'mag', 0.3, 0, 0);
    b.add('rbox', 0.027, 0.01, 0.068, 0, -0.19, -0.142, 'polymer', 'mag', 0.3, 0, 0);
    pistolGrip(b, 0.012);
    triggerGuard(b, -0.035, 0.005);
    // buffer tube + collapsible stock
    b.tube(0.0145, 0.2, 0, 0.062, 0.14, 'black');
    b.add('rbox', 0.04, 0.062, 0.14, 0, 0.044, 0.23, 'polymer');
    b.add('rbox', 0.036, 0.022, 0.12, 0, 0.074, 0.22, 'polymer');
    b.add('rbox', 0.044, 0.095, 0.016, 0, 0.034, 0.303, 'rubber');
    b.add('box', 0.012, 0.02, 0.06, 0, 0.002, 0.2, 'polymer');
    const sy = b.holo(0.097, -0.075);
    const g = b.build();
    g.userData.muzzle = V(0, 0.066, -0.653);
    g.userData.sightY = sy;
    g.userData.eyeZ = 0.25;
    g.userData.foregrip = V(0, 0.02, -0.36);
    return g;
  },

  burst(b) {
    // bullpup: FDE shell, black handguard
    b.add('rbox', 0.05, 0.05, 0.56, 0, 0.06, -0.01, 'fde');
    b.add('rbox', 0.048, 0.064, 0.2, 0, 0.012, 0.17, 'fde');
    b.add('rbox', 0.05, 0.11, 0.018, 0, 0.03, 0.278, 'rubber');
    b.add('rbox', 0.046, 0.012, 0.15, 0, 0.09, 0.18, 'polymer');
    b.add('rbox', 0.04, 0.03, 0.09, 0, 0.022, -0.01, 'fde');
    pistolGrip(b, 0.012);
    b.add('box', 0.012, 0.005, 0.09, 0, -0.087, -0.02, 'fde');
    b.add('box', 0.012, 0.1, 0.008, 0, -0.038, -0.066, 'fde');
    b.add('box', 0.004, 0.016, 0.005, 0, 0.0, -0.035, 'steel', 'body', 0.2, 0, 0);
    b.add('rbox', 0.046, 0.048, 0.17, 0, 0.056, -0.36, 'black');
    b.mlok(0.023, 0.054, -0.31, 3, 0.05);
    b.rail(0.36, 0.085, -0.1);
    b.tube(0.0085, 0.05, 0, 0.058, -0.47, 'gunmetal');
    muzzleBrake(b, 0.058, -0.495, 0.012, 0.045);
    b.add('box', 0.0012, 0.016, 0.05, 0.0256, 0.06, 0.13, 'slot');
    b.add('box', 0.012, 0.01, 0.014, -0.031, 0.07, -0.22, 'black');
    // curved magazine behind the grip
    b.add('box', 0.0235, 0.09, 0.06, 0, -0.055, 0.13, 'polymer', 'mag', 0.1, 0, 0);
    b.add('box', 0.0235, 0.07, 0.06, 0, -0.133, 0.115, 'polymer', 'mag', 0.3, 0, 0);
    b.add('rbox', 0.027, 0.01, 0.068, 0, -0.17, 0.104, 'polymer', 'mag', 0.3, 0, 0);
    // reflex sight on a riser
    b.add('rbox', 0.026, 0.012, 0.05, 0, 0.1, -0.08, 'black');
    const sy = b.reflex(0.106, -0.08);
    const g = b.build();
    g.userData.muzzle = V(0, 0.058, -0.54);
    g.userData.sightY = sy;
    g.userData.eyeZ = 0.21;
    g.userData.foregrip = V(0, 0.01, -0.36);
    return g;
  },

  shotgun(b) {
    // receiver, barrel with vent rib and front bead
    b.add('rbox', 0.036, 0.058, 0.19, 0, 0.051, -0.035, 'blued');
    b.add('box', 0.0012, 0.02, 0.05, 0.0182, 0.06, -0.04, 'slot');
    b.tube(0.0115, 0.5, 0, 0.066, -0.38, 'blued');
    b.add('box', 0.008, 0.0025, 0.49, 0, 0.0795, -0.38, 'blued');
    b.add('box', 0.004, 0.006, 0.016, 0, 0.0828, -0.612, 'blued');
    b.add('sph', 0.0075, 0.0075, 0.0075, 0, 0.0868, -0.612, 'fiber');
    b.disc(0.0092, 0, 0.066, -0.6305);
    // magazine tube + cap
    b.tube(0.0105, 0.42, 0, 0.037, -0.34, 'blued');
    b.tube(0.012, 0.025, 0, 0.037, -0.555, 'gunmetal');
    // pump forend (wood) with grooves and action bars
    b.add('rbox', 0.044, 0.04, 0.17, 0, 0.036, -0.3, 'wood', 'pump');
    for (let i = 0; i < 7; i++) b.add('box', 0.0448, 0.03, 0.003, 0, 0.036, -0.245 - i * 0.018, 'slot', 'pump');
    b.add('box', 0.003, 0.004, 0.12, -0.014, 0.034, -0.17, 'steel', 'pump');
    b.add('box', 0.003, 0.004, 0.12, 0.014, 0.034, -0.17, 'steel', 'pump');
    // trigger plate, wood pistol grip and stock
    b.add('rbox', 0.03, 0.022, 0.1, 0, 0.012, -0.02, 'blued');
    triggerGuard(b, -0.035, 0.002, 'blued');
    pistolGrip(b, 0.014, 'wood', -0.32, false);
    b.add('rbox', 0.034, 0.05, 0.12, 0, 0.04, 0.115, 'wood');
    b.add('rbox', 0.04, 0.11, 0.18, 0, 0.005, 0.25, 'wood', 'body', 0.06, 0, 0);
    b.add('rbox', 0.042, 0.115, 0.018, 0, 0.003, 0.345, 'rubber', 'body', 0.06, 0, 0);
    // butt-stock shell carrier (left side)
    b.add('box', 0.004, 0.05, 0.12, -0.0215, 0.005, 0.25, 'canvas');
    for (let i = 0; i < 5; i++) {
      const z = 0.205 + i * 0.022;
      b.add('cyl', 0.019, 0.046, 0.019, -0.031, 0.008, z, 'shellRed');
      b.add('cyl', 0.0198, 0.012, 0.0198, -0.031, -0.021, z, 'brass');
    }
    const g = b.build({ pump: V(0, 0.036, -0.3) });
    g.userData.muzzle = V(0, 0.066, -0.632);
    g.userData.sightY = 0.0868;
    g.userData.eyeZ = 0.25;
    g.userData.foregrip = V(0, -0.009, -0.3);
    return g;
  },

  autoshotgun(b) {
    b.add('rbox', 0.046, 0.068, 0.3, 0, 0.056, -0.08, 'black');
    b.rail(0.26, 0.09, -0.08);
    b.add('box', 0.0012, 0.02, 0.06, 0.0236, 0.062, -0.04, 'slot');
    b.add('box', 0.014, 0.012, 0.016, 0.03, 0.066, -0.06, 'gunmetal');
    b.add('rbox', 0.05, 0.052, 0.2, 0, 0.054, -0.33, 'polymer');
    b.mlok(0.025, 0.052, -0.27, 4, 0.045);
    b.tube(0.0125, 0.1, 0, 0.062, -0.48, 'blued');
    b.tube(0.016, 0.045, 0, 0.062, -0.5525, 'black', 'body', 'cyl8');
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * PI * 2 + PI / 4;
      b.add('box', 0.006, 0.006, 0.008, Math.cos(a) * 0.013, 0.062 + Math.sin(a) * 0.013, -0.579, 'black');
    }
    b.disc(0.0095, 0, 0.062, -0.5755);
    // box magazine
    b.add('rbox', 0.034, 0.14, 0.075, 0, -0.045, -0.11, 'polymer', 'mag', 0.12, 0, 0);
    b.add('box', 0.0346, 0.1, 0.006, 0, -0.05, -0.095, 'black', 'mag', 0.12, 0, 0);
    b.add('rbox', 0.038, 0.012, 0.08, 0, -0.118, -0.119, 'black', 'mag', 0.12, 0, 0);
    b.add('rbox', 0.04, 0.03, 0.085, 0, 0.012, -0.108, 'black');
    pistolGrip(b, 0.012);
    triggerGuard(b, -0.035, 0.022);
    // folding skeleton stock
    b.add('rbox', 0.03, 0.03, 0.05, 0, 0.05, 0.095, 'black');
    b.add('box', 0.012, 0.012, 0.2, 0, 0.07, 0.19, 'polymer');
    b.add('box', 0.012, 0.012, 0.2, 0, 0.012, 0.19, 'polymer', 'body', -0.1, 0, 0);
    b.add('rbox', 0.04, 0.1, 0.03, 0, 0.035, 0.29, 'polymer');
    b.add('rbox', 0.042, 0.105, 0.012, 0, 0.035, 0.31, 'rubber');
    const sy = b.reflex(0.099, -0.07);
    const g = b.build();
    g.userData.muzzle = V(0, 0.062, -0.578);
    g.userData.sightY = sy;
    g.userData.eyeZ = 0.25;
    g.userData.foregrip = V(0, 0.009, -0.34);
    return g;
  },

  dmr(b) {
    b.add('rbox', 0.034, 0.055, 0.22, 0, 0.03, -0.05, 'fdeMetal');
    b.add('rbox', 0.038, 0.04, 0.085, 0, -0.004, -0.115, 'fdeMetal');
    b.add('rbox', 0.038, 0.042, 0.22, 0, 0.072, -0.06, 'fdeMetal');
    b.rail(0.2, 0.093, -0.06);
    arUpperDetails(b, 0.019, 0.093, -0.05, 0.05);
    b.add('rbox', 0.048, 0.05, 0.36, 0, 0.068, -0.35, 'black');
    b.rail(0.34, 0.093, -0.35);
    b.mlok(0.024, 0.066, -0.22, 6, 0.055);
    b.tube(0.0105, 0.22, 0, 0.068, -0.64, 'blued');
    barrelFlutes(b, 0.0104, 0.068, -0.65, 0.16);
    muzzleBrake(b, 0.068, -0.75, 0.0135, 0.06);
    b.add('box', 0.026, 0.12, 0.068, 0, -0.07, -0.117, 'gunmetal', 'mag', 0.08, 0, 0);
    b.add('rbox', 0.03, 0.01, 0.074, 0, -0.134, -0.122, 'polymer', 'mag', 0.08, 0, 0);
    pistolGrip(b, 0.012);
    triggerGuard(b, -0.035, 0.0025);
    // precision stock with cheek riser
    b.tube(0.0145, 0.16, 0, 0.064, 0.13, 'black');
    b.add('rbox', 0.042, 0.075, 0.2, 0, 0.042, 0.25, 'fde');
    b.add('rbox', 0.036, 0.02, 0.13, 0, 0.09, 0.23, 'fde');
    b.add('rbox', 0.046, 0.09, 0.016, 0, 0.035, 0.356, 'rubber');
    // folded bipod
    b.add('box', 0.008, 0.008, 0.16, -0.012, 0.035, -0.44, 'black');
    b.add('box', 0.008, 0.008, 0.16, 0.012, 0.035, -0.44, 'black');
    b.add('rbox', 0.03, 0.012, 0.03, 0, 0.038, -0.52, 'black');
    b.scope({ y: 0.14, z: -0.065, len: 0.27, tube: 0.015, obj: 0.0155, eye: 0.0195, base: 0.102, rings: [-0.115, -0.005] });
    const g = b.build();
    g.userData.muzzle = V(0, 0.068, -0.812);
    g.userData.sightY = 0.14;
    g.userData.eyeZ = 0.22;
    g.userData.foregrip = V(0, 0.023, -0.4);
    return g;
  },

  sniper(b) {
    // round action, bolt (animated), heavy barrel
    b.tube(0.0165, 0.22, 0, 0.07, -0.06, 'blued');
    b.rail(0.24, 0.0865, -0.05);
    b.add('box', 0.0012, 0.014, 0.06, 0.0168, 0.074, -0.03, 'slot');
    b.tube(0.0125, 0.035, 0, 0.07, 0.0675, 'blued', 'bolt');
    b.add('box', 0.048, 0.007, 0.007, 0.022, 0.062, 0.045, 'blued', 'bolt', 0, 0, -0.34);
    b.add('sph', 0.018, 0.018, 0.018, 0.045, 0.054, 0.045, 'black', 'bolt');
    b.tube(0.0125, 0.62, 0, 0.07, -0.48, 'blued');
    muzzleBrake(b, 0.07, -0.79, 0.016, 0.07);
    // chassis / stock
    b.add('rbox', 0.052, 0.046, 0.44, 0, 0.038, -0.37, 'odg');
    b.mlok(0.026, 0.036, -0.25, 5, 0.06);
    b.add('rbox', 0.05, 0.06, 0.2, 0, 0.032, -0.05, 'odg');
    b.add('rbox', 0.036, 0.05, 0.12, 0, 0.045, 0.1, 'odg');
    b.add('rbox', 0.044, 0.12, 0.22, 0, 0.025, 0.25, 'odg');
    b.add('rbox', 0.038, 0.022, 0.15, 0, 0.098, 0.24, 'polymer');
    b.add('rbox', 0.046, 0.125, 0.018, 0, 0.025, 0.366, 'rubber');
    b.add('box', 0.012, 0.04, 0.012, 0, -0.045, 0.3, 'black');
    pistolGrip(b, 0.02, 'odg', -0.22);
    triggerGuard(b, -0.03, 0.002);
    b.add('rbox', 0.03, 0.055, 0.09, 0, -0.012, -0.09, 'gunmetal', 'mag');
    b.add('box', 0.01, 0.01, 0.2, -0.014, 0.01, -0.48, 'black');
    b.add('box', 0.01, 0.01, 0.2, 0.014, 0.01, -0.48, 'black');
    b.add('rbox', 0.036, 0.014, 0.03, 0, 0.012, -0.585, 'black');
    b.scope({ y: 0.148, z: -0.05, len: 0.37, tube: 0.017, obj: 0.027, eye: 0.021, base: 0.0955, rings: [-0.12, 0.03] });
    const g = b.build({ bolt: V(0, 0.07, 0.045) });
    g.userData.muzzle = V(0, 0.07, -0.862);
    g.userData.sightY = 0.148;
    g.userData.eyeZ = 0.2;
    g.userData.foregrip = V(0, -0.005, -0.42);
    return g;
  },

  lmg(b) {
    b.add('rbox', 0.058, 0.085, 0.34, 0, 0.05, -0.08, 'black');
    b.add('rbox', 0.054, 0.018, 0.22, 0, 0.1, -0.09, 'gunmetal');
    b.add('box', 0.016, 0.006, 0.03, 0, 0.11, -0.19, 'gunmetal');
    b.add('box', 0.0012, 0.02, 0.05, -0.0296, 0.075, -0.1, 'slot');
    b.add('box', 0.0012, 0.018, 0.05, 0.0296, 0.05, -0.08, 'slot');
    b.add('box', 0.018, 0.012, 0.016, 0.036, 0.06, -0.2, 'gunmetal');
    b.add('rbox', 0.05, 0.048, 0.2, 0, 0.044, -0.35, 'polymer');
    b.mlok(0.025, 0.044, -0.3, 3, 0.05);
    b.tube(0.0125, 0.32, 0, 0.06, -0.57, 'blued');
    b.tube(0.008, 0.22, 0, 0.034, -0.52, 'gunmetal');
    b.add('rbox', 0.026, 0.04, 0.03, 0, 0.045, -0.6, 'gunmetal');
    flashHider(b, 0.06, -0.73, 0.013, 0.05);
    // folded carry handle
    b.add('box', 0.006, 0.012, 0.12, -0.024, 0.075, -0.5, 'polymer');
    b.add('box', 0.012, 0.012, 0.016, -0.016, 0.07, -0.47, 'black');
    // iron sights: rear ghost ring on the feed cover, front post on the barrel
    b.aperture(0.13, 0.005, 0.109);
    b.frontPost(0.13, -0.64, 0.072);
    // soft ammo pouch + belt (drops on reload)
    b.add('rbox', 0.075, 0.1, 0.12, -0.042, -0.048, -0.12, 'canvas', 'mag');
    b.add('box', 0.076, 0.01, 0.121, -0.042, -0.02, -0.12, 'black', 'mag');
    for (let i = 0; i < 6; i++) {
      const y = 0.008 + i * 0.011;
      b.tube(0.0048, 0.04, -0.035, y, -0.108, 'brass', 'mag');
      b.add('cone', 0.0096, 0.016, 0.0096, -0.035, y, -0.136, 'copper', 'mag', -PI / 2, 0, 0);
      b.add('box', 0.011, 0.003, 0.028, -0.035, y + 0.005, -0.108, 'gunmetal', 'mag');
    }
    pistolGrip(b, 0.012);
    triggerGuard(b, -0.035, 0.0075);
    b.add('rbox', 0.046, 0.095, 0.26, 0, 0.042, 0.22, 'polymer');
    b.add('rbox', 0.048, 0.1, 0.016, 0, 0.042, 0.356, 'rubber');
    b.add('box', 0.008, 0.008, 0.18, -0.012, 0.03, -0.55, 'black');
    b.add('box', 0.008, 0.008, 0.18, 0.012, 0.03, -0.55, 'black');
    const g = b.build();
    g.userData.muzzle = V(0, 0.06, -0.782);
    g.userData.sightY = 0.13;
    g.userData.eyeZ = 0.24;
    g.userData.foregrip = V(0, -0.001, -0.34);
    return g;
  },

  // 7.62 battle rifle (id kept for save-game compatibility)
  plasma(b) {
    b.add('rbox', 0.04, 0.062, 0.3, 0, 0.058, -0.07, 'gunmetal');
    b.add('rbox', 0.036, 0.012, 0.26, 0, 0.094, -0.07, 'gunmetal');
    b.add('box', 0.0012, 0.018, 0.06, 0.0206, 0.068, -0.05, 'slot');
    b.add('box', 0.012, 0.012, 0.016, -0.026, 0.075, -0.19, 'black');
    b.aperture(0.122, 0.05, 0.1);
    b.add('rbox', 0.048, 0.05, 0.24, 0, 0.055, -0.34, 'wood');
    for (let i = 0; i < 5; i++) b.add('box', 0.0488, 0.008, 0.02, 0, 0.062, -0.27 - i * 0.042, 'slot');
    b.tube(0.0105, 0.22, 0, 0.062, -0.57, 'blued');
    b.add('rbox', 0.024, 0.03, 0.03, 0, 0.068, -0.62, 'gunmetal');
    b.frontPost(0.122, -0.62, 0.083);
    flashHider(b, 0.062, -0.68, 0.0115, 0.055);
    b.add('box', 0.028, 0.13, 0.072, 0, -0.036, -0.12, 'gunmetal', 'mag', 0.1, 0, 0);
    b.add('box', 0.0288, 0.1, 0.008, 0, -0.04, -0.118, 'gunmetal', 'mag', 0.1, 0, 0);
    b.add('rbox', 0.032, 0.01, 0.078, 0, -0.105, -0.1275, 'gunmetal', 'mag', 0.1, 0, 0);
    pistolGrip(b, 0.012);
    triggerGuard(b, -0.035, 0.027);
    b.add('rbox', 0.042, 0.06, 0.1, 0, 0.06, 0.12, 'wood');
    b.add('rbox', 0.044, 0.115, 0.2, 0, 0.035, 0.25, 'wood', 'body', 0.06, 0, 0);
    b.add('rbox', 0.046, 0.12, 0.016, 0, 0.033, 0.355, 'rubber', 'body', 0.06, 0, 0);
    const g = b.build();
    g.userData.muzzle = V(0, 0.062, -0.736);
    g.userData.sightY = 0.122;
    g.userData.eyeZ = 0.24;
    g.userData.foregrip = V(0, 0.01, -0.36);
    return g;
  },

  grenadelauncher(b) {
    // revolver-type 40 mm launcher
    b.add('rbox', 0.064, 0.145, 0.014, 0, 0.0455, -0.034, 'black');
    b.add('rbox', 0.064, 0.145, 0.014, 0, 0.0455, -0.196, 'black');
    b.add('box', 0.02, 0.012, 0.176, 0, 0.11, -0.115, 'black');
    b.add('box', 0.016, 0.01, 0.176, 0, -0.02, -0.115, 'black');
    b.tube(0.058, 0.14, 0, 0.045, -0.115, 'odg', 'drum');
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2 + PI / 6;
      b.add('box', 0.008, 0.008, 0.11, Math.cos(a) * 0.057, 0.045 + Math.sin(a) * 0.057, -0.115, 'slot', 'drum', 0, 0, a);
    }
    b.tube(0.026, 0.3, 0, 0.077, -0.353, 'black');
    b.disc(0.021, 0, 0.077, -0.5035);
    b.rail(0.24, 0.103, -0.36, 0.02);
    b.add('rbox', 0.028, 0.085, 0.034, 0, 0.005, -0.36, 'polymer');
    b.add('rbox', 0.034, 0.04, 0.12, 0, 0.03, 0.02, 'black');
    pistolGrip(b, 0.012);
    triggerGuard(b, -0.02, 0.01);
    b.tube(0.0145, 0.2, 0, 0.045, 0.16, 'black');
    b.add('rbox', 0.04, 0.065, 0.14, 0, 0.03, 0.25, 'polymer');
    b.add('rbox', 0.034, 0.03, 0.1, 0, 0.075, 0.24, 'polymer');
    b.add('rbox', 0.044, 0.09, 0.016, 0, 0.03, 0.326, 'rubber');
    b.rail(0.12, 0.116, -0.115, 0.02);
    const sy = b.reflex(0.125, -0.115);
    const g = b.build({ drum: V(0, 0.045, -0.115) });
    g.userData.muzzle = V(0, 0.077, -0.505);
    g.userData.sightY = sy;
    g.userData.eyeZ = 0.24;
    g.userData.foregrip = V(0, 0.02, -0.36);
    return g;
  },

  // ---------------- Power weapons ----------------
  rocket(b) {
    b.tube(0.045, 1.0, 0, 0.09, -0.2, 'odg');
    b.pipe(0.05, 0.04, 0.05, 0, 0.09, 0.285, 'rubber');
    b.pipe(0.05, 0.04, 0.05, 0, 0.09, -0.685, 'rubber');
    b.disc(0.04, 0, 0.09, 0.3105);
    // warhead
    b.tube(0.038, 0.06, 0, 0.09, -0.73, 'odgDark', 'mag');
    b.add('cone', 0.076, 0.12, 0.076, 0, 0.09, -0.82, 'odgDark', 'mag', -PI / 2, 0, 0);
    b.add('cyl', 0.012, 0.03, 0.012, 0, 0.09, -0.885, 'steel', 'mag', PI / 2, 0, 0);
    b.add('rbox', 0.03, 0.03, 0.12, 0, 0.035, -0.02, 'black');
    pistolGrip(b, 0.012);
    triggerGuard(b, -0.03, 0.02);
    b.add('rbox', 0.028, 0.08, 0.034, 0, 0.005, -0.3, 'polymer');
    b.add('rbox', 0.03, 0.04, 0.12, 0, 0.035, 0.2, 'rubber');
    // offset optic on the left
    b.add('box', 0.03, 0.012, 0.05, -0.05, 0.12, -0.12, 'black');
    b.add('box', 0.012, 0.03, 0.04, -0.045, 0.105, -0.12, 'black');
    const sy = b.reflex(0.126, -0.12, -0.07);
    const g = b.build();
    g.userData.muzzle = V(0, 0.09, -0.7);
    g.userData.sightY = sy;
    g.userData.sightX = -0.07;
    g.userData.eyeZ = 0.22;
    g.userData.foregrip = V(0, 0.02, -0.3);
    return g;
  },

  // .50 anti-materiel rifle (id kept for save-game compatibility)
  railgun(b) {
    b.add('rbox', 0.056, 0.08, 0.36, 0, 0.06, -0.05, 'gunmetal');
    b.rail(0.32, 0.1, -0.06, 0.024);
    b.add('box', 0.0012, 0.022, 0.08, 0.0286, 0.07, -0.04, 'slot');
    b.add('box', 0.03, 0.014, 0.02, 0.04, 0.07, -0.16, 'gunmetal');
    b.add('rbox', 0.06, 0.06, 0.24, 0, 0.062, -0.35, 'black');
    b.mlok(0.03, 0.06, -0.28, 4, 0.05);
    b.tube(0.016, 0.42, 0, 0.07, -0.68, 'blued');
    barrelFlutes(b, 0.0158, 0.07, -0.68, 0.34);
    muzzleBrake(b, 0.07, -0.89, 0.024, 0.1);
    b.add('rbox', 0.04, 0.1, 0.09, 0, -0.025, -0.12, 'gunmetal', 'mag');
    pistolGrip(b, 0.012);
    triggerGuard(b, -0.035, 0.02);
    b.add('rbox', 0.05, 0.1, 0.2, 0, 0.055, 0.23, 'black');
    b.add('rbox', 0.042, 0.022, 0.13, 0, 0.115, 0.22, 'polymer');
    b.add('rbox', 0.054, 0.11, 0.02, 0, 0.055, 0.34, 'rubber');
    b.add('box', 0.014, 0.05, 0.014, 0, -0.015, 0.29, 'black');
    b.add('box', 0.012, 0.012, 0.24, -0.016, 0.03, -0.55, 'black');
    b.add('box', 0.012, 0.012, 0.24, 0.016, 0.03, -0.55, 'black');
    b.scope({ y: 0.162, z: -0.06, len: 0.38, tube: 0.017, obj: 0.029, eye: 0.021, base: 0.109, rings: [-0.14, 0.03] });
    const g = b.build();
    g.userData.muzzle = V(0, 0.07, -0.992);
    g.userData.sightY = 0.162;
    g.userData.eyeZ = 0.2;
    g.userData.foregrip = V(0, 0.017, -0.36);
    return g;
  },

  minigun(b) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2;
      b.tube(0.011, 0.72, Math.cos(a) * 0.034, 0.03 + Math.sin(a) * 0.034, -0.52, 'blued', 'barrels');
      b.disc(0.0055, Math.cos(a) * 0.034, 0.03 + Math.sin(a) * 0.034, -0.8805, 'bore', 'barrels');
    }
    b.pipe(0.05, 0.03, 0.022, 0, 0.03, -0.82, 'gunmetal', 'barrels');
    b.pipe(0.05, 0.03, 0.022, 0, 0.03, -0.5, 'gunmetal', 'barrels');
    b.tube(0.055, 0.12, 0, 0.03, -0.17, 'gunmetal', 'barrels', 'cyl24');
    b.add('rbox', 0.13, 0.13, 0.22, 0, 0.03, 0.0, 'black');
    b.tube(0.03, 0.12, 0.075, 0.06, -0.02, 'gunmetal');
    b.add('box', 0.05, 0.03, 0.18, 0.09, -0.02, 0.0, 'black');
    b.add('rbox', 0.12, 0.12, 0.16, 0.12, -0.09, 0.02, 'odg', 'mag');
    b.add('rbox', 0.03, 0.1, 0.03, -0.04, -0.06, 0.13, 'polymer');
    b.add('rbox', 0.03, 0.1, 0.03, 0.04, -0.06, 0.13, 'polymer');
    b.add('box', 0.11, 0.02, 0.02, 0, -0.01, 0.13, 'black');
    b.add('box', 0.02, 0.02, 0.18, 0, 0.12, -0.05, 'black');
    b.add('box', 0.016, 0.03, 0.016, 0, 0.1, -0.13, 'black');
    b.add('box', 0.016, 0.03, 0.016, 0, 0.1, 0.03, 'black');
    const g = b.build({ barrels: V(0, 0.03, -0.5) });
    g.userData.muzzle = V(0, 0.03, -0.885);
    g.userData.sightY = 0.15;
    g.userData.foregrip = V(-0.08, 0.1, -0.1);
    return g;
  },

  // ---------------- Melee ----------------
  knife(b) {
    b.add('rbox', 0.024, 0.03, 0.115, 0, 0, 0.005, 'rubber');
    for (let i = 0; i < 4; i++) b.add('box', 0.0246, 0.031, 0.003, 0, 0, -0.032 + i * 0.022, 'polymer');
    b.add('box', 0.008, 0.052, 0.01, 0, 0.002, -0.058, 'gunmetal');
    b.add('rbox', 0.022, 0.026, 0.014, 0, 0, 0.068, 'gunmetal');
    b.add(bladeGeo('knife', 0.17, 0.03, 0.0035), 1, 1, 1, 0, 0.0, -0.063, 'blade');
    const g = b.build();
    g.userData.muzzle = V(0, 0, -0.23);
    g.userData.sightY = 0.05;
    g.userData.foregrip = null;
    g.userData.melee = true;
    return g;
  },

  katana(b) {
    b.add('rbox', 0.028, 0.034, 0.25, 0, 0, 0.06, 'cord');
    for (let i = 0; i < 7; i++) b.add('box', 0.0286, 0.011, 0.011, 0, 0, 0.165 - i * 0.032, 'ray', 'body', PI / 4, 0, 0);
    b.add('rbox', 0.03, 0.036, 0.012, 0, 0, 0.19, 'blued');
    b.add('cyl', 0.075, 0.005, 0.065, 0, 0, -0.068, 'blued', 'body', PI / 2, 0, 0);
    b.add('box', 0.01, 0.034, 0.03, 0, 0.0, -0.085, 'brass');
    b.add(bladeGeo('katana', 0.7, 0.032, 0.0055), 1, 1, 1, 0, 0, -0.07, 'blade');
    const g = b.build();
    g.userData.muzzle = V(0, 0.02, -0.77);
    g.userData.sightY = 0.05;
    g.userData.foregrip = V(0, 0, 0.14);
    g.userData.melee = true;
    return g;
  },

  hammer(b) {
    b.add('cyl', 0.032, 0.78, 0.032, 0, 0, -0.27, 'wood', 'body', PI / 2, 0, 0);
    b.add('rbox', 0.038, 0.038, 0.12, 0, 0, 0.07, 'rubber');
    b.add('rbox', 0.062, 0.19, 0.062, 0, 0, -0.63, 'gunmetal');
    b.add('cyl', 0.056, 0.01, 0.056, 0, 0.098, -0.63, 'steel');
    b.add('cyl', 0.056, 0.01, 0.056, 0, -0.098, -0.63, 'steel');
    b.add('box', 0.064, 0.012, 0.03, 0, 0.0, -0.63, 'black');
    const g = b.build();
    g.userData.muzzle = V(0, 0, -0.66);
    g.userData.sightY = 0.05;
    g.userData.foregrip = V(0, 0, -0.15);
    g.userData.melee = true;
    return g;
  },

  // ---------------- Throwables ----------------
  frag(b) {
    b.add('sph', 0.062, 0.07, 0.062, 0, 0, 0, 'odg');
    b.add('cyl', 0.022, 0.02, 0.022, 0, 0.04, 0, 'gunmetal');
    b.add('box', 0.012, 0.075, 0.004, 0.02, 0.012, 0, 'steel', 'body', 0, 0, -0.25);
    b.add('torus', 0.024, 0.024, 0.024, -0.018, 0.048, 0, 'steel', 'body', 0, PI / 2, 0);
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
