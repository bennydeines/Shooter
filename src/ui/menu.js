// Menu screens (DOM) with mouse, keyboard and controller navigation.
import { MODES } from '../game/modes.js';
import { MAPS } from '../world/maps/index.js';
import prevNeon from '../assets/maps/neon.jpg';
import prevDesert from '../assets/maps/desert.jpg';
import prevArctic from '../assets/maps/arctic.jpg';
import prevFoundry from '../assets/maps/foundry.jpg';
import prevJungle from '../assets/maps/jungle.jpg';

// in-engine screenshots of each map (rendered offline, inlined into the build)
const MAP_PREVIEWS = { neon: prevNeon, desert: prevDesert, arctic: prevArctic, foundry: prevFoundry, jungle: prevJungle };
import { CHARACTERS, SKIN_UNLOCKS, TEAM_NAMES, TEAM_COLORS } from '../game/characters.js';
import { WEAPONS, PRIMARIES, SECONDARIES } from '../game/weapons.js';
import { DIFFICULTY } from '../game/bot.js';
import { QUALITY } from '../render/renderer.js';
import { settings, profile, save, levelFromXp } from '../core/settings.js';
import { ICONS } from './icons.js';
import { ABILITIES, SLOT_KEYS } from '../game/abilities.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const TEAM_CSS = ['#3aa0ff', '#ff4a3a'];
const SLOT_CSS = ['#3ef0ff', '#ffd84a', '#ff5ad8', '#7dff6a'];

const TIPS = [
  'Gehen (Shift / L3) ist lautlos und genauer. Wer rennt, ist zu hören und schießt ungenau.',
  'Bleib zum Schießen stehen: Im Stand treffen alle Waffen am besten.',
  'Kopfschüsse machen deutlich mehr Schaden. Alle Operatoren haben dieselbe Trefferzone.',
  'Nahkampf von hinten ist ein sofortiger Kill.',
  'Rauch blockiert jede Sicht – auch die der Bots. Wärmebildsicht schaut hindurch.',
  'Dreh dich von einer Blendgranate weg: Wer nicht hinschaut, ist kaum geblendet.',
  'Splittergranaten prallen ab. Nutze Wände, um um Ecken zu werfen.',
  'Das Stahlschild hält Kugeln von allen Seiten auf – auch die deines Teams.',
  'Bewegungssensoren melden nur rennende Gegner. Wer geht, bleibt unentdeckt.',
  'Ultimate-Punkte gibt es für Kills, Tode und alle 30 Sekunden im Spiel.',
  'Ausrüstungstaschen auf der Karte füllen eine Ladung jeder Fähigkeit auf.',
  'Nach 6 Sekunden ohne Schaden regenerierst du langsam Lebenspunkte.',
  'Splitscreen: Jeder Controller drückt A in der Lobby, um beizutreten.',
];

const PAD_KEYS = ['LB', 'RB', '◀', '▲'];

/** Ability kit of an operator as HTML (compact = one line per ability). */
function kitHtml(ch, pad = false, compact = false) {
  return `<div class="kit${compact ? ' compact' : ''}">${ch.kit
    .map((k, i) => {
      const a = ABILITIES[k.id];
      const n = a.ult ? `${k.cost || 7} Pkt.` : (k.charges ?? a.charges) > 1 ? `×${k.charges ?? a.charges}` : '';
      return `<div class="kit-ab${a.ult ? ' ult' : ''}"><span class="kit-key">${pad ? PAD_KEYS[i] : SLOT_KEYS[i]}</span><span class="kit-ic">${ICONS[k.id] || ''}</span><span class="kit-tx"><b>${esc(a.name)}</b>${n ? ` <small>${n}</small>` : ''}${compact ? '' : `<br>${esc(a.desc)}`}</span></div>`;
    })
    .join('')}</div>`;
}

function div(cls, html) {
  const d = document.createElement('div');
  if (cls) d.className = cls;
  if (html !== undefined) d.innerHTML = html;
  return d;
}

// fullscreen: desktop build (Electron window) or the browser Fullscreen API
function isFullscreen() {
  const d = window.voltstrikeDesktop;
  if (d) return d.isFullscreen();
  return !!document.fullscreenElement;
}

