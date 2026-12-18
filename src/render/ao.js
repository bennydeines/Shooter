// Screen-space ambient occlusion (high/ultra): depth-only hemisphere sampling at half resolution,
// depth-aware blur, multiplied into the HDR image before bloom. Works per split-screen view (each
// pixel uses its own view's camera) and runs before the first-person weapon is drawn, so the
// viewmodel never receives world AO.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const vert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// shared: view lookup and position reconstruction
const common = /* glsl */ `
uniform sampler2D tDepth;
uniform vec4 uViews[4];
uniform mat4 uProjInv[4];
uniform vec2 uProjScale[4];
uniform int uNumViews;
uniform vec2 uTexel; // 1 / full-res size

int viewOf(vec2 uv) {
  int idx = 0;
  for (int i = 0; i < 4; i++) {
    if (i >= uNumViews) break;
    vec4 r = uViews[i];
    if (uv.x >= r.x && uv.x <= r.x + r.z && uv.y >= r.y && uv.y <= r.y + r.w) idx = i;
  }
  return idx;
}

vec4 rectOf(int i) {
  if (i == 1) return uViews[1];
  if (i == 2) return uViews[2];
  if (i == 3) return uViews[3];
  return uViews[0];
}

mat4 projInvOf(int i) {
  if (i == 1) return uProjInv[1];
  if (i == 2) return uProjInv[2];
  if (i == 3) return uProjInv[3];
  return uProjInv[0];
}

vec2 projScaleOf(int i) {
  if (i == 1) return uProjScale[1];
  if (i == 2) return uProjScale[2];
  if (i == 3) return uProjScale[3];
  return uProjScale[0];
}

vec3 viewPos(vec2 uv, vec4 rect, mat4 pinv) {
  // snap to the depth texel centre so position and depth always match (no grazing-angle noise)
  uv = (floor(uv / uTexel + 0.25) + 0.5) * uTexel;
  float d = texture2D(tDepth, uv).x;
  vec2 l = (uv - rect.xy) / rect.zw;
  vec4 p = pinv * vec4(l * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
`;

const aoFrag = /* glsl */ `
${common}
uniform float uRadius;
uniform float uBias;
uniform float uFrame;
varying vec2 vUv;

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

void main() {
  int vi = viewOf(vUv);
  vec4 rect = rectOf(vi);
  mat4 pinv = projInvOf(vi);
  float d = texture2D(tDepth, (floor(vUv / uTexel + 0.25) + 0.5) * uTexel).x;
  if (d >= 0.99999) { gl_FragColor = vec4(1.0, 1e4, 0.0, 1.0); return; }
  vec3 p = viewPos(vUv, rect, pinv);
  // normal from depth, choosing the neighbour on the same surface
  vec2 dx = vec2(uTexel.x, 0.0);
  vec2 dy = vec2(0.0, uTexel.y);
  vec3 px1 = viewPos(vUv + dx, rect, pinv);
  vec3 px0 = viewPos(vUv - dx, rect, pinv);
  vec3 py1 = viewPos(vUv + dy, rect, pinv);
  vec3 py0 = viewPos(vUv - dy, rect, pinv);
  vec3 ddx = abs(px1.z - p.z) < abs(p.z - px0.z) ? px1 - p : p - px0;
  vec3 ddy = abs(py1.z - p.z) < abs(p.z - py0.z) ? py1 - p : p - py0;
  vec3 n = normalize(cross(ddx, ddy));
  if (dot(n, p) > 0.0) n = -n;

  float z = -p.z;
  vec2 rad = projScaleOf(vi) * uRadius / max(z, 0.1) * rect.zw; // radius in texture uv
  // keep the kernel from exploding right in front of the camera
  float m = max(rad.x / rect.z, rad.y / rect.w);
  if (m > 0.12) rad *= 0.12 / m;
  float ang = ign(gl_FragCoord.xy + uFrame * 5.588) * 6.2831853;
  float occ = 0.0;
  const int N = SAMPLES;
  for (int i = 0; i < N; i++) {
    float t = (float(i) + 0.5) / float(N);
    float a = ang + float(i) * 2.3999632; // golden angle spiral
    vec2 o = vec2(cos(a), sin(a)) * t;
    vec2 suv = clamp(vUv + o * rad, rect.xy + uTexel, rect.xy + rect.zw - uTexel);
    vec3 s = viewPos(suv, rect, pinv);
    vec3 v = s - p;
    float vv = dot(v, v);
    float vn = dot(v, n);
    float fall = clamp(1.0 - vv / (uRadius * uRadius), 0.0, 1.0);
    occ += max(0.0, vn / sqrt(vv + 1e-4) - uBias) * fall;
  }
  float ao = clamp(1.0 - occ / float(N) * 2.2, 0.0, 1.0);
  // fade out in the distance (fog hides it anyway)
  ao = mix(ao, 1.0, smoothstep(28.0, 55.0, z));
  gl_FragColor = vec4(ao, z, 0.0, 1.0);
}`;

