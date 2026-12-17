// 3D backdrop for menus: a dark hangar showroom with pedestals and live operator models.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CharacterModel, updateSkinMaterials } from '../game/charModel.js';
import { buildWeaponModel } from '../game/weaponModels.js';
import { getMaterial, neon } from '../core/materials.js';

const IDLE = { speed: 0, moveAngle: 0, onGround: true, crouch: 0, pitch: -0.08, sprint: false, kick: 0, reload: -1, melee: -1 };

export class Showroom {
  constructor(renderer) {
    this.renderer = renderer;
    const s = new THREE.Scene();
    this.scene = s;
    s.background = new THREE.Color(0x030508);
    s.fog = new THREE.FogExp2(0x05070c, 0.045);
    const pm = new THREE.PMREMGenerator(renderer.r);
    const envScene = new RoomEnvironment();
    this.envTex = pm.fromScene(envScene, 0.04).texture;
    pm.dispose();
    s.environment = this.envTex;
    s.environmentIntensity = 0.35;

    // floor
    const floorMat = getMaterial('metalDark').clone();
    floorMat.roughness = 0.28;
    floorMat.metalness = 0.85;
    floorMat.color = new THREE.Color(0x3a4048);
    if (floorMat.map) {
      floorMat.map = floorMat.map.clone();
      floorMat.map.repeat.set(10, 10);
      floorMat.map.needsUpdate = true;
    }
    if (floorMat.normalMap) {
      floorMat.normalMap = floorMat.normalMap.clone();
      floorMat.normalMap.repeat.set(10, 10);
      floorMat.normalMap.needsUpdate = true;
    }
    if (floorMat.roughnessMap) {
      floorMat.roughnessMap = floorMat.roughnessMap.clone();
      floorMat.roughnessMap.repeat.set(10, 10);
      floorMat.roughnessMap.needsUpdate = true;
    }
    const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    s.add(floor);
    // grid lines
    const grid = new THREE.GridHelper(80, 40, 0x1a4a58, 0x0e2028);
    grid.position.y = 0.005;
    grid.material.transparent = true;
    grid.material.opacity = 0.5;
    s.add(grid);

    // backdrop wall with neon strips
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x0b0e13, roughness: 0.7, metalness: 0.4, side: THREE.BackSide });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 14, 48, 1, true, Math.PI * 0.6, Math.PI * 0.8), wallMat);
    wall.position.set(0, 7, 2);
    s.add(wall);
    const cols = [0x3ef0ff, 0xff3d81, 0x3ef0ff, 0x9a4dff, 0x3ef0ff];
    for (let i = 0; i < 14; i++) {
      const a = Math.PI * 0.62 + (i / 13) * Math.PI * 0.76;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 9, 0.06), neon(cols[i % cols.length], i % 3 === 0 ? 3.5 : 1.4));
      strip.position.set(Math.sin(a) * 15.8, 5, 2 + Math.cos(a) * 15.8);
      s.add(strip);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(7, 0.03, 8, 128), neon(0x3ef0ff, 2.5));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.02, -2);
    s.add(ring);

    // lights
    s.add(new THREE.HemisphereLight(0x6080a0, 0x101418, 0.6));
    const key = new THREE.DirectionalLight(0xdfe8ff, 1.6);
    key.position.set(4, 8, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -8;
    key.shadow.camera.right = 8;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -8;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    s.add(key);
    const rimA = new THREE.PointLight(0x3ef0ff, 18, 14, 2);
    rimA.position.set(-5, 3, -4);
    const rimB = new THREE.PointLight(0xff3d81, 14, 14, 2);
    rimB.position.set(5, 3, -4);
    s.add(rimA, rimB);

    // pedestals for up to 4 operators
    this.pedestals = [];
    this.slots = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.16, 40), new THREE.MeshStandardMaterial({ color: 0x14181e, metalness: 0.9, roughness: 0.3 }));
      base.position.y = 0.08;
      base.receiveShadow = true;
      base.castShadow = true;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.015, 6, 64), neon(0x3ef0ff, 3));
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.15;
      g.add(base, rim);
      s.add(g);
      this.pedestals.push({ g, rim });
      this.slots.push(null);
    }
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
    this.mode = 'main';
    this.t = 0;
    this.camPos = new THREE.Vector3(0, 1.6, 6);
    this.camLook = new THREE.Vector3(0, 1.1, 0);
    this.layout('main');
  }

  /** Set the operator shown on pedestal i (null to hide). */
  setSlot(i, charDef, skin, weaponId, teamColor = null) {
    const cur = this.slots[i];
    const key = charDef ? `${charDef.id}|${skin.name}|${weaponId}|${teamColor}` : null;
    if (cur && cur.key === key) return;
    if (cur) this.pedestals[i].g.remove(cur.model.root);
    if (!charDef) {
      this.slots[i] = null;
      return;
    }
    const m = new CharacterModel(charDef, skin, teamColor, 1);
    if (weaponId) m.setWeapon(buildWeaponModel(weaponId));
    m.root.position.y = 0.16;
    m.root.rotation.y = Math.PI - 0.35;
    this.pedestals[i].g.add(m.root);
    this.slots[i] = { key, model: m, spin: 0 };
    if (teamColor !== null) this.pedestals[i].rim.material = neon(teamColor, 3);
    else this.pedestals[i].rim.material = neon(0x3ef0ff, 3);
  }

  layout(mode, n = 1) {
    this.mode = mode;
    this.n = n;
    const P = this.pedestals;
    for (let i = 0; i < 4; i++) P[i].g.visible = false;
    if (mode === 'main') {
      P[0].g.visible = true;
      P[0].g.position.set(1.7, 0, 0);
    } else if (mode === 'gallery') {
      P[0].g.visible = true;
      P[0].g.position.set(0.15, 0, 0);
    } else if (mode === 'lobby') {
      for (let i = 0; i < 4; i++) {
        P[i].g.visible = true;
        P[i].g.position.set((i - 1.5) * 2.3, 0, 0);
      }
    }
  }

  update(dt, aspect) {
    this.t += dt;
    const t = this.t;
    const cam = this.camera;
    let pos;
    let look;
    if (this.mode === 'main') {
      const a = Math.sin(t * 0.12) * 0.25;
      pos = new THREE.Vector3(Math.sin(a) * 5.6, 1.55 + Math.sin(t * 0.2) * 0.1, Math.cos(a) * 5.6);
      look = new THREE.Vector3(0.6, 1.15, 0);
      cam.fov = 38;
    } else if (this.mode === 'gallery') {
      pos = new THREE.Vector3(Math.sin(t * 0.1) * 0.3, 1.35, 4.1);
      look = new THREE.Vector3(0.15, 1.05, 0);
      cam.fov = 36;
    } else {
      pos = new THREE.Vector3(0, 2.0, 9.6 / Math.min(1.3, aspect / 1.4));
      look = new THREE.Vector3(0, 1.35, 0);
      cam.fov = 40;
    }
    this.camPos.lerp(pos, Math.min(1, dt * 3));
    this.camLook.lerp(look, Math.min(1, dt * 3));
    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);
    cam.updateProjectionMatrix();
    for (const s of this.slots) {
      if (!s) continue;
      s.model.animate(IDLE, dt);
      s.model.root.rotation.y = Math.PI - 0.35 + Math.sin(t * 0.4 + s.model.root.id) * 0.12 + (this.mode === 'gallery' ? Math.sin(t * 0.25) * 0.5 : 0);
    }
    for (const p of this.pedestals) p.rim.rotation.z = t * 0.3;
    updateSkinMaterials(t);
  }
}
