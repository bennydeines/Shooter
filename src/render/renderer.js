// Rendering pipeline: one WebGL renderer, N split-screen views (world + first-person viewmodel each),
// HDR post-processing (bloom, ACES tone mapping, SMAA/FXAA).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GradePass } from './grade.js';
import { AOPass } from './ao.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';

export const QUALITY = {
  // lights = point-light slots for map lights, fxLights = pooled lights for muzzle flashes/explosions
  low: { label: 'Niedrig', pixelRatio: 0.75, shadows: false, shadowSize: 1024, bloom: false, aa: 'fxaa', particles: 0.35, lights: 2, fxLights: 1 },
  medium: { label: 'Mittel', pixelRatio: 1.0, shadows: true, shadowSize: 2048, bloom: true, aa: 'fxaa', particles: 0.65, lights: 4, fxLights: 2 },
  high: { label: 'Hoch', pixelRatio: 1.25, shadows: true, shadowSize: 4096, bloom: true, aa: 'smaa', particles: 1, lights: 6, fxLights: 3, ao: { samples: 8, radius: 0.7, intensity: 0.9 } },
  ultra: { label: 'Ultra', pixelRatio: 2.0, shadows: true, shadowSize: 4096, bloom: true, aa: 'smaa', particles: 1.3, lights: 8, fxLights: 4, ao: { samples: 12, radius: 0.8, intensity: 1.0 } },
};

class MultiViewPass extends Pass {
  // part: 'world' (shadows + scene per view), 'vm' (first-person weapons) or 'all'
  constructor(owner, part = 'all') {
    super();
    this.owner = owner;
    this.part = part;
    this.needsSwap = false;
    this.clear = true;
  }

