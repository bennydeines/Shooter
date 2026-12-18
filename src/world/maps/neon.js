// NEON DISTRICT — rainy cyberpunk night. Four rooftop blocks linked by sky bridges, a raised plaza
// with a hologram monument, a nightclub (west) and a two-level parking deck (east).
import * as THREE from 'three';
import { neon } from '../builder.js';

export default {
  id: 'neon',
  name: 'Neon District',
  desc: 'Regennasse Cyberpunk-Nacht. Dächer, Brücken, Club und Parkdeck.',
  bounds: { minX: -46, maxX: 46, minZ: -46, maxZ: 46 },
  theme: {
    sky: {
      top: 0x03040c, horizon: 0x2a1446, bottom: 0x07060c, sunDir: [0.35, 0.55, -0.6], sunColor: 0x9fb0ff,
      sunSize: 0.025, sunGlow: 0.6, cloudColor: 0x2b2140, cloudCover: 0.55, stars: 0.7, horizonSharp: 0.45,
    },
    fog: { color: 0x1b1230, density: 0.016 },
    hemi: { sky: 0x6070b0, ground: 0x281828, intensity: 0.85 },
    sun: { color: 0xa8b8ff, intensity: 1.1 },
    envIntensity: 0.9,
    envPanels: [
      { pos: [30, 6, 0], w: 30, h: 8, color: 0xff2fa8, intensity: 3 },
      { pos: [-30, 5, 10], w: 30, h: 6, color: 0x30e8ff, intensity: 3 },
      { pos: [0, 8, -30], w: 26, h: 6, color: 0x8a40ff, intensity: 2.5 },
      { pos: [5, 4, 30], w: 20, h: 5, color: 0xffa040, intensity: 2 },
    ],
    weather: 'rain',
    exposure: 1.05,
    bloom: { strength: 0.95, radius: 0.55, threshold: 0.82 },
    // color grading (display space): white balance, shadow tint, highlight tint
    grade: { tint: [0.98, 0.98, 1.04], lift: [0, 0.005, 0.02], gain: [1.04, 0.98, 1.04], saturation: 1.12, contrast: 1.1, vignette: 0.38 },
    music: 'neon',
  },

  build(b) {
    const PINK = 0xff2fa8;
    const CYAN = 0x30e8ff;
    const PURPLE = 0x9a4dff;
    const ORANGE = 0xffa040;
    const GREEN = 0x50ff90;

    // Ground
    b.box(0, -1, 0, 104, 1, 104, 'asphalt');
    // Lane markings
    for (let i = -40; i <= 40; i += 6) {
      b.box(i, 0, 0, 3, 0.02, 0.18, 'white', { collide: false, castShadow: false });
      b.box(0, 0, i, 0.18, 0.02, 3, 'white', { collide: false, castShadow: false });
    }

    // ---- Perimeter towers (visual boundary) ----
    const winMats = ['sciWallPink', 'sciWall'];
    const towerRow = (fixed, axis, from, to, side) => {
      let p = from;
      while (p < to) {
        const w = 8 + Math.floor(b.rng() * 6);
        const h = 22 + Math.floor(b.rng() * 30);
        const c = p + w / 2;
        const d = 10;
        const mat = b.rng() < 0.5 ? 'brickDark' : 'concreteDark';
        if (axis === 'x') b.tower(c, 0, fixed + side * d / 2, w - 0.5, h, d, mat, { windowMat: neon(b.rng() < 0.5 ? 0xffd8a0 : 0x9ad8ff, 1.6), litChance: 0.4 });
        else b.tower(fixed + side * d / 2, 0, c, d, h, w - 0.5, mat, { windowMat: neon(b.rng() < 0.5 ? 0xffd8a0 : 0x9ad8ff, 1.6), litChance: 0.4 });
        // rooftop beacon
        if (b.rng() < 0.4) {
          const bx = axis === 'x' ? c : fixed + side * d / 2;
          const bz = axis === 'x' ? fixed + side * d / 2 : c;
          b.box(bx, h, bz, 0.4, 0.4, 0.4, neon(0xff2020, 8), { collide: false, castShadow: false });
        }
        p += w;
      }
      void winMats;
    };
    towerRow(-46, 'x', -56, 56, -1);
    towerRow(46, 'x', -56, 56, 1);
    towerRow(-46, 'z', -46, 46, -1);
    towerRow(46, 'z', -46, 46, 1);
    b.billboard(-10, 18, -46.05, 16, 7, 0, 'VOLT', '#ff2fa8', '#30e8ff', 'ENERGY  //  STAY CHARGED');
    b.billboard(46.05 - 0.01, 14, 10, 14, 6, -Math.PI / 2, 'KAIZEN', '#ffb020', '#ff2fa8', 'NOODLE BAR 24/7');
    b.billboard(-46.05 + 0.01, 16, -14, 14, 6, Math.PI / 2, 'NEXUS', '#30e8ff', '#9a4dff', 'CORP. TOMORROW IS OURS');
    b.billboard(8, 20, 46.05, 18, 7, Math.PI, 'SYNTH//LIFE', '#50ff90', '#30e8ff', 'UPGRADE YOUR BODY');

    // ---- Corner buildings with roofs + stairs ----
    const roofY = 4.6;
    const corner = (sx, sz, mat, accent) => {
      const cx = sx * 28;
      const cz = sz * 28;
      // sidewalk
      b.box(cx, 0, cz, 19, 0.15, 19, 'concrete');
      // building shell with doors facing center streets
      const doors = [
        { side: sx > 0 ? 'w' : 'e', at: -sz * 3, width: 2.4 },
        { side: sz > 0 ? 'n' : 's', at: -sx * 6, width: 2.4 },
      ];
      b.building(cx, 0.15, cz, 16, roofY - 0.15, 16, mat, { doors, roof: 'concreteDark', floor: 'floorTiles' });
      const roofTop = roofY + 0.3;
      // parapets (gap for stairs and bridge)
      const px0 = cx - 8;
      const px1 = cx + 8;
      const pz0 = cz - 8;
      const pz1 = cz + 8;
      const parH = 0.9;
      // outer edges (away from center): full parapet
      b.box(cx, roofTop, sz > 0 ? pz1 - 0.2 : pz0 + 0.2, 16, parH, 0.4, mat);
      b.box(sx > 0 ? px1 - 0.2 : px0 + 0.2, roofTop, cz, 0.4, parH, 16, mat);
      // inner z-edge (faces z=0): gap where stairs arrive
      const innerZ = sz > 0 ? pz0 + 0.2 : pz1 - 0.2;
      const gapX = cx - sx * 5; // stairs top lands here
      b.box((px0 + gapX - 1.6) / 2, roofTop, innerZ, gapX - 1.6 - px0, parH, 0.4, mat);
      b.box((gapX + 1.6 + px1) / 2, roofTop, innerZ, px1 - gapX - 1.6, parH, 0.4, mat);
      // inner x-edge (faces x=0): gap for the bridge (bridge spans cz-2..cz+2)
      const innerX = sx > 0 ? px0 + 0.2 : px1 - 0.2;
      b.box(innerX, roofTop, (pz0 + cz - 2.2) / 2, 0.4, parH, cz - 2.2 - pz0, mat);
      b.box(innerX, roofTop, (cz + 2.2 + pz1) / 2, 0.4, parH, pz1 - cz - 2.2, mat);
      // neon trim along roof edge
      b.box(cx, roofTop - 0.12, innerZ + (sz > 0 ? -0.22 : 0.22), 16.2, 0.08, 0.06, neon(accent, 4), { collide: false, castShadow: false });
      b.box(innerX + (sx > 0 ? -0.22 : 0.22), roofTop - 0.12, cz, 0.06, 0.08, 16.2, neon(accent, 4), { collide: false, castShadow: false });
      // external stairs along the inner z-face, rising toward the center
      const stairZ = sz > 0 ? pz0 - 1.1 : pz1 + 1.1;
      const stairX0 = gapX + sx * 1.2; // top end (near gap)
      const stairX1 = cx + sx * 7.5; // bottom end
      const stairCX = (stairX0 + stairX1) / 2;
      const stairLen = Math.abs(stairX1 - stairX0);
      b.stairs(stairCX, 0.15, stairZ, stairLen, roofTop - 0.15, 2.2, sx > 0 ? 'x-' : 'x+', 'metal');
      // landing connecting stairs to roof gap
      b.box(gapX, roofTop - 0.3, stairZ, 2.6, 0.3, 2.2, 'metal');
      b.ramp(stairCX, 0.15, stairZ - sz * 1.15, stairLen, roofTop - 0.1, 0.1, sx > 0 ? 'x-' : 'x+', 'metalDark', { collide: false });
      b.railing(gapX - 1.3, stairZ - sz * 1.1, gapX + 1.3, stairZ - sz * 1.1, roofTop, 'metalDark');
      // rooftop dressing: AC units, water tank, antenna
      b.box(cx + sx * 3, roofTop, cz + sz * 3, 2.4, 1.3, 1.6, 'metal');
      b.box(cx + sx * 3, roofTop + 1.3, cz + sz * 3, 2.0, 0.15, 1.2, 'metalDark', { collide: false });
      b.box(cx - sx * 2, roofTop, cz + sz * 4.5, 1.6, 1.1, 1.6, 'metal');
      b.cyl(cx + sx * 5.5, roofTop, cz - sz * 1, 1.1, 2.6, 'metalRust');
      b.cyl(cx + sx * 5.5, roofTop + 2.6, cz - sz * 1, 1.15, 0.2, 'metalDark', { collide: false });
      b.cyl(cx + sx * 6.5, roofTop, cz + sz * 6.5, 0.06, 6, 'metalDark', { collide: false, segments: 8 });
      b.box(cx + sx * 6.5, roofTop + 6, cz + sz * 6.5, 0.2, 0.2, 0.2, neon(0xff2020, 8), { collide: false, castShadow: false });
      // facade neon signs on inner faces
      b.neonSign(cx + sx * 2, 2.6, sz > 0 ? pz0 - 0.15 : pz1 + 0.15, 6, 1.2, accent, sz > 0 ? Math.PI : 0);
      b.neonSign(sx > 0 ? px0 - 0.15 : px1 + 0.15, 2.4, cz + sz * 3, 5, 1.0, sz > 0 ? CYAN : PINK, sx > 0 ? -Math.PI / 2 : Math.PI / 2);
      // interior: counters/cover
      b.box(cx + sx * 2, 0.15, cz + sz * 2, 4, 1.05, 1, 'woodDark');
      b.box(cx - sx * 4, 0.15, cz + sz * 4, 1.2, 1.2, 3, 'metal');
      b.box(cx + sx * 5, 0.15, cz - sz * 4, 2.5, 2.2, 0.8, 'metalDark');
      // interior neon strip light
      b.box(cx, roofY - 0.2, cz, 10, 0.06, 0.2, neon(accent, 3), { collide: false, castShadow: false });
    };
    corner(1, -1, 'brick', PINK);
    corner(-1, -1, 'plasterBlue', CYAN);
    corner(1, 1, 'plasterBlue', PURPLE);
    corner(-1, 1, 'brick', ORANGE);

    // ---- Sky bridges (north & south), linking roofs across the street ----
    for (const sz of [-1, 1]) {
      const bz = sz * 28;
      const by = roofY + 0.3;
      b.box(0, by - 0.35, bz, 40.4, 0.35, 4, 'metal');
      b.box(0, by - 0.55, bz, 40.4, 0.2, 3.2, 'metalDark', { collide: false });
      b.railing(-20, bz - 1.9, 20, bz - 1.9, by, 'metalDark');
      b.railing(-20, bz + 1.9, 20, bz + 1.9, by, 'metalDark');
      b.box(0, by - 0.4, bz - 2.0, 40.4, 0.06, 0.06, neon(sz < 0 ? CYAN : PINK, 5), { collide: false, castShadow: false });
      b.box(0, by - 0.4, bz + 2.0, 40.4, 0.06, 0.06, neon(sz < 0 ? CYAN : PINK, 5), { collide: false, castShadow: false });
      for (const px of [-9, 9]) {
        b.box(px, 0, bz, 1.0, by - 0.55, 1.0, 'concreteDark');
      }
      // bridge cover
      b.box(-4, by, bz, 1.4, 1.1, 1.0, 'metalDark');
      b.box(5, by, bz + 0.8, 1.0, 1.1, 1.6, 'metalDark');
    }

    // ---- Central plaza with hologram monument ----
    b.box(0, 0, 0, 22, 0.4, 22, 'floorTiles');
    b.box(0, 0.38, 0, 22.1, 0.04, 0.2, neon(CYAN, 3), { collide: false, castShadow: false });
    b.box(0, 0.38, 0, 0.2, 0.04, 22.1, neon(CYAN, 3), { collide: false, castShadow: false });
    b.box(0, 0.4, 0, 5, 1.2, 5, 'metalDark');
    b.box(0, 1.6, 0, 5.2, 0.08, 5.2, neon(CYAN, 4), { collide: false, castShadow: false });
    // short steps up to the monument top (north and south)
    b.stairs(0, 0.4, 3.4, 2.2, 1.2, 1.8, 'z-', 'metal');
    b.stairs(0, 0.4, -3.4, 2.2, 1.2, 1.8, 'z+', 'metal');
    b.cyl(0, 1.6, 0, 0.9, 7, 'metal', { segments: 8 });
    b.cyl(0, 8.6, 0, 1.3, 0.4, 'metalDark', { segments: 8, collide: false });
    const ringMat = neon(CYAN, 5);
    const ringMat2 = neon(PINK, 5);
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.06, 8, 64), ringMat);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.05, 8, 64), ringMat2);
    const holo = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.3, 0),
      new THREE.MeshStandardMaterial({ color: 0x000000, emissive: CYAN, emissiveIntensity: 2.5, wireframe: true }),
    );
    const holoGroup = new THREE.Group();
    holoGroup.position.set(0, 10.6, 0);
    holoGroup.add(ring1, ring2, holo);
    b.object(holoGroup, (dt, t) => {
      ring1.rotation.set(t * 0.7, t * 0.4, 0);
      ring2.rotation.set(-t * 0.3, 0, t * 0.6);
      holo.rotation.set(0, t * 1.2, 0);
      holo.position.y = Math.sin(t * 1.5) * 0.25;
    });
    b.light(0, 9, 0, CYAN, 60, 26);
    // planters with neon trees at plaza corners
    for (const [px, pz] of [[-7.5, -7.5], [7.5, -7.5], [-7.5, 7.5], [7.5, 7.5]]) {
      b.box(px, 0.4, pz, 3, 1.0, 3, 'concreteDark');
      b.box(px, 1.4, pz, 2.6, 0.08, 2.6, 'dirt', { collide: false });
      b.tree(px, 1.4, pz, 0.7, 'leaves');
    }
    // benches / low cover on plaza
    for (const [px, pz, r] of [[0, -9, 0], [0, 9, 0], [-9, 0, Math.PI / 2], [9, 0, Math.PI / 2]]) {
      b.box(px, 0.4, pz, r ? 0.9 : 3.2, 0.85, r ? 3.2 : 0.9, 'concrete');
    }

    // ---- West: Nightclub ----
    const clubX = -38;
    b.building(clubX, 0, 0, 14, 5, 20, 'brickDark', {
      doors: [{ side: 'e', at: -5, width: 2.6 }, { side: 'e', at: 5, width: 2.6 }, { side: 'n', at: 0, width: 2.4 }],
      floor: 'floorTiles',
      roof: 'concreteDark',
    });
    b.neonSign(clubX + 7.2, 5.6, 0, 9, 1.6, PINK, -Math.PI / 2);
    b.billboard(clubX + 7.25, 2.9, 0, 5, 1.6, Math.PI / 2, 'CLUB', '#ff2fa8', '#30e8ff', 'PULSE');
    // dance floor and bar
    for (let i = -2; i <= 2; i++) {
      for (let j = -3; j <= 3; j++) {
        if ((i + j) % 2 === 0) b.box(clubX - 1 + i * 1.6, 0.0, j * 1.6, 1.5, 0.14, 1.5, neon((i + j) % 4 === 0 ? PINK : PURPLE, 1.2), { collide: false, castShadow: false });
      }
    }
    b.box(clubX - 5.5, 0.12, 0, 1.2, 1.1, 12, 'woodDark');
    b.box(clubX - 5.5, 1.22, 0, 1.4, 0.08, 12.2, neon(CYAN, 2), { collide: false, castShadow: false });
    b.box(clubX + 1, 0.12, -7.5, 4, 1.4, 2.2, 'metalDark'); // DJ booth
    b.box(clubX + 1, 1.52, -7.5, 4.2, 0.06, 2.4, neon(PINK, 3), { collide: false, castShadow: false });
    for (const pz of [-5, 5]) b.box(clubX + 3, 0.12, pz, 0.8, 4.9, 0.8, 'metal');
    b.light(clubX, 4, 0, PINK, 40, 16);
    // club roof access from the north alley
    b.stairs(clubX + 3, 0, -13.5, 8, 5.3, 2.2, 'x-', 'metal');
    b.box(clubX - 2.5, 5.0, -12.2, 2.8, 0.3, 4.6, 'metal');
    b.ramp(clubX + 3, 0, -14.65, 8, 5.2, 0.1, 'x-', 'metalDark', { collide: false });
    b.box(clubX, 5.3, 9.7, 14, 0.8, 0.4, 'brickDark');
    b.box(clubX - 6.8, 5.3, 0, 0.4, 0.8, 20, 'brickDark');
    b.box(clubX + 2, 5.3, 2, 2, 1.2, 2, 'metal');

    // ---- East: parking deck ----
    const pkX = 38;
    const deckY = 3.5;
    b.box(pkX, deckY - 0.35, 0, 14, 0.35, 22, 'concreteDark');
    for (const px of [pkX - 6.5, pkX, pkX + 6.5]) {
      for (const pz of [-10.5, -3.5, 3.5, 10.5]) {
        if (px === pkX - 6.5 && Math.abs(pz) < 4) continue; // ramp entrance
        b.box(px, 0, pz, 0.7, deckY - 0.35, 0.7, 'concrete');
      }
    }
    b.ramp(pkX - 10, 0, 0, 6, deckY, 6, 'x+', 'concreteDark');
    b.box(pkX - 10, deckY - 0.02, 0, 6, 0.04, 0.15, 'hazard', { collide: false, castShadow: false });
    // deck parapets
    b.box(pkX, deckY, -10.8, 14, 0.9, 0.4, 'concrete');
    b.box(pkX, deckY, 10.8, 14, 0.9, 0.4, 'concrete');
    b.box(pkX + 6.8, deckY, 0, 0.4, 0.9, 22, 'concrete');
    b.box(pkX - 6.8, deckY, -7, 0.4, 0.9, 8, 'concrete');
    b.box(pkX - 6.8, deckY, 7, 0.4, 0.9, 8, 'concrete');
    b.car(pkX + 2, deckY, -6, Math.PI / 2, 0xc02040, 'car', PINK);
    b.car(pkX + 2, deckY, 6.5, Math.PI / 2, 0x202838, 'car');
    b.car(pkX + 3, 0, -7, Math.PI / 2, 0x3050a0, 'car', CYAN);
    b.car(pkX + 3, 0, 6, Math.PI / 2, 0xd0d0d0, 'car');
    b.box(pkX - 3, deckY, 0, 1.4, 1.1, 3, 'metalDark');
    b.neonSign(pkX - 7.05, 1.0, 9, 4, 1.0, ORANGE, Math.PI / 2);
    b.light(pkX, deckY - 0.6, 0, ORANGE, 25, 14);

    // ---- Street dressing ----
    b.car(-14, 0, -14, 0.0, 0x8a1c2c, 'car', PINK);
    b.car(15, 0, 14, Math.PI, 0x1c2c6a, 'car', CYAN);
    b.car(-15, 0, 15, Math.PI / 2, 0x2a2a2a, 'truck');
    b.car(14, 0, -16, Math.PI / 2, 0xe0b020, 'car');
    b.car(0, 0, -37, 0, 0x404858, 'truck');
    b.car(-4, 0, 40, 0, 0x6a2080, 'car', PURPLE);
    b.barrier(-16, 0, 0, Math.PI / 2);
    b.barrier(16, 0, 0, Math.PI / 2);
    b.barrier(0, 0, -17, 0);
    b.barrier(0, 0, 17, 0);
    b.vending(-19.2, 0, -14, Math.PI / 2, CYAN);
    b.vending(19.2, 0, 14, -Math.PI / 2, PINK);
    b.vending(-12, 0, 19.4, Math.PI, GREEN);
    b.dumpster(-42, 0, -20, 0);
    b.dumpster(42, 0, 20, 0);
    b.dumpster(-20, 0, -42, Math.PI / 2);
    b.crateStack(40, 0, -40, 0.2, 'container');
    b.crateStack(-40, 0, 40, 0.5, 'container');
    b.crateStack(-41, 0, -41, -0.3, 'wood');
    b.crateStack(40, 0, 40, 0.7, 'wood');
    // street lamps
    b.lamp(-19.5, 0, 19.5, 0xffc890, 5.5, -Math.PI / 4, true);
    b.lamp(19.5, 0, -19.5, 0xffc890, 5.5, (3 * Math.PI) / 4, true);
    b.lamp(19.5, 0, 19.5, 0xc8e0ff, 5.5, (-3 * Math.PI) / 4, false);
    b.lamp(-19.5, 0, -19.5, 0xc8e0ff, 5.5, Math.PI / 4, false);
    // food stall (south street)
    b.awning(19, 0, 38, 4, 2.4, 0xd04030);
    b.awning(-19, 0, -38, 4, 2.4, 0x3060c0);
    b.neonSign(19, 2.9, 36.7, 3.5, 0.6, ORANGE, Math.PI);
    b.light(19, 2.6, 37, ORANGE, 18, 10);
    // outer ring cover
    for (const [x, z, r] of [[-43, 0, Math.PI / 2], [0, -43.5, 0], [0, 43.5, 0], [43, -28, Math.PI / 2], [-43, 28, Math.PI / 2]]) {
      b.barrier(x, 0, z, r);
    }
    b.sandbags(-28, 0, -43, 4, 0);
    b.sandbags(28, 0, 43, 4, 0);

    // invisible bounds
    b.blocker(0, -2, -46.5, 100, 40, 1);
    b.blocker(0, -2, 46.5, 100, 40, 1);
    b.blocker(-46.5, -2, 0, 1, 40, 100);
    b.blocker(46.5, -2, 0, 1, 40, 100);

    // ---- Gameplay markers ----
    // team 0 (south), team 1 (north)
    for (const x of [-12, -6, 0, 6, 12]) {
      b.spawn(x, 0, 42, 0, 0);
      b.spawn(x, 0, -42, Math.PI, 1);
    }
    b.spawn(-30, 0, 42, -Math.PI / 2, 0);
    b.spawn(30, 0, 42, Math.PI / 2, 0);
    b.spawn(-30, 0, -42, -Math.PI / 2, 1);
    b.spawn(30, 0, -42, Math.PI / 2, 1);
    // FFA spread
    const ffa = [
      [-30, 0, -14], [30, 0, 14], [-14, 0, 30], [14, 0, -30], [0, 0.4, -6], [0, 0.4, 6],
      [-42, 0, -42], [42, 0, 42], [42, 0, -42], [-42, 0, 42], [-38, 0, 5], [41, 0, 0],
      [28, 0.15, -26], [-28, 0.15, 26], [-28, 0.15, -26], [28, 0.15, 26], [38, deckY, 0], [-24, 0, -24], [24, 0, 24],
    ];
    for (const [x, y, z] of ffa) b.spawn(x, y, z, Math.atan2(x, z), -1);

    b.point('A', -37, 0.12, 0, 5);
    b.point('B', 0, 1.6, 0, 6);
    b.point('C', 38, deckY, 0, 5);

    b.pickup('health', -28, 0, -17);
    b.pickup('health', 28, 0, 17);
    b.pickup('health', -38, 0.12, 8);
    b.pickup('health', 40, deckY, -8);
    b.pickup('armor', 0, roofY + 0.3, -28);
    b.pickup('armor', 0, roofY + 0.3, 28);
    b.pickup('weapon', 0, 1.6, 1.8, { weapon: 'rocket' });
    b.pickup('weapon', -28, roofY + 0.3, 28, { weapon: 'sniper' });
    b.pickup('weapon', 28, roofY + 0.3, -28, { weapon: 'railgun' });
    b.pickup('weapon', clubX - 2, 0.12, 6, { weapon: 'autoshotgun' });
    b.pickup('weapon', pkX + 4, deckY, 0, { weapon: 'lmg' });
    b.pickup('ammo', -20, 0, 0);
    b.pickup('ammo', 20, 0, 0);
    b.pickup('ammo', 0, 0, -20);
    b.pickup('ammo', 0, 0, 20);
    b.pickup('grenade', -28, roofY + 0.3, -28);
    b.pickup('grenade', 28, roofY + 0.3, 28);
  },
};
