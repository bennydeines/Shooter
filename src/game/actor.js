// Actor: a combatant (human player or bot). Shared movement, weapons, abilities and health logic.
// Humans and bots both drive an actor through the same command structure.
import * as THREE from 'three';
import { WEAPONS } from './weapons.js';
import { CharacterModel } from './charModel.js';
import { buildWeaponModel } from './weaponModels.js';
import { makeSlots, performAbility } from './abilities.js';

export const STAND_H = 1.8;
export const CROUCH_H = 1.2;
const GRAVITY = 20;
export const BASE_SPEED = 5.6; // running pace (m/s); walking is half of it and silent
const JUMP_V = 7.2;
const REGEN_DELAY = 6;
const REGEN_RATE = 12;

export function emptyCommand() {
  return {
    moveX: 0, moveY: 0, lookX: 0, lookY: 0,
    fire: false, firePressed: false, aim: false, jump: false, jumpPressed: false,
    crouch: false, crouchPressed: false, walk: false,
    reload: false, melee: false, ab: -1,
    nextWeapon: false, slot: -1, interact: false,
  };
}

export class WeaponState {
  constructor(id) {
    this.id = id;
    this.def = WEAPONS[id];
    this.mag = this.def.mag || 0;
    this.reserve = this.def.reserve || 0;
    this.cooldown = 0;
    this.reloadT = 0;
    this.reloading = false;
    this.burstLeft = 0;
    this.chargeT = 0;
    this.spin = 0;
    this.boltT = 0;
  }
}

let ACTOR_ID = 1;

