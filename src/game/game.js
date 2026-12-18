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
import { Projectile, Turret, Pickup } from './entities.js';
import { SmokeZone, FireZone, WireZone, LockdownZone, Tripwire, Sensor, Barricade } from './tactical.js';
import { THROWS } from './abilities.js';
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
    this.zones = []; // smoke, fire, wire, jammer
    this.deployables = []; // tripwires, sensors, barricades
    this.timers = [];
    this.thermalTick = 0;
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
    const r = 0.3 * s; // identical hitboxes for every operator
    const y0 = a.pos.y + 0.3 * s;
    const y1 = a.pos.y + (1.42 - crouch * 0.4) * s;
    const tb = rayVCapsule(o, d, a.pos.x, a.pos.z, y0, y1, r, maxT);
    if (th < 0 && tb < 0) return null;
    if (th >= 0 && (tb < 0 || th <= tb + 0.12)) return { t: th, head: true };
    const y = o.y + d.y * tb;
    return { t: tb, head: false, legs: y < a.pos.y + 0.8 * s };
  }

  /** Nearest steel barricade along a ray (blocks everyone's bullets). */
  shieldHit(o, d, maxT) {
    let best = null;
    for (const b of this.deployables) {
      if (!b.alive || b.kind !== 'barricade') continue;
      const h = b.ray(o, d, maxT);
      if (h && (!best || h.t < best.t)) {
        best = h;
        best.barricade = b;
      }
    }
    return best;
  }

  barricadeBlocks(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return false;
    _v3.set(dx / len, dy / len, dz / len);
    return !!this.shieldHit(a, _v3, len);
  }

  smokeBlocks(ax, ay, az, bx, by, bz) {
    for (const z of this.zones) if (z.kind === 'smoke' && z.alive && z.blocks(ax, ay, az, bx, by, bz)) return true;
    return false;
  }

  smokeDensityAt(p) {
    let d = 0;
    for (const z of this.zones) if (z.kind === 'smoke' && z.alive) d = Math.max(d, z.densityAt(p));
    return d;
  }

  /** Clear line of sight between two points: walls, barricades and (unless ignored) smoke. */
  losClear(a, b, ignoreSmoke = false) {
    if (!this.world.lineOfSight(a.x, a.y, a.z, b.x, b.y, b.z)) return false;
    if (this.barricadeBlocks(a, b)) return false;
    return ignoreSmoke || !this.smokeBlocks(a.x, a.y, a.z, b.x, b.y, b.z);
  }

  /** Mark target as spotted for `by` and their team. */
  reveal(target, by, dur) {
    if (!target.alive) return;
    if (target.revealedT < dur || target.revealedBy !== by) {
      target.revealedT = Math.max(target.revealedT, dur);
      target.revealedBy = by;
    }
    // allied bots learn where the target is
    for (const [a, brain] of this.bots) {
      if (a.alive && a !== target && !this.isEnemy(a, by) && this.isEnemy(a, target)) brain.hearAt(target.pos, 0.6);
    }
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
      const bh = this.shieldHit(eye, d, tEnd);
      let barricade = null;
      if (bh && bh.t < tEnd) {
        tEnd = bh.t;
        endNormal = bh.normal;
        barricade = bh.barricade;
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
      for (const dp of this.deployables) {
        if (!dp.alive || dp.kind !== 'sensor' || !this.isEnemy(actor, dp)) continue;
        const c = dp.hitCenter(_v);
        const t = raySphere(eye, d, c.x, c.y, c.z, 0.16, tEnd);
        if (t >= 0) hits.push({ t, dep: dp });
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
        if (h.dep) {
          h.dep.damage(def.damage * fall * actor.dmgScale);
          continue;
        }
        const mult = h.head ? def.head : h.legs ? 0.85 : 1;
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
      if (barricade && tEnd === bh.t) {
        this.effects.impact(end, endNormal, 'world');
        barricade.damage(def.damage * actor.dmgScale);
        if (Math.random() < 0.5) this.audio.play('ricochet', end, { vol: 0.5, rate: 1.3 });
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
    const sh = this.shieldHit(origin, dir, tEnd);
    if (sh) {
      tEnd = sh.t;
      sh.barricade.damage(8);
    }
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
      this.applyDamage(target, 8 * (head ? 1.5 : 1), tu.owner, { weapon: 'Wächter-Turm', weaponId: 'turret', headshot: head, pos: end, dir });
      this.effects.impact(end, dir.clone().negate(), 'flesh');
    } else if (wh) this.effects.impact(end, new THREE.Vector3(wh.nx, wh.ny, wh.nz), 'world');
  }

  spawnProjectile(actor, origin, dir, p, def) {
    const start = origin.clone().addScaledVector(dir, 0.4);
    if (def) {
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
      const p0 = _v2.set(pos.x, pos.y + 0.2, pos.z);
      if (!this.losClear(p0, c, true) && !this.losClear(p0, _v3.set(c.x, c.y + 0.6, c.z), true)) continue;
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
    for (const dp of this.deployables) {
      if (!dp.alive || !dp.damage) continue;
      const d = dp.pos.distanceTo(pos);
      if (d < radius) dp.damage(maxDmg * 1.5 * (1 - d / radius));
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
    const dmg = (back ? def.backstab : def.damage) * actor.dmgScale;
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
    victim.addUlt(1);
    victim.revealedT = 0;
    const d = info.dir || new THREE.Vector3(0, 0, 1);
    victim.model.die(d.x, d.z, !!info.explosive);
    this.audio.play('death', victim.pos, { vol: 0.7 });
    let mk = null;
    if (killer && killer !== victim) {
      killer.kills++;
      killer.streak++;
      killer.bestStreak = Math.max(killer.bestStreak, killer.streak);
      if (!this.mode.gunGame) killer.score += 100 + (info.headshot ? 25 : 0) + (info.melee ? 25 : 0);
      killer.addUlt(1);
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

  // ------------------------------------------------------------------------------------------
  // Tactical equipment
  // ------------------------------------------------------------------------------------------

  later(delay, fn) {
    this.timers.push({ t: delay, fn });
  }

  groundBelow(p, up = 0.6, maxDrop = 30) {
    const gy = this.world.groundAt(p.x, p.z, p.y + up, 0.15, p.y - maxDrop);
    return gy > -Infinity ? gy : null;
  }

  /** Apply fn to `actor` and every ally within radius (heals, armor). */
  teamEffect(actor, radius, fn, color) {
    for (const a of this.actors) {
      if (!a.alive || (a !== actor && this.isEnemy(actor, a))) continue;
      if (a.pos.distanceTo(actor.pos) > radius) continue;
      fn(a);
      if (a.localIndex >= 0) this.locals[a.localIndex].screenFlash('heal');
    }
    this.effects.healBurst(actor.pos, radius, color);
    this.audio.play('heal', actor.pos, { vol: 0.9 });
  }

  flashBang(pos, owner) {
    this.effects.flash(pos, 10, 0xffffff, 0.14, 1.8);
    this.effects.light(pos, 0xffffff, 260, 0.25, 30);
    this.audio.play('flashbang', pos, { vol: 1.3, ref: 12, maxDist: 160 });
    for (const a of this.actors) {
      if (!a.alive || a.ccImmune()) continue;
      const e = a.eye(new THREE.Vector3());
      const d = e.distanceTo(pos);
      if (d > 32) continue;
      const p = _v2.copy(pos);
      p.y += 0.08;
      if (!this.losClear(p, e)) continue;
      const f = a.forward(new THREE.Vector3());
      const dot = f.dot(_v.copy(p).sub(e).divideScalar(d || 1));
      // looking straight at it: full blind; from the side: partial; turned away: a short white-out
      const k = dot > 0.55 ? 1 : dot > -0.1 ? 0.35 + ((dot + 0.1) / 0.65) * 0.65 : 0.12;
      const distK = d < 8 ? 1 : Math.max(0.35, 1 - (d - 8) / 30);
      const dur = 2.6 * k * distK;
      if (dur < 0.2) continue;
      if (dur > a.blindT) {
        a.blindT = dur;
        a.blindMax = dur;
      }
      if (a.localIndex >= 0) this.locals[a.localIndex].onFlashed(dur);
    }
  }

  concussion(pos, owner) {
    const r = 6.5;
    this.effects.explosion(pos, 1.6, 0xd0d8e0);
    this.audio.play('explosion', pos, { vol: 0.8, rate: 1.7, maxDist: 120 });
    this.shake(pos, 14, 0.5);
    for (const a of this.actors) {
      if (!a.alive) continue;
      if (a !== owner && owner && !this.isEnemy(owner, a)) continue;
      const c = a.eye(new THREE.Vector3());
      c.y -= 0.6;
      const d = c.distanceTo(pos);
      if (d > r) continue;
      if (!this.world.lineOfSight(pos.x, pos.y + 0.2, pos.z, c.x, c.y, c.z)) continue;
      if (!a.ccImmune()) a.concT = Math.max(a.concT, 3.2 * (1 - (d / r) * 0.4));
      if (a !== owner) this.applyDamage(a, 10 * (owner ? owner.dmgScale : 1), owner, { weapon: 'Schockgranate', weaponId: 'conc', explosive: true, pos: c.clone() });
      if (a.localIndex >= 0) this.locals[a.localIndex].addShake(0.6);
    }
  }

  spawnSmoke(pos, opts = {}) {
    const p = pos.clone();
    const gy = this.groundBelow(p, 0.4, 6);
    if (gy !== null) p.y = gy;
    this.zones.push(new SmokeZone(this, p, opts));
    this.audio.play('smokepop', p, { vol: 0.9, maxDist: 60 });
  }

  spawnFire(pos, owner) {
    const p = pos.clone();
    const gy = this.groundBelow(p, 0.5, 12);
    if (gy === null) return;
    p.y = gy;
    this.zones.push(new FireZone(this, owner, p));
    this.audio.play('glass', p, { vol: 1, maxDist: 60 });
    this.effects.explosion(p, 1.4, 0xff7a20);
  }

  removeOldest(list, owner, kind, keep) {
    const mine = list.filter((x) => x.alive && x.owner === owner && x.kind === kind);
    while (mine.length > keep) mine.shift().destroy();
  }

  spawnWire(actor, p, dir) {
    const gy = this.groundBelow(p, 0.6, 4);
    if (gy === null) return false;
    const pos = p.clone();
    pos.y = gy;
    this.removeOldest(this.zones, actor, 'wire', 1);
    this.zones.push(new WireZone(this, actor, pos, dir));
    this.audio.play('wire', pos, { vol: 0.9, maxDist: 40 });
    return true;
  }

  spawnTripwire(actor, p, hit) {
    let dir;
    const a = p.clone();
    if (hit && Math.abs(hit.ny) < 0.5) {
      dir = new THREE.Vector3(hit.nx, 0, hit.nz).normalize(); // anchored on a wall, spans the gap
    } else {
      dir = new THREE.Vector3(Math.cos(actor.yaw), 0, -Math.sin(actor.yaw)); // across the view
    }
    const gy = this.groundBelow(a, 0.4, 3);
    if (gy === null) return false;
    a.y = gy + 0.22;
    const cast = (o, d, max) => {
      const wh = this.world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, max, true);
      return o.clone().addScaledVector(d, wh ? Math.max(0, wh.t - 0.03) : max);
    };
    let A;
    let B;
    if (hit && Math.abs(hit.ny) < 0.5) {
      A = a.clone().addScaledVector(dir, 0.03);
      B = cast(A, dir, 9);
    } else {
      A = cast(a, dir.clone().negate(), 3);
      B = cast(a, dir, 3);
    }
    if (A.distanceTo(B) < 0.8) return false;
    this.removeOldest(this.deployables, actor, 'tripwire', 1);
    this.deployables.push(new Tripwire(this, actor, A, B));
    this.audio.play('deploy', a, { vol: 0.5, rate: 1.4, maxDist: 15 });
    return true;
  }

  spawnSensor(actor, p) {
    const gy = this.groundBelow(p, 0.5, 3);
    if (gy === null) return false;
    const pos = p.clone();
    pos.y = gy;
    this.removeOldest(this.deployables, actor, 'sensor', 1);
    this.deployables.push(new Sensor(this, actor, pos));
    this.audio.play('deploy', pos, { vol: 0.6, rate: 1.2, maxDist: 20 });
    return true;
  }

  spawnBarricade(actor, pos, yaw) {
    const p = pos.clone();
    const gy = this.groundBelow(p, 0.8, 2.5);
    if (gy === null) return false;
    p.y = gy;
    // needs room: no wall in the way at waist height
    const eye = actor.pos.clone();
    eye.y += 0.9;
    if (!this.world.lineOfSight(eye.x, eye.y, eye.z, p.x, gy + 0.9, p.z)) return false;
    this.removeOldest(this.deployables, actor, 'barricade', 0);
    this.deployables.push(new Barricade(this, actor, p, yaw));
    this.audio.play('deploy', p, { vol: 0.9, rate: 0.7, maxDist: 40 });
    this.audio.play('smash', p, { vol: 0.5, rate: 1.3, maxDist: 40 });
    return true;
  }

  spawnLockdown(actor, p) {
    const gy = this.groundBelow(p, 0.5, 6);
    if (gy === null) return false;
    const pos = p.clone();
    pos.y = gy;
    this.zones.push(new LockdownZone(this, actor, pos));
    this.audio.play('deploy', pos, { vol: 1, rate: 0.8, maxDist: 60 });
    this.announce(`${actor.name}: Sperrzone aktiviert`, actor.team);
    return true;
  }

  mortarStrike(actor, p) {
    const gy = this.groundBelow(p, 0.5, 20);
    if (gy === null) return false;
    const c = p.clone();
    c.y = gy;
    this.effects.healBurst(c, 5, 0xff3a20);
    this.audio.play('beep', c, { vol: 0.8, rate: 0.7, maxDist: 60 });
    this.announce(`${actor.name}: Mörserschlag angefordert`, actor.team);
    this.later(1.3, () => this.audio.play('whistle', c, { vol: 1.2, ref: 12, maxDist: 160 }));
    for (let i = 0; i < 6; i++) {
      this.later(2.0 + i * 0.32, () => {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * 5;
        const start = new THREE.Vector3(c.x + Math.cos(a) * r, c.y + 45, c.z + Math.sin(a) * r);
        const dir = new THREE.Vector3((Math.random() - 0.5) * 0.04, -1, (Math.random() - 0.5) * 0.04).normalize();
        this.projectiles.push(new Projectile(this, actor, start, dir, THROWS.shell, null));
      });
    }
    return true;
  }

  smokeWall(actor) {
    const f = actor.flatForward(new THREE.Vector3());
    let prev = actor.pos.clone();
    prev.y += 1.2;
    let n = 0;
    for (let i = 0; i < 7; i++) {
      const p = actor.pos.clone().addScaledVector(f, 3 + i * 3.2);
      p.y += 1.2;
      if (!this.world.lineOfSight(prev.x, prev.y, prev.z, p.x, p.y, p.z)) break;
      const gy = this.groundBelow(p, 1.5, 8);
      if (gy === null) continue;
      const q = p.clone();
      q.y = gy;
      this.later(i * 0.12, () => this.spawnSmoke(q, { r: 3.3, life: 18 }));
      prev = p;
      n++;
    }
    return n > 0;
  }

  droneScan(actor) {
    this.audio.play('dash', actor.pos, { vol: 0.6, rate: 0.5 });
    for (let k = 0; k < 3; k++) {
      this.later(0.5 + k * 2, () => {
        if (this.ended) return;
        const c = actor.pos;
        for (const a of this.actors) {
          if (!a.alive || !this.isEnemy(actor, a)) continue;
          if (a.pos.distanceTo(c) < 60) this.reveal(a, actor, 2.5);
        }
        this.effects.healBurst(c, 12, 0xffc040);
        this.audio.play('scan', c, { vol: 0.9 });
      });
    }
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
          au.play('jump', a.pos, { vol: local ? 0.4 : 0.6, maxDist: 25 });
          break;
        case 'land':
          if (e.v < -8) au.play('land', a.pos, { vol: Math.min(1, -e.v / 18), maxDist: 30 });
          lp?.onLand(e.v);
          break;
        case 'melee':
          lp?.onMelee();
          break;
        case 'throw':
          au.play('throw', a.pos, { vol: e.knife ? 0.5 : 0.7, maxDist: e.knife ? 12 : 25, rate: e.knife ? 1.5 : 1 });
          lp?.onThrow();
          break;
        case 'charge':
          au.play('charge', a.pos, { vol: 0.6, maxDist: 40 });
          break;
        case 'ability': {
          const snd = { stim: 'stim', assault: 'stim', dash: 'dash', stealth: 'cloak', fortress: 'shield', thermal: 'scan' }[e.id];
          if (snd) au.play(snd, a.pos, { vol: e.id === 'dash' ? 0.6 : 0.9, maxDist: 30 });
          if (e.ult) this.effects.healBurst(a.pos, 1.6, 0xffc040);
          if (e.kind === 'place' && !e.ult) lp?.onThrow();
          lp?.onAbility(e.id, e.ult);
          break;
        }
        case 'abilityDenied':
          if (local) au.play('empty', null, { vol: 0.5, rate: 1.3 });
          break;
        case 'ultReady':
          if (lp) lp.medal('ULTIMATE BEREIT', true);
          break;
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
        cmd.ab = -1;
        cmd.melee = false;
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
    for (const z of this.zones) z.update(dt);
    this.zones = this.zones.filter((z) => z.alive);
    for (const d of this.deployables) d.update(dt);
    this.deployables = this.deployables.filter((d) => d.alive);
    if (this.timers.length) {
      for (const t of this.timers) {
        t.t -= dt;
        if (t.t <= 0) t.fn();
      }
      this.timers = this.timers.filter((t) => t.t > 0);
    }
    this.updateThermal(dt);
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

  /** Thermal vision: enemies in front and in line of sight (smoke does not stop it) get marked. */
  updateThermal(dt) {
    this.thermalTick -= dt;
    if (this.thermalTick > 0) return;
    this.thermalTick = 0.2;
    for (const a of this.actors) {
      if (!a.alive || a.thermalT <= 0) continue;
      const e = a.eye(new THREE.Vector3());
      const f = a.forward(new THREE.Vector3());
      for (const o of this.actors) {
        if (!o.alive || !this.isEnemy(a, o)) continue;
        const oe = o.eye(_v2);
        oe.y -= 0.4;
        const d = oe.distanceTo(e);
        if (d > 50) continue;
        if (_v.copy(oe).sub(e).divideScalar(d || 1).dot(f) < 0.25) continue;
        if (this.losClear(e, oe, true)) this.reveal(o, a, 0.35);
      }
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
        if (!a.refillAbilities(1)) return false;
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
