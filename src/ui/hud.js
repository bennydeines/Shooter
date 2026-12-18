// In-game HUD: one DOM overlay per split-screen view.
import * as THREE from 'three';
import { TEAM_NAMES } from '../game/characters.js';
import { MODES } from '../game/modes.js';
import { ICONS } from './icons.js';
import { SLOT_KEYS } from '../game/abilities.js';

const _p = new THREE.Vector3();

function el(tag, cls, parent, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  if (parent) parent.appendChild(e);
  return e;
}

const TEAM_CSS = ['#3aa0ff', '#ff4a3a'];
const fmtTime = (s) => {
  s = Math.max(0, Math.ceil(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const PAD_SLOT_KEYS = ['LB', 'RB', '◀', '▲'];
function keyHint(device, action) {
  if (typeof action === 'number') return device === 'kbm' ? SLOT_KEYS[action] : PAD_SLOT_KEYS[action];
  const kb = { interact: 'F', melee: 'V', reload: 'R' };
  const pad = { interact: 'X', melee: 'R3', reload: 'X' };
  return device === 'kbm' ? kb[action] : pad[action];
}

class HudView {
  constructor(hud, lp) {
    this.hud = hud;
    this.lp = lp;
    this.game = hud.game;
    this.cache = {};
    const root = el('div', 'hv', hud.root);
    this.root = root;
    this.vignette = el('div', 'hv-vignette', root);
    this.flashEl = el('div', 'hv-flash', root);
    this.smokeEl = el('div', 'hv-smoke', root);
    this.thermalEl = el('div', 'hv-thermal', root);
    this.concEl = el('div', 'hv-conc', root);
    this.blindEl = el('div', 'hv-blind', root);
    this.scope = el('div', 'hv-scope', root, '<div class="scope-ring"></div><div class="scope-h"></div><div class="scope-v"></div><div class="scope-post l"></div><div class="scope-post r"></div><div class="scope-post b"></div><div class="scope-circ"></div><div class="scope-dot"></div>');
    this.markers = el('div', 'hv-markers', root);
    this.markerPool = [];
    this.dot = el('div', 'hv-dot', root);
    this.cross = el('div', 'hv-cross', root, '<i class="t"></i><i class="b"></i><i class="l"></i><i class="r"></i><b></b><s></s>');
    this.crossParts = [...this.cross.querySelectorAll('i')];
    this.circle = this.cross.querySelector('s');
    this.hit = el('div', 'hv-hit', root, '<i></i><i></i><i></i><i></i>');
    this.dmg = el('div', 'hv-dmg', root);
    this.dmgPool = [];
    this.charge = el('div', 'hv-charge', root, '<div></div>');

    this.top = el('div', 'hv-top', root);
    this.feed = el('div', 'hv-feed', root);
    this.mapWrap = el('div', 'hv-map', root);
    this.map = el('canvas', '', this.mapWrap);
    this.mapCtx = this.map.getContext('2d');
    this.announceEl = el('div', 'hv-announce', root);
    this.announceQ = [];
    this.announceT = 0;
    this.medalsEl = el('div', 'hv-medals', root);
    this.toastEl = el('div', 'hv-toasts', root);
    this.toasts = [];

    this.vitals = el('div', 'hv-vitals', root);
    this.vitals.innerHTML = `
      <div class="vit-name"><span class="vit-char"></span><span class="vit-player"></span></div>
      <div class="vit-armor"><div class="fill"></div></div>
      <div class="vit-hp"><div class="ghost"></div><div class="fill"></div><span class="num"></span></div>`;
    this.hpFill = this.vitals.querySelector('.vit-hp .fill');
    this.hpGhost = this.vitals.querySelector('.vit-hp .ghost');
    this.hpNum = this.vitals.querySelector('.vit-hp .num');
    this.armorFill = this.vitals.querySelector('.vit-armor .fill');
    this.armorBar = this.vitals.querySelector('.vit-armor');
    this.ghostHp = 1;

    // ability bar: Q / E / C with charges + X ultimate
    this.abil = el('div', 'hv-ability', root);
    this.status = el('div', 'hv-status', root);
    this.abSlots = [];
    const slots = lp.actor.slots;
    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i];
      const ult = !!sl.def.ult;
      const e = el('div', 'ab-slot' + (ult ? ' ult' : ''), this.abil);
      e.innerHTML = (ult ? '<svg viewBox="0 0 40 40" class="ab-ring"><circle cx="20" cy="20" r="17" class="bg"/><circle cx="20" cy="20" r="17" class="fg"/></svg>' : '<div class="ab-fill"></div>')
        + `<div class="ab-icon">${ICONS[sl.id] || ''}</div><div class="ab-cd"></div><div class="ab-pips"></div><div class="ab-key"></div>`;
      e.title = sl.def.name;
      this.abSlots.push({ e, fill: e.querySelector('.ab-fill'), ring: e.querySelector('.fg'), cd: e.querySelector('.ab-cd'), pips: e.querySelector('.ab-pips'), key: e.querySelector('.ab-key') });
    }

    this.ammo = el('div', 'hv-ammo', root);
    this.ammo.innerHTML = `<div class="am-row"><span class="am-mag"></span><span class="am-res"></span></div><div class="am-name"></div><div class="am-bar"></div><div class="am-slots"></div><div class="am-warn"></div>`;
    this.amMag = this.ammo.querySelector('.am-mag');
    this.amRes = this.ammo.querySelector('.am-res');
    this.amName = this.ammo.querySelector('.am-name');
    this.amBar = this.ammo.querySelector('.am-bar');
    this.amSlots = this.ammo.querySelector('.am-slots');
    this.amWarn = this.ammo.querySelector('.am-warn');

    this.prompt = el('div', 'hv-prompt', root);
    this.death = el('div', 'hv-death', root);
    this.board = el('div', 'hv-board', root);
    this.countdown = el('div', 'hv-countdown', root);
    this.lastBoardT = -1;
  }

  set(key, elx, prop, val) {
    if (this.cache[key] === val) return;
    this.cache[key] = val;
    if (prop === 'text') elx.textContent = val;
    else if (prop === 'html') elx.innerHTML = val;
    else if (prop === 'display') elx.style.display = val;
    else if (prop === 'width') elx.style.width = val;
    else if (prop === 'class') elx.className = val;
    else elx.style[prop] = val;
  }

  layout(rect) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    this.root.style.left = rect.x * 100 + '%';
    this.root.style.top = rect.y * 100 + '%';
    this.root.style.width = rect.w * 100 + '%';
    this.root.style.height = rect.h * 100 + '%';
    const vw = rect.w * W;
    const vh = rect.h * H;
    this.vw = vw;
    this.vh = vh;
    const s = THREE.MathUtils.clamp(Math.min(vw / 1600, vh / 900) * 1.15, 0.5, 1.3);
    this.scale = s;
    this.root.style.setProperty('--s', s.toFixed(3));
    const ms = Math.round(170 * s);
    this.map.width = this.map.height = Math.round(ms * Math.min(2, window.devicePixelRatio || 1));
    this.map.style.width = this.map.style.height = ms + 'px';
    this.cache = {};
  }

  announce(text, team, important, toast) {
    if (toast) {
      this.toasts.push({ text, t: 0 });
      if (this.toasts.length > 4) this.toasts.shift();
      return;
    }
    const myTeam = this.lp.actor.team;
    let cls = 'neutral';
    if (team >= 0 && myTeam >= 0) cls = team === myTeam ? 'ally' : 'enemy';
    this.announceQ.push({ text, cls, important });
    if (this.announceQ.length > 3) this.announceQ.shift();
  }

  update(dt) {
    const lp = this.lp;
    const a = lp.actor;
    const g = this.game;
    const w = a.weapon;
    const def = w ? w.def : null;
    const alive = a.alive;

    // ---- vignette / flashes
    const low = alive ? 1 - a.hp / a.maxHp : 0;
    const vig = Math.max(lp.hurtFlash * 0.8, low > 0.55 ? (low - 0.55) * 2 * (0.75 + Math.sin(g.time * 6) * 0.25) : 0);
    this.set('vig', this.vignette, 'opacity', vig.toFixed(2));
    const fl = Math.max(lp.healFlash, lp.spawnFlash * 0.6);
    this.set('fl', this.flashEl, 'opacity', fl.toFixed(2));
    this.set('flc', this.flashEl, 'class', lp.healFlash > lp.spawnFlash ? 'hv-flash heal' : 'hv-flash spawn');
    // flashbang white-out, smoke, concussion, thermal vision
    const blind = alive ? Math.min(1, a.blindT / 0.9) : 0;
    this.set('bl', this.blindEl, 'opacity', blind.toFixed(2));
    const smoke = alive ? g.smokeDensityAt(lp.camera.position) * 0.94 : 0;
    this.set('sm', this.smokeEl, 'opacity', smoke.toFixed(2));
    this.set('cc', this.concEl, 'opacity', (alive ? Math.min(1, a.concT / 1.2) * 0.85 : 0).toFixed(2));
    this.set('th', this.thermalEl, 'opacity', alive && a.thermalT > 0 ? Math.min(1, a.thermalT * 2).toFixed(2) : '0');

    // ---- scope / crosshair
    const ads = a.ads;
    const sniper = alive && def && (def.scope === 'sniper' || def.scope === 'lpvo') && ads > 0.88;
    this.set('scope', this.scope, 'display', sniper ? 'block' : 'none');
    if (sniper) this.set('scopeK', this.scope, 'class', 'hv-scope ' + def.scope);
    // real sights carry the aim point; only weapons without sights get a HUD dot
    const showDot = alive && def && def.noSights && ads > 0.6;
    this.set('dot', this.dot, 'display', showDot ? 'block' : 'none');
    const crossOp = alive ? 1 - Math.min(1, ads * 2) : 0;
    this.set('crossOp', this.cross, 'opacity', crossOp.toFixed(2));
    if (crossOp > 0 && def) {
      // same spread as Actor.fireShot
      const sp = a.currentSpread(def);
      const fov = THREE.MathUtils.degToRad(lp.camera.fov);
      const px = (Math.tan(sp) / Math.tan(fov / 2)) * (this.vh / 2);
      const gap = Math.max(4, px) + 2;
      const shotgun = !!def.pellets;
      const kind = def.type === 'melee' ? 'melee' : shotgun ? 'shotgun' : def.scope === 'sniper' ? 'sniper' : 'std';
      this.set('ckind', this.cross, 'class', 'hv-cross ' + kind);
      if (kind === 'std') {
        const gp = gap.toFixed(1);
        const tr = [`translate(-50%, calc(-100% - ${gp}px))`, `translate(-50%, ${gp}px)`, `translate(calc(-100% - ${gp}px), -50%)`, `translate(${gp}px, -50%)`];
        for (let i = 0; i < 4; i++) this.set('cp' + i, this.crossParts[i], 'transform', tr[i]);
      } else if (kind === 'shotgun') {
        const d = (Math.max(14, px * 2)).toFixed(0) + 'px';
        this.set('cw', this.circle, 'width', d);
        this.set('ch', this.circle, 'height', d);
      }
    }
    // charge bar (railgun)
    const ch = alive && w && def.charge ? w.chargeT / def.charge : 0;
    this.set('chg', this.charge, 'display', ch > 0 ? 'block' : 'none');
    if (ch > 0) this.charge.firstChild.style.width = (ch * 100).toFixed(0) + '%';

    // hitmarkers
    const hm = lp.hitmarkers[lp.hitmarkers.length - 1];
    if (hm) {
      const k = 1 - hm.t / 0.35;
      this.hit.style.opacity = k.toFixed(2);
      this.hit.className = 'hv-hit' + (hm.kill ? ' kill' : hm.head ? ' head' : '');
      this.hit.style.transform = `translate(-50%,-50%) scale(${(1 + (1 - k) * 0.4 + (hm.kill ? 0.3 : 0)).toFixed(2)})`;
    } else this.set('hitop', this.hit, 'opacity', '0');

    // damage direction
    while (this.dmgPool.length < lp.damageDirs.length) this.dmgPool.push(el('div', 'dmg-arc', this.dmg));
    for (let i = 0; i < this.dmgPool.length; i++) {
      const d = lp.damageDirs[i];
      const e = this.dmgPool[i];
      if (!d || !alive) {
        e.style.opacity = '0';
        continue;
      }
      const rel = d.ang - a.yaw;
      e.style.transform = `rotate(${(-rel).toFixed(3)}rad)`;
      e.style.opacity = (Math.min(1, 1.6 - d.t) * (0.5 + d.s * 0.5)).toFixed(2);
    }

    // ---- vitals
    if (alive) {
      const hpF = Math.max(0, a.hp / a.maxHp);
      this.ghostHp = Math.max(hpF, this.ghostHp - dt * 0.6);
      if (this.ghostHp < hpF) this.ghostHp = hpF;
      this.set('hpw', this.hpFill, 'width', (hpF * 100).toFixed(1) + '%');
      this.set('hpg', this.hpGhost, 'width', (this.ghostHp * 100).toFixed(1) + '%');
      this.set('hpn', this.hpNum, 'text', String(Math.ceil(a.hp)));
      this.set('hpc', this.hpFill, 'class', 'fill' + (hpF < 0.35 ? ' low' : ''));
      this.set('arw', this.armorFill, 'width', ((a.armor / 50) * 100).toFixed(1) + '%');
      this.set('ard', this.armorBar, 'opacity', a.armor > 0 ? '1' : '0.25');
    }
    this.set('vitc', this.vitals.querySelector('.vit-char'), 'text', a.char.name.toUpperCase());
    this.set('vitp', this.vitals.querySelector('.vit-player'), 'text', a.name);
    this.set('vit', this.vitals, 'display', alive ? 'block' : 'none');

    // ---- ability bar
    const locked = a.suppressT > 0;
    for (let i = 0; i < this.abSlots.length; i++) {
      const v = this.abSlots[i];
      const sl = a.slots[i];
      if (!sl) continue;
      const k = 'ab' + i;
      this.set(k + 'k', v.key, 'text', keyHint(lp.device, i));
      if (sl.def.ult) {
        const f = Math.min(1, a.ultPts / sl.cost);
        const circ = 2 * Math.PI * 17;
        this.set(k + 'r', v.ring, 'strokeDashoffset', (circ * (1 - f)).toFixed(1));
        this.set(k + 'c', v.cd, 'text', f >= 1 ? '' : `${a.ultPts}/${sl.cost}`);
        this.set(k + 's', v.e, 'class', 'ab-slot ult' + (f >= 1 ? ' ready' : '') + (locked ? ' locked' : ''));
      } else {
        const rech = sl.charges < sl.max && sl.t > 0;
        this.set(k + 'f', v.fill, 'height', rech ? ((1 - sl.t / sl.cd) * 100).toFixed(0) + '%' : '0%');
        this.set(k + 'c', v.cd, 'text', sl.charges <= 0 && rech ? String(Math.ceil(sl.t)) : '');
        let pips = '';
        for (let j = 0; j < sl.max; j++) pips += j < sl.charges ? '<i class="on"></i>' : '<i></i>';
        this.set(k + 'p', v.pips, 'html', sl.max > 1 || sl.charges === 0 ? pips : '');
        this.set(k + 's', v.e, 'class', 'ab-slot' + (sl.charges > 0 ? ' ready' : '') + (locked ? ' locked' : ''));
      }
    }
    this.set('abd', this.abil, 'display', alive && this.abSlots.length ? 'flex' : 'none');
    // status chips
    const chips = [];
    if (alive) {
      if (a.revealedT > 0 && a.revealedBy && g.isEnemy(a, a.revealedBy)) chips.push('<b class="bad">AUFGEDECKT</b>');
      if (locked) chips.push('<b class="bad">FÄHIGKEITEN GESTÖRT</b>');
      if (a.concT > 0) chips.push('<b class="bad">BETÄUBT</b>');
      if (a.stimT > 0) chips.push(`<b>KAMPFSPRITZE ${Math.ceil(a.stimT)}</b>`);
      if (a.dmgRedT > 0) chips.push(`<b>FESTUNG ${Math.ceil(a.dmgRedT)}</b>`);
      if (a.stealthT > 0) chips.push(`<b>SCHLEICHEN ${Math.ceil(a.stealthT)}</b>`);
      if (a.thermalT > 0) chips.push(`<b>WÄRMEBILD ${Math.ceil(a.thermalT)}</b>`);
      if (a.walking) chips.push('<b class="dim">GEHEN</b>');
    }
    this.set('chips', this.status, 'html', chips.join(''));

    // ---- ammo
    if (alive && w) {
      const melee = def.type === 'melee';
      this.set('amm', this.amMag, 'text', melee ? '∞' : String(w.mag));
      this.set('amr', this.amRes, 'text', melee ? '' : '/ ' + w.reserve);
      this.set('amn', this.amName, 'text', def.name.toUpperCase());
      const magF = melee ? 1 : w.mag / def.mag;
      this.set('amb', this.amBar, 'width', (magF * 100).toFixed(0) + '%');
      this.set('ambc', this.amBar, 'class', 'am-bar' + (magF <= 0.25 ? ' low' : ''));
      let warn = '';
      if (!melee) {
        if (w.reloading) warn = 'LÄDT NACH…';
        else if (w.mag === 0 && w.reserve === 0) warn = 'KEINE MUNITION';
        else if (magF <= 0.25) warn = `NACHLADEN [${keyHint(lp.device, 'reload')}]`;
      }
      this.set('amw', this.amWarn, 'text', warn);
      const slots = a.weapons.map((x, i) => `<span class="${i === a.cur ? 'on' : ''}">${i + 1} ${esc(x.def.cls)}</span>`).join('');
      this.set('ams', this.amSlots, 'html', slots);
    }
    this.set('amd', this.ammo, 'display', alive ? 'block' : 'none');

    // ---- prompt
    const pp = lp.pickupPrompt;
    this.set('pr', this.prompt, 'html', pp && alive ? `<b>${keyHint(lp.device, 'interact')}</b>${lp.device === 'kbm' ? '' : ' halten'} &nbsp;${esc(pp.label)} aufnehmen` : '');
    this.set('prd', this.prompt, 'display', pp && alive ? 'block' : 'none');

    // ---- top / mode
    this.updateTop();
    this.updateFeed();
    this.updateMarkers();
    this.drawMinimap();

    // ---- announcements
    if (this.announceQ.length) {
      const cur = this.announceQ[0];
      if (this.announceT === 0) {
        this.announceEl.innerHTML = `<span>${esc(cur.text)}</span>`;
        this.announceEl.className = `hv-announce show ${cur.cls}${cur.important ? ' big' : ''}`;
      }
      this.announceT += dt;
      if (this.announceT > 2.6) {
        this.announceQ.shift();
        this.announceT = 0;
        this.announceEl.className = 'hv-announce';
      }
    }
    // medals
    const mh = lp.medals.map((m) => `<div class="medal${m.small ? ' small' : ''}" style="opacity:${Math.min(1, (2.4 - m.t) * 2).toFixed(2)};transform:scale(${(1 + Math.max(0, 0.2 - m.t) * 2).toFixed(2)})">${esc(m.text)}</div>`).join('');
    this.medalsEl.innerHTML = mh;
    for (const t of this.toasts) t.t += dt;
    this.toasts = this.toasts.filter((t) => t.t < 2);
    this.set('toast', this.toastEl, 'html', this.toasts.map((t) => `<div>${esc(t.text)}</div>`).join(''));

    // ---- death
    if (!alive && lp.deathInfo) {
      const di = lp.deathInfo;
      const horde = g.mode.coop;
      let resp = '';
      if (g.ended) resp = '';
      else if (horde && !g.mode.isWaveActive()) resp = 'Wiederbelebung gleich…';
      else if (horde) resp = `Wiederbelebung in ${Math.max(0, Math.ceil(a.respawnT))} s — oder nach der Welle`;
      else resp = a.respawnT > 0 ? `Respawn in ${Math.ceil(a.respawnT)}` : 'Respawn…';
      const k = di.killer;
      const kn = k ? `<span class="${k.team >= 0 && k.team !== a.team ? 'enemy' : k.team === a.team && a.team >= 0 ? 'ally' : 'enemy'}">${esc(k.name)}</span>` : '';
      const html = `<div class="d-title">${k ? 'AUSGESCHALTET VON' : 'GESTORBEN'}</div>${k ? `<div class="d-killer">${kn}</div>` : ''}<div class="d-weapon">${esc(di.weapon || '')}${di.headshot ? ' · KOPFSCHUSS' : ''}${k && k.alive ? ` · ${Math.ceil(k.hp)} HP übrig` : ''}</div><div class="d-resp">${resp}</div>`;
      this.set('death', this.death, 'html', html);
      this.set('dd', this.death, 'display', 'block');
    } else this.set('dd', this.death, 'display', 'none');

    // ---- scoreboard
    const showBoard = lp.scoreboard || g.ended;
    this.set('bd', this.board, 'display', showBoard ? 'block' : 'none');
    if (showBoard && g.time - this.lastBoardT > 0.25) {
      this.lastBoardT = g.time;
      this.board.innerHTML = this.hud.boardHtml(a);
    }

    // ---- countdown
    const cd = g.countdown > 0 ? Math.ceil(g.countdown) : 0;
    this.set('cdt', this.countdown, 'html', cd > 0 ? `<div class="cd-mode">${esc(MODES[g.cfg.mode].name)}</div><div class="cd-num">${cd}</div>` : g.countdown > -0.9 ? '<div class="cd-go">LOS!</div>' : '');
  }

  updateTop() {
    const g = this.game;
    const a = this.lp.actor;
    const h = g.mode.hud(a);
    const tl = g.mode.timeLeft();
    const timer = tl >= 0 ? fmtTime(tl) : '';
    let html = '';
    if (h.kind === 'teams') {
      const my = a.team >= 0 ? a.team : 0;
      const other = 1 - my;
      const sc = [h.a, h.b];
      const fa = Math.min(1, sc[my] / h.limit);
      const fb = Math.min(1, sc[other] / h.limit);
      html = `<div class="tm-row"><div class="tm-side ally" style="--c:${TEAM_CSS[my]}"><span class="tm-name">${TEAM_NAMES[my]}</span><span class="tm-score">${sc[my]}</span><div class="tm-bar"><div style="width:${(fa * 100).toFixed(1)}%"></div></div></div>
        <div class="tm-mid"><div class="tm-timer">${timer}</div><div class="tm-limit">${h.limit}</div></div>
        <div class="tm-side enemy" style="--c:${TEAM_CSS[other]}"><span class="tm-score">${sc[other]}</span><span class="tm-name">${TEAM_NAMES[other]}</span><div class="tm-bar"><div style="width:${(fb * 100).toFixed(1)}%"></div></div></div></div>`;
      if (h.points) {
        html += '<div class="pts">' + h.points.map((p) => {
          const own = p.owner;
          const col = own >= 0 ? TEAM_CSS[own] : '#cfd6de';
          const prog = p.value !== undefined ? Math.abs(p.value) : 0;
          const progCol = p.value < 0 ? TEAM_CSS[0] : TEAM_CSS[1];
          const mine = own === a.team ? ' mine' : own >= 0 ? ' theirs' : '';
          return `<div class="pt${p.contested ? ' contested' : ''}${mine}" style="--c:${col};--p:${(prog * 100).toFixed(0)}%;--pc:${progCol}"><span>${p.id}</span></div>`;
        }).join('') + (h.hillTime !== undefined ? `<div class="pt-time">Zone wandert in ${fmtTime(h.hillTime)}</div>` : '') + '</div>';
      }
    } else if (h.kind === 'ffa') {
      html = `<div class="ffa"><div class="ffa-rank">#${h.rank}<small>/${h.total}</small></div><div class="ffa-info"><div><b>${h.my}</b> / ${h.limit} Kills</div><div class="ffa-lead">${h.rank === 1 ? 'Du führst' : `Führend: ${esc(h.leader)} (${h.lead})`}</div></div><div class="tm-timer">${timer}</div></div>`;
    } else if (h.kind === 'gun') {
      html = `<div class="ffa"><div class="ffa-rank">${h.level}<small>/${h.total}</small></div><div class="ffa-info"><div>Nächste: <b>${esc(h.next)}</b></div><div class="ffa-lead">Führend: ${esc(h.leader)} (Lvl ${h.lead})</div></div><div class="tm-timer">${timer}</div></div>`;
    } else if (h.kind === 'horde') {
      html = `<div class="horde"><div class="hd-wave">WELLE <b>${h.wave}</b><small>/${h.max >= 999 ? '∞' : h.max}</small></div><div class="hd-info">${h.inter > 0 ? `Nächste Welle in <b>${h.inter}</b>` : `Gegner übrig: <b>${h.enemies}</b>`}</div><div class="hd-score">${h.score} Pkt</div></div>`;
    }
    this.set('top', this.top, 'html', html);
  }

  updateFeed() {
    const g = this.game;
    const a = this.lp.actor;
    const now = g.time;
    const items = g.killfeed.filter((k) => now - k.t < 6).slice(0, this.vh < 500 ? 3 : 5);
    const key = items.map((k) => k.t).join(',');
    if (this.cache.feedKey === key) return;
    this.cache.feedKey = key;
    const col = (name, team) => {
      if (name === a.name) return 'self';
      if (a.team >= 0 && team >= 0) return team === a.team ? 'ally' : 'enemy';
      return 'enemy';
    };
    this.feed.innerHTML = items.map((k) => `<div class="kf">${k.killer ? `<span class="${col(k.killer, k.kTeam)}">${esc(k.killer)}</span>` : ''}<span class="kf-w">${esc(k.weapon)}${k.headshot ? ' ◎' : ''}${k.melee ? ' ✕' : ''}</span><span class="${col(k.victim, k.vTeam)}">${esc(k.victim)}</span></div>`).join('');
  }

  marker(i) {
    while (this.markerPool.length <= i) this.markerPool.push(el('div', 'mk', this.markers));
    return this.markerPool[i];
  }

  updateMarkers() {
    const g = this.game;
    const lp = this.lp;
    const a = lp.actor;
    const cam = lp.camera;
    let n = 0;
    const place = (wx, wy, wz, html, cls, clampEdge) => {
      _p.set(wx, wy, wz).project(cam);
      let x = _p.x;
      let y = _p.y;
      const behind = _p.z > 1;
      if (behind) {
        if (!clampEdge) return;
        x = -x;
        y = -y;
      }
      if (!clampEdge && (x < -1.1 || x > 1.1 || y < -1.1 || y > 1.1)) return;
      if (clampEdge && (behind || Math.abs(x) > 0.92 || Math.abs(y) > 0.86)) {
        const m = Math.max(Math.abs(x) / 0.92, Math.abs(y) / 0.86);
        x /= m;
        y /= m;
      }
      const e = this.marker(n++);
      const k = 'mk' + n;
      this.set(k + 'h', e, 'html', html);
      this.set(k + 'c', e, 'class', 'mk ' + cls);
      e.style.transform = `translate(${((x * 0.5 + 0.5) * this.vw).toFixed(1)}px, ${((-y * 0.5 + 0.5) * this.vh).toFixed(1)}px)`;
      e.style.display = 'block';
    };
    {
      // objectives
      const pts = g.mode.points || (g.mode.point ? [g.mode.point] : []);
      for (const p of pts) {
        const d = Math.hypot(p.x - cam.position.x, p.z - cam.position.z);
        const own = p.owner;
        const cls = own < 0 ? 'obj neutral' : own === a.team ? 'obj ally' : 'obj enemy';
        place(p.x, p.y + 2.2, p.z, `<b>${p.id}</b><small>${Math.round(d)} m</small>`, cls + (p.contested ? ' contested' : ''), true);
      }
      for (const o of g.actors) {
        if (!o.alive || o === a) continue;
        const ally = !g.isEnemy(a, o);
        const top = o.pos.y + 2.05 * o.modelScale * o.char.build.height;
        if (ally) {
          const d = o.pos.distanceTo(cam.position);
          if (d > 80) continue;
          const isLocal = o.localIndex >= 0;
          place(o.pos.x, top, o.pos.z, `<span>${esc(o.name)}</span><i style="width:${(Math.max(0, o.hp / o.maxHp) * 100).toFixed(0)}%"></i>`, 'ally' + (isLocal ? ' local' : ''), false);
        } else if ((o.revealedT > 0 && o.revealedBy && !g.isEnemy(a, o.revealedBy)) || o.boss) {
          place(o.pos.x, top, o.pos.z, o.boss ? `<span>${esc(o.name)}</span><i style="width:${(Math.max(0, o.hp / o.maxHp) * 100).toFixed(0)}%"></i>` : '', o.boss ? 'boss' : 'revealed', !!o.boss);
        }
      }
    }
    for (let i = n; i < this.markerPool.length; i++) {
      const e = this.markerPool[i];
      if (e.style.display !== 'none') e.style.display = 'none';
    }
  }

  drawMinimap() {
    const g = this.game;
    const mm = g.minimap;
    const a = this.lp.actor;
    const c = this.mapCtx;
    const S = this.map.width;
    const range = 42; // meters radius
    const k = S / 2 / range; // px per meter
    c.save();
    c.clearRect(0, 0, S, S);
    c.beginPath();
    c.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = 'rgba(6,10,16,0.75)';
    c.fillRect(0, 0, S, S);
    const cam = this.lp.camera.position;
    const px = a.alive ? a.pos.x : cam.x;
    const pz = a.alive ? a.pos.z : cam.z;
    const yaw = a.yaw;
    c.translate(S / 2, S / 2);
    c.rotate(yaw);
    // map image: world (x,z) -> image ((x-minX)*s, (z-minZ)*s)
    const sc = k / mm.scale;
    c.globalAlpha = 0.9;
    c.drawImage(mm.canvas, (mm.bounds.minX - px) * k, (mm.bounds.minZ - pz) * k, mm.canvas.width * sc, mm.canvas.height * sc);
    c.globalAlpha = 1;
    const dot = (x, z, color, r, shape) => {
      const dx = (x - px) * k;
      const dz = (z - pz) * k;
      c.fillStyle = color;
      if (shape === 'tri') {
        c.beginPath();
        c.moveTo(dx, dz - r * 1.3);
        c.lineTo(dx + r, dz + r);
        c.lineTo(dx - r, dz + r);
        c.fill();
      } else {
        c.beginPath();
        c.arc(dx, dz, r, 0, Math.PI * 2);
        c.fill();
      }
    };
    // objectives
    const pts = g.mode.points || (g.mode.point ? [g.mode.point] : []);
    c.font = `bold ${Math.round(11 * S / 170)}px Rajdhani, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const p of pts) {
      const col = p.owner >= 0 ? TEAM_CSS[p.owner] : '#d8dde3';
      const dx = (p.x - px) * k;
      const dz = (p.z - pz) * k;
      c.strokeStyle = col;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(dx, dz, p.radius * k, 0, Math.PI * 2);
      c.stroke();
      c.save();
      c.translate(dx, dz);
      c.rotate(-yaw);
      c.fillStyle = col;
      c.fillText(p.id, 0, 0);
      c.restore();
    }
    const r = 3.2 * S / 170;
    for (const o of g.actors) {
      if (!o.alive || o === a) continue;
      if (!g.isEnemy(a, o)) dot(o.pos.x, o.pos.z, o.localIndex >= 0 ? '#ffd84a' : '#4ab0ff', r);
      else if ((o.revealedT > 0 && o.revealedBy && !g.isEnemy(a, o.revealedBy)) || (o.lastFireT !== undefined && g.time - o.lastFireT < 1.2) || o.boss) dot(o.pos.x, o.pos.z, '#ff4a3a', r);
    }
    c.restore();
    // self arrow (always points up)
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.moveTo(S / 2, S / 2 - r * 2);
    c.lineTo(S / 2 + r * 1.3, S / 2 + r * 1.4);
    c.lineTo(S / 2, S / 2 + r * 0.6);
    c.lineTo(S / 2 - r * 1.3, S / 2 + r * 1.4);
    c.fill();
    // view cone
    c.fillStyle = 'rgba(255,255,255,0.06)';
    c.beginPath();
    c.moveTo(S / 2, S / 2);
    c.arc(S / 2, S / 2, S / 2, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6);
    c.fill();
  }

  dispose() {
    this.root.remove();
  }
}

export class Hud {
  constructor(root) {
    this.root = root;
    this.views = [];
    this.game = null;
  }

  setup(game) {
    this.clear();
    this.game = game;
    this.root.style.display = 'block';
    for (const lp of game.locals) {
      const v = new HudView(this, lp);
      lp.hud = v;
      this.views.push(v);
    }
    this.layout();
  }

  layout() {
    if (!this.game) return;
    this.game.locals.forEach((lp, i) => {
      if (lp.view.rect) this.views[i].layout(lp.view.rect);
    });
  }

  update(dt) {
    for (const v of this.views) v.update(dt);
  }

  boardHtml(viewer) {
    const g = this.game;
    const info = MODES[g.cfg.mode];
    const gun = g.mode.gunGame;
    const actors = g.actors.filter((x) => !x.isEnemyAI);
    const row = (x) => `<tr class="${x === viewer ? 'me' : x.localIndex >= 0 ? 'local' : ''}${x.alive ? '' : ' dead'}"><td class="nm"><span class="ch">${esc(x.char.name)}</span>${esc(x.name)}${x.isBot ? ' <i>BOT</i>' : ''}</td>${gun ? `<td>${x.gunGameLevel + 1}</td>` : ''}<td>${x.kills}</td><td>${x.deaths}</td><td>${x.assists}</td><td>${x.score}</td></tr>`;
    const head = `<tr><th>Spieler</th>${gun ? '<th>Lvl</th>' : ''}<th>K</th><th>T</th><th>A</th><th>Punkte</th></tr>`;
    const sortF = gun ? (p, q) => q.gunGameLevel - p.gunGameLevel || q.kills - p.kills : (p, q) => q.score - p.score || q.kills - p.kills;
    let html = `<div class="bd-title">${esc(info.name)} <span>${esc(g.mapDef.name)}</span></div>`;
    if (info.teams && !info.coop) {
      for (const t of [0, 1]) {
        const list = actors.filter((x) => x.team === t).sort(sortF);
        html += `<div class="bd-team" style="--c:${TEAM_CSS[t]}"><div class="bd-th">Team ${TEAM_NAMES[t]} <b>${g.mode.teamScore[t]}</b></div><table>${head}${list.map(row).join('')}</table></div>`;
      }
    } else {
      const list = actors.sort(sortF);
      html += `<div class="bd-team" style="--c:#3ef0ff"><table>${head}${list.map(row).join('')}</table></div>`;
    }
    return html;
  }

  clear() {
    for (const v of this.views) v.dispose();
    this.views = [];
    this.game = null;
    this.root.style.display = 'none';
  }
}

