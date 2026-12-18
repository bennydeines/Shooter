// World entities: projectiles (rockets, grenades and thrown equipment), sentry turrets, pickups.
import * as THREE from 'three';
import { buildWeaponModel } from './weaponModels.js';
import { WEAPONS } from './weapons.js';
import { neon } from '../core/materials.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

let PROJ_GEOS = null;
function projGeos() {
  if (PROJ_GEOS) return PROJ_GEOS;
  const std = (color, rough = 0.55, metal = 0.3) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const olive = std(0x4a5236, 0.6, 0.25);
  const dark = std(0x26282b, 0.5, 0.6);
  const cyl = (r, h, mat, seg = 12) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
  const group = (...parts) => {
    const g = new THREE.Group();
    g.add(...parts);
    return g;
  };
  PROJ_GEOS = {
    rocket: (() => {
      const body = cyl(0.045, 0.5, std(0x4e5a3a, 0.6, 0.4), 10);
      body.rotation.x = Math.PI / 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 10), std(0x3a3e34, 0.5, 0.3));
      tip.rotation.x = Math.PI / 2;
      tip.position.z = 0.33;
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3, 1) }));
      glow.position.z = -0.28;
      return group(body, tip, glow);
    })(),
    grenade: (() => {
      const b = cyl(0.02, 0.1, std(0x6a6a4a, 0.5, 0.5), 10);
      b.rotation.x = Math.PI / 2;
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), std(0x9a8a40, 0.4, 0.7));
      nose.rotation.x = Math.PI / 2;
      nose.position.z = 0.05;
      return group(b, nose);
    })(),
    frag: (() => {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), olive);
      body.scale.y = 1.15;
      const fuse = cyl(0.012, 0.03, dark, 8);
      fuse.position.y = 0.05;
      const spoon = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.07, 0.006), dark);
      spoon.position.set(0, 0.025, 0.04);
      return group(body, fuse, spoon);
    })(),
    flash: (() => {
      const body = cyl(0.024, 0.11, std(0x3a3c3e, 0.45, 0.6));
      const top = cyl(0.012, 0.03, dark, 8);
      top.position.y = 0.065;
      return group(body, top);
    })(),
    conc: (() => {
      const body = cyl(0.028, 0.1, std(0x1c1d1f, 0.5, 0.4));
      const band = cyl(0.0285, 0.02, std(0xc8a020, 0.5, 0.2));
      const top = cyl(0.012, 0.03, dark, 8);
      top.position.y = 0.06;
      return group(body, band, top);
    })(),
    smoke: (() => {
      const body = cyl(0.032, 0.14, std(0x3e4a34, 0.65, 0.2));
      const band = cyl(0.0325, 0.025, std(0xb8bab0, 0.6, 0.1));
      band.position.y = 0.035;
      const top = cyl(0.014, 0.03, dark, 8);
      top.position.y = 0.08;
      return group(body, band, top);
    })(),
    molotov: (() => {
      const glass = new THREE.MeshStandardMaterial({ color: 0x5a3a18, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 });
      const body = cyl(0.036, 0.15, glass, 14);
      const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.036, 0.04, 14), glass);
      shoulder.position.y = 0.095;
      const neck = cyl(0.013, 0.06, glass, 10);
      neck.position.y = 0.14;
      const rag = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.02), std(0xb8a888, 0.9, 0));
      rag.position.y = 0.18;
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.6, 0.4), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      flame.position.y = 0.22;
      return group(body, shoulder, neck, rag, flame);
    })(),
    knife: (() => {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.022, 0.12), std(0xb8bcc0, 0.25, 0.9));
      blade.position.z = 0.06;
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.02, 0.09), std(0x18191b, 0.7, 0.1));
      handle.position.z = -0.045;
      return group(blade, handle);
    })(),
    dart: (() => {
      const shaft = cyl(0.01, 0.3, dark, 8);
      shaft.rotation.x = Math.PI / 2;
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.06, 8), std(0x8a8c8e, 0.3, 0.85));
      head.rotation.x = Math.PI / 2;
      head.position.z = 0.18;
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.4, 0.1) }));
      led.position.set(0, 0.012, 0.08);
      const fins = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.002, 0.05), dark);
      fins.position.z = -0.13;
      const fins2 = fins.clone();
      fins2.rotation.z = Math.PI / 2;
      return group(shaft, head, led, fins, fins2);
    })(),
    shell: (() => {
      const body = cyl(0.04, 0.32, std(0x4a5236, 0.6, 0.3), 10);
      body.rotation.x = Math.PI / 2;
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 10), std(0x3a3e30, 0.5, 0.4));
      nose.rotation.x = Math.PI / 2;
      nose.position.z = 0.22;
      return group(body, nose);
    })(),
  };
  return PROJ_GEOS;
}

