// Point-light slots: maps register any number of light *sources*; only a fixed number of real
// THREE.PointLights exist (so every material compiles once with a constant light count and the
// per-pixel cost stays bounded). Each frame the sources nearest to any view camera are assigned
// to the slots. Sources fade out as they approach the cut-off rank, so swaps never pop.
import * as THREE from 'three';

const FADE_BAND = 5; // metres over which a light fades out before losing its slot

export class LightSlots {
  constructor(parent, count) {
    this.sources = [];
    this.slots = [];
    this._sorted = [];
    this._frame = 0;
    for (let i = 0; i < count; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 2);
      l.position.set(0, -500, 0);
      parent.add(l);
      this.slots.push({ l, src: null });
    }
  }

  add(x, y, z, color, intensity, distance, flicker = 0) {
    const s = {
      pos: new THREE.Vector3(x, y, z),
      color: new THREE.Color(color),
      intensity,
      distance,
      flicker,
      score: 0,
      sel: -1,
    };
    this.sources.push(s);
    return s;
  }

  /** positions: array of Vector3 (view cameras). */
  update(positions) {
    const K = this.slots.length;
    if (!K) return;
    const frame = ++this._frame;
    const srcs = this.sources;
    const sorted = this._sorted;
    sorted.length = 0;
    for (const s of srcs) {
      let d = Infinity;
      for (const p of positions) {
        const dd = s.pos.distanceToSquared(p);
        if (dd < d) d = dd;
      }
      // bigger lights matter from further away
      s.score = Math.sqrt(d) - s.distance * 0.35;
      sorted.push(s);
    }
    sorted.sort((a, b) => a.score - b.score);
    const cut = sorted.length > K ? sorted[K].score : Infinity;
    const n = Math.min(K, sorted.length);
    for (let i = 0; i < n; i++) sorted[i].sel = frame;
    // keep stable assignments, free the rest
    for (const sl of this.slots) if (sl.src && sl.src.sel !== frame) sl.src = null;
    const taken = new Set();
    for (const sl of this.slots) if (sl.src) taken.add(sl.src);
    let fi = 0;
    for (let i = 0; i < n; i++) {
      const s = sorted[i];
      if (taken.has(s)) continue;
      while (fi < K && this.slots[fi].src) fi++;
      if (fi >= K) break;
      this.slots[fi].src = s;
    }
    for (const sl of this.slots) {
      const l = sl.l;
      const s = sl.src;
      if (!s) {
        l.intensity = 0;
        continue;
      }
      const fade = cut === Infinity ? 1 : Math.min(1, Math.max(0, (cut - s.score) / FADE_BAND));
      const flick = s.flicker ? 0.75 + Math.random() * 0.25 : 1;
      l.position.copy(s.pos);
      l.color.copy(s.color);
      l.distance = s.distance;
      l.intensity = s.intensity * fade * flick;
    }
  }

  dispose() {
    for (const sl of this.slots) sl.l.removeFromParent();
    this.slots.length = 0;
    this.sources.length = 0;
  }
}
