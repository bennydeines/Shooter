// World entities: projectiles (rockets, grenades, plasma, cluster), sentry turrets, energy barriers, pickups.
import * as THREE from 'three';
import { buildWeaponModel } from './weaponModels.js';
import { WEAPONS } from './weapons.js';
import { neon } from '../core/materials.js';
import { makeCanvasTexture } from '../core/textures.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

let PROJ_GEOS = null;
function projGeos() {
  if (PROJ_GEOS) return PROJ_GEOS;
  PROJ_GEOS = {
    rocket: (() => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 10), new THREE.MeshStandardMaterial({ color: 0x4e5a3a, roughness: 0.6, metalness: 0.4 }));
      body.rotation.x = Math.PI / 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 10), new THREE.MeshStandardMaterial({ color: 0xb02020, roughness: 0.5 }));
      tip.rotation.x = -Math.PI / 2;
      tip.position.z = -0.34;
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3, 1) }));
      glow.position.z = 0.28;
      g.add(body, tip, glow);
      return g;
    })(),
    grenade: new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), new THREE.MeshStandardMaterial({ color: 0x4e5a3a, roughness: 0.5, metalness: 0.4 })),
    frag: new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshStandardMaterial({ color: 0x3a4030, roughness: 0.5, metalness: 0.5, emissive: 0xff3000, emissiveIntensity: 0.4 })),
    cluster: new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshStandardMaterial({ color: 0x7a2a22, roughness: 0.4, metalness: 0.6, emissive: 0xff4010, emissiveIntensity: 1.5 })),
    bomblet: new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xff4010, emissiveIntensity: 2 })),
    plasma: new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 6) })),
  };
  return PROJ_GEOS;
}

export class Projectile {
  constructor(game, owner, origin, dir, p, weaponDef) {
    this.game = game;
    this.owner = owner;
    this.team = owner ? owner.team : -1;
    this.p = p;
    this.kind = p.kind;
    this.wdef = weaponDef;
    this.pos = origin.clone();
    this.vel = dir.clone().multiplyScalar(p.speed);
    if (owner && (p.kind === 'frag' || p.kind === 'cluster')) this.vel.addScaledVector(owner.vel, 0.4);
    this.life = p.life || 5;
    this.fuse = p.fuse ?? 0;
    this.alive = true;
    this.age = 0;
    this.bounces = 0;
    const src = projGeos()[p.kind] || projGeos().grenade;
    this.mesh = src.clone();
    this.mesh.position.copy(this.pos);
    game.scene.add(this.mesh);
    this.trailAcc = 0;
  }