function toggleFullscreen() {
  const d = window.voltstrikeDesktop;
  if (d) return d.setFullscreen(!d.isFullscreen());
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

export class Menu {
  constructor(app, root) {
    this.app = app;
    this.root = root;
    this.screen = null;
    this.items = [];
    this.focus = 0;
    this.stack = [];
    this.cfg = this.defaultCfg();
    this.lobby = null;
    this.galleryIdx = 0;
    this.gallerySkin = 0;
  }

  defaultCfg() {
    const last = profile.lastMatch || {};
    return {
      mode: last.mode || 'tdm',
      map: last.map || MAPS[0].id,
      bots: last.bots ?? 7,
      botDifficulty: last.botDifficulty || 'normal',
      scoreLimit: last.scoreLimit || null,
      timeLimit: last.timeLimit ?? 600,
      friendlyFire: false,
    };
  }

  // ------------------------------------------------------------------------------------------
  // Generic navigation
  // ------------------------------------------------------------------------------------------

  setItems(items, focus = 0) {
    this.items = items;
    this.focus = Math.min(focus, items.length - 1);
    items.forEach((it, i) => {
      it.el.addEventListener('mouseenter', () => this.setFocus(i));
      it.el.addEventListener('click', (e) => {
        this.app.audio.init();
        const arr = e.target.closest('.arr');
        if (arr && arr.dataset.dir === 'l' && it.left) it.left();
        else if (arr && arr.dataset.dir === 'r' && it.right) it.right();
        else if (it.ok) it.ok();
        else if (it.right) it.right();
        this.app.audio.ui('uiOk');
      });
    });
    this.setFocus(this.focus, true);
  }

  setFocus(i, silent) {
    if (!this.items.length) return;
    i = (i + this.items.length) % this.items.length;
    if (i !== this.focus && !silent) this.app.audio.ui('ui');
    this.items.forEach((it, k) => it.el.classList.toggle('focus', k === i));
    this.focus = i;
    const el = this.items[i].el;
    if (el.scrollIntoView && !silent) el.scrollIntoView({ block: 'nearest' });
  }

  show(name, ...args) {
    this.root.innerHTML = '';
    this.screen = name;
    this.items = [];
    this.backFn = null;
    this.onNav = null;
    this['scr_' + name](...args);
    this.root.style.display = 'block';
  }

  hide() {
    this.root.innerHTML = '';
    this.root.style.display = 'none';
    this.screen = null;
    this.items = [];
  }

  update(dt) {
    if (!this.screen) return;
    if (this.screen === 'lobby') return this.updateLobby(dt);
    const inp = this.app.input;
    const m = inp.menu(dt);
    if (m.device && m.device !== 'kbm') this.app.audio.init();
    const it = this.items[this.focus];
    if (m.dir === 'up') {
      this.setFocus(this.focus - 1);
      this.onNav?.();
    } else if (m.dir === 'down') {
      this.setFocus(this.focus + 1);
      this.onNav?.();
    } else if (m.dir === 'left' && it) {
      if (it.left) {
        it.left();
        this.app.audio.ui('ui');
      } else if (it.row) this.setFocus(this.focus - 1);
    } else if (m.dir === 'right' && it) {
      if (it.right) {
        it.right();
        this.app.audio.ui('ui');
      } else if (it.row) this.setFocus(this.focus + 1);
    }
    if (m.ok && it) {
      this.app.audio.ui('uiOk');
      if (this.screen === 'select' && this.focus < this.items.length - 1) this.items[this.items.length - 1].ok();
      else if (it.ok) it.ok();
      else if (it.right) it.right();
    }
    if ((m.back || (m.start && this.screen === 'pause')) && this.backFn) {
      this.app.audio.ui('uiBack');
      this.backFn();
    }
    if (this.screen === 'gallery') this.updateGallery(m);
  }

  optRow(label, getVal, left, right, extra = '') {
    const el = div('opt', `<span class="k">${label}</span><span class="v"><span class="arr" data-dir="l">◀</span><span class="val"></span><span class="arr" data-dir="r">▶</span>${extra}</span>`);
    const valEl = el.querySelector('.val');
    const refresh = () => {
      valEl.innerHTML = getVal();
    };
    refresh();
    return {
      el,
      left: () => {
        left();
        this.refreshAll();
      },
      right: () => {
        right();
        this.refreshAll();
      },
      refresh,
    };
  }

  refreshAll() {
    for (const it of this.items) it.refresh?.();
    this.onRefresh?.();
  }

  button(label, ok, cls = '', sub = '') {
    const el = document.createElement('button');
    el.className = 'btn ' + cls;
    el.innerHTML = `${label}${sub ? ` <small>${sub}</small>` : ''}`;
    return { el, ok };
  }

  hintBar(parts) {
    const pad = this.app.input.lastDevice !== 'kbm';
    const h = div('hint-bar');
    h.innerHTML = parts.map(([kb, gp, txt]) => `<span><b>${pad ? gp : kb}</b>${txt}</span>`).join('');
    return h;
  }

  // ------------------------------------------------------------------------------------------
  // Screens
  // ------------------------------------------------------------------------------------------

  scr_main() {
    this.app.showroom.layout('main');
    const p = profile.players[0] || {};
    const ch = CHARACTERS.find((c) => c.id === p.char) || CHARACTERS[0];
    this.app.showroom.setSlot(0, ch, ch.skins[p.skin || 0], p.primary || ch.primary);
    const s = div('scr scr-bg');
    const col = div('main-col');
    col.appendChild(div('logo', '<div class="l1">VOLTSTRIKE</div><div class="l2">ARENA · TACTICAL · SHOOTER</div>'));
    const list = div('menu-list');
    const items = [
      this.button('Schnelles Spiel', () => this.app.quickPlay(), 'primary', 'TDM gegen Bots'),
      this.button('Match erstellen', () => this.show('setup'), '', 'Modi, Karten, Splitscreen bis 4 Spieler'),
      this.button('Operatoren', () => this.show('gallery')),
      this.button('Einstellungen', () => this.show('settings', 'main')),
      this.button('Steuerung', () => this.show('controls', 'main')),
    ];
    if (window.voltstrikeDesktop) items.push(this.button('Beenden', () => window.voltstrikeDesktop.quit()));
    for (const it of items) list.appendChild(it.el);
    col.appendChild(list);
    s.appendChild(col);
    const lv = levelFromXp(profile.xp);
    const foot = div('main-foot', `<span>Level <span class="lvl">${lv.level}</span></span><div class="xpbar"><div style="width:${((lv.into / lv.need) * 100).toFixed(0)}%"></div></div><span>${profile.matches} Matches · ${profile.wins} Siege · ${profile.kills} Kills</span>`);
    s.appendChild(foot);
    s.appendChild(this.hintBar([['↑↓', 'Steuerkreuz', 'Auswählen'], ['Enter', 'A', 'Bestätigen']]));
    this.root.appendChild(s);
    this.setItems(items);
  }

  scr_setup() {
    this.app.showroom.layout('main');
    const cfg = this.cfg;
    const s = div('scr scr-dark setup');
    s.appendChild(div('', '<div class="scr-title"><small>MATCH ERSTELLEN</small>EINSTELLUNGEN</div>'));
    const body = div('setup-body');
    const opts = div('opts panel');
    const card = div('map-card panel');
    body.append(opts, card);
    s.appendChild(body);
    const modeKeys = Object.keys(MODES);
    const mapIds = [...MAPS.map((m) => m.id), 'random'];
    const cyc = (arr, v, d) => arr[(arr.indexOf(v) + d + arr.length) % arr.length];
    const info = () => MODES[cfg.mode];
    const fixLimit = () => {
      const lim = info().limits;
      if (!lim.includes(cfg.scoreLimit)) cfg.scoreLimit = info().defaultLimit;
    };
    fixLimit();
    const items = [];
    items.push(this.optRow('Modus', () => esc(info().name), () => {
      cfg.mode = cyc(modeKeys, cfg.mode, -1);
      fixLimit();
    }, () => {
      cfg.mode = cyc(modeKeys, cfg.mode, 1);
      fixLimit();
    }));
    items.push(this.optRow('Karte', () => (cfg.map === 'random' ? 'Zufall' : esc(MAPS.find((m) => m.id === cfg.map)?.name || '')), () => (cfg.map = cyc(mapIds, cfg.map, -1)), () => (cfg.map = cyc(mapIds, cfg.map, 1))));
    items.push(this.optRow('Bots', () => (info().coop ? `${cfg.bots > 3 ? 3 : cfg.bots} Verbündete` : String(cfg.bots)), () => (cfg.bots = Math.max(0, cfg.bots - 1)), () => (cfg.bots = Math.min(info().coop ? 3 : 15, cfg.bots + 1))));
    const diffs = Object.keys(DIFFICULTY);
    items.push(this.optRow('Bot-Stärke', () => DIFFICULTY[cfg.botDifficulty].label, () => (cfg.botDifficulty = cyc(diffs, cfg.botDifficulty, -1)), () => (cfg.botDifficulty = cyc(diffs, cfg.botDifficulty, 1))));
    items.push(this.optRow('Ziel', () => {
      const m = info();
      if (m.coop) return cfg.scoreLimit >= 999 ? 'Endlos' : `${cfg.scoreLimit} Wellen`;
      if (cfg.mode === 'gun') return `${cfg.scoreLimit} Waffen`;
      if (cfg.mode === 'ffa' || cfg.mode === 'tdm') return `${cfg.scoreLimit} Kills`;
      return `${cfg.scoreLimit} Punkte`;
    }, () => (cfg.scoreLimit = cyc(info().limits, cfg.scoreLimit, -1)), () => (cfg.scoreLimit = cyc(info().limits, cfg.scoreLimit, 1))));
    const times = [300, 480, 600, 900, 1200, 0];
    items.push(this.optRow('Zeitlimit', () => (info().coop ? '—' : cfg.timeLimit ? `${cfg.timeLimit / 60} min` : 'Kein'), () => (cfg.timeLimit = cyc(times, cfg.timeLimit, -1)), () => (cfg.timeLimit = cyc(times, cfg.timeLimit, 1))));
    items.push(this.optRow('Eigenbeschuss', () => (cfg.friendlyFire ? 'An' : 'Aus'), () => (cfg.friendlyFire = !cfg.friendlyFire), () => (cfg.friendlyFire = !cfg.friendlyFire)));
    for (const it of items) opts.appendChild(it.el);
    const go = this.button('Weiter: Spieler', () => this.show('lobby'), 'primary');
    const back = this.button('Zurück', () => this.show('main'), 'small');
    items.push(go, back);
    go.row = true;
    back.row = true;
    const foot = div('setup-foot');
    const btns = div('', '');
    btns.style.display = 'flex';
    btns.style.gap = '8px';
    btns.append(back.el, go.el);
    foot.appendChild(btns);
    foot.appendChild(this.hintBar([['←→', '←→', 'Ändern'], ['Enter', 'A', 'Weiter'], ['Esc', 'B', 'Zurück']]));
    s.appendChild(foot);
    this.root.appendChild(s);
    this.onRefresh = () => {
      const map = cfg.map === 'random' ? null : MAPS.find((m) => m.id === cfg.map);
      const th = map ? map.theme.sky : { top: 0x101418, horizon: 0x303844 };
      const hex = (c) => '#' + c.toString(16).padStart(6, '0');
      const img = map && MAP_PREVIEWS[map.id];
      const bg = img ? `background-image:url(${img})` : `background:linear-gradient(160deg, ${hex(th.horizon)} 0%, ${hex(th.top)} 70%)`;
      card.innerHTML = `<div class="mc-bg" style="${bg}"></div>
        <div class="mc-name">${map ? esc(map.name) : 'ZUFALLSKARTE'}</div><div class="mc-desc">${map ? esc(map.desc) : 'Eine der Karten wird zufällig gewählt.'}</div>
        <div class="mc-mode"><b>${esc(info().name.toUpperCase())}</b><div>${esc(info().desc)}</div></div>`;
    };
    this.onRefresh();
    this.setItems(items);
    this.backFn = () => this.show('main');
  }

  // ------------------------------------------------------------------------------------------
  // Lobby (per-device)
  // ------------------------------------------------------------------------------------------

  scr_lobby() {
    this.app.showroom.layout('lobby', 4);
    const cfg = this.cfg;
    const info = MODES[cfg.mode];
    if (!this.lobby) this.lobby = { slots: [null, null, null, null], startT: -1 };
    const L = this.lobby;
    L.startT = -1;
    const s = div('scr lobby');
    s.style.background = 'linear-gradient(180deg, rgba(3,5,9,0.85) 0%, rgba(3,5,9,0.0) 30%, rgba(3,5,9,0) 55%, rgba(3,5,9,0.6) 100%)';
    const mapName = cfg.map === 'random' ? 'Zufallskarte' : MAPS.find((m) => m.id === cfg.map)?.name;
    s.appendChild(div('lobby-head', `<div class="scr-title"><small>SPIELER-LOBBY</small>OPERATOREN WÄHLEN</div><div class="lobby-info"><b>${esc(info.name)}</b> · ${esc(mapName)}<br>${info.coop ? '' : `${cfg.bots} Bots · ${DIFFICULTY[cfg.botDifficulty].label}`}</div>`));
    const slots = div('slots');
    this.slotEls = [];
    for (let i = 0; i < 4; i++) {
      const e = div('slot');
      slots.appendChild(e);
      this.slotEls.push(e);
      e.addEventListener('click', (ev) => this.onSlotClick(i, ev));
    }
    s.appendChild(slots);
    const foot = div('lobby-foot');
    this.lobbyStatus = div('', '');
    foot.appendChild(this.lobbyStatus);
    foot.appendChild(div('hint-bar', '<span><b>A</b>/<b>Enter</b> Beitreten / Bereit</span><span><b>↑↓</b> Zeile</span><span><b>←→</b> Ändern</span><span><b>B</b>/<b>Esc</b> Zurück</span>'));
    foot.querySelector('.hint-bar').style.position = 'static';
    s.appendChild(foot);
    this.root.appendChild(s);
    // auto-join the device that opened the lobby
    const dev = this.app.input.lastDevice;
    if (!L.slots.some((x) => x)) this.joinSlot(dev);
    this.renderSlots();
  }

  slotRows(sl) {
    const cfg = this.cfg;
    const info = MODES[cfg.mode];
    const rows = ['char', 'skin'];
    if (cfg.mode !== 'gun') rows.push('primary', 'secondary');
    if (info.teams && !info.coop) rows.push('team');
    rows.push('ready');
    void sl;
    return rows;
  }

  joinSlot(dev) {
    const L = this.lobby;
    if (L.slots.some((x) => x && x.device === dev)) return;
    const i = L.slots.findIndex((x) => !x);
    if (i < 0) return;
    const p = profile.players[i] || {};
    const ch = CHARACTERS.find((c) => c.id === p.char) || CHARACTERS[(i * 3) % CHARACTERS.length];
    const info = MODES[this.cfg.mode];
    L.slots[i] = {
      device: dev,
      char: ch.id,
      skin: this.skinUnlocked(p.skin || 0) ? p.skin || 0 : 0,
      primary: p.primary || ch.primary,
      secondary: p.secondary || ch.secondary,
      team: info.teams && !info.coop ? i % 2 : 0,
      ready: false,
      row: 0,
    };
    this.app.audio.ui('uiOk');
    this.renderSlots();
  }

  skinUnlocked(idx) {
    return levelFromXp(profile.xp).level >= (SKIN_UNLOCKS[idx] || 0);
  }

  changeSlot(i, d) {
    const sl = this.lobby.slots[i];
    const row = this.slotRows(sl)[sl.row];
    const ch = CHARACTERS.find((c) => c.id === sl.char);
    const cyc = (arr, v) => arr[(arr.indexOf(v) + d + arr.length) % arr.length];
    if (row === 'char') {
      const n = cyc(CHARACTERS.map((c) => c.id), sl.char);
      const nc = CHARACTERS.find((c) => c.id === n);
      // keep custom weapons only if they differed from the old default
      if (sl.primary === ch.primary) sl.primary = nc.primary;
      if (sl.secondary === ch.secondary) sl.secondary = nc.secondary;
      sl.char = n;
    } else if (row === 'skin') {
      let k = sl.skin;
      for (let t = 0; t < 5; t++) {
        k = (k + d + 5) % 5;
        if (this.skinUnlocked(k)) break;
      }
      sl.skin = k;
    } else if (row === 'primary') sl.primary = cyc(PRIMARIES, sl.primary);
    else if (row === 'secondary') sl.secondary = cyc(SECONDARIES, sl.secondary);
    else if (row === 'team') sl.team = 1 - sl.team;
    this.app.audio.ui('ui');
    this.renderSlots();
  }

  onSlotClick(i, ev) {
    const L = this.lobby;
    const sl = L.slots[i];
    if (!sl) {
      this.joinSlot('kbm');
      return;
    }
    if (sl.device !== 'kbm') return;
    const rowEl = ev.target.closest('.srow');
    if (!rowEl) return;
    const r = +rowEl.dataset.r;
    sl.row = r;
    const rows = this.slotRows(sl);
    if (rows[r] === 'ready') {
      sl.ready = !sl.ready;
      this.app.audio.ui(sl.ready ? 'uiOk' : 'uiBack');
    } else {
      const rect = rowEl.getBoundingClientRect();
      this.changeSlot(i, ev.clientX < rect.left + rect.width * 0.4 ? -1 : 1);
    }
    this.renderSlots();
  }

  updateLobby(dt) {
    const inp = this.app.input;
    const L = this.lobby;
    // tell the showroom where the player cards are, so each operator stands right above its card
    if (this.slotEls) {
      const W = window.innerWidth;
      const H = window.innerHeight;
      this.app.showroom.anchors = this.slotEls.map((e, i) => {
        const c = e.firstElementChild || e;
        const r = c.getBoundingClientRect();
        return { x: ((r.left + r.right) / 2 / W) * 2 - 1, top: 1 - (r.top / H) * 2, joined: !!L.slots[i] };
      });
    }
    const devs = ['kbm', ...inp.connectedPads().map((i) => 'pad' + i)];
    for (const dev of devs) {
      const m = inp.deviceMenu(dev, dt);
      const i = L.slots.findIndex((x) => x && x.device === dev);
      if (i < 0) {
        if (m.ok || m.start) {
          this.app.audio.init();
          this.joinSlot(dev);
        } else if (m.back) {
          this.app.audio.ui('uiBack');
          this.lobby = null;
          this.show('setup');
          return;
        }
        continue;
      }
      const sl = L.slots[i];
      const rows = this.slotRows(sl);
      if (sl.ready) {
        if (m.back || m.ok) {
          sl.ready = false;
          this.app.audio.ui('uiBack');
          this.renderSlots();
        }
        continue;
      }
      if (m.dir === 'up') {
        sl.row = (sl.row - 1 + rows.length) % rows.length;
        this.app.audio.ui('ui');
        this.renderSlots();
      } else if (m.dir === 'down') {
        sl.row = (sl.row + 1) % rows.length;
        this.app.audio.ui('ui');
        this.renderSlots();
      } else if (m.dir === 'left' || m.dir === 'right') {
        if (rows[sl.row] !== 'ready') this.changeSlot(i, m.dir === 'left' ? -1 : 1);
      }
      if (m.ok || m.start) {
        if (rows[sl.row] === 'ready' || m.start) {
          sl.ready = true;
          this.app.audio.ui('uiOk');
        } else sl.row = Math.min(rows.length - 1, sl.row + 1);
        this.renderSlots();
      } else if (m.back) {
        L.slots[i] = null;
        this.app.audio.ui('uiBack');
        this.renderSlots();
        if (!L.slots.some((x) => x)) {
          this.lobby = null;
          this.show('setup');
          return;
        }
      }
    }
    // disconnected pads leave
    for (let i = 0; i < 4; i++) {
      const sl = L.slots[i];
      if (sl && sl.device !== 'kbm' && !inp.pads[+sl.device.slice(3)]) {
        L.slots[i] = null;
        this.renderSlots();
      }
    }
    const joined = L.slots.filter((x) => x);
    const allReady = joined.length > 0 && joined.every((x) => x.ready);
    if (allReady) {
      if (L.startT < 0) L.startT = 1.2;
      L.startT -= dt;
      this.lobbyStatus.innerHTML = `<span class="scr-title" style="font-size:1.2em">START IN ${Math.max(0, Math.ceil(L.startT))}…</span>`;
      if (L.startT <= 0) {
        this.startFromLobby();
        return;
      }
    } else {
      L.startT = -1;
      const n = joined.filter((x) => x.ready).length;
      this.lobbyStatus.innerHTML = `<span style="color:var(--dim);font-weight:700;letter-spacing:.1em">${n}/${joined.length} BEREIT — weitere Controller: A drücken</span>`;
    }
  }

  renderSlots() {
    const L = this.lobby;
    const info = MODES[this.cfg.mode];
    const teams = info.teams && !info.coop;
    for (let i = 0; i < 4; i++) {
      const sl = L.slots[i];
      const e = this.slotEls[i];
      if (!sl) {
        e.className = 'slot empty';
        e.innerHTML = `<div class="slot-card"><div class="slot-p" style="--pc:${SLOT_CSS[i]}">P${i + 1}</div><div class="join">A / ENTER</div><div>zum Beitreten</div></div>`;
        this.app.showroom.setSlot(i, null);
        continue;
      }
      const ch = CHARACTERS.find((c) => c.id === sl.char);
      const skin = ch.skins[sl.skin];
      const rows = this.slotRows(sl);
      const val = {
        char: ch.name,
        skin: skin.name,
        primary: WEAPONS[sl.primary].name,
        secondary: WEAPONS[sl.secondary].name,
        team: `<span style="color:${TEAM_CSS[sl.team]}">${TEAM_NAMES[sl.team]}</span>`,
      };
      const lab = { char: 'Operator', skin: 'Skin', primary: 'Primär', secondary: 'Sekundär', team: 'Team' };
      const pc = teams ? TEAM_CSS[sl.team] : SLOT_CSS[i];
      e.className = 'slot' + (sl.ready ? ' isready' : '');
      e.innerHTML = `<div class="slot-card" style="--pc:${pc}">
        <div class="slot-head"><span class="slot-p">P${i + 1}</span><span class="slot-dev">${sl.device === 'kbm' ? ICONS.keyboard : ICONS.pad}</span></div>
        <div class="slot-name">${esc(ch.name)}</div><div class="slot-role">${esc(ch.role)}</div>
        ${kitHtml(ch, sl.device !== 'kbm', true)}
        ${rows.map((r, k) => (r === 'ready' ? `<div class="srow ready${sl.row === k ? ' focus' : ''}" data-r="${k}">${sl.ready ? 'BEREIT ✓' : 'BEREIT?'}</div>` : `<div class="srow${sl.row === k ? ' focus' : ''}" data-r="${k}"><span class="k">${lab[r]}</span><span class="v">${val[r]}</span></div>`)).join('')}
      </div>`;
      const wid = this.cfg.mode === 'gun' ? 'railgun' : sl.primary;
      this.app.showroom.setSlot(i, ch, skin, wid, teams ? TEAM_COLORS[sl.team] : null);
    }
  }

  startFromLobby() {
    const L = this.lobby;
    const players = [];
    L.slots.forEach((sl, i) => {
      if (!sl) return;
      players.push({ device: sl.device, char: sl.char, skin: sl.skin, primary: sl.primary, secondary: sl.secondary, team: sl.team, name: `Spieler ${i + 1}` });
      profile.players[i] = { char: sl.char, skin: sl.skin, primary: sl.primary, secondary: sl.secondary };
      sl.ready = false;
    });
    const cfg = { ...this.cfg, players };
    profile.lastMatch = { mode: cfg.mode, map: cfg.map, bots: cfg.bots, botDifficulty: cfg.botDifficulty, scoreLimit: cfg.scoreLimit, timeLimit: cfg.timeLimit };
    save();
    this.app.startMatch(cfg);
  }

  // ------------------------------------------------------------------------------------------

  scr_gallery() {
    this.app.showroom.layout('gallery');
    const s = div('scr gallery');
    s.style.background = 'linear-gradient(90deg, rgba(3,5,9,0.9) 0%, rgba(3,5,9,0.3) 30%, rgba(3,5,9,0) 60%, rgba(3,5,9,0.8) 100%)';
    s.appendChild(div('', '<div class="scr-title"><small>8 SPEZIALISTEN</small>OPERATOREN</div>'));
    const body = div('gal-body');
    const list = div('gal-list');
    const mid = div('');
    const infoP = div('gal-info panel');
    body.append(list, mid, infoP);
    s.appendChild(body);
    s.appendChild(this.hintBar([['↑↓', '↑↓', 'Operator'], ['←→', '←→', 'Skin'], ['Esc', 'B', 'Zurück']]));
    this.root.appendChild(s);
    const items = CHARACTERS.map((c, i) => {
      const el = div('gal-item', `<b>${esc(c.name)}</b><span>${esc(c.role)}</span>`);
      list.appendChild(el);
      return {
        el,
        ok: () => {
          this.galleryIdx = i;
          this.renderGallery();
        },
        left: () => this.cycleGallerySkin(-1),
        right: () => this.cycleGallerySkin(1),
      };
    });
    this.galInfo = infoP;
    this.setItems(items, this.galleryIdx);
    this.backFn = () => this.show('main');
    this.renderGallery();
  }

  // ------------------------------------------------------------------------------------------
  // Operator select (before a solo match)
  // ------------------------------------------------------------------------------------------

  scr_select(cfg) {
    this.app.showroom.layout('gallery');
    const pl = cfg.players[0];
    const prof = profile.players[0] || (profile.players[0] = {});
    let idx = Math.max(0, CHARACTERS.findIndex((c) => c.id === pl.char));
    let skin = this.skinUnlocked(pl.skin || 0) ? pl.skin || 0 : 0;
    const N = CHARACTERS.length;
    const mapName = cfg.map === 'random' ? 'Zufallskarte' : MAPS.find((m) => m.id === cfg.map)?.name || '';
    const s = div('scr gallery select');
    s.style.background = 'linear-gradient(90deg, rgba(3,5,9,0.92) 0%, rgba(3,5,9,0.35) 30%, rgba(3,5,9,0) 58%, rgba(3,5,9,0.85) 100%)';
    s.appendChild(div('', `<div class="scr-title"><small>${esc(MODES[cfg.mode].name.toUpperCase())} · ${esc(mapName.toUpperCase())}</small>OPERATOR WÄHLEN</div>`));
    const body = div('gal-body');
    const list = div('gal-list sel-list');
    const mid = div('');
    const right = div('sel-right');
    const info = div('gal-info panel');
    right.appendChild(info);
    body.append(list, mid, right);
    s.appendChild(body);
    const pad = this.app.input.lastDevice !== 'kbm';
    s.appendChild(this.hintBar([['↑↓', '↑↓', 'Operator'], ['←→', '←→', 'Skin'], ['Enter / Doppelklick', 'A', 'Spiel starten'], ['Esc', 'B', 'Zurück']]));
    this.root.appendChild(s);
    const start = () => {
      const c = CHARACTERS[idx];
      if (!this.skinUnlocked(skin)) skin = 0;
      // keep a custom loadout when the operator stays the same, else use the operator's weapons
      const same = pl.char === c.id;
      const prim = same && pl.primary ? pl.primary : same && prof.char === c.id && prof.primary ? prof.primary : c.primary;
      const sec = same && pl.secondary ? pl.secondary : same && prof.char === c.id && prof.secondary ? prof.secondary : c.secondary;
      Object.assign(pl, { char: c.id, skin, primary: prim, secondary: sec });
      if (prof.char !== c.id) {
        delete prof.primary;
        delete prof.secondary;
      }
      prof.char = c.id;
      prof.skin = skin;
      save();
      this.onNav = null;
      this.app.startMatch(cfg);
    };
    const render = () => {
      const c = CHARACTERS[idx];
      const unlocked = this.skinUnlocked(skin);
      this.app.showroom.setSlot(0, c, c.skins[unlocked ? skin : 0], c.primary);
      info.innerHTML = `<div class="slot-role">${esc(c.role)}</div><div class="slot-name">${esc(c.name)}</div><div style="color:#c8d0d8">${esc(c.desc)}</div>
        ${kitHtml(c, pad)}
        <div class="abil-line"><b>Ausrüstung</b><br>${esc(WEAPONS[c.primary].name)} · ${esc(WEAPONS[c.secondary].name)} · ${esc(WEAPONS[c.melee].name)}</div>
        <div class="skins">${c.skins.map((x, i) => `<span class="skin${i === skin ? ' on' : ''}${this.skinUnlocked(i) ? '' : ' locked'}" data-skin="${i}">${esc(x.name)}${this.skinUnlocked(i) ? '' : ` · Lvl ${SKIN_UNLOCKS[i]}`}</span>`).join('')}</div>
        ${unlocked ? '' : `<div style="color:var(--warn);font-weight:700">Skin ab Level ${SKIN_UNLOCKS[skin]} – im Spiel wird der Standard-Skin genutzt</div>`}`;
      list.querySelectorAll('.gal-item').forEach((e, i) => e.classList.toggle('sel', i === idx));
    };
    const pick = (i) => {
      if (i === idx) return;
      idx = i;
      skin = 0;
      const want = prof.char === CHARACTERS[i].id ? prof.skin || 0 : 0;
      if (this.skinUnlocked(want)) skin = want;
      render();
    };
    const cycleSkin = (d) => {
      skin = (skin + d + 5) % 5;
      render();
    };
    info.addEventListener('click', (e) => {
      const el = e.target.closest('[data-skin]');
      if (el) {
        skin = +el.dataset.skin;
        render();
      }
    });
    const items = CHARACTERS.map((c, i) => {
      const el = div('gal-item', `<b>${esc(c.name)}</b><span>${esc(c.role)}</span><i class="sel-ics">${c.kit.map((k) => `<span>${ICONS[k.id] || ''}</span>`).join('')}</i>`);
      list.appendChild(el);
      el.addEventListener('dblclick', start);
      // mouse: first click selects, second click on the selected operator starts
      return { el, ok: () => (idx === i ? start() : pick(i)), left: () => cycleSkin(-1), right: () => cycleSkin(1) };
    });
    const go = this.button('Spiel starten', start, 'primary sel-go');
    go.left = () => cycleSkin(-1);
    go.right = () => cycleSkin(1);
    right.appendChild(go.el);
    items.push(go);
    this.setItems(items, idx);
    // keyboard / controller: the focused operator is the selection; Enter / A starts
    this.onNav = () => {
      if (this.focus < N) pick(this.focus);
    };
    this.backFn = () => this.show('main');
    render();
  }

  cycleGallerySkin(d) {
    this.gallerySkin = (this.gallerySkin + d + 5) % 5;
    this.renderGallery();
  }

  updateGallery() {
    if (this.focus !== this.galleryIdx) {
      this.galleryIdx = this.focus;
      this.renderGallery();
    }
  }

  renderGallery() {
    const c = CHARACTERS[this.galleryIdx];
    const sk = c.skins[this.gallerySkin];
    const unlocked = this.skinUnlocked(this.gallerySkin);
    this.app.showroom.setSlot(0, c, sk, c.primary);
    this.galInfo.innerHTML = `<div class="slot-role">${esc(c.role)}</div><div class="slot-name">${esc(c.name)}</div><div style="color:#c8d0d8">${esc(c.desc)}</div>
      ${kitHtml(c, this.app.input.lastDevice !== 'kbm')}
      <div class="abil-line"><b>Ausrüstung</b><br>${esc(WEAPONS[c.primary].name)} · ${esc(WEAPONS[c.secondary].name)} · ${esc(WEAPONS[c.melee].name)}</div>
      <div class="skins">${c.skins.map((s, i) => `<span class="skin${i === this.gallerySkin ? ' on' : ''}${this.skinUnlocked(i) ? '' : ' locked'}">${esc(s.name)}${this.skinUnlocked(i) ? '' : ` · Lvl ${SKIN_UNLOCKS[i]}`}</span>`).join('')}</div>
      ${unlocked ? '' : `<div style="color:var(--warn);font-weight:700">Freischaltung ab Level ${SKIN_UNLOCKS[this.gallerySkin]}</div>`}`;
  }

  // ------------------------------------------------------------------------------------------

  scr_settings(from) {
    const s = div('scr scr-dark settings');
    s.appendChild(div('', '<div class="scr-title"><small>OPTIONEN</small>EINSTELLUNGEN</div>'));
    const body = div('set-body');
    const c1 = div('opts panel');
    const c2 = div('opts panel');
    body.append(c1, c2);
    s.appendChild(body);
    const st = settings;
    const qKeys = ['auto', ...Object.keys(QUALITY)];
    const cyc = (arr, v, d) => arr[(arr.indexOf(v) + d + arr.length) % arr.length];
    const slider = (v, min, max) => `<span class="slider"><div style="width:${(((v - min) / (max - min)) * 100).toFixed(0)}%"></div></span> ${typeof v === 'number' ? (Math.round(v * 100) / 100).toString() : v}`;
    const num = (key, min, max, step) => [() => (st[key] = Math.max(min, +(st[key] - step).toFixed(2))), () => (st[key] = Math.min(max, +(st[key] + step).toFixed(2)))];
    const onOff = (key) => [() => (st[key] = !st[key]), () => (st[key] = !st[key])];
    const items = [];
    const add = (col, label, get, lr) => {
      const it = this.optRow(label, get, lr[0], lr[1]);
      col.appendChild(it.el);
      items.push(it);
    };
    c1.appendChild(div('opt-sep', 'GRAFIK'));
    add(c1, 'Qualität', () => (st.quality === 'auto' ? `Auto (${QUALITY[this.app.autoQuality()].label})` : QUALITY[st.quality].label), [() => (st.quality = cyc(qKeys, st.quality, -1)), () => (st.quality = cyc(qKeys, st.quality, 1))]);
    add(c1, 'Render-Auflösung', () => slider(st.renderScale, 0.5, 1).replace(/ [\d.]+$/, ` ${Math.round(st.renderScale * 100)} %`), num('renderScale', 0.5, 1, 0.05));
    add(c1, 'Sichtfeld (FOV)', () => slider(st.fov, 70, 110).replace(/ [\d.]+$/, ` ${st.fov}°`), num('fov', 70, 110, 5));
    add(c1, 'Kopfbewegung', () => slider(st.bob, 0, 1.5), num('bob', 0, 1.5, 0.25));
    add(c1, 'Bildschirmwackeln', () => slider(st.shake, 0, 1.5), num('shake', 0, 1.5, 0.25));
    add(c1, '2-Spieler-Teilung', () => (st.split2 === 'h' ? 'Oben / Unten' : 'Nebeneinander'), [() => (st.split2 = st.split2 === 'h' ? 'v' : 'h'), () => (st.split2 = st.split2 === 'h' ? 'v' : 'h')]);
    add(c1, 'FPS anzeigen', () => (st.showFps ? 'An' : 'Aus'), onOff('showFps'));
    add(c1, 'Vollbild', () => (isFullscreen() ? 'An' : 'Aus'), [toggleFullscreen, toggleFullscreen]);
    c1.appendChild(div('opt-sep', 'AUDIO'));
    add(c1, 'Effekte', () => slider(st.sfx, 0, 1), num('sfx', 0, 1, 0.05));
    add(c1, 'Musik', () => slider(st.music, 0, 1), num('music', 0, 1, 0.05));
    c2.appendChild(div('opt-sep', 'MAUS'));
    add(c2, 'Maus-Empfindlichkeit', () => slider(st.mouseSens, 0.2, 3), num('mouseSens', 0.2, 3, 0.1));
    add(c2, 'Zielen-Empfindlichkeit', () => slider(st.adsSens, 0.3, 2), num('adsSens', 0.3, 2, 0.1));
    c2.appendChild(div('opt-sep', 'CONTROLLER'));
    add(c2, 'Stick-Empfindlichkeit', () => slider(st.padSens, 0.3, 2.5), num('padSens', 0.3, 2.5, 0.1));
    add(c2, 'Ziel-Unterstützung', () => (st.aimAssist ? 'An' : 'Aus'), onOff('aimAssist'));
    add(c2, 'Stärke Zielhilfe', () => slider(st.aimAssistStrength, 0.2, 1.5), num('aimAssistStrength', 0.2, 1.5, 0.1));
    c2.appendChild(div('opt-sep', 'ALLGEMEIN'));
    add(c2, 'Y-Achse invertieren', () => (st.invertY ? 'An' : 'Aus'), onOff('invertY'));
    const back = this.button('Zurück', () => this.closeSettings(from), 'small');
    back.el.style.alignSelf = 'flex-start';
    items.push(back);
    s.appendChild(back.el);
    this.root.appendChild(s);
    this.onRefresh = () => {
      this.app.applySettings();
      save();
    };
    this.setItems(items);
    this.backFn = () => this.closeSettings(from);
  }

  closeSettings(from) {
    this.onRefresh = null;
    save();
    if (from === 'pause') this.show('pause');
    else this.show('main');
  }

  scr_controls(from) {
    const s = div('scr scr-dark controls');
    s.appendChild(div('', '<div class="scr-title"><small>BELEGUNG</small>STEUERUNG</div>'));
    const k = (x) => x.split(' ').map((y) => `<span class="kbd">${y}</span>`).join('');
    const rows = [
      ['Bewegen', k('W A S D'), 'Linker Stick'],
      ['Umsehen', 'Maus', 'Rechter Stick'],
      ['Schießen', 'Linke Maustaste', k('RT')],
      ['Zielen (durchs Visier)', 'Rechte Maustaste', k('LT')],
      ['Springen', k('Leertaste'), k('A')],
      ['Ducken', k('Strg') + ' halten', k('B') + ' / ' + k('▼')],
      ['Gehen (leise, genauer)', k('Shift') + ' halten', k('L3') + ' umschalten'],
      ['Nachladen', k('R'), k('X') + ' tippen'],
      ['Aufheben / Interagieren', k('F'), k('X') + ' halten'],
      ['Nahkampf', k('V') + ' / Maustaste 4', k('R3')],
      ['Fähigkeit 1', k('Q'), k('LB')],
      ['Fähigkeit 2', k('E'), k('RB')],
      ['Fähigkeit 3', k('C') + ' / ' + k('G') + ' / Maustaste 5', k('◀')],
      ['Ultimate', k('X'), k('▲')],
      ['Waffe wechseln', 'Mausrad / ' + k('1') + k('2') + k('3'), k('Y') + ' / ' + k('▶') + ' Nahkampfwaffe'],
      ['Punktestand', k('Tab'), k('Back')],
      ['Pause', k('Esc') + ' / ' + k('P'), k('Start')],
    ];
    const t = `<table><tr><td></td><td style="text-align:right;color:var(--acc)">TASTATUR + MAUS</td></tr>${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>`;
    const t2 = `<table><tr><td></td><td style="text-align:right;color:var(--acc)">CONTROLLER</td></tr>${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[2]}</td></tr>`).join('')}</table>`;
    const grid = div('ctrl-grid panel');
    grid.style.padding = '14px';
    grid.innerHTML = `<div>${t}</div><div>${t2}</div>`;
    s.appendChild(grid);
    const back = this.button('Zurück', () => (from === 'pause' ? this.show('pause') : this.show('main')), 'small');
    back.el.style.alignSelf = 'flex-start';
    s.appendChild(back.el);
    this.root.appendChild(s);
    this.setItems([back]);
    this.backFn = back.ok;
  }

  scr_pause() {
    const s = div('scr scr-dark');
    const col = div('center-col');
    col.appendChild(div('scr-title', '<small>MATCH</small>PAUSIERT'));
    const items = [
      this.button('Fortsetzen', () => this.app.resume(), 'primary'),
      this.button('Einstellungen', () => this.show('settings', 'pause')),
      this.button('Steuerung', () => this.show('controls', 'pause')),
      this.button('Neu starten', () => this.app.restartMatch()),
      this.button('Match verlassen', () => this.app.quitToMenu()),
    ];
    for (const it of items) col.appendChild(it.el);
    s.appendChild(col);
    this.root.appendChild(s);
    this.setItems(items);
    this.backFn = () => this.app.resume();
  }

  scr_loading(cfg, mapDef) {
    const s = div('scr loading');
    const img = MAP_PREVIEWS[mapDef.id];
    if (img) s.style.background = `radial-gradient(ellipse at center, rgba(2,3,6,0.55) 0%, rgba(2,3,6,0.92) 75%), url(${img}) center/cover`;
    s.innerHTML = `<div class="ld-mode">${esc(MODES[cfg.mode].name.toUpperCase())}</div><div class="ld-map">${esc(mapDef.name.toUpperCase())}</div><div class="ld-bar"><div></div></div><div class="ld-tip">TIPP: ${esc(TIPS[Math.floor(Math.random() * TIPS.length)])}</div>`;
    this.root.appendChild(s);
  }

  scr_results(game, res) {
    const s = div('scr scr-dark results');
    s.style.background = 'rgba(3,5,9,0.72)';
    s.appendChild(div('res-banner', `<div class="sub">${esc(res.sub)}</div><div class="big ${res.win ? 'win' : 'lose'}">${esc(res.title)}</div>`));
    const board = div('res-board panel');
    board.innerHTML = this.app.hud.boardHtml(game.locals[0] ? game.locals[0].actor : null);
    s.appendChild(board);
    s.appendChild(div('res-xp', `<span>+<b>${res.xp}</b> XP</span><span>Level <b>${res.level}</b></span>${res.unlock ? `<span style="color:var(--warn)">Neu freigeschaltet: <b>${esc(res.unlock)}</b></span>` : ''}`));
    const btns = div('res-btns');
    const solo = game.locals.length === 1;
    const items = [
      this.button('Revanche', () => this.app.restartMatch(), 'primary'),
      solo ? this.button('Operator wechseln', () => this.app.quitToMenu('select')) : this.button('Lobby', () => this.app.quitToMenu('lobby')),
      this.button('Hauptmenü', () => this.app.quitToMenu()),
    ];
    items.forEach((it) => {
      it.row = true;
      btns.appendChild(it.el);
    });
    s.appendChild(btns);
    this.root.appendChild(s);
    this.setItems(items);
  }
}
