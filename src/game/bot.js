// Bot AI: perception (FOV + line of sight + hearing), human-like aiming with reaction time and
// decaying aim error, nav-grid path following, objective play, item seeking and ability usage.
import * as THREE from 'three';
import { emptyCommand } from './actor.js';
import { EDGE_JUMP, EDGE_DROP } from '../world/navgrid.js';

export const DIFFICULTY = {
  easy: { label: 'Leicht', reaction: 0.75, aimErr: 0.11, aimSpeed: 2.6, spreadMul: 1.7, fovCos: 0.35, see: 45, think: 0.32, headChance: 0.05, strafe: 0.5, nade: 0.03 },
  normal: { label: 'Normal', reaction: 0.45, aimErr: 0.06, aimSpeed: 4.2, spreadMul: 1.3, fovCos: 0.2, see: 60, think: 0.24, headChance: 0.15, strafe: 0.75, nade: 0.06 },
  hard: { label: 'Schwer', reaction: 0.28, aimErr: 0.035, aimSpeed: 6.5, spreadMul: 1.05, fovCos: 0.05, see: 80, think: 0.17, headChance: 0.3, strafe: 0.9, nade: 0.09 },
  insane: { label: 'Wahnsinn', reaction: 0.16, aimErr: 0.018, aimSpeed: 10, spreadMul: 0.9, fovCos: -0.1, see: 110, think: 0.12, headChance: 0.45, strafe: 1, nade: 0.12 },
};