  update(dt) {
    const g = this.game;
    this.age += dt;
    this.life -= dt;
    if (this.p.fuse) {
      this.fuse -= dt;
      if (this.fuse <= 0) return this.explode(this.pos, null);
    }
    if (this.life <= 0) return this.explode(this.pos, null);
    this.vel.y -= (this.p.gravity || 0) * dt;
    const sp = this.vel.length();
    const stepLen = sp * dt;
    if (stepLen < 1e-5) {
      this._rest(dt);
      return;
    }
    const dir = _v.copy(this.vel).divideScalar(sp);
    // actor hit along segment
    const target = g.segmentActorHit(this.pos, dir, stepLen + this.p.radius, this.owner, this.age < 0.08, this.p.radius);
    const wh = g.world.raycast(this.pos.x, this.pos.y, this.pos.z, dir.x, dir.y, dir.z, stepLen + this.p.radius, true);
    const bh = g.barrierHit(this.pos, dir, stepLen + this.p.radius, this.team);
    let tWorld = wh ? wh.t : Infinity;
    if (bh && bh.t < tWorld) tWorld = bh.t;
    if (target && target.t < tWorld) {
      const hitPos = this.pos.clone().addScaledVector(dir, target.t);
      if (this.kind === 'frag' || this.kind === 'cluster' || this.kind === 'bomblet' || (this.kind === 'grenade' && !this.p.impactPlayers)) {
        // bounce off players
        this.vel.multiplyScalar(-0.25);
        return;
      }
      return this.explode(hitPos, target.actor, target.head);
    }
    if (tWorld < Infinity) {
      const n = bh && (!wh || bh.t <= wh.t) ? bh.normal : _v2.set(wh.nx, wh.ny, wh.nz);
      const hitPos = this.pos.clone().addScaledVector(dir, Math.max(0, tWorld - this.p.radius));
      if (this.p.bounce && !(bh && (!wh || bh.t <= wh.t))) {
        // reflect
        const vn = this.vel.dot(n);
        this.vel.addScaledVector(n, -2 * vn);
        this.vel.multiplyScalar(this.p.bounce);
        if (n.y > 0.7) this.vel.x *= 0.7;
        if (n.y > 0.7) this.vel.z *= 0.7;
        this.pos.copy(hitPos).addScaledVector(n, 0.02);
        this.bounces++;
        if (Math.abs(vn) > 2) g.audio.play('bounce', this.pos, { vol: 0.6 });
        this.mesh.position.copy(this.pos);
        return;
      }
      return this.explode(hitPos, null);
    }
    this.pos.addScaledVector(dir, stepLen);
    this.mesh.position.copy(this.pos);
    if (this.kind === 'rocket') this.mesh.lookAt(_v2.copy(this.pos).add(dir));
    else this.mesh.rotation.x += dt * 8;
    // trails
    this.trailAcc += dt;
    const fx = g.effects;
    if (this.kind === 'rocket') {
      if (this.trailAcc > 0.012) {
        this.trailAcc = 0;
        fx.trail(_v2.copy(this.pos).addScaledVector(dir, -0.3), 0xff9a40, 0.22, true);
      }
    } else if (this.kind === 'plasma') {
      if (this.trailAcc > 0.016) {
        this.trailAcc = 0;
        fx.trail(this.pos, this.p.color, 0.14, false);
      }
    } else if (this.trailAcc > 0.05) {
      this.trailAcc = 0;
      fx.trail(this.pos, this.kind === 'cluster' ? 0xff4010 : 0xffa040, 0.05, false);
    }
  }

  _rest() {
    this.mesh.position.copy(this.pos);
  }

  explode(pos, directHit, head = false) {
    if (!this.alive) return;
    this.alive = false;
    const g = this.game;
    g.scene.remove(this.mesh);
    const p = this.p;
    if (this.kind === 'plasma') {
      if (directHit) g.applyDamage(directHit, (this.wdef ? this.wdef.damage : 20) * (head ? this.wdef.head : 1) * (this.owner ? this.owner.dmgScale : 1), this.owner, { weapon: this.wdef ? this.wdef.name : 'Plasma', weaponId: 'plasma', headshot: head, pos, dir: this.vel.clone().normalize() });
      g.splash(pos, p.splashR, p.splashDmg, this.owner, directHit, 'Plasma', false);
      g.effects.impact(pos, null, 'shield', p.color);
      g.audio.play('impact', pos, { vol: 0.6, rate: 1.4 });
      return;
    }
    if (directHit && this.wdef) {
      g.applyDamage(directHit, this.wdef.damage * (this.owner ? this.owner.dmgScale : 1), this.owner, { weapon: this.wdef.name, weaponId: this.wdef === WEAPONS.rocket ? 'rocket' : 'grenadelauncher', explosive: true, pos, dir: this.vel.clone().normalize() });
    }
    const wname = this.wdef ? this.wdef.name : this.kind === 'cluster' || this.kind === 'bomblet' ? 'Cluster-Bombe' : 'Granate';
    g.splash(pos, p.splashR, p.splashDmg, this.owner, directHit, wname, true, this.wdef ? (this.wdef === WEAPONS.rocket ? 'rocket' : 'grenadelauncher') : 'frag');
    g.effects.explosion(pos, p.splashR * 0.8);
    g.audio.play('explosion', pos, { vol: 1.2, ref: 10, maxDist: 220 });
    g.shake(pos, p.splashR * 3, 0.6);
    if (this.kind === 'cluster') {
      for (let i = 0; i < 5; i++) {
        const d = new THREE.Vector3((Math.random() - 0.5) * 2, 1.2 + Math.random(), (Math.random() - 0.5) * 2).normalize();
        const bp = { kind: 'bomblet', speed: 6 + Math.random() * 4, gravity: 18, radius: 0.08, splashR: 3.2, splashDmg: 55, fuse: 0.5 + Math.random() * 0.6, bounce: 0.4, life: 3, color: 0xff4010 };
        g.projectiles.push(new Projectile(g, this.owner, pos.clone().add(new THREE.Vector3(0, 0.3, 0)), d, bp, null));
      }
    }
  }

