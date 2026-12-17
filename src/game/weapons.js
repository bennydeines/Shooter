// Weapon definitions. Damage tuned for 100 HP baseline. Spread values are radians (cone half-angle).
// range: [falloffStart, falloffEnd, minMultiplier]

export const WEAPONS = {
  // ---------------- Secondaries ----------------
  pistol: {
    name: 'P9 Viper', cls: 'Pistole', slot: 'secondary', type: 'hitscan',
    damage: 26, head: 2.0, rpm: 420, auto: false, mag: 15, reserve: 90, reload: 1.25,
    spread: 0.012, adsSpread: 0.003, moveSpread: 0.018, recoil: { v: 0.022, h: 0.008 }, kick: 0.06,
    range: [22, 45, 0.6], adsFov: 0.82, adsTime: 0.13, speedMul: 1.0, sound: 'pistol', tracer: 0xffd080,
  },
  revolver: {
    name: 'Magnum .50', cls: 'Revolver', slot: 'secondary', type: 'hitscan',
    damage: 58, head: 2.0, rpm: 150, auto: false, mag: 6, reserve: 36, reload: 2.1,
    spread: 0.014, adsSpread: 0.002, moveSpread: 0.02, recoil: { v: 0.075, h: 0.015 }, kick: 0.14,
    range: [28, 60, 0.6], adsFov: 0.78, adsTime: 0.16, speedMul: 1.0, sound: 'revolver', tracer: 0xffc060,
  },
  machinepistol: {
    name: 'Wasp MP', cls: 'Maschinenpistole', slot: 'secondary', type: 'hitscan',
    damage: 14, head: 1.6, rpm: 950, auto: true, mag: 22, reserve: 132, reload: 1.4,
    spread: 0.024, adsSpread: 0.012, moveSpread: 0.012, recoil: { v: 0.012, h: 0.012 }, kick: 0.035,
    range: [10, 26, 0.5], adsFov: 0.85, adsTime: 0.12, speedMul: 1.0, sound: 'smg', tracer: 0xffe0a0,
  },

  // ---------------- Primaries ----------------
  smg: {
    name: 'Hornet SMG', cls: 'MP', slot: 'primary', type: 'hitscan',
    damage: 18, head: 1.6, rpm: 840, auto: true, mag: 32, reserve: 192, reload: 1.7,
    spread: 0.022, adsSpread: 0.008, moveSpread: 0.01, recoil: { v: 0.011, h: 0.009 }, kick: 0.035,
    range: [14, 32, 0.55], adsFov: 0.8, adsTime: 0.15, speedMul: 1.04, sound: 'smg', tracer: 0xffe0a0,
  },
  ar: {
    name: 'AR-7 Talon', cls: 'Sturmgewehr', slot: 'primary', type: 'hitscan',
    damage: 24, head: 1.8, rpm: 640, auto: true, mag: 30, reserve: 180, reload: 2.0,
    spread: 0.017, adsSpread: 0.0035, moveSpread: 0.02, recoil: { v: 0.016, h: 0.008 }, kick: 0.04,
    range: [30, 70, 0.7], adsFov: 0.72, adsTime: 0.2, speedMul: 1.0, sound: 'rifle', tracer: 0xffd080,
  },
  burst: {
    name: 'Tri-Burst BR', cls: 'Feuerstoßgewehr', slot: 'primary', type: 'hitscan',
    damage: 29, head: 1.9, rpm: 270, burst: 3, burstRpm: 1150, auto: true, mag: 24, reserve: 144, reload: 2.1,
    spread: 0.014, adsSpread: 0.002, moveSpread: 0.02, recoil: { v: 0.014, h: 0.006 }, kick: 0.04,
    range: [35, 80, 0.75], adsFov: 0.66, adsTime: 0.2, speedMul: 1.0, sound: 'burst', tracer: 0x9fe8ff,
  },
  shotgun: {
    name: 'Breacher 12G', cls: 'Pump-Schrotflinte', slot: 'primary', type: 'hitscan',
    damage: 12, pellets: 10, head: 1.4, rpm: 72, auto: false, mag: 6, reserve: 36, reload: 0.5, shellReload: true,
    spread: 0.075, adsSpread: 0.058, moveSpread: 0.0, recoil: { v: 0.09, h: 0.02 }, kick: 0.16,
    range: [7, 22, 0.25], adsFov: 0.86, adsTime: 0.16, speedMul: 1.0, sound: 'shotgun', tracer: 0xffc880,
  },
  autoshotgun: {
    name: 'Riot AS-20', cls: 'Auto-Schrotflinte', slot: 'primary', type: 'hitscan',
    damage: 9, pellets: 8, head: 1.3, rpm: 230, auto: true, mag: 10, reserve: 50, reload: 2.4,
    spread: 0.085, adsSpread: 0.07, moveSpread: 0.0, recoil: { v: 0.05, h: 0.025 }, kick: 0.1,
    range: [6, 18, 0.25], adsFov: 0.88, adsTime: 0.16, speedMul: 0.98, sound: 'shotgun', tracer: 0xffc880,
  },
  dmr: {
    name: 'Marksman DMR', cls: 'Präzisionsgewehr', slot: 'primary', type: 'hitscan',
    damage: 48, head: 2.1, rpm: 250, auto: false, mag: 12, reserve: 72, reload: 2.2,
    spread: 0.02, adsSpread: 0.0008, moveSpread: 0.03, recoil: { v: 0.04, h: 0.01 }, kick: 0.08,
    range: [50, 110, 0.8], adsFov: 0.42, adsTime: 0.24, speedMul: 0.97, sound: 'dmr', tracer: 0xfff0c0, scope: 'holo',
  },
  sniper: {
    name: 'Longshot .338', cls: 'Scharfschützengewehr', slot: 'primary', type: 'hitscan',
    damage: 95, head: 2.5, rpm: 46, auto: false, mag: 5, reserve: 30, reload: 2.8, bolt: true,
    spread: 0.07, adsSpread: 0.0, moveSpread: 0.06, recoil: { v: 0.11, h: 0.02 }, kick: 0.2,
    range: [120, 200, 0.9], adsFov: 0.2, adsTime: 0.3, speedMul: 0.93, sound: 'sniper', tracer: 0xffffff, scope: 'sniper', pierce: 1,
  },
  lmg: {
    name: 'Juggernaut LMG', cls: 'Leichtes MG', slot: 'primary', type: 'hitscan',
    damage: 22, head: 1.7, rpm: 720, auto: true, mag: 100, reserve: 200, reload: 4.2,
    spread: 0.026, adsSpread: 0.007, moveSpread: 0.03, recoil: { v: 0.013, h: 0.012 }, kick: 0.045, spinUp: 0.25,
    range: [30, 65, 0.65], adsFov: 0.76, adsTime: 0.3, speedMul: 0.86, sound: 'lmg', tracer: 0xff9a60,
  },
  plasma: {
    name: 'Ion Plasma', cls: 'Energiewaffe', slot: 'primary', type: 'projectile',
    damage: 21, head: 1.5, rpm: 560, auto: true, mag: 40, reserve: 200, reload: 1.9,
    spread: 0.012, adsSpread: 0.006, moveSpread: 0.01, recoil: { v: 0.008, h: 0.005 }, kick: 0.03,
    projectile: { kind: 'plasma', speed: 75, gravity: 0, radius: 0.12, splashR: 1.2, splashDmg: 9, life: 2.2, color: 0xb070ff },
    adsFov: 0.8, adsTime: 0.18, speedMul: 1.0, sound: 'plasma',
  },
  grenadelauncher: {
    name: 'Thumper GL', cls: 'Granatwerfer', slot: 'primary', type: 'projectile',
    damage: 45, head: 1, rpm: 110, auto: false, mag: 6, reserve: 18, reload: 3.0,
    spread: 0.008, adsSpread: 0.004, moveSpread: 0.01, recoil: { v: 0.06, h: 0.01 }, kick: 0.12,
    projectile: { kind: 'grenade', speed: 32, gravity: 18, radius: 0.12, splashR: 4.2, splashDmg: 95, fuse: 1.6, bounce: 0.45, impactPlayers: true, life: 6, color: 0x60ff60 },
    adsFov: 0.85, adsTime: 0.2, speedMul: 0.95, sound: 'launcher',
  },

  // ---------------- Power weapons (map pickups) ----------------
  rocket: {
    name: 'Hellfire RL', cls: 'Raketenwerfer', slot: 'primary', type: 'projectile', power: true,
    damage: 60, head: 1, rpm: 65, auto: false, mag: 1, reserve: 4, reload: 2.3,
    spread: 0.004, adsSpread: 0.0, moveSpread: 0.01, recoil: { v: 0.09, h: 0.01 }, kick: 0.25,
    projectile: { kind: 'rocket', speed: 42, gravity: 0, radius: 0.15, splashR: 5.5, splashDmg: 120, life: 5, color: 0xffa040 },
    adsFov: 0.8, adsTime: 0.25, speedMul: 0.88, sound: 'rocket',
  },
  railgun: {
    name: 'Lancer Rail', cls: 'Railgun', slot: 'primary', type: 'hitscan', power: true,
    damage: 140, head: 1.5, rpm: 52, auto: false, mag: 3, reserve: 9, reload: 2.6, charge: 0.45,
    spread: 0.0, adsSpread: 0.0, moveSpread: 0.005, recoil: { v: 0.1, h: 0.0 }, kick: 0.22, pierce: 4,
    range: [200, 300, 1], adsFov: 0.45, adsTime: 0.25, speedMul: 0.92, sound: 'railgun', tracer: 0x40c8ff, beam: true, scope: 'holo',
  },
  minigun: {
    name: 'Titan Minigun', cls: 'Gatling', slot: 'primary', type: 'hitscan', power: true,
    damage: 16, head: 1.5, rpm: 1500, auto: true, mag: 200, reserve: 200, reload: 5,
    spread: 0.035, adsSpread: 0.03, moveSpread: 0.0, recoil: { v: 0.006, h: 0.008 }, kick: 0.03, spinUp: 0.6,
    range: [25, 50, 0.6], adsFov: 0.9, adsTime: 0.3, speedMul: 0.75, sound: 'lmg', tracer: 0xffa050,
  },

  // ---------------- Melee ----------------
  knife: {
    name: 'Kampfmesser', cls: 'Nahkampf', slot: 'melee', type: 'melee',
    damage: 55, backstab: 150, rate: 2.2, reach: 2.1, arc: 0.6, speedMul: 1.08, sound: 'slash',
  },
  katana: {
    name: 'Plasma-Katana', cls: 'Nahkampf', slot: 'melee', type: 'melee',
    damage: 75, backstab: 150, rate: 1.5, reach: 2.7, arc: 0.9, speedMul: 1.05, sound: 'slashHeavy',
  },
  hammer: {
    name: 'Vorschlaghammer', cls: 'Nahkampf', slot: 'melee', type: 'melee',
    damage: 105, backstab: 150, rate: 0.85, reach: 2.4, arc: 0.7, knock: 9, speedMul: 0.97, sound: 'smash',
  },
};

export const GRENADE = { kind: 'frag', speed: 20, gravity: 18, radius: 0.12, splashR: 5, splashDmg: 105, fuse: 1.8, bounce: 0.4, life: 6, color: 0xffcc40 };

export const PRIMARIES = ['ar', 'smg', 'burst', 'shotgun', 'autoshotgun', 'dmr', 'sniper', 'lmg', 'plasma', 'grenadelauncher'];
export const SECONDARIES = ['pistol', 'revolver', 'machinepistol'];
export const MELEES = ['knife', 'katana', 'hammer'];

// Gun Game progression
export const GUNGAME = ['railgun', 'rocket', 'lmg', 'ar', 'burst', 'smg', 'plasma', 'autoshotgun', 'shotgun', 'dmr', 'sniper', 'grenadelauncher', 'revolver', 'machinepistol', 'pistol', 'knife'];

export function rpmToInterval(rpm) {
  return 60 / rpm;
}
