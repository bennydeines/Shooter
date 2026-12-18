// DUST CITADEL — golden-hour desert outpost. A walled citadel with a gallery in the middle, a bazaar
// street in the west, a ruined sun temple on a raised terrace in the east, canyon walls all around.
import * as THREE from 'three';
import { neon, cloth } from '../builder.js';

export default {
  id: 'desert',
  name: 'Dust Citadel',
  desc: 'Wüstenfestung zur goldenen Stunde. Zitadelle, Basar und Tempelterrasse.',
  bounds: { minX: -44, maxX: 44, minZ: -44, maxZ: 44 },
  theme: {
    sky: {
      top: 0x3f74b8, horizon: 0xffc58a, bottom: 0x9a7650, sunDir: [-0.62, 0.3, -0.42], sunColor: 0xffc27a,
      sunSize: 0.03, sunGlow: 1.3, cloudColor: 0xffd2a8, cloudCover: 0.28, stars: 0, horizonSharp: 0.3,
    },
    fog: { color: 0xd9ae84, density: 0.0085 },
    hemi: { sky: 0xffe2bc, ground: 0x8a5e3c, intensity: 0.95 },
    sun: { color: 0xffd3a0, intensity: 3.1 },
    envIntensity: 0.95,
    weather: 'dust',
    exposure: 1.0,
    bloom: { strength: 0.45, radius: 0.45, threshold: 0.9 },
    // color grading (display space): white balance, shadow tint, highlight tint
    grade: { tint: [1.04, 1, 0.94], lift: [0, 0.01, 0.025], gain: [1.04, 1, 0.93], saturation: 1.06, contrast: 1.1, vignette: 0.3 },
    music: 'battle',
  },

  build(b) {
    const TORCH = 0xff9a40;
    // ---- ground & paving
    b.box(0, -1, 0, 110, 1, 110, 'sand');
    b.box(0, 0, 0, 30, 0.08, 30, 'sandstoneDark', { castShadow: false });
    b.box(0, 0, 0, 6, 0.1, 88, 'sandstoneDark', { castShadow: false, collide: false });
    b.box(0, 0, 0, 88, 0.1, 6, 'sandstoneDark', { castShadow: false, collide: false });
    // dunes (visual mounds)
    for (const [x, z, s] of [[-24, -30, 7], [26, 30, 6], [-36, 30, 5], [36, -30, 6], [-14, 36, 4], [14, -36, 4]]) {
      b.dome(x, -s * 0.95, z, s, 'sand', { collide: false, castShadow: false });
    }

    // ---- canyon walls (boundary)
    const cliff = (x, z, w, d) => {
      const h = 9 + b.rng() * 11;
      const m = b.rng() < 0.6 ? 'rockSand' : 'rockRed';
      b.box(x, -1, z, w, h, d, m, { rotY: b.rand(-0.06, 0.06) });
      b.rock(x + b.rand(-2, 2), h - 3, z + b.rand(-2, 2), b.rand(3.5, 5.5), m, false);
    };
    for (let p = -52; p < 52; p += 8) {
      cliff(p + 4, -49 + b.rand(-1, 1), 8.6, 8);
      cliff(p + 4, 49 + b.rand(-1, 1), 8.6, 8);
      cliff(-49 + b.rand(-1, 1), p + 4, 8, 8.6);
      cliff(49 + b.rand(-1, 1), p + 4, 8, 8.6);
    }
    // boulders at the foot of the canyon walls
    for (let i = 0; i < 32; i++) {
      const t = -42 + (i % 8) * 12 + b.rand(-3, 3);
      const e = 44.2 * (i % 2 ? 1 : -1);
      const [x, z] = i < 16 ? [t, e] : [e, t];
      b.rock(x, -0.5, z, b.rand(1.4, 2.6), b.rng() < 0.6 ? 'rockSand' : 'rockRed');
    }

    // ---- central citadel (B)
    const CW = 22;
    b.building(0, 0.08, 0, CW, 4.4, CW, 'sandstone', {
      wall: 0.8,
      roof: false,
      floor: 'sandstoneDark',
      doors: [
        { side: 'n', at: 0, width: 3.4, height: 3.2 },
        { side: 's', at: 0, width: 3.4, height: 3.2 },
        { side: 'w', at: 8.7, width: 2.2, height: 2.8 },
        { side: 'e', at: -8.7, width: 2.2, height: 2.8 },
      ],
    });
    // crenellations
    for (let i = -5; i <= 5; i++) {
      for (const s of [-1, 1]) {
        if (i % 2 === 0) continue;
        b.box(i * 2, 4.48, s * (CW / 2 - 0.4), 1.1, 0.7, 0.9, 'sandstone', { collide: false });
        b.box(s * (CW / 2 - 0.4), 4.48, i * 2, 0.9, 0.7, 1.1, 'sandstone', { collide: false });
      }
    }
    // corner towers
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const tx = sx * (CW / 2);
      const tz = sz * (CW / 2);
      b.box(tx, 0, tz, 3.6, 7.2, 3.6, 'sandstoneDark');
      b.box(tx, 7.2, tz, 4.2, 0.4, 4.2, 'sandstone', { collide: false });
      for (const [ox, oz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) b.box(tx + ox, 7.6, tz + oz, 0.9, 0.8, 0.9, 'sandstone', { collide: false });
      b.box(tx - sx * 1.81, 4.2, tz, 0.04, 1.4, 0.5, 'black', { collide: false, castShadow: false });
    }
    // inner dais with well
    const DY = 0.48;
    b.box(0, 0.08, 0, 7, 0.4, 7, 'sandstoneDark');
    b.cyl(0, DY, 0, 1.3, 0.95, 'sandstone', { segments: 20 });
    b.cyl(0, DY + 0.03, 0, 1.05, 0.9, 'black', { collide: false, segments: 20 });
    for (const s of [-1, 1]) b.box(s * 1.1, DY + 0.95, 0, 0.18, 2.2, 0.18, 'woodDark', { collide: false });
    b.box(0, DY + 3.07, 0, 2.6, 0.16, 0.16, 'woodDark', { collide: false });
    // inner gallery along the east wall (raised firing step)
    b.box(CW / 2 - 2.3, 0.08, 2, 3.2, 2.8, 10, 'sandstoneDark');
    b.stairs(CW / 2 - 2.3, 0.08, -5.25, 3.2, 2.8, 4.5, 'z+', 'sandstone');
    // west gallery (mirrored)
    b.box(-CW / 2 + 2.3, 0.08, -2, 3.2, 2.8, 10, 'sandstoneDark');
    b.stairs(-CW / 2 + 2.3, 0.08, 5.25, 3.2, 2.8, 4.5, 'z-', 'sandstone');
    // interior cover
    b.crate(-5, 0.08, -6, 1.2, 0.3);
    b.crate(5.5, 0.08, 6.2, 1.2, -0.2);
    b.crateStack(-6, 0.08, 6.5, 0.4);
    b.box(4.5, 0.08, -6.5, 3.2, 1.1, 1.0, 'sandstone');
    b.sandbags(-4, 0.08, -3.8, 2.4, 0);
    b.sandbags(4, 0.08, 3.8, 2.4, 0);
    // banners on the outer walls
    for (const [x, z, r, c] of [[-4.5, -CW / 2 - 0.45, 0, 0xb02a20], [4.5, -CW / 2 - 0.45, 0, 0xb02a20], [-4.5, CW / 2 + 0.45, 0, 0x1f4fa8], [4.5, CW / 2 + 0.45, 0, 0x1f4fa8]]) {
      b.box(x, 1.2, z, 1.4, 3.0, 0.04, cloth(c), { rotY: r, collide: false, castShadow: false });
      b.box(x, 4.2, z, 1.7, 0.12, 0.12, 'woodDark', { collide: false });
    }
    // braziers at the gates
    for (const [x, z] of [[-2.6, -CW / 2 - 1.5], [2.6, -CW / 2 - 1.5], [-2.6, CW / 2 + 1.5], [2.6, CW / 2 + 1.5]]) {
      b.cyl(x, 0, z, 0.35, 1.1, 'metalDark', { segments: 8 });
      b.sphere(x, 1.2, z, 0.28, neon(TORCH, 6), { castShadow: false });
    }
    b.light(0, 2.6, -CW / 2 - 2, TORCH, 18, 12, { flicker: 0.25 });
    b.light(0, 2.6, CW / 2 + 2, TORCH, 18, 12, { flicker: 0.25 });

    // ---- west bazaar (A)
    const BX = -31;
    b.box(BX, 0, 0, 9, 0.08, 34, 'sandstoneDark', { castShadow: false });
    const stallCols = [0xb8402a, 0x2a6ab8, 0xd8a030, 0x40904a, 0x8a3a9a];
    let ci = 0;
    for (const z of [-12, -6, 6, 12]) {
      for (const s of [-1, 1]) {
        const x = BX + s * 4.6;
        b.awning(x, 0, z, 3.6, 2.4, stallCols[ci++ % stallCols.length], s > 0 ? -Math.PI / 2 : Math.PI / 2);
        if (b.rng() < 0.6) b.crate(x + s * 0.8, 0, z + 1.4, 0.8, b.rand(-0.4, 0.4));
        b.barrel(x + s * 0.6, 0, z - 1.5, b.rng() < 0.5 ? 'containerRed' : 'woodDark');
      }
    }
    // central bazaar fountain / statue plinth (point A)
    b.box(BX, 0.08, 0, 3.2, 0.9, 3.2, 'sandstone');
    b.cyl(BX, 0.98, 0, 0.5, 2.6, 'sandstoneDark', { segments: 8 });
    b.sphere(BX, 4.0, 0, 0.7, 'metalRust', { collide: false });
    b.house(-36, -21, 9, 9, 4.2, 'plaster', { doors: [{ side: 'e', at: 0, width: 2.4 }, { side: 's', at: 0, width: 2.4 }], stairs: 'n', up: 1, stairMat: 'woodDark', floor: 'sandstoneDark', roofMat: 'sandstoneDark' });
    b.house(-36, 21, 9, 9, 4.2, 'plaster', { doors: [{ side: 'e', at: 0, width: 2.4 }, { side: 'n', at: 0, width: 2.4 }], stairs: 's', up: 1, stairMat: 'woodDark', floor: 'sandstoneDark', roofMat: 'sandstoneDark' });
    b.box(-39, 0, 0, 1.2, 2.2, 6, 'sandstone');
    b.palm(BX - 7, 0, -4, 1.0);
    b.palm(BX - 7.5, 0, 5, 0.9);
    b.light(BX, 3.2, 0, TORCH, 16, 12, { flicker: 0.2 });

    // ---- east sun temple on a terrace (C)
    const TX = 31;
    const TY = 2.4;
    b.box(TX, 0, 0, 13, TY, 16, 'sandstone');
    b.box(TX, TY - 0.05, 0, 13.4, 0.15, 16.4, 'sandstoneDark', { collide: false });
    b.stairs(TX - 8.2, 0, 0, 3.4, TY, 6, 'x+', 'sandstone');
    b.stairs(TX, 0, -9.7, 5, TY, 3.4, 'z+', 'sandstone');
    b.stairs(TX, 0, 9.7, 5, TY, 3.4, 'z-', 'sandstone');
    // columns (some broken) and fallen drums
    const colH = [5.5, 5.5, 2.2, 5.5, 3.4, 5.5];
    let k = 0;
    for (const z of [-6, 0, 6]) {
      for (const x of [TX - 5, TX + 5]) {
        const h = colH[k++];
        b.cyl(x, TY, z, 0.6, h, 'sandstone', { segments: 12 });
        b.box(x, TY, z, 1.5, 0.35, 1.5, 'sandstoneDark');
        if (h > 5) b.box(x, TY + h, z, 1.5, 0.4, 1.5, 'sandstoneDark', { collide: false });
      }
    }
    b.box(TX, TY + 5.9, -6, 11.6, 0.6, 1.4, 'sandstoneDark', { collide: false });
    b.pipe(TX + 1, TY + 0.6, 3.6, 0.6, 3.6, 'x', 'sandstone', { collide: true });
    b.pipe(TX - 2, TY + 0.6, -4.2, 0.55, 2.2, 'z', 'sandstone', { collide: true });
    // altar with glowing sun disc
    b.box(TX + 3.5, TY, 0, 2, 1.2, 3.2, 'sandstoneDark');
    const disc = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.09, 8, 48), neon(0xffb040, 5));
    disc.position.set(TX + 4.3, TY + 3.2, 0);
    disc.rotation.y = Math.PI / 2;
    b.object(disc, (dt, t) => {
      disc.rotation.x = t * 0.4;
    });
    b.light(TX + 3.5, TY + 3, 0, 0xffb040, 26, 14);
    // under-terrace crypt corridor cover
    b.box(TX + 8.5, 0, -5, 3, 2.2, 1, 'sandstoneDark');
    b.box(TX + 8.5, 0, 5, 3, 2.2, 1, 'sandstoneDark');

    // ---- team side compounds (north = team 1, south = team 0)
    for (const s of [-1, 1]) {
      const z0 = s * 30;
      b.house(-16, z0, 10, 8, 4.0, 'plaster', {
        doors: [{ side: s > 0 ? 'n' : 's', at: 0, width: 2.4 }, { side: 'e', at: 0, width: 2.4 }],
        stairs: 'w', up: s > 0 ? -1 : 1, stairMat: 'woodDark', floor: 'sandstoneDark', roofMat: 'sandstoneDark',
      });
      b.house(17, z0 - s * 1, 9, 10, 4.4, 'sandstone', {
        doors: [{ side: s > 0 ? 'n' : 's', at: 1, width: 2.4 }, { side: 'w', at: 0, width: 2.4 }],
        stairs: 'e', up: s > 0 ? -1 : 1, stairMat: 'woodDark', floor: 'sandstoneDark', roofMat: 'sandstoneDark',
      });
      // low walls and tent
      b.box(-4, 0, z0 + s * 2, 5, 1.2, 0.8, 'sandstone');
      b.box(5, 0, z0 - s * 2, 4, 1.2, 0.8, 'sandstone');
      b.awning(0, 0, z0 + s * 6, 4.5, 3, s > 0 ? 0x1f4fa8 : 0xb02a20);
      b.crate(-1.2, 0, z0 + s * 6, 1.0, 0.3);
      b.car(-30, 0, z0 + s * 5, Math.PI / 2 + 0.2 * s, 0xb8a078, 'jeep');
    }

    // ---- mid lanes: ruins, palms, vehicles
    b.car(-15, 0, -14, 0.5, 0x8a7a60, 'truck');
    b.car(15, 0, 14, Math.PI + 0.4, 0x6a7a50, 'jeep');
    for (const [x, z, len, r] of [[-17, 8, 6, 0], [17, -8, 6, 0], [-9, -20, 5, Math.PI / 2], [9, 20, 5, Math.PI / 2]]) {
      const along = Math.abs(Math.sin(r)) > 0.5;
      for (let i = 0; i < len; i++) {
        const h = 1.2 + Math.abs(Math.sin(i * 1.7 + x)) * 2.2;
        const ox = along ? 0 : (i - len / 2) * 1.0;
        const oz = along ? (i - len / 2) * 1.0 : 0;
        b.box(x + ox, 0, z + oz, along ? 0.9 : 1.02, h, along ? 1.02 : 0.9, 'sandstone');
      }
    }
    b.sandbags(-22, 0, -3, 3, Math.PI / 2);
    b.sandbags(22, 0, 3, 3, Math.PI / 2);
    b.barrel(-24, 0, 12, 'containerRed');
    b.barrel(-23.2, 0, 12.6, 'containerRed');
    b.barrel(20, 0, -18, 'containerRed');
    b.crateStack(12, 0, -22, 0.2);
    b.crateStack(-12, 0, 22, -0.4);
    // oasis pond with palms (south-west) and dry well (north-east)
    b.box(-17, 0.02, 18.5, 8, 0.06, 5, 'water', { collide: false, castShadow: false });
    b.box(-17, 0, 18.5, 8.8, 0.04, 5.8, 'dirt', { collide: false, castShadow: false });
    for (const [x, z, s] of [[-21.5, 16, 1.1], [-12.5, 21, 0.95], [-20, 21.5, 0.8], [18, -20, 1.0], [24, -15, 0.9], [-24, -16, 1.05], [12, 32, 0.9], [-12, -33, 0.85], [36, 18, 1.0], [-38, -24, 0.9]]) {
      b.palm(x, 0, z, s);
    }
    for (let i = 0; i < 16; i++) {
      const x = b.rand(-40, 40);
      const z = b.rand(-40, 40);
      if ((Math.abs(x) < 14 && Math.abs(z) < 14) || (Math.abs(z) > 34 && Math.abs(x) < 14)) continue;
      b.rock(x, 0, z, b.rand(0.4, 0.9), 'rockSand', false);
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
    b.spawn(-26, 0, 39, 0, 0);
    b.spawn(26, 0, 39, 0, 0);
    b.spawn(-26, 0, -39, Math.PI, 1);
    b.spawn(26, 0, -39, Math.PI, 1);
    const ffa = [
      [-31, 0, -9], [-31, 0, 9], [31, TY, 0], [24, 0, 12], [24, 0, -12], [-6, 0.1, -5], [6, 0.1, 5],
      [-38, 0, -38], [38, 0, 38], [38, 0, -38], [-38, 0, 38], [0, 0, -30], [0, 0, 30],
      [-26, 0, -24], [26, 0, 22], [-24, 0, 8], [24, 0, -6], [10, 0, -14], [-10, 0, 14],
    ];
    for (const [x, y, z] of ffa) b.spawn(x, y, z, Math.atan2(x, z), -1);

    b.point('A', BX, 0.08, 0, 6);
    b.point('B', 0, DY, 0, 6);
    b.point('C', TX, TY, 0, 5.5);

    b.pickup('health', -31, 0.08, -10);
    b.pickup('health', 26, 0, 10);
    b.pickup('health', -6, 0.08, 8);
    b.pickup('health', 6, 0.08, -8);
    b.pickup('armor', CW / 2 - 2.3, 2.88, 2);
    b.pickup('armor', -25, 0, 18);
    b.pickup('weapon', TX + 1.5, TY, 0, { weapon: 'sniper' });
    b.pickup('weapon', 0, DY, 2.4, { weapon: 'rocket' });
    b.pickup('weapon', BX, 0.08, 3.5, { weapon: 'autoshotgun' });
    b.pickup('weapon', -16, 4.3, 30, { weapon: 'dmr' });
    b.pickup('weapon', 17, 4.7, -31, { weapon: 'railgun' });
    b.pickup('ammo', -20, 0, 0);
    b.pickup('ammo', 20, 0, 0);
    b.pickup('ammo', 0, 0, -16);
    b.pickup('ammo', 0, 0, 16);
    b.pickup('grenade', -12, 0, -22);
    b.pickup('grenade', 12, 0, 22);
  },
};
