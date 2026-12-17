// Game modes: Free-for-All, Team Deathmatch, Domination, King of the Hill, Gun Game, Wave Survival (co-op).
import * as THREE from 'three';
import { GUNGAME, WEAPONS } from './weapons.js';
import { CHARACTERS, ENEMY_SKIN, ENEMY_BOSS_SKIN, TEAM_NAMES } from './characters.js';

export const MODES = {
  ffa: { name: 'Jeder gegen Jeden', short: 'FFA', desc: 'Jeder kämpft für sich. Wer zuerst das Kill-Limit erreicht, gewinnt.', teams: false, defaultLimit: 25, limits: [10, 15, 20, 25, 30, 40, 50] },
  tdm: { name: 'Team-Deathmatch', short: 'TDM', desc: 'Zwei Teams. Jeder Kill zählt für dein Team.', teams: true, defaultLimit: 50, limits: [20, 30, 40, 50, 75, 100] },
  dom: { name: 'Herrschaft', short: 'DOM', desc: 'Erobere und halte die Punkte A, B und C. Gehaltene Punkte bringen Punkte.', teams: true, defaultLimit: 200, limits: [100, 150, 200, 300] },
  koth: { name: 'King of the Hill', short: 'KOTH', desc: 'Halte die wandernde Zone. Nur dein Team darin = Punkte.', teams: true, defaultLimit: 120, limits: [60, 90, 120, 180] },
  gun: { name: 'Waffenmeister', short: 'GUN', desc: 'Jeder Kill = nächste Waffe. Wer mit dem Messer trifft, gewinnt. Nahkampf-Kills stehlen ein Level.', teams: false, defaultLimit: GUNGAME.length, limits: [GUNGAME.length] },
  horde: { name: 'Wellen-Überleben (Koop)', short: 'KOOP', desc: 'Gemeinsam gegen endlose Wellen von Synth-Kriegern. Jede 5. Welle ein Titan-Boss.', teams: true, coop: true, defaultLimit: 20, limits: [10, 15, 20, 30, 999] },
};

class BaseMode {
  constructor(game, cfg) {
    this.game = game;
    this.cfg = cfg;
    this.id = cfg.mode;
    this.info = MODES[cfg.mode];
    this.limit = cfg.scoreLimit || this.info.defaultLimit;
    this.timeLimit = cfg.timeLimit ?? 600;
    this.time = 0;
    this.over = false;
    this.winner = null;
    this.teamScore = [0, 0];
    this.teams = this.info.teams;
    this.freeze = false;
  }

  setup() {}

  respawnDelay() {
    return 3;
  }

  onKill(victim, killer, info) {
    void info;
    if (killer && killer !== victim) {
      if (this.teams && killer.team >= 0) this.teamScore[killer.team] += this.killPoints();
    }
  }

  killPoints() {
    return 1;
  }

  update(dt) {
    if (this.over) return;
    this.time += dt;
    if (this.timeLimit > 0 && this.time >= this.timeLimit) this.end(this.leader());
  }

  leader() {
    if (this.teams) {
      if (this.teamScore[0] === this.teamScore[1]) return { draw: true };
      return { team: this.teamScore[0] > this.teamScore[1] ? 0 : 1 };
    }
    const sorted = [...this.game.actors].filter((a) => !a.isEnemyAI).sort((a, b) => b.score - a.score);
    if (sorted.length > 1 && sorted[0].score === sorted[1].score) return { draw: true, actor: sorted[0] };
    return { actor: sorted[0] };
  }

  end(winner) {
    if (this.over) return;
    this.over = true;
    this.winner = winner;
    this.game.onMatchEnd(winner);
  }

  timeLeft() {
    return this.timeLimit > 0 ? Math.max(0, this.timeLimit - this.time) : -1;
  }

