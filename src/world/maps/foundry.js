// MAGMA FOUNDRY — an ore foundry inside a volcanic caldera. A lava river splits the map; the three
// crossings are the objectives: a smelter hall built over the river (A), the crucible platform (B)
// and a raised catwalk (C). Falling into the lava burns fast.
import { neon } from '../builder.js';

export default {
  id: 'foundry',
  name: 'Magma Foundry',
  desc: 'Gießerei im Vulkankrater. Ein Lavafluss, drei umkämpfte Übergänge.',
  bounds: { minX: -42, maxX: 42, minZ: -42, maxZ: 42 },
  theme: {
    sky: {
      top: 0x080405, horizon: 0x5c1c0a, bottom: 0x1a0805, sunDir: [0.25, 0.62, 0.35], sunColor: 0xff8a50,
      sunSize: 0.0, sunGlow: 0.25, cloudColor: 0x3c1c14, cloudCover: 0.75, stars: 0.08, horizonSharp: 0.4,
    },
    fog: { color: 0x3c1a10, density: 0.015 },
    hemi: { sky: 0xffb08a, ground: 0x6a3018, intensity: 1.25 },
    sun: { color: 0xffc4a0, intensity: 2.1 },
    envIntensity: 1.0,
    envPanels: [
      { pos: [0, -1, 30], w: 60, h: 4, color: 0xff5a10, intensity: 2.5 },
      { pos: [0, -1, -30], w: 60, h: 4, color: 0xff5a10, intensity: 2.5 },
      { pos: [30, 2, 0], w: 30, h: 4, color: 0xff7a20, intensity: 1.5 },
    ],
    weather: 'embers',
    exposure: 1.25,
    bloom: { strength: 0.85, radius: 0.55, threshold: 0.8 },
    // color grading (display space): white balance, shadow tint, highlight tint
    grade: { tint: [1.02, 0.99, 0.96], lift: [0.006, 0.004, 0.008], gain: [1.05, 1.01, 0.96], gamma: [1.04, 1.04, 1.04], saturation: 1.04, contrast: 1.05, vignette: 0.36 },
    music: 'battle',
  },

  build(b) {
    const LAVA = 0xff6a18;
    const HOT = 0xff9a40;
    const RW = 5; // lava river half-width (z)

    // ---- ground split by the lava river (z in [-RW, RW])
    b.slab(-48, -1, -48, 48, 0, -RW, 'rockDark');
    b.slab(-48, -1, RW, 48, 0, 48, 'rockDark');
    b.slab(-48, -3, -RW, 48, -0.6, RW, 'lava', { tag: 'lava', castShadow: false });
    // river banks: metal kerbs with hazard trim
    for (const s of [-1, 1]) {
      b.box(0, -0.6, s * (RW + 0.15), 96, 0.62, 0.3, 'metalDark', { collide: false });
      b.box(0, 0.0, s * (RW + 0.15), 96, 0.04, 0.3, 'hazard', { collide: false, castShadow: false });
    }
    // plates / walkways on the ground
    b.box(0, 0, -24, 70, 0.05, 4, 'metal', { collide: false, castShadow: false });
    b.box(0, 0, 24, 70, 0.05, 4, 'metal', { collide: false, castShadow: false });

    // ---- caldera walls with lava falls
    const wall = (x, z, w, d) => {
      const h = 12 + b.rng() * 14;
      b.box(x, -1, z, w, h, d, 'rockBasalt', { rotY: b.rand(-0.05, 0.05) });
      b.rock(x + b.rand(-2, 2), h - 3, z + b.rand(-2, 2), b.rand(3.5, 5), 'rockBasalt', false);
    };
    for (let p = -50; p < 50; p += 8) {
      wall(p + 4, -47 + b.rand(-1, 1), 8.6, 8);
      wall(p + 4, 47 + b.rand(-1, 1), 8.6, 8);
      wall(-47 + b.rand(-1, 1), p + 4, 8, 8.6);
      wall(47 + b.rand(-1, 1), p + 4, 8, 8.6);
    }
    for (const [x, z, r] of [[-42.9, -RW - 0.2, 0], [42.9, RW + 0.2, Math.PI], [-20, -42.9, 0], [22, 42.9, 0]]) {
      const along = Math.abs(x) > 40;
      b.box(x, 0, z, along ? 0.15 : 2.2, 18, along ? 2.2 : 0.15, 'lava', { collide: false, castShadow: false, rotY: r });
    }
    // lava fall pools (west & east ends of the river)
    for (let i = 0; i < 18; i++) {
      const x = (i % 2 ? 1 : -1) * b.rand(38, 42);
      b.rock(x, -0.8, b.rand(-RW + 1, RW - 1), b.rand(0.8, 1.6), 'rockBasalt', false);
    }

    // ---- B: crucible platform across the river
    b.box(0, -0.35, 0, 14, 0.35, 2 * RW + 3, 'metal');
    b.box(0, -0.75, 0, 13, 0.4, 2 * RW + 2.6, 'metalDark', { collide: false });
    for (const s of [-1, 1]) {
      b.railing(s * 7, -RW - 0.2, s * 7, RW + 0.2, 0, 'containerOrange');
      b.box(s * 7.05, -0.2, 0, 0.1, 0.08, 2 * RW + 3, neon(HOT, 3), { collide: false, castShadow: false });
    }
    b.cyl(0, 0, 0, 2.3, 2.5, 'metalDark', { segments: 20 });
    b.cyl(0, 2.5, 0, 2.5, 0.25, 'metalRust', { segments: 20, collide: false });
    b.cyl(0, 2.47, 0, 2.0, 0.05, 'lava', { segments: 20, collide: false, castShadow: false });
    for (const [x, z] of [[-4.5, -3.2], [4.5, 3.2], [-4.6, 3.6], [4.6, -3.6]]) b.box(x, 0, z, 1.6, 1.15, 1.0, 'metalDark');
    // gantry crane over the crucible
    for (const s of [-1, 1]) {
      b.box(s * 9, -3, 0, 1.0, 13, 1.0, 'containerOrange');
      b.box(s * 9, 9.6, 0, 1.4, 0.6, 1.4, 'metalDark', { collide: false });
    }
    b.box(0, 9.4, 0, 19, 0.9, 0.9, 'containerOrange', { collide: false });
    b.box(1.5, 7.6, 0, 1.6, 1.4, 1.2, 'metalDark', { collide: false });
    for (const ox of [-0.4, 0.4]) b.box(1.5 + ox, 4.6, 0, 0.06, 3.0, 0.06, 'metalDark', { collide: false, castShadow: false });
    b.box(1.5, 4.3, 0, 1.0, 0.35, 0.5, 'metalRust', { collide: false });
    b.light(0, 4, 0, LAVA, 40, 18);

    // ---- A: smelter hall straddling the river
    const AX = -29;
    b.building(AX, 0, 0, 12, 6.5, 22, 'sciWallOrange', {
      floor: 'metal',
      roof: 'metalDark',
      doors: [
        { side: 'n', at: 0, width: 3.2, height: 3.4 },
        { side: 's', at: 0, width: 3.2, height: 3.4 },
        { side: 'n', at: -4, width: 2.0 },
        { side: 's', at: 4, width: 2.0 },
        { side: 'w', at: 9.5, width: 2.0 },
      ],
    });
    // floor seam & glowing grates over the river
    for (const s of [-1, 1]) b.box(AX, 0.12, s * 2.2, 10.8, 0.02, 0.6, neon(LAVA, 2.5), { collide: false, castShadow: false });
    // furnaces along the west wall
    for (const z of [-6, 0, 6]) {
      b.box(AX - 4.2, 0.12, z, 2.4, 3.6, 3, 'metalDark');
      b.box(AX - 2.98, 0.9, z, 0.05, 1.2, 1.6, neon(LAVA, 3), { collide: false, castShadow: false });
      b.cyl(AX - 4.4, 3.72, z, 0.45, 2.8, 'metalRust', { segments: 10, collide: false });
    }
    // casting moulds / cover
    b.box(AX + 2.5, 0.12, -4, 2.2, 1.1, 1.2, 'metal');
    b.box(AX + 2.5, 0.12, 4, 2.2, 1.1, 1.2, 'metal');
    b.box(AX + 1, 0.12, 0, 1.2, 1.3, 2.6, 'metalDark');
    // gallery walkway at height 3 along the east wall, stairs at both ends
    b.box(AX + 4.6, 3.0, 0, 2.2, 0.3, 10, 'metal');
    b.stairs(AX + 4.6, 0.12, -7.5, 2.2, 3.18, 5, 'z+', 'metal');
    b.stairs(AX + 4.6, 0.12, 7.5, 2.2, 3.18, 5, 'z-', 'metal');
    b.railing(AX + 3.5, -5, AX + 3.5, 5, 3.3, 'containerOrange');
    b.light(AX, 5, 0, HOT, 30, 16);

    // ---- C: raised catwalk across the river
    const CX = 29;
    const CY = 3.2;
    b.box(CX, CY - 0.3, 0, 7, 0.3, 2 * RW + 6, 'metal');
    for (const z of [-4, 4]) for (const s of [-1, 1]) b.cyl(CX + s * 2.8, -2, z, 0.35, CY + 1.7, 'metalDark', { segments: 10 });
    b.stairs(CX, 0, -(RW + 3 + 3), 3, CY, 6, 'z+', 'metal');
    b.stairs(CX, 0, RW + 3 + 3, 3, CY, 6, 'z-', 'metal');
    b.railing(CX - 3.5, -(RW + 3), CX - 3.5, RW + 3, CY, 'containerOrange');
    b.railing(CX + 3.5, -(RW + 3), CX + 3.5, RW + 3, CY, 'containerOrange');
    b.box(CX - 1.6, CY, -1.5, 1.3, 1.1, 1.0, 'metalDark');
    b.box(CX + 1.6, CY, 1.8, 1.3, 1.1, 1.0, 'metalDark');
    b.box(CX, CY - 0.36, 0, 7.2, 0.05, 0.1, neon(HOT, 4), { collide: false, castShadow: false });
    // low maintenance bridge further east (risky, no cover)
    b.box(38, -0.3, 0, 2, 0.3, 2 * RW + 1, 'metalRust');
    b.light(CX, CY + 2.5, 0, HOT, 24, 14);

    // ---- team-side yards (north = team 1, south = team 0)
    for (const s of [-1, 1]) {
      const z0 = s * 22;
      // control building with roof access
      b.house(-14, s * 30, 10, 8, 4.2, 'metal', {
        doors: [{ side: s > 0 ? 'n' : 's', at: 0, width: 2.4 }, { side: 'e', at: 0, width: 2.4 }],
        stairs: 'w', up: s > 0 ? -1 : 1, floor: 'metal', roofMat: 'metalDark', parapetMat: 'containerOrange',
      });
      // storage tanks
      for (const [x, r] of [[14, 2.6], [20.5, 2.2]]) {
        b.cyl(x, 0, s * 30, r, 6.5, 'metal', { segments: 20 });
        b.cyl(x, 6.5, s * 30, r * 0.6, 0.6, 'metalDark', { segments: 16, collide: false });
        b.box(x, 3.0, s * 30 - s * r, r * 1.2, 0.08, 0.05, 'hazard', { collide: false, castShadow: false });
      }
      // overhead pipe runs
      b.pipe(0, 5.2, z0 + s * 2, 0.45, 60, 'x', 'metalRust');
      b.pipe(0, 5.9, z0 + s * 3, 0.3, 60, 'x', 'metalDark');
      for (const x of [-24, -8, 8, 24]) b.box(x, 0, z0 + s * 2.5, 0.4, 6.2, 0.4, 'metalDark');
      // ore carts on a track
      b.box(0, 0, z0 - s * 8, 50, 0.05, 1.4, 'metalDark', { collide: false, castShadow: false });
      for (const x of [-15, 6]) {
        b.box(x, 0.1, z0 - s * 8, 2.6, 1.2, 1.6, 'metalRust');
        b.box(x, 1.3, z0 - s * 8, 2.4, 0.2, 1.4, 'rockBasalt', { collide: false });
      }
      // ore piles
      b.rock(-30, 0, s * 18, 2.2, 'rockBasalt');
      b.rock(-33, 0, s * 20, 1.6, 'rockRed');
      b.rock(33, 0, s * 18, 2.0, 'rockBasalt');
      // cover blocks and containers
      b.container(-4, 0, z0 + s * 6, 0, 'containerRed');
      b.container(28, 0, s * 26, Math.PI / 2, 'containerOrange', true);
      b.box(4, 0, z0 - s * 3, 3, 1.2, 1.0, 'metalDark');
      b.box(-22, 0, z0 - s * 2, 1.0, 1.2, 3, 'metalDark');
      b.barrel(16, 0, z0 - s * 4, 'containerRed');
      b.barrel(16.8, 0, z0 - s * 4.6, 'containerOrange');
      b.lamp(-6, 0, s * 12, HOT, 5.5, s > 0 ? Math.PI / 2 : -Math.PI / 2, true);
      b.lamp(18, 0, s * 12, HOT, 5.5, s > 0 ? Math.PI / 2 : -Math.PI / 2, true);
    }
    // river-side lights
    b.light(-15, 1.2, 0, LAVA, 26, 16);
    b.light(15, 1.2, 0, LAVA, 26, 16);

    // invisible bounds
    b.blocker(0, -4, -42.5, 100, 40, 1);
    b.blocker(0, -4, 42.5, 100, 40, 1);
    b.blocker(-42.5, -4, 0, 1, 40, 100);
    b.blocker(42.5, -4, 0, 1, 40, 100);

    // ---- gameplay markers
    for (const x of [-8, -3, 2, 7, 12]) {
      b.spawn(x, 0, 38, 0, 0);
      b.spawn(x, 0, -38, Math.PI, 1);
    }
    b.spawn(-30, 0, 37, 0, 0);
    b.spawn(32, 0, 37, 0, 0);
    b.spawn(-30, 0, -37, Math.PI, 1);
    b.spawn(32, 0, -37, Math.PI, 1);
    const ffa = [
      [AX, 0.12, -6], [AX + 1, 0.12, 6], [CX, CY, 0], [0, 0, -4.5], [0, 0, 4.5], [-14, 0, -18], [14, 0, 18],
      [-36, 0, -36], [36, 0, 36], [36, 0, -36], [-36, 0, 36], [0, 0, -34], [0, 0, 34],
      [-20, 0, -12], [20, 0, 12], [10, 0, -12], [-10, 0, 12], [34, 0, -12], [-36, 0, 12],
    ];
    for (const [x, y, z] of ffa) b.spawn(x, y, z, Math.atan2(x, z), -1);

    b.point('A', AX + 1, 0.12, 0, 5.5);
    b.point('B', 0, 0, 0, 6);
    b.point('C', CX, CY, 0, 4.5);

    b.pickup('health', AX + 3, 0.12, -7);
    b.pickup('health', -3, 0, 4);
    b.pickup('health', 22, 0, -14);
    b.pickup('health', -22, 0, 14);
    b.pickup('armor', AX + 4.6, 3.3, 0);
    b.pickup('armor', CX, CY, 4.5);
    b.pickup('weapon', 0, 0, -5.5, { weapon: 'plasma' });
    b.pickup('weapon', AX + 2, 0.12, 7, { weapon: 'autoshotgun' });
    b.pickup('weapon', CX, CY, -4.5, { weapon: 'sniper' });
    b.pickup('weapon', -14, 4.5, 30, { weapon: 'rocket' });
    b.pickup('weapon', -14, 4.5, -30, { weapon: 'lmg' });
    b.pickup('ammo', -20, 0, 18);
    b.pickup('ammo', 20, 0, -18);
    b.pickup('ammo', 8, 0, 16);
    b.pickup('ammo', -8, 0, -16);
    b.pickup('grenade', 10, 0, -26);
    b.pickup('grenade', -10, 0, 26);
  },
};
