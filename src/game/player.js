// Local (human) player: first-person camera, viewmodel (arms + weapon with procedural animation),
// controller aim assist, death camera and the feedback state the HUD reads.
import * as THREE from 'three';
import { buildWeaponModel } from './weaponModels.js';
import { radialTexture } from '../core/textures.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');

let flashTex = null;
function getFlashTex() {
  if (!flashTex) flashTex = radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 64);
  return flashTex;
}

let starTex = null;
function getStarTex() {
  if (starTex) return starTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.translate(64, 64);
  for (let i = 0; i < 6; i++) {
    g.rotate(Math.PI / 3 + (Math.random() - 0.5) * 0.3);
    const gr = g.createLinearGradient(0, 0, 60, 0);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(0, -7);
    g.lineTo(58 - Math.random() * 18, 0);
    g.lineTo(0, 7);
    g.fill();
  }
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, 30);
  rg.addColorStop(0, 'rgba(255,255,255,1)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg;
  g.fillRect(-64, -64, 128, 128);
  starTex = new THREE.CanvasTexture(c);
  starTex.colorSpace = THREE.SRGBColorSpace;
  return starTex;
}

/** Critically-damped-ish spring for viewmodel offsets. */
class Spring {
  constructor(k = 120, d = 14) {
    this.k = k;
    this.d = d;
    this.x = new THREE.Vector3();
    this.v = new THREE.Vector3();
  }

  update(dt, target = _v.set(0, 0, 0)) {
    const steps = Math.ceil(dt / 0.008);
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const ax = (target.x - this.x.x) * this.k - this.v.x * this.d;
      const ay = (target.y - this.x.y) * this.k - this.v.y * this.d;
      const az = (target.z - this.x.z) * this.k - this.v.z * this.d;
      this.v.x += ax * h;
      this.v.y += ay * h;
      this.v.z += az * h;
      this.x.addScaledVector(this.v, h);
    }
    return this.x;
  }
}

function buildArm(mats, left) {
  const g = new THREE.Group();
  const glove = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.085, 0.11), mats.dark);
  glove.position.set(left ? 0.005 : -0.005, -0.01, 0.02);
  const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 0.06), mats.dark);
  fingers.position.set(0, 0.03, -0.03);
  const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.03, 0.06), mats.dark);
  thumb.position.set(left ? 0.04 : -0.04, 0.02, -0.005);
  const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.34, 10), mats.suit);
  fore.rotation.x = Math.PI / 2;
  fore.position.set(0, -0.005, 0.24);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.05, 0.2), mats.armor);
  plate.position.set(left ? 0.01 : -0.01, 0.035, 0.22);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.087, 0.006, 0.16), mats.dark);
  strip.position.set(left ? 0.01 : -0.01, 0.062, 0.22);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.04, 10), mats.dark);
  cuff.rotation.x = Math.PI / 2;
  cuff.position.set(0, -0.005, 0.08);
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.3, 10), mats.suit);
  upper.rotation.x = Math.PI / 2;
  upper.position.set(0, -0.02, 0.52);
  g.add(glove, fingers, thumb, fore, plate, strip, cuff, upper);
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = false;
    }
  });
  return g;
}

export class LocalPlayer {
  constructor(game, actor, index, device, settings) {
    this.game = game;
    this.actor = actor;
    this.index = index;
    this.device = device;
    this.settings = settings;
    this.st = {};
    this.cmd = null;
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.04, 900);
    this.camera.layers.enable(0);
    for (let j = 0; j < 4; j++) if (j !== index) this.camera.layers.enable(10 + j);
    this.camera.layers.disable(10 + index);
    game.scene.add(this.camera);

