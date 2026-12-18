// FROSTBITE STATION — polar research outpost under a low sun. Frozen lake with an aircraft wreck in
// the middle, a vehicle hangar in the west, a raised radar platform in the east, research domes.
import * as THREE from 'three';
import { neon, solid } from '../builder.js';
import { composeMatrix } from '../../core/geom.js';

const NOSE = new THREE.ConeGeometry(1.25, 2.6, 24, 1, true);
const RIM = new THREE.TorusGeometry(1.22, 0.12, 6, 18);
const RIM_S = new THREE.TorusGeometry(0.5, 0.08, 6, 14);

export default {
  id: 'arctic',
  name: 'Frostbite Station',
  desc: 'Polarstation im Schneesturm. Eissee mit Flugzeugwrack, Hangar und Radarplattform.',
  bounds: { minX: -44, maxX: 44, minZ: -44, maxZ: 44 },
  theme: {
    sky: {
      top: 0x5f84b4, horizon: 0xdfe8f2, bottom: 0xb8c6d6, sunDir: [0.45, 0.2, 0.55], sunColor: 0xffe2c0,
      sunSize: 0.028, sunGlow: 0.9, cloudColor: 0xeef2f8, cloudCover: 0.62, stars: 0, horizonSharp: 0.25,
    },
    fog: { color: 0xc6d4e4, density: 0.015 },
    hemi: { sky: 0xdce8ff, ground: 0x7a8898, intensity: 1.0 },
    sun: { color: 0xfff0e0, intensity: 2.3 },
    envIntensity: 1.0,
    weather: 'snow',
    exposure: 0.92,
    bloom: { strength: 0.4, radius: 0.45, threshold: 0.92 },
    // color grading (display space): white balance, shadow tint, highlight tint
    grade: { tint: [0.96, 1, 1.05], lift: [0, 0.005, 0.02], gain: [0.98, 1, 1.03], saturation: 0.92, contrast: 1.06, vignette: 0.3 },
    music: 'battle',
  },

  build(b) {
    const RED = 0xff3020;
    const SODIUM = 0xffb060;
    const pineMat = solid(0x1d3528, 0.85, 0);
    const pine = (x, z, s = 1) => {
      b.cyl(x, 0, z, 0.22 * s, 2.2 * s, 'bark', { segments: 8, collide: false });
      for (let i = 0; i < 4; i++) {
        const r = (2.2 - i * 0.45) * s;
        const y = (1.4 + i * 1.35) * s;
        b.cyl(x, y, z, r, 2.2 * s, pineMat, { rTop: 0.05, segments: 9, collide: false });
        b.cyl(x, y + 1.1 * s, z, r * 0.55, 0.7 * s, 'snow', { rTop: 0.05, segments: 9, collide: false, castShadow: false });
      }
      b.blocker(x, 0, z, 0.8 * s, 6 * s, 0.8 * s);
    };

    // ---- ground, drifts
    b.box(0, -1, 0, 110, 1, 110, 'snow');
    for (const [x, z, s] of [[-22, -32, 6], [24, 32, 6], [-38, 26, 5], [38, -24, 6], [12, -18, 4], [-12, 18, 4]]) {
      b.dome(x, -s * 0.94, z, s, 'snow', { collide: false, castShadow: false });
    }
    // packed-snow roads
    b.box(0, 0, 0, 5, 0.04, 88, 'concreteDark', { collide: false, castShadow: false });
    b.box(0, 0, 0, 88, 0.04, 5, 'concreteDark', { collide: false, castShadow: false });

    // ---- boundary: snowy cliffs + pine forest
    const cliff = (x, z, w, d) => {
      const h = 8 + b.rng() * 9;
      b.box(x, -1, z, w, h, d, 'rockSnow', { rotY: b.rand(-0.06, 0.06) });
      b.box(x, h - 1.02, z, w * 0.92, 0.5, d * 0.92, 'snow', { collide: false, rotY: b.rand(-0.05, 0.05) });
      b.rock(x + b.rand(-2, 2), h - 2.5, z + b.rand(-2, 2), b.rand(3, 4.5), 'rockSnow', false);
    };
    for (let p = -52; p < 52; p += 8) {
      if (b.rng() < 0.75) {
        cliff(p + 4, -49 + b.rand(-1, 1), 8.6, 8);
        cliff(-49 + b.rand(-1, 1), p + 4, 8, 8.6);
      }
      if (b.rng() < 0.75) {
        cliff(p + 4, 49 + b.rand(-1, 1), 8.6, 8);
        cliff(49 + b.rand(-1, 1), p + 4, 8, 8.6);
      }
    }
    for (let i = 0; i < 36; i++) {
      const t = -42 + (i % 9) * 10.5 + b.rand(-2, 2);
      const e = (i % 2 ? 1 : -1) * b.rand(44.5, 47);
      const [x, z] = i < 18 ? [t, e] : [e, t];
      pine(x, z, b.rand(1.0, 1.5));
    }
    for (const [x, z, s] of [[-20, -22, 0.9], [22, 21, 1.0], [-38, -10, 0.85], [38, 12, 0.9], [-26, 36, 1.0], [31, -36, 1.0]]) pine(x, z, s);

    // ---- frozen lake (B) with aircraft wreck
    b.box(0, 0, 0, 28, 0.06, 22, 'ice', { castShadow: false });
    b.box(0, 0, 0, 29.5, 0.03, 23.5, 'snow', { collide: false, castShadow: false });
    // ice ridges / pressure plates as cover
    for (const [x, z, w, h, r] of [[-9, -6, 3.2, 1.1, 0.4], [9, 6, 3.2, 1.1, 0.4], [-7, 7, 2.4, 0.9, -0.6], [8, -7, 2.6, 1.0, -0.5], [-12, 1, 2.0, 1.3, 1.2], [12, -1, 2.0, 1.3, 1.2]]) {
      b.box(x, 0.06, z, w, h, 1.0, 'ice', { rotY: r, rotZ: 0.12 });
    }
    // wreck: fuselage, wing, tail
    const fx = 1;
    b.pipe(fx, 1.3, 0, 1.25, 9, 'x', 'white', { collide: true });
    // nose cone with dark cockpit glazing
    b.geo(NOSE, 'white', composeMatrix(fx - 5.8, 1.3, 0, 0, 0, Math.PI / 2, 1, 1, 1));
    b.box(fx - 4.95, 1.72, 0, 1.3, 0.55, 1.75, 'black', { rotZ: -0.42, collide: false });
    b.box(fx - 4.5, 0.06, 0, 2.2, 1.2, 1.6, 'white', { collide: false });
    // torn-off rear end: jagged dark rim and bent skin panels
    b.geo(RIM, 'metalDark', composeMatrix(fx + 4.5, 1.3, 0, 0, Math.PI / 2, 0, 1, 1, 1));
    for (const [y, z, a, l] of [[2.3, 0.6, 0.5, 1.1], [0.6, -0.8, -0.7, 0.9], [1.9, -1.0, 0.9, 0.8], [0.9, 1.0, -0.3, 1.2]]) {
      b.box(fx + 4.9, y, z, l, 0.05, 0.5, 'white', { rotZ: a, rotY: a * 0.6, collide: false });
    }
    // wings: one planted in the ice, one snapped and leaning
    b.box(fx - 0.5, 0.06, 3.6, 2.6, 0.3, 6, 'white', { rotY: 0.2, rotZ: 0.15 });
    b.box(fx - 0.5, 1.0, -3.4, 2.4, 0.25, 4.6, 'white', { rotY: -0.3, rotX: -0.25, collide: false });
    b.box(fx - 0.5, 0.06, -3.4, 2.2, 1.0, 3.4, 'white', { rotY: -0.3 });
    // engine nacelle under the planted wing
    b.pipe(fx - 0.2, 0.6, 4.6, 0.5, 2.4, 'x', 'metal', { collide: true });
    b.geo(RIM_S, 'metalDark', composeMatrix(fx - 1.4, 0.6, 4.6, 0, Math.PI / 2, 0, 1, 1, 1));
    // detached tail section with fin and blinking beacon
    const tx = fx + 8.5;
    b.pipe(tx, 0.95, 2.2, 0.9, 3.2, 'z', 'white', { collide: true });
    b.box(tx, 1.7, 3.0, 0.22, 2.2, 1.6, 'white', { collide: false });
    b.box(tx, 1.75, 2.95, 0.26, 0.5, 1.5, neon(0xff7020, 1.5), { collide: false, castShadow: false });
    b.box(tx, 3.9, 3.0, 0.3, 0.15, 1.0, neon(RED, 5), { collide: false, castShadow: false });
    b.box(tx, 0.9, 0.2, 2.4, 0.08, 0.9, 'white', { rotY: 0.3, rotZ: 0.2, collide: false });
    b.light(tx, 4.3, 3.0, RED, 10, 10, { flicker: 0.5 });
    // livery stripe, cabin windows
    b.box(fx, 1.25, 1.27, 6, 0.18, 0.04, neon(0xff7020, 2), { collide: false, castShadow: false });
    b.box(fx, 1.25, -1.27, 6, 0.18, 0.04, neon(0xff7020, 2), { collide: false, castShadow: false });
    for (let i = 0; i < 5; i++) {
      b.box(fx - 3 + i * 1.4, 1.75, -1.2, 0.5, 0.35, 0.05, 'black', { collide: false, castShadow: false });
      b.box(fx - 3 + i * 1.4, 1.75, 1.2, 0.5, 0.35, 0.05, 'black', { collide: false, castShadow: false });
    }
    // scorch marks and scattered debris on the ice
    for (const [x, z, w, d, r] of [[fx + 2, 1.8, 5, 2.2, 0.3], [fx + 6.5, 0.8, 3.5, 2.8, -0.5], [fx - 3, -1.5, 3, 1.8, 0.8]]) {
      b.box(x, 0.06, z, w, 0.012, d, 'metalDark', { rotY: r, collide: false, castShadow: false });
    }
    for (const [x, z, w, h, d, r] of [[fx + 6.2, -2.4, 0.9, 0.4, 0.6, 0.7], [fx - 2.5, 2.2, 0.6, 0.3, 1.1, 0.2], [fx + 3.2, -2.9, 1.3, 0.12, 0.7, -0.4], [fx + 10.5, -0.6, 0.7, 0.5, 0.7, 1.1]]) {
      b.box(x, 0.06, z, w, h, d, 'metal', { rotY: r, rotZ: 0.2, collide: false });
    }

    // ---- west hangar (A)
    const HX = -32;
    b.building(HX, 0, 0, 16, 7, 22, 'metal', {
      floor: 'concreteDark',
      roof: 'metalDark',
      doors: [{ side: 'e', at: 0, width: 7, height: 5.2 }, { side: 'n', at: 3, width: 2.4 }, { side: 's', at: -3, width: 2.4 }],
      trim: 'containerOrange',
    });
    b.box(HX + 8.05, 5.4, 0, 0.12, 0.3, 7.4, 'hazard', { collide: false, castShadow: false });
    b.car(HX - 2, 0.12, -5.5, 0, 0xd8dde4, 'truck');
    b.car(HX - 3, 0.12, 6, 0.1, 0xe0602a, 'jeep');
    b.container(HX + 1, 0.12, -1, Math.PI / 2, 'containerOrange');
    b.crateStack(HX + 4, 0.12, -8.5, 0.1, 'wood');
    b.crate(HX + 5, 0.12, 8.2, 1.2, 0.4, 'container');
    b.box(HX + 4.5, 0.12, 3.5, 3, 1.0, 1.2, 'metalDark');
    // mezzanine along the west wall
    b.box(HX - 6, 3.2, 0, 3.6, 0.3, 20, 'metal');
    b.stairs(HX - 1.6, 0.12, -9, 5.2, 3.38, 2.4, 'x-', 'metal');
    b.railing(HX - 4.2, -7.6, HX - 4.2, 9.6, 3.5, 'metalDark');
    for (const z of [-8, 0, 8]) b.box(HX - 4.4, 0.12, z, 0.3, 3.1, 0.3, 'metalDark');
    for (const z of [-6, 6]) {
      b.box(HX, 6.6, z, 12, 0.08, 0.3, neon(0xdff0ff, 3), { collide: false, castShadow: false });
    }
    b.light(HX, 5.5, 0, 0xdff0ff, 30, 18);

    // ---- east radar platform (C)
    const RX = 32;
    const RY = 4;
    b.box(RX, RY - 0.4, 0, 13, 0.4, 13, 'metal');
    for (const [ox, oz] of [[-6, -6], [6, -6], [-6, 6], [6, 6], [0, -6], [0, 6]]) b.box(RX + ox, 0, oz, 0.6, RY - 0.4, 0.6, 'metalDark');
    b.stairs(RX - 9, 0, -4.5, 5, RY, 2.4, 'x+', 'metal');
    b.stairs(RX - 9, 0, 4.5, 5, RY, 2.4, 'x+', 'metal');
    b.box(RX - 6.4, RY - 0.3, -4.5, 0.3, 0.3, 2.4, 'metal', { collide: false });
    b.railing(RX - 6.4, -6.4, RX + 6.4, -6.4, RY, 'containerOrange');
    b.railing(RX - 6.4, 6.4, RX + 6.4, 6.4, RY, 'containerOrange');
    b.railing(RX + 6.4, -6.4, RX + 6.4, 6.4, RY, 'containerOrange');
    b.railing(RX - 6.4, -3.2, RX - 6.4, 3.2, RY, 'containerOrange');
    // control hut on the platform
    b.building(RX + 3, RY, 3, 5, 2.8, 4.5, 'containerBlue', { floor: 'metal', roof: 'metalDark', doors: [{ side: 'w', at: 0, width: 2.2 }] });
    b.box(RX + 3, RY + 1.2, 0.72, 2.4, 0.8, 0.05, 'glass', { collide: false, castShadow: false });
    // radar mast + rotating dish
    b.cyl(RX + 3, RY, -3, 0.35, 6.8, 'metalDark', { segments: 8 });
    const dish = new THREE.Group();
    const dm = new THREE.Mesh(new THREE.SphereGeometry(2.4, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.32), new THREE.MeshStandardMaterial({ color: 0xe8ecf0, roughness: 0.45, metalness: 0.3, side: THREE.DoubleSide }));
    dm.rotation.x = Math.PI / 2;
    dm.position.z = 0.6;
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.0, 6), new THREE.MeshStandardMaterial({ color: 0x40464e, metalness: 1, roughness: 0.4 }));
    feed.rotation.x = Math.PI / 2;
    feed.position.z = -0.6;
    const blink = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), neon(RED, 8));
    blink.position.set(0, 0, -1.6);
    dish.add(dm, feed, blink);
    dish.position.set(RX + 3, RY + 7.2, -3);
    dm.castShadow = true;
    b.object(dish, (dt, t) => {
      dish.rotation.y = t * 0.5;
      dish.rotation.x = -0.35;
      blink.visible = t % 1.4 < 0.7;
    });
    // cover on the platform
    b.box(RX - 2, RY, -2.5, 1.4, 1.1, 2.6, 'metalDark');
    b.box(RX + 1, RY, 0.2, 2.4, 1.1, 1.0, 'containerOrange');
    b.light(RX, RY + 3, 0, SODIUM, 20, 14);
    // generator yard under the platform
    b.cyl(RX + 2, 0, -2, 1.0, 2.2, 'containerRed', { segments: 16 });
    b.box(RX - 2, 0, 2, 2.2, 1.6, 1.4, 'metalDark');

    // ---- research domes + team side modules
    for (const s of [-1, 1]) {
      const z0 = s * 30;
      b.dome(-17, 0, z0, 5.5, 'white');
      b.box(-17, 0, z0, 11.6, 0.4, 0.4, 'metalDark', { collide: false });
      b.cyl(-17, 5.3, z0, 0.6, 0.6, 'metalDark', { collide: false });
      b.box(-17, 5.9, z0, 0.2, 0.2, 0.2, neon(RED, 8), { collide: false, castShadow: false });
      b.house(17, z0 + s * 1, 10, 8, 3.6, 'containerBlue', {
        doors: [{ side: s > 0 ? 'n' : 's', at: 2, width: 2.2 }, { side: 'w', at: 0, width: 2.2 }],
        stairs: 'e', up: s > 0 ? -1 : 1, floor: 'metal', roofMat: 'metalDark', parapetMat: 'containerOrange',
      });
      b.box(17, 3.9, z0 + s * 1, 9.4, 0.12, 7.4, 'snow', { collide: false, castShadow: false });
      // fuel tanks and containers
      b.pipe(-4, 1.2, z0 + s * 4, 1.1, 5, 'x', 'containerRed', { collide: true });
      b.box(-4, 0, z0 + s * 4, 4.2, 0.4, 1.6, 'metalDark', { collide: false });
      b.container(6, 0, z0 - s * 3, 0, s > 0 ? 'containerBlue' : 'containerRed');
      b.box(6, 2.6, z0 - s * 3, 5.9, 0.18, 2.3, 'snow', { collide: false, castShadow: false });
      b.lamp(-6, 0, z0 - s * 6, SODIUM, 5.5, s > 0 ? -Math.PI / 2 : Math.PI / 2, true);
    }

    // ---- mid-field: container lanes, sandbag posts, snowmobiles
    b.container(-18, 0, -12, Math.PI / 2, 'containerGreen');
    b.container(18, 0, 12, Math.PI / 2, 'containerOrange');
    b.box(-18, 2.6, -12, 2.3, 0.18, 5.9, 'snow', { collide: false, castShadow: false });
    b.box(18, 2.6, 12, 2.3, 0.18, 5.9, 'snow', { collide: false, castShadow: false });
    b.container(-20, 0, 14, 0.3, 'containerRed', true);
    b.container(20, 0, -14, 0.3, 'containerBlue', true);
    b.sandbags(-6, 0, -16, 3, 0);
    b.sandbags(6, 0, 16, 3, 0);
    b.sandbags(-22, 0, 0, 3, Math.PI / 2);
    b.sandbags(22, 0, 0, 3, Math.PI / 2);
    b.crateStack(-12, 0, -24, 0.3, 'container');
    b.crateStack(12, 0, 24, -0.2, 'container');
    b.barrel(-24, 0, -6, 'containerOrange');
    b.barrel(-24.7, 0, -5.4, 'containerOrange');
    b.barrel(24, 0, 6, 'containerRed');
    b.car(-10, 0, 33, 1.3, 0x303840, 'jeep');
    b.car(10, 0, -33, -1.8, 0xd0d4da, 'jeep');
    // antenna masts
    for (const [x, z] of [[-40, -40], [40, 40], [40, -40], [-40, 40]]) {
      b.cyl(x, 0, z, 0.15, 14, 'metalDark', { segments: 6 });
      b.box(x, 14, z, 0.3, 0.3, 0.3, neon(RED, 8), { collide: false, castShadow: false });
      b.box(x, 0, z, 1.4, 0.3, 1.4, 'concreteDark');
    }
    b.lamp(-12, 0, 12, SODIUM, 5.5, -Math.PI / 4, true);
    b.lamp(12, 0, -12, SODIUM, 5.5, (3 * Math.PI) / 4, true);
    for (let i = 0; i < 14; i++) {
      const x = b.rand(-40, 40);
      const z = b.rand(-40, 40);
      if (Math.abs(x) < 16 && Math.abs(z) < 13) continue;
      if (Math.abs(z) > 34 && Math.abs(x) < 14) continue;
      b.rock(x, 0, z, b.rand(0.5, 1.0), 'rockSnow', false);
    }

    // invisible bounds
    b.blocker(0, -2, -44.5, 100, 40, 1);
    b.blocker(0, -2, 44.5, 100, 40, 1);
    b.blocker(-44.5, -2, 0, 1, 40, 100);
    b.blocker(44.5, -2, 0, 1, 40, 100);

    // ---- gameplay markers
    for (const x of [-10, -5, 0, 5, 10]) {
      b.spawn(x, 0, 40, 0, 0);
      b.spawn(x, 0, -40, Math.PI, 1);
    }
    b.spawn(-28, 0, 39, 0, 0);
    b.spawn(28, 0, 39, 0, 0);
    b.spawn(-28, 0, -39, Math.PI, 1);
    b.spawn(28, 0, -39, Math.PI, 1);
    const ffa = [
      [-30, 0.12, -6], [-28, 0.12, 6], [RX, RY, 3], [27, 0, -10], [27, 0, 10], [-5, 0.06, -5], [6, 0.06, 5],
      [-38, 0, -38], [38, 0, 38], [38, 0, -38], [-38, 0, 38], [0, 0, -26], [0, 0, 26],
      [-26, 0, -22], [26, 0, 22], [-14, 0, 6], [14, 0, -6], [-8, 0, -20], [8, 0, 20],
    ];
    for (const [x, y, z] of ffa) b.spawn(x, y, z, Math.atan2(x, z), -1);

    b.point('A', HX + 1, 0.12, 0, 6);
    b.point('B', 0, 0.06, 7.5, 5.5);
    b.point('C', RX, RY, -1, 5.5);

    b.pickup('health', HX + 5, 0.12, -3);
    b.pickup('health', RX - 2, 0, -2);
    b.pickup('health', -10, 0.06, -3);
    b.pickup('health', 10, 0.06, 3);
    b.pickup('armor', HX - 6, 3.5, 0);
    b.pickup('armor', 0, 0.06, -8);
    b.pickup('weapon', RX + 3, RY, 3, { weapon: 'sniper' });
    b.pickup('weapon', -1, 0.06, 7.5, { weapon: 'minigun' });
    b.pickup('weapon', HX + 4, 0.12, 4, { weapon: 'shotgun' });
    b.pickup('weapon', 17, 4.0, 31, { weapon: 'grenadelauncher' });
    b.pickup('weapon', 17, 4.0, -31, { weapon: 'railgun' });
    b.pickup('ammo', -22, 0, 4);
    b.pickup('ammo', 22, 0, -4);
    b.pickup('ammo', 0, 0, -16);
    b.pickup('ammo', 0, 0, 16);
    b.pickup('grenade', -12, 0, -20);
    b.pickup('grenade', 12, 0, 20);
  },
};