  render(renderer, writeBuffer, readBuffer) {
    const rt = this.renderToScreen ? null : readBuffer;
    this.owner.drawViews(renderer, rt, this.part);
  }
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const r = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      alpha: false,
    });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.autoClear = false;
    this.r = r;
    this.views = [];
    this.scene = null;
    this.quality = QUALITY.high;
    this.renderScale = 1;
    this.composer = null;
    this.bloomParams = { strength: 0.8, radius: 0.5, threshold: 0.85 };
    this._size = new THREE.Vector2();
    this.split2 = 'h';
    this.prepass = null;
    this.usePrepass = true;
    this.gradeParams = null;
    // tiny all-layer camera used to refresh the shadow map once per frame, so every caster
    // (including bodies hidden from their own first-person view) casts shadows in all views
    this.shadowCam = new THREE.PerspectiveCamera(1, 1, 0.001, 0.002);
    this.shadowCam.position.set(0, -5000, 0);
    this.shadowCam.layers.enableAll();
    this.shadowCam.updateMatrixWorld();
    this.setQuality('high');
    window.addEventListener('resize', () => this.resize());
  }

  setQuality(name) {
    this.qualityName = QUALITY[name] ? name : 'high';
    this.quality = QUALITY[this.qualityName];
    this.r.shadowMap.enabled = this.quality.shadows;
    this.buildComposer();
    this.resize();
  }

  setGrade(g) {
    this.gradeParams = g || null;
    this.gradePass?.setGrade(this.gradeParams);
  }

  setBloom(p) {
    if (p) Object.assign(this.bloomParams, p);
    if (this.bloomPass) {
      this.bloomPass.strength = this.bloomParams.strength;
      this.bloomPass.radius = this.bloomParams.radius;
      this.bloomPass.threshold = this.bloomParams.threshold;
    }
  }

  buildComposer() {
    if (this.composer) this.composer.dispose();
    const q = this.quality;
    const size = this.r.getSize(this._size);
    const pr = this.pixelRatio();
    const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x * pr), Math.max(1, size.y * pr), {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    // depth texture for screen-space AO (the composer clones it for its second buffer)
    if (q.ao) rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height);
    const c = new EffectComposer(this.r, rt);
    c.setPixelRatio(pr);
    this.aoPass = null;
    if (q.ao) {
      // world -> AO -> weapons, so the viewmodel never gets world occlusion
      c.addPass(new MultiViewPass(this, 'world'));
      this.aoPass = new AOPass(this, q.ao);
      c.addPass(this.aoPass);
      c.addPass(new MultiViewPass(this, 'vm'));
    } else {
      c.addPass(new MultiViewPass(this, 'all'));
    }
    this.bloomPass = null;
    if (q.bloom) {
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), this.bloomParams.strength, this.bloomParams.radius, this.bloomParams.threshold);
      c.addPass(this.bloomPass);
    }
    // tone mapping + color grading + vignette (+ subtle chromatic aberration on high/ultra)
    this.gradePass = new GradePass(this, { high: 0.006, ultra: 0.008 }[this.qualityName] || 0);
    this.gradePass.setGrade(this.gradeParams);
    c.addPass(this.gradePass);
    if (q.aa === 'smaa') c.addPass(new SMAAPass());
    else if (q.aa === 'fxaa') c.addPass(new FXAAPass());
    this.composer = c;
  }

  pixelRatio() {
    return Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio) * this.renderScale;
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = this.pixelRatio();
    this.r.setPixelRatio(pr);
    this.r.setSize(w, h, false);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
    }
    this.layoutViews();
  }

  /** views: [{ camera, vmScene, vmCamera }] — layout is computed from count. */
  setViews(views) {
    this.views = views;
    this.layoutViews();
  }

  layoutViews() {
    const n = this.views.length;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const rects = layoutFor(n, W, H, this.split2);
    this.views.forEach((v, i) => {
      v.rect = rects[i];
      const aspect = (rects[i].w * W) / Math.max(1, rects[i].h * H);
      v.camera.aspect = aspect;
      v.camera.updateProjectionMatrix();
      if (v.vmCamera) {
        v.vmCamera.aspect = aspect;
        v.vmCamera.updateProjectionMatrix();
      }
    });
    this.onLayout?.(this.views);
  }

  // ------------------------------------------------------------------------------------------
  // Static shadow cache: casters flagged userData.staticShadow (the merged map geometry) are drawn
  // into the sun's shadow map once and the depth is kept in a side buffer. Every frame the shadow
  // pass starts by blitting that depth back (from a tiny "restore" mesh that is traversed first)
  // and then only renders the dynamic casters (characters, pickups, props) on top.
  // ------------------------------------------------------------------------------------------

  setShadowCache(light, scene = this.scene) {
    const old = this.shadowCache;
    if (old) {
      old.restore.removeFromParent();
      old.restore.geometry.dispose();
      old.restore.material.dispose();
      old.rt?.dispose();
      for (const o of old.statics) o.castShadow = true;
      this.shadowCache = null;
    }
    if (!light || !light.castShadow || !scene) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const restore = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    restore.name = 'shadowRestore';
    restore.frustumCulled = false;
    restore.castShadow = true;
    restore.layers.set(31); // only the all-layer shadow camera sees it
    const sc = { light, restore, rt: null, statics: [], dirty: true };
    restore.onBeforeShadow = () => {
      const map = light.shadow.map;
      if (sc.dirty || !sc.rt || !map || map.width !== sc.rt.width || map.height !== sc.rt.height) {
        sc.dirty = true;
        return;
      }
      this._blitDepth(sc.rt, map);
    };
    // must be the first caster the shadow pass visits
    scene.add(restore);
    scene.children.splice(scene.children.indexOf(restore), 1);
    scene.children.unshift(restore);
    this.shadowCache = sc;
  }

  // ------------------------------------------------------------------------------------------
  // Depth pre-pass for the static map geometry: proxies share the merged geometries and only
  // write depth, so the expensive PBR shading later runs once per pixel instead of once per layer
  // of overdraw (early-z). Pushed back slightly with polygon offset to avoid z-fighting.
  // ------------------------------------------------------------------------------------------

  setPrepass(meshes) {
    if (this.prepass) {
      for (const m of this.prepass.mats.values()) m.dispose();
      this.prepass = null;
    }
    if (!meshes || !meshes.length) return;
    const scene = new THREE.Scene();
    scene.matrixWorldAutoUpdate = false;
    const mats = new Map();
    const matFor = (side) => {
      if (!mats.has(side)) mats.set(side, new THREE.MeshBasicMaterial({ colorWrite: false, side, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }));
      return mats.get(side);
    };
    for (const src of meshes) {
      const m = src.material;
      if (Array.isArray(m) || m.transparent || m.opacity < 1 || m.alphaTest > 0 || m.colorWrite === false || m.depthWrite === false || m.isShaderMaterial) continue;
      const proxy = src.isInstancedMesh ? new THREE.InstancedMesh(src.geometry, matFor(m.side), src.count) : new THREE.Mesh(src.geometry, matFor(m.side));
      if (src.isInstancedMesh) {
        proxy.instanceMatrix = src.instanceMatrix;
        proxy.boundingSphere = src.boundingSphere;
      }
      src.updateWorldMatrix(true, false);
      proxy.matrixAutoUpdate = false;
      proxy.matrix.copy(src.matrixWorld);
      proxy.matrixWorld.copy(src.matrixWorld);
      proxy.frustumCulled = src.frustumCulled;
      scene.add(proxy);
    }
    this.prepass = { scene, mats };
  }

  _blitDepth(src, dst) {
    const r = this.r;
    const gl = r.getContext();
    const P = r.properties;
    const sf = P.get(src).__webglFramebuffer;
    const df = P.get(dst).__webglFramebuffer;
    if (!sf || !df) return false;
    r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, sf);
    r.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, df);
    gl.blitFramebuffer(0, 0, src.width, src.height, 0, 0, dst.width, dst.height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    return true;
  }

  _bakeShadowCache(renderer, scene) {
    const sc = this.shadowCache;
    for (const o of sc.statics) o.castShadow = true;
    sc.statics.length = 0;
    const toggled = [];
    scene.traverse((o) => {
      if (!o.castShadow) return;
      if (o.userData.staticShadow) sc.statics.push(o);
      else {
        o.castShadow = false;
        toggled.push(o);
      }
    });
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, this.shadowCam);
    for (const o of toggled) o.castShadow = true;
    const map = sc.light.shadow.map;
    if (!map) return;
    if (!sc.rt || sc.rt.width !== map.width || sc.rt.height !== map.height) {
      sc.rt?.dispose();
      const rt = new THREE.WebGLRenderTarget(map.width, map.height, { format: THREE.RedFormat, type: THREE.UnsignedByteType, generateMipmaps: false });
      rt.depthTexture = new THREE.DepthTexture(map.width, map.height, map.depthTexture.type);
      rt.depthTexture.format = map.depthTexture.format;
      renderer.initRenderTarget(rt);
      sc.rt = rt;
    }
    if (this._blitDepth(map, sc.rt)) {
      for (const o of sc.statics) o.castShadow = false;
      sc.dirty = false;
    }
  }

  drawViews(renderer, rt, part = 'all') {
    const scene = this.scene;
    const world = part !== 'vm';
    const vm = part !== 'world';
    renderer.setRenderTarget(rt);
    renderer.setScissorTest(false);
    if (world) {
      renderer.setClearColor(0x000000, 1);
      renderer.clear(true, true, false);
    }
    if (!scene) return;
    const W = rt ? rt.width : renderer.domElement.width;
    const H = rt ? rt.height : renderer.domElement.height;
    if (world && renderer.shadowMap.enabled && this.views.length) {
      renderer.shadowMap.needsUpdate = true;
      if (rt) {
        rt.viewport.set(0, 0, 1, 1);
        rt.scissor.set(0, 0, 1, 1);
        rt.scissorTest = true;
        renderer.setRenderTarget(rt);
      } else {
        renderer.setViewport(0, 0, 1, 1);
        renderer.setScissor(0, 0, 1, 1);
        renderer.setScissorTest(true);
      }
      if (this.shadowCache?.dirty) this._bakeShadowCache(renderer, scene);
      renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, this.shadowCam);
    }
    for (const v of this.views) {
      const x = Math.round(v.rect.x * W);
      const y = Math.round((1 - v.rect.y - v.rect.h) * H);
      const w = Math.round(v.rect.w * W);
      const h = Math.round(v.rect.h * H);
      if (rt) {
        rt.viewport.set(x, y, w, h);
        rt.scissor.set(x, y, w, h);
        rt.scissorTest = true;
        renderer.setRenderTarget(rt);
      } else {
        const pr = renderer.getPixelRatio();
        renderer.setViewport(x / pr, y / pr, w / pr, h / pr);
        renderer.setScissor(x / pr, y / pr, w / pr, h / pr);
        renderer.setScissorTest(true);
      }
      if (world) {
        v.beforeRender?.(v);
        if (this.prepass && this.usePrepass) renderer.render(this.prepass.scene, v.camera);
        renderer.render(scene, v.camera);
      }
      if (vm && v.vmScene) {
        renderer.clearDepth();
        renderer.render(v.vmScene, v.vmCamera);
      }
    }
    if (rt) {
      rt.viewport.set(0, 0, rt.width, rt.height);
      rt.scissor.set(0, 0, rt.width, rt.height);
      rt.scissorTest = false;
      renderer.setRenderTarget(rt);
    } else {
      renderer.setScissorTest(false);
    }
  }

  render(dt) {
    if (this.composer) this.composer.render(dt);
  }
}

/** Normalized rects (x,y from top-left) for n split-screen views. */
export function layoutFor(n, W = 16, H = 9, split2 = 'h') {
  if (n <= 1) return [{ x: 0, y: 0, w: 1, h: 1 }];
  if (n === 2) {
    // 'h' = stacked (top/bottom, wide views), 'v' = side by side
    if (split2 === 'v' || W / H > 2.6) return [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }];
    return [{ x: 0, y: 0, w: 1, h: 0.5 }, { x: 0, y: 0.5, w: 1, h: 0.5 }];
  }
  if (n === 3) {
    return [{ x: 0, y: 0, w: 0.5, h: 0.5 }, { x: 0.5, y: 0, w: 0.5, h: 0.5 }, { x: 0.25, y: 0.5, w: 0.5, h: 0.5 }];
  }
  return [
    { x: 0, y: 0, w: 0.5, h: 0.5 },
    { x: 0.5, y: 0, w: 0.5, h: 0.5 },
    { x: 0, y: 0.5, w: 0.5, h: 0.5 },
    { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
  ];
}
