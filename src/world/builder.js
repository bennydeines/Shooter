// Map construction kit. Maps are authored in code with these primitives; everything static is merged
// per material into a few draw calls, and colliders are registered in the CollisionWorld.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { StaticBatch, composeMatrix } from '../core/geom.js';
import { getMaterial, neon, solid, cloth } from '../core/materials.js';
import { mulberry32 } from '../core/noise.js';

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 20, 1);
const CYL8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1);
const SPH = new THREE.SphereGeometry(0.5, 24, 16);
const HEMI = new THREE.SphereGeometry(0.5, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2);
const RBOX = new RoundedBoxGeometry(1, 1, 1, 2, 0.08);

function wedgeGeometry() {
  // unit wedge: x [-.5,.5], y [0,1], z [-.5,.5], rising towards +z
  const v = [
    [-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5],
    [-0.5, 1, 0.5], [0.5, 1, 0.5],
  ];
  const faces = [
    [0, 2, 1], [0, 3, 2], // bottom
    [3, 4, 5], [3, 5, 2], // back (z=+.5)
    [0, 1, 5], [0, 5, 4], // slope
    [0, 4, 3], // left side
    [1, 2, 5], // right side
  ];
  const pos = [];
  for (const f of faces) for (const i of f) pos.push(...v[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}
const WEDGE = wedgeGeometry();

const DIR_ROT = { 'z+': 0, 'x+': Math.PI / 2, 'z-': Math.PI, 'x-': -Math.PI / 2 };

export class MapBuilder {
  constructor(world, seed = 7) {
    this.world = world;
    this.root = new THREE.Group();
    this.root.name = 'map';
    this.batch = new StaticBatch();
    this.spawns = [];
    this.points = [];
    this.pickups = [];
    this.lights = [];
    this.dynamic = [];
    this.navHints = [];
    this.rng = mulberry32(seed);
    this.lightBudget = 10;
  }

  rand(a = 0, b = 1) {
    return a + (b - a) * this.rng();
  }

  M(m) {
    return typeof m === 'string' ? getMaterial(m) : m;
  }

  // ------------------------------------------------------------------------------------------
  // Core primitives. Positions: x,z center; y bottom.
  // ------------------------------------------------------------------------------------------

  box(x, y, z, w, h, d, mat, o = {}) {
    const m = this.M(mat);
    const rot = o.rotY || 0;
    const geo = o.rounded ? RBOX : BOX;
    this.batch.add(geo, m, composeMatrix(x, y + h / 2, z, o.rotX || 0, rot, o.rotZ || 0, w, h, d), o);
    if (o.collide !== false) {
      if (rot && Math.abs(Math.sin(rot * 2)) > 1e-3) {
        const c = Math.abs(Math.cos(rot));
        const s = Math.abs(Math.sin(rot));
        const ex = (w * c + d * s) / 2;
        const ez = (w * s + d * c) / 2;
        this.world.addBox(x - ex, y, z - ez, x + ex, y + h, z + ez, o);
      } else {
        const swap = rot && Math.abs(Math.sin(rot)) > 0.5;
        const ex = (swap ? d : w) / 2;
        const ez = (swap ? w : d) / 2;
        this.world.addBox(x - ex, y, z - ez, x + ex, y + h, z + ez, o);
      }
    }
    return this;
  }

  /** Box from min/max corners. */
  slab(x0, y0, z0, x1, y1, z1, mat, o) {
    return this.box((x0 + x1) / 2, Math.min(y0, y1), (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), mat, o);
  }

  /** Collider only (invisible). */
  blocker(x, y, z, w, h, d, o = {}) {
    this.world.addBox(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, o);
  }

  /** Ramp rising toward dir ('x+','x-','z+','z-'); sx/sz are world extents. */
  ramp(x, y, z, sx, h, sz, dir, mat, o = {}) {
    const m = this.M(mat);
    const along = dir[0] === 'x';
    const lw = along ? sz : sx;
    const ld = along ? sx : sz;
    this.batch.add(WEDGE, m, composeMatrix(x, y, z, 0, DIR_ROT[dir], 0, lw, h, ld), o);
    if (o.collide !== false) {
      this.world.addBox(x - sx / 2, y, z - sz / 2, x + sx / 2, y + h, z + sz / 2, {
        ...o,
        ramp: { axis: dir[0], dir: dir[1] === '+' ? 1 : -1 },
      });
    }
    return this;
  }

  /** Stairs: visual steps, ramp collider. */
  stairs(x, y, z, sx, h, sz, dir, mat, o = {}) {
    const n = Math.max(2, Math.round(h / 0.22));
    const along = dir[0] === 'x';
    const len = along ? sx : sz;
    const sgn = dir[1] === '+' ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const sh = ((i + 1) / n) * h;
      const segLen = len / n;
      const off = -len / 2 + segLen * (i + 0.5);
      const cx = along ? x + off * sgn : x;
      const cz = along ? z : z + off * sgn;
      const w = along ? segLen : sx;
      const d = along ? sz : segLen;
      this.box(cx, y, cz, w + 0.001, sh, d + 0.001, mat, { ...o, collide: false });
    }
    if (o.collide !== false) {
      this.world.addBox(x - sx / 2, y, z - sz / 2, x + sx / 2, y + h, z + sz / 2, {
        ...o,
        ramp: { axis: dir[0], dir: sgn },
      });
    }
    return this;
  }

  cyl(x, y, z, r, h, mat, o = {}) {
    const m = this.M(mat);
    const r2 = o.rTop !== undefined ? o.rTop : r;
    let geo = CYL;
    if (o.segments === 8) geo = CYL8;
    if (r2 !== r) {
      geo = new THREE.CylinderGeometry(r2, r, 1, o.segments || 20, 1, false);
      this.batch.add(geo, m, composeMatrix(x, y + h / 2, z, o.rotX || 0, o.rotY || 0, o.rotZ || 0, 1, h, 1), o);
    } else {
      this.batch.add(geo, m, composeMatrix(x, y + h / 2, z, o.rotX || 0, o.rotY || 0, o.rotZ || 0, r * 2, h, r * 2), o);
    }
    if (o.collide !== false && !o.rotX && !o.rotZ) {
      const e = Math.max(r, r2) * (o.fullBox ? 1 : 0.85);
      this.world.addBox(x - e, y, z - e, x + e, y + h, z + e, o);
    }
    return this;
  }

  /** Horizontal pipe/cylinder along axis 'x' or 'z'. */
  pipe(x, y, z, r, len, axis, mat, o = {}) {
    const m = this.M(mat);
    const rx = axis === 'z' ? Math.PI / 2 : 0;
    const rz = axis === 'x' ? Math.PI / 2 : 0;
    this.batch.add(o.segments === 8 ? CYL8 : CYL, m, composeMatrix(x, y, z, rx, 0, rz, r * 2, len, r * 2), o);
    if (o.collide) {
      if (axis === 'x') this.world.addBox(x - len / 2, y - r, z - r, x + len / 2, y + r, z + r, o);
      else this.world.addBox(x - r, y - r, z - len / 2, x + r, y + r, z + len / 2, o);
    }
    return this;
  }

  sphere(x, y, z, r, mat, o = {}) {
    this.batch.add(SPH, this.M(mat), composeMatrix(x, y, z, 0, 0, 0, r * 2, r * 2, r * 2), o);
    if (o.collide) this.world.addBox(x - r * 0.75, y - r * 0.75, z - r * 0.75, x + r * 0.75, y + r * 0.75, z + r * 0.75, o);
    return this;
  }

  dome(x, y, z, r, mat, o = {}) {
    this.batch.add(HEMI, this.M(mat), composeMatrix(x, y, z, 0, 0, 0, r * 2, r * 2, r * 2), o);
    if (o.collide !== false) {
      // stacked boxes approximate hemisphere
      const layers = 4;
      for (let i = 0; i < layers; i++) {
        const y0 = (i / layers) * r;
        const y1 = ((i + 1) / layers) * r;
        const rr = Math.sqrt(Math.max(0, r * r - y0 * y0)) * 0.8;
        this.world.addBox(x - rr, y + y0, z - rr, x + rr, y + y1, z + rr, o);
      }
    }
    return this;
  }

  geo(geometry, mat, matrix, o = {}) {
    this.batch.add(geometry, this.M(mat), matrix, o);
    return this;
  }

  /** Add a standalone (non-merged) object, e.g. animated decoration. */
  object(obj, update) {
    this.root.add(obj);
    if (update) this.dynamic.push({ obj, update });
    return obj;
  }

  light(x, y, z, color, intensity = 30, distance = 18, o = {}) {
    if (this.lights.length >= this.lightBudget) return null;
    const l = new THREE.PointLight(color, intensity, distance, 2);
    l.position.set(x, y, z);
    l.userData.flicker = o.flicker || 0;
    l.userData.base = intensity;
    this.root.add(l);
    this.lights.push(l);
    return l;
  }

  // ------------------------------------------------------------------------------------------
  // Gameplay markers
  // ------------------------------------------------------------------------------------------

  spawn(x, y, z, yaw = 0, team = -1) {
    this.spawns.push({ x, y, z, yaw, team });
  }

  point(id, x, y, z, radius = 5) {
    this.points.push({ id, x, y, z, radius });
  }

  pickup(type, x, y, z, extra = {}) {
    this.pickups.push({ type, x, y, z, ...extra });
  }

  // ------------------------------------------------------------------------------------------
  // Prop library
  // ------------------------------------------------------------------------------------------

  crate(x, y, z, s = 1.2, rot = 0, mat = 'wood') {
    this.box(x, y, z, s, s, s, mat, { rotY: rot });
    // dark frame strips
    const fm = 'woodDark';
    const t = 0.08;
    this.box(x, y + s - t, z, s + 0.02, t, s + 0.02, fm, { rotY: rot, collide: false });
    this.box(x, y, z, s + 0.02, t, s + 0.02, fm, { rotY: rot, collide: false });
    return this;
  }

  crateStack(x, y, z, rot = 0, mat = 'wood') {
    this.crate(x, y, z, 1.3, rot, mat);
    this.crate(x + 1.35 * Math.cos(rot), y, z - 1.35 * Math.sin(rot), 1.3, rot + 0.1, mat);
    this.crate(x + 0.6 * Math.cos(rot), y + 1.3, z - 0.6 * Math.sin(rot), 1.2, rot - 0.15, mat);
  }

  barrel(x, y, z, mat = 'containerRed') {
    this.cyl(x, y, z, 0.42, 1.25, mat);
    this.cyl(x, y + 0.3, z, 0.44, 0.06, 'metalDark', { collide: false });
    this.cyl(x, y + 0.9, z, 0.44, 0.06, 'metalDark', { collide: false });
  }

  container(x, y, z, rotY = 0, mat = 'containerBlue', open = false) {
    const L = 6.1;
    const W = 2.45;
    const H = 2.6;
    const along = Math.abs(Math.sin(rotY)) > 0.5;
    const sx = along ? W : L;
    const sz = along ? L : W;
    if (!open) {
      this.box(x, y, z, L, H, W, mat, { rotY });
    } else {
      // hollow container you can walk through (open both ends)
      const t = 0.12;
      if (!along) {
        this.box(x, y, z - W / 2 + t / 2, L, H, t, mat);
        this.box(x, y, z + W / 2 - t / 2, L, H, t, mat);
        this.box(x, y + H - t, z, L, t, W, mat);
        this.box(x, y, z, L, 0.1, W, 'metalDark');
      } else {
        this.box(x - W / 2 + t / 2, y, z, t, H, L, mat);
        this.box(x + W / 2 - t / 2, y, z, t, H, L, mat);
        this.box(x, y + H - t, z, W, t, L, mat);
        this.box(x, y, z, W, 0.1, L, 'metalDark');
      }
    }
    // frame posts
    for (const sxs of [-1, 1]) {
      for (const szs of [-1, 1]) {
        this.box(x + sxs * (sx / 2 - 0.08), y, z + szs * (sz / 2 - 0.08), 0.18, H + 0.02, 0.18, 'metalDark', { collide: false });
      }
    }
    return { sx, sz, H };
  }

  sandbags(x, y, z, len = 3, rotY = 0) {
    const along = Math.abs(Math.sin(rotY)) > 0.5;
    const n = Math.max(2, Math.round(len / 0.6));
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < n - (row % 2); i++) {
        const off = -len / 2 + 0.3 + i * (len / n) + (row % 2) * 0.3;
        const bx = along ? x : x + off;
        const bz = along ? z + off : z;
        this.box(bx, y + row * 0.32, bz, along ? 0.55 : 0.6, 0.34, along ? 0.6 : 0.55, cloth(0x8a7a55), { rounded: true, collide: false });
      }
    }
    if (along) this.blocker(x, y, z, 0.6, 1.0, len);
    else this.blocker(x, y, z, len, 1.0, 0.6);
  }

  barrier(x, y, z, rotY = 0, mat = 'concrete') {
    // jersey barrier
    const along = Math.abs(Math.sin(rotY)) > 0.5;
    const L = 3;
    this.box(x, y, z, along ? 0.7 : L, 0.35, along ? L : 0.7, mat);
    this.box(x, y + 0.35, z, along ? 0.35 : L, 0.75, along ? L : 0.35, mat);
    this.box(x, y + 0.75, z, along ? 0.38 : L + 0.01, 0.12, along ? L + 0.01 : 0.38, 'hazard', { collide: false });
  }

  railing(x0, z0, x1, z1, y, mat = 'metalDark', h = 1.05) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ang = Math.atan2(z1 - z0, x1 - x0);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    this.batch.add(CYL8, this.M(mat), composeMatrix(cx, y + h, cz, 0, -ang, Math.PI / 2, 0.07, len, 0.07), { castShadow: true });
    this.batch.add(CYL8, this.M(mat), composeMatrix(cx, y + h * 0.55, cz, 0, -ang, Math.PI / 2, 0.05, len, 0.05), { castShadow: true });
    const posts = Math.max(2, Math.round(len / 1.6) + 1);
    for (let i = 0; i < posts; i++) {
      const t = i / (posts - 1);
      this.batch.add(CYL8, this.M(mat), composeMatrix(x0 + (x1 - x0) * t, y + h / 2, z0 + (z1 - z0) * t, 0, 0, 0, 0.07, h, 0.07), { castShadow: true });
    }
    const minX = Math.min(x0, x1) - 0.08;
    const maxX = Math.max(x0, x1) + 0.08;
    const minZ = Math.min(z0, z1) - 0.08;
    const maxZ = Math.max(z0, z1) + 0.08;
    this.world.addBox(minX, y, minZ, maxX, y + h, maxZ, { bulletProof: false, walkable: false });
  }

  lamp(x, y, z, color = 0xffd9a0, h = 5, armDir = 0, withLight = true) {
    this.cyl(x, y, z, 0.12, h, 'metalDark', { segments: 8 });
    this.cyl(x, y, z, 0.25, 0.4, 'metalDark', { segments: 8 });
    const ax = Math.cos(armDir) * 0.8;
    const az = Math.sin(armDir) * 0.8;
    this.box(x + ax / 2, y + h - 0.1, z + az / 2, Math.abs(ax) + 0.1, 0.1, Math.abs(az) + 0.1, 'metalDark', { collide: false });
    this.box(x + ax, y + h - 0.25, z + az, 0.5, 0.18, 0.5, 'metalDark', { collide: false });
    this.box(x + ax, y + h - 0.3, z + az, 0.4, 0.05, 0.4, neon(color, 6), { collide: false, castShadow: false });
    if (withLight) this.light(x + ax, y + h - 0.6, z + az, color, 25, 16);
  }

  neonSign(x, y, z, w, h, color, rotY = 0, frame = true) {
    const along = Math.abs(Math.sin(rotY)) > 0.5;
    if (frame) this.box(x, y, z, along ? 0.12 : w + 0.2, h + 0.2, along ? w + 0.2 : 0.12, 'metalDark', { collide: false });
    const off = 0.08;
    const nx = along ? (Math.cos(rotY) > 0 ? 0 : 0) : 0;
    // glowing bars that form an abstract sign
    const bars = Math.max(2, Math.floor(w / 0.9));
    for (let i = 0; i < bars; i++) {
      const t = (i + 0.5) / bars - 0.5;
      const bh = h * (0.35 + 0.6 * this.rng());
      const bx = along ? x + nx + Math.sign(Math.sin(rotY)) * off : x + t * w;
      const bz = along ? z + t * w : z + Math.sign(Math.cos(rotY)) * off;
      this.box(bx, y + (h - bh) / 2, bz, along ? 0.06 : w / bars * 0.55, bh, along ? w / bars * 0.55 : 0.06, neon(color, 5), { collide: false, castShadow: false });
    }
    this.box(along ? x + Math.sign(Math.sin(rotY)) * off : x, y - 0.02, along ? z : z + Math.sign(Math.cos(rotY)) * off, along ? 0.05 : w, 0.05, along ? w : 0.05, neon(color, 6), { collide: false, castShadow: false });
    this.box(along ? x + Math.sign(Math.sin(rotY)) * off : x, y + h - 0.03, along ? z : z + Math.sign(Math.cos(rotY)) * off, along ? 0.05 : w, 0.05, along ? w : 0.05, neon(color, 6), { collide: false, castShadow: false });
  }

  rock(x, y, z, s = 1.5, mat = 'rock', collide = true) {
    // Icosahedron is non-indexed: displace by a hash of the vertex position so shared corners stay
    // welded (otherwise the faces tear apart into shards).
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    const seed = this.rng() * 100;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const h = Math.sin(vx * 12.9898 + vy * 78.233 + vz * 37.719 + seed) * 43758.5453;
      const k = 0.78 + (h - Math.floor(h)) * 0.44;
      p.setXYZ(i, vx * k, vy * k * 0.7, vz * k);
    }
    g.computeVertexNormals();
    const ry = this.rng() * Math.PI * 2;
    this.batch.add(g, this.M(mat), composeMatrix(x, y + s * 0.35, z, 0, ry, 0, s, s, s));
    if (collide) this.world.addBox(x - s * 0.7, y, z - s * 0.7, x + s * 0.7, y + s * 0.9, z + s * 0.7);
  }

  tree(x, y, z, s = 1, leafMat = 'leaves') {
    const h = 4.5 * s;
    this.cyl(x, y, z, 0.25 * s, h, 'bark', { rTop: 0.15 * s, segments: 8 });
    const g = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 3; i++) {
      const r = (1.8 - i * 0.4) * s;
      const ly = y + h * 0.65 + i * 1.1 * s;
      this.geo(g, leafMat, composeMatrix(x + this.rand(-0.3, 0.3), ly, z + this.rand(-0.3, 0.3), 0, this.rng() * 6, 0, r, r * 0.8, r));
    }
  }

  palm(x, y, z, s = 1) {
    const h = 6 * s;
    const segs = 6;
    let px = x;
    let pz = z;
    const lean = this.rand(0, Math.PI * 2);
    const lx = Math.cos(lean) * 0.12 * s;
    const lz = Math.sin(lean) * 0.12 * s;
    for (let i = 0; i < segs; i++) {
      const sy = y + (h / segs) * i;
      this.batch.add(CYL8, this.M('bark'), composeMatrix(px, sy + h / segs / 2, pz, lz * 0.8, 0, -lx * 0.8, 0.36 * s * (1 - i * 0.06), h / segs + 0.05, 0.36 * s * (1 - i * 0.06)));
      px += lx * (1 + i * 0.3);
      pz += lz * (1 + i * 0.3);
    }
    this.world.addBox(x - 0.25, y, z - 0.25, x + 0.25, y + h, z + 0.25);
    const top = y + h;
    const frond = new THREE.PlaneGeometry(0.7 * s, 3.4 * s, 1, 4);
    const fp = frond.attributes.position;
    for (let i = 0; i < fp.count; i++) {
      const yy = fp.getY(i) / (3.4 * s) + 0.5;
      fp.setZ(i, -yy * yy * 1.3 * s);
      fp.setX(i, fp.getX(i) * (1 - Math.abs(yy - 0.45)));
    }
    frond.translate(0, 1.7 * s, 0);
    frond.computeVertexNormals();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + this.rng() * 0.3;
      this.geo(frond, 'leavesPalm', composeMatrix(px, top, pz, -1.1 - this.rng() * 0.3, a, 0, 1, 1, 1), { castShadow: true });
    }
  }

  /** Instanced decoration that isn't merged (grass tufts etc.). */
  scatter(geo, mat, positions, o = {}) {
    const im = new THREE.InstancedMesh(geo, this.M(mat), positions.length);
    const m = new THREE.Matrix4();
    positions.forEach((p, i) => {
      composeMatrix(p.x, p.y, p.z, p.rx || 0, p.ry || 0, 0, p.s || 1, p.sy || p.s || 1, p.s || 1, m);
      im.setMatrixAt(i, m);
    });
    im.castShadow = !!o.castShadow;
    im.receiveShadow = true;
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    this.root.add(im);
    return im;
  }

  /** Building shell with optional doorways and windows (hollow, enterable). */
  building(x, y, z, w, h, d, mat, o = {}) {
    const t = o.wall || 0.4;
    const doors = o.doors || []; // [{side:'n'|'s'|'e'|'w', at: offset, width}]
    const floorMat = o.floor || 'concrete';
    const roofMat = o.roof || mat;
    // floor
    this.box(x, y, z, w, 0.12, d, floorMat, { collide: true });
    // walls per side with door gaps
    const sides = {
      n: { cx: x, cz: z - d / 2 + t / 2, len: w, axis: 'x' },
      s: { cx: x, cz: z + d / 2 - t / 2, len: w, axis: 'x' },
      w: { cx: x - w / 2 + t / 2, cz: z, len: d, axis: 'z' },
      e: { cx: x + w / 2 - t / 2, cz: z, len: d, axis: 'z' },
    };
    for (const [k, sd] of Object.entries(sides)) {
      const gaps = doors.filter((dd) => dd.side === k).map((dd) => [dd.at - dd.width / 2, dd.at + dd.width / 2, dd.height || 2.6]);
      gaps.sort((a, b) => a[0] - b[0]);
      let cur = -sd.len / 2;
      const segs = [];
      for (const g of gaps) {
        if (g[0] > cur) segs.push([cur, g[0], 0, h]);
        // lintel above door
        segs.push([g[0], g[1], g[2], h]);
        cur = g[1];
      }
      if (cur < sd.len / 2) segs.push([cur, sd.len / 2, 0, h]);
      for (const s of segs) {
        const len = s[1] - s[0];
        if (len <= 0.01 || s[3] - s[2] <= 0.01) continue;
        const mid = (s[0] + s[1]) / 2;
        if (sd.axis === 'x') this.box(sd.cx + mid, y + s[2], sd.cz, len, s[3] - s[2], t, mat);
        else this.box(sd.cx, y + s[2], sd.cz + mid, t, s[3] - s[2], len, mat);
      }
    }
    if (o.roof !== false) this.box(x, y + h, z, w + 0.2, 0.3, d + 0.2, roofMat);
    if (o.trim) {
      this.box(x, y + h + 0.3, z - d / 2, w + 0.3, 0.25, 0.3, o.trim, { collide: false });
      this.box(x, y + h + 0.3, z + d / 2, w + 0.3, 0.25, 0.3, o.trim, { collide: false });
      this.box(x - w / 2, y + h + 0.3, z, 0.3, 0.25, d + 0.3, o.trim, { collide: false });
      this.box(x + w / 2, y + h + 0.3, z, 0.3, 0.25, d + 0.3, o.trim, { collide: false });
    }
  }

  /**
   * Enterable house with a flat walkable roof, parapets and external stairs.
   * o.stairs: face ('n'|'s'|'e'|'w') the stairs run along; o.up: +1/-1 direction the stairs rise.
   * Returns the roof top height.
   */
  house(cx, cz, w, d, h, mat, o = {}) {
    const y = o.y || 0;
    this.building(cx, y, cz, w, h, d, mat, { doors: o.doors || [], roof: o.roofMat || mat, floor: o.floor || 'concrete', trim: o.trim });
    const top = y + h + 0.3;
    const parH = o.parapet ?? 0.9;
    const face = o.stairs || 'n';
    const up = o.up || 1;
    const alongX = face === 'n' || face === 's';
    const half = alongX ? w / 2 : d / 2;
    const run = Math.min(half * 2 - 3.2, (top - y) * 1.7);
    const off = up * (half - 1.5); // landing centre offset along the face
    const out = face === 'n' || face === 'w' ? -1 : 1;
    const line = (alongX ? cz + out * (d / 2 + 1.1) : cx + out * (w / 2 + 1.1));
    const sMat = o.stairMat || 'metal';
    if (alongX) {
      const lx = cx + off;
      const sc = lx - up * (1.3 + run / 2);
      this.stairs(sc, y, line, run, top - y, 2.2, up > 0 ? 'x+' : 'x-', sMat);
      this.box(lx, top - 0.3, line, 2.6, 0.3, 2.2, sMat);
      this.box(lx + up * 1.1, y, line + out * 0.9, 0.3, top - 0.3 - y, 0.3, 'metalDark');
    } else {
      const lz = cz + off;
      const sc = lz - up * (1.3 + run / 2);
      this.stairs(line, y, sc, 2.2, top - y, run, up > 0 ? 'z+' : 'z-', sMat);
      this.box(line, top - 0.3, lz, 2.2, 0.3, 2.6, sMat);
      this.box(line + out * 0.9, y, lz + up * 1.1, 0.3, top - 0.3 - y, 0.3, 'metalDark');
    }
    if (parH > 0) {
      const pm = o.parapetMat || mat;
      // parapets with a gap where the landing meets the roof
      const seg = (fc) => {
        const ax = fc === 'n' || fc === 's';
        const L = ax ? w : d;
        const fix = fc === 'n' ? cz - d / 2 + 0.2 : fc === 's' ? cz + d / 2 - 0.2 : fc === 'w' ? cx - w / 2 + 0.2 : cx + w / 2 - 0.2;
        const parts = fc === face ? [[-L / 2, off - 1.4], [off + 1.4, L / 2]] : [[-L / 2, L / 2]];
        for (const [a, b2] of parts) {
          if (b2 - a < 0.2) continue;
          const mid = (a + b2) / 2;
          if (ax) this.box(cx + mid, top, fix, b2 - a, parH, 0.4, pm);
          else this.box(fix, top, cz + mid, 0.4, parH, b2 - a, pm);
        }
      };
      for (const fc of ['n', 's', 'e', 'w']) seg(fc);
    }
    return top;
  }

  /** Solid tower block with decorative windows (non-enterable, used as map boundary filler). */
  tower(x, y, z, w, h, d, mat, o = {}) {
    this.box(x, y, z, w, h, d, mat, o);
    const winMat = o.windowMat;
    if (winMat) {
      const rows = Math.floor(h / 3.2);
      const colsW = Math.floor(w / 2.4);
      const colsD = Math.floor(d / 2.4);
      for (let r = 1; r < rows; r++) {
        const wy = y + r * 3.2;
        for (let c = 0; c < colsW; c++) {
          if (this.rng() < (o.litChance ?? 0.55)) {
            const wx = x - w / 2 + (c + 0.5) * (w / colsW);
            const m = this.rng() < 0.75 ? winMat : 'black';
            this.box(wx, wy, z - d / 2 - 0.03, 1.2, 1.6, 0.06, m, { collide: false, castShadow: false });
            this.box(wx, wy, z + d / 2 + 0.03, 1.2, 1.6, 0.06, m, { collide: false, castShadow: false });
          }
        }
        for (let c = 0; c < colsD; c++) {
          if (this.rng() < (o.litChance ?? 0.55)) {
            const wz = z - d / 2 + (c + 0.5) * (d / colsD);
            const m = this.rng() < 0.75 ? winMat : 'black';
            this.box(x - w / 2 - 0.03, wy, wz, 0.06, 1.6, 1.2, m, { collide: false, castShadow: false });
            this.box(x + w / 2 + 0.03, wy, wz, 0.06, 1.6, 1.2, m, { collide: false, castShadow: false });
          }
        }
      }
    }
  }

  /** Transform a local offset (along length lx, across lz) by rotY. */
  _loc(x, z, rot, lx, lz) {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    return [x + lx * c + lz * s, z - lx * s + lz * c];
  }

  /** Vehicle. rotY 0 => length along x. style: 'car' | 'truck' | 'jeep' */
  car(x, y, z, rotY = 0, color = 0x30343c, style = 'car', glow = null) {
    const paint = solid(color, 0.25, 0.7);
    const along = Math.abs(Math.sin(rotY)) > 0.5;
    const L = style === 'truck' ? 6.5 : style === 'jeep' ? 4.2 : 4.6;
    const W = style === 'truck' ? 2.4 : 2.0;
    const bodyH = style === 'truck' ? 1.2 : 0.75;
    const lift = style === 'car' ? 0.32 : 0.5;
    const P = (lx, lz) => this._loc(x, z, rotY, lx, lz);
    let [px, pz] = P(0, 0);
    this.box(px, y + lift, pz, L, bodyH, W, paint, { rotY, collide: false });
    if (style === 'car') {
      [px, pz] = P(-0.25, 0);
      this.box(px, y + lift + bodyH, pz, 2.5, 0.62, W - 0.2, 'black', { rotY, collide: false });
      this.box(px, y + lift + bodyH + 0.6, pz, 2.3, 0.06, W - 0.25, paint, { rotY, collide: false });
    } else if (style === 'jeep') {
      [px, pz] = P(-0.6, 0);
      this.box(px, y + lift + bodyH, pz, 1.8, 0.08, W, 'metalDark', { rotY, collide: false });
      [px, pz] = P(0.4, 0);
      this.box(px, y + lift + bodyH, pz, 0.08, 0.6, W - 0.1, 'black', { rotY, collide: false });
    } else {
      [px, pz] = P(L / 2 - 1.1, 0);
      this.box(px, y + lift + bodyH, pz, 2.0, 1.2, W, paint, { rotY, collide: false });
      [px, pz] = P(L / 2 - 0.12, 0);
      this.box(px, y + lift + bodyH + 0.35, pz, 0.06, 0.7, W - 0.3, 'black', { rotY, collide: false });
      [px, pz] = P(-1.0, 0);
      this.box(px, y + lift + bodyH, pz, L - 2.4, 1.4, W, 'container', { rotY, collide: false });
    }
    const wr = style === 'car' ? 0.36 : 0.48;
    for (const lx of [-L / 2 + 0.9, L / 2 - 0.9]) {
      for (const lz of [-W / 2 + 0.1, W / 2 - 0.1]) {
        [px, pz] = P(lx, lz);
        this.pipe(px, y + wr, pz, wr, 0.3, along ? 'x' : 'z', 'rubber', { collide: false });
      }
    }
    // lights
    for (const lz of [-W / 2 + 0.3, W / 2 - 0.3]) {
      [px, pz] = P(L / 2 + 0.01, lz);
      this.box(px, y + lift + bodyH * 0.55, pz, along ? 0.35 : 0.05, 0.12, along ? 0.05 : 0.35, neon(0xfff4e0, 5), { collide: false, castShadow: false });
      [px, pz] = P(-L / 2 - 0.01, lz);
      this.box(px, y + lift + bodyH * 0.55, pz, along ? 0.35 : 0.05, 0.1, along ? 0.05 : 0.35, neon(0xff2030, 4), { collide: false, castShadow: false });
    }
    if (glow) {
      [px, pz] = P(0, 0);
      this.box(px, y + 0.12, pz, along ? W - 0.2 : L - 0.4, 0.04, along ? L - 0.4 : W - 0.2, neon(glow, 4), { collide: false, castShadow: false });
    }
    const totalH = style === 'truck' ? lift + bodyH + 1.4 : lift + bodyH + (style === 'car' ? 0.66 : 0.6);
    const ex = (along ? W : L) / 2;
    const ez = (along ? L : W) / 2;
    this.world.addBox(x - ex, y, z - ez, x + ex, y + totalH, z + ez);
  }

  /** Emissive billboard with procedural text. */
  billboard(x, y, z, w, h, rotY, text, colorA = '#ff2fa8', colorB = '#30e8ff', sub = '') {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = Math.round(512 * (h / w));
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, c.width, c.height);
    gr.addColorStop(0, '#080418');
    gr.addColorStop(1, '#14082a');
    g.fillStyle = gr;
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = colorB;
    g.lineWidth = 6;
    g.strokeRect(10, 10, c.width - 20, c.height - 20);
    for (let i = 0; i < 18; i++) {
      g.fillStyle = `rgba(255,255,255,${0.03 + this.rng() * 0.05})`;
      g.fillRect(0, this.rng() * c.height, c.width, 2);
    }
    g.fillStyle = colorA;
    g.font = `900 ${Math.round(c.height * 0.34)}px Orbitron, Arial Black, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = colorA;
    g.shadowBlur = 24;
    g.fillText(text, c.width / 2, c.height * (sub ? 0.42 : 0.5));
    if (sub) {
      g.fillStyle = colorB;
      g.shadowColor = colorB;
      g.font = `600 ${Math.round(c.height * 0.14)}px Rajdhani, Arial, sans-serif`;
      g.fillText(sub, c.width / 2, c.height * 0.75);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(2.2, 2.2, 2.2), fog: true });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(x, y + h / 2, z);
    mesh.rotation.y = rotY;
    this.root.add(mesh);
    // frame
    const back = new THREE.Vector3(0, 0, -0.12).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    const along = Math.abs(Math.sin(rotY)) > 0.5;
    this.box(x + back.x, y - 0.15, z + back.z, along ? 0.2 : w + 0.3, h + 0.3, along ? w + 0.3 : 0.2, 'metalDark', { collide: false });
    return mesh;
  }

  vending(x, y, z, rotY, color = 0x30e8ff) {
    const along = Math.abs(Math.sin(rotY)) > 0.5;
    this.box(x, y, z, along ? 0.8 : 1.1, 2.0, along ? 1.1 : 0.8, 'metalDark', { rotY: 0 });
    const f = new THREE.Vector3(0, 0, 0.41).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    this.box(x + f.x, y + 0.7, z + f.z, along ? 0.04 : 0.9, 1.1, along ? 0.9 : 0.04, neon(color, 2.5), { collide: false, castShadow: false });
  }

  dumpster(x, y, z, rotY = 0) {
    const along = Math.abs(Math.sin(rotY)) > 0.5;
    this.box(x, y, z, along ? 1.4 : 2.2, 1.3, along ? 2.2 : 1.4, 'containerGreen');
    this.box(x, y + 1.3, z, along ? 1.5 : 2.3, 0.08, along ? 2.3 : 1.5, 'metalDark', { collide: false });
  }

  awning(x, y, z, w, d, color, rotY = 0) {
    const along = Math.abs(Math.sin(rotY)) > 0.5;
    const sx = along ? d : w;
    const sz = along ? w : d;
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      this.cyl(x + ox * (sx / 2 - 0.1), y, z + oz * (sz / 2 - 0.1), 0.06, 2.5, 'woodDark', { segments: 8, collide: false });
    }
    this.blocker(x - (sx / 2 - 0.1), y, z - (sz / 2 - 0.1), 0.12, 2.5, 0.12);
    this.blocker(x + (sx / 2 - 0.1), y, z + (sz / 2 - 0.1), 0.12, 2.5, 0.12);
    this.box(x, y + 2.5, z, sx + 0.2, 0.06, sz + 0.2, cloth(color), { collide: false, rotZ: along ? 0.12 : 0, rotX: along ? 0 : 0.12 });
    // table
    this.box(x, y, z, sx * 0.8, 0.9, sz * 0.5, 'wood');
  }

  finalize() {
    this.batch.build(this.root);
    return this;
  }
}

export { neon, solid, cloth };