export class Actor {
  constructor(game, opts) {
    this.game = game;
    this.id = ACTOR_ID++;
    this.name = opts.name;
    this.char = opts.char;
    this.skin = opts.skin;
    this.team = opts.team ?? -1;
    this.isBot = !!opts.isBot;
    this.isEnemyAI = !!opts.isEnemyAI; // horde synths
    this.localIndex = opts.localIndex ?? -1;
    this.loadout = opts.loadout || { primary: this.char.primary, secondary: this.char.secondary, melee: this.char.melee };
    this.hpScale = opts.hpScale || 1;
    this.dmgScale = opts.dmgScale || 1;
    this.modelScale = opts.modelScale || 1;
    this.maxHp = Math.round(this.char.hp * this.hpScale);
    this.hp = this.maxHp;
    this.armor = 0;
    this.alive = false;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.body = { pos: this.pos, vel: this.vel, radius: 0.38 * this.modelScale, height: STAND_H * this.modelScale, onGround: false, stepHeight: 0.55, landVel: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.crouchAmt = 0;
    this.crouching = false;
    this.walking = false;
    this.ads = 0;
    this.aiming = false;
    this.weapons = [];
    this.cur = 0;
    this.switchT = 0;
    // tactical kit: Q, E, C slots with charges + X ultimate (points)
    this.slots = this.isEnemyAI ? [] : makeSlots(this.char.kit);
    this.ultPts = 0;
    this.ultTimer = 0;
    this.abilityLock = 0;
    this.spawnedOnce = false;
    // status effects (seconds left)
    this.blindT = 0;
    this.blindMax = 1;
    this.concT = 0;
    this.stimT = 0;
    this.stealthT = 0;
    this.dmgRedT = 0;
    this.thermalT = 0;
    this.suppressT = 0;
    this.hotT = 0;
    this.hotRate = 0;
    this.revealedT = 0;
    this.revealedBy = null;
    this.zoneSlow = 1;
    this.dodgeT = 0;
    this.dodgeDir = new THREE.Vector3();
    this.moveDir = new THREE.Vector3();
    this.meleeT = -1;
    this.meleeDef = null;
    this.meleeHitDone = false;
    this.lastDamageT = -99;
    this.lastAttacker = null;
    this.spawnProtect = 0;
    this.kills = 0;
    this.deaths = 0;
    this.assists = 0;
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.damageBy = new Map();
    this.respawnT = 0;
    this.kick = 0;
    this.spread = 0;
    this.fireFlash = 0;
    this.stepAcc = 0;
    this.burn = 0;
    this.time = 0;
    this.events = [];
    this.gunGameLevel = 0;
    this.overrideWeapon = null;
    this.speedMul = 1;
    // model
    this.model = new CharacterModel(this.char, this.skin, opts.teamColor ?? null, this.modelScale);
    this.model.root.visible = false;
    this.model.actor = this;
    game.scene.add(this.model.root);
    this.weaponModels = new Map();
  }

  get weapon() {
    return this.weapons[this.cur];
  }

  get height() {
    return this.body.height;
  }

  eyeHeight() {
    return (1.62 - this.crouchAmt * 0.55) * this.modelScale * this.char.build.height;
  }

  eye(out = new THREE.Vector3()) {
    return out.set(this.pos.x, this.pos.y + this.eyeHeight(), this.pos.z);
  }

  aimYaw() {
    return this.yaw + this.recoilYaw;
  }

  aimPitch() {
    return this.pitch + this.recoilPitch;
  }

  forward(out = new THREE.Vector3()) {
    const y = this.aimYaw();
    const p = this.aimPitch();
    return out.set(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
  }

  flatForward(out = new THREE.Vector3()) {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  /** Immune to blind, concussion and slows (fortress ultimate). */
  ccImmune() {
    return this.dmgRedT > 0;
  }

  addHot(amount, dur) {
    // heal-over-time: stacks by taking the stronger rate and longer duration
    this.hotRate = Math.max(this.hotT > 0 ? this.hotRate : 0, amount / dur);
    this.hotT = Math.max(this.hotT, dur);
  }

  addUlt(n) {
    const u = this.slots[3];
    if (!u) return;
    const before = this.ultPts;
    this.ultPts = Math.min(u.cost, this.ultPts + n);
    if (before < u.cost && this.ultPts >= u.cost) this.events.push({ type: 'ultReady' });
  }

  get ultReady() {
    const u = this.slots[3];
    return !!u && this.ultPts >= u.cost;
  }

  /** Equipment pickup: +n charges on every regular slot. Returns true when anything was refilled. */
  refillAbilities(n = 1) {
    let any = false;
    for (let i = 0; i < 3; i++) {
      const s = this.slots[i];
      if (!s || s.charges >= s.max) continue;
      s.charges = Math.min(s.max, s.charges + n);
      if (s.charges >= s.max) s.t = 0;
      any = true;
    }
    return any;
  }

  /** Movement-dependent weapon spread (rad), shared by firing and the HUD crosshair. */
  currentSpread(def) {
    if (!def || def.type === 'melee') return 0;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    let sp = THREE.MathUtils.lerp(def.spread, def.adsSpread, this.ads);
    // running ruins accuracy, walking a little, standing still is precise
    const mv = Math.min(1, hs / BASE_SPEED);
    sp += ((def.moveSpread || 0) + 0.018) * mv * mv * (1 - this.ads * 0.35);
    if (!this.body.onGround) sp += 0.06;
    if (this.crouching && this.body.onGround) sp *= 0.8;
    sp += this.spread;
    if (this.concT > 0) sp += 0.03;
    return sp;
  }

  setLoadout(ids) {
    this.weapons = ids.filter(Boolean).map((id) => new WeaponState(id));
    this.cur = 0;
    this.updateWeaponModel();
  }

  giveWeapon(id) {
    const def = WEAPONS[id];
    if (!def) return;
    // power weapons replace primary slot
    const idx = this.weapons.findIndex((w) => w.def.slot === def.slot || (def.slot === 'primary' && w.def.slot === 'primary'));
    const ws = new WeaponState(id);
    if (idx >= 0) {
      if (this.weapons[idx].id === id) {
        this.weapons[idx].reserve = Math.min(this.weapons[idx].reserve + def.mag * 2, def.reserve * 2);
        return;
      }
      this.weapons[idx] = ws;
      this.cur = idx;
    } else {
      this.weapons.unshift(ws);
      this.cur = 0;
    }
    this.switchT = 0.35;
    this.updateWeaponModel();
  }

  updateWeaponModel() {
    const w = this.weapon;
    if (!w) {
      this.model.setWeapon(null);
      return;
    }
    let m = this.weaponModels.get(w.id);
    if (!m) {
      m = buildWeaponModel(w.id);
      this.weaponModels.set(w.id, m);
    }
    this.model.setWeapon(m);
    this.events.push({ type: 'switch', weapon: w.id });
  }

  spawn(sp) {
    this.pos.set(sp.x, sp.y, sp.z);
    this.vel.set(0, 0, 0);
    this.yaw = sp.yaw;
    this.pitch = 0;
    this.recoilPitch = this.recoilYaw = 0;
    this.hp = this.maxHp;
    this.armor = 0;
    this.alive = true;
    this.crouching = false;
    this.crouchAmt = 0;
    this.body.height = STAND_H * this.modelScale;
    this.meleeT = -1;
    this.burn = 0;
    this.blindT = this.concT = this.stimT = this.stealthT = this.dmgRedT = this.thermalT = 0;
    this.suppressT = this.hotT = this.revealedT = this.dodgeT = 0;
    this.zoneSlow = 1;
    this.abilityLock = 0;
    // first spawn: full kit; respawn: at least one charge everywhere
    for (const sl of this.slots) {
      if (sl.def.ult) continue;
      sl.charges = this.spawnedOnce ? Math.max(sl.charges, 1) : sl.max;
      if (sl.charges >= sl.max) sl.t = 0;
    }
    this.spawnedOnce = true;
    this.spawnProtect = this.isEnemyAI ? 0 : 2.0;
    this.damageBy.clear();
    this.streak = 0;
    if (this.game.mode.gunGame) {
      this.game.mode.applyGunGameLoadout(this);
    } else {
      this.setLoadout([this.loadout.primary, this.loadout.secondary, this.loadout.melee]);
    }
    this.model.reset();
    this.model.root.position.copy(this.pos);
    this.model.root.visible = true;
    this.body.onGround = false;
    this.events.push({ type: 'spawn' });
  }

  // ------------------------------------------------------------------------------------------
  // Per-frame update
  // ------------------------------------------------------------------------------------------

  update(cmd, dt) {
    this.time += dt;
    if (!this.alive) {
      this.model.animate({}, dt);
      return;
    }
    const g = this.game;
    this.spawnProtect = Math.max(0, this.spawnProtect - dt);
    this.revealedT = Math.max(0, this.revealedT - dt);
    this.blindT = Math.max(0, this.blindT - dt);
    this.concT = Math.max(0, this.concT - dt);
    this.stimT = Math.max(0, this.stimT - dt);
    this.stealthT = Math.max(0, this.stealthT - dt);
    this.dmgRedT = Math.max(0, this.dmgRedT - dt);
    this.thermalT = Math.max(0, this.thermalT - dt);
    this.suppressT = Math.max(0, this.suppressT - dt);

    // Look
    this.yaw += cmd.lookX;
    this.pitch = THREE.MathUtils.clamp(this.pitch + cmd.lookY, -1.45, 1.45);
    // recoil recovery
    const rec = Math.min(Math.abs(this.recoilPitch), dt * (2.2 + Math.abs(this.recoilPitch) * 8));
    this.recoilPitch -= Math.sign(this.recoilPitch) * rec;
    this.recoilYaw *= Math.max(0, 1 - dt * 8);
    this.kick = Math.max(0, this.kick - dt * 6);
    this.fireFlash = Math.max(0, this.fireFlash - dt);

    this._updateMovement(cmd, dt);
    this._updateWeapons(cmd, dt);
    this._updateAbilities(cmd, dt);

    // slow natural recovery after a while out of combat, faster with medical support
    if (this.hotT > 0) {
      this.hotT -= dt;
      this.hp = Math.min(this.maxHp, this.hp + this.hotRate * dt);
    } else if (this.time - this.lastDamageT > REGEN_DELAY && this.hp < this.maxHp && !this.isEnemyAI) {
      this.hp = Math.min(this.maxHp, this.hp + REGEN_RATE * dt);
    }
    // hazards
    const gc = this.body.groundCollider;
    if (gc && (gc.tag === 'lava' || gc.tag === 'kill') && this.body.onGround) {
      g.applyDamage(this, gc.tag === 'kill' ? 999 : 80 * dt, null, { weapon: 'lava', env: true });
    }
    if (this.pos.y < g.world.killY) g.applyDamage(this, 999, null, { weapon: 'fall', env: true });
    if (!this.alive) return;

    // model
    const m = this.model;
    m.root.position.copy(this.pos);
    m.root.rotation.y = this.yaw;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const moveAng = hs > 0.1 ? Math.atan2(this.vel.x, this.vel.z) - Math.atan2(-Math.sin(this.yaw), -Math.cos(this.yaw)) : 0;
    const w = this.weapon;
    m.animate({
      speed: hs,
      moveAngle: moveAng,
      onGround: this.body.onGround,
      crouch: this.crouchAmt,
      pitch: this.aimPitch(),
      sprint: false,
      kick: this.kick,
      reload: w && w.reloading ? 1 - w.reloadT / this.reloadTime(w) : -1,
      melee: this.meleeT,
    }, dt);
  }

  reloadTime(w) {
    let t = w.def.reload;
    if (this.stimT > 0) t /= 1.25;
    return t;
  }

  _updateMovement(cmd, dt) {
    const g = this.game;
    const b = this.body;
    const w = this.weapon;
    // crouch (stand up only when there is room)
    if (cmd.crouch) this.crouching = true;
    else if (this.crouching) {
      if (g.world.boxFree(this.pos.x, this.pos.y + 0.05, this.pos.z, b.radius * 0.9, STAND_H * this.modelScale - 0.05)) this.crouching = false;
    }
    this.crouchAmt = THREE.MathUtils.clamp(this.crouchAmt + (this.crouching ? dt : -dt) * 7, 0, 1);
    b.height = (STAND_H - (STAND_H - CROUCH_H) * this.crouchAmt) * this.modelScale;

    // wish direction
    let mx = cmd.moveX;
    let my = cmd.moveY;
    const ml = Math.hypot(mx, my);
    if (ml > 1) {
      mx /= ml;
      my /= ml;
    }
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    // forward = (-sin, -cos), right = (cos, -sin)
    const wx = -sy * my + cy * mx;
    const wz = -cy * my - sy * mx;
    this.moveDir.set(wx, 0, wz);
    // running is the default; walking (Shift) is slow but silent and keeps accuracy
    this.walking = !!cmd.walk && !this.crouching;
    let speed = BASE_SPEED * this.char.speed * this.speedMul * (w ? w.def.speedMul || 1 : 1);
    if (this.walking) speed *= 0.5;
    if (this.crouching) speed *= 0.5;
    speed *= 1 - this.ads * 0.4;
    if (this.stimT > 0) speed *= 1.12;
    if (this.stealthT > 0) speed *= 1.08;
    if (this.concT > 0 && !this.ccImmune()) speed *= 0.6;
    speed *= this.zoneSlow;
    this.zoneSlow = 1;
    const hs = Math.hypot(this.vel.x, this.vel.z);

    if (this.dodgeT > 0) {
      // evasive side-step: short burst in the chosen direction
      this.dodgeT -= dt;
      this.vel.x = this.dodgeDir.x * 15;
      this.vel.z = this.dodgeDir.z * 15;
      if (this.dodgeT <= 0) {
        this.vel.x *= 0.45;
        this.vel.z *= 0.45;
      }
    } else if (b.onGround) {
      const tx = wx * speed;
      const tz = wz * speed;
      // a body needs a moment to reach full pace and to stop
      const accel = (ml > 0.05 ? 34 : 40) * dt;
      const dx = tx - this.vel.x;
      const dz = tz - this.vel.z;
      const dl = Math.hypot(dx, dz);
      if (dl <= accel) {
        this.vel.x = tx;
        this.vel.z = tz;
      } else {
        this.vel.x += (dx / dl) * accel;
        this.vel.z += (dz / dl) * accel;
      }
    } else {
      // limited air control
      this.vel.x += wx * 8 * dt;
      this.vel.z += wz * 8 * dt;
      const nh = Math.hypot(this.vel.x, this.vel.z);
      const cap = Math.max(speed, this._airSpeedCap || speed);
      if (nh > cap) {
        this.vel.x *= cap / nh;
        this.vel.z *= cap / nh;
      }
    }
    // jump
    if (cmd.jumpPressed && b.onGround && this.concT <= 0) {
      this.vel.y = JUMP_V * (this.crouching ? 0.9 : 1);
      b.onGround = false;
      this._airSpeedCap = Math.max(speed, Math.hypot(this.vel.x, this.vel.z));
      this.events.push({ type: 'jump' });
    }
    this.vel.y -= GRAVITY * dt;
    if (this.vel.y < -40) this.vel.y = -40;
    const wasGround = b.onGround;
    b.landVel = 0;
    g.world.moveBody(b, dt);
    if (!wasGround && b.onGround) {
      const lv = b.landVel;
      this.events.push({ type: 'land', v: lv });
      if (lv < -15.5) g.applyDamage(this, (-lv - 15.5) * 7, null, { weapon: 'fall', env: true });
      this._airSpeedCap = 0;
    }
    // footsteps: running is audible, walking / crouching / stealth is not
    if (b.onGround && hs > 1.2) {
      this.stepAcc += hs * dt;
      if (this.stepAcc > 2.2) {
        this.stepAcc = 0;
        if (!this.crouching && !this.walking && this.stealthT <= 0 && hs > 3.3) this.events.push({ type: 'step' });
      }
    }
  }

  canAct() {
    return this.alive;
  }

  _updateWeapons(cmd, dt) {
    const g = this.game;
    const w = this.weapon;
    if (!w) return;
    const def = w.def;
    const rateMul = this.stimT > 0 ? 1.15 : 1;
    w.cooldown -= dt * rateMul;
    if (this.switchT > 0) this.switchT -= dt;

    // weapon switching
    if (cmd.slot >= 0 && cmd.slot < this.weapons.length && cmd.slot !== this.cur) this.switchTo(cmd.slot);
    else if (cmd.nextWeapon && this.weapons.length > 1) {
      let n = (this.cur + 1) % this.weapons.length;
      if (this.weapons[n].def.slot === 'melee' && this.weapons.length > 2 && !cmd.allowMeleeCycle) n = (n + 1) % this.weapons.length;
      this.switchTo(n);
    }

    // aim
    const canAim = def.type !== 'melee' && this.dodgeT <= 0 && this.meleeT < 0 && !(w.reloading && (def.scope === 'sniper' || def.scope === 'lpvo'));
    this.aiming = cmd.aim && canAim && this.switchT <= 0;
    let adsSpeed = 1 / (def.adsTime || 0.2);
    this.ads = THREE.MathUtils.clamp(this.ads + (this.aiming ? dt : -dt) * adsSpeed, 0, 1);

    // reloading
    if (w.reloading) {
      w.reloadT -= dt;
      if (w.reloadT <= 0) {
        if (def.shellReload) {
          w.mag++;
          w.reserve--;
          this.events.push({ type: 'shell' });
          if (w.mag < def.mag && w.reserve > 0) w.reloadT = this.reloadTime(w);
          else {
            w.reloading = false;
            this.events.push({ type: 'reloadEnd' });
          }
        } else {
          const need = def.mag - w.mag;
          const take = Math.min(need, w.reserve);
          w.mag += take;
          w.reserve -= take;
          w.reloading = false;
          this.events.push({ type: 'reloadEnd' });
        }
      }
    }
    if (w.boltT > 0) w.boltT -= dt;

    // quick melee
    if (cmd.melee && this.meleeT < 0 && this.switchT <= 0) {
      const mid = this.weapons.find((x) => x.def.type === 'melee');
      this.startMelee(mid ? mid.def : WEAPONS.knife);
    }
    if (this.meleeT >= 0) {
      const dur = 1 / this.meleeDef.rate;
      this.meleeT += dt / dur;
      if (!this.meleeHitDone && this.meleeT > 0.35) {
        this.meleeHitDone = true;
        g.meleeHit(this, this.meleeDef);
      }
      if (this.meleeT >= 1) this.meleeT = -1;
      return;
    }

    if (cmd.reload) this.startReload();

    // firing
    if (this.switchT > 0 || this.dodgeT > 0) return;
    if (def.type === 'melee') {
      if (cmd.fire && w.cooldown <= 0) {
        w.cooldown = 1 / def.rate;
        this.startMelee(def);
      }
      return;
    }
    const wantsFire = def.auto ? cmd.fire : cmd.firePressed;
    if (def.spinUp) {
      w.spin = THREE.MathUtils.clamp(w.spin + (cmd.fire ? dt : -dt * 1.5) / def.spinUp, 0, 1);
    }
    if (w.burstLeft > 0) {
      if (w.cooldown <= 0 && w.mag > 0) {
        this.fireShot(w);
        w.burstLeft--;
        w.cooldown = w.burstLeft > 0 ? 60 / def.burstRpm : 60 / def.rpm;
      } else if (w.mag <= 0) w.burstLeft = 0;
      return;
    }
    if (def.charge) {
      if (cmd.fire && w.mag > 0 && w.cooldown <= 0 && !w.reloading) {
        if (w.chargeT === 0) this.events.push({ type: 'charge' });
        w.chargeT += dt;
        if (w.chargeT >= def.charge) {
          w.chargeT = 0;
          this.fireShot(w);
          w.cooldown = 60 / def.rpm;
        }
      } else w.chargeT = Math.max(0, w.chargeT - dt * 2);
      if (w.mag <= 0 && !w.reloading && cmd.firePressed) this.startReload();
      return;
    }
    if (wantsFire && w.cooldown <= 0 && w.boltT <= 0) {
      if (w.mag <= 0) {
        if (cmd.firePressed) {
          this.events.push({ type: 'empty' });
          this.startReload();
        }
        w.cooldown = 0.2;
        return;
      }
      if (w.reloading) {
        if (def.shellReload) w.reloading = false;
        else return;
      }
      if (def.spinUp && w.spin < 1) return;
      if (def.burst) {
        w.burstLeft = def.burst;
        this.fireShot(w);
        w.burstLeft--;
        w.cooldown = 60 / def.burstRpm;
      } else {
        this.fireShot(w);
        w.cooldown = 60 / def.rpm;
        if (def.bolt) w.boltT = 60 / def.rpm;
      }
    }
    if (w.mag <= 0 && !w.reloading && w.reserve > 0 && w.cooldown <= 0 && !cmd.fire) this.startReload();
  }

  switchTo(i) {
    if (i === this.cur) return;
    const w = this.weapon;
    if (w) {
      w.reloading = false;
      w.burstLeft = 0;
      w.chargeT = 0;
    }
    this.cur = i;
    this.switchT = 0.4;
    this.ads = 0;
    this.updateWeaponModel();
  }

  startReload() {
    const w = this.weapon;
    if (!w || w.reloading || w.def.type === 'melee') return;
    if (w.mag >= w.def.mag || w.reserve <= 0) return;
    w.reloading = true;
    w.burstLeft = 0;
    w.reloadT = w.def.shellReload ? this.reloadTime(w) * 1.2 : this.reloadTime(w);
    this.events.push({ type: 'reload', weapon: w.id });
  }

  startMelee(def) {
    this.meleeT = 0;
    this.meleeDef = def;
    this.meleeHitDone = false;
    if (this.weapon) this.weapon.reloading = false;
    this.events.push({ type: 'melee', weapon: def });
  }

  fireShot(w) {
    const def = w.def;
    const g = this.game;
    w.mag--;
    this.spawnProtect = 0;
    const eye = this.eye(new THREE.Vector3());
    const fwd = this.forward(new THREE.Vector3());
    let spread = this.currentSpread(def);
    if (this.isBot) spread *= this.botSpreadMul || 1;
    const pellets = def.pellets || 1;
    const right = new THREE.Vector3(Math.cos(this.aimYaw()), 0, -Math.sin(this.aimYaw()));
    const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
    const dirs = [];
    for (let i = 0; i < pellets; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * spread;
      const d = fwd.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
      dirs.push(d);
    }
    if (def.type === 'hitscan') {
      g.hitscan(this, eye, dirs, def);
    } else if (def.type === 'projectile') {
      for (const d of dirs) g.spawnProjectile(this, eye, d, def.projectile, def);
    }
    // recoil
    const rm = (this.ads > 0.5 ? 0.65 : 1) * (this.crouching ? 0.8 : 1) * (this.isBot ? 0.5 : 1);
    this.recoilPitch += def.recoil.v * rm;
    this.recoilYaw += (Math.random() - 0.5) * 2 * def.recoil.h * rm;
    this.kick = Math.min(1, this.kick + (def.kick || 0.05) * 4);
    this.spread = Math.min(0.04, this.spread + def.recoil.v * 0.15);
    this.fireFlash = 0.06;
    this.events.push({ type: 'fire', weapon: w.id });
  }

  _updateAbilities(cmd, dt) {
    this.spread = Math.max(0, this.spread - dt * 0.08);
    this.abilityLock = Math.max(0, this.abilityLock - dt);
    for (let i = 0; i < 3; i++) {
      const s = this.slots[i];
      if (!s || s.charges >= s.max) continue;
      s.t -= dt;
      if (s.t <= 0) {
        s.charges++;
        s.t = s.charges < s.max ? s.cd : 0;
      }
    }
    if (this.slots[3]) {
      this.ultTimer += dt;
      if (this.ultTimer >= 30) {
        this.ultTimer = 0;
        this.addUlt(1);
      }
    }
    if (cmd.ab >= 0) this.tryAbility(cmd.ab);
  }

  /** Can slot i be used right now? */
  abilityReady(i) {
    const s = this.slots[i];
    if (!s || !this.alive || this.suppressT > 0) return false;
    return s.def.ult ? this.ultPts >= s.cost : s.charges > 0;
  }

  tryAbility(i) {
    const s = this.slots[i];
    if (!s) return false;
    if (!this.abilityReady(i) || this.abilityLock > 0 || this.meleeT >= 0 || this.dodgeT > 0) {
      if (this.abilityLock <= 0) this.events.push({ type: 'abilityDenied' });
      return false;
    }
    if (!performAbility(this, s.id)) {
      this.events.push({ type: 'abilityDenied' });
      return false;
    }
    if (s.def.ult) this.ultPts = 0;
    else {
      s.charges--;
      if (s.t <= 0) s.t = s.cd;
    }
    this.abilityLock = 0.45;
    this.spawnProtect = 0;
    this.events.push({ type: 'ability', id: s.id, ult: !!s.def.ult, kind: s.def.kind });
    return true;
  }

  /** Called by game when damage is applied. Returns actual damage taken. */
  takeDamage(amount, info) {
    if (!this.alive) return 0;
    if (this.spawnProtect > 0 && !info.env) return 0;
    let dmg = amount;
    if (this.dmgRedT > 0) dmg *= 0.6;
    if (this.armor > 0) {
      const absorb = Math.min(this.armor, dmg * 0.66);
      this.armor -= absorb;
      dmg -= absorb;
    }
    this.hp -= dmg;
    this.lastDamageT = this.time;
    return dmg;
  }
}
