// Automatic multi-level navigation grid generated from the collision world, with A* pathfinding.

const NEIGH = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

export const EDGE_WALK = 0;
export const EDGE_DROP = 1;
export const EDGE_JUMP = 2;

export class NavGrid {
  constructor(world, bounds, cell = 1) {
    this.world = world;
    this.cell = cell;
    this.minX = bounds.minX;
    this.minZ = bounds.minZ;
    this.nx = Math.floor((bounds.maxX - bounds.minX) / cell);
    this.nz = Math.floor((bounds.maxZ - bounds.minZ) / cell);
  }

  build() {
    const w = this.world;
    const { nx, nz, cell } = this;
    const cols = new Array(nx * nz);
    const xs = [];
    const ys = [];
    const zs = [];
    const colOf = [];
    const R = 0.36;
    const H = 1.7;
    for (let ix = 0; ix < nx; ix++) {
      for (let iz = 0; iz < nz; iz++) {
        const x = this.minX + (ix + 0.5) * cell;
        const z = this.minZ + (iz + 0.5) * cell;
        const list = w.query(x - 0.05, -60, z - 0.05, x + 0.05, 200, z + 0.05);
        const raw = [];
        for (const c of list) {
          if (!c.walkable) continue;
          if (c.tag === 'lava' || c.tag === 'kill') continue;
          raw.push(c.topAt(x, z));
        }
        raw.sort((a, b) => a - b);
        // merge surfaces that are stacked within a step height, keeping the top one
        // (e.g. ground 0 / sidewalk 0.15 / floor 0.27 -> one node at 0.27)
        const hs = [];
        for (const t of raw) {
          if (hs.length && t - hs[hs.length - 1] < 0.2) hs[hs.length - 1] = t;
          else hs.push(t);
        }
        const ids = [];
        for (const h of hs) {
          if (!w.boxFree(x, h, z, R, H, 0.3)) continue; // bodies step up 0.55, so a lip of up to 0.3 is fine
          // reject if ground under the footprint is actually hazardous
          const g = w.groundAt(x, z, h + 0.05, 0.2);
          if (w.lastGround && (w.lastGround.tag === 'lava' || w.lastGround.tag === 'kill')) continue;
          if (g < h - 0.3) continue;
          ids.push(xs.length);
          xs.push(x);
          ys.push(h);
          zs.push(z);
          colOf.push(ix * nz + iz);
        }
        cols[ix * nz + iz] = ids;
      }
    }
    this.cols = cols;
    const n = xs.length;
    this.count = n;
    this.x = Float32Array.from(xs);
    this.y = Float32Array.from(ys);
    this.z = Float32Array.from(zs);
    // edges
    const start = new Int32Array(n + 1);
    const to = [];
    const cost = [];
    const flags = [];
    for (let i = 0; i < n; i++) {
      start[i] = to.length;
      const ci = colOf[i];
      const ix = Math.floor(ci / nz);
      const iz = ci % nz;
      for (let k = 0; k < 8; k++) {
        const jx = ix + NEIGH[k][0];
        const jz = iz + NEIGH[k][1];
        if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
        const nb = cols[jx * nz + jz];
        if (!nb || !nb.length) continue;
        const diag = k >= 4;
        for (const j of nb) {
          const dy = ys[j] - ys[i];
          const mx = (xs[i] + xs[j]) / 2;
          const mz = (zs[i] + zs[j]) / 2;
          if (Math.abs(dy) <= 0.65) {
            if (diag) {
              // avoid corner cutting: both orthogonal neighbours must have a node at similar height
              if (!this._hasNear(ix + NEIGH[k][0], iz, ys[i], 0.7) || !this._hasNear(ix, iz + NEIGH[k][1], ys[i], 0.7)) continue;
            }
            const my = Math.max(ys[i], ys[j]);
            if (!w.boxFree(mx, my, mz, R * 0.9, H, 0.7)) continue;
            const g = w.groundAt(mx, mz, my + 0.4, 0.15);
            if (g < Math.min(ys[i], ys[j]) - 0.7) continue; // gap between
            to.push(j);
            cost.push(Math.hypot(xs[j] - xs[i], dy, zs[j] - zs[i]));
            flags.push(EDGE_WALK);
          } else if (!diag && dy < -0.65 && dy >= -7) {
            // drop down: need clear space above target up to our height
            if (!w.boxFree(xs[j], ys[j], zs[j], R, ys[i] - ys[j] + H, 0.1)) continue;
            to.push(j);
            cost.push(Math.hypot(xs[j] - xs[i], zs[j] - zs[i]) + 1.5 + -dy * 0.3);
            flags.push(EDGE_DROP);
          } else if (!diag && dy > 0.65 && dy <= 1.15) {
            if (!w.boxFree(xs[i], ys[i], zs[i], R, dy + H, 0.1)) continue;
            to.push(j);
            cost.push(Math.hypot(xs[j] - xs[i], zs[j] - zs[i]) + 2.5);
            flags.push(EDGE_JUMP);
          }
        }
      }
    }
    start[n] = to.length;
    this.eStart = start;
    this.eTo = Int32Array.from(to);
    this.eCost = Float32Array.from(cost);
    this.eFlag = Uint8Array.from(flags);
    // search scratch
    this.g = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.gen = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    this.curGen = 1;
    this.heap = new Int32Array(n * 4 + 16);
    this.heapF = new Float32Array(n * 4 + 16);
    this._computeIslands();
    return this;
  }

