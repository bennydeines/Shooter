// Sky dome, lighting rig, image-based lighting and weather particles for each map theme.
import * as THREE from 'three';

const skyVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}`;

const skyFrag = /* glsl */ `
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform vec3 bottomColor;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform float sunSize;
uniform float sunGlow;
uniform vec3 cloudColor;
uniform float cloudCover;
uniform float cloudSharp;
uniform float stars;
uniform float time;
uniform float horizonSharp;
varying vec3 vDir;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0; float a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return s;
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col;
  if (h > 0.0) {
    float t = pow(clamp(h, 0.0, 1.0), horizonSharp);
    col = mix(horizonColor, topColor, t);
  } else {
    col = mix(horizonColor, bottomColor, clamp(-h * 4.0, 0.0, 1.0));
  }
  float sd = max(dot(d, normalize(sunDir)), 0.0);
  col += sunColor * pow(sd, 6.0) * 0.18 * sunGlow;
  col += sunColor * pow(sd, 64.0) * 0.6 * sunGlow;
  float disc = smoothstep(cos(sunSize), cos(sunSize * 0.85), sd);
  col += sunColor * disc * 12.0;

  if (h > 0.0) {
    vec2 uv = d.xz / (h + 0.12) * 0.6;
    float c = fbm(uv * 1.3 + vec2(time * 0.004, time * 0.002));
    float c2 = fbm(uv * 3.1 - vec2(time * 0.006, 0.0));
    float mask = smoothstep(1.0 - cloudCover, 1.0 - cloudCover + cloudSharp, c * 0.7 + c2 * 0.3);
    mask *= smoothstep(0.0, 0.18, h);
    vec3 lit = cloudColor * (0.75 + 0.6 * pow(sd, 3.0));
    col = mix(col, lit, mask * 0.92);
    if (stars > 0.0) {
      vec2 sp = d.xz / (h + 0.3) * 160.0;
      float st = step(0.996, hash(floor(sp))) * (0.5 + 0.5 * sin(time * 2.0 + hash(floor(sp) + 3.0) * 40.0));
      col += vec3(st) * stars * (1.0 - mask) * smoothstep(0.05, 0.4, h);
    }
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSkyDome(p) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: skyVert,
    fragmentShader: skyFrag,
    uniforms: {
      topColor: { value: new THREE.Color(p.top) },
      horizonColor: { value: new THREE.Color(p.horizon) },
      bottomColor: { value: new THREE.Color(p.bottom ?? p.horizon) },
      sunDir: { value: new THREE.Vector3(...p.sunDir).normalize() },
      sunColor: { value: new THREE.Color(p.sunColor) },
      sunSize: { value: p.sunSize ?? 0.03 },
      sunGlow: { value: p.sunGlow ?? 1 },
      cloudColor: { value: new THREE.Color(p.cloudColor ?? 0xffffff) },
      cloudCover: { value: p.cloudCover ?? 0.4 },
      cloudSharp: { value: p.cloudSharp ?? 0.25 },
      stars: { value: p.stars ?? 0 },
      time: { value: 0 },
      horizonSharp: { value: p.horizonSharp ?? 0.6 },
    },
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  mesh.frustumCulled = false;
  // drawn after all opaque geometry (at depth 1.0), so early-z skips the fbm clouds wherever
  // the world covers the sky
  mesh.renderOrder = 1000;
  mesh.name = 'sky';
  return mesh;
}

// ------------------------------------------------------------------------------------------------
// Weather particles (GPU animated, wrap around the rendering camera)
// ------------------------------------------------------------------------------------------------

const weatherVert = /* glsl */ `
uniform float time;
uniform vec3 camPos;
uniform vec3 boxSize;
uniform vec3 velocity;
uniform float size;
uniform float streak;
attribute float seed;
attribute float tip;
varying float vAlpha;
void main() {
  vec3 p = position + velocity * time * (0.7 + 0.6 * seed);
  p.x += sin(time * 0.7 + seed * 40.0) * streak * 0.0 + sin(time * 0.9 + seed * 31.0) * (1.0 - streak) * 0.8;
  p.z += cos(time * 0.6 + seed * 17.0) * (1.0 - streak) * 0.8;
  vec3 rel = mod(p - camPos + boxSize * 0.5, boxSize) - boxSize * 0.5;
  vec3 wp = camPos + rel;
  if (tip > 0.5) wp -= normalize(velocity) * streak;
  vec4 mv = modelViewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = length(rel);
  vAlpha = smoothstep(boxSize.x * 0.5, boxSize.x * 0.25, dist);
  gl_PointSize = size * 300.0 / max(-mv.z, 0.5);
}`;

const weatherFragPoints = /* glsl */ `
uniform vec3 color;
uniform float opacity;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.1, d) * vAlpha * opacity;
  if (a < 0.01) discard;
  gl_FragColor = vec4(color, a);
}`;

const weatherFragLines = /* glsl */ `
uniform vec3 color;
uniform float opacity;
varying float vAlpha;
void main() {
  gl_FragColor = vec4(color, vAlpha * opacity);
}`;

