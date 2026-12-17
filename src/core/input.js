// Input: keyboard+mouse (pointer lock) and up to 4 gamepads (standard mapping).
// Produces per-player command objects and aggregated menu navigation events.
import { emptyCommand } from '../game/actor.js';

const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
export { PAD };

export class InputManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.mouseButtons = new Set();
    this.mousePressed = new Set();
    this.wheel = 0;
    this.locked = false;
    this.pads = [null, null, null, null];
    this.prevPadButtons = [[], [], [], []];
    this.padState = [{}, {}, {}, {}];
    this.navRepeat = { dir: null, t: 0 };
    this.lastDevice = 'kbm';
    window.addEventListener('keydown', (e) => {
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && this.captureKeys) e.preventDefault();
      if (e.code === 'Tab') e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      this.lastDevice = 'kbm';
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseButtons.clear();
    });
    window.addEventListener('mousemove', (e) => {
      if (this.locked) {
        // guard against browser spikes
        if (Math.abs(e.movementX) < 400) this.mouseDX += e.movementX;
        if (Math.abs(e.movementY) < 400) this.mouseDY += e.movementY;
      }
    });
    window.addEventListener('mousedown', (e) => {
      if (!this.mouseButtons.has(e.button)) this.mousePressed.add(e.button);
      this.mouseButtons.add(e.button);
      this.lastDevice = 'kbm';
    });
    window.addEventListener('mouseup', (e) => this.mouseButtons.delete(e.button));
    window.addEventListener('wheel', (e) => {
      this.wheel += Math.sign(e.deltaY);
    }, { passive: true });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      this.onLockChange?.(this.locked);
    });
  }

  requestLock() {
    if (!this.locked && this.canvas.requestPointerLock) {
      const plain = () => {
        try {
          const q = this.canvas.requestPointerLock();
          if (q && q.catch) q.catch(() => {});
        } catch (e) {
          /* needs a user gesture */
        }
      };
      try {
        const p = this.canvas.requestPointerLock({ unadjustedMovement: true });
        if (p && p.catch) p.catch((e) => (e && e.name === 'NotSupportedError' ? plain() : null));
      } catch (e) {
        plain();
      }
    }
  }

  exitLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  poll() {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    for (let i = 0; i < 4; i++) {
      const gp = list[i];
      if (gp && gp.connected) {
        this.pads[i] = gp;
        const any = gp.buttons.some((b) => b.pressed) || gp.axes.some((a) => Math.abs(a) > 0.5);
        if (any) this.lastDevice = 'pad' + i;
      } else this.pads[i] = null;
    }
  }

  endFrame() {
    this.pressed.clear();
    this.mousePressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    for (let i = 0; i < 4; i++) {
      const gp = this.pads[i];
      this.prevPadButtons[i] = gp ? gp.buttons.map((b) => b.pressed) : [];
    }
  }

  padDown(i, b) {
    const gp = this.pads[i];
    return !!(gp && gp.buttons[b] && gp.buttons[b].pressed);
  }

  padPressed(i, b) {
    return this.padDown(i, b) && !this.prevPadButtons[i][b];
  }

  padValue(i, b) {
    const gp = this.pads[i];
    return gp && gp.buttons[b] ? gp.buttons[b].value : 0;
  }

  connectedPads() {
    const r = [];
    for (let i = 0; i < 4; i++) if (this.pads[i]) r.push(i);
    return r;
  }

  key(c) {
    return this.keys.has(c);
  }

  keyPressed(c) {
    return this.pressed.has(c);
  }

  /** Build a gameplay command for a device. st = per-player persistent input state, s = settings. */
  command(device, st, s, dt, adsAmount = 0, zoom = 1) {
    const c = emptyCommand();
    if (device === 'kbm') {
      c.moveY = (this.key('KeyW') || this.key('ArrowUp') ? 1 : 0) - (this.key('KeyS') || this.key('ArrowDown') ? 1 : 0);
      c.moveX = (this.key('KeyD') || this.key('ArrowRight') ? 1 : 0) - (this.key('KeyA') || this.key('ArrowLeft') ? 1 : 0);
      const sens = 0.0022 * (s.mouseSens ?? 1) * (adsAmount > 0.5 ? zoom * (s.adsSens ?? 1) : 1);
      c.lookX = -this.mouseDX * sens;
      c.lookY = -this.mouseDY * sens * (s.invertY ? -1 : 1);
      c.fire = this.mouseButtons.has(0);
      c.firePressed = this.mousePressed.has(0);
      c.aim = this.mouseButtons.has(2);
      c.jump = this.key('Space');
      c.jumpPressed = this.keyPressed('Space');
      c.sprint = this.key('ShiftLeft') || this.key('ShiftRight');
      if (this.keyPressed('KeyC')) st.crouchToggle = !st.crouchToggle;
      const ctrl = this.key('ControlLeft') || this.key('ControlRight');
      if (ctrl) st.crouchToggle = false;
      c.crouch = ctrl || st.crouchToggle;
      c.crouchPressed = this.keyPressed('ControlLeft') || this.keyPressed('ControlRight') || this.keyPressed('KeyC');
      if (c.sprint && st.crouchToggle && c.crouchPressed === false && c.moveY > 0) st.crouchToggle = false;
      c.reload = this.keyPressed('KeyR');
      c.melee = this.keyPressed('KeyV') || this.keyPressed('KeyF') || this.mousePressed.has(3);
      c.grenade = this.keyPressed('KeyG') || this.mousePressed.has(4);
      c.ability = this.keyPressed('KeyQ');
      c.interact = this.key('KeyE');
      c.interactPressed = this.keyPressed('KeyE');
      if (this.keyPressed('Digit1')) c.slot = 0;
      if (this.keyPressed('Digit2')) c.slot = 1;
      if (this.keyPressed('Digit3')) c.slot = 2;
      if (this.wheel !== 0) c.nextWeapon = true;
      c.scoreboard = this.key('Tab');
      c.pause = this.keyPressed('Escape') || this.keyPressed('KeyP');
      return c;
    }
    const i = +device.slice(3);
    const gp = this.pads[i];
    if (!gp) return c;
    const dz = s.deadzone ?? 0.12;
    const stick = (x, y) => {
      const m = Math.hypot(x, y);
      if (m < dz) return [0, 0, 0];
      const n = Math.min(1, (m - dz) / (1 - dz));
      return [(x / m) * n, (y / m) * n, n];
    };
    const [lx, ly] = stick(gp.axes[0] || 0, gp.axes[1] || 0);
    c.moveX = lx;
    c.moveY = -ly;
    let [rx, ry, rm] = stick(gp.axes[2] || 0, gp.axes[3] || 0);
    // response curve + acceleration at full tilt
    const curve = Math.pow(rm, 2.0);
    const scale = rm > 0 ? curve / rm : 0;
    rx *= scale;
    ry *= scale;
    if (rm > 0.93) st.turnBoost = Math.min(1, (st.turnBoost || 0) + dt * 2.5);
    else st.turnBoost = Math.max(0, (st.turnBoost || 0) - dt * 6);
    const boost = 1 + (st.turnBoost || 0) * 0.7;
    const rate = 3.4 * (s.padSens ?? 1) * boost * (adsAmount > 0.5 ? zoom * 0.75 * (s.adsSens ?? 1) : 1);
    c.lookX = -rx * rate * dt;
    c.lookY = -ry * rate * 0.7 * dt * (s.invertY ? -1 : 1);
    c.padLook = rm;
    c.fire = this.padValue(i, PAD.RT) > 0.35;
    st.fireWas = st.fireWas || false;
    c.firePressed = c.fire && !st.fireWas;
    st.fireWas = c.fire;
    c.aim = this.padValue(i, PAD.LT) > 0.35;
    c.jump = this.padDown(i, PAD.A);
    c.jumpPressed = this.padPressed(i, PAD.A);
    if (this.padPressed(i, PAD.L3)) st.sprintToggle = !st.sprintToggle;
    if (c.moveY < 0.3) st.sprintToggle = false;
    c.sprint = !!st.sprintToggle;
    if (this.padPressed(i, PAD.B)) {
      if (st.sprintToggle) {
        c.crouchPressed = true;
        st.crouchToggle = false;
        st.slideHold = 0.25;
      } else {
        st.crouchToggle = !st.crouchToggle;
        c.crouchPressed = true;
      }
    }
    if (st.slideHold > 0) {
      st.slideHold -= dt;
      c.crouch = true;
    } else c.crouch = !!st.crouchToggle || this.padDown(i, PAD.DOWN);
    if (c.jumpPressed) st.crouchToggle = false;
    // X: tap = reload, hold = interact
    if (this.padDown(i, PAD.X)) {
      st.xHeld = (st.xHeld || 0) + dt;
      c.interact = st.xHeld > 0.25;
    } else {
      if (st.xHeld > 0 && st.xHeld <= 0.25) c.reload = true;
      st.xHeld = 0;
    }
    c.interactPressed = this.padPressed(i, PAD.X);
    c.nextWeapon = this.padPressed(i, PAD.Y);
    c.melee = this.padPressed(i, PAD.R3);
    c.grenade = this.padPressed(i, PAD.LB);
    c.ability = this.padPressed(i, PAD.RB);
    c.scoreboard = this.padDown(i, PAD.BACK);
    c.pause = this.padPressed(i, PAD.START);
    if (this.padPressed(i, PAD.UP)) c.slot = 0;
    if (this.padPressed(i, PAD.LEFT)) c.slot = 1;
    if (this.padPressed(i, PAD.RIGHT)) c.slot = 2;
    return c;
  }

  /** Aggregated menu navigation. Returns { dir: 'up'|'down'|'left'|'right'|null, ok, back, device, start, tabL, tabR } */
  menu(dt) {
    const r = { dir: null, ok: false, back: false, device: null, start: false, tabL: false, tabR: false, x: false, y: false };
    const kp = (c) => this.keyPressed(c);
    if (kp('ArrowUp') || kp('KeyW')) r.dir = 'up';
    else if (kp('ArrowDown') || kp('KeyS')) r.dir = 'down';
    else if (kp('ArrowLeft') || kp('KeyA')) r.dir = 'left';
    else if (kp('ArrowRight') || kp('KeyD')) r.dir = 'right';
    if (kp('Enter') || kp('Space')) {
      r.ok = true;
      r.device = 'kbm';
    }
    if (kp('Escape') || kp('Backspace')) {
      r.back = true;
      r.device = 'kbm';
    }
    if (kp('KeyQ')) r.tabL = true;
    if (kp('KeyE')) r.tabR = true;
    if (r.dir) r.device = 'kbm';
    for (let i = 0; i < 4; i++) {
      const gp = this.pads[i];
      if (!gp) continue;
      const dev = 'pad' + i;
      let held = null;
      const ax = gp.axes[0] || 0;
      const ay = gp.axes[1] || 0;
      if (this.padDown(i, PAD.UP) || ay < -0.6) held = 'up';
      else if (this.padDown(i, PAD.DOWN) || ay > 0.6) held = 'down';
      else if (this.padDown(i, PAD.LEFT) || ax < -0.6) held = 'left';
      else if (this.padDown(i, PAD.RIGHT) || ax > 0.6) held = 'right';
      const nr = this.navRepeat[dev] || (this.navRepeat[dev] = { dir: null, t: 0 });
      if (held) {
        if (nr.dir !== held) {
          nr.dir = held;
          nr.t = 0.38;
          r.dir = held;
          r.device = dev;
        } else {
          nr.t -= dt;
          if (nr.t <= 0) {
            nr.t = 0.11;
            r.dir = held;
            r.device = dev;
          }
        }
      } else nr.dir = null;
      if (this.padPressed(i, PAD.A)) {
        r.ok = true;
        r.device = dev;
      }
      if (this.padPressed(i, PAD.B)) {
        r.back = true;
        r.device = dev;
      }
      if (this.padPressed(i, PAD.START)) {
        r.start = true;
        r.device = dev;
      }
      if (this.padPressed(i, PAD.LB)) {
        r.tabL = true;
        r.device = dev;
      }
      if (this.padPressed(i, PAD.RB)) {
        r.tabR = true;
        r.device = dev;
      }
      if (this.padPressed(i, PAD.X)) {
        r.x = true;
        r.device = dev;
      }
      if (this.padPressed(i, PAD.Y)) {
        r.y = true;
        r.device = dev;
      }
    }
    return r;
  }

  /** Per-device menu events (for lobby where each player controls own slot). */
  deviceMenu(dev, dt) {
    const r = { dir: null, ok: false, back: false, start: false, x: false, y: false, lb: false, rb: false };
    if (dev === 'kbm') {
      const kp = (c) => this.keyPressed(c);
      if (kp('KeyW') || kp('ArrowUp')) r.dir = 'up';
      else if (kp('KeyS') || kp('ArrowDown')) r.dir = 'down';
      else if (kp('KeyA') || kp('ArrowLeft')) r.dir = 'left';
      else if (kp('KeyD') || kp('ArrowRight')) r.dir = 'right';
      r.ok = kp('Enter') || kp('Space');
      r.back = kp('Escape') || kp('Backspace');
      return r;
    }
    const i = +dev.slice(3);
    const gp = this.pads[i];
    if (!gp) return r;
    let held = null;
    const ax = gp.axes[0] || 0;
    const ay = gp.axes[1] || 0;
    if (this.padDown(i, PAD.UP) || ay < -0.6) held = 'up';
    else if (this.padDown(i, PAD.DOWN) || ay > 0.6) held = 'down';
    else if (this.padDown(i, PAD.LEFT) || ax < -0.6) held = 'left';
    else if (this.padDown(i, PAD.RIGHT) || ax > 0.6) held = 'right';
    const key = 'dm' + dev;
    const nr = this.navRepeat[key] || (this.navRepeat[key] = { dir: null, t: 0 });
    if (held) {
      if (nr.dir !== held) {
        nr.dir = held;
        nr.t = 0.38;
        r.dir = held;
      } else {
        nr.t -= dt;
        if (nr.t <= 0) {
          nr.t = 0.12;
          r.dir = held;
        }
      }
    } else nr.dir = null;
    r.ok = this.padPressed(i, PAD.A);
    r.back = this.padPressed(i, PAD.B);
    r.start = this.padPressed(i, PAD.START);
    r.x = this.padPressed(i, PAD.X);
    r.y = this.padPressed(i, PAD.Y);
    r.lb = this.padPressed(i, PAD.LB);
    r.rb = this.padPressed(i, PAD.RB);
    return r;
  }
}
