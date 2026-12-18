import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import '@fontsource/rajdhani/latin-700.css';
import '@fontsource/orbitron/latin-700.css';
import '@fontsource/orbitron/latin-900.css';
import './ui/style.css';
import { Renderer, QUALITY } from './render/renderer.js';
import { InputManager } from './core/input.js';
import { audio } from './core/audio.js';
import { Hud } from './ui/hud.js';
import { Menu } from './ui/menu.js';
import { Showroom } from './ui/showroom.js';
import { Game } from './game/game.js';
import { setCharacterDetail } from './game/charModel.js';
import { preloadPhotoTextures, setPhotoAnisotropy } from './core/photoTextures.js';
import { MAPS, mapById } from './world/maps/index.js';
import { MODES } from './game/modes.js';
import { settings, profile, save, levelFromXp } from './core/settings.js';
import { CHARACTERS, SKIN_UNLOCKS } from './game/characters.js';

class App {
  constructor() {
    this.canvas = document.getElementById('game');
    this.renderer = new Renderer(this.canvas);
    preloadPhotoTextures(); // decode in the background while the menu is up
    this.input = new InputManager(this.canvas);
    this.audio = audio;
    this.settings = settings;
    this.hud = new Hud(document.getElementById('hud-root'));
    this.menu = new Menu(this, document.getElementById('ui-root'));
    this.state = 'menu';
    this.game = null;
    this.lastCfg = null;
    this.fpsEl = document.createElement('div');
    this.fpsEl.id = 'fps';
    document.body.appendChild(this.fpsEl);
    this.fps = 60;
    this.resetPerf();
    this.dynScale = 1;
    this.applySettings();
    this.showroom = new Showroom(this.renderer);
    this.lockEl = null;
    this.renderer.onLayout = () => this.hud.layout();

    const unlockAudio = () => {
      audio.init();
      if (!audio.music && audio.ready) audio.startMusic(this.state === 'game' ? 'battle' : 'menu');
    };
    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', unlockAudio);
    this.input.onLockChange = (locked) => {
      if (!locked && this.state === 'game' && this.hasKbmPlayer() && !this.game.ended) this.pause(0);
    };
    window.addEventListener('blur', () => {
      if (this.state === 'game' && !this.game.ended) this.pause(0);
    });
    window.addEventListener('gamepadconnected', (e) => this.toast(`Controller ${e.gamepad.index + 1} verbunden`));
    window.addEventListener('gamepaddisconnected', (e) => this.toast(`Controller ${e.gamepad.index + 1} getrennt`));

    this.showMenu();
    this.last = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  toast(text) {
    const d = document.createElement('div');
    d.className = 'toast-pad';
    d.textContent = text;
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 3000);
  }

