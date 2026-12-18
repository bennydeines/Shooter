// Actor: a combatant (human player or bot). Shared movement, weapons, abilities and health logic.
// Humans and bots both drive an actor through the same command structure.
import * as THREE from 'three';
import { WEAPONS, GRENADE } from './weapons.js';
import { CharacterModel } from './charModel.js';
import { buildWeaponModel } from './weaponModels.js';

export const STAND_H = 1.8;
export const CROUCH_H = 1.2;
const GRAVITY = 20;
const BASE_SPEED = 6.0;
const JUMP_V = 7.2;

export function emptyCommand() {
  return {
    moveX: 0, moveY: 0, lookX: 0, lookY: 0,
    fire: false, firePressed: false, aim: false, jump: false, jumpPressed: false,
    crouch: false, crouchPressed: false, sprint: false,
    reload: false, melee: false, grenade: false, ability: false,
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
    this.body = { pos: this.pos, vel: this.vel, radius: 0.38 * Math.min(1.2, this.char.build.bulk) * this.modelScale, height: STAND_H * this.modelScale, onGround: false, stepHeight: 0.55, landVel: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.crouchAmt = 0;
    this.crouching = false;
    this.sliding = 0;
    this.slideCd = 0;
    this.sprinting = false;
    this.ads = 0;
    this.aiming = false;
    this.doubleJumpUsed = false;
    this.weapons = [];
    this.cur = 0;
    this.switchT = 0;
    this.grenades = 2;
    this.grenadeCd = 0;
    this.abilityCd = 0;
    this.abilityT = 0;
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
    this.cloak = 0;
    this.scanT = 0;
    this.revealedT = 0;
    this.burn = 0;
    this.time = 0;
    this.events = [];
    this.gunGameLevel = 0;
    this.overrideWeapon = null;
    this.speedMul = 1;
    this.dashT = 0;
    this.dashHitSet = null;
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

  hasPassive(id) {
    return this.char.passive.id === id;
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
    if (this.cloak > 0) m.visible = false;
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
    this.sliding = 0;
    this.meleeT = -1;
    this.abilityT = 0;
    this.cloak = 0;
    this.scanT = 0;
    this.burn = 0;
    this.spawnProtect = this.isEnemyAI ? 0 : 2.0;
    this.grenades = this.hasPassive('scavenger') ? 3 : 2;
    this.abilityCd = Math.min(this.abilityCd, this.char.ability.cd * 0.35);
    this.damageBy.clear();
    this.streak = 0;
    if (this.game.mode.gunGame) {
      this.game.mode.applyGunGameLoadout(this);
    } else {
      this.setLoadout([this.loadout.primary, this.loadout.secondary, this.loadout.melee]);
    }
    this.model.reset();
    this.model.setCloak(false);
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
    this.abilityCd = Math.max(0, this.abilityCd - dt);
    this.grenadeCd = Math.max(0, this.grenadeCd - dt);
    this.slideCd = Math.max(0, this.slideCd - dt);
    this.revealedT = Math.max(0, this.revealedT - dt);
    if (this.abilityT > 0) {
      this.abilityT -= dt;
      if (this.abilityT <= 0) this.endAbility();
    }
    if (this.cloak > 0) {
      this.cloak = Math.max(0, this.cloak - dt);
      if (this.cloak === 0) this.model.setCloak(false);
    }
    this.scanT = Math.max(0, this.scanT - dt);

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
    this._updateAbility(cmd, dt);

    // regen
    const regenDelay = this.hasPassive('regen') ? 2.5 : 5;
    const regenRate = this.hasPassive('regen') ? 32 : 18;
    if (this.time - this.lastDamageT > regenDelay && this.hp < this.maxHp && !this.isEnemyAI) {
      this.hp = Math.min(this.maxHp, this.hp + regenRate * dt);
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
      sprint: this.sprinting,
      kick: this.kick,
      reload: w && w.reloading ? 1 - w.reloadT / this.reloadTime(w) : -1,
      melee: this.meleeT,
    }, dt);
  }

  reloadTime(w) {
    let t = w.def.reload;
    if (this.hasPassive('fastreload')) t *= 0.75;
    if (this.abilityT > 0 && this.char.ability.id === 'adrenaline') t /= 1.3;
    return t;
  }

  _updateMovement(cmd, dt) {
    const g = this.game;
    const b = this.body;
    const w = this.weapon;
    // crouch / slide
    const wantCrouch = cmd.crouch;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (cmd.crouchPressed && this.sprinting && b.onGround && hs > 6 && this.slideCd <= 0) {
      this.sliding = 0.8;
      this.slideCd = 1.2;
      const boost = Math.max(hs * 1.2, 10.5);
      this.vel.x = (this.vel.x / hs) * boost;
      this.vel.z = (this.vel.z / hs) * boost;
      this.events.push({ type: 'slide' });
    }
    if (this.sliding > 0) {
      this.sliding -= dt;
      if (!b.onGround || hs < 3.5) this.sliding = 0;
    }
    const targetCrouch = wantCrouch || this.sliding > 0;
    if (targetCrouch) this.crouching = true;
    else if (this.crouching) {
      // stand only if room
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
    // sprint
    const firing = (cmd.fire && w && w.def.type !== 'melee') || (w && w.reloading && false);
    this.sprinting = cmd.sprint && my > 0.5 && !this.aiming && !this.crouching && !firing && this.meleeT < 0;
    let speed = BASE_SPEED * this.char.speed * this.speedMul * (w ? w.def.speedMul || 1 : 1);
    if (this.sprinting) speed *= 1.42;
    if (this.crouching) speed *= 0.55;
    speed *= 1 - this.ads * 0.38;
    if (this.abilityT > 0 && this.char.ability.id === 'adrenaline') speed *= 1.3;
    if (this.cloak > 0) speed *= 1.1;

    if (this.dashT > 0) {
      this.dashT -= dt;
      const f = this.flatForward(new THREE.Vector3());
      this.vel.x = f.x * 24;
      this.vel.z = f.z * 24;
      this.vel.y = Math.max(this.vel.y, 0);
      g.dashHit(this);
    } else if (this.sliding > 0) {
      // low friction slide, slight steering
      const dec = 7 * dt;
      const nh = Math.max(0, hs - dec);
      if (hs > 0.01) {
        this.vel.x = (this.vel.x / hs) * nh + wx * 4 * dt;
        this.vel.z = (this.vel.z / hs) * nh + wz * 4 * dt;
      }
    } else if (b.onGround) {
      const tx = wx * speed;
      const tz = wz * speed;
      const accel = (ml > 0.05 ? 60 : 45) * dt;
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
      // air control
      this.vel.x += wx * 14 * dt;
      this.vel.z += wz * 14 * dt;
      const nh = Math.hypot(this.vel.x, this.vel.z);
      const cap = Math.max(speed, this._airSpeedCap || speed);
      if (nh > cap) {
        this.vel.x *= cap / nh;
        this.vel.z *= cap / nh;
      }
    }
    // jump
    if (cmd.jumpPressed) {
      if (b.onGround) {
        this.vel.y = JUMP_V * (this.crouching ? 0.9 : 1);
        b.onGround = false;
        this._airSpeedCap = Math.max(speed, Math.hypot(this.vel.x, this.vel.z));
        this.doubleJumpUsed = false;
        this.sliding = 0;
        this.events.push({ type: 'jump' });
      } else if (this.hasPassive('doublejump') && !this.doubleJumpUsed) {
        this.doubleJumpUsed = true;
        this.vel.y = JUMP_V * 0.95;
        if (ml > 0.1) {
          this.vel.x = wx * speed * 1.05;
          this.vel.z = wz * speed * 1.05;
        }
        this.events.push({ type: 'doublejump' });
      }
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
    // footsteps
    if (b.onGround && hs > 2.5 && this.sliding <= 0) {
      this.stepAcc += hs * dt;
      const stride = this.sprinting ? 2.6 : 2.1;
      if (this.stepAcc > stride) {
        this.stepAcc = 0;
        if (!this.crouching && this.cloak <= 0) this.events.push({ type: 'step' });
      }
    }
  }

  canAct() {
    return this.alive && this.dashT <= 0;
  }

  _updateWeapons(cmd, dt) {
    const g = this.game;
    const w = this.weapon;
    if (!w) return;
    const def = w.def;
    const rateMul = this.abilityT > 0 && this.char.ability.id === 'adrenaline' ? 1.3 : 1;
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
    const canAim = def.type !== 'melee' && !this.sprinting && this.meleeT < 0 && !(w.reloading && (def.scope === 'sniper' || def.scope === 'lpvo'));
    this.aiming = cmd.aim && canAim && this.switchT <= 0;
    let adsSpeed = 1 / (def.adsTime || 0.2);
    if (this.hasPassive('steady')) adsSpeed *= 1.35;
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
    if (this.switchT > 0 || this.dashT > 0) return;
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
    this.sprinting = false;
    if (this.weapon) this.weapon.reloading = false;
    this.breakCloak();
    this.events.push({ type: 'melee', weapon: def });
  }

  breakCloak() {
    if (this.cloak > 0) {
      this.cloak = 0;
      this.model.setCloak(false);
      if (this.abilityT > 0 && this.char.ability.id === 'cloak') this.abilityT = 0;
    }
  }

  fireShot(w) {
    const def = w.def;
    const g = this.game;
    w.mag--;
    this.spawnProtect = 0;
    this.breakCloak();
    const eye = this.eye(new THREE.Vector3());
    const fwd = this.forward(new THREE.Vector3());
    const hs = Math.hypot(this.vel.x, this.vel.z);
    let spread = THREE.MathUtils.lerp(def.spread, def.adsSpread, this.ads);
    spread += (def.moveSpread || 0) * Math.min(1, hs / 6);
    if (!this.body.onGround) spread += 0.02;
    if (this.crouching && this.body.onGround) spread *= 0.8;
    spread += this.spread;
    if (this.hasPassive('steady')) spread *= 0.8;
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

  _updateAbility(cmd, dt) {
    const g = this.game;
    this.spread = Math.max(0, this.spread - dt * 0.08);
    // grenade
    if (cmd.grenade && this.grenades > 0 && this.grenadeCd <= 0 && this.meleeT < 0) {
      this.grenades--;
      this.grenadeCd = 0.9;
      const eye = this.eye(new THREE.Vector3());
      const dir = this.forward(new THREE.Vector3());
      dir.y += 0.18;
      dir.normalize();
      g.spawnProjectile(this, eye, dir, GRENADE, null);
      this.breakCloak();
      this.events.push({ type: 'throw' });
    }
    if (cmd.ability && this.abilityCd <= 0) this.useAbility();
  }

  useAbility() {
    const g = this.game;
    const ab = this.char.ability;
    this.abilityCd = ab.cd;
    this.abilityT = ab.dur;
    const eye = this.eye(new THREE.Vector3());
    const f = this.flatForward(new THREE.Vector3());
    switch (ab.id) {
      case 'adrenaline':
        break;
      case 'barrier':
        g.spawnBarrier(this, this.pos.clone().addScaledVector(f, 2.2), this.yaw, ab.dur);
        break;
      case 'cloak':
        this.cloak = ab.dur;
        this.model.setCloak(true);
        break;
      case 'heal':
        g.healPulse(this, 60, 9);
        break;
      case 'turret':
        g.spawnTurret(this, this.pos.clone().addScaledVector(f, 1.6), ab.dur);
        break;
      case 'cluster': {
        const dir = this.forward(new THREE.Vector3());
        dir.y += 0.2;
        dir.normalize();
        g.spawnProjectile(this, eye, dir, { kind: 'cluster', speed: 22, gravity: 18, radius: 0.15, splashR: 4.5, splashDmg: 70, fuse: 1.2, bounce: 0.35, life: 5, color: 0xff5020 }, null);
        break;
      }
      case 'scan':
        this.scanT = ab.dur;
        g.pulseScan(this, 45, ab.dur);
        break;
      case 'dash':
        this.dashT = ab.dur;
        this.dashHitSet = new Set();
        this.sliding = 0;
        break;
    }
    this.events.push({ type: 'ability', id: ab.id });
  }

  endAbility() {
    this.abilityT = 0;
  }

  /** Called by game when damage is applied. Returns actual damage taken. */
  takeDamage(amount, info) {
    if (!this.alive) return 0;
    if (this.spawnProtect > 0 && !info.env) return 0;
    let dmg = amount;
    if (this.hasPassive('armored')) dmg *= 0.85;
    if (info.explosive && this.hasPassive('blastproof')) dmg *= 0.5;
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