export function createWeather(type, quality = 1) {
  if (!type) return null;
  const cfg = {
    rain: { count: 5000, box: [40, 26, 40], vel: [1.5, -24, 0.8], color: 0xaabbd0, opacity: 0.35, size: 0.06, streak: 0.55, lines: true },
    snow: { count: 4000, box: [44, 24, 44], vel: [0.8, -2.2, 0.4], color: 0xffffff, opacity: 0.9, size: 0.09, streak: 0, lines: false },
    embers: { count: 1400, box: [50, 24, 50], vel: [0.4, 2.2, 0.2], color: 0xff8a30, opacity: 1.0, size: 0.07, streak: 0, lines: false, additive: true },
    dust: { count: 1200, box: [44, 16, 44], vel: [1.2, 0.05, 0.4], color: 0xffe6b8, opacity: 0.45, size: 0.045, streak: 0, lines: false },
    fireflies: { count: 500, box: [50, 10, 50], vel: [0.1, 0.15, 0.1], color: 0xd6ff7a, opacity: 1.0, size: 0.06, streak: 0, lines: false, additive: true },
  }[type];
  if (!cfg) return null;
  const count = Math.floor(cfg.count * quality);
  const verts = cfg.lines ? 2 : 1;
  const pos = new Float32Array(count * verts * 3);
  const seed = new Float32Array(count * verts);
  const tip = new Float32Array(count * verts);
  for (let i = 0; i < count; i++) {
    const x = Math.random() * cfg.box[0];
    const y = Math.random() * cfg.box[1];
    const z = Math.random() * cfg.box[2];
    const s = Math.random();
    for (let v = 0; v < verts; v++) {
      const k = i * verts + v;
      pos[k * 3] = x;
      pos[k * 3 + 1] = y;
      pos[k * 3 + 2] = z;
      seed[k] = s;
      tip[k] = v;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  g.setAttribute('tip', new THREE.BufferAttribute(tip, 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: weatherVert,
    fragmentShader: cfg.lines ? weatherFragLines : weatherFragPoints,
    uniforms: {
      time: { value: 0 },
      camPos: { value: new THREE.Vector3() },
      boxSize: { value: new THREE.Vector3(...cfg.box) },
      velocity: { value: new THREE.Vector3(...cfg.vel) },
      size: { value: cfg.size },
      streak: { value: cfg.streak },
      color: { value: new THREE.Color(cfg.color) },
      opacity: { value: cfg.opacity },
    },
    transparent: true,
    depthWrite: false,
    blending: cfg.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const obj = cfg.lines ? new THREE.LineSegments(g, mat) : new THREE.Points(g, mat);
  obj.frustumCulled = false;
  obj.renderOrder = 10;
  obj.onBeforeRender = (r, s, cam) => {
    mat.uniforms.camPos.value.copy(cam.position);
  };
  obj.userData.update = (t) => {
    mat.uniforms.time.value = t;
  };
  return obj;
}

// ------------------------------------------------------------------------------------------------
// Full environment setup
// ------------------------------------------------------------------------------------------------

export function setupEnvironment(scene, renderer, theme, mapBounds, quality) {
  const sky = createSkyDome(theme.sky);
  scene.add(sky);
  scene.background = null;

  scene.fog = new THREE.FogExp2(theme.fog.color, theme.fog.density);

  const hemi = new THREE.HemisphereLight(theme.hemi.sky, theme.hemi.ground, theme.hemi.intensity);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(theme.sun.color, theme.sun.intensity);
  const sd = new THREE.Vector3(...theme.sky.sunDir).normalize();
  const cx = (mapBounds.minX + mapBounds.maxX) / 2;
  const cz = (mapBounds.minZ + mapBounds.maxZ) / 2;
  const ext = Math.max(mapBounds.maxX - mapBounds.minX, mapBounds.maxZ - mapBounds.minZ) * 0.5 + 6;
  sun.position.set(cx + sd.x * 120, sd.y * 120, cz + sd.z * 120);
  sun.target.position.set(cx, 0, cz);
  scene.add(sun.target);
  if (quality.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
    const cam = sun.shadow.camera;
    cam.left = -ext;
    cam.right = ext;
    cam.top = ext;
    cam.bottom = -ext;
    cam.near = 1;
    cam.far = 300;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    sun.shadow.radius = 2;
  }
  scene.add(sun);

  // Image based lighting from the sky (+ optional emissive panels for neon reflections)
  const envScene = new THREE.Scene();
  const envSky = createSkyDome({ ...theme.sky, cloudCover: (theme.sky.cloudCover ?? 0.4) * 0.6 });
  envSky.material.uniforms.sunSize.value = 0.08;
  envScene.add(envSky);
  if (theme.envPanels) {
    for (const pnl of theme.envPanels) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(pnl.w, pnl.h), new THREE.MeshBasicMaterial({ color: new THREE.Color(pnl.color).multiplyScalar(pnl.intensity ?? 3), side: THREE.DoubleSide }));
      m.position.set(...pnl.pos);
      m.lookAt(0, pnl.pos[1], 0);
      envScene.add(m);
    }
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(envScene, 0.02);
  scene.environment = envRT.texture;
  scene.environmentIntensity = theme.envIntensity ?? 1;
  pmrem.dispose();
  envSky.geometry.dispose();
  envSky.material.dispose();

  const weather = createWeather(theme.weather, quality.particles);
  if (weather) scene.add(weather);
  const weather2 = theme.weather2 ? createWeather(theme.weather2, quality.particles) : null;
  if (weather2) scene.add(weather2);

  return {
    sky,
    sun,
    hemi,
    weather,
    update(time) {
      sky.material.uniforms.time.value = time;
      if (weather) weather.userData.update(time);
      if (weather2) weather2.userData.update(time);
    },
    dispose() {
      scene.remove(sky, hemi, sun, sun.target);
      if (weather) scene.remove(weather);
      if (weather2) scene.remove(weather2);
      envRT.dispose();
      sun.shadow.map?.dispose();
    },
  };
}