  pickSpawn(actor) {
    const g = this.game;
    const sps = g.mapSpawns;
    let cands;
    if (this.teams && actor.team >= 0) {
      cands = sps.filter((s) => s.team === actor.team);
      if (this.useForwardSpawns) cands = cands.concat(sps.filter((s) => s.team === -1));
    } else cands = sps.filter((s) => s.team === -1).concat(sps.filter((s) => s.team !== -1));
    if (!cands.length) cands = sps;
    let best = null;
    let bestScore = -Infinity;
    for (const s of cands) {
      let minD = 200;
      let visible = 0;
      for (const e of g.actors) {
        if (!e.alive || e === actor || !g.isEnemy(actor, e)) continue;
        const d = Math.hypot(e.pos.x - s.x, e.pos.y - s.y, e.pos.z - s.z);
        minD = Math.min(minD, d);
        if (d < 40 && g.world.lineOfSight(s.x, s.y + 1.6, s.z, e.pos.x, e.pos.y + 1.5, e.pos.z)) visible++;
      }
      // avoid occupied spots
      let crowd = 0;
      for (const e of g.actors) if (e.alive && Math.hypot(e.pos.x - s.x, e.pos.z - s.z) < 1.2) crowd++;
      const score = Math.min(minD, 45) - visible * 25 - crowd * 100 + Math.random() * 8;
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best || sps[0];
  }

  botGoal() {
    return null;
  }

  hud() {
    return {};
  }
}

// -------------------------------------------------------------------------------------------------

class FFAMode extends BaseMode {
  onKill(victim, killer, info) {
    super.onKill(victim, killer, info);
    if (killer && killer !== victim && killer.kills >= this.limit) this.end({ actor: killer });
  }

  hud(view) {
    const sorted = [...this.game.actors].sort((a, b) => b.kills - a.kills);
    const me = view;
    const rank = sorted.indexOf(me) + 1;
    const lead = sorted[0];
    return { kind: 'ffa', rank, total: sorted.length, my: me.kills, lead: lead ? lead.kills : 0, leader: lead ? lead.name : '', limit: this.limit };
  }
}

class TDMMode extends BaseMode {
  onKill(victim, killer, info) {
    super.onKill(victim, killer, info);
    for (const t of [0, 1]) if (this.teamScore[t] >= this.limit) this.end({ team: t });
  }

  hud() {
    return { kind: 'teams', a: this.teamScore[0], b: this.teamScore[1], limit: this.limit };
  }
}

class DominationMode extends BaseMode {
  setup() {
    this.useForwardSpawns = false;
    this.points = this.game.mapPoints.map((p) => ({ ...p, value: 0, owner: -1, contested: false, capturing: -1 }));
    this.scoreAcc = 0;
  }

  respawnDelay() {
    return 4;
  }

  killPoints() {
    return 0;
  }

  update(dt) {
    if (this.over) return;
    super.update(dt);
    const g = this.game;
    for (const p of this.points) {
      const cnt = [0, 0];
      for (const a of g.actors) {
        if (!a.alive || a.team < 0) continue;
        if (Math.hypot(a.pos.x - p.x, a.pos.z - p.z) < p.radius && Math.abs(a.pos.y - p.y) < 3.5) cnt[a.team]++;
      }
      p.contested = cnt[0] > 0 && cnt[1] > 0;
      p.capturing = -1;
      if (!p.contested && (cnt[0] > 0 || cnt[1] > 0)) {
        const team = cnt[0] > 0 ? 0 : 1;
        const n = cnt[team];
        const rate = (0.22 + 0.08 * (Math.min(n, 4) - 1)) * dt;
        const dir = team === 0 ? -1 : 1;
        const before = p.value;
        if (!((team === 0 && p.value <= -1) || (team === 1 && p.value >= 1))) p.capturing = team;
        p.value = THREE.MathUtils.clamp(p.value + dir * rate, -1, 1);
        if (Math.sign(before) !== Math.sign(p.value) && before !== 0 && p.owner !== -1 && p.owner !== team) {
          p.owner = -1;
          g.announce(`Punkt ${p.id} neutralisiert`, team);
        }
        if (p.value <= -1 && p.owner !== 0) {
          p.owner = 0;
          g.announce(`Team ${TEAM_NAMES[0]} erobert ${p.id}`, 0, true);
        }
        if (p.value >= 1 && p.owner !== 1) {
          p.owner = 1;
          g.announce(`Team ${TEAM_NAMES[1]} erobert ${p.id}`, 1, true);
        }
      }
    }
    this.scoreAcc += dt;
    if (this.scoreAcc >= 1) {
      this.scoreAcc -= 1;
      for (const p of this.points) if (p.owner >= 0) this.teamScore[p.owner] += 1;
      for (const t of [0, 1]) if (this.teamScore[t] >= this.limit) this.end({ team: t });
    }
  }

  /** Point the bot is standing in that still needs capturing (or is contested): stay and fight there. */
  botHold(a) {
    for (const p of this.points) {
      if (Math.hypot(a.pos.x - p.x, a.pos.z - p.z) < p.radius * 0.9 && Math.abs(a.pos.y - p.y) < 3.5) {
        if (p.owner !== a.team || p.contested || p.capturing >= 0) return p;
      }
    }
    return null;
  }