    // --- viewmodel scene (camera-relative, rendered after clearing depth)
    const vs = new THREE.Scene();
    vs.environment = game.scene.environment;
    vs.environmentIntensity = Math.min(1.0, Math.max(0.6, (game.mapDef.theme.envIntensity ?? 1) * 0.9));
    const hemiSrc = game.env.hemi;
    this.vmHemi = new THREE.HemisphereLight(hemiSrc.color.clone().lerp(new THREE.Color(0xffffff), 0.55), hemiSrc.groundColor.clone().lerp(new THREE.Color(0x404040), 0.5), Math.max(0.9, hemiSrc.intensity * 1.2));
    const sunSrc = game.env.sun;
    this.vmSun = new THREE.DirectionalLight(sunSrc.color, sunSrc.intensity);
    this.sunDir = sunSrc.position.clone().sub(sunSrc.target.position).normalize();
    this.vmSun.position.copy(this.sunDir).multiplyScalar(5);
    this.vmSunBase = sunSrc.intensity;
    this.sunVis = 1;
    this.vmFlashLight = new THREE.PointLight(0xffb060, 0, 3, 2);
    this.vmCamera = new THREE.PerspectiveCamera(50, 1, 0.01, 20);
    vs.add(this.vmHemi, this.vmSun, this.vmSun.target, this.vmCamera);
    this.vmScene = vs;
    this.vmRoot = new THREE.Group(); // camera-space
    this.vmCamera.add(this.vmRoot);
    // camera-relative key light so the weapon always reads well, even at night
    this.vmKey = new THREE.DirectionalLight(0xfff2e0, 0.85);
    this.vmKey.position.set(1.2, 1.6, 0.6);
    this.vmKey.target.position.set(0, -0.3, -1);
    this.vmCamera.add(this.vmKey, this.vmKey.target);
    this.vmRim = new THREE.DirectionalLight(0xd0dcf0, 0.32);
    this.vmRim.position.set(-1.5, 0.4, -1.2);
    this.vmRim.target.position.set(0.2, -0.2, -0.3);
    this.vmCamera.add(this.vmRim, this.vmRim.target);
    this.vmCamera.add(this.vmFlashLight);
    this.holder = new THREE.Group();
    this.vmRoot.add(this.holder);
    this.armMats = actor.model.mats;
    this.armR = buildArm(this.armMats, false);
    this.armL = buildArm(this.armMats, true);
    this.vmRoot.add(this.armL);
    this.holder.add(this.armR);
    this.vmModels = new Map();
    this.vmWeapon = null;
    this.vmWeaponId = null;
    // muzzle flash
    const fm = new THREE.MeshBasicMaterial({ map: getStarTex(), color: 0xffc070, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const fm2 = new THREE.MeshBasicMaterial({ map: getFlashTex(), color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.flashMats = [fm, fm2];
    const flash = new THREE.Group();
    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), fm);
    const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.32), fm2);
    p2.rotation.x = Math.PI / 2;
    p2.position.z = -0.1;
    const p3 = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.32), fm2);
    p3.rotation.set(Math.PI / 2, Math.PI / 2, 0, 'YXZ');
    p3.position.z = -0.1;
    flash.add(p1, p2, p3);
    flash.visible = false;
    this.flash = flash;
    this.flashT = 0;

    this.view = { camera: this.camera, vmScene: vs, vmCamera: this.vmCamera, player: this, beforeRender: () => this.beforeRender() };

    // animation state
    this.sway = new Spring(140, 16);
    this.recoil = new Spring(220, 18);
    this.recoilRot = new Spring(200, 17);
    this.posSm = new THREE.Vector3();
    this.rotSm = new THREE.Vector3();
    this.bobPhase = 0;
    this.bobAmt = 0;
    this.landDip = new Spring(90, 11);
    this.camY = null;
    this.shake = 0;
    this.shakeSeed = Math.random() * 100;
    this.fovCur = settings.fov || 90;
    this.lookPrev = { x: 0, y: 0 };
    this.sprintAmt = 0;
    this.throwT = 0;
    this.pumpT = 0;
    this.slideKick = 0;
    this.switchAnim = 0;
    this.lastShotT = 0;
    this.chargeJit = 0;
    this.lastWeaponId = null;
    this.aimTarget = null;
    this.prevAimAng = null;
    this.adsSnapT = 0;
    this.wasAiming = false;

    // HUD-facing feedback
    this.hitmarkers = [];
    this.damageDirs = [];
    this.medals = [];
    this.hurtFlash = 0;
    this.healFlash = 0;
    this.deathInfo = null;
    this.pickupPrompt = null;
    this.scoreboard = false;
    this.deathCam = null;
    this.hud = null;
    this.spawnFlash = 0;
  }

  // ------------------------------------------------------------------------------------------
  // Input
  // ------------------------------------------------------------------------------------------

  getCommand(dt) {
    const a = this.actor;
    const w = a.weapon;
    const zoom = w && w.def.adsFov ? Math.max(0.3, w.def.adsFov) : 1;
    const cmd = this.game.input.command(this.device, this.st, this.settings, dt, a.ads, zoom);
    this.scoreboard = !!cmd.scoreboard;
    this.pickupPrompt = null;
    if (!a.alive) return cmd;
    if (this.device !== 'kbm' && this.settings.aimAssist !== false) this.aimAssist(cmd, dt);
    return cmd;
  }

  aimAssist(cmd, dt) {
    const a = this.actor;
    const g = this.game;
    const w = a.weapon;
    if (!w || w.def.type === 'melee') return;
    const eye = a.eye(_v);
    const fwd = a.forward(_v2);
    const maxD = Math.min(90, (w.def.range ? w.def.range[1] : 60) * 1.4);
    let best = null;
    let bestScore = Infinity;
    let bestYaw = 0;
    let bestPitch = 0;
    for (const e of g.actors) {
      if (!e.alive || !g.isEnemy(a, e)) continue;
      const tx = e.pos.x;
      const ty = e.pos.y + 1.25 * e.modelScale * e.char.build.height;
      const tz = e.pos.z;
      const dx = tx - eye.x;
      const dy = ty - eye.y;
      const dz = tz - eye.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > maxD || d < 0.5) continue;
      const dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / d;
      const ang = Math.acos(Math.min(1, dot));
      // cone grows a bit at close range so strafing targets are still caught
      const cone = (0.07 + 0.5 / (d + 3)) * (a.ads > 0.5 ? 1.25 : 1);
      if (ang > cone) continue;
      if (!g.losClear(eye, _v3.set(tx, ty, tz))) continue;
      const score = ang / cone + d * 0.004;
      if (score < bestScore) {
        bestScore = score;
        best = e;
        bestYaw = Math.atan2(-dx, -dz);
        bestPitch = Math.atan2(dy, Math.hypot(dx, dz));
      }
    }
    const strength = this.settings.aimAssistStrength ?? 1;
    if (!best) {
      this.aimTarget = null;
      this.prevAimAng = null;
      this.wasAiming = a.aiming;
      return;
    }
    // slowdown (friction)
    const fr = 1 - 0.42 * strength;
    cmd.lookX *= fr;
    cmd.lookY *= fr;
    // rotational follow: track angular motion of target relative to us
    if (this.aimTarget === best && this.prevAimAng) {
      let dyaw = bestYaw - this.prevAimAng.yaw;
      if (dyaw > Math.PI) dyaw -= Math.PI * 2;
      if (dyaw < -Math.PI) dyaw += Math.PI * 2;
      const dp = bestPitch - this.prevAimAng.pitch;
      const moving = Math.abs(cmd.moveX) + Math.abs(cmd.moveY) > 0.2 || (cmd.padLook || 0) > 0.05;
      if (moving || Math.abs(dyaw) > 0.0005) {
        const k = 0.42 * strength;
        cmd.lookX += THREE.MathUtils.clamp(dyaw, -0.05, 0.05) * k;
        cmd.lookY += THREE.MathUtils.clamp(dp, -0.03, 0.03) * k * 0.6;
      }
    }
    // ADS snap
    if (a.aiming && !this.wasAiming) this.adsSnapT = 0.16;
    if (this.adsSnapT > 0) {
      this.adsSnapT -= dt;
      let dyaw = bestYaw - a.yaw;
      if (dyaw > Math.PI) dyaw -= Math.PI * 2;
      if (dyaw < -Math.PI) dyaw += Math.PI * 2;
      const dp = bestPitch - a.pitch;
      const k = Math.min(1, dt * 14) * strength;
      cmd.lookX += dyaw * k;
      cmd.lookY += dp * k;
    }
    this.wasAiming = a.aiming;
    this.aimTarget = best;
    this.prevAimAng = { yaw: bestYaw, pitch: bestPitch };
  }

  // ------------------------------------------------------------------------------------------
  // Feedback hooks (called by Game)
  // ------------------------------------------------------------------------------------------

  onHit(target, info, killed) {
    this.hitmarkers.push({ t: 0, head: !!info.headshot, kill: killed });
    if (this.hitmarkers.length > 4) this.hitmarkers.shift();
    const au = this.game.audio;
    if (killed) au.play('kill', null, { vol: 0.65 });
    else if (info.headshot) au.play('headshot', null, { vol: 0.6 });
    else au.play('hit', null, { vol: 0.45, rateVar: 0.08 });
  }

  onDamaged(dmg, attacker, info) {
    this.hurtFlash = Math.min(1, this.hurtFlash + dmg / 45);
    this.addShake(Math.min(0.5, dmg / 80));
    const src = info.pos && attacker && attacker.pos ? attacker.pos : info.pos;
    if (src && !info.env) {
      const dx = src.x - this.actor.pos.x;
      const dz = src.z - this.actor.pos.z;
      const ang = Math.atan2(-dx, -dz);
      this.damageDirs.push({ ang, t: 0, s: Math.min(1, dmg / 30) });
      if (this.damageDirs.length > 6) this.damageDirs.shift();
    }
    if (Math.random() < 0.6) this.game.audio.play('hurt', null, { vol: 0.5, rateVar: 0.1 });
  }

  onDeath(killer, info) {
    this.deathInfo = { killer: killer && killer !== this.actor ? killer : null, weapon: info.env ? (info.weapon === 'lava' ? 'Lava' : 'Absturz') : info.weapon, headshot: info.headshot, t: 0 };
    this.deathCam = { pos: this.camera.position.clone(), look: this.actor.pos.clone() };
    this.camera.layers.enable(10 + this.index);
    this.game.audio.play('death', null, { vol: 0.5, rate: 0.8 });
  }

  onSpawn() {
    this.deathInfo = null;
    this.deathCam = null;
    this.camera.layers.disable(10 + this.index);
    this.camY = null;
    this.switchAnim = 1;
    this.spawnFlash = 1;
    this.hurtFlash = 0;
  }

  onFire(def) {
    const k = def.kick || 0.05;
    const heavy = def.sound === 'sniper' || def.sound === 'shotgun' || def.sound === 'rocket' || def.sound === 'railgun' || def.sound === 'revolver';
    this.recoil.v.z += 1.6 * k * 10 * (this.actor.ads > 0.5 ? 0.5 : 1);
    this.recoilRot.v.x += (heavy ? 9 : 4) * k * 10 * (this.actor.ads > 0.5 ? 0.45 : 1);
    this.recoilRot.v.y += (Math.random() - 0.5) * 3 * k * 10;
    this.recoilRot.v.z += (Math.random() - 0.5) * 4 * k * 10;
    this.flashT = 0.05;
    this.slideKick = 1;
    this.lastShotT = 0;
    if (def.shellReload && !def.auto) this.pumpT = 0.6;
    const col = def.projectile ? def.projectile.color : def.beam ? 0x40c8ff : 0xffb060;
    this.flashMats[0].color.setHex(col);
    this.flashMats[1].color.setHex(col);
    this.vmFlashLight.color.setHex(col);
    if (heavy) this.addShake(0.12);
  }

  onReload() {}

  onSwitch() {
    this.switchAnim = 1;
  }

  onLand(v) {
    this.landDip.v.y -= Math.min(4, -v * 0.18);
    if (v < -12) this.addShake(Math.min(0.4, -v / 60));
  }

  onMelee() {}

  onThrow() {
    this.throwT = 0.5;
  }

  onAbility(id) {
    if (id === 'stim' || id === 'assault') this.screenFlash('heal');
  }

  onFlashed(dur) {
    if (dur > 0.8) this.game.audio.play('ring', null, { vol: Math.min(0.5, dur * 0.18) });
  }

  medal(text, small = false) {
    this.medals.push({ text, t: 0, small });
    if (this.medals.length > 4) this.medals.shift();
  }

  screenFlash(kind) {
    if (kind === 'heal') this.healFlash = 1;
  }

  addShake(a) {
    this.shake = Math.min(1, this.shake + a * (this.settings.shake ?? 1));
  }

  // ------------------------------------------------------------------------------------------
  // View update
  // ------------------------------------------------------------------------------------------

  ensureVmWeapon() {
    const w = this.actor.weapon;
    const id = w ? w.id : null;
    if (id === this.vmWeaponId) return;
    if (this.vmWeapon) this.holder.remove(this.vmWeapon);
    this.vmWeaponId = id;
    if (!id) {
      this.vmWeapon = null;
      return;
    }
    let m = this.vmModels.get(id);
    if (!m) {
      m = buildWeaponModel(id);
      m.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = false;
          o.receiveShadow = false;
          o.frustumCulled = false;
        }
      });
      this.vmModels.set(id, m);
    }
    this.vmWeapon = m;
    this.holder.add(m);
    if (this.flash.parent) this.flash.parent.remove(this.flash);
    if (m.userData.muzzle && !m.userData.melee) {
      m.add(this.flash);
      this.flash.position.copy(m.userData.muzzle);
    }
  }

  updateView(dt) {
    const a = this.actor;
    const cam = this.camera;
    const g = this.game;
    // decay feedback
    for (const h of this.hitmarkers) h.t += dt;
    this.hitmarkers = this.hitmarkers.filter((h) => h.t < 0.35);
    for (const d of this.damageDirs) d.t += dt;
    this.damageDirs = this.damageDirs.filter((d) => d.t < 1.6);
    for (const m of this.medals) m.t += dt;
    this.medals = this.medals.filter((m) => m.t < 2.4);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.6);
    this.healFlash = Math.max(0, this.healFlash - dt * 1.5);
    this.spawnFlash = Math.max(0, this.spawnFlash - dt * 1.5);
    this.shake = Math.max(0, this.shake - dt * 1.8);
    if (this.deathInfo) this.deathInfo.t += dt;

    const aspect = cam.aspect;
    const hfov = THREE.MathUtils.degToRad(this.settings.fov || 90);
    const effAspect = THREE.MathUtils.clamp(aspect, 1.25, 2.3);
    let vfov = 2 * Math.atan(Math.tan(hfov / 2) / effAspect);

    if (!a.alive) {
      this.updateDeathCam(dt, vfov);
      this.vmRoot.visible = false;
      return;
    }
    this.vmRoot.visible = true;

    // ---- camera position (smoothed steps), bob, landing, shake
    const eyeY = a.pos.y + a.eyeHeight();
    if (this.camY === null || Math.abs(eyeY - this.camY) > 1.2 || !a.body.onGround) this.camY = eyeY;
    else this.camY += (eyeY - this.camY) * Math.min(1, dt * 16);
    const hs = Math.hypot(a.vel.x, a.vel.z);
    const moving = a.body.onGround && hs > 0.5 && a.dodgeT <= 0;
    this.bobAmt += ((moving ? Math.min(1, hs / 6) : 0) - this.bobAmt) * Math.min(1, dt * 8);
    this.bobPhase += dt * (moving ? 6 + hs * 0.9 : 0);
    const bobS = (this.settings.bob ?? 1) * this.bobAmt * (1 - a.ads * 0.85);
    const bobY = Math.abs(Math.sin(this.bobPhase)) * 0.035 * bobS;
    const bobX = Math.cos(this.bobPhase) * 0.02 * bobS;
    const dip = this.landDip.update(dt);
    const sh = this.shake * this.shake;
    const t = g.time + this.shakeSeed;
    const shx = (Math.sin(t * 41) + Math.sin(t * 67) * 0.5) * 0.02 * sh;
    const shy = (Math.sin(t * 53) + Math.sin(t * 29) * 0.5) * 0.02 * sh;
    cam.position.set(a.pos.x, this.camY - bobY + dip.y * 0.04, a.pos.z);
    const right = _v.set(Math.cos(a.yaw), 0, -Math.sin(a.yaw));
    cam.position.addScaledVector(right, bobX);
    // roll from strafe + slide
    const side = (a.vel.x * right.x + a.vel.z * right.z) / 8;
    const roll = -side * 0.035 * (this.settings.bob ?? 1);
    this.rollSm = (this.rollSm || 0) + (roll - (this.rollSm || 0)) * Math.min(1, dt * 8);
    // concussion: slow, nauseous sway of the view
    let cx = 0;
    let cyw = 0;
    let cr = 0;
    if (a.concT > 0) {
      const k = Math.min(1, a.concT / 1.5) * (this.settings.shake ?? 1);
      cx = Math.sin(t * 1.7) * 0.035 * k;
      cyw = Math.sin(t * 1.3 + 1) * 0.05 * k;
      cr = Math.sin(t * 0.9) * 0.06 * k;
    }
    _e.set(a.aimPitch() + shy * 1.5 + cx, a.aimYaw() + shx * 1.5 + cyw, this.rollSm + shx * 2 + cr, 'YXZ');
    cam.quaternion.setFromEuler(_e);

    // ---- FOV
    const w = a.weapon;
    const def = w ? w.def : null;
    let fovMul = 1;
    if (def && def.adsFov) fovMul = THREE.MathUtils.lerp(1, def.adsFov, a.ads);
    if (a.dodgeT > 0) fovMul *= 1.08;
    const targetFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(vfov / 2) * fovMul));
    this.fovCur += (targetFov - this.fovCur) * Math.min(1, dt * (a.ads > 0 && a.ads < 1 ? 30 : 10));
    if (Math.abs(cam.fov - this.fovCur) > 0.01) {
      cam.fov = this.fovCur;
      cam.updateProjectionMatrix();
    }

    // ---- viewmodel
    this.vmCamera.quaternion.copy(cam.quaternion);
    this.updateViewmodel(dt, def, w);

    // sunlight visibility for viewmodel shading
    const sd = this.sunDir;
    const vis = g.world.raycast(cam.position.x, cam.position.y, cam.position.z, sd.x, sd.y, sd.z, 80, false) ? 0.18 : 1;
    this.sunVis += (vis - this.sunVis) * Math.min(1, dt * 5);
    this.vmSun.intensity = this.vmSunBase * this.sunVis;
  }

  updateViewmodel(dt, def, w) {
    const a = this.actor;
    this.ensureVmWeapon();
    const m = this.vmWeapon;
    if (!m) return;
    const ud = m.userData;
    const melee = !!ud.melee;
    const ads = a.ads;
    const narrow = THREE.MathUtils.clamp(this.camera.aspect / 1.6, 0.75, 1);

    // base hip / ads positions
    const hip = _v.set(0.19 * narrow, -0.2, -0.42);
    if (ud.oneHand) hip.set(0.17 * narrow, -0.17, -0.4);
    if (melee) hip.set(0.2 * narrow, -0.22, -0.36);
    const sightY = ud.sightY || 0.1;
    // eye on the sight line: reticle / front post lands exactly on the screen centre
    const adsPos = _v2.set(-(ud.sightX || 0), -sightY, -(ud.eyeZ ?? (ud.oneHand ? 0.34 : 0.25)));
    if (def && def.noSights) adsPos.set(hip.x * 0.6, hip.y * 0.75, hip.z);
    const base = hip.clone().lerp(adsPos, ads);
    let rx = 0;
    let ry = 0;
    let rz = 0;

    // sprint
    this.sprintAmt += ((a.dodgeT > 0 && a.meleeT < 0 ? 0.6 : 0) - this.sprintAmt) * Math.min(1, dt * 9);
    const sp = this.sprintAmt;
    if (melee) {
      base.x += -0.02 * sp;
      base.y += -0.03 * sp;
      rx += 0.25 * sp;
    } else {
      base.x += -0.03 * sp;
      base.y += -0.05 * sp;
      rx += -0.32 * sp;
      ry += 0.62 * sp;
      rz += 0.25 * sp;
    }

    // bob (weapon)
    const bobS = this.bobAmt * (1 - ads * 0.9);
    const bp = this.bobPhase;
    base.x += Math.cos(bp) * 0.012 * bobS * (1 + sp);
    base.y += -Math.abs(Math.sin(bp)) * 0.012 * bobS * (1 + sp * 1.5);
    rz += Math.cos(bp) * 0.02 * bobS;

    // idle breathing
    const it = this.game.time;
    base.y += Math.sin(it * 1.6) * 0.002 * (1 - ads);
    rx += Math.sin(it * 1.1) * 0.004 * (1 - ads);

    // sway from look input
    const lx = this.cmd ? this.cmd.lookX : 0;
    const ly = this.cmd ? this.cmd.lookY : 0;
    const swayK = (1 - ads * 0.8) * 1.0;
    const swayT = _v.set(THREE.MathUtils.clamp(-lx * 1.4, -0.06, 0.06) * swayK, THREE.MathUtils.clamp(-ly * 1.4, -0.05, 0.05) * swayK, 0);
    const sw = this.sway.update(dt, swayT);
    base.x += sw.x;
    base.y += sw.y;
    ry += sw.x * 1.8;
    rx += sw.y * 1.6;
    rz += sw.x * 1.2;
    // landing
    base.y += this.landDip.x.y * 0.02;
    // crouch tilt
    rz += a.crouchAmt * 0.06 * (1 - ads);
    base.y -= a.crouchAmt * 0.008;

    // recoil springs
    const rec = this.recoil.update(dt);
    const rr = this.recoilRot.update(dt);
    base.z += rec.z * 0.01;
    base.y += rec.z * 0.002;
    rx += rr.x * 0.012;
    ry += rr.y * 0.01;
    rz += rr.z * 0.01;

    // switching
    this.switchAnim = Math.max(0, this.switchAnim - dt * 3.2);
    const swa = this.switchAnim * this.switchAnim;
    base.y -= swa * 0.3;
    rx -= swa * 0.8;

    // throw grenade dip
    if (this.throwT > 0) {
      this.throwT -= dt;
      const tt = Math.sin((1 - this.throwT / 0.5) * Math.PI);
      base.y -= tt * 0.22;
      rx -= tt * 0.6;
    }

    // reload animation
    let magOff = 0;
    let leftReach = 0;
    if (w && w.reloading && def.type !== 'melee') {
      const total = a.reloadTime(w) * (def.shellReload ? 1.2 : 1);
      let p = 1 - w.reloadT / total;
      if (def.shellReload) p = 0.5;
      const env = Math.sin(Math.min(1, Math.max(0, p)) * Math.PI);
      const e2 = def.shellReload ? 1 : Math.min(1, env * 2.2);
      rx += 0.22 * e2;
      rz += 0.55 * e2;
      ry += 0.15 * e2;
      base.y -= 0.03 * e2;
      base.x -= 0.03 * e2;
      if (!def.shellReload) {
        if (p > 0.15 && p < 0.7) magOff = Math.min(1, (p - 0.15) / 0.12) * (p < 0.55 ? 1 : 1 - (p - 0.55) / 0.15);
        leftReach = p > 0.25 && p < 0.75 ? Math.sin(((p - 0.25) / 0.5) * Math.PI) : 0;
      } else leftReach = 0.6 + Math.sin(this.game.time * 9) * 0.4;
    }

    // charge jitter
    if (w && w.chargeT > 0) {
      const c = w.chargeT / (def.charge || 1);
      base.x += (Math.random() - 0.5) * 0.004 * c;
      base.y += (Math.random() - 0.5) * 0.004 * c;
      base.z += 0.02 * c;
    }

    // melee animation (quick melee with gun or melee weapon)
    if (a.meleeT >= 0) {
      const p = a.meleeT;
      const md = a.meleeDef;
      if (melee && md && md === def) {
        if (md.knock) {
          // hammer: overhead smash
          const up = p < 0.3 ? p / 0.3 : 1;
          const down = p < 0.3 ? 0 : Math.min(1, (p - 0.3) / 0.2);
          const back = p > 0.6 ? (p - 0.6) / 0.4 : 0;
          rx += (up * 1.1 - down * 2.0) * (1 - back);
          base.y += (up * 0.15 - down * 0.25) * (1 - back);
          base.z -= down * 0.15 * (1 - back);
        } else {
          // diagonal slash right-up to left-down
          const wind = p < 0.25 ? p / 0.25 : 1;
          const sl = p < 0.25 ? 0 : Math.min(1, (p - 0.25) / 0.2);
          const back = p > 0.6 ? (p - 0.6) / 0.4 : 0;
          const k = 1 - back;
          rz += (-0.9 * wind + 1.9 * sl) * k;
          ry += (-0.5 * wind + 1.2 * sl) * k;
          rx += (0.5 * wind - 0.9 * sl) * k;
          base.x += (0.06 * wind - 0.32 * sl) * k;
          base.y += (0.08 * wind - 0.12 * sl) * k;
          base.z -= sl * 0.12 * k;
        }
      } else {
        // gun bash
        const s = Math.sin(Math.min(1, p) * Math.PI);
        base.x -= s * 0.12;
        base.z -= s * 0.14;
        ry += s * 0.9;
        rz += s * 0.4;
      }
    }

    // smooth the base pose a little for ADS transitions
    this.holder.position.copy(base);
    this.holder.rotation.set(rx, ry, rz, 'YXZ');

    // moving parts
    this.slideKick = Math.max(0, this.slideKick - dt * 14);
    if (ud.slide) ud.slide.position.z = (ud.slide.userData.z0 ??= ud.slide.position.z) + this.slideKick * 0.03;
    if (ud.bolt) {
      const bt = w && w.boltT > 0 ? Math.sin((1 - w.boltT / (60 / def.rpm)) * Math.PI) : 0;
      ud.bolt.position.z = (ud.bolt.userData.z0 ??= ud.bolt.position.z) + bt * 0.08;
      ud.bolt.rotation.z = bt * 0.9;
    }
    if (ud.pump) {
      if (this.pumpT > 0) this.pumpT -= dt;
      const pt = this.pumpT > 0 && this.pumpT < 0.45 ? Math.sin((1 - this.pumpT / 0.45) * Math.PI) : 0;
      ud.pump.position.z = (ud.pump.userData.z0 ??= ud.pump.position.z) + pt * 0.09;
      if (pt > 0) this.holder.rotation.x += pt * 0.05;
    }
    if (ud.barrels && w) {
      const spin = def.spinUp ? w.spin : this.lastShotT < 0.15 ? 1 : 0;
      ud.barrels.rotation.z += spin * dt * 35;
    }
    if (ud.mag) {
      ud.mag.position.y = (ud.mag.userData.y0 ??= ud.mag.position.y) - magOff * 0.25;
      ud.mag.visible = magOff < 0.95;
    }
    if (ud.drum) ud.drum.rotation.z += this.slideKick * dt * 10;
    this.lastShotT += dt;

    // muzzle flash
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.flash.visible = true;
      this.flash.rotation.z = Math.random() * Math.PI;
      const s = 0.8 + Math.random() * 0.5;
      this.flash.scale.set(s, s, s * (1 + Math.random()));
      this.vmFlashLight.intensity = 2.5;
      this.vmFlashLight.position.set(this.holder.position.x, this.holder.position.y + 0.05, this.holder.position.z - 0.4);
    } else {
      this.flash.visible = false;
      this.vmFlashLight.intensity = 0;
    }

    // arms: right hand on grip (child of holder), left hand on foregrip in camera space
    this.armR.position.set(0.0, -0.045, 0.03);
    this.armR.rotation.set(0.55, 0.3, 0.1, 'YXZ');
    const fg = ud.foregrip;
    if (fg) {
      this.armL.visible = true;
      this.holder.updateMatrix();
      const lp = _v.copy(fg);
      lp.y -= 0.02;
      lp.y -= magOff * 0.15;
      if (leftReach > 0) lp.lerp(_v2.set(0.0, -0.18, 0.0), leftReach * 0.7);
      lp.applyMatrix4(this.holder.matrix);
      this.armL.position.copy(lp);
      this.armL.rotation.set(this.holder.rotation.x + 0.65, this.holder.rotation.y - 0.62, this.holder.rotation.z - 0.25, 'YXZ');
    } else if (melee) {
      // free left arm low and to the left
      this.armL.visible = true;
      this.armL.position.set(-0.2 * narrow, -0.24 - this.sprintAmt * 0.03 + Math.sin(bp) * 0.01 * bobS, -0.3);
      this.armL.rotation.set(0.8, -0.3, -0.3, 'YXZ');
    } else this.armL.visible = false;

    // hide viewmodel while scoped with sniper
    const scoped = def && (def.scope === 'sniper' || def.scope === 'lpvo') && ads > 0.88;
    this.vmRoot.visible = !scoped;
  }

  updateDeathCam(dt, vfov) {
    const a = this.actor;
    const cam = this.camera;
    const dc = this.deathCam || (this.deathCam = { pos: cam.position.clone(), look: a.pos.clone() });
    const killer = this.deathInfo && this.deathInfo.killer;
    const center = _v.set(a.pos.x, a.pos.y + 0.8, a.pos.z);
    let dir;
    if (killer && killer.alive) dir = _v2.set(killer.pos.x - a.pos.x, 0, killer.pos.z - a.pos.z);
    else dir = _v2.set(-Math.sin(a.yaw), 0, -Math.cos(a.yaw));
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
    dir.normalize();
    // camera behind the corpse, looking toward killer
    const want = center.clone().addScaledVector(dir, -4.2);
    want.y += 2.4;
    const to = want.clone().sub(center);
    const len = to.length();
    to.divideScalar(len);
    const hit = this.game.world.raycast(center.x, center.y, center.z, to.x, to.y, to.z, len, false);
    if (hit) want.copy(center).addScaledVector(to, Math.max(0.5, hit.t - 0.3));
    dc.pos.lerp(want, Math.min(1, dt * 3));
    const lookAt = killer && killer.alive ? _v2.set(killer.pos.x, killer.pos.y + 1.2, killer.pos.z).lerp(center, 0.35) : center;
    dc.look.lerp(lookAt, Math.min(1, dt * 4));
    cam.position.copy(dc.pos);
    cam.lookAt(dc.look);
    const fov = THREE.MathUtils.radToDeg(vfov);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }

  beforeRender() {}

  dispose() {
    this.game.scene.remove(this.camera);
    for (const m of this.vmModels.values()) {
      m.traverse((o) => o.geometry && o.geometry.dispose());
    }
    this.vmScene.traverse((o) => o.geometry && o.geometry.dispose());
    for (const m of this.flashMats) m.dispose();
  }
}
