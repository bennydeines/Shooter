// Geometry helpers: world-space box UV projection and static batching (merging by material).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _n = new THREE.Vector3();
const _p = new THREE.Vector3();

/** Re-project UVs in world space (geometry must already be transformed). Box/tri-planar style. */
export function applyWorldUV(geo, scale = 4, offset = 0) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  let uv = geo.attributes.uv;
  if (!uv || uv.count !== pos.count) {
    uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
    geo.setAttribute('uv', uv);
  }
  const inv = 1 / scale;
  for (let i = 0; i < pos.count; i++) {
    _p.fromBufferAttribute(pos, i);
    _n.fromBufferAttribute(nor, i);
    const ax = Math.abs(_n.x);
    const ay = Math.abs(_n.y);
    const az = Math.abs(_n.z);
    let u;
    let v;
    if (ay >= ax && ay >= az) {
      u = _p.x;
      v = _p.z;
    } else if (ax >= az) {
      u = _p.z * Math.sign(_n.x || 1);
      v = _p.y;
    } else {
      u = -_p.x * Math.sign(_n.z || 1);
      v = _p.y;
    }
    uv.setXY(i, u * inv + offset, v * inv + offset);
  }
  uv.needsUpdate = true;
  return geo;
}

export function prepGeometry(geo) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  // keep only position/normal/uv so all merge candidates share attribute layout
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  }
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.clearGroups();
  return g;
}

export class StaticBatch {
  constructor() {
    this.buckets = new Map();
  }

  /** Add a geometry transformed by matrix; worldUV re-projects UVs using material.userData.uvScale. */
  add(geometry, material, matrix, { castShadow = true, receiveShadow = true, worldUV = true } = {}) {
    let g = prepGeometry(geometry.clone());
    if (matrix) g.applyMatrix4(matrix);
    if (worldUV) applyWorldUV(g, material.userData.uvScale || 4);
    const cs = castShadow && !material.userData.noShadow;
    const key = material.uuid + (cs ? '_s' : '_n') + (receiveShadow ? 'r' : '');
    let b = this.buckets.get(key);
    if (!b) {
      b = { material, geos: [], castShadow: cs, receiveShadow };
      this.buckets.set(key, b);
    }
    b.geos.push(g);
  }

  build(parent) {
    const meshes = [];
    for (const b of this.buckets.values()) {
      if (!b.geos.length) continue;
      const merged = mergeGeometries(b.geos, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const mesh = new THREE.Mesh(merged, b.material);
      mesh.castShadow = b.castShadow;
      mesh.receiveShadow = b.receiveShadow;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      mesh.userData.staticShadow = true;
      parent.add(mesh);
      meshes.push(mesh);
      for (const g of b.geos) g.dispose();
    }
    this.buckets.clear();
    return meshes;
  }
}

export const tmpMatrix = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _t = new THREE.Vector3();

export function composeMatrix(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, out = tmpMatrix) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _t.set(x, y, z);
  _s.set(sx, sy, sz);
  return out.compose(_t, _q, _s);
}
