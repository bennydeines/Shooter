// Static collision world made of axis-aligned boxes and ramps (wedges), with a uniform XZ grid
// for broadphase, DDA raycasts and a step-up capable character controller.

const CELL = 4;
const OFF = 1024;
const key = (ix, iz) => (ix + OFF) * 4096 + (iz + OFF);
const EPS = 1e-4;

export class Collider {
  constructor(minX, minY, minZ, maxX, maxY, maxZ, opts = {}) {
    this.minX = minX;
    this.minY = minY;
    this.minZ = minZ;
    this.maxX = maxX;
    this.maxY = maxY;
    this.maxZ = maxZ;
    // ramp: { axis: 'x'|'z', dir: 1|-1 } rising towards +axis when dir=1
    this.ramp = opts.ramp || null;
    this.tag = opts.tag || 'world';
    this.bulletProof = opts.bulletProof !== false;
    this.walkable = opts.walkable !== false;
    this.id = -1;
    this.stamp = 0;
    if (this.ramp) {
      const len = this.ramp.axis === 'x' ? maxX - minX : maxZ - minZ;
      this.slopeK = (maxY - minY) / len;
    }
  }

  topAt(x, z) {
    if (!this.ramp) return this.maxY;
    let t;
    if (this.ramp.axis === 'x') t = (Math.min(Math.max(x, this.minX), this.maxX) - this.minX) / (this.maxX - this.minX);
    else t = (Math.min(Math.max(z, this.minZ), this.maxZ) - this.minZ) / (this.maxZ - this.minZ);
    if (this.ramp.dir < 0) t = 1 - t;
    return this.minY + t * (this.maxY - this.minY);
  }
}

