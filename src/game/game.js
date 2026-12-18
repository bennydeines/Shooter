// Match orchestration: world + actors + combat resolution + entities + modes + local split-screen players.
import * as THREE from 'three';
import { CollisionWorld } from '../world/collision.js';
import { MapBuilder } from '../world/builder.js';
import { setupEnvironment } from '../world/env.js';
import { NavGrid } from '../world/navgrid.js';
import { LightSlots } from '../world/lights.js';
import { mapById } from '../world/maps/index.js';
import { updateAnimatedMaterials, neon } from '../core/materials.js';
import { Actor } from './actor.js';
import { BotBrain, BOT_NAMES } from './bot.js';
import { createMode, MODES } from './modes.js';
import { Effects } from './effects.js';
import { Projectile, Turret, Barrier, Pickup } from './entities.js';
import { CHARACTERS, TEAM_COLORS, charById } from './characters.js';
import { WEAPONS } from './weapons.js';
import { LocalPlayer } from './player.js';
import { updateSkinMaterials } from './charModel.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

function raySphere(o, d, cx, cy, cz, r, maxT) {
  const ox = o.x - cx;
  const oy = o.y - cy;
  const oz = o.z - cz;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const c = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const s = Math.sqrt(disc);
  let t = -b - s;
  if (t < 0) t = -b + s >= 0 ? 0 : -1;
  return t >= 0 && t <= maxT ? t : -1;
}

function rayVCapsule(o, d, cx, cz, y0, y1, r, maxT) {
  const ox = o.x - cx;
  const oz = o.z - cz;
  const a = d.x * d.x + d.z * d.z;
  if (a > 1e-9) {
    const b = ox * d.x + oz * d.z;
    const c = ox * ox + oz * oz - r * r;
    const disc = b * b - a * c;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / a;
      if (t >= 0 && t <= maxT) {
        const y = o.y + d.y * t;
        if (y >= y0 && y <= y1) return t;
      }
    }
  }
  const t1 = raySphere(o, d, cx, y0, cz, r, maxT);
  const t2 = raySphere(o, d, cx, y1, cz, r, maxT);
  if (t1 < 0) return t2;
  if (t2 < 0) return t1;
  return Math.min(t1, t2);
}

export class Game {
  constructor(app, cfg) {
    this.app = app;
    this.cfg = cfg;
    this.renderer = app.renderer;
    this.audio = app.audio;
    this.input = app.input;
    this.scene = new THREE.Scene();
    this.world = new CollisionWorld();
    this.actors = [];
    this.bots = new Map();
    this.locals = [];
    this.projectiles = [];
    this.turrets = [];
    this.barriers = [];
    this.pickups = [];
    this.killfeed = [];
    this.time = 0;
    this.paused = false;
    this.ended = false;
    this.endT = 0;
    this.slowmo = 1;
    this.pointMarkers = [];
    this._viewPos = [];
  }

  // ------------------------------------------------------------------------------------------
  // Loading
  // ------------------------------------------------------------------------------------------

