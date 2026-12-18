// JUNGLE TEMPLE — overgrown ruins at sunset. A stepped pyramid with a shrine on top in the middle,
// a ruined courtyard with a fallen colossus in the west and a waterfall plateau in the east.
import * as THREE from 'three';
import { neon, solid } from '../builder.js';

export default {
  id: 'jungle',
  name: 'Jungle Temple',
  desc: 'Überwucherte Ruinen im Abendlicht. Stufenpyramide, Ruinenhof und Wasserfall-Plateau.',
  bounds: { minX: -44, maxX: 44, minZ: -44, maxZ: 44 },
  theme: {
    sky: {
      top: 0x2c3e70, horizon: 0xff9150, bottom: 0x3a2c22, sunDir: [0.72, 0.17, -0.32], sunColor: 0xffa050,
      sunSize: 0.032, sunGlow: 1.4, cloudColor: 0xffa878, cloudCover: 0.42, stars: 0.05, horizonSharp: 0.35,
    },
    fog: { color: 0x7a6650, density: 0.016 },
    hemi: { sky: 0xffcfa8, ground: 0x3c4a22, intensity: 0.95 },
    sun: { color: 0xffb478, intensity: 2.7 },
    envIntensity: 0.9,
    weather: 'fireflies',
    exposure: 1.05,
    bloom: { strength: 0.6, radius: 0.5, threshold: 0.86 },
    // color grading (display space): white balance, shadow tint, highlight tint
    grade: { tint: [1.03, 1, 0.95], lift: [0, 0.012, 0.02], gain: [1.03, 1, 0.95], saturation: 1.12, contrast: 1.06, vignette: 0.32 },
    music: 'battle',
  },

  build(b) {
    const TORCH = 0xff9040;
    const JADE = 0x40ffb0;
    const bush = solid(0x2e5a24, 0.85, 0);
    const vine = solid(0x3a6a2a, 0.9, 0);
    const shrub = (x, z, s = 1) => b.sphere(x, 0.35 * s, z, 0.9 * s, bush, { castShadow: true });

    // ---- ground and paths
    b.box(0, -1, 0, 110, 1, 110, 'grass');
    b.box(0, 0, 0, 4, 0.04, 86, 'dirt', { collide: false, castShadow: false });
    b.box(0, 0, 0, 86, 0.04, 4, 'dirt', { collide: false, castShadow: false });
    b.box(0, 0, 0, 24, 0.05, 24, 'mossStone', { collide: false, castShadow: false });

    // ---- jungle boundary: mossy cliffs + big trees
    const cliff = (x, z, w, d) => {
      const h = 7 + b.rng() * 10;
      b.box(x, -1, z, w, h, d, b.rng() < 0.5 ? 'mossStone' : 'rockDark', { rotY: b.rand(-0.06, 0.06) });
      b.sphere(x + b.rand(-2, 2), h - 1, z + b.rand(-2, 2), b.rand(3, 5), 'leaves', { castShadow: false });
    };
    for (let p = -52; p < 52; p += 8) {
      cliff(p + 4, -50 + b.rand(-1, 1), 8.6, 8);
      cliff(p + 4, 50 + b.rand(-1, 1), 8.6, 8);
      cliff(-50 + b.rand(-1, 1), p + 4, 8, 8.6);
      cliff(50 + b.rand(-1, 1), p + 4, 8, 8.6);
    }
    for (let i = 0; i < 40; i++) {
      const t = -42 + (i % 10) * 9.3 + b.rand(-2, 2);
      const e = (i % 2 ? 1 : -1) * b.rand(43.5, 46);
      const [x, z] = i < 20 ? [t, e] : [e, t];
      b.tree(x, 0, z, b.rand(1.5, 2.3), 'leaves');
    }

    // ---- B: stepped pyramid with shrine
    const tiers = [[19, 0], [14, 2], [9, 4]];
    for (const [w, y] of tiers) {
      b.box(0, y, 0, w, 2, w, 'mossStone');
      b.box(0, y + 1.94, 0, w + 0.3, 0.12, w + 0.3, 'sandstoneDark', { collide: false });
    }
    // grand stairs north & south (every tier), short stairs east & west (first tier)
    for (const s of [-1, 1]) {
      b.stairs(0, 0, s * 11, 5, 2, 3, s > 0 ? 'z-' : 'z+', 'sandstoneDark');
      b.stairs(0, 2, s * 8.25, 4, 2, 2.5, s > 0 ? 'z-' : 'z+', 'sandstoneDark');
      b.stairs(0, 4, s * 5.75, 3.5, 2, 2.5, s > 0 ? 'z-' : 'z+', 'sandstoneDark');
      b.stairs(s * 11, 0, 4, 3, 2, 4, s > 0 ? 'x-' : 'x+', 'sandstoneDark');
      // serpent heads flanking the base of the stairs
      for (const side of [-1, 1]) {
        b.box(side * 3.1, 0, s * 12.2, 1.1, 1.2, 1.6, 'mossStone');
        b.box(side * 3.1, 0.55, s * 13.05, 0.5, 0.18, 0.06, neon(JADE, 3), { collide: false, castShadow: false });
      }
    }
    // torches on the first tier
    for (const [x, z] of [[-3, -9.2], [3, -9.2], [-3, 9.2], [3, 9.2]]) {
      b.cyl(x, 2, z, 0.12, 1.3, 'woodDark', { segments: 6, collide: false });
      b.sphere(x, 3.42, z, 0.2, neon(TORCH, 6), { castShadow: false });
    }
    b.light(0, 3.6, -9.5, TORCH, 18, 12, { flicker: 0.3 });
    b.light(0, 3.6, 9.5, TORCH, 18, 12, { flicker: 0.3 });
    // shrine
    const SY = 6;
    b.building(0, SY, 0, 5.4, 3.2, 5.4, 'sandstoneDark', {
      floor: 'mossStone', roof: 'mossStone', wall: 0.5,
      doors: [{ side: 'n', at: 0, width: 2.0, height: 2.4 }, { side: 's', at: 0, width: 2.0, height: 2.4 }],
    });
    b.box(0, SY + 3.5, 0, 3.4, 1.0, 3.4, 'mossStone', { collide: false });
    b.box(0, SY + 4.5, 0, 1.6, 0.8, 1.6, 'mossStone', { collide: false });
    // idol
    b.box(0, SY + 0.12, 1.2, 1.2, 0.9, 1.2, 'mossStone');
    const idol = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), new THREE.MeshStandardMaterial({ color: 0x0a2a20, emissive: JADE, emissiveIntensity: 2.2, roughness: 0.2, metalness: 0.4 }));
    idol.position.set(0, SY + 1.65, 1.2);
    b.object(idol, (dt, t) => {
      idol.rotation.y = t * 0.8;
      idol.position.y = SY + 1.65 + Math.sin(t * 1.6) * 0.08;
    });
    b.light(0, SY + 1.8, 0.6, JADE, 12, 9);
    // vines hanging from the tiers
    for (let i = 0; i < 18; i++) {
      const a = b.rng() * Math.PI * 2;
      const tier = Math.floor(b.rng() * 3);
      const half = tiers[tier][0] / 2 + 0.05;
      const ty = tiers[tier][1] + 2;
      const x = Math.cos(a) > 0.7 ? half : Math.cos(a) < -0.7 ? -half : b.rand(-half, half);
      const z = Math.abs(x) === half ? b.rand(-half, half) : (Math.sin(a) > 0 ? half : -half);
      if (Math.abs(x) < 3 || Math.abs(z) < 3) continue;
      const len = b.rand(0.8, 1.8);
      b.box(x, ty - len, z, 0.12, len, 0.12, vine, { collide: false, castShadow: false });
    }

    // ---- A: ruined courtyard with a fallen colossus (west)
    const AX = -30;
    const wallSeg = (x, z, len, axis, h) => b.box(x, 0, z, axis === 'x' ? len : 1, h, axis === 'x' ? 1 : len, 'mossStone');
    wallSeg(AX, -9, 6, 'x', 3.2);
    wallSeg(AX + 7, -9, 4, 'x', 2.2);
    wallSeg(AX - 6, -9, 3, 'x', 1.4);
    wallSeg(AX, 9, 5, 'x', 2.8);
    wallSeg(AX - 6.5, 9, 4, 'x', 3.4);
    wallSeg(AX + 6.5, 9, 3, 'x', 1.6);
    wallSeg(AX - 9, -3, 6, 'z', 3.0);
    wallSeg(AX - 9, 5, 3, 'z', 1.8);
    b.box(AX, 0, 0, 16, 0.12, 16, 'sandstoneDark', { castShadow: false });
    // colossus head + broken arm
    b.sphere(AX - 1, 1.6, 1.5, 2.1, 'mossStone', { collide: true });
    b.box(AX - 1, 1.5, -0.4, 2.2, 0.6, 0.5, 'mossStone', { collide: false, rotY: 0.1 });
    b.box(AX - 1.5, 2.2, 0.0, 0.5, 0.18, 0.06, neon(JADE, 3), { collide: false, castShadow: false });
    b.box(AX - 0.4, 2.2, 0.0, 0.5, 0.18, 0.06, neon(JADE, 3), { collide: false, castShadow: false });
    b.pipe(AX + 4, 0.7, -3.5, 0.7, 5, 'x', 'mossStone', { collide: true });
    b.box(AX + 4, 0, 4, 2.2, 1.0, 2.2, 'mossStone');
    // stele & braziers
    b.box(AX + 3, 0, -6.5, 1.2, 3.4, 0.6, 'sandstoneDark');
    for (const z of [-6, 6]) {
      b.cyl(AX - 5, 0.12, z, 0.45, 1.0, 'mossStone', { segments: 8 });
      b.sphere(AX - 5, 1.3, z, 0.3, neon(TORCH, 5), { castShadow: false });
    }
    b.light(AX - 2, 3, 0, TORCH, 20, 14, { flicker: 0.3 });
    b.tree(AX - 5, 0.12, -2.5, 1.5, 'leaves');

    // ---- C: waterfall plateau (east)
    const CX = 31;
    const CY = 3;
    b.box(CX, 0, 0, 12, CY, 14, 'rockDark');
    b.box(CX, CY - 0.06, 0, 12.2, 0.12, 14.2, 'grass', { collide: false });
    b.ramp(CX - 9, 0, -3, 6, CY, 4, 'x+', 'sandstoneDark');
    b.stairs(CX + 1, 0, -9, 4, CY, 4, 'z+', 'sandstoneDark');
    b.stairs(CX + 1, 0, 9, 4, CY, 4, 'z-', 'sandstoneDark');
    // ruined columns & altar on top
    for (const [x, z, h] of [[CX - 4, -5, 4], [CX - 4, 5, 2.2], [CX + 4, -5, 1.4], [CX + 4, 5, 4]]) {
      b.cyl(x, CY, z, 0.55, h, 'sandstoneDark', { segments: 10 });
    }
    b.box(CX + 1, CY, 0, 1.6, 1.1, 3, 'mossStone');
    b.box(CX - 2, CY, 2.5, 2.4, 1.0, 0.9, 'mossStone');
    // waterfall from the east cliff into a pool
    b.box(41.6, 0.02, 0, 4, 0.06, 12, 'water', { collide: false, castShadow: false });
    // falling water: streaked canvas texture scrolling downwards
    const cv = document.createElement('canvas');
    cv.width = 64;
    cv.height = 256;
    const cx2 = cv.getContext('2d');
    cx2.fillStyle = '#5f8f9a';
    cx2.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * 64;
      const w = 1 + Math.random() * 3;
      const y = Math.random() * 256;
      const h = 30 + Math.random() * 120;
      cx2.fillStyle = `rgba(235,250,255,${0.25 + Math.random() * 0.5})`;
      cx2.fillRect(x, y, w, h);
      cx2.fillRect(x, y - 256, w, h);
    }
    const wtex = new THREE.CanvasTexture(cv);
    wtex.wrapS = wtex.wrapT = THREE.RepeatWrapping;
    wtex.repeat.set(2, 3);
    wtex.colorSpace = THREE.SRGBColorSpace;
    const fall = new THREE.Mesh(
      new THREE.PlaneGeometry(5, 15),
      new THREE.MeshStandardMaterial({ map: wtex, color: 0xffffff, emissive: 0x2a4a55, roughness: 0.2, metalness: 0, transparent: true, opacity: 0.88, depthWrite: false }),
    );
    fall.position.set(43.2, 7.5, 0);
    fall.rotation.y = -Math.PI / 2;
    b.object(fall, (dt, t) => {
      wtex.offset.y = t * 1.6;
    });
    b.box(44.2, 0, 0, 1.6, 15.2, 7, 'mossStone', { collide: false });
    b.box(41, 0, 0, 0.6, 0.5, 13, 'mossStone');
    const mist = new THREE.Mesh(new THREE.PlaneGeometry(7, 3), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }));
    mist.position.set(42.2, 1.2, 0);
    mist.rotation.y = -Math.PI / 2;
    b.object(mist, (dt, t) => {
      mist.material.opacity = 0.14 + Math.sin(t * 2.3) * 0.04;
    });

    // ---- team camps (north = team 1, south = team 0)
    for (const s of [-1, 1]) {
      const z0 = s * 30;
      b.house(-16, z0, 9, 8, 3.8, 'wood', {
        doors: [{ side: s > 0 ? 'n' : 's', at: 0, width: 2.2 }, { side: 'e', at: 0, width: 2.2 }],
        stairs: 'w', up: s > 0 ? -1 : 1, stairMat: 'woodDark', floor: 'woodDark', roofMat: 'woodDark',
      });
      b.house(17, z0 + s, 8, 9, 4.2, 'mossStone', {
        doors: [{ side: s > 0 ? 'n' : 's', at: 1, width: 2.2 }, { side: 'w', at: 0, width: 2.2 }],
        stairs: 'e', up: s > 0 ? -1 : 1, stairMat: 'sandstoneDark', floor: 'sandstoneDark', roofMat: 'mossStone',
      });
      b.crateStack(-4, 0, z0 + s * 3, 0.3 * s);
      b.box(5, 0, z0 - s * 2, 4, 1.1, 0.9, 'mossStone');
      b.awning(0, 0, z0 + s * 7, 4, 3, s > 0 ? 0x2a5aa0 : 0xa03a2a);
      b.pipe(-26, 0.5, z0 - s * 4, 0.5, 6, 'x', 'bark', { collide: true });
    }

    // ---- mid-field cover: logs, rocks, broken pillars, palms and shrubs
    for (const [x, z, len, ax] of [[-14, -14, 5, 'z'], [14, 14, 5, 'z'], [-20, 12, 4, 'x'], [20, -12, 4, 'x']]) {
      b.pipe(x, 0.45, z, 0.45, len, ax, 'bark', { collide: true });
    }
    for (const [x, z, h] of [[-13, 6, 2.6], [13, -6, 2.6], [-8, -18, 1.6], [8, 18, 1.6], [-22, -22, 3.2], [22, 22, 3.2]]) {
      b.box(x, 0, z, 1.2, h, 1.2, 'mossStone');
    }
    for (const [x, z, sc] of [[-12, -24, 1.4], [12, 24, 1.4], [-25, 16, 1.2], [25, -16, 1.2], [-36, -20, 1.3], [37, 20, 1.2]]) b.rock(x, 0, z, sc, 'mossStone');
    for (const [x, z, sc] of [[-18, -6, 1.0], [18, 6, 0.95], [-6, -25, 0.9], [6, 25, 0.9], [-38, 24, 1.0], [24, -30, 1.1], [-24, 30, 0.9]]) b.palm(x, 0, z, sc);
    for (const [x, z, sc] of [[-17, 18, 1.6], [17, -18, 1.6], [-26, -14, 1.5], [26, 14, 1.4], [-10, 34, 1.3], [10, -34, 1.3]]) b.tree(x, 0, z, sc, 'leaves');
    for (let i = 0; i < 24; i++) {
      const x = b.rand(-40, 40);
      const z = b.rand(-40, 40);
      if (Math.abs(x) < 13 && Math.abs(z) < 15) continue;
      if (Math.abs(z) > 35 && Math.abs(x) < 14) continue;
      if (x > 22 && Math.abs(z) < 12) continue;
      if (x < -20 && x > -40 && Math.abs(z) < 10) continue;
      shrub(x, z, b.rand(0.7, 1.2));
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
      [AX + 2, 0.12, -5], [AX + 3, 0.12, 6], [CX, CY, 0], [CX - 2, CY, -3], [0, SY, -3.5], [-8, 2, 0], [8, 2, 0],
      [-38, 0, -38], [38, 0, 38], [38, 0, -38], [-38, 0, 38], [0, 0, -28], [0, 0, 28],
      [-24, 0, -26], [24, 0, 26], [-14, 0, 2], [14, 0, -2], [6, 0, -16], [-6, 0, 16],
    ];
    for (const [x, y, z] of ffa) b.spawn(x, y, z, Math.atan2(x, z), -1);

    b.point('A', AX + 2, 0.12, 0, 6);
    b.point('B', 0, SY, 0, 4.5);
    b.point('C', CX, CY, 0, 5.5);

    b.pickup('health', AX + 5, 0.12, 6);
    b.pickup('health', CX - 3, CY, -4);
    b.pickup('health', -8, 2, -3);
    b.pickup('health', 8, 2, 3);
    b.pickup('armor', 0, SY + 0.12, -1);
    b.pickup('armor', -20, 0, -12);
    b.pickup('weapon', 0, SY + 0.12, -3.6, { weapon: 'sniper' });
    b.pickup('weapon', AX + 6, 0.12, 0, { weapon: 'shotgun' });
    b.pickup('weapon', CX + 3, CY, -2, { weapon: 'grenadelauncher' });
    b.pickup('weapon', -16, 4.1, 30, { weapon: 'dmr' });
    b.pickup('weapon', 17, 4.5, -29, { weapon: 'rocket' });
    b.pickup('ammo', -20, 0, 4);
    b.pickup('ammo', 20, 0, -4);
    b.pickup('ammo', 0, 0, -18);
    b.pickup('ammo', 0, 0, 18);
    b.pickup('grenade', -12, 0, -20);
    b.pickup('grenade', 12, 0, 20);
  },
};
