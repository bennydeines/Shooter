// Visual effects: GPU point particles (additive sparks + soft smoke), tracers, beams, muzzle flashes,
// pooled dynamic lights, bullet-hole decals and explosions.
import * as THREE from 'three';
import { makeCanvasTexture } from '../core/textures.js';

const particleVert = /* glsl */ `
attribute float size;
attribute vec4 pcolor;
uniform float vpH;
varying vec4 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(size * projectionMatrix[1][1] * vpH * 0.5 / max(-mv.z, 0.05), 0.0, 512.0);
  vColor = pcolor;
}`;
const particleFrag = /* glsl */ `
varying vec4 vColor;
uniform float soft;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  float a = soft > 0.5 ? (1.0 - smoothstep(0.2, 1.0, d)) : (1.0 - smoothstep(0.0, 1.0, d));
  a = a * a;
  if (a * vColor.a < 0.003) discard;
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
}`;

class ParticleSystem {
  constructor(scene, max, additive) {
    this.max = max;
    this.count = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.c0 = new Float32Array(max * 3);
    this.c1 = new Float32Array(max * 3);
    this.s0 = new Float32Array(max);
    this.s1 = new Float32Array(max);
    this.a0 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('pcolor', this.colAttr);
    this.geo.setAttribute('size', this.sizeAttr);
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: particleVert,
      fragmentShader: particleFrag,
      uniforms: { vpH: { value: 720 }, soft: { value: additive ? 0 : 1 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 20 : 15;
    const vp = new THREE.Vector4();
    this.points.onBeforeRender = (r) => {
      r.getCurrentViewport(vp);
      this.mat.uniforms.vpH.value = vp.w;
    };
    scene.add(this.points);
  }

  emit(x, y, z, vx, vy, vz, life, size0, size1, r0, g0, b0, r1, g1, b1, alpha = 1, grav = 0, drag = 0) {
    let i;
    if (this.count < this.max) i = this.count++;
    else i = Math.floor(Math.random() * this.max);
    const i3 = i * 3;
    this.pos[i3] = x;
    this.pos[i3 + 1] = y;
    this.pos[i3 + 2] = z;
    this.vel[i3] = vx;
    this.vel[i3 + 1] = vy;
    this.vel[i3 + 2] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.s0[i] = size0;
    this.s1[i] = size1;
    this.c0[i3] = r0;
    this.c0[i3 + 1] = g0;
    this.c0[i3 + 2] = b0;
    this.c1[i3] = r1;
    this.c1[i3 + 1] = g1;
    this.c1[i3 + 2] = b1;
    this.a0[i] = alpha;
    this.grav[i] = grav;
    this.drag[i] = drag;
  }

  update(dt) {
    let n = this.count;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // swap-remove
        n--;
        if (i !== n) this._copy(n, i);
        i--;
        continue;
      }
      const i3 = i * 3;
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= d;
      this.vel[i3 + 1] = this.vel[i3 + 1] * d - this.grav[i] * dt;
      this.vel[i3 + 2] *= d;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const t = 1 - this.life[i] / this.maxLife[i];
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      const i4 = i * 4;
      this.col[i4] = this.c0[i3] + (this.c1[i3] - this.c0[i3]) * t;
      this.col[i4 + 1] = this.c0[i3 + 1] + (this.c1[i3 + 1] - this.c0[i3 + 1]) * t;
      this.col[i4 + 2] = this.c0[i3 + 2] + (this.c1[i3 + 2] - this.c0[i3 + 2]) * t;
      const fadeIn = Math.min(1, t * 12);
      this.col[i4 + 3] = this.a0[i] * (1 - t) * fadeIn;
    }
    this.count = n;
    this.geo.setDrawRange(0, n);
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.posAttr.clearUpdateRanges();
    this.posAttr.addUpdateRange(0, n * 3);
    this.colAttr.clearUpdateRanges();
    this.colAttr.addUpdateRange(0, n * 4);
    this.sizeAttr.clearUpdateRanges();
    this.sizeAttr.addUpdateRange(0, n);
  }