const THROWN = new Set(['frag', 'flash', 'conc', 'smoke', 'molotov', 'knife', 'dart']);
const POINTED = new Set(['rocket', 'knife', 'dart', 'shell', 'grenade']);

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
    if (owner && THROWN.has(p.kind)) this.vel.addScaledVector(owner.vel, 0.4);
    this.life = p.life || 5;
    this.fuse = p.fuse ?? 0;
    this.alive = true;
    this.age = 0;
    this.bounces = 0;
    this.stuck = false;
    const src = projGeos()[p.kind] || projGeos().grenade;
    this.mesh = src.clone();
    this.mesh.position.copy(this.pos);
    if (POINTED.has(this.kind)) this.mesh.lookAt(_v2.copy(this.pos).add(dir));
    game.scene.add(this.mesh);
    this.trailAcc = 0;
  }

  update(dt) {
    const g = this.game;
    this.age += dt;
    if (this.stuck) return this._updateStuck(dt);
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
      this.mesh.position.copy(this.pos);
      return;
    }
    const dir = _v.copy(this.vel).divideScalar(sp);
    // actor hit along segment
    const target = g.segmentActorHit(this.pos, dir, stepLen + this.p.radius, this.owner, this.age < 0.08, this.p.radius);
    const wh = g.world.raycast(this.pos.x, this.pos.y, this.pos.z, dir.x, dir.y, dir.z, stepLen + this.p.radius, true);
    const bh = g.shieldHit(this.pos, dir, stepLen + this.p.radius);
    let tWorld = wh ? wh.t : Infinity;
    const onShield = bh && bh.t < tWorld;
    if (onShield) tWorld = bh.t;
    if (target && target.t < tWorld) {
      const hitPos = this.pos.clone().addScaledVector(dir, target.t);
      if (this.p.bounce && !this.p.impactPlayers) {
        // grenades bounce off people
        this.vel.multiplyScalar(-0.25);
        return;
      }
      return this.explode(hitPos, target.actor, target.head, null);
    }
    if (tWorld < Infinity) {
      const n = onShield ? bh.normal : _v2.set(wh.nx, wh.ny, wh.nz);
      const hitPos = this.pos.clone().addScaledVector(dir, Math.max(0, tWorld - this.p.radius));
      if (this.p.bounce) {
        // reflect, lose energy; rolling grenades settle on floors
        const vn = this.vel.dot(n);
        this.vel.addScaledVector(n, -2 * vn);
        this.vel.multiplyScalar(this.p.bounce);
        if (n.y > 0.7) {
          this.vel.x *= 0.7;
          this.vel.z *= 0.7;
        }
        this.pos.copy(hitPos).addScaledVector(n, 0.02);
        this.bounces++;
        if (Math.abs(vn) > 2) g.audio.play('bounce', this.pos, { vol: 0.6 });
        this.mesh.position.copy(this.pos);
        // a smoke canister starts venting once it lies still
        if (this.kind === 'smoke' && n.y > 0.7 && this.vel.length() < 1.2) return this.explode(this.pos, null);
        return;
      }
      return this.explode(hitPos, null, false, n.clone());
    }
    this.pos.addScaledVector(dir, stepLen);
    this.mesh.position.copy(this.pos);
    if (POINTED.has(this.kind)) this.mesh.lookAt(_v2.copy(this.pos).add(dir));
    else {
      this.mesh.rotation.x += dt * 9;
      this.mesh.rotation.z += dt * 4;
    }
    // trails
    this.trailAcc += dt;
    const fx = g.effects;
    if (this.kind === 'rocket') {
      if (this.trailAcc > 0.012) {
        this.trailAcc = 0;
        fx.trail(_v2.copy(this.pos).addScaledVector(dir, -0.3), 0xff9a40, 0.22, true);
      }
    } else if (this.kind === 'molotov') {
      if (this.trailAcc > 0.03) {
        this.trailAcc = 0;
        fx.trail(this.pos, 0xff8a30, 0.08, false);
      }
    }
  }

  _updateStuck(dt) {
    this.stuckT -= dt;
    if (this.kind === 'dart' && this.pulses > 0) {
      this.pulseT -= dt;
      if (this.pulseT <= 0) {
        this.pulses--;
        this.pulseT = 1.5;
        this.dartPulse();
      }
    }
    if (this.stuckT <= 0) this.dispose();
  }

  dartPulse() {
    const g = this.game;
    const o = this.pos.clone().addScaledVector(this.normal || _v.set(0, 1, 0), 0.15);
    for (const a of g.actors) {
      if (!a.alive || !g.isEnemy(this.owner, a)) continue;
      const e = a.eye(new THREE.Vector3());
      e.y -= 0.4;
      if (e.distanceTo(o) > 35) continue;
      if (g.losClear(o, e)) g.reveal(a, this.owner, 2.2);
    }
    g.effects.healBurst(this.pos, 3, 0xffa030);
    g.audio.play('scan', this.pos, { vol: 0.7, maxDist: 50 });
  }

  stick(pos, normal, life) {
    this.stuck = true;
    this.stuckT = life;
    this.pos.copy(pos);
    this.normal = normal;
    this.mesh.position.copy(pos);
  }

  explode(pos, directHit, head = false, normal = null) {
    if (!this.alive || this.stuck) return;
    const g = this.game;
    const p = this.p;
    const own = this.owner;
    const dmgScale = own ? own.dmgScale : 1;
    switch (this.kind) {
      case 'knife': {
        if (directHit) {
          const mult = head ? p.head : 1;
          g.applyDamage(directHit, p.damage * mult * dmgScale, own, { weapon: 'Wurfmesser', weaponId: 'knives', headshot: head, pos: pos.clone(), dir: this.vel.clone().normalize() });
          g.effects.impact(pos, null, 'flesh');
          g.audio.play('flesh', pos, { vol: 0.9 });
          break;
        }
        g.audio.play('impact', pos, { vol: 0.6, rate: 1.6, maxDist: 20 });
        this.stick(pos, normal, 5);
        return;
      }
      case 'dart': {
        if (directHit) g.reveal(directHit, own, 6);
        this.stick(pos, normal, 5);
        this.pulses = 3;
        this.pulseT = 0.4;
        g.audio.play('impact', pos, { vol: 0.5, rate: 1.8, maxDist: 25 });
        return;
      }
      case 'flash':
        g.flashBang(pos, own);
        break;
      case 'conc':
        g.concussion(pos, own);
        break;
      case 'smoke':
        g.spawnSmoke(pos);
        break;
      case 'molotov':
        g.spawnFire(pos, own);
        break;
      default: {
        // explosives: frag, launcher grenade, rocket, mortar shell
        let wname = 'Splittergranate';
        let wid = 'frag';
        if (this.wdef) {
          wname = this.wdef.name;
          wid = this.wdef === WEAPONS.rocket ? 'rocket' : 'grenadelauncher';
          if (directHit) g.applyDamage(directHit, this.wdef.damage * dmgScale, own, { weapon: wname, weaponId: wid, explosive: true, pos, dir: this.vel.clone().normalize() });
        } else if (this.kind === 'shell') {
          wname = 'Mörserschlag';
          wid = 'mortar';
        }
        g.splash(pos, p.splashR, p.splashDmg, own, this.wdef ? directHit : null, wname, true, wid);
        g.effects.explosion(pos, p.splashR * 0.8);
        g.audio.play('explosion', pos, { vol: 1.2, ref: 10, maxDist: 220 });
        g.shake(pos, p.splashR * 3, 0.6);
      }
    }
    this.dispose();
  }

  dispose() {
    this.alive = false;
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
        const d = a.pos.distanceTo(this.pos);
        if (d < best) {
          const e = a.eye(_v2);
          e.y -= 0.4;
          if (g.losClear(hp, e)) {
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

const PICKUP_INFO = {
  health: { respawn: 20, color: 0x40ff80, label: 'Medikit' },
  armor: { respawn: 30, color: 0x40a0ff, label: 'Schild' },
  ammo: { respawn: 18, color: 0xffd040, label: 'Munition' },
  grenade: { respawn: 25, color: 0xff8040, label: 'Ausrüstung' },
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
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 6, 32), neon(col, 1.8));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.085;
    g.add(pad, ring);
    const item = new THREE.Group();
    item.position.y = 0.75;
    if (this.type === 'health') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.3), new THREE.MeshStandardMaterial({ color: 0xe8ecef, roughness: 0.35, metalness: 0.1 }));
      // first-aid case: printed cross, handle and latches
      const crossM = new THREE.MeshStandardMaterial({ color: 0x1fa34a, emissive: 0x1fa34a, emissiveIntensity: 0.35, roughness: 0.5 });
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.31), crossM);
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.31), crossM);
      const dark = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.6, metalness: 0.4 });
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.04), dark);
      handle.position.y = 0.17;
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.425, 0.012, 0.305), dark);
      item.add(box, c1, c2, handle, seam);
    } else if (this.type === 'armor') {
      // plate carrier: front/back plates, cummerbund, shoulder straps, mag pouches
      const fab = new THREE.MeshStandardMaterial({ color: 0x3b4350, roughness: 0.85, metalness: 0.05 });
      const plateM = new THREE.MeshStandardMaterial({ color: 0x2c323b, roughness: 0.6, metalness: 0.2 });
      const front = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.06), plateM);
      front.position.z = 0.11;
      const back = front.clone();
      back.position.z = -0.11;
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.13, 0.26), fab);
      band.position.y = -0.13;
      item.add(front, back, band);
      for (const sx of [-1, 1]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.28), fab);
        strap.position.set(sx * 0.11, 0.2, 0);
        item.add(strap);
      }
      for (let i = 0; i < 3; i++) {
        const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.13, 0.05), fab);
        pouch.position.set((i - 1) * 0.1, -0.04, 0.16);
        item.add(pouch);
      }
      const tag = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 0.01), new THREE.MeshStandardMaterial({ color: 0x3a8cff, emissive: 0x3a8cff, emissiveIntensity: 0.4, roughness: 0.5 }));
      tag.position.set(0, 0.12, 0.145);
      item.add(tag);
    } else if (this.type === 'ammo') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.26, 0.26), new THREE.MeshStandardMaterial({ color: 0x4e5a3a, roughness: 0.6, metalness: 0.3 }));
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.27), new THREE.MeshStandardMaterial({ color: 0xd8b030, roughness: 0.55 }));
      item.add(box, st);
    } else if (this.type === 'grenade') {
      // equipment pouch: refills one charge of every ability
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.18), new THREE.MeshStandardMaterial({ color: 0x4a5236, roughness: 0.85, metalness: 0.05 }));
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.05, 0.19), new THREE.MeshStandardMaterial({ color: 0x3e4630, roughness: 0.85 }));
      lid.position.y = 0.12;
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.25, 0.19), new THREE.MeshStandardMaterial({ color: 0x22241e, roughness: 0.8 }));
      item.add(pouch, lid, strap);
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