export const BOT_NAMES = [
  'Viper', 'Ghost', 'Reaper', 'Nova', 'Havoc', 'Blitz', 'Specter', 'Onyx', 'Raven', 'Titan', 'Fury', 'Cipher',
  'Wraith', 'Jackal', 'Kestrel', 'Mamba', 'Orion', 'Saber', 'Talon', 'Vortex', 'Zero', 'Bishop', 'Echo', 'Frost',
  'Hex', 'Kilo', 'Lynx', 'Nomad', 'Pyro', 'Rogue', 'Shade', 'Torque', 'Volk', 'Warden', 'Axel', 'Brick',
];

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class BotBrain {
  constructor(game, actor, difficulty = 'normal') {
    this.game = game;
    this.a = actor;
    this.d = DIFFICULTY[difficulty] || DIFFICULTY.normal;
    actor.botSpreadMul = this.d.spreadMul;
    this.thinkT = Math.random() * 0.3;
    this.target = null;
    this.targetT = 0;
    this.reactT = 0;
    this.lastSeen = null;
    this.lastSeenT = -99;
    this.aimErr = new THREE.Vector3();
    this.path = null;
    this.pathIdx = 0;
    this.goal = null;
    this.goalKind = null;
    this.repathT = 0;
    this.strafeDir = 1;
    this.strafeT = 0;
    this.stuckT = 0;
    this.stuckRef = new THREE.Vector3();
    this.stuckCheck = 0;
    this.jumpCd = 0;
    this.fireHold = 0;
    this.semiT = 0;
    this.crouchT = 0;
    this.visible = false;
    this.aimPoint = new THREE.Vector3();
    this.time = 0;
  }

  reset() {
    this.target = null;
    this.path = null;
    this.goal = null;
    this.lastSeen = null;
  }

  // ------------------------------------------------------------------------------------------

  perceive() {
    const g = this.game;
    const a = this.a;
    const eye = a.eye(_v);
    const fwd = a.flatForward(_v2);
    let best = null;
    let bestScore = Infinity;
    const hunt = a.isEnemyAI;
    // co-op squad bots watch each other's backs: wider awareness
    const fovCos = g.mode.coop && !hunt ? Math.min(this.d.fovCos, -0.3) : this.d.fovCos;
    for (const e of g.actors) {
      if (e === a || !e.alive || !g.isEnemy(a, e)) continue;
      const dx = e.pos.x - a.pos.x;
      const dz = e.pos.z - a.pos.z;
      const dy = e.pos.y - a.pos.y;
      const d = Math.hypot(dx, dy, dz);
      if (d > this.d.see * (hunt ? 1.3 : 1)) continue;
      if (e.cloak > 0 && d > 5 && e.revealedT <= 0) continue;
      const dot = (dx * fwd.x + dz * fwd.z) / (Math.hypot(dx, dz) || 1);
      const attacked = a.lastAttacker === e && a.time - a.lastDamageT < 2.5;
      const heard = d < 9 || (e.fireFlash > 0 && d < 35);
      if (dot < fovCos && !attacked && !heard && e !== this.target) continue;
      // LOS to chest or head
      const ch = e.eye(new THREE.Vector3());
      const ok = g.world.lineOfSight(eye.x, eye.y, eye.z, ch.x, ch.y, ch.z) || g.world.lineOfSight(eye.x, eye.y, eye.z, ch.x, ch.y - 0.6, ch.z);
      if (!ok) continue;
      let score = d;
      if (e === this.target) score -= 12;
      if (attacked) score -= 15;
      if (e.hp < 40) score -= 5;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    if (best) {
      if (best !== this.target) {
        this.target = best;
        this.reactT = this.d.reaction * (0.7 + Math.random() * 0.6);
        const err = this.d.aimErr * (1.5 + Math.random());
        this.aimErr.set((Math.random() - 0.5) * err, (Math.random() - 0.5) * err * 0.6, 0);
      }
      this.visible = true;
      this.lastSeen = best.pos.clone();
      this.lastSeenT = this.time;
    } else {
      this.visible = false;
      if (this.target && (!this.target.alive || this.time - this.lastSeenT > 1.2)) this.target = null;
    }
  }

  // ------------------------------------------------------------------------------------------

  chooseGoal() {
    const g = this.game;
    const a = this.a;
    // low health: look for health pickups
    if (a.hp < a.maxHp * 0.45 && !a.isEnemyAI) {
      const hp = this.nearestPickup((p) => p.type === 'health' && p.active, 40);
      if (hp) return this.setGoal(hp.pos, 'item');
    }
    const w = a.weapons[0];
    if (w && w.reserve + w.mag < w.def.mag && !a.isEnemyAI) {
      const am = this.nearestPickup((p) => p.type === 'ammo' && p.active, 40);
      if (am) return this.setGoal(am.pos, 'item');
    }
    // hunting horde AI: chase nearest human/ally
    if (a.isEnemyAI) {
      let best = null;
      let bd = Infinity;
      for (const e of g.actors) {
        if (!e.alive || !g.isEnemy(a, e)) continue;
        const d = e.pos.distanceToSquared(a.pos);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      if (best) return this.setGoal(best.pos, 'hunt');
    }
    // investigate last known (less often in objective modes)
    const objMode = !!g.mode.botHold;
    if (this.lastSeen && this.time - this.lastSeenT < 5 && Math.random() < (objMode ? 0.3 : 0.7)) return this.setGoal(this.lastSeen, 'investigate');
    // objective
    const og = g.mode.botGoal ? g.mode.botGoal(a) : null;
    if (og && Math.random() < (objMode ? 0.9 : 0.8) && this.setGoal(og, 'objective')) return true;
    // power weapons
    if (Math.random() < 0.25) {
      const pw = this.nearestPickup((p) => p.type === 'weapon' && p.active && !a.weapons.some((x) => x.id === p.weapon), 60);
      if (pw) return this.setGoal(pw.pos, 'item');
    }
    if (Math.random() < 0.15) {
      const ar = this.nearestPickup((p) => (p.type === 'armor' || p.type === 'grenade') && p.active, 50);
      if (ar) return this.setGoal(ar.pos, 'item');
    }
    // roam: prefer areas toward enemies sometimes
    const nav = g.nav;
    const n = nav.randomNode();
    if (n >= 0 && this.setGoal(new THREE.Vector3(nav.x[n], nav.y[n], nav.z[n]), 'roam')) return true;
    this.goalCd = 0.6; // nothing reachable right now: don't search again every frame
    return false;
  }

  nearestPickup(pred, maxD) {
    let best = null;
    let bd = maxD * maxD;
    for (const p of this.game.pickups) {
      if (!pred(p)) continue;
      const d = p.pos.distanceToSquared(this.a.pos);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  setGoal(pos, kind) {
    const nav = this.game.nav;
    const a = this.a;
    const s = nav.nearest(a.pos.x, a.pos.y, a.pos.z);
    const e = nav.nearest(pos.x, pos.y, pos.z, 5, true);
    if (s < 0 || e < 0) return false;
    const p = nav.findPath(s, e, 9000);
    if (!p) {
      this.path = null;
      return false;
    }
    this.path = nav.toWaypoints(p);
    this.pathIdx = Math.min(1, this.path.length - 1);
    this.goal = pos.clone();
    this.goalKind = kind;
    this.repathT = kind === 'hunt' ? 1.5 : kind === 'investigate' ? 2 : 6 + Math.random() * 4;
    return true;
  }

  // ------------------------------------------------------------------------------------------

  think(dt) {
    const a = this.a;
    const g = this.game;
    const c = emptyCommand();
    this.time += dt;
    if (!a.alive) return c;
    if (g.mode.freeze) return c;
    this.thinkT -= dt;
    if (this.thinkT <= 0) {
      this.thinkT = this.d.think * (0.8 + Math.random() * 0.4);
      this.perceive();
    }
    this.jumpCd -= dt;
    const t = this.target && this.target.alive ? this.target : null;

    // --- path / goal management
    this.repathT -= dt;
    this.goalCd = (this.goalCd || 0) - dt;
    const needGoal = (!this.path || this.pathIdx >= this.path.length || this.repathT <= 0) && this.goalCd <= 0;
    // standing on an objective that still needs taking: stay inside the zone and fight from there
    const hold = g.mode.botHold && !a.isEnemyAI ? g.mode.botHold(a) : null;
    if (hold) {
      if (needGoal) {
        const r = hold.radius * 0.55;
        _v.set(hold.x + (Math.random() - 0.5) * 2 * r, hold.y, hold.z + (Math.random() - 0.5) * 2 * r);
        if (!this.setGoal(_v, 'objective')) this.goalCd = 0.5;
      }
    } else if (needGoal && !(t && this.visible && !a.isEnemyAI && this.goalKind !== 'objective')) this.chooseGoal();
    if (!hold && t && this.visible && (this.repathT <= 0 || !this.path) && !a.isEnemyAI) {
      // reposition toward/around target
      const w = a.weapon;
      const pref = this.preferredRange(w);
      const d = t.pos.distanceTo(a.pos);
      if (d > pref * 1.4) {
        if (!this.setGoal(t.pos, 'chase')) this.repathT = 0.8;
      } else this.repathT = 1 + Math.random();
    }

    // --- movement direction from path
    let mvx = 0;
    let mvz = 0;
    let wantJump = false;
    if (this.path && this.pathIdx < this.path.length) {
      const wp = this.path[this.pathIdx];
      const dx = wp.x - a.pos.x;
      const dz = wp.z - a.pos.z;
      const dxz = Math.hypot(dx, dz);
      const dy = wp.y - a.pos.y;
      if (dxz < 0.6 && Math.abs(dy) < 1.6) {
        this.pathIdx++;
      } else if (dxz < 0.35 && dy < -1.6) {
        this.pathIdx++;
      } else {
        mvx = dx / (dxz || 1);
        mvz = dz / (dxz || 1);
        if (wp.flag === EDGE_JUMP && dxz < 1.6 && a.body.onGround) wantJump = true;
        if (wp.flag === EDGE_DROP) {
          /* just walk off */
        }
      }
      if (this.pathIdx >= this.path.length) this.path = null;
    }

    // --- combat
    let firing = false;
    const w = a.weapon;
    if (t) {
      this.targetT += dt;
      this.reactT -= dt;
      const aimP = this.computeAimPoint(t);
      const eye = a.eye(_v);
      const dx = aimP.x - eye.x;
      const dy = aimP.y - eye.y;
      const dz = aimP.z - eye.z;
      const dist = Math.hypot(dx, dy, dz);
      // aim error decays while tracking
      this.aimErr.multiplyScalar(Math.max(0, 1 - dt * (0.6 + this.d.aimSpeed * 0.12)));
      // ...but never settles into perfect tracking: small drift, larger against moving targets
      this.wobbleT = (this.wobbleT || 0) - dt;
      if (this.wobbleT <= 0) {
        this.wobbleT = 0.3 + Math.random() * 0.45;
        const mv = Math.min(1, Math.hypot(t.vel.x, t.vel.z) / 5);
        const e = this.d.aimErr * (0.35 + 0.5 * mv) * (a.isEnemyAI ? 1.4 : 1);
        this.aimErr.x += (Math.random() - 0.5) * e;
        this.aimErr.y += (Math.random() - 0.5) * e * 0.6;
      }
      const wantYaw = Math.atan2(-dx, -dz) + this.aimErr.x;
      const wantPitch = Math.atan2(dy, Math.hypot(dx, dz)) + this.aimErr.y;
      const turn = this.d.aimSpeed * dt * (this.visible ? 1 : 0.5);
      const dyaw = angDiff(wantYaw, a.yaw);
      const dpitch = wantPitch - a.pitch;
      // smooth damped turning
      a.yaw += THREE.MathUtils.clamp(dyaw * Math.min(1, dt * 9), -turn, turn);
      a.pitch += THREE.MathUtils.clamp(dpitch * Math.min(1, dt * 9), -turn, turn);
      a.pitch = THREE.MathUtils.clamp(a.pitch, -1.4, 1.4);
      const err = Math.abs(angDiff(wantYaw, a.yaw)) + Math.abs(wantPitch - a.pitch);
      const tol = Math.max(0.025, Math.atan2(0.6, dist)) + (w && w.def.pellets ? 0.05 : 0);
      if (this.visible && this.reactT <= 0 && err < tol * 1.5 && w) {
        if (w.def.type === 'melee') {
          if (dist < w.def.reach + 0.4) firing = true;
        } else if (dist < this.effectiveRange(w)) firing = true;
      }
      // melee when close
      if (this.visible && dist < 2.2 && this.reactT <= 0 && Math.random() < 0.08) c.melee = true;
      // combat movement: strafe + range keeping
      this.strafeT -= dt;
      if (this.strafeT <= 0) {
        this.strafeDir = Math.random() < 0.5 ? -1 : 1;
        this.strafeT = 0.5 + Math.random() * 1.2;
        if (Math.random() < 0.15 * this.d.strafe && this.jumpCd <= 0) wantJump = true;
        this.crouchT = Math.random() < 0.15 ? 0.8 + Math.random() : 0;
      }
      if (this.visible && !a.isEnemyAI) {
        const pref = this.preferredRange(w);
        const flat = Math.hypot(dx, dz) || 1;
        const fx = dx / flat;
        const fz = dz / flat;
        let along = 0;
        if (dist > pref * 1.25) along = 1;
        else if (dist < pref * 0.6) along = -0.8;
        // combine with path dir if chasing
        const sx = -fz * this.strafeDir * this.d.strafe;
        const sz = fx * this.strafeDir * this.d.strafe;
        if (along !== 0 && mvx === 0 && mvz === 0) {
          mvx = fx * along;
          mvz = fz * along;
        } else if (along < 0) {
          mvx = fx * along;
          mvz = fz * along;
        }
        mvx += sx;
        mvz += sz;
      } else if (a.isEnemyAI && this.visible) {
        // rushers keep charging, shooters strafe a bit
        const flat = Math.hypot(dx, dz) || 1;
        if (w && w.def.type !== 'melee') {
          mvx += (-dz / flat) * this.strafeDir * 0.5;
          mvz += (dx / flat) * this.strafeDir * 0.5;
          if (dist < 8) {
            mvx -= (dx / flat) * 0.5;
            mvz -= (dz / flat) * 0.5;
          }
        } else if (mvx === 0 && mvz === 0) {
          mvx = dx / flat;
          mvz = dz / flat;
        }
      }
      // grenades
      if (this.visible && a.grenades > 0 && dist > 9 && dist < 26 && Math.random() < this.d.nade * dt * 3) {
        a.pitch = Math.min(1.0, a.pitch + 0.12 + dist * 0.008);
        c.grenade = true;
      }
      // abilities
      this.useAbilityAI(c, t, dist);
      // weapon management
      if (w && w.def.type !== 'melee') {
        if (w.mag === 0 && w.reserve === 0 && a.weapons.length > 1) c.nextWeapon = true;
        if (w.def.scope === 'sniper' && dist < 7 && a.weapons.length > 1) c.slot = 1;
        if (w.mag === 0 && w.reserve > 0) c.reload = true;
        c.aim = (w.def.scope && dist > 15) || (dist > 25 && this.d !== undefined && Math.random() < 0.9);
      }
    } else {
      this.targetT = 0;
      // look where we're going (or at last seen)
      let lookX = mvx;
      let lookZ = mvz;
      if (this.lastSeen && this.time - this.lastSeenT < 3) {
        lookX = this.lastSeen.x - a.pos.x;
        lookZ = this.lastSeen.z - a.pos.z;
      }
      if (lookX !== 0 || lookZ !== 0) {
        const wantYaw = Math.atan2(-lookX, -lookZ);
        a.yaw += THREE.MathUtils.clamp(angDiff(wantYaw, a.yaw) * Math.min(1, dt * 5), -4 * dt, 4 * dt);
      }
      a.pitch *= Math.max(0, 1 - dt * 3);
      // reload when idle
      if (w && w.def.type !== 'melee' && w.mag < w.def.mag * 0.5 && w.reserve > 0) c.reload = true;
      // switch back to primary
      if (a.cur !== 0 && a.weapons[0] && (a.weapons[0].mag > 0 || a.weapons[0].reserve > 0)) c.slot = 0;
      // sprint on long paths
      c.sprint = this.path && this.path.length - this.pathIdx > 3;
      if (a.hp < a.maxHp * 0.4 && a.char.ability.id === 'heal' && a.abilityCd <= 0) c.ability = true;
    }

    // fire control (semi-auto cadence)
    if (firing && w) {
      if (w.def.auto || w.def.type === 'melee' || w.def.charge) {
        c.fire = true;
        c.firePressed = true;
      } else {
        this.semiT -= dt;
        if (this.semiT <= 0) {
          c.fire = true;
          c.firePressed = true;
          this.semiT = 60 / (w.def.rpm || 300) + 0.04 + Math.random() * 0.12 * (1 - this.d.strafe * 0.5);
        }
      }
      // short bursts for automatic weapons at range
      if (w.def.auto && w.def.type === 'hitscan' && !w.def.spinUp) {
        this.fireHold += dt;
        const dist = t ? t.pos.distanceTo(a.pos) : 0;
        if (dist > 22 && this.fireHold > 0.45) {
          c.fire = false;
          if (this.fireHold > 0.7) this.fireHold = 0;
        }
      }
    } else this.fireHold = 0;

    // --- convert world move to local command
    const ml = Math.hypot(mvx, mvz);
    if (ml > 0.01) {
      mvx /= Math.max(1, ml);
      mvz /= Math.max(1, ml);
      const sy = Math.sin(a.yaw);
      const cy = Math.cos(a.yaw);
      c.moveY = mvx * -sy + mvz * -cy;
      c.moveX = mvx * cy + mvz * -sy;
    }
    if (c.sprint && c.moveY < 0.5) c.sprint = false;
    if (this.crouchT > 0 && t) {
      this.crouchT -= dt;
      c.crouch = true;
    }
    // stuck detection
    this.stuckCheck -= dt;
    if (this.stuckCheck <= 0) {
      this.stuckCheck = 0.8;
      const moved = this.stuckRef.distanceTo(a.pos);
      if (ml > 0.3 && moved < 0.35) {
        this.stuckT += 0.8;
        if (this.stuckT >= 1.6) {
          wantJump = true;
          this.strafeDir *= -1;
        }
        if (this.stuckT >= 3.2) {
          this.path = null;
          this.stuckT = 0;
          this.chooseGoal();
        }
      } else this.stuckT = 0;
      this.stuckRef.copy(a.pos);
    }
    if (wantJump && this.jumpCd <= 0) {
      c.jumpPressed = true;
      c.jump = true;
      this.jumpCd = 0.6;
    }
    return c;
  }

  computeAimPoint(t) {
    const p = this.aimPoint;
    const head = Math.random() < this.d.headChance ? 0.12 : -0.35;
    t.eye(p);
    p.y += head * t.modelScale;
    const w = this.a.weapon;
    if (w && w.def.type === 'projectile' && w.def.projectile) {
      const pr = w.def.projectile;
      const d = p.distanceTo(this.a.eye(_v2));
      const tt = d / pr.speed;
      p.addScaledVector(t.vel, tt * 0.8);
      if (pr.gravity) p.y += 0.5 * pr.gravity * tt * tt;
      if (pr.splashR > 3) p.y -= 0.9; // aim at feet
    }
    return p;
  }

  preferredRange(w) {
    if (!w) return 12;
    const d = w.def;
    if (d.type === 'melee') return 1.2;
    if (d.pellets) return 6;
    if (d.scope === 'sniper') return 40;
    if (d.scope === 'lpvo' || d.scope === 'holo') return 26;
    if (d.type === 'projectile' && d.projectile.splashR > 3) return 18;
    if (d.rpm > 800) return 10;
    return 16;
  }

  effectiveRange(w) {
    const d = w.def;
    if (d.pellets) return 22;
    if (d.range) return d.range[1] * 1.6;
    return 60;
  }

  useAbilityAI(c, t, dist) {
    const a = this.a;
    if (a.abilityCd > 0) return;
    const id = a.char.ability.id;
    const r = Math.random();
    switch (id) {
      case 'adrenaline':
        if (dist < 20 && r < 0.05) c.ability = true;
        break;
      case 'barrier':
        if (a.time - a.lastDamageT < 0.5 && r < 0.2) c.ability = true;
        break;
      case 'cloak':
        if (dist > 15 && r < 0.02) c.ability = true;
        break;
      case 'heal':
        if (a.hp < a.maxHp * 0.5) c.ability = true;
        break;
      case 'turret':
        if (dist < 30 && r < 0.04) c.ability = true;
        break;
      case 'cluster':
        if (dist > 7 && dist < 22 && r < 0.03) {
          a.pitch = Math.min(1.0, a.pitch + 0.15 + dist * 0.008);
          c.ability = true;
        }
        break;
      case 'scan':
        if (r < 0.01) c.ability = true;
        break;
      case 'dash':
        if (dist < 11 && dist > 3 && r < 0.06) c.ability = true;
        break;
    }
  }
}