  botGoal(a) {
    // choose a point not owned by our team, prefer nearest; defenders sometimes hold
    let best = null;
    let bd = Infinity;
    for (const p of this.points) {
      let d = Math.hypot(p.x - a.pos.x, p.z - a.pos.z);
      if (p.owner === a.team && !p.contested) d += 60 + ((a.id * 13) % 30);
      if (p.contested) d -= 15;
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    if (!best) return null;
    const r = best.radius * 0.6;
    return new THREE.Vector3(best.x + (Math.random() - 0.5) * r, best.y, best.z + (Math.random() - 0.5) * r);
  }

  hud() {
    return { kind: 'teams', a: this.teamScore[0], b: this.teamScore[1], limit: this.limit, points: this.points };
  }
}

class KothMode extends BaseMode {
  setup() {
    const pts = this.game.mapPoints;
    this.hills = pts.length ? pts : [{ id: 'H', x: 0, y: 0, z: 0, radius: 6 }];
    this.hillIdx = this.hills.findIndex((h) => h.id === 'B');
    if (this.hillIdx < 0) this.hillIdx = 0;
    this.hillT = 0;
    this.hillDur = 60;
    this.scoreAcc = 0;
    this.point = { ...this.hills[this.hillIdx], owner: -1, contested: false, value: 0 };
  }

  killPoints() {
    return 0;
  }

  update(dt) {
    if (this.over) return;
    super.update(dt);
    const g = this.game;
    this.hillT += dt;
    if (this.hillT >= this.hillDur) {
      this.hillT = 0;
      let n = this.hillIdx;
      while (this.hills.length > 1 && n === this.hillIdx) n = Math.floor(Math.random() * this.hills.length);
      this.hillIdx = n;
      this.point = { ...this.hills[n], owner: -1, contested: false, value: 0 };
      g.announce(`Die Zone wandert zu ${this.point.id}!`, -1, true);
    }
    const p = this.point;
    const cnt = [0, 0];
    for (const a of g.actors) {
      if (!a.alive || a.team < 0) continue;
      if (Math.hypot(a.pos.x - p.x, a.pos.z - p.z) < p.radius && Math.abs(a.pos.y - p.y) < 3.5) cnt[a.team]++;
    }
    p.contested = cnt[0] > 0 && cnt[1] > 0;
    p.owner = p.contested ? -1 : cnt[0] > 0 ? 0 : cnt[1] > 0 ? 1 : -1;
    this.scoreAcc += dt;
    if (this.scoreAcc >= 1) {
      this.scoreAcc -= 1;
      if (p.owner >= 0) this.teamScore[p.owner] += 1;
      for (const t of [0, 1]) if (this.teamScore[t] >= this.limit) this.end({ team: t });
    }
  }

  botHold(a) {
    const p = this.point;
    return Math.hypot(a.pos.x - p.x, a.pos.z - p.z) < p.radius * 0.9 && Math.abs(a.pos.y - p.y) < 3.5 ? p : null;
  }

  botGoal() {
    const p = this.point;
    const r = p.radius * 0.6;
    return new THREE.Vector3(p.x + (Math.random() - 0.5) * r, p.y, p.z + (Math.random() - 0.5) * r);
  }

  hud() {
    return { kind: 'teams', a: this.teamScore[0], b: this.teamScore[1], limit: this.limit, points: [this.point], hillTime: this.hillDur - this.hillT };
  }
}

class GunGameMode extends BaseMode {
  constructor(game, cfg) {
    super(game, cfg);
    this.gunGame = true;
    this.limit = GUNGAME.length;
  }

  applyGunGameLoadout(a) {
    const id = GUNGAME[Math.min(a.gunGameLevel, GUNGAME.length - 1)];
    const ids = id === 'knife' ? ['knife'] : [id, 'knife'];
    a.setLoadout(ids);
    for (const w of a.weapons) w.reserve = Math.max(w.reserve, (w.def.mag || 0) * 6);
  }

  onKill(victim, killer, info) {
    super.onKill(victim, killer, info);
    if (!killer || killer === victim) {
      if (victim.gunGameLevel > 0 && info && info.env) victim.gunGameLevel--;
      return;
    }
    const wid = info.weaponId;
    const curId = GUNGAME[Math.min(killer.gunGameLevel, GUNGAME.length - 1)];
    if (info.melee && victim.gunGameLevel > 0) {
      victim.gunGameLevel--;
      this.game.announcePersonal(victim, 'Level gestohlen!');
    }
    if (wid === curId || (info.melee && curId === 'knife')) {
      killer.gunGameLevel++;
      killer.score = killer.gunGameLevel;
      if (killer.gunGameLevel >= GUNGAME.length) {
        this.end({ actor: killer });
        return;
      }
      // upgrade immediately
      const keepPos = killer.alive;
      if (keepPos) {
        this.applyGunGameLoadout(killer);
        this.game.announcePersonal(killer, `Neue Waffe: ${WEAPONS[GUNGAME[killer.gunGameLevel]].name}`);
      }
    }
  }