  _hasNear(ix, iz, y, tol) {
    if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) return false;
    const c = this.cols[ix * this.nz + iz];
    if (!c) return false;
    for (const j of c) if (Math.abs(this.y[j] - y) <= tol) return true;
    return false;
  }

  _computeIslands() {
    // largest strongly-connected-ish region (undirected walk connectivity) for random roaming targets
    const n = this.count;
    const comp = new Int32Array(n).fill(-1);
    let best = -1;
    let bestSize = 0;
    let cid = 0;
    const stack = [];
    for (let s = 0; s < n; s++) {
      if (comp[s] !== -1) continue;
      let size = 0;
      stack.push(s);
      comp[s] = cid;
      while (stack.length) {
        const i = stack.pop();
        size++;
        for (let e = this.eStart[i]; e < this.eStart[i + 1]; e++) {
          const j = this.eTo[e];
          if (comp[j] === -1) {
            comp[j] = cid;
            stack.push(j);
          }
        }
      }
      if (size > bestSize) {
        bestSize = size;
        best = cid;
      }
      cid++;
    }
    this.comp = comp;
    this.mainComp = best;
    this.mainNodes = [];
    for (let i = 0; i < n; i++) if (comp[i] === best) this.mainNodes.push(i);
  }

  /** Nearest node to a point; mainOnly restricts to the main connected region (reachable goals). */
  nearest(x, y, z, maxR = 4, mainOnly = false) {
    const cx = Math.floor((x - this.minX) / this.cell);
    const cz = Math.floor((z - this.minZ) / this.cell);
    let best = -1;
    let bestD = Infinity;
    for (let r = 0; r <= maxR; r++) {
      for (let ix = cx - r; ix <= cx + r; ix++) {
        for (let iz = cz - r; iz <= cz + r; iz++) {
          if (Math.max(Math.abs(ix - cx), Math.abs(iz - cz)) !== r) continue;
          if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) continue;
          const c = this.cols[ix * this.nz + iz];
          if (!c) continue;
          for (const j of c) {
            if (mainOnly && this.comp[j] !== this.mainComp) continue;
            const dy = this.y[j] - y;
            const vy = dy > 0.6 ? dy * 4 : Math.abs(dy) * 0.5;
            const d = Math.hypot(this.x[j] - x, this.z[j] - z) + vy;
            if (d < bestD) {
              bestD = d;
              best = j;
            }
          }
        }
      }
      if (best >= 0 && r >= 1) break;
    }
    return best;
  }

  randomNode(rng = Math.random) {
    if (!this.mainNodes.length) return -1;
    return this.mainNodes[Math.floor(rng() * this.mainNodes.length)];
  }

  /** A* search. Returns array of node indices (start..goal) or null. */
  findPath(a, b, maxIter = 6000) {
    if (a < 0 || b < 0) return null;
    if (a === b) return [a];
    const gen = ++this.curGen;
    const { g, parent, heap, heapF } = this;
    let hs = 0;
    const bx = this.x[b];
    const by = this.y[b];
    const bz = this.z[b];
    const h = (i) => Math.hypot(this.x[i] - bx, (this.y[i] - by) * 0.5, this.z[i] - bz);
    const push = (i, f) => {
      let k = hs++;
      heap[k] = i;
      heapF[k] = f;
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (heapF[p] <= heapF[k]) break;
        const ti = heap[p];
        heap[p] = heap[k];
        heap[k] = ti;
        const tf = heapF[p];
        heapF[p] = heapF[k];
        heapF[k] = tf;
        k = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      hs--;
      if (hs > 0) {
        heap[0] = heap[hs];
        heapF[0] = heapF[hs];
        let k = 0;
        for (;;) {
          const l = k * 2 + 1;
          const r = l + 1;
          let m = k;
          if (l < hs && heapF[l] < heapF[m]) m = l;
          if (r < hs && heapF[r] < heapF[m]) m = r;
          if (m === k) break;
          const ti = heap[m];
          heap[m] = heap[k];
          heap[k] = ti;
          const tf = heapF[m];
          heapF[m] = heapF[k];
          heapF[k] = tf;
          k = m;
        }
      }
      return top;
    };
    g[a] = 0;
    this.gen[a] = gen;
    parent[a] = -1;
    push(a, h(a));
    let iter = 0;
    let found = false;
    while (hs > 0 && iter++ < maxIter) {
      const i = pop();
      if (this.closed[i] === gen) continue;
      this.closed[i] = gen;
      if (i === b) {
        found = true;
        break;
      }
      for (let e = this.eStart[i]; e < this.eStart[i + 1]; e++) {
        const j = this.eTo[e];
        if (this.closed[j] === gen) continue;
        const ng = g[i] + this.eCost[e];
        if (this.gen[j] !== gen || ng < g[j]) {
          this.gen[j] = gen;
          g[j] = ng;
          parent[j] = i;
          if (hs < heap.length - 1) push(j, ng + h(j));
        }
      }
    }
    if (!found) return null;
    const path = [];
    let c = b;
    while (c !== -1) {
      path.push(c);
      c = parent[c];
    }
    path.reverse();
    return path;
  }

  edgeFlag(i, j) {
    for (let e = this.eStart[i]; e < this.eStart[i + 1]; e++) if (this.eTo[e] === j) return this.eFlag[e];
    return EDGE_WALK;
  }

  /** Straight walkable line test between two nodes (same-level walking only). */
  walkable(i, j) {
    const x0 = this.x[i];
    const z0 = this.z[i];
    const y0 = this.y[i];
    const x1 = this.x[j];
    const z1 = this.z[j];
    const y1 = this.y[j];
    const d = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.ceil(d / 0.5);
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const x = x0 + (x1 - x0) * t;
      const z = z0 + (z1 - z0) * t;
      const y = y0 + (y1 - y0) * t;
      const ix = Math.floor((x - this.minX) / this.cell);
      const iz = Math.floor((z - this.minZ) / this.cell);
      // check this cell and the cells the body might brush
      if (!this._hasNear(ix, iz, y, 0.6)) return false;
      const fx = (x - this.minX) / this.cell - ix;
      const fz = (z - this.minZ) / this.cell - iz;
      if (fx < 0.4 && !this._hasNear(ix - 1, iz, y, 0.6)) return false;
      if (fx > 0.6 && !this._hasNear(ix + 1, iz, y, 0.6)) return false;
      if (fz < 0.4 && !this._hasNear(ix, iz - 1, y, 0.6)) return false;
      if (fz > 0.6 && !this._hasNear(ix, iz + 1, y, 0.6)) return false;
    }
    return true;
  }

  /** Converts node path to waypoint list with flags, pulling the string where possible. */
  toWaypoints(path) {
    if (!path || !path.length) return [];
    const out = [];
    let i = 0;
    out.push({ x: this.x[path[0]], y: this.y[path[0]], z: this.z[path[0]], flag: EDGE_WALK });
    while (i < path.length - 1) {
      let j = i + 1;
      // extend while straight walk is possible
      const lim = Math.min(path.length - 1, i + 12);
      for (let k = lim; k > i + 1; k--) {
        let ok = true;
        for (let q = i; q < k; q++) {
          if (this.edgeFlag(path[q], path[q + 1]) !== EDGE_WALK) {
            ok = false;
            break;
          }
        }
        if (ok && this.walkable(path[i], path[k])) {
          j = k;
          break;
        }
      }
      const flag = this.edgeFlag(path[j - 1], path[j]);
      out.push({ x: this.x[path[j]], y: this.y[path[j]], z: this.z[path[j]], flag });
      i = j;
    }
    return out;
  }
}