  autoQuality() {
    if (this._autoQ) return this._autoQ;
    let q = 'high';
    try {
      const gl = this.renderer.r.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const name = (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || '';
      const n = name.toLowerCase();
      const mobile = /android|iphone|ipad|mobile/i.test(navigator.userAgent);
      if (/swiftshader|llvmpipe|software|basic render/.test(n)) q = 'low';
      // integrated / entry-level laptop GPUs
      else if (mobile || /intel|mali|adreno|powervr|apple gpu|geforce mx|radeon\(tm\) graphics|radeon graphics|radeon vega|radeon\(tm\) r\d|radeon \d{3}m/.test(n)) q = 'medium';
      else if (/rtx|radeon rx [67]|rx 7|rx 9|arc a7/.test(n)) q = 'ultra';
    } catch (e) {
      /* ignore */
    }
    this._autoQ = q;
    return q;
  }

  /** Lighter character meshes on low quality, or with 3-4 split views on mid-range GPUs. */
  characterDetail(nPlayers) {
    const s = settings;
    let q = s.quality === 'auto' ? this.autoQuality() : s.quality;
    if (s.quality === 'auto' && nPlayers >= 3) q = q === 'ultra' ? 'high' : q === 'high' ? 'medium' : q;
    return q === 'low' || (nPlayers >= 3 && q === 'medium') ? 'low' : 'high';
  }

  applySettings() {
    const s = settings;
    let q = s.quality === 'auto' ? this.autoQuality() : s.quality;
    const n = this.game ? this.game.locals.length : 1;
    if (s.quality === 'auto' && n >= 3) q = q === 'ultra' ? 'high' : q === 'high' ? 'medium' : q;
    if (this.renderer.qualityName !== q) this.renderer.setQuality(q);
    const maxAniso = this.renderer.r.capabilities.getMaxAnisotropy();
    setPhotoAnisotropy(Math.min(maxAniso, { low: 2, medium: 4, high: 8, ultra: 16 }[q] || 4));
    this.renderer.split2 = s.split2;
    this.renderer.renderScale = s.renderScale * this.dynScale;
    this.renderer.resize();
    audio.setVolumes(s.sfx, s.music);
    this.fpsEl.style.display = s.showFps ? 'block' : 'none';
    if (this.game) {
      for (const lp of this.game.locals) lp.settings = s;
    }
  }

  hasKbmPlayer() {
    return !!this.game && this.game.locals.some((lp) => lp.device === 'kbm');
  }

  // ------------------------------------------------------------------------------------------

  showMenu(screen = 'main') {
    this.state = 'menu';
    this.renderer.scene = this.showroom.scene;
    this.renderer.setViews([{ camera: this.showroom.camera }]);
    this.renderer.r.toneMappingExposure = 1.0;
    this.renderer.setBloom({ strength: 0.7, radius: 0.5, threshold: 0.85 });
    this.hud.clear();
    this.menu.show(screen);
    if (audio.ready) audio.startMusic('menu');
  }

  quickPlay() {
    const dev = this.input.lastDevice;
    const p = profile.players[0] || {};
    const ch = CHARACTERS.find((c) => c.id === p.char) || CHARACTERS[0];
    const cfg = {
      mode: 'tdm',
      map: 'random',
      bots: 7,
      botDifficulty: profile.lastMatch?.botDifficulty || 'normal',
      scoreLimit: 40,
      timeLimit: 600,
      players: [{ device: dev, char: ch.id, skin: p.skin || 0, primary: p.primary || ch.primary, secondary: p.secondary || ch.secondary, team: 0, name: 'Spieler 1' }],
    };
    // pick the operator first
    this.menu.show('select', cfg);
  }

  startMatch(cfg) {
    this.lastCfg = cfg;
    const mapId = cfg.map === 'random' ? MAPS[Math.floor(Math.random() * MAPS.length)].id : cfg.map;
    const mapDef = mapById(mapId);
    this.state = 'loading';
    this.menu.show('loading', cfg, mapDef);
    this.disposeGame();
    // let the loading screen paint before the heavy build; photo textures must be decoded first
    const texReady = Promise.race([preloadPhotoTextures(), new Promise((r) => setTimeout(r, 6000))]);
    setTimeout(async () => {
      await texReady;
      const gcfg = { ...cfg, map: mapId, timeLimit: MODES[cfg.mode].coop ? 0 : cfg.timeLimit };
      setCharacterDetail(this.characterDetail(cfg.players.length));
      const g = new Game(this, gcfg);
      this.game = g;
      this.applySettings();
      g.load();
      for (const lp of g.locals) lp.settings = settings;
      this.renderer.onLayout = () => this.hud.layout();
      this.renderer.layoutViews();
      this.menu.hide();
      this.state = 'game';
      this.resetPerf();
      if (audio.ready) audio.startMusic('battle');
      if (this.hasKbmPlayer()) this.input.requestLock();
    }, 60);
  }

  disposeGame() {
    if (this.game) {
      this.game.dispose();
      this.game = null;
    }
    this.hud.clear();
  }

  pause(idx = 0) {
    if (this.state !== 'game') return;
    this.state = 'paused';
    this.pausedBy = idx;
    this.input.exitLock();
    this.menu.show('pause');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.menu.hide();
    this.state = 'game';
    if (this.hasKbmPlayer()) this.input.requestLock();
  }

  restartMatch() {
    if (this.lastCfg) this.startMatch(this.lastCfg);
  }

  quitToMenu(screen = 'main') {
    this.input.exitLock();
    this.disposeGame();
    if (screen === 'select' && this.lastCfg) {
      this.showMenu('main');
      this.menu.show('select', this.lastCfg);
      return;
    }
    this.showMenu(screen === 'lobby' ? 'lobby' : 'main');
  }

  showResults(game) {
    if (this.state === 'results') return;
    this.state = 'results';
    this.input.exitLock();
    const w = game.winner || {};
    const humans = game.locals.map((lp) => lp.actor);
    const p1 = humans[0];
    let title = 'MATCH VORBEI';
    let sub = '';
    let win = false;
    const info = MODES[game.cfg.mode];
    if (info.coop) {
      win = !!w.coopWon;
      title = win ? 'ÜBERLEBT' : 'GEFALLEN';
      sub = `Welle ${w.wave || game.mode.wave} erreicht · ${game.mode.score} Punkte`;
    } else if (w.draw) {
      title = 'UNENTSCHIEDEN';
    } else if (w.team !== undefined) {
      const humanTeams = new Set(humans.map((h) => h.team));
      if (humanTeams.size === 1) {
        win = humans[0].team === w.team;
        title = win ? 'SIEG' : 'NIEDERLAGE';
        sub = `Team ${w.team === 0 ? 'Blau' : 'Rot'} gewinnt ${game.mode.teamScore[w.team]} : ${game.mode.teamScore[1 - w.team]}`;
      } else {
        win = true;
        title = `TEAM ${w.team === 0 ? 'BLAU' : 'ROT'} GEWINNT`;
        sub = `${game.mode.teamScore[w.team]} : ${game.mode.teamScore[1 - w.team]}`;
      }
    } else if (w.actor) {
      win = humans.includes(w.actor);
      title = win && humans.length === 1 ? 'SIEG' : `${w.actor.name.toUpperCase()} GEWINNT`;
      sub = win && humans.length === 1 ? 'Erster Platz' : '';
    }
    // XP
    const before = levelFromXp(profile.xp).level;
    const avgScore = humans.reduce((s, h) => s + h.score, 0) / Math.max(1, humans.length);
    const xp = Math.round(150 + avgScore * 0.6 + (win ? 300 : 0));
    profile.xp += xp;
    profile.matches++;
    if (win) profile.wins++;
    profile.kills += humans.reduce((s, h) => s + h.kills, 0);
    const after = levelFromXp(profile.xp).level;
    let unlock = '';
    if (after > before) {
      for (const [idx, lvl] of Object.entries(SKIN_UNLOCKS)) if (lvl > before && lvl <= after) unlock = `Skin „${CHARACTERS[0].skins[idx].name}“ für alle Operatoren`;
    }
    save();
    audio.play(win ? 'capture' : 'lost', null, { vol: 0.8 });
    this.menu.show('results', game, { title, sub, win, xp, level: after, unlock });
  }

  // ------------------------------------------------------------------------------------------

  updateLockOverlay() {
    const need = this.state === 'game' && this.hasKbmPlayer() && !this.input.locked && !this.game.ended;
    if (need && !this.lockEl) {
      this.lockEl = document.createElement('div');
      this.lockEl.className = 'click-lock';
      this.lockEl.innerHTML = '<span>KLICKEN ZUM SPIELEN</span>';
      this.lockEl.addEventListener('click', () => {
        audio.init();
        this.input.requestLock();
      });
      document.getElementById('ui-root').appendChild(this.lockEl);
      document.getElementById('ui-root').style.display = 'block';
    } else if (!need && this.lockEl) {
      this.lockEl.remove();
      this.lockEl = null;
    }
  }

  resetPerf() {
    // warm: ignore the first seconds of a match (shader compiles, texture uploads)
    this.perf = { acc: 0, frames: 0, slow: 0, warm: 3, good: 0, block: 0, failAt: 9, fails: 0 };
  }

  adaptResolution(dt) {
    // dynamic resolution: keep >= ~55 FPS on weaker GPUs, scale back up when there is headroom.
    // Frames slower than 20 ms count as slow; a resolution step that turned out too slow is not
    // retried for a while (with growing back-off) so the scale does not oscillate.
    const p = this.perf;
    if (p.warm > 0) {
      p.warm -= dt;
      return;
    }
    p.block = Math.max(0, p.block - dt);
    p.acc += dt;
    p.frames++;
    if (dt > 1 / 50) p.slow++;
    if (p.acc < 2) return;
    const slowRatio = p.slow / p.frames;
    const avg = p.acc / p.frames;
    p.acc = 0;
    p.frames = 0;
    p.slow = 0;
    const MIN = 0.55;
    let next = this.dynScale;
    if (slowRatio > 0.2 && this.dynScale > MIN) {
      p.failAt = this.dynScale;
      p.fails++;
      p.block = Math.min(120, 15 * 2 ** (p.fails - 1));
      next = Math.max(MIN, this.dynScale - (slowRatio > 0.6 ? 0.15 : 0.1));
      p.good = 0;
    } else if (slowRatio < 0.03 && avg < 1 / 56 && this.dynScale < 1) {
      p.good++;
      const step = Math.min(1, this.dynScale + 0.05);
      if (p.good >= 2 && (p.block <= 0 || step < p.failAt - 0.01)) {
        next = step;
        p.good = 0;
      }
    } else p.good = 0;
    if (Math.abs(next - this.dynScale) > 1e-3) {
      this.dynScale = +next.toFixed(2);
      this.renderer.renderScale = settings.renderScale * this.dynScale;
      this.renderer.resize();
      p.warm = 0.5; // the resize itself causes a hitch
    }
  }

  /** Debug/test helper: advance the running match without rendering. */
  simulate(sec, step = 1 / 30) {
    if (!this.game) return;
    const n = Math.round(sec / step);
    for (let i = 0; i < n; i++) {
      this.input.poll();
      this.game.update(step);
      this.input.endFrame();
      if (this.state !== 'game') break;
    }
  }

  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.fps += (1 / Math.max(dt, 1e-4) - this.fps) * 0.05;
    if (settings.showFps) this.fpsEl.textContent = `${Math.round(this.fps)} FPS · ${QUALITY[this.renderer.qualityName].label} · ${Math.round(this.renderer.pixelRatio() * 100)}%`;
    const input = this.input;
    input.poll();
    input.captureKeys = this.state === 'game';
    if (this.state === 'menu') {
      this.menu.update(dt);
      this.showroom.update(dt, window.innerWidth / window.innerHeight);
    } else if (this.state === 'game') {
      this.game.update(dt);
      this.adaptResolution(dt);
    } else if (this.state === 'paused' || this.state === 'results') {
      this.menu.update(dt);
      if (this.state === 'results' && this.game) {
        // keep the frozen world alive in the background
        this.game.env.update(this.game.time);
      }
    }
    this.updateLockOverlay();
    if (this.state !== 'loading') this.renderer.render(dt);
    input.endFrame();
    if (!window.__ready && (this.state === 'menu' || this.state === 'game')) {
      this.readyFrames = (this.readyFrames || 0) + 1;
      if (this.readyFrames > 3) window.__ready = true;
    }
  }
}

window.app = new App();

// Debug hooks for automated tests: ?test=mode&map=..&bots=..
const params = new URLSearchParams(location.search);
if (params.get('test')) {
  const app = window.app;
  const n = +(params.get('players') || 1);
  const players = [];
  for (let i = 0; i < n; i++) players.push({ device: i === 0 ? 'kbm' : 'pad' + i, char: (i === 0 && params.get('char')) || CHARACTERS[(i * 3) % 8].id, skin: 0, team: i % 2, name: `Spieler ${i + 1}` });
  if (params.get('q')) settings.quality = params.get('q');
  app.startMatch({ mode: params.get('test'), map: params.get('map') || 'neon', bots: +(params.get('bots') ?? 5), botDifficulty: 'normal', scoreLimit: null, timeLimit: 600, players, skipCountdown: params.has('skip') });
}
