// Rendering pipeline: one WebGL renderer, N split-screen views (world + first-person viewmodel each),
// HDR post-processing (bloom, ACES tone mapping, SMAA/FXAA).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';

export const QUALITY = {
  low: { label: 'Niedrig', pixelRatio: 0.75, shadows: false, shadowSize: 1024, bloom: false, aa: 'fxaa', particles: 0.35, lights: 3 },
  medium: { label: 'Mittel', pixelRatio: 1.0, shadows: true, shadowSize: 2048, bloom: true, aa: 'fxaa', particles: 0.65, lights: 6 },
  high: { label: 'Hoch', pixelRatio: 1.25, shadows: true, shadowSize: 4096, bloom: true, aa: 'smaa', particles: 1, lights: 10 },
  ultra: { label: 'Ultra', pixelRatio: 2.0, shadows: true, shadowSize: 4096, bloom: true, aa: 'smaa', particles: 1.3, lights: 12 },
};

class MultiViewPass extends Pass {
  constructor(owner) {
    super();
    this.owner = owner;
    this.needsSwap = false;
    this.clear = true;
  }

  render(renderer, writeBuffer, readBuffer) {
    const o = this.owner;
    const rt = this.renderToScreen ? null : readBuffer;
    o.drawViews(renderer, rt);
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
    const c = new EffectComposer(this.r, rt);
    c.setPixelRatio(pr);
    this.viewPass = new MultiViewPass(this);
    c.addPass(this.viewPass);
    this.bloomPass = null;
    if (q.bloom) {
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), this.bloomParams.strength, this.bloomParams.radius, this.bloomParams.threshold);
      c.addPass(this.bloomPass);
    }
    c.addPass(new OutputPass());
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

  drawViews(renderer, rt) {
    const scene = this.scene;
    renderer.setRenderTarget(rt);
    renderer.setScissorTest(false);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    if (!scene) return;
    const W = rt ? rt.width : renderer.domElement.width;
    const H = rt ? rt.height : renderer.domElement.height;
    if (renderer.shadowMap.enabled && this.views.length) {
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
      v.beforeRender?.(v);
      renderer.render(scene, v.camera);
      if (v.vmScene) {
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
