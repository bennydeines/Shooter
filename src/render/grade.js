// Final pass: tone mapping + sRGB (like OutputPass) plus per-map color grading, per-view vignette,
// optional subtle chromatic aberration and dithering against banding. Replaces OutputPass at the
// same cost (one full-screen pass).
import * as THREE from 'three';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const vert = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
attribute vec3 position;
attribute vec2 uv;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const frag = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform vec3 uTint;
uniform vec3 uLift;
uniform vec3 uGamma;
uniform vec3 uGain;
uniform float uSat;
uniform float uContrast;
uniform float uVignette;
uniform float uCA;
uniform float uTime;
uniform vec4 uViews[4];
uniform int uNumViews;
varying vec2 vUv;

#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 toneMap(vec3 c) {
  #if defined( ACES_FILMIC_TONE_MAPPING )
    return ACESFilmicToneMapping(c);
  #elif defined( AGX_TONE_MAPPING )
    return AgXToneMapping(c);
  #elif defined( NEUTRAL_TONE_MAPPING )
    return NeutralToneMapping(c);
  #elif defined( REINHARD_TONE_MAPPING )
    return ReinhardToneMapping(c);
  #elif defined( CINEON_TONE_MAPPING )
    return CineonToneMapping(c);
  #elif defined( LINEAR_TONE_MAPPING )
    return LinearToneMapping(c);
  #else
    return c;
  #endif
}

void main() {
  // which split-screen view is this pixel in -> local coordinates for vignette / aberration
  vec4 rect = vec4(0.0, 0.0, 1.0, 1.0);
  for (int i = 0; i < 4; i++) {
    if (i >= uNumViews) break;
    vec4 r = uViews[i];
    if (vUv.x >= r.x && vUv.x <= r.x + r.z && vUv.y >= r.y && vUv.y <= r.y + r.w) rect = r;
  }
  vec2 local = (vUv - rect.xy) / rect.zw;
  vec2 d = local - 0.5;
  float r2 = dot(d, d);

  vec3 hdr;
  #ifdef USE_CA
    // lateral chromatic aberration, stronger towards the corners, clamped to the own view
    vec2 off = d * r2 * uCA * rect.zw;
    vec2 lo = rect.xy + 0.001;
    vec2 hi = rect.xy + rect.zw - 0.001;
    hdr.r = texture2D(tDiffuse, clamp(vUv + off, lo, hi)).r;
    hdr.g = texture2D(tDiffuse, vUv).g;
    hdr.b = texture2D(tDiffuse, clamp(vUv - off, lo, hi)).b;
  #else
    hdr = texture2D(tDiffuse, vUv).rgb;
  #endif

  vec3 c = toneMap(hdr * uTint);
  vec4 o = vec4(clamp(c, 0.0, 1.0), 1.0);
  #ifdef SRGB_TRANSFER
    o = sRGBTransferOETF(o);
  #endif
  c = o.rgb;

  // lift / gamma / gain (display space)
  c = c * uGain + uLift * (1.0 - c);
  c = pow(max(c, vec3(0.0)), 1.0 / uGamma);
  // contrast around mid grey, saturation
  c = (c - 0.5) * uContrast + 0.5;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat);
  // vignette (per view)
  c *= 1.0 - uVignette * smoothstep(0.1, 0.62, r2 * 1.6);
  // dither: removes banding in dark fog / sky gradients
  c += (hash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

export const DEFAULT_GRADE = {
  tint: [1, 1, 1],
  lift: [0, 0, 0],
  gamma: [1, 1, 1],
  gain: [1, 1, 1],
  saturation: 1.05,
  contrast: 1.04,
  vignette: 0.28,
};

export class GradePass extends OutputPass {
  constructor(owner, ca = 0) {
    super();
    this.owner = owner;
    this.uniforms = {
      tDiffuse: { value: null },
      toneMappingExposure: { value: 1 },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uLift: { value: new THREE.Vector3() },
      uGamma: { value: new THREE.Vector3(1, 1, 1) },
      uGain: { value: new THREE.Vector3(1, 1, 1) },
      uSat: { value: 1 },
      uContrast: { value: 1 },
      uVignette: { value: 0.25 },
      uCA: { value: ca },
      uTime: { value: 0 },
      uViews: { value: [new THREE.Vector4(0, 0, 1, 1), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
      uNumViews: { value: 1 },
    };
    this.material.dispose();
    this.material = new THREE.RawShaderMaterial({ name: 'GradeShader', uniforms: this.uniforms, vertexShader: vert, fragmentShader: frag });
    this._fsQuad.material = this.material;
    this._ca = ca;
    this.setGrade(null);
  }

  setGrade(g) {
    const p = { ...DEFAULT_GRADE, ...(g || {}) };
    const u = this.uniforms;
    u.uTint.value.fromArray(p.tint);
    u.uLift.value.fromArray(p.lift);
    u.uGamma.value.fromArray(p.gamma);
    u.uGain.value.fromArray(p.gain);
    u.uSat.value = p.saturation;
    u.uContrast.value = p.contrast;
    u.uVignette.value = p.vignette;
  }

  render(renderer, writeBuffer, readBuffer, dt, mask) {
    const u = this.uniforms;
    u.uTime.value = (u.uTime.value + 0.618) % 1000;
    const views = this.owner.views;
    const n = Math.min(4, views.length);
    u.uNumViews.value = Math.max(1, n);
    if (!n) u.uViews.value[0].set(0, 0, 1, 1);
    for (let i = 0; i < n; i++) {
      const r = views[i].rect || { x: 0, y: 0, w: 1, h: 1 };
      // uv origin is bottom-left; rects are top-left based
      u.uViews.value[i].set(r.x, 1 - r.y - r.h, r.w, r.h);
    }
    const hadDefines = this._toneMapping === renderer.toneMapping && this._outputColorSpace === renderer.outputColorSpace;
    super.render(renderer, writeBuffer, readBuffer, dt, mask);
    if (!hadDefines && this._ca > 0) {
      // OutputPass rebuilt its defines: keep ours
      this.material.defines.USE_CA = '';
      this.material.needsUpdate = true;
    }
  }
}