  hud(view) {
    const sorted = [...this.game.actors].sort((a, b) => b.gunGameLevel - a.gunGameLevel);
    const lead = sorted[0];
    return { kind: 'gun', level: view.gunGameLevel + 1, total: GUNGAME.length, lead: lead ? lead.gunGameLevel + 1 : 1, leader: lead ? lead.name : '', next: WEAPONS[GUNGAME[Math.min(view.gunGameLevel + 1, GUNGAME.length - 1)]].name };
  }

  leader() {
    const sorted = [...this.game.actors].sort((a, b) => b.gunGameLevel - a.gunGameLevel);
    return { actor: sorted[0] };
  }
}

// -------------------------------------------------------------------------------------------------

const SYNTH_TYPES = {
  grunt: { char: 'kairo', weapon: 'ar', hp: 0.75, name: 'Synth-Soldat', scale: 1 },
  rusher: { char: 'volt', weapon: 'katana', hp: 0.6, name: 'Synth-Klinge', scale: 0.95, speed: 1.15 },
  gunner: { char: 'brakka', weapon: 'lmg', hp: 1.4, name: 'Synth-Schwerer', scale: 1.05 },
  shotgun: { char: 'juno', weapon: 'autoshotgun', hp: 0.9, name: 'Synth-Brecher', scale: 1 },
  marksman: { char: 'hawk', weapon: 'dmr', hp: 0.7, name: 'Synth-Schütze', scale: 1 },
  titan: { char: 'brakka', weapon: 'minigun', hp: 18, name: 'TITAN', scale: 1.65, boss: true, speed: 0.8 },
};

class HordeMode extends BaseMode {
  constructor(game, cfg) {
    super(game, cfg);
    this.coop = true;
    this.wave = 0;
    this.toSpawn = [];
    this.intermission = 6;
    this.spawnT = 0;
    this.enemies = [];
    this.timeLimit = 0;
    this.maxWaves = cfg.scoreLimit || 20;
    this.score = 0;
    this.useForwardSpawns = true;
  }

  setup() {
    for (const a of this.game.actors) a.team = 0;
    this.game.announce('Welle 1 beginnt gleich…', -1, true);
  }

  respawnDelay(a) {
    return a.isEnemyAI ? 9999 : 12;
  }

  isWaveActive() {
    return this.intermission <= 0;
  }

  startWave() {
    this.wave++;
    const humans = this.game.actors.filter((a) => !a.isEnemyAI).length;
    const n = Math.round(2 + this.wave * 1.7 + humans * 1.0);
    const list = [];
    const boss = this.wave % 5 === 0;
    for (let i = 0; i < n; i++) {
      const r = Math.random();
      let type = 'grunt';
      if (this.wave >= 2 && r < 0.22) type = 'rusher';
      else if (this.wave >= 3 && r < 0.36) type = 'shotgun';
      else if (this.wave >= 4 && r < 0.48) type = 'gunner';
      else if (this.wave >= 3 && r < 0.58) type = 'marksman';
      list.push(type);
    }
    if (boss) list.push('titan');
    this.toSpawn = list;
    this.spawnT = 0;
    this.game.audio.play('wave');
    this.game.announce(boss ? `WELLE ${this.wave} — TITAN NÄHERT SICH!` : `WELLE ${this.wave}`, -1, true);
  }

  update(dt) {
    if (this.over) return;
    this.time += dt;
    const g = this.game;
    const humansAlive = g.actors.filter((a) => !a.isEnemyAI && a.alive).length;
    if (humansAlive === 0 && this.time > 3) {
      // everyone down: game over unless respawns pending in intermission
      this.end({ team: 1, coopLost: true, wave: this.wave });
      return;
    }
    if (this.intermission > 0) {
      this.intermission -= dt;
      if (this.intermission <= 0) this.startWave();
      return;
    }
    // spawn queue
    const alive = this.enemies.filter((e) => e.alive).length;
    this.spawnT -= dt;
    // waves trickle in: limited number alive at once, ramping up with wave number and squad size
    const humans = g.actors.filter((a) => !a.isEnemyAI).length;
    const cap = Math.min(14, Math.round(2 + this.wave * 0.6 + humans * 0.5));
    if (this.toSpawn.length && alive < cap && this.spawnT <= 0) {
      this.spawnT = Math.max(0.5, 1.5 - this.wave * 0.1);
      this.spawnEnemy(this.toSpawn.shift());
    }
    if (!this.toSpawn.length && alive === 0) {
      // wave cleared
      this.enemies.forEach((e) => g.removeActor(e));
      this.enemies = [];
      if (this.wave >= this.maxWaves) {
        this.end({ team: 0, coopWon: true, wave: this.wave });
        return;
      }
      this.intermission = 8;
      g.announce(`Welle ${this.wave} überstanden! Nächste Welle in 8 s`, -1, true);
      // revive & resupply
      for (const a of g.actors) {
        if (a.isEnemyAI) continue;
        if (!a.alive) g.respawnActor(a);
        else {
          a.hp = a.maxHp;
          for (const w of a.weapons) w.reserve = Math.max(w.reserve, w.def.reserve || 0);
          a.grenades = Math.max(a.grenades, 2);
        }
      }
    }
  }