  load() {
    const cfg = this.cfg;
    const def = mapById(cfg.map);
    this.mapDef = def;
    const q = this.renderer.quality;
    this.world.bounds = def.bounds;
    this.world.killY = def.killY ?? -20;
    const b = new MapBuilder(this.world, 7);
    def.build(b);
    b.finalize();
    this.scene.add(b.root);
    this.lightSlots = new LightSlots(this.scene, q.lights);
    for (const l of b.lights) this.lightSlots.add(l.x, l.y, l.z, l.color, l.intensity, l.distance, l.flicker);
    this.builder = b;
    this.mapSpawns = b.spawns;
    this.mapPoints = b.points;
    this.env = setupEnvironment(this.scene, this.renderer.r, def.theme, def.bounds, q);
    this.renderer.r.toneMappingExposure = def.theme.exposure ?? 1;
    this.renderer.setBloom(def.theme.bloom);
    this.renderer.setGrade(def.theme.grade);
    this.nav = new NavGrid(this.world, def.bounds, 1).build();
    this.effects = new Effects(this.scene, q);
    for (const p of b.pickups) {
      if (cfg.mode === 'gun' && (p.type === 'weapon' || p.type === 'ammo')) continue;
      this.pickups.push(new Pickup(this, p));
    }
    this.mode = createMode(this, cfg);
    this.buildMinimap();

    // --- actors: humans
    const modeInfo = MODES[cfg.mode];
    cfg.players.forEach((p, i) => {
      const ch = charById(p.char);
      let team = modeInfo.teams ? p.team ?? i % 2 : -1;
      if (modeInfo.coop) team = 0;
      const a = this.addActor({
        name: p.name || `Spieler ${i + 1}`,
        char: ch,
        skin: ch.skins[p.skin || 0],
        team,
        isBot: false,
        localIndex: i,
        loadout: { primary: p.primary || ch.primary, secondary: p.secondary || ch.secondary, melee: p.melee || ch.melee },
        teamColor: modeInfo.teams && !modeInfo.coop ? TEAM_COLORS[team] : null,
      });
      a.model.setLayer(10 + i);
      const lp = new LocalPlayer(this, a, i, p.device, p.settings || this.app.settings);
      this.locals.push(lp);
    });
    this.humanCount = this.locals.length;
    // --- bots
    const used = new Set();
    const nb = cfg.bots || 0;
    for (let i = 0; i < nb; i++) {
      let name;
      do name = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
      while (used.has(name) && used.size < BOT_NAMES.length);
      used.add(name);
      const ch = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)];
      let team = -1;
      if (modeInfo.coop) team = 0;
      else if (modeInfo.teams) {
        const c0 = this.actors.filter((x) => x.team === 0).length;
        const c1 = this.actors.filter((x) => x.team === 1).length;
        team = c0 <= c1 ? 0 : 1;
      }
      this.addActor({
        name,
        char: ch,
        skin: ch.skins[Math.floor(Math.random() * 3)],
        team,
        isBot: true,
        teamColor: modeInfo.teams && !modeInfo.coop ? TEAM_COLORS[team] : null,
        difficulty: cfg.botDifficulty,
      });
    }
    this.mode.setup();
    this.createPointMarkers();
    // spawn everyone
    for (const a of this.actors) this.spawnAt(a, this.mode.pickSpawn(a));
    // views
    this.renderer.scene = this.scene;
    this.renderer.setShadowCache(this.env.sun, this.scene);
    const statics = [];
    this.builder.root.traverse((o) => { if (o.userData.staticShadow) statics.push(o); });
    this.renderer.setPrepass(statics);
    this.renderer.setViews(this.locals.map((lp) => lp.view));
    this.app.hud.setup(this);
    this.countdown = cfg.skipCountdown ? 0 : 3.2;
    this.mode.freeze = this.countdown > 0;
    this.lastCount = 4;
  }

  buildMinimap() {
    const bd = this.mapDef.bounds;
    const W = bd.maxX - bd.minX;
    const H = bd.maxZ - bd.minZ;
    const s = 4;
    const c = document.createElement('canvas');
    c.width = Math.ceil(W * s);
    c.height = Math.ceil(H * s);
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(10,14,20,0.85)';
    g.fillRect(0, 0, c.width, c.height);
    const cols = [...this.world.colliders].filter((k) => k.maxX - k.minX < W * 0.9 || k.maxZ - k.minZ < H * 0.9).sort((a, b) => a.maxY - b.maxY);
    for (const k of cols) {
      if (k.maxY < 0.2 && k.minY < -0.5) continue;
      const h = Math.min(1, Math.max(0, k.maxY / 8));
      const l = 30 + h * 45;
      g.fillStyle = k.tag === 'lava' ? 'rgba(255,100,20,0.8)' : `hsla(205,18%,${l}%,0.9)`;
      g.fillRect((k.minX - bd.minX) * s, (k.minZ - bd.minZ) * s, (k.maxX - k.minX) * s, (k.maxZ - k.minZ) * s);
    }
    this.minimap = { canvas: c, scale: s, bounds: bd };
  }

  createPointMarkers() {
    const pts = this.mode.points || (this.mode.point ? [this.mode.point] : null);
    if (!pts) return;
    const list = this.mode.id === 'koth' ? this.mode.hills : this.mode.points;
    for (const p of list) {
      const grp = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.RingGeometry(p.radius - 0.15, p.radius, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.06;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(p.radius, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false }));
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.05;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 30, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      beam.position.y = 15;
      grp.add(ring, disc, beam);
      grp.position.set(p.x, p.y, p.z);
      this.scene.add(grp);
      this.pointMarkers.push({ p, grp, ring, disc, beam });
    }
  }

  updatePointMarkers() {
    const col = (owner) => (owner === 0 ? TEAM_COLORS[0] : owner === 1 ? TEAM_COLORS[1] : 0xe8e8e8);
    for (const m of this.pointMarkers) {
      let p;
      let visible = true;
      if (this.mode.id === 'koth') {
        visible = this.mode.hills[this.mode.hillIdx] === m.p;
        p = this.mode.point;
      } else p = this.mode.points.find((x) => x.id === m.p.id);
      m.grp.visible = visible;
      if (!visible || !p) continue;
      const c = new THREE.Color(p.contested ? 0xffd040 : col(p.owner));
      m.ring.material.color.copy(c).multiplyScalar(2);
      m.disc.material.color.copy(c);
      m.beam.material.color.copy(c).multiplyScalar(1.5);
      m.beam.material.opacity = 0.12 + Math.sin(this.time * 3) * 0.04;
    }
  }

  addActor(opts) {
    const a = new Actor(this, opts);
    this.actors.push(a);
    if (opts.isBot) this.bots.set(a, new BotBrain(this, a, opts.difficulty || this.cfg.botDifficulty || 'normal'));
    return a;
  }

  removeActor(a) {
    const i = this.actors.indexOf(a);
    if (i >= 0) this.actors.splice(i, 1);
    this.bots.delete(a);
    this.scene.remove(a.model.root);
  }

  spawnAt(a, sp) {
    const p = { x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw };
    // snap to ground
    const gy = this.world.groundAt(p.x, p.z, p.y + 1.2, 0.3);
    if (gy > -Infinity) p.y = gy;
    a.spawn(p);
    const brain = this.bots.get(a);
    if (brain) brain.reset();
    this.effects.spawnFx(a.pos, a.team === 1 ? 0xff5040 : 0x40c0ff);
  }

  respawnActor(a) {
    this.spawnAt(a, this.mode.pickSpawn(a));
    this.audio.play('spawn', a.pos, { vol: 0.5 });
  }

  isEnemy(a, b) {
    if (!a || !b || a === b) return false;
    if (b.owner && b.owner === a) return false;
    if (a.owner && a.owner === b) return false;
    const ta = a.team;
    const tb = b.team;
    if (ta === undefined || tb === undefined) return true;
    if (ta < 0 || tb < 0) return true;
    return ta !== tb;
  }

  // ------------------------------------------------------------------------------------------
  // Combat resolution
  // ------------------------------------------------------------------------------------------

  actorRay(a, o, d, maxT) {
    const s = a.modelScale * a.char.build.height;
    const crouch = a.crouchAmt;
    const hy = a.pos.y + (1.74 - crouch * 0.42) * s;
    const th = raySphere(o, d, a.pos.x, hy, a.pos.z, 0.2 * s, maxT);
    const r = 0.3 * Math.min(1.25, a.char.build.bulk) * s;
    const y0 = a.pos.y + 0.3 * s;
    const y1 = a.pos.y + (1.42 - crouch * 0.4) * s;
    const tb = rayVCapsule(o, d, a.pos.x, a.pos.z, y0, y1, r, maxT);
    if (th < 0 && tb < 0) return null;
    if (th >= 0 && (tb < 0 || th <= tb + 0.12)) return { t: th, head: true };
    const y = o.y + d.y * tb;
    return { t: tb, head: false, legs: y < a.pos.y + 0.8 * s };
  }

  barrierHit(o, d, maxT, team) {
    let best = null;
    for (const b of this.barriers) {
      if (!b.alive) continue;
      if (team >= 0 && b.team === team) continue;
      const h = b.ray(o, d, maxT);
      if (h && (!best || h.t < best.t)) {
        best = h;
        best.barrier = b;
      }
    }
    return best;
  }

  segmentActorHit(o, d, len, owner, ignoreOwner, radius = 0) {
    let best = null;
    for (const a of this.actors) {
      if (!a.alive) continue;
      if (a === owner && ignoreOwner) continue;
      if (a === owner) continue;
      if (owner && !this.isEnemy(owner, a)) continue;
      const h = this.actorRay(a, o, d, len + radius);
      if (h && (!best || h.t < best.t)) best = { ...h, actor: a };
    }
    return best;
  }

  viewMuzzle(actor, out) {
    const eye = actor.eye(out);
    const f = actor.forward(_v3);
    const right = _v2.set(Math.cos(actor.aimYaw()), 0, -Math.sin(actor.aimYaw()));
    return eye.addScaledVector(f, 0.7).addScaledVector(right, 0.14).add(new THREE.Vector3(0, -0.13, 0));
  }

  modelMuzzle(actor, out) {
    const m = actor.model.weapon;
    if (!m || !m.userData.muzzle) return actor.eye(out);
    m.updateWorldMatrix(true, false);
    return out.copy(m.userData.muzzle).applyMatrix4(m.matrixWorld);
  }

  muzzleFor(actor, out) {
    return actor.localIndex >= 0 ? this.viewMuzzle(actor, out) : this.modelMuzzle(actor, out);
  }

  hitscan(actor, eye, dirs, def) {
    const range = def.range ? Math.min(300, def.range[1] * 3) : 200;
    const muzzle = this.muzzleFor(actor, new THREE.Vector3());
    const wid = Object.keys(WEAPONS).find((k) => WEAPONS[k] === def);
    let tracerCount = 0;
    let anyHit = false;
    const dmgAcc = new Map();
    for (const d of dirs) {
      const wh = this.world.raycast(eye.x, eye.y, eye.z, d.x, d.y, d.z, range, true);
      let tEnd = wh ? wh.t : range;
      let endNormal = wh ? new THREE.Vector3(wh.nx, wh.ny, wh.nz) : null;
      let hitWorld = !!wh;
      const bh = this.barrierHit(eye, d, tEnd, actor.team);
      let barrier = null;
      if (bh && bh.t < tEnd) {
        tEnd = bh.t;
        endNormal = bh.normal;
        hitWorld = false;
        barrier = bh.barrier;
      }
      const hits = [];
      for (const a of this.actors) {
        if (a === actor || !a.alive || !this.isEnemy(actor, a)) continue;
        const h = this.actorRay(a, eye, d, tEnd);
        if (h) hits.push({ ...h, actor: a });
      }
      for (const tu of this.turrets) {
        if (!tu.alive || !this.isEnemy(actor, tu)) continue;
        const hp = tu.headPos(_v);
        const t = raySphere(eye, d, hp.x, hp.y, hp.z, 0.45, tEnd);
        if (t >= 0) hits.push({ t, turret: tu });
      }
      hits.sort((x, y) => x.t - y.t);
      const pierce = 1 + (def.pierce || 0);
      let used = 0;
      for (const h of hits) {
        if (used >= pierce) {
          tEnd = Math.min(tEnd, h.t);
          hitWorld = false;
          break;
        }
        used++;
        const dist = h.t;
        let fall = 1;
        if (def.range) {
          const [r0, r1, mn] = def.range;
          if (dist > r0) fall = Math.max(mn, 1 - ((dist - r0) / (r1 - r0)) * (1 - mn));
        }
        const hp = eye.clone().addScaledVector(d, h.t);
        if (h.turret) {
          h.turret.hp -= def.damage * fall * actor.dmgScale;
          this.effects.impact(hp, d.clone().negate(), 'world');
          continue;
        }
        let mult = h.head ? def.head : h.legs ? 0.85 : 1;
        if (h.head && actor.hasPassive('steady')) mult *= 1.15;
        const dmg = def.damage * fall * mult * actor.dmgScale;
        const prev = dmgAcc.get(h.actor) || { dmg: 0, head: false, pos: hp };
        prev.dmg += dmg;
        prev.head = prev.head || h.head;
        prev.pos = hp;
        dmgAcc.set(h.actor, prev);
        this.effects.impact(hp, d.clone().negate(), 'flesh');
        if (used >= pierce) {
          tEnd = h.t;
          hitWorld = false;
        }
      }
      const end = eye.clone().addScaledVector(d, tEnd);
      if (hitWorld && endNormal) {
        this.effects.impact(end, endNormal, 'world');
        if (Math.random() < 0.3) this.audio.play(Math.random() < 0.3 ? 'ricochet' : 'impact', end, { vol: 0.5 });
      }
      if (barrier) {
        this.effects.impact(end, endNormal, 'shield', barrier.mat.color.getHex());
        barrier.flash = 0.4;
      }
      if (tracerCount < 3 && (def.pellets ? Math.random() < 0.4 : true)) {
        tracerCount++;
        if (def.beam) this.effects.tracer(muzzle, end, def.tracer || 0x40c8ff, { beam: true, width: 0.08 });
        else this.effects.tracer(muzzle, end, def.tracer || 0xffd080, { speed: 260 + Math.random() * 120 });
      }
      if (hits.length) anyHit = true;
    }
    for (const [target, info] of dmgAcc) {
      this.applyDamage(target, info.dmg, actor, { weapon: def.name, weaponId: wid, headshot: info.head, pos: info.pos, dir: dirs[0] });
    }
    return anyHit;
  }

  turretFire(tu, origin, dir) {
    const wh = this.world.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, 60, true);
    let tEnd = wh ? wh.t : 60;
    let target = null;
    let head = false;
    for (const a of this.actors) {
      if (!a.alive || !this.isEnemy(tu, a)) continue;
      const h = this.actorRay(a, origin, dir, tEnd);
      if (h && h.t < tEnd) {
        tEnd = h.t;
        target = a;
        head = h.head;
      }
    }
    const end = origin.clone().addScaledVector(dir, tEnd);
    const muzzle = origin.clone().addScaledVector(dir, 0.6);
    this.effects.tracer(muzzle, end, 0xffe070, { speed: 300 });
    this.effects.muzzle(muzzle, dir, 0xffd070, false, false);
    this.audio.play('turret', origin, { vol: 0.7 });
    if (target) {
      this.applyDamage(target, 9 * (head ? 1.5 : 1), tu.owner, { weapon: 'Wächter-Turm', weaponId: 'turret', headshot: head, pos: end, dir });
      this.effects.impact(end, dir.clone().negate(), 'flesh');
    } else if (wh) this.effects.impact(end, new THREE.Vector3(wh.nx, wh.ny, wh.nz), 'world');
  }

  spawnProjectile(actor, origin, dir, p, def) {
    const start = origin.clone().addScaledVector(dir, 0.4);
    if (p.kind !== 'frag' && p.kind !== 'cluster') {
      // start from muzzle-ish point but aim at the crosshair target
      const m = this.muzzleFor(actor, new THREE.Vector3());
      const wh = this.world.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, 200, true);
      const tgt = origin.clone().addScaledVector(dir, wh ? wh.t : 200);
      // keep the origin inside the actor capsule line-of-fire to avoid shooting through walls
      if (this.world.lineOfSight(origin.x, origin.y, origin.z, m.x, m.y, m.z)) {
        start.copy(m);
        dir = tgt.sub(m).normalize();
      }
    }
    const pr = new Projectile(this, actor, start, dir, p, def);
    this.projectiles.push(pr);
    return pr;
  }

  splash(pos, radius, maxDmg, owner, exclude, wname, explosive, wid) {
    for (const a of this.actors) {
      if (!a.alive || a === exclude) continue;
      if (owner && a !== owner && !this.isEnemy(owner, a)) continue;
      const c = a.eye(_v);
      c.y -= 0.7;
      const d = c.distanceTo(pos);
      if (d > radius) continue;
      if (!this.world.lineOfSight(pos.x, pos.y + 0.2, pos.z, c.x, c.y, c.z) && !this.world.lineOfSight(pos.x, pos.y + 0.2, pos.z, c.x, c.y + 0.6, c.z)) continue;
      let dmg = maxDmg * Math.pow(1 - d / radius, 0.65);
      if (a === owner) dmg *= 0.5;
      if (owner) dmg *= owner.dmgScale;
      const dir = c.clone().sub(pos).normalize();
      // knockback
      const kb = (1 - d / radius) * (explosive ? 9 : 3);
      a.vel.addScaledVector(dir, kb);
      a.vel.y += kb * 0.4;
      this.applyDamage(a, dmg, owner, { weapon: wname, weaponId: wid, explosive, pos: c.clone(), dir });
    }
    for (const tu of this.turrets) {
      if (!tu.alive || (owner && !this.isEnemy(owner, tu))) continue;
      const d = tu.headPos(_v).distanceTo(pos);
      if (d < radius) tu.hp -= maxDmg * (1 - d / radius);
    }
  }

  meleeHit(actor, def) {
    const eye = actor.eye(new THREE.Vector3());
    const f = actor.forward(new THREE.Vector3());
    let best = null;
    let bd = Infinity;
    for (const a of this.actors) {
      if (a === actor || !a.alive || !this.isEnemy(actor, a)) continue;
      const c = a.eye(_v);
      c.y -= 0.5;
      const to = c.sub(eye);
      const d = to.length();
      if (d > def.reach + 0.4) continue;
      to.divideScalar(d || 1);
      const dot = to.dot(f);
      if (dot < Math.cos(def.arc) && d > 1.0) continue;
      if (!this.world.lineOfSight(eye.x, eye.y, eye.z, a.pos.x, a.pos.y + 1.2, a.pos.z)) continue;
      if (d < bd) {
        bd = d;
        best = a;
      }
    }
    this.audio.play(def.sound || 'slash', eye, { vol: 0.9 });
    for (const tu of this.turrets) {
      if (!tu.alive || !this.isEnemy(actor, tu)) continue;
      if (tu.headPos(_v).distanceTo(eye) < def.reach + 0.5) tu.hp -= def.damage;
    }
    if (!best) {
      // hit wall?
      const wh = this.world.raycast(eye.x, eye.y, eye.z, f.x, f.y, f.z, def.reach, true);
      if (wh) {
        this.effects.impact(new THREE.Vector3(wh.x, wh.y, wh.z), new THREE.Vector3(wh.nx, wh.ny, wh.nz), 'world');
        this.audio.play('impact', eye, { vol: 0.8, rate: 0.7 });
      }
      return;
    }
    const bf = best.flatForward(_v2);
    const af = actor.flatForward(_v3);
    const back = bf.dot(af) > 0.55;
    let dmg = back ? def.backstab : def.damage;
    if (actor.hasPassive('brawler')) dmg *= 1.5;
    dmg *= actor.dmgScale;
    const hp = best.eye(new THREE.Vector3());
    hp.y -= 0.4;
    if (def.knock) {
      best.vel.addScaledVector(af, def.knock);
      best.vel.y += 3;
    }
    this.effects.impact(hp, af.clone().negate(), 'flesh');
    this.audio.play('flesh', hp, { vol: 1 });
    this.applyDamage(best, dmg, actor, { weapon: def.name, weaponId: Object.keys(WEAPONS).find((k) => WEAPONS[k] === def), melee: true, backstab: back, pos: hp, dir: af.clone() });
  }

  dashHit(actor) {
    const set = actor.dashHitSet || (actor.dashHitSet = new Set());
    for (const a of this.actors) {
      if (a === actor || !a.alive || set.has(a) || !this.isEnemy(actor, a)) continue;
      if (a.pos.distanceTo(actor.pos) < 1.4) {
        set.add(a);
        const f = actor.flatForward(new THREE.Vector3());
        a.vel.addScaledVector(f, 12);
        a.vel.y += 4;
        this.effects.impact(a.eye(new THREE.Vector3()), f.clone().negate(), 'flesh');
        this.audio.play('smash', a.pos, { vol: 1 });
        this.applyDamage(a, 60 * actor.dmgScale, actor, { weapon: 'Blitz-Sprint', weaponId: 'dash', melee: true, pos: a.eye(new THREE.Vector3()), dir: f });
      }
    }
  }

  applyDamage(target, amount, attacker, info = {}) {
    if (!target.alive || amount <= 0 || this.ended) return;
    if (attacker && attacker !== target && !this.isEnemy(attacker, target) && !this.cfg.friendlyFire) return;
    const dealt = target.takeDamage(amount, info);
    if (dealt <= 0) return;
    if (attacker && attacker !== target) {
      target.lastAttacker = attacker;
      target.damageBy.set(attacker, (target.damageBy.get(attacker) || 0) + dealt);
      if (attacker.localIndex >= 0) this.locals[attacker.localIndex].onHit(target, info, target.hp <= 0);
    }
    if (target.localIndex >= 0) this.locals[target.localIndex].onDamaged(dealt, attacker, info);
    else if (target.isBot) {
      const br = this.bots.get(target);
      if (br && attacker && attacker !== target && !br.target) {
        br.target = attacker;
        br.reactT = br.d.reaction;
        br.lastSeen = attacker.pos.clone();
        br.lastSeenT = br.time;
      }
    }
    if (target.hp <= 0) this.kill(target, attacker, info);
  }

  kill(victim, killer, info) {
    victim.alive = false;
    victim.hp = 0;
    victim.deaths++;
    victim.streak = 0;
    victim.respawnT = this.mode.respawnDelay(victim);
    victim.breakCloak();
    const d = info.dir || new THREE.Vector3(0, 0, 1);
    victim.model.die(d.x, d.z, !!info.explosive);
    this.audio.play('death', victim.pos, { vol: 0.7 });
    let mk = null;
    if (killer && killer !== victim) {
      killer.kills++;
      killer.streak++;
      killer.bestStreak = Math.max(killer.bestStreak, killer.streak);
      if (!this.mode.gunGame) killer.score += 100 + (info.headshot ? 25 : 0) + (info.melee ? 25 : 0);
      if (killer.hasPassive('scavenger')) {
        for (const w of killer.weapons) if (w.def.mag) w.reserve = Math.min(w.def.reserve * 1.5, w.reserve + w.def.mag);
      }
      // multikills
      const now = this.time;
      killer._mk = killer._mk && now - killer._mkT < 4 ? killer._mk + 1 : 1;
      killer._mkT = now;
      const mkNames = { 2: 'DOPPEL-KILL', 3: 'DREIFACH-KILL', 4: 'VIERFACH-KILL', 5: 'MEGA-KILL' };
      mk = mkNames[Math.min(5, killer._mk)] || null;
      const streakNames = { 5: 'AMOKLAUF!', 10: 'UNAUFHALTSAM!', 15: 'GODLIKE!', 20: 'LEGENDÄR!' };
      if (killer.localIndex >= 0) {
        const lp = this.locals[killer.localIndex];
        if (mk) lp.medal(mk);
        if (streakNames[killer.streak]) lp.medal(streakNames[killer.streak]);
        if (info.headshot) lp.medal('KOPFSCHUSS', true);
        if (info.backstab) lp.medal('RÜCKENSTICH', true);
      }
      if (streakNames[killer.streak]) this.announce(`${killer.name}: ${streakNames[killer.streak]}`, killer.team);
    }
    for (const [a, dmg] of victim.damageBy) {
      if (a !== killer && dmg >= 25 && a.alive !== undefined) {
        a.assists++;
        a.score += 50;
      }
    }
    victim.damageBy.clear();
    this.killfeed.unshift({
      t: this.time,
      killer: killer && killer !== victim ? killer.name : null,
      kTeam: killer ? killer.team : -1,
      victim: victim.name,
      vTeam: victim.team,
      weapon: info.env ? (info.weapon === 'lava' ? 'Lava' : 'Sturz') : info.weapon || '?',
      headshot: !!info.headshot,
      melee: !!info.melee,
    });
    if (this.killfeed.length > 6) this.killfeed.pop();
    if (victim.localIndex >= 0) this.locals[victim.localIndex].onDeath(killer, info);
    this.mode.onKill(victim, killer, info);
  }

  healPulse(actor, amount, radius) {
    for (const a of this.actors) {
      if (!a.alive) continue;
      if (a !== actor && this.isEnemy(actor, a)) continue;
      if (a.pos.distanceTo(actor.pos) > radius) continue;
      a.hp = Math.min(a.maxHp, a.hp + amount);
      if (a.localIndex >= 0) this.locals[a.localIndex].screenFlash('heal');
    }
    this.effects.healBurst(actor.pos, radius);
    this.audio.play('heal', actor.pos, { vol: 1 });
  }

  pulseScan(actor, radius, dur) {
    for (const a of this.actors) {
      if (!a.alive || !this.isEnemy(actor, a)) continue;
      if (a.pos.distanceTo(actor.pos) < radius) a.revealedT = dur;
    }
    this.effects.healBurst(actor.pos, 3, 0xffe040);
    this.audio.play('scan', actor.pos, { vol: 1 });
  }

  spawnBarrier(actor, pos, yaw, life) {
    this.barriers.push(new Barrier(this, actor, pos, yaw, life));
    this.audio.play('shield', pos, { vol: 1 });
  }

  spawnTurret(actor, pos, life) {
    // one turret per owner
    for (const t of this.turrets) if (t.owner === actor) t.destroy();
    this.turrets.push(new Turret(this, actor, pos, life));
    this.audio.play('deploy', pos, { vol: 1 });
  }

  shake(pos, radius, amount) {
    for (const lp of this.locals) {
      const d = lp.actor.pos.distanceTo(pos);
      if (d < radius) lp.addShake(amount * (1 - d / radius));
    }
  }

  announce(text, team = -1, important = false) {
    for (const lp of this.locals) lp.hud?.announce(text, team, important);
    if (important) this.audio.play(team >= 0 && this.locals.some((l) => l.actor.team === team) ? 'capture' : team >= 0 ? 'lost' : 'beep', null, { vol: 0.6 });
  }

  announcePersonal(actor, text) {
    if (actor.localIndex >= 0) this.locals[actor.localIndex].hud?.announce(text, -1, false);
  }

  onMatchEnd(winner) {
    if (this.ended) return;
    this.ended = true;
    this.endT = 0;
    this.winner = winner;
    this.audio.play('go', null, { vol: 0.8, rate: 0.7 });
  }

  // ------------------------------------------------------------------------------------------
  // Main update
  // ------------------------------------------------------------------------------------------

  handleEvents(a) {
    const au = this.audio;
    const local = a.localIndex >= 0;
    const lp = local ? this.locals[a.localIndex] : null;
    for (const e of a.events) {
      switch (e.type) {
        case 'fire': {
          a.lastFireT = this.time;
          const w = a.weapon;
          const def = w ? w.def : null;
          if (!def) break;
          au.play(def.sound, a.eye(_v), { vol: local ? 0.9 : 1.1, ref: 10, maxDist: def.sound === 'sniper' ? 250 : 160, rateVar: 0.05 });
          if (def.type !== 'melee') {
            const m = this.modelMuzzle(a, new THREE.Vector3());
            const dir = a.forward(new THREE.Vector3());
            if (!local) this.effects.muzzle(m, dir, def.projectile ? def.projectile.color : 0xffb060, def.pellets || def.sound === 'sniper' || def.sound === 'rocket', true);
            else this.effects.light(this.viewMuzzle(a, _v2), 0xffb060, 6, 0.05, 7);
          }
          if (lp) lp.onFire(def);
          break;
        }
        case 'reload':
          au.play('reload', a.pos, { vol: local ? 0.8 : 0.5, maxDist: 25 });
          lp?.onReload();
          break;
        case 'shell':
          au.play('shell', a.pos, { vol: local ? 0.7 : 0.4, maxDist: 20 });
          break;
        case 'reloadEnd':
          if (a.weapon && a.weapon.def.shellReload) au.play('pump', a.pos, { vol: local ? 0.7 : 0.4, maxDist: 20 });
          break;
        case 'switch':
          if (local) au.play('switch', null, { vol: 0.6 });
          lp?.onSwitch();
          break;
        case 'empty':
          au.play('empty', a.pos, { vol: 0.7, maxDist: 15 });
          break;
        case 'step':
          au.play('step', a.pos, { vol: local ? 0.35 : 0.8, maxDist: 30, rateVar: 0.15 });
          break;
        case 'jump':
        case 'doublejump':
          au.play('jump', a.pos, { vol: local ? 0.4 : 0.6, maxDist: 25 });
          if (e.type === 'doublejump') this.effects.healBurst(a.pos, 0.8, 0xb040ff);
          break;
        case 'land':
          if (e.v < -8) au.play('land', a.pos, { vol: Math.min(1, -e.v / 18), maxDist: 30 });
          lp?.onLand(e.v);
          break;
        case 'slide':
          au.play('dash', a.pos, { vol: 0.35, rate: 0.6, maxDist: 25 });
          break;
        case 'melee':
          lp?.onMelee();
          break;
        case 'throw':
          au.play('throw', a.pos, { vol: 0.7, maxDist: 25 });
          lp?.onThrow();
          break;
        case 'charge':
          au.play('charge', a.pos, { vol: 0.6, maxDist: 40 });
          break;
        case 'ability': {
          const snd = { adrenaline: 'adrenaline', cloak: 'cloak', dash: 'dash', scan: null, heal: null, barrier: null, turret: null, cluster: 'throw' }[e.id];
          if (snd) au.play(snd, a.pos, { vol: 1 });
          if (e.id === 'adrenaline') this.effects.healBurst(a.pos, 1.5, 0xff6020);
          lp?.onAbility(e.id);
          break;
        }
        case 'spawn':
          lp?.onSpawn();
          break;
      }
    }
    a.events.length = 0;
  }

  update(rawDt) {
    if (this.paused) return;
    const dt = Math.min(0.05, rawDt) * this.slowmo;
    this.time += dt;
    const input = this.input;

    // countdown
    if (this.countdown > -2) {
      const was = this.countdown;
      this.countdown -= dt;
      const c = Math.ceil(this.countdown);
      if (c !== this.lastCount && c > 0) {
        this.lastCount = c;
        this.audio.play('countdown', null, { vol: 0.7 });
      }
      if (was > 0 && this.countdown <= 0) {
        this.mode.freeze = false;
        this.audio.play('go', null, { vol: 0.7 });
      }
    }

    // commands
    const frozen = this.countdown > 0 || this.ended;
    for (const lp of this.locals) {
      const cmd = lp.getCommand(dt);
      if (cmd.pause && !this.ended) this.app.pause(lp.index);
      if (frozen) {
        cmd.moveX = cmd.moveY = 0;
        cmd.fire = cmd.firePressed = cmd.jumpPressed = false;
        cmd.grenade = cmd.ability = cmd.melee = false;
      }
      lp.cmd = cmd;
      lp.actor.update(cmd, dt);
    }
    for (const [a, brain] of this.bots) {
      const cmd = frozen ? null : brain.think(dt);
      a.update(cmd || { moveX: 0, moveY: 0, lookX: 0, lookY: 0, slot: -1 }, dt);
    }
    for (const a of this.actors) this.handleEvents(a);

    // respawns
    for (const a of this.actors) {
      if (a.alive) continue;
      a.respawnT -= dt;
      if (a.respawnT <= 0 && !this.ended) {
        if (a.isEnemyAI) continue;
        if (this.mode.coop && !this.mode.isWaveActive?.()) {
          this.respawnActor(a);
          continue;
        }
        this.respawnActor(a);
      }
      // hide dead models after a while
      if (a.model.deathT > 4.5) a.model.root.visible = false;
    }

    // entities
    for (const p of this.projectiles) p.update(dt);
    this.projectiles = this.projectiles.filter((p) => p.alive);
    for (const t of this.turrets) t.update(dt);
    this.turrets = this.turrets.filter((t) => t.alive);
    for (const b of this.barriers) b.update(dt);
    this.barriers = this.barriers.filter((b) => b.alive);
    for (const p of this.pickups) {
      p.update(dt);
      if (!p.active) continue;
      for (const a of this.actors) {
        if (!a.alive || a.isEnemyAI) continue;
        const dx = a.pos.x - p.pos.x;
        const dz = a.pos.z - p.pos.z;
        if (dx * dx + dz * dz > 1.3 || Math.abs(a.pos.y - p.pos.y) > 1.6) continue;
        if (this.tryPickup(a, p)) break;
      }
    }

    this.mode.update(dt);
    if (!this.ended) this.updatePointMarkers();

    // world animation
    for (const d of this.builder.dynamic) d.update(dt, this.time);
    updateAnimatedMaterials(this.time);
    updateSkinMaterials(this.time);
    this.env.update(this.time);
    this.effects.update(dt);

    // views & HUD
    for (const lp of this.locals) lp.updateView(dt);
    this._viewPos.length = 0;
    for (const lp of this.locals) this._viewPos.push(lp.camera.position);
    this.lightSlots.update(this._viewPos);
    this.effects.viewPos = this._viewPos;
    // character distance LOD (zoomed scopes count as closer)
    for (const a of this.actors) {
      if (!a.model.lowMeshes) continue;
      const rp = a.model.root.position;
      let d = Infinity;
      for (const lp of this.locals) d = Math.min(d, lp.camera.position.distanceTo(rp) * (lp.camera.fov / 80));
      a.model.updateLOD(d);
    }
    this.audio.setListeners(this.locals.map((lp) => {
      const p = lp.camera.position;
      return { x: p.x, y: p.y, z: p.z, yaw: lp.actor.yaw };
    }));
    this.app.hud.update(dt);

    if (this.ended) {
      this.endT += rawDt;
      this.slowmo = Math.max(0.25, 1 - this.endT * 1.5);
      if (this.endT > 2.6) this.app.showResults(this);
    }
  }

  tryPickup(a, p) {
    switch (p.type) {
      case 'health':
        if (a.hp >= a.maxHp) return false;
        a.hp = Math.min(a.maxHp, a.hp + 60);
        break;
      case 'armor':
        if (a.armor >= 50) return false;
        a.armor = 50;
        break;
      case 'ammo': {
        let need = false;
        for (const w of a.weapons) if (w.def.reserve && w.reserve < w.def.reserve) need = true;
        if (!need) return false;
        for (const w of a.weapons) if (w.def.reserve) w.reserve = Math.min(w.def.reserve, w.reserve + Math.ceil(w.def.reserve * 0.5));
        break;
      }
      case 'grenade':
        if (a.grenades >= 4) return false;
        a.grenades++;
        break;
      case 'weapon': {
        if (this.mode.gunGame) return false;
        const has = a.weapons.find((w) => w.id === p.weapon);
        if (has) {
          if (has.reserve >= has.def.reserve) return false;
          has.reserve = has.def.reserve;
          break;
        }
        if (a.localIndex >= 0) {
          const lp = this.locals[a.localIndex];
          lp.pickupPrompt = p;
          if (!lp.cmd || !lp.cmd.interact) return false;
        }
        a.giveWeapon(p.weapon);
        break;
      }
    }
    p.take();
    this.audio.play('pickup', p.pos, { vol: 0.8 });
    if (a.localIndex >= 0) this.locals[a.localIndex].hud?.announce(`+ ${p.label}`, -1, false, true);
    return true;
  }

  dispose() {
    for (const lp of this.locals) lp.dispose();
    this.env.dispose();
    this.lightSlots?.dispose();
    this.renderer.setShadowCache(null);
    this.renderer.setPrepass(null);
    this.renderer.setGrade(null);
    this.scene.traverse((o) => {
      if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose?.();
    });
    this.renderer.scene = null;
    this.renderer.setViews([]);
  }
}