  dispose() {
    this.game.scene.remove(this.mesh);
  }
}

// ------------------------------------------------------------------------------------------------

export class Turret {
  constructor(game, owner, pos, life) {
    this.game = game;
    this.owner = owner;
    this.team = owner.team;
    this.pos = pos.clone();
    const gy = game.world.groundAt(pos.x, pos.z, pos.y + 1.2, 0.3);
    if (gy > -Infinity) this.pos.y = gy;
    this.hp = 160;
    this.maxHp = 160;
    this.life = life;
    this.alive = true;
    this.yaw = owner.yaw;
    this.pitch = 0;
    this.cooldown = 0.8;
    this.think = 0;
    this.target = null;
    const accent = owner.model.mats.accent;
    const g = new THREE.Group();
    const dark = new THREE.MeshStandardMaterial({ color: 0x24262c, metalness: 0.8, roughness: 0.4 });
    const armor = owner.model.mats.armor;
    for (let i = 0; i < 3; i++) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.8, 6), dark);
      const a = (i / 3) * Math.PI * 2;
      leg.position.set(Math.cos(a) * 0.25, 0.35, Math.sin(a) * 0.25);
      leg.rotation.set(Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45);
      leg.castShadow = true;
      g.add(leg);
    }
    const head = new THREE.Group();
    head.position.y = 0.85;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.5), armor);
    box.castShadow = true;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 8), dark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0, -0.42);
    const barrel2 = barrel.clone();
    barrel.position.x = -0.08;
    barrel2.position.x = 0.08;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), accent);
    eye.position.set(0, 0.06, -0.26);
    head.add(box, barrel, barrel2, eye);
    g.add(head);
    this.head = head;
    g.position.copy(this.pos);
    this.mesh = g;
    game.scene.add(g);
    game.effects.spawnFx(this.pos, 0xffd040);
  }

  headPos(out = new THREE.Vector3()) {
    return out.set(this.pos.x, this.pos.y + 0.9, this.pos.z);
  }

  update(dt) {
    const g = this.game;
    this.life -= dt;
    if (this.life <= 0 || this.hp <= 0) return this.destroy();
    this.think -= dt;
    const hp = this.headPos();
    if (this.think <= 0) {
      this.think = 0.2;
      this.target = null;
      let best = 36;
      for (const a of g.actors) {
        if (!a.alive || !g.isEnemy(a, this)) continue;
        if (a.cloak > 0) continue;
        const d = a.pos.distanceTo(this.pos);
        if (d < best) {
          const e = a.eye(_v2);
          e.y -= 0.4;
          if (g.world.lineOfSight(hp.x, hp.y, hp.z, e.x, e.y, e.z)) {
            best = d;
            this.target = a;
          }
        }
      }
    }
    if (this.target && this.target.alive) {
      const t = this.target.eye(_v2);
      t.y -= 0.45;
      const dx = t.x - hp.x;
      const dy = t.y - hp.y;
      const dz = t.z - hp.z;
      const wantYaw = Math.atan2(-dx, -dz);
      const wantPitch = Math.atan2(dy, Math.hypot(dx, dz));
      let dyaw = wantYaw - this.yaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      const turn = 5 * dt;
      this.yaw += THREE.MathUtils.clamp(dyaw, -turn, turn);
      this.pitch += THREE.MathUtils.clamp(wantPitch - this.pitch, -turn, turn);
      this.cooldown -= dt;
      if (Math.abs(dyaw) < 0.12 && this.cooldown <= 0) {
        this.cooldown = 0.13;
        const dir = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
        dir.x += (Math.random() - 0.5) * 0.05;
        dir.y += (Math.random() - 0.5) * 0.05;
        dir.z += (Math.random() - 0.5) * 0.05;
        dir.normalize();
        g.turretFire(this, hp, dir);
      }
    } else {
      this.yaw += dt * 0.6;
      this.pitch *= 0.95;
    }
    this.head.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    this.game.scene.remove(this.mesh);
    this.game.effects.explosion(this.headPos(), 2);
    this.game.audio.play('explosion', this.pos, { vol: 0.6, rate: 1.4 });
  }
}