  spawnEnemy(type) {
    const g = this.game;
    const T = SYNTH_TYPES[type];
    const ch = CHARACTERS.find((c) => c.id === T.char);
    const scaleHp = (1 + this.wave * 0.08) * (1 + (g.humanCount - 1) * 0.25);
    const a = g.addActor({
      name: T.name,
      char: ch,
      skin: T.boss ? ENEMY_BOSS_SKIN : ENEMY_SKIN,
      team: 1,
      isBot: true,
      isEnemyAI: true,
      hpScale: T.hp * (T.boss ? 1 + this.wave * 0.1 : scaleHp),
      dmgScale: (0.45 + this.wave * 0.03) * (T.boss ? 1.2 : 1),
      modelScale: T.scale,
      loadout: { primary: T.weapon, secondary: null, melee: T.weapon === 'katana' ? null : 'knife' },
      difficulty: this.wave > 9 ? 'hard' : this.wave > 4 ? 'normal' : 'easy',
    });
    a.speedMul = T.speed || 1;
    a.boss = !!T.boss;
    a.synthType = type;
    // spawn far from players
    const sps = g.mapSpawns;
    let best = sps[0];
    let bs = -Infinity;
    for (const s of sps) {
      let minD = 999;
      for (const h of g.actors) if (!h.isEnemyAI && h.alive) minD = Math.min(minD, Math.hypot(h.pos.x - s.x, h.pos.z - s.z));
      const sc = Math.min(minD, 50) + Math.random() * 12;
      if (sc > bs && minD > 18) {
        bs = sc;
        best = s;
      }
    }
    g.spawnAt(a, best);
    if (T.boss) {
      a.weapons.push(new (a.weapons[0].constructor)('rocket'));
      a.weapons[1].reserve = 99;
    }
    this.enemies.push(a);
  }

  onKill(victim, killer) {
    if (victim.isEnemyAI && killer && !killer.isEnemyAI) {
      this.score += victim.boss ? 500 : 50;
      killer.score += victim.boss ? 500 : 50;
    }
  }

  /** Allied bots stick with the squad (preferably a human player) instead of roaming alone. */
  botGoal(a) {
    if (a.isEnemyAI) return null;
    let lead = null;
    let bd = Infinity;
    for (const pass of [false, true]) {
      for (const h of this.game.actors) {
        if (h === a || !h.alive || h.isEnemyAI || (!pass && h.isBot)) continue;
        const d = h.pos.distanceTo(a.pos);
        if (d < bd) {
          bd = d;
          lead = h;
        }
      }
      if (lead) break;
    }
    if (!lead) return null;
    const ang = Math.random() * Math.PI * 2;
    const r = 2.5 + Math.random() * 3.5;
    return new THREE.Vector3(lead.pos.x + Math.cos(ang) * r, lead.pos.y, lead.pos.z + Math.sin(ang) * r);
  }

  hud() {
    const alive = this.enemies.filter((e) => e.alive).length + this.toSpawn.length;
    return { kind: 'horde', wave: this.wave, enemies: alive, inter: this.intermission > 0 ? Math.ceil(this.intermission) : 0, score: this.score, max: this.maxWaves };
  }

  leader() {
    return { team: 0, coopLost: true, wave: this.wave };
  }
}

export function createMode(game, cfg) {
  switch (cfg.mode) {
    case 'tdm':
      return new TDMMode(game, cfg);
    case 'dom':
      return new DominationMode(game, cfg);
    case 'koth':
      return new KothMode(game, cfg);
    case 'gun':
      return new GunGameMode(game, cfg);
    case 'horde':
      return new HordeMode(game, cfg);
    default:
      return new FFAMode(game, cfg);
  }
}