export class CollisionWorld {
  constructor() {
    this.colliders = [];
    this.grid = new Map();
    this.stamp = 1;
    this.hit = { t: 0, nx: 0, ny: 0, nz: 0, collider: null, x: 0, y: 0, z: 0 };
    this.bounds = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };
    this.killY = -30;
    this._q = [];
  }

  add(c) {
    c.id = this.colliders.length;
    this.colliders.push(c);
    const x0 = Math.floor(c.minX / CELL);
    const x1 = Math.floor(c.maxX / CELL);
    const z0 = Math.floor(c.minZ / CELL);
    const z1 = Math.floor(c.maxZ / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const k = key(ix, iz);
        let arr = this.grid.get(k);
        if (!arr) {
          arr = [];
          this.grid.set(k, arr);
        }
        arr.push(c);
      }
    }
    return c;
  }

  /** Remove a dynamic collider (e.g. a destroyed barricade). */
  remove(c) {
    const x0 = Math.floor(c.minX / CELL);
    const x1 = Math.floor(c.maxX / CELL);
    const z0 = Math.floor(c.minZ / CELL);
    const z1 = Math.floor(c.maxZ / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const arr = this.grid.get(key(ix, iz));
        if (!arr) continue;
        const i = arr.indexOf(c);
        if (i >= 0) arr.splice(i, 1);
      }
    }
    const i = this.colliders.indexOf(c);
    if (i >= 0) this.colliders.splice(i, 1);
  }

  addBox(minX, minY, minZ, maxX, maxY, maxZ, opts) {
    return this.add(new Collider(minX, minY, minZ, maxX, maxY, maxZ, opts));
  }

  /** Collect colliders overlapping the given AABB (inclusive). */
  query(minX, minY, minZ, maxX, maxY, maxZ, out = this._q) {
    out.length = 0;
    const st = ++this.stamp;
    const x0 = Math.floor(minX / CELL);
    const x1 = Math.floor(maxX / CELL);
    const z0 = Math.floor(minZ / CELL);
    const z1 = Math.floor(maxZ / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const arr = this.grid.get(key(ix, iz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          if (c.stamp === st) continue;
          c.stamp = st;
          if (c.maxX < minX || c.minX > maxX || c.maxY < minY || c.minY > maxY || c.maxZ < minZ || c.minZ > maxZ) continue;
          out.push(c);
        }
      }
    }
    return out;
  }

  /** True when an upright box at feet position is free of solid geometry (ramps use their surface). */
  boxFree(x, y, z, r, h, ignoreFloorTol = 0.05) {
    const list = this.query(x - r, y, z - r, x + r, y + h, z + r);
    for (const c of list) {
      const top = c.topAt(x, z);
      if (top <= y + ignoreFloorTol) continue;
      if (c.minY >= y + h) continue;
      return false;
    }
    return true;
  }

  /** Highest walkable surface under (x,z) at or below maxY within radius r. Returns -Infinity if none. */
  groundAt(x, z, maxY, r = 0.3, minY = -1000) {
    const list = this.query(x - r, minY, z - r, x + r, maxY, z + r);
    let g = -Infinity;
    let gc = null;
    for (const c of list) {
      const top = c.topAt(x, z);
      if (top <= maxY + EPS && top > g) {
        g = top;
        gc = c;
      }
    }
    this.lastGround = gc;
    return g;
  }

  // ---------------------------------------------------------------------------------------------
  // Raycast
  // ---------------------------------------------------------------------------------------------

  rayCollider(c, ox, oy, oz, dx, dy, dz, maxT) {
    let tmin = 0;
    let tmax = maxT;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    // X slab
    if (Math.abs(dx) < 1e-9) {
      if (ox < c.minX || ox > c.maxX) return -1;
    } else {
      const inv = 1 / dx;
      let t1 = (c.minX - ox) * inv;
      let t2 = (c.maxX - ox) * inv;
      let n = -1;
      if (t1 > t2) {
        const tt = t1;
        t1 = t2;
        t2 = tt;
        n = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        nx = n;
        ny = 0;
        nz = 0;
      }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
    if (Math.abs(dy) < 1e-9) {
      if (oy < c.minY || oy > c.maxY) return -1;
    } else {
      const inv = 1 / dy;
      let t1 = (c.minY - oy) * inv;
      let t2 = (c.maxY - oy) * inv;
      let n = -1;
      if (t1 > t2) {
        const tt = t1;
        t1 = t2;
        t2 = tt;
        n = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        nx = 0;
        ny = n;
        nz = 0;
      }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
    if (Math.abs(dz) < 1e-9) {
      if (oz < c.minZ || oz > c.maxZ) return -1;
    } else {
      const inv = 1 / dz;
      let t1 = (c.minZ - oz) * inv;
      let t2 = (c.maxZ - oz) * inv;
      let n = -1;
      if (t1 > t2) {
        const tt = t1;
        t1 = t2;
        t2 = tt;
        n = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        nx = 0;
        ny = 0;
        nz = n;
      }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
    if (c.ramp) {
      // half-space: (y - minY) - k * s <= 0, s = distance along rise direction from low end
      const k = c.slopeK;
      let a = 0;
      let cc = 0;
      let e;
      if (c.ramp.axis === 'x') {
        if (c.ramp.dir > 0) {
          a = -k;
          e = -c.minY + k * c.minX;
        } else {
          a = k;
          e = -c.minY - k * c.maxX;
        }
      } else if (c.ramp.dir > 0) {
        cc = -k;
        e = -c.minY + k * c.minZ;
      } else {
        cc = k;
        e = -c.minY - k * c.maxZ;
      }
      const f0 = a * ox + oy + cc * oz + e;
      const den = a * dx + dy + cc * dz;
      if (Math.abs(den) < 1e-9) {
        if (f0 > 0) return -1;
      } else {
        const t = -f0 / den;
        if (den < 0) {
          if (t > tmin) {
            tmin = t;
            const l = Math.hypot(a, 1, cc);
            nx = a / l;
            ny = 1 / l;
            nz = cc / l;
          }
        } else if (t < tmax) tmax = t;
        if (tmin > tmax) return -1;
      }
    }
    if (tmin <= 0 && nx === 0 && ny === 0 && nz === 0) {
      // origin inside: report immediate hit facing back along ray
      this._nx = -dx;
      this._ny = -dy;
      this._nz = -dz;
      return 0;
    }
    this._nx = nx;
    this._ny = ny;
    this._nz = nz;
    return tmin;
  }

  /**
   * Raycast against world. Direction must be normalized. Returns hit object (shared) or null.
   * filter(collider) -> boolean to skip colliders.
   */
  raycast(ox, oy, oz, dx, dy, dz, maxT, bulletsOnly = false) {
    const st = ++this.stamp;
    let best = maxT;
    let bestC = null;
    let bnx = 0;
    let bny = 0;
    let bnz = 0;
    let ix = Math.floor(ox / CELL);
    let iz = Math.floor(oz / CELL);
    const stepX = dx > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    const tDX = Math.abs(dx) > 1e-9 ? Math.abs(CELL / dx) : Infinity;
    const tDZ = Math.abs(dz) > 1e-9 ? Math.abs(CELL / dz) : Infinity;
    let tMaxX = Math.abs(dx) > 1e-9 ? ((dx > 0 ? (ix + 1) * CELL : ix * CELL) - ox) / dx : Infinity;
    let tMaxZ = Math.abs(dz) > 1e-9 ? ((dz > 0 ? (iz + 1) * CELL : iz * CELL) - oz) / dz : Infinity;
    let tCell = 0;
    let guard = 0;
    while (tCell <= best && guard++ < 512) {
      const arr = this.grid.get(key(ix, iz));
      if (arr) {
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          if (c.stamp === st) continue;
          c.stamp = st;
          if (bulletsOnly && !c.bulletProof) continue;
          const t = this.rayCollider(c, ox, oy, oz, dx, dy, dz, best);
          if (t >= 0 && t < best) {
            best = t;
            bestC = c;
            bnx = this._nx;
            bny = this._ny;
            bnz = this._nz;
          }
        }
      }
      if (tMaxX < tMaxZ) {
        tCell = tMaxX;
        tMaxX += tDX;
        ix += stepX;
      } else {
        tCell = tMaxZ;
        tMaxZ += tDZ;
        iz += stepZ;
      }
      if (tCell === Infinity) break;
    }
    if (!bestC) return null;
    const h = this.hit;
    h.t = best;
    h.nx = bnx;
    h.ny = bny;
    h.nz = bnz;
    h.collider = bestC;
    h.x = ox + dx * best;
    h.y = oy + dy * best;
    h.z = oz + dz * best;
    return h;
  }

  lineOfSight(ax, ay, az, bx, by, bz) {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const d = Math.hypot(dx, dy, dz);
    if (d < 1e-6) return true;
    return !this.raycast(ax, ay, az, dx / d, dy / d, dz / d, d, true);
  }

  // ---------------------------------------------------------------------------------------------
  // Character controller. body: { pos:{x,y,z}, vel:{x,y,z}, radius, height, onGround, stepHeight }
  // ---------------------------------------------------------------------------------------------

  moveBody(b, dt) {
    const speed = Math.hypot(b.vel.x, b.vel.y, b.vel.z);
    const steps = Math.min(8, Math.max(1, Math.ceil((speed * dt) / 0.2)));
    const h = dt / steps;
    b.hitWall = false;
    for (let s = 0; s < steps; s++) {
      b.pos.x += b.vel.x * h;
      this._resolveAxis(b, 0);
      b.pos.z += b.vel.z * h;
      this._resolveAxis(b, 2);
      this._resolveVertical(b, h);
    }
    const bd = this.bounds;
    const r = b.radius;
    if (b.pos.x < bd.minX + r) b.pos.x = bd.minX + r;
    if (b.pos.x > bd.maxX - r) b.pos.x = bd.maxX - r;
    if (b.pos.z < bd.minZ + r) b.pos.z = bd.minZ + r;
    if (b.pos.z > bd.maxZ - r) b.pos.z = bd.maxZ - r;
  }

  _resolveAxis(b, axis) {
    const p = b.pos;
    const r = b.radius;
    const step = b.onGround ? b.stepHeight : b.stepHeight * 0.6;
    const list = this.query(p.x - r, p.y, p.z - r, p.x + r, p.y + b.height, p.z + r);
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.minY >= p.y + b.height - EPS) continue;
      const top = c.topAt(p.x, p.z);
      if (top <= p.y + step) continue;
      if (top <= p.y + EPS) continue;
      // overlap check with actual surface height (ramps)
      if (axis === 0) {
        const penL = p.x + r - c.minX;
        const penR = c.maxX - (p.x - r);
        if (penL <= 0 || penR <= 0) continue;
        if (penL < penR) p.x -= penL + EPS;
        else p.x += penR + EPS;
        if (b.vel.x !== 0) b.hitWall = true;
        b.vel.x = 0;
      } else {
        const penL = p.z + r - c.minZ;
        const penR = c.maxZ - (p.z - r);
        if (penL <= 0 || penR <= 0) continue;
        if (penL < penR) p.z -= penL + EPS;
        else p.z += penR + EPS;
        if (b.vel.z !== 0) b.hitWall = true;
        b.vel.z = 0;
      }
    }
  }

  _resolveVertical(b, h) {
    const p = b.pos;
    const r = b.radius * 0.92;
    const wasGround = b.onGround;
    const prevY = p.y;
    p.y += b.vel.y * h;
    // ceiling
    if (b.vel.y > 0) {
      const list = this.query(p.x - r, prevY + b.height - 0.05, p.z - r, p.x + r, p.y + b.height, p.z + r);
      for (const c of list) {
        if (c.minY >= prevY + b.height - 0.06 && c.minY < p.y + b.height) {
          p.y = c.minY - b.height - EPS;
          b.vel.y = 0;
        }
      }
    }
    const maxUp = Math.max(prevY, p.y) + (wasGround ? b.stepHeight : b.stepHeight * 0.6);
    const g = this.groundAt(p.x, p.z, maxUp, r, p.y - 2);
    b.groundCollider = null;
    if (g > -Infinity && p.y <= g + EPS && b.vel.y <= 0.01) {
      p.y = g;
      if (b.vel.y < 0) b.landVel = b.vel.y;
      b.vel.y = 0;
      b.onGround = true;
      b.groundCollider = this.lastGround;
    } else if (g > -Infinity && wasGround && b.vel.y <= 0 && p.y - g < 0.38) {
      p.y = g;
      b.vel.y = 0;
      b.onGround = true;
      b.groundCollider = this.lastGround;
    } else if (g > -Infinity && p.y < g && b.vel.y > 0 && g - p.y < b.stepHeight) {
      // rising into a step while jumping: lift onto it
      p.y = g;
      b.onGround = false;
    } else {
      b.onGround = false;
    }
  }
}