// ------------------------------------------------------------------------------------------------

let hexTex = null;
function getHexTex() {
  if (hexTex) return hexTex;
  hexTex = makeCanvasTexture(256, (g, s) => {
    g.fillStyle = 'rgba(0,0,0,0)';
    g.clearRect(0, 0, s, s);
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 2;
    const r = 16;
    const h = Math.sqrt(3) * r;
    for (let y = -1; y < s / h + 1; y++) {
      for (let x = -1; x < s / (r * 3) + 1; x++) {
        for (const off of [0, 1]) {
          const cx = x * r * 3 + off * r * 1.5;
          const cy = y * h + off * (h / 2);
          g.beginPath();
          for (let k = 0; k <= 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const px = cx + Math.cos(a) * r;
            const py = cy + Math.sin(a) * r;
            if (k === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
          }
          g.stroke();
        }
      }
    }
  });
  hexTex.wrapS = hexTex.wrapT = THREE.RepeatWrapping;
  return hexTex;
}

export class Barrier {
  constructor(game, owner, pos, yaw, life) {
    this.game = game;
    this.owner = owner;
    this.team = owner.team;
    this.ownerId = owner.id;
    this.pos = pos.clone();
    const gy = game.world.groundAt(pos.x, pos.z, pos.y + 1.0, 0.3);
    if (gy > -Infinity) this.pos.y = gy;
    this.yaw = yaw;
    this.w = 3.8;
    this.h = 2.5;
    this.d = 0.3;
    this.life = life;
    this.alive = true;
    const color = new THREE.Color(owner.model.mats.accent.emissive);
    const tex = getHexTex().clone();
    tex.needsUpdate = true;
    tex.repeat.set(2, 1.3);
    this.mat = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.6), map: tex, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const g = new THREE.Group();
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(this.w, this.h), this.mat);
    plane.position.y = this.h / 2;
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(this.w, this.h), new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(0.35), transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    fill.position.y = this.h / 2;
    const base = new THREE.Mesh(new THREE.BoxGeometry(this.w, 0.12, 0.25), new THREE.MeshStandardMaterial({ color: 0x24262c, metalness: 0.8, roughness: 0.4 }));
    base.position.y = 0.06;
    const edge = new THREE.Mesh(new THREE.BoxGeometry(this.w, 0.04, 0.04), neon(color.getHex(), 5));
    edge.position.y = this.h;
    g.add(plane, fill, base, edge);
    g.position.copy(this.pos);
    g.rotation.y = yaw;
    this.mesh = g;
    this.t = 0;
    game.scene.add(g);
  }

  update(dt) {
    this.life -= dt;
    this.t += dt;
    const grow = Math.min(1, this.t * 4);
    this.mesh.scale.set(1, grow, 1);
    this.mat.map.offset.y = this.t * 0.1;
    this.mat.opacity = 0.45 + Math.sin(this.t * 6) * 0.08 + (this.flash || 0);
    this.flash = Math.max(0, (this.flash || 0) - dt * 3);
    if (this.life < 1) this.mesh.visible = Math.floor(this.life * 12) % 2 === 0;
    if (this.life <= 0) this.destroy();
  }

  /** Ray test in barrier-local space. Returns {t, normal} or null. */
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
    const ldy = d.y;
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
    if (!slab(lox, ldx, -this.w / 2, this.w / 2)) return null;
    if (!slab(loy, ldy, 0, this.h)) return null;
    if (!slab(loz, ldz, -this.d / 2, this.d / 2)) return null;
    const sideSign = loz > 0 ? 1 : -1;
    const n = new THREE.Vector3(Math.sin(this.yaw) * -sideSign * -1, 0, Math.cos(this.yaw) * sideSign);
    // normal pointing back toward ray origin side in world space
    const wn = new THREE.Vector3(0, 0, sideSign).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    void n;
    return { t: tmin, normal: wn };
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    this.game.scene.remove(this.mesh);
  }
}