  _copy(from, to) {
    const f3 = from * 3;
    const t3 = to * 3;
    for (let k = 0; k < 3; k++) {
      this.pos[t3 + k] = this.pos[f3 + k];
      this.vel[t3 + k] = this.vel[f3 + k];
      this.c0[t3 + k] = this.c0[f3 + k];
      this.c1[t3 + k] = this.c1[f3 + k];
    }
    for (let k = 0; k < 4; k++) this.col[to * 4 + k] = this.col[from * 4 + k];
    this.life[to] = this.life[from];
    this.maxLife[to] = this.maxLife[from];
    this.s0[to] = this.s0[from];
    this.s1[to] = this.s1[from];
    this.a0[to] = this.a0[from];
    this.grav[to] = this.grav[from];
    this.drag[to] = this.drag[from];
    this.size[to] = this.size[from];
  }

  clear() {
    this.count = 0;
    this.geo.setDrawRange(0, 0);
  }
}

const _c = new THREE.Color();

export class Effects {
  constructor(scene, quality) {
    this.scene = scene;
    this.q = quality;
    this.sparks = new ParticleSystem(scene, 4000, true);
    this.smoke = new ParticleSystem(scene, 2500, false);
    // tracers
    this.tracers = [];
    const tg = new THREE.BoxGeometry(1, 1, 1);
    tg.translate(0, 0, 0.5);
    for (let i = 0; i < 64; i++) {
      const m = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 25;
      scene.add(m);
      this.tracers.push({ mesh: m, life: 0, max: 0, speed: 0, len: 0, from: new THREE.Vector3(), dir: new THREE.Vector3(), dist: 0, travelled: 0, beam: false, w: 0 });
    }
    this.flashTex = makeCanvasTexture(128, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.2, 'rgba(255,230,180,0.9)');
      gr.addColorStop(0.5, 'rgba(255,150,50,0.35)');
      gr.addColorStop(1, 'rgba(255,100,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = 'rgba(255,220,160,0.6)';
      g.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        g.beginPath();
        g.moveTo(s / 2, s / 2);
        g.lineTo(s / 2 + Math.cos(a) * s * 0.48, s / 2 + Math.sin(a) * s * 0.48);
        g.stroke();
      }
    });
    this.flashes = [];
    for (let i = 0; i < 24; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      sp.visible = false;
      sp.renderOrder = 30;
      scene.add(sp);
      this.flashes.push({ s: sp, life: 0, max: 0, s0: 0, s1: 0 });
    }
    // pooled lights
    this.lights = [];
    const nl = quality.fxLights ?? 2;
    this.viewPos = null;
    for (let i = 0; i < nl; i++) {
      const l = new THREE.PointLight(0xffaa55, 0, 12, 2);
      scene.add(l);
      this.lights.push({ l, life: 0, max: 0, i0: 0 });
    }
    // decals
    const decalTex = makeCanvasTexture(64, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(0,0,0,1)');
      gr.addColorStop(0.25, 'rgba(10,10,10,0.95)');
      gr.addColorStop(0.45, 'rgba(40,36,32,0.6)');
      gr.addColorStop(1, 'rgba(60,55,50,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
    });
    this.maxDecals = 220;
    this.decals = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.16, 0.16),
      new THREE.MeshStandardMaterial({ map: decalTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, roughness: 0.9 }),
      this.maxDecals,
    );
    this.decals.count = 0;
    this.decals.frustumCulled = false;
    this.decalIdx = 0;
    scene.add(this.decals);
    // shockwave rings
    this.rings = [];
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffa050, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      scene.add(m);
      this.rings.push({ m, life: 0, max: 0, r: 0 });
    }
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
  }

  light(pos, color, intensity, dur, dist = 12) {
    // skip lights too far from every view to matter (keeps slots free for nearby flashes)
    if (this.viewPos && this.viewPos.length) {
      let d = Infinity;
      for (const p of this.viewPos) d = Math.min(d, p.distanceToSquared(pos));
      if (d > dist * dist * 4) return;
    }
    let best = this.lights[0];
    for (const l of this.lights) if (l.life <= 0 || l.life < best.life) best = l;
    if (!best) return;
    best.l.position.copy(pos);
    best.l.color.set(color);
    best.l.distance = dist;
    best.l.intensity = intensity;
    best.i0 = intensity;
    best.life = dur;
    best.max = dur;
  }

  flash(pos, size, color = 0xffffff, dur = 0.05, grow = 1.3) {
    const f = this.flashes.find((x) => x.life <= 0) || this.flashes[0];
    f.s.position.copy(pos);
    f.s.material.color.set(color);
    f.s.material.rotation = Math.random() * Math.PI;
    f.s.visible = true;
    f.life = dur;
    f.max = dur;
    f.s0 = size;
    f.s1 = size * grow;
    f.s.scale.setScalar(size);
  }

  muzzle(pos, dir, color = 0xffc070, big = false, light = true) {
    this.flash(pos, big ? 0.9 : 0.5, color, 0.05);
    _c.set(color);
    for (let i = 0; i < (big ? 10 : 4); i++) {
      const sp = 4 + Math.random() * 8;
      this.sparks.emit(pos.x, pos.y, pos.z, dir.x * sp + (Math.random() - 0.5) * 2, dir.y * sp + (Math.random() - 0.5) * 2, dir.z * sp + (Math.random() - 0.5) * 2, 0.08 + Math.random() * 0.06, 0.06, 0.02, _c.r * 4, _c.g * 3, _c.b * 2, _c.r, _c.g * 0.5, 0.1, 1, 0, 2);
    }
    for (let i = 0; i < 2; i++) {
      this.smoke.emit(pos.x, pos.y, pos.z, dir.x * 1.5 + (Math.random() - 0.5) * 0.4, dir.y * 1.5 + 0.3, dir.z * 1.5 + (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.3, 0.08, 0.5, 0.5, 0.5, 0.5, 0.6, 0.6, 0.6, 0.18, -0.3, 1.5);
    }
    if (light) this.light(pos, color, 8, 0.06, 8);
  }

  tracer(from, to, color = 0xffd080, opts = {}) {
    const t = this.tracers.find((x) => x.life <= 0) || this.tracers[0];
    const dir = this._v.copy(to).sub(from);
    const dist = dir.length();
    if (dist < 0.5) return;
    dir.divideScalar(dist);
    t.from.copy(from);
    t.dir.copy(dir);
    t.dist = dist;
    t.beam = !!opts.beam;
    t.w = opts.width || (t.beam ? 0.06 : 0.018);
    t.len = t.beam ? dist : Math.min(dist, opts.len || 5 + Math.random() * 3);
    t.speed = t.beam ? 0 : opts.speed || 320;
    t.travelled = t.beam ? 0 : Math.random() * 2;
    t.life = t.beam ? 0.5 : dist / t.speed + 0.02;
    t.max = t.life;
    _c.set(color).multiplyScalar(t.beam ? 6 : 3.5);
    t.mesh.material.color.copy(_c);
    t.mesh.material.opacity = t.beam ? 1 : 0.85;
    t.mesh.visible = true;
    this._placeTracer(t);
  }

  _placeTracer(t) {
    const m = t.mesh;
    let start = t.travelled;
    let len = t.len;
    if (!t.beam) {
      if (start + len > t.dist) len = Math.max(0, t.dist - start);
    }
    m.position.copy(t.from).addScaledVector(t.dir, start);
    m.lookAt(this._v.copy(m.position).add(t.dir));
    const w = t.beam ? t.w * (t.life / t.max) : t.w;
    m.scale.set(w, w, Math.max(0.01, len));
  }

  impact(pos, normal, kind = 'world', color = null) {
    const nx = normal ? normal.x : 0;
    const ny = normal ? normal.y : 1;
    const nz = normal ? normal.z : 0;
    if (kind === 'world') {
      for (let i = 0; i < 6; i++) {
        const s = 2 + Math.random() * 5;
        this.sparks.emit(pos.x, pos.y, pos.z, nx * s + (Math.random() - 0.5) * 4, ny * s + Math.random() * 3, nz * s + (Math.random() - 0.5) * 4, 0.15 + Math.random() * 0.2, 0.035, 0.01, 4, 2.6, 1.2, 1, 0.3, 0.05, 1, 9, 1);
      }
      for (let i = 0; i < 3; i++) {
        this.smoke.emit(pos.x + nx * 0.05, pos.y + ny * 0.05, pos.z + nz * 0.05, nx * 0.8 + (Math.random() - 0.5) * 0.5, ny * 0.8 + 0.3, nz * 0.8 + (Math.random() - 0.5) * 0.5, 0.6 + Math.random() * 0.5, 0.12, 0.6, 0.55, 0.52, 0.48, 0.5, 0.48, 0.45, 0.35, -0.1, 2);
      }
      if (normal) this.decal(pos, normal);
    } else if (kind === 'flesh') {
      for (let i = 0; i < 8; i++) {
        const s = 1 + Math.random() * 3;
        this.smoke.emit(pos.x, pos.y, pos.z, nx * s + (Math.random() - 0.5) * 2, ny * s + Math.random() * 1.5, nz * s + (Math.random() - 0.5) * 2, 0.35 + Math.random() * 0.3, 0.06, 0.28, 0.55, 0.02, 0.02, 0.25, 0.0, 0.0, 0.85, 6, 2);
      }
      for (let i = 0; i < 4; i++) {
        const s = 2 + Math.random() * 3;
        this.sparks.emit(pos.x, pos.y, pos.z, nx * s + (Math.random() - 0.5) * 3, ny * s + Math.random() * 2, nz * s + (Math.random() - 0.5) * 3, 0.12, 0.04, 0.01, 3, 0.6, 0.3, 1, 0.1, 0.05, 1, 6, 1);
      }
    } else if (kind === 'shield') {
      _c.set(color || 0x40c0ff);
      for (let i = 0; i < 10; i++) {
        const s = 1 + Math.random() * 3;
        this.sparks.emit(pos.x, pos.y, pos.z, nx * s + (Math.random() - 0.5) * 3, ny * s + (Math.random() - 0.5) * 3, nz * s + (Math.random() - 0.5) * 3, 0.25, 0.08, 0.01, _c.r * 4, _c.g * 4, _c.b * 4, _c.r, _c.g, _c.b, 1, 0, 3);
      }
    }
  }

  decal(pos, normal) {
    const n = this._v.set(normal.x, normal.y, normal.z);
    this._q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    const rot = new THREE.Quaternion().setFromAxisAngle(n, Math.random() * Math.PI * 2);
    this._q.premultiply(rot);
    const s = 0.7 + Math.random() * 0.6;
    this._m.compose(new THREE.Vector3(pos.x + n.x * 0.012, pos.y + n.y * 0.012, pos.z + n.z * 0.012), this._q, new THREE.Vector3(s, s, s));
    this.decals.setMatrixAt(this.decalIdx, this._m);
    this.decalIdx = (this.decalIdx + 1) % this.maxDecals;
    this.decals.count = Math.min(this.maxDecals, this.decals.count + 1);
    this.decals.instanceMatrix.needsUpdate = true;
  }

  explosion(pos, radius = 5, color = 0xff8030) {
    _c.set(color);
    this.flash(pos, radius * 2.2, 0xffd0a0, 0.22, 1.6);
    this.light(pos, 0xff9040, 120, 0.4, radius * 5);
    const q = this.q.particles;
    const nf = Math.floor(40 * q);
    for (let i = 0; i < nf; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(2 + Math.random() * radius * 2.2);
      v.y = Math.abs(v.y) * 0.8 + 1;
      this.sparks.emit(pos.x, pos.y + 0.2, pos.z, v.x, v.y, v.z, 0.25 + Math.random() * 0.35, radius * 0.35, radius * 0.7, 5, 2.6, 0.8, 1.2, 0.25, 0.05, 1, -2, 4);
    }
    const ns = Math.floor(60 * q);
    for (let i = 0; i < ns; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(6 + Math.random() * 16);
      this.sparks.emit(pos.x, pos.y + 0.2, pos.z, v.x, Math.abs(v.y) + 2, v.z, 0.4 + Math.random() * 0.8, 0.06, 0.02, 6, 3.5, 1.2, 1.5, 0.4, 0.05, 1, 14, 1);
    }
    const nm = Math.floor(30 * q);
    for (let i = 0; i < nm; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(0.5 + Math.random() * 3);
      this.smoke.emit(pos.x + v.x * 0.3, pos.y + 0.3 + Math.abs(v.y) * 0.3, pos.z + v.z * 0.3, v.x, Math.abs(v.y) + 1.2, v.z, 1.8 + Math.random() * 1.6, radius * 0.25, radius * 0.9, 0.18, 0.16, 0.15, 0.35, 0.33, 0.32, 0.75, -0.4, 1.2);
    }
    const r = this.rings.find((x) => x.life <= 0) || this.rings[0];
    r.m.position.set(pos.x, pos.y + 0.15, pos.z);
    r.m.visible = true;
    r.life = r.max = 0.45;
    r.r = radius * 1.4;
    r.m.material.color.copy(_c).multiplyScalar(3);
  }

  healBurst(pos, radius, color = 0x40ff90) {
    _c.set(color);
    for (let i = 0; i < 50 * this.q.particles; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius;
      this.sparks.emit(pos.x + Math.cos(a) * r, pos.y + 0.2, pos.z + Math.sin(a) * r, 0, 1.5 + Math.random() * 2, 0, 0.8 + Math.random() * 0.5, 0.12, 0.02, _c.r * 3, _c.g * 3, _c.b * 3, _c.r, _c.g, _c.b, 1, -0.5, 0.5);
    }
    const ring = this.rings.find((x) => x.life <= 0) || this.rings[0];
    ring.m.position.set(pos.x, pos.y + 0.1, pos.z);
    ring.m.visible = true;
    ring.life = ring.max = 0.6;
    ring.r = radius;
    ring.m.material.color.copy(_c).multiplyScalar(3);
  }

  spawnFx(pos, color = 0x40c0ff) {
    _c.set(color);
    for (let i = 0; i < 40 * this.q.particles; i++) {
      const a = Math.random() * Math.PI * 2;
      this.sparks.emit(pos.x + Math.cos(a) * 0.6, pos.y + Math.random() * 1.9, pos.z + Math.sin(a) * 0.6, -Math.cos(a) * 0.5, 0.6, -Math.sin(a) * 0.5, 0.6 + Math.random() * 0.4, 0.08, 0.01, _c.r * 3, _c.g * 3, _c.b * 3, _c.r, _c.g, _c.b, 1, 0, 1);
    }
  }

  trail(pos, color, size = 0.12, smoke = true) {
    _c.set(color);
    this.sparks.emit(pos.x, pos.y, pos.z, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, 0.12, size, size * 0.3, _c.r * 4, _c.g * 4, _c.b * 4, _c.r, _c.g * 0.4, _c.b * 0.2, 1, 0, 0);
    if (smoke) this.smoke.emit(pos.x, pos.y, pos.z, (Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4, 0.9 + Math.random() * 0.4, size, size * 4, 0.6, 0.58, 0.55, 0.7, 0.7, 0.7, 0.4, -0.2, 1);
  }

  update(dt) {
    this.sparks.update(dt);
    this.smoke.update(dt);
    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.mesh.visible = false;
        continue;
      }
      if (t.beam) {
        t.mesh.material.opacity = t.life / t.max;
      } else {
        t.travelled += t.speed * dt;
        if (t.travelled >= t.dist) {
          t.mesh.visible = false;
          t.life = 0;
          continue;
        }
      }
      this._placeTracer(t);
    }
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.s.visible = false;
        continue;
      }
      const t = 1 - f.life / f.max;
      f.s.scale.setScalar(f.s0 + (f.s1 - f.s0) * t);
      f.s.material.opacity = 1 - t * t;
    }
    for (const l of this.lights) {
      if (l.life <= 0) {
        l.l.intensity = 0;
        continue;
      }
      l.life -= dt;
      l.l.intensity = Math.max(0, l.i0 * (l.life / l.max));
    }
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.m.visible = false;
        continue;
      }
      const t = 1 - r.life / r.max;
      const s = 0.2 + r.r * Math.sqrt(t);
      r.m.scale.set(s, s, s);
      r.m.material.opacity = (1 - t) * 0.8;
    }
  }

  clear() {
    this.sparks.clear();
    this.smoke.clear();
    for (const t of this.tracers) {
      t.life = 0;
      t.mesh.visible = false;
    }
    this.decals.count = 0;
  }
}