const blurFrag = /* glsl */ `
uniform sampler2D tAO;
uniform vec2 uDir; // texel step in the AO target
varying vec2 vUv;
void main() {
  vec2 c = texture2D(tAO, vUv).rg;
  float sum = c.r;
  float wsum = 1.0;
  for (int i = -3; i <= 3; i++) {
    if (i == 0) continue;
    vec2 s = texture2D(tAO, vUv + uDir * float(i)).rg;
    float w = exp(-float(i * i) * 0.12) * (1.0 - smoothstep(0.0, 0.06 * c.g + 0.05, abs(s.g - c.g)));
    sum += s.r * w;
    wsum += w;
  }
  gl_FragColor = vec4(sum / wsum, c.g, 0.0, 1.0);
}`;

const compFrag = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tAO;
uniform float uIntensity;
varying vec2 vUv;
void main() {
  vec4 col = texture2D(tColor, vUv);
  float ao = texture2D(tAO, vUv).r;
  col.rgb *= mix(1.0, ao, uIntensity);
  gl_FragColor = col;
}`;

export class AOPass extends Pass {
  constructor(owner, { samples = 10, radius = 0.7, intensity = 0.85 } = {}) {
    super();
    this.owner = owner;
    this.needsSwap = true;
    const rtOpts = { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rtA = new THREE.WebGLRenderTarget(1, 1, rtOpts);
    this.rtB = new THREE.WebGLRenderTarget(1, 1, rtOpts);
    const views = [0, 1, 2, 3].map(() => new THREE.Vector4());
    this.aoMat = new THREE.ShaderMaterial({
      defines: { SAMPLES: samples },
      uniforms: {
        tDepth: { value: null },
        uViews: { value: views },
        uProjInv: { value: [0, 1, 2, 3].map(() => new THREE.Matrix4()) },
        uProjScale: { value: [0, 1, 2, 3].map(() => new THREE.Vector2(1, 1)) },
        uNumViews: { value: 1 },
        uTexel: { value: new THREE.Vector2() },
        uRadius: { value: radius },
        uBias: { value: 0.12 },
        uFrame: { value: 0 },
      },
      vertexShader: vert,
      fragmentShader: aoFrag,
      depthTest: false,
      depthWrite: false,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tAO: { value: null }, uDir: { value: new THREE.Vector2() } },
      vertexShader: vert,
      fragmentShader: blurFrag,
      depthTest: false,
      depthWrite: false,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null }, tAO: { value: null }, uIntensity: { value: intensity } },
      vertexShader: vert,
      fragmentShader: compFrag,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(null);
  }

  setSize(w, h) {
    const hw = Math.max(1, Math.round(w / 2));
    const hh = Math.max(1, Math.round(h / 2));
    this.rtA.setSize(hw, hh);
    this.rtB.setSize(hw, hh);
    this.aoMat.uniforms.uTexel.value.set(1 / Math.max(1, w), 1 / Math.max(1, h));
  }

  render(renderer, writeBuffer, readBuffer) {
    const views = this.owner.views;
    const u = this.aoMat.uniforms;
    const n = Math.min(4, views.length);
    u.uNumViews.value = Math.max(1, n);
    for (let i = 0; i < n; i++) {
      const v = views[i];
      const r = v.rect || { x: 0, y: 0, w: 1, h: 1 };
      u.uViews.value[i].set(r.x, 1 - r.y - r.h, r.w, r.h);
      u.uProjInv.value[i].copy(v.camera.projectionMatrixInverse);
      const e = v.camera.projectionMatrix.elements;
      u.uProjScale.value[i].set(e[0] * 0.5, e[5] * 0.5);
    }
    u.uFrame.value = (u.uFrame.value + 1) % 64;
    u.tDepth.value = readBuffer.depthTexture;
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    // AO at half resolution
    this.quad.material = this.aoMat;
    renderer.setRenderTarget(this.rtA);
    this.quad.render(renderer);
    // depth-aware blur
    this.quad.material = this.blurMat;
    this.blurMat.uniforms.tAO.value = this.rtA.texture;
    this.blurMat.uniforms.uDir.value.set(1 / this.rtA.width, 0);
    renderer.setRenderTarget(this.rtB);
    this.quad.render(renderer);
    this.blurMat.uniforms.tAO.value = this.rtB.texture;
    this.blurMat.uniforms.uDir.value.set(0, 1 / this.rtA.height);
    renderer.setRenderTarget(this.rtA);
    this.quad.render(renderer);
    // composite into the HDR image
    this.quad.material = this.compMat;
    this.compMat.uniforms.tColor.value = readBuffer.texture;
    this.compMat.uniforms.tAO.value = this.rtA.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
    renderer.autoClear = prevAutoClear;
  }

  dispose() {
    this.rtA.dispose();
    this.rtB.dispose();
    this.aoMat.dispose();
    this.blurMat.dispose();
    this.compMat.dispose();
    this.quad.dispose();
  }
}