// ------------------------------------------------------------------------------------------------

const PICKUP_INFO = {
  health: { respawn: 20, color: 0x40ff80, label: 'Medikit' },
  armor: { respawn: 30, color: 0x40a0ff, label: 'Schild' },
  ammo: { respawn: 18, color: 0xffd040, label: 'Munition' },
  grenade: { respawn: 25, color: 0xff8040, label: 'Granate' },
  weapon: { respawn: 35, color: 0xff40c0, label: 'Waffe' },
};

export class Pickup {
  constructor(game, def) {
    this.game = game;
    this.type = def.type;
    this.weapon = def.weapon;
    this.info = PICKUP_INFO[def.type] || PICKUP_INFO.ammo;
    this.pos = new THREE.Vector3(def.x, def.y, def.z);
    const gy = game.world.groundAt(def.x, def.z, def.y + 1.5, 0.2);
    if (gy > -Infinity) this.pos.y = gy;
    this.active = true;
    this.respawnT = 0;
    this.t = Math.random() * 10;
    const g = new THREE.Group();
    g.position.copy(this.pos);
    const col = this.type === 'weapon' ? 0xff40c0 : this.info.color;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.08, 24), new THREE.MeshStandardMaterial({ color: 0x1c1e22, metalness: 0.8, roughness: 0.35 }));
    pad.position.y = 0.04;
    pad.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 6, 32), neon(col, 4));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.085;
    g.add(pad, ring);
    const item = new THREE.Group();
    item.position.y = 0.75;
    if (this.type === 'health') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.3), new THREE.MeshStandardMaterial({ color: 0xe8ecef, roughness: 0.35, metalness: 0.1 }));
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.31), neon(0x40ff80, 4));
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.31), neon(0x40ff80, 4));
      item.add(box, c1, c2);
    } else if (this.type === 'armor') {
      const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), new THREE.MeshStandardMaterial({ color: 0x0a1830, emissive: 0x40a0ff, emissiveIntensity: 2.2, metalness: 1, roughness: 0.15 }));
      s.scale.set(1, 1.3, 0.5);
      item.add(s);
    } else if (this.type === 'ammo') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.26, 0.26), new THREE.MeshStandardMaterial({ color: 0x4e5a3a, roughness: 0.6, metalness: 0.3 }));
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.27), neon(0xffd040, 3));
      item.add(box, st);
    } else if (this.type === 'grenade') {
      const m = buildWeaponModel('frag');
      m.scale.setScalar(2.2);
      item.add(m);
    } else if (this.type === 'weapon') {
      const m = buildWeaponModel(this.weapon);
      m.rotation.y = Math.PI / 2;
      item.add(m);
    }
    item.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    g.add(item);
    this.item = item;
    this.mesh = g;
    game.scene.add(g);
  }

  get label() {
    return this.type === 'weapon' ? WEAPONS[this.weapon].name : this.info.label;
  }

  update(dt) {
    this.t += dt;
    if (!this.active) {
      this.respawnT -= dt;
      if (this.respawnT <= 0) {
        this.active = true;
        this.item.visible = true;
        this.game.effects.spawnFx(this.pos, this.info.color);
      }
      return;
    }
    this.item.rotation.y = this.t * 1.6;
    this.item.position.y = 0.75 + Math.sin(this.t * 2.2) * 0.08;
  }

  take() {
    this.active = false;
    this.item.visible = false;
    this.respawnT = this.info.respawn;
  }

  dispose() {
    this.game.scene.remove(this.mesh);
  }
}
