// Tactical equipment in the world: smoke clouds, fire, barbed wire, jammer zones, tripwires,
// motion sensors and steel barricades. All of them are owned by an actor and expire.
import * as THREE from 'three';
import { makeCanvasTexture } from '../core/textures.js';
import { Collider } from '../world/collision.js';

const _v = new THREE.Vector3();
const _c = new THREE.Color();

// ---------------------------------------------------------------------------------------------
// shared materials / textures
// ---------------------------------------------------------------------------------------------

let SMOKE_TEX = null;
function smokeTex() {
  if (SMOKE_TEX) return SMOKE_TEX;
  SMOKE_TEX = makeCanvasTexture(128, (g, s) => {
    g.clearRect(0, 0, s, s);
    // dense core with a soft edge, broken up by blobs so the outline is never a clean circle
    const base = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    base.addColorStop(0, 'rgba(235,235,235,0.95)');
    base.addColorStop(0.45, 'rgba(225,225,225,0.8)');
    base.addColorStop(0.75, 'rgba(215,215,215,0.25)');
    base.addColorStop(1, 'rgba(210,210,210,0)');
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 30; i++) {
      const a = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * s * 0.24;
      const x = s / 2 + Math.cos(a) * rr;
      const y = s / 2 + Math.sin(a) * rr;
      const rad = s * (0.13 + rnd() * 0.2);
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      const al = 0.14 + rnd() * 0.16;
      const sh = 205 + Math.floor(rnd() * 50);
      gr.addColorStop(0, `rgba(${sh},${sh},${sh},${al})`);
      gr.addColorStop(0.6, `rgba(${sh},${sh},${sh},${al * 0.5})`);
      gr.addColorStop(1, `rgba(${sh},${sh},${sh},0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
    }
  });
  return SMOKE_TEX;
}

let FIRE_TEX = null;
function fireTex() {
  if (FIRE_TEX) return FIRE_TEX;
  FIRE_TEX = makeCanvasTexture(128, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,170,60,0.95)');
    gr.addColorStop(0.45, 'rgba(255,90,20,0.55)');
    gr.addColorStop(0.8, 'rgba(120,30,5,0.25)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
  });
  return FIRE_TEX;
}

let FLAME_TEX = null;
function flameTex() {
  if (FLAME_TEX) return FLAME_TEX;
  FLAME_TEX = makeCanvasTexture(128, (g, s) => {
    g.clearRect(0, 0, s, s);
    g.globalCompositeOperation = 'lighter';
    // teardrop flame: wide hot base, narrow reddish tip (texture is drawn bottom-up)
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const y = s * (0.86 - t * 0.62);
      const r = s * (0.3 - t * 0.22);
      const gr = g.createRadialGradient(s / 2, y, 0, s / 2, y, r);
      const c = t < 0.35 ? '255,210,120' : t < 0.7 ? '255,140,50' : '230,70,20';
      gr.addColorStop(0, `rgba(${c},${0.55 - t * 0.3})`);
      gr.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
    }
  });
  return FLAME_TEX;
}

let STRIPE_TEX = null;
function stripeTex() {
  if (STRIPE_TEX) return STRIPE_TEX;
  STRIPE_TEX = makeCanvasTexture(64, (g, s) => {
    g.fillStyle = '#d8a818';
    g.fillRect(0, 0, s, s);
    g.fillStyle = '#16161a';
    for (let i = -2; i < 4; i++) {
      g.beginPath();
      g.moveTo(i * 22, s);
      g.lineTo(i * 22 + 11, s);
      g.lineTo(i * 22 + 11 + s, 0);
      g.lineTo(i * 22 + s, 0);
      g.fill();
    }
  });
  STRIPE_TEX.wrapS = STRIPE_TEX.wrapT = THREE.RepeatWrapping;
  return STRIPE_TEX;
}

let MATS = null;
function mats() {
  if (MATS) return MATS;
  MATS = {
    steel: new THREE.MeshStandardMaterial({ color: 0x5a5e62, metalness: 0.75, roughness: 0.42 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: 0x2c2f33, metalness: 0.7, roughness: 0.5 }),
    wire: new THREE.MeshStandardMaterial({ color: 0xa8aaac, metalness: 0.8, roughness: 0.3 }),
    od: new THREE.MeshStandardMaterial({ color: 0x3e4634, metalness: 0.2, roughness: 0.7 }),
    black: new THREE.MeshStandardMaterial({ color: 0x18191b, metalness: 0.3, roughness: 0.6 }),
    ledRed: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.15, 0.1) }),
    ledGreen: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 2.6, 0.5) }),
    cable: new THREE.MeshBasicMaterial({ color: 0x2a2a2a, transparent: true, opacity: 0.55 }),
  };
  return MATS;
}

function closestOnSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return Math.hypot(px - cx, pz - cz);
}

// ---------------------------------------------------------------------------------------------
// Smoke
// ---------------------------------------------------------------------------------------------

export class SmokeZone {
  constructor(game, pos, opts = {}) {
    this.game = game;
    this.kind = 'smoke';
    this.pos = pos.clone();
    this.r = opts.r || 4.3;
    this.life = opts.life || 15;
    this.t = 0;
    this.alive = true;
    this.center = this.pos.clone();
    this.center.y += this.r * 0.5;
    const q = game.renderer.quality;
    const n = q.particles < 0.5 ? 9 : 14;
    const theme = game.mapDef.theme;
    const col = new THREE.Color(0x9a9ea2).lerp(_c.set(theme.fog.color), 0.3);
    col.multiplyScalar(Math.min(1.1, Math.max(0.55, (theme.hemi?.intensity ?? 1) * 0.9)));
    this.group = new THREE.Group();
    this.sprites = [];
    let seed = Math.floor(Math.random() * 1e6) + 1;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) {
      const m = new THREE.SpriteMaterial({ map: smokeTex(), color: col, transparent: true, depthWrite: false, opacity: 0, rotation: rnd() * Math.PI * 2 });
      const s = new THREE.Sprite(m);
      const a = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * this.r * 0.55;
      const off = new THREE.Vector3(Math.cos(a) * rr, 0.35 + rnd() * this.r * 0.75, Math.sin(a) * rr);
      s.userData = { off, base: this.r * (1.15 + rnd() * 0.55), spin: (rnd() - 0.5) * 0.25, rise: 0.04 + rnd() * 0.08 };
      s.renderOrder = 5;
      this.group.add(s);
      this.sprites.push(s);
    }
    this.group.position.copy(this.pos);
    game.scene.add(this.group);
  }

  grow() {
    return 1 - Math.pow(1 - Math.min(1, this.t / 1.4), 3);
  }

  fade() {
    return Math.min(1, this.life / 2.5);
  }

  effR() {
    return this.r * this.grow() * (0.7 + 0.3 * this.fade());
  }

  /** Does the segment a→b pass through the opaque part of the cloud? */
  blocks(ax, ay, az, bx, by, bz) {
    if (this.fade() < 0.35 || this.t < 0.5) return false;
    const R = this.effR() * 0.9;
    const c = this.center;
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const l2 = dx * dx + dy * dy + dz * dz;
    if (l2 < 2.25) return false;
    const t = Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.y - ay) * dy + (c.z - az) * dz) / l2));
    const px = ax + dx * t - c.x;
    const py = ay + dy * t - c.y;
    const pz = az + dz * t - c.z;
    return px * px + py * py + pz * pz < R * R;
  }

  densityAt(p) {
    const R = this.effR();
    if (R < 0.3) return 0;
    const d = p.distanceTo(this.center);
    return Math.max(0, Math.min(1, (R - d) / (R * 0.4))) * this.fade();
  }

  update(dt) {
    this.t += dt;
    this.life -= dt;
    if (this.life <= 0) return this.destroy();
    const g = this.grow();
    const f = this.fade();
    for (const s of this.sprites) {
      const u = s.userData;
      const sc = u.base * (0.35 + 0.65 * g) * (1 + (1 - f) * 0.25);
      s.scale.set(sc, sc, 1);
      s.position.set(u.off.x * (0.4 + 0.6 * g), u.off.y * (0.5 + 0.5 * g) + this.t * u.rise, u.off.z * (0.4 + 0.6 * g));
      s.material.rotation += u.spin * dt;
      s.material.opacity = 0.97 * f * Math.min(1, this.t * 3);
    }
    // hiss of the canister in the first seconds
    if (this.t < 2.5) {
      const fx = this.game.effects;
      if (Math.random() < 0.6) fx.smoke.emit(this.pos.x, this.pos.y + 0.1, this.pos.z, (Math.random() - 0.5) * 3, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 3, 1.6, 0.4, 2.2, 0.62, 0.63, 0.64, 0.7, 0.7, 0.7, 0.6, -0.3, 1.2);
    }
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    this.game.scene.remove(this.group);
    for (const s of this.sprites) s.material.dispose();
  }
}

// ---------------------------------------------------------------------------------------------
// Fire (incendiary)
// ---------------------------------------------------------------------------------------------

export class FireZone {
  constructor(game, owner, pos, opts = {}) {
    this.game = game;
    this.kind = 'fire';
    this.owner = owner;
    this.team = owner ? owner.team : -1;
    this.pos = pos.clone();
    this.r = opts.r || 3.2;
    this.life = opts.life || 7;
    this.dps = opts.dps || 32;
    this.t = 0;
    this.tick = 0;
    this.lightT = 0;
    this.alive = true;
    this.mat = new THREE.MeshBasicMaterial({ map: fireTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(1.6, 1.1, 0.8), polygonOffset: true, polygonOffsetFactor: -2 });
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(this.r * 1.15, 28), this.mat);
    this.disc.rotation.x = -Math.PI / 2;
    this.disc.position.copy(this.pos);
    this.disc.position.y += 0.04;
    game.scene.add(this.disc);
    // flame tongues: flickering billboards anchored at the ground
    this.flames = [];
    const nf = game.renderer.quality.particles < 0.5 ? 5 : 9;
    for (let i = 0; i < nf; i++) {
      const m = new THREE.SpriteMaterial({ map: flameTex(), color: new THREE.Color(1.5, 1.2, 1), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const sp = new THREE.Sprite(m);
      sp.center.set(0.5, 0.08);
      const a = Math.random() * Math.PI * 2;
      const rr = Math.sqrt(Math.random()) * this.r * 0.8;
      sp.userData = { x: Math.cos(a) * rr, z: Math.sin(a) * rr, ph: Math.random() * 10, h: 0.9 + Math.random() * 0.9 };
      sp.position.set(this.pos.x + sp.userData.x, this.pos.y, this.pos.z + sp.userData.z);
      game.scene.add(sp);
      this.flames.push(sp);
    }
  }

  update(dt) {
    const g = this.game;
    this.t += dt;
    this.life -= dt;
    if (this.life <= 0) return this.destroy();
    const grow = Math.min(1, this.t * 3);
    const fade = Math.min(1, this.life / 1.2);
    const R = this.r * grow;
    this.mat.opacity = (0.75 + Math.sin(this.t * 23) * 0.08 + Math.sin(this.t * 37) * 0.06) * fade;
    this.disc.scale.setScalar(Math.max(0.05, grow));
    for (const sp of this.flames) {
      const u = sp.userData;
      const fl = 0.75 + Math.sin(this.t * 13 + u.ph) * 0.15 + Math.sin(this.t * 29 + u.ph * 2) * 0.1;
      const h = u.h * fl * grow * fade;
      sp.scale.set(h * 0.6, h, 1);
      sp.position.x = this.pos.x + u.x * grow;
      sp.position.z = this.pos.z + u.z * grow;
      sp.material.opacity = 0.85 * fade;
    }
    // embers and heat
    const fx = g.effects;
    const q = fx.q.particles;
    const n = R * R * 5 * q * dt * fade;
    let k = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
    while (k-- > 0) {
      const a = Math.random() * Math.PI * 2;
      const rr = Math.sqrt(Math.random()) * R * 0.95;
      const x = this.pos.x + Math.cos(a) * rr;
      const z = this.pos.z + Math.sin(a) * rr;
      const big = 0.18 + Math.random() * 0.3;
      fx.sparks.emit(x, this.pos.y + 0.1, z, (Math.random() - 0.5) * 0.6, 2 + Math.random() * 2.2, (Math.random() - 0.5) * 0.6, 0.35 + Math.random() * 0.35, big, big * 0.2, 4, 1.8, 0.5, 1.4, 0.3, 0.05, 1, -2, 1.5);
    }
    if (Math.random() < 6 * dt * q) {
      const a = Math.random() * Math.PI * 2;
      const rr = Math.random() * R;
      fx.smoke.emit(this.pos.x + Math.cos(a) * rr, this.pos.y + 0.8, this.pos.z + Math.sin(a) * rr, 0, 1.6, 0, 2.4, 0.6, 2.6, 0.12, 0.11, 0.1, 0.25, 0.24, 0.23, 0.55, -0.4, 0.8);
    }
    this.lightT -= dt;
    if (this.lightT <= 0) {
      this.lightT = 0.18;
      fx.light(_v.set(this.pos.x, this.pos.y + 0.8, this.pos.z), 0xff7a30, 14 * fade, 0.22, R * 4);
    }
    if (Math.floor(this.t) !== Math.floor(this.t - dt)) g.audio.play('fire', this.pos, { vol: 0.55, maxDist: 35, rateVar: 0.1 });
    // damage in ticks
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = 0.25;
    for (const a of g.actors) {
      if (!a.alive) continue;
      if (Math.abs(a.pos.y - this.pos.y) > 1.1) continue;
      if (Math.hypot(a.pos.x - this.pos.x, a.pos.z - this.pos.z) > R) continue;
      const self = a === this.owner;
      if (!self && this.owner && !g.isEnemy(this.owner, a) && !g.cfg.friendlyFire) continue;
      const dmg = this.dps * 0.25 * (self ? 0.5 : 1) * (this.owner ? this.owner.dmgScale : 1);
      g.applyDamage(a, dmg, this.owner, { weapon: 'Brandsatz', weaponId: 'molotov', dot: true, pos: a.pos.clone() });
    }
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    this.game.scene.remove(this.disc);
    this.disc.geometry.dispose();
    this.mat.dispose();
    for (const sp of this.flames) {
      this.game.scene.remove(sp);
      sp.material.dispose();
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Barbed wire (concertina coil along a line)
// ---------------------------------------------------------------------------------------------

class HelixCurve extends THREE.Curve {
  constructor(len, rad, turns) {
    super();
    this.len = len;
    this.rad = rad;
    this.turns = turns;
  }

  getPoint(t, out = new THREE.Vector3()) {
    const a = t * this.turns * Math.PI * 2;
    return out.set((t - 0.5) * this.len, this.rad + Math.sin(a) * this.rad, Math.cos(a) * this.rad);
  }
}

export class WireZone {
  constructor(game, owner, pos, dir, opts = {}) {
    this.game = game;
    this.kind = 'wire';
    this.owner = owner;
    this.team = owner.team;
    this.pos = pos.clone();
    this.len = opts.len || 5;
    this.r = 0.85;
    this.life = opts.life || 16;
    this.t = 0;
    this.alive = true;
    // wire runs across the thrower's view direction
    const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    this.a = this.pos.clone().addScaledVector(side, -this.len / 2);
    this.b = this.pos.clone().addScaledVector(side, this.len / 2);
    const m = mats();
    const grp = new THREE.Group();
    const coil = new THREE.Mesh(new THREE.TubeGeometry(new HelixCurve(this.len, 0.36, 15), 420, 0.011, 4, false), m.wire);
    coil.castShadow = true;
    grp.add(coil);
    const coil2 = new THREE.Mesh(new THREE.TubeGeometry(new HelixCurve(this.len * 0.98, 0.31, 13), 360, 0.009, 4, false), m.wire);
    coil2.rotation.x = 0.7;
    coil2.position.y = 0.04;
    grp.add(coil2);
    for (const x of [-0.5, 0, 0.5]) {
      const stake = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.95, 0.035), m.darkSteel);
      stake.position.set(x * this.len * 0.9, 0.42, 0);
      stake.castShadow = true;
      grp.add(stake);
    }
    grp.position.copy(this.pos);
    grp.rotation.y = Math.atan2(-side.z, side.x);
    grp.scale.set(1, 0.05, 1);
    this.mesh = grp;
    game.scene.add(grp);
    this.moveT = new Map();
  }

  update(dt) {
    const g = this.game;
    this.t += dt;
    this.life -= dt;
    if (this.life <= 0) return this.destroy();
    this.mesh.scale.y = Math.min(1, 0.05 + this.t * 4);
    for (const a of g.actors) {
      if (!a.alive || !g.isEnemy(this.owner, a)) continue;
      if (Math.abs(a.pos.y - this.pos.y) > 1.0) continue;
      if (closestOnSeg(a.pos.x, a.pos.z, this.a.x, this.a.z, this.b.x, this.b.z) > this.r) continue;
      a.zoneSlow = Math.min(a.zoneSlow, a.ccImmune() ? 1 : 0.42);
      const hs = Math.hypot(a.vel.x, a.vel.z);
      if (hs > 0.6) {
        const acc = (this.moveT.get(a) || 0) + dt;
        if (acc >= 0.5) {
          g.applyDamage(a, 4 * this.owner.dmgScale, this.owner, { weapon: 'Stacheldraht', weaponId: 'wire', dot: true, pos: a.pos.clone() });
          this.moveT.set(a, 0);
        } else this.moveT.set(a, acc);
      }
    }
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    this.game.scene.remove(this.mesh);
    this.mesh.traverse((o) => o.geometry?.dispose());
  }
}

// ---------------------------------------------------------------------------------------------
// Jammer / lockdown zone (ultimate)
// ---------------------------------------------------------------------------------------------

export class LockdownZone {
  constructor(game, owner, pos) {
    this.game = game;
    this.kind = 'lockdown';
    this.owner = owner;
    this.team = owner.team;
    this.pos = pos.clone();
    this.r = 9;
    this.windup = 1.5;
    this.life = 8;
    this.t = 0;
    this.alive = true;
    const m = mats();
    const grp = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.26), m.od);
    box.position.y = 0.11;
    box.castShadow = true;
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.7, 5), m.black);
    ant.position.set(0.1, 0.55, 0);
    const ant2 = ant.clone();
    ant2.position.x = -0.1;
    ant2.scale.y = 0.75;
    ant2.position.y = 0.48;
    this.led = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), m.ledRed);
    this.led.position.set(0, 0.235, 0.09);
    grp.add(box, ant, ant2, this.led);
    this.ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.25, 0.15), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(this.r - 0.08, this.r, 72), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.05;
    grp.add(this.ring);
    grp.position.copy(this.pos);
    this.mesh = grp;
    game.scene.add(grp);
    this.pulse = 0;
  }

  get active() {
    return this.t >= this.windup;
  }

  update(dt) {
    const g = this.game;
    this.t += dt;
    this.led.visible = Math.floor(this.t * (this.active ? 6 : 3)) % 2 === 0;
    if (!this.active) {
      this.ringMat.opacity = (this.t / this.windup) * 0.5;
      return;
    }
    this.life -= dt;
    if (this.life <= 0) return this.destroy();
    this.ringMat.opacity = 0.45 + Math.sin(this.t * 8) * 0.15;
    this.pulse -= dt;
    if (this.pulse <= 0) {
      this.pulse = 1;
      g.effects.healBurst(this.pos, this.r, 0xff3a20);
      g.audio.play('beep', this.pos, { vol: 0.6, rate: 0.6, maxDist: 40 });
    }
    for (const a of g.actors) {
      if (!a.alive || !g.isEnemy(this.owner, a)) continue;
      if (a.pos.distanceTo(this.pos) > this.r) continue;
      a.suppressT = Math.max(a.suppressT, 0.3);
      if (!a.ccImmune()) a.zoneSlow = Math.min(a.zoneSlow, 0.7);
      g.reveal(a, this.owner, 0.4);
    }
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    this.game.scene.remove(this.mesh);
    this.mesh.traverse((o) => o.geometry?.dispose());
    this.ringMat.dispose();
  }
}

// ---------------------------------------------------------------------------------------------
// Tripwire
// ---------------------------------------------------------------------------------------------

export class Tripwire {
  constructor(game, owner, a, b) {
    this.game = game;
    this.kind = 'tripwire';
    this.owner = owner;
    this.team = owner.team;
    this.a = a.clone();
    this.b = b.clone();
    this.life = 120;
    this.t = 0;
    this.alive = true;
    const m = mats();
    const grp = new THREE.Group();
    const len = this.a.distanceTo(this.b);
    const mid = this.a.clone().add(this.b).multiplyScalar(0.5);
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, len, 4), m.cable);
    line.position.copy(mid);
    line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _v.copy(this.b).sub(this.a).normalize());
    grp.add(line);
    this.leds = [];
    for (const p of [this.a, this.b]) {
      const anchor = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), m.darkSteel);
      anchor.position.copy(p);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), m.ledRed);
      led.position.copy(p);
      led.position.y += 0.045;
      grp.add(anchor, led);
      this.leds.push(led);
    }
    this.mesh = grp;
    game.scene.add(grp);
  }

  update(dt) {
    const g = this.game;
    this.t += dt;
    this.life -= dt;
    if (this.life <= 0 || !this.owner.alive && this.owner.respawnT > 30) return this.destroy();
    const on = Math.floor(this.t * 1.2) % 2 === 0;
    for (const l of this.leds) l.visible = on;
    if (this.t < 0.6) return;
    for (const a of g.actors) {
      if (!a.alive || !g.isEnemy(this.owner, a)) continue;
      if (a.pos.y > this.a.y + 0.05 || a.pos.y < this.a.y - 1.0) continue;
      if (closestOnSeg(a.pos.x, a.pos.z, this.a.x, this.a.z, this.b.x, this.b.z) > a.body.radius * 0.7) continue;
      // triggered
      g.reveal(a, this.owner, 5);
      if (!a.ccImmune()) a.concT = Math.max(a.concT, 1.8);
      g.audio.play('alarm', a.pos, { vol: 1, maxDist: 60 });
      g.effects.healBurst(a.pos, 1.5, 0xff3a20);
      g.announcePersonal(this.owner, `Stolperdraht ausgelöst: ${a.name}`);
      this.destroy();
      return;
    }
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    this.game.scene.remove(this.mesh);
    this.mesh.traverse((o) => o.geometry?.dispose());
  }
}

// ---------------------------------------------------------------------------------------------
// Motion sensor
// ---------------------------------------------------------------------------------------------

export class Sensor {
  constructor(game, owner, pos) {
    this.game = game;
    this.kind = 'sensor';
    this.owner = owner;
    this.team = owner.team;
    this.pos = pos.clone();
    this.r = 12;
    this.life = 40;
    this.hp = 30;
    this.t = 0;
    this.pulse = 0.5;
    this.alive = true;
    const m = mats();
    const grp = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.16, 12), m.od);
    body.position.y = 0.08;
    body.castShadow = true;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.black);
    dome.position.y = 0.16;
    for (let i = 0; i < 3; i++) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.14), m.darkSteel);
      const a = (i / 3) * Math.PI * 2;
      leg.position.set(Math.cos(a) * 0.1, 0.01, Math.sin(a) * 0.1);
      leg.rotation.y = -a + Math.PI / 2;
      grp.add(leg);
    }
    this.led = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 4), m.ledGreen);
    this.led.position.set(0, 0.13, 0.072);
    grp.add(body, dome, this.led);
    grp.position.copy(this.pos);
    this.mesh = grp;
    game.scene.add(grp);
  }

  hitCenter(out) {
    return out.set(this.pos.x, this.pos.y + 0.1, this.pos.z);
  }

  damage(d) {
    this.hp -= d;
    if (this.hp <= 0) {
      this.game.effects.impact(this.hitCenter(new THREE.Vector3()), null, 'world');
      this.game.audio.play('impact', this.pos, { vol: 0.8, rate: 1.4 });
      this.destroy();
    }
  }

  update(dt) {
    const g = this.game;
    this.t += dt;
    this.life -= dt;
    if (this.life <= 0) return this.destroy();
    this.led.visible = Math.floor(this.t * 2) % 2 === 0;
    this.pulse -= dt;
    if (this.pulse > 0) return;
    this.pulse = 1;
    let found = false;
    for (const a of g.actors) {
      if (!a.alive || !g.isEnemy(this.owner, a)) continue;
      if (a.pos.distanceTo(this.pos) > this.r) continue;
      if (Math.hypot(a.vel.x, a.vel.z) < 3.6 && a.body.onGround) continue; // walking / crouching stays quiet
      g.reveal(a, this.owner, 1.3);
      found = true;
    }
    if (found) {
      g.effects.healBurst(this.pos, this.r * 0.4, 0xff3a20);
      g.audio.play('beep', this.pos, { vol: 0.5, rate: 1.3, maxDist: 25 });
    }
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    this.game.scene.remove(this.mesh);
    this.mesh.traverse((o) => o.geometry?.dispose());
  }
}

// ---------------------------------------------------------------------------------------------
// Steel barricade: bulletproof for everyone, blocks movement and sight
// ---------------------------------------------------------------------------------------------

export class Barricade {
  constructor(game, owner, pos, yaw) {
    this.game = game;
    this.kind = 'barricade';
    this.owner = owner;
    this.team = owner.team;
    this.pos = pos.clone();
    this.yaw = yaw;
    this.w = 2.6;
    this.h = 1.45;
    this.d = 0.16;
    this.hp = 600;
    this.maxHp = 600;
    this.life = 45;
    this.t = 0;
    this.alive = true;
    this.colliders = [];
    this.collidersPending = true;
    const m = mats();
    const grp = new THREE.Group();
    const plateMat = new THREE.MeshStandardMaterial({ color: 0x6a7076, metalness: 0.6, roughness: 0.5 });
    this.plateMat = plateMat;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(this.w, this.h - 0.12, 0.05), plateMat);
    plate.position.set(0, 0.12 + (this.h - 0.12) / 2, 0);
    plate.castShadow = true;
    plate.receiveShadow = true;
    grp.add(plate);
    // welded frame + stiffening ribs on the back
    const frameT = 0.05;
    const top = new THREE.Mesh(new THREE.BoxGeometry(this.w + 0.04, frameT, 0.09), m.darkSteel);
    top.position.set(0, this.h - frameT / 2, 0);
    grp.add(top);
    for (const x of [-1, -0.33, 0.33, 1]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(frameT, this.h - 0.12, 0.09), m.darkSteel);
      rib.position.set(x * (this.w / 2 - frameT / 2), 0.12 + (this.h - 0.12) / 2, 0.02);
      rib.castShadow = true;
      grp.add(rib);
    }
    // warning stripe band and feet
    const st = stripeTex().clone();
    st.needsUpdate = true;
    st.repeat.set(this.w * 3, 1);
    const band = new THREE.Mesh(new THREE.BoxGeometry(this.w, 0.12, 0.055), new THREE.MeshStandardMaterial({ map: st, roughness: 0.7, metalness: 0.1 }));
    band.position.set(0, 0.18, -0.003);
    grp.add(band);
    for (const x of [-0.42, 0.42]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.62), m.darkSteel);
      foot.position.set(x * this.w, 0.03, 0.12);
      foot.castShadow = true;
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.75), m.darkSteel);
      brace.position.set(x * this.w, 0.55, 0.3);
      brace.rotation.x = -0.95;
      grp.add(foot, brace);
    }
    grp.position.copy(this.pos);
    grp.rotation.y = yaw;
    grp.scale.set(1, 0.05, 1);
    this.mesh = grp;
    game.scene.add(grp);
  }

  _tryColliders() {
    const g = this.game;
    const n = Math.ceil(this.w / 0.45);
    const dirX = Math.cos(this.yaw);
    const dirZ = -Math.sin(this.yaw);
    const boxes = [];
    for (let i = 0; i < n; i++) {
      const s = ((i + 0.5) / n - 0.5) * this.w;
      const cx = this.pos.x + dirX * s;
      const cz = this.pos.z + dirZ * s;
      const hr = 0.2;
      boxes.push(new Collider(cx - hr, this.pos.y, cz - hr, cx + hr, this.pos.y + this.h, cz + hr, { bulletProof: false, walkable: false, tag: 'barricade' }));
    }
    // wait until nobody stands inside the footprint
    for (const a of g.actors) {
      if (!a.alive) continue;
      const r = a.body.radius;
      for (const c of boxes) {
        if (a.pos.x + r > c.minX && a.pos.x - r < c.maxX && a.pos.z + r > c.minZ && a.pos.z - r < c.maxZ && a.pos.y < c.maxY && a.pos.y + a.body.height > c.minY) return;
      }
    }
    for (const c of boxes) this.colliders.push(g.world.add(c));
    this.collidersPending = false;
  }

  update(dt) {
    this.t += dt;
    this.life -= dt;
    if (this.life <= 0 || this.hp <= 0) return this.destroy(this.hp <= 0);
    this.mesh.scale.y = Math.min(1, 0.05 + this.t * 3.5);
    if (this.collidersPending && this.t > 0.25) this._tryColliders();
    const dmg = 1 - this.hp / this.maxHp;
    this.plateMat.color.setRGB(0.42 - dmg * 0.16, 0.44 - dmg * 0.18, 0.46 - dmg * 0.19);
  }

  damage(d) {
    this.hp -= d;
  }

  /** Oriented-box ray test. Returns { t, normal } or null. */
  ray(o, d, maxT) {
    const c = Math.cos(-this.yaw);
    const s = Math.sin(-this.yaw);
    const ox = o.x - this.pos.x;
    const oz = o.z - this.pos.z;
    const lox = ox * c + oz * s;
    const loz = -ox * s + oz * c;
    const ldx = d.x * c + d.z * s;
    const ldz = -d.x * s + d.z * c;
    const loy = o.y - this.pos.y;
    let tmin = 0;
    let tmax = maxT;
    const slab = (oo, dd, lo, hi) => {
      if (Math.abs(dd) < 1e-9) return oo >= lo && oo <= hi;
      let t1 = (lo - oo) / dd;
      let t2 = (hi - oo) / dd;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      return tmin <= tmax;
    };
    const h = this.h * Math.min(1, this.mesh.scale.y);
    if (!slab(lox, ldx, -this.w / 2, this.w / 2)) return null;
    if (!slab(loy, d.y, 0, h)) return null;
    if (!slab(loz, ldz, -this.d / 2, this.d / 2)) return null;
    const side = loz > 0 ? 1 : -1;
    const wn = new THREE.Vector3(0, 0, side).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    return { t: tmin, normal: wn };
  }

  destroy(broken = false) {
    if (!this.alive) return;
    this.alive = false;
    const g = this.game;
    for (const c of this.colliders) g.world.remove(c);
    this.colliders.length = 0;
    g.scene.remove(this.mesh);
    if (broken) {
      const p = this.pos.clone();
      p.y += this.h * 0.5;
      g.effects.impact(p, null, 'world');
      g.effects.explosion(p, 1.2, 0xffb070);
      g.audio.play('smash', p, { vol: 1, maxDist: 60 });
    }
  }
}
