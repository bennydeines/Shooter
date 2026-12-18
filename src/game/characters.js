// Playable operators: role, tactical ability kit (Q / E / C / X), default loadouts and skins.
// All operators share the same health, speed and hitbox: only kit and equipment differ.

export const SKIN_UNLOCKS = { 0: 0, 1: 0, 2: 2, 3: 4, 4: 7 };

const skinSet = (std, alt) => [
  { name: 'Standard', ...std },
  { name: 'Schatten', primary: 0x1b1d22, secondary: 0x0c0d10, accent: 0xff2a3c, metal: 0.55, rough: 0.35 },
  { name: 'Arktis', primary: 0xe4eaf0, secondary: 0x6e7c8c, accent: 0x40b8ff, metal: 0.25, rough: 0.45 },
  { name: 'Gold-Elite', primary: 0xd8a83a, secondary: 0x1a1612, accent: 0xffe090, metal: 1.0, rough: 0.22 },
  { name: 'Prisma', primary: 0x202430, secondary: 0x101218, accent: 0xff40ff, metal: 0.8, rough: 0.2, prism: true, ...alt },
];

export const CHARACTERS = [
  {
    id: 'kairo', name: 'KAIRO', role: 'Angriff', hp: 100, speed: 1.0,
    desc: 'Eröffnet Gefechte: blendet die Ecke, springt hinein und gewinnt das Duell.',
    primary: 'ar', secondary: 'pistol', melee: 'knife',
    kit: [{ id: 'flash', charges: 2 }, { id: 'dash' }, { id: 'stim' }, { id: 'assault', cost: 7 }],
    build: { bulk: 1.0, height: 1.0, helmet: 'visor', pads: 1.0, pack: 'standard' },
    skins: skinSet({ primary: 0x4a5a6c, secondary: 0x23272e, accent: 0x30e8ff, metal: 0.5, rough: 0.42 }),
  },
  {
    id: 'brakka', name: 'BRAKKA', role: 'Verteidigung', hp: 100, speed: 1.0,
    desc: 'Hält Stellungen. Stacheldraht und Stahlschild machen jeden Zugang teuer.',
    primary: 'lmg', secondary: 'revolver', melee: 'hammer',
    kit: [{ id: 'wire' }, { id: 'barricade' }, { id: 'armor' }, { id: 'fortress', cost: 7 }],
    build: { bulk: 1.3, height: 1.06, helmet: 'heavy', pads: 1.5, pack: 'heavy' },
    skins: skinSet({ primary: 0x6a5a3a, secondary: 0x2a2620, accent: 0xffa020, metal: 0.6, rough: 0.5 }),
  },
  {
    id: 'nyx', name: 'NYX', role: 'Infiltration', hp: 100, speed: 1.0,
    desc: 'Lautlos hinter die Linien. Rauch zum Verschwinden, Wurfmesser für den stillen Kill.',
    primary: 'smg', secondary: 'machinepistol', melee: 'katana',
    kit: [{ id: 'smoke', charges: 1 }, { id: 'knives' }, { id: 'stealth' }, { id: 'thermal', cost: 7 }],
    build: { bulk: 0.86, height: 0.97, helmet: 'sleek', pads: 0.6, pack: 'slim' },
    skins: skinSet({ primary: 0x3a2a4a, secondary: 0x141018, accent: 0xb040ff, metal: 0.4, rough: 0.35 }),
  },
  {
    id: 'sera', name: 'SERA', role: 'Sanitäterin', hp: 100, speed: 1.0,
    desc: 'Hält das Team im Kampf: Rauch für Deckung, Sanitätspack für frische Kräfte.',
    primary: 'burst', secondary: 'pistol', melee: 'knife',
    kit: [{ id: 'smoke', charges: 2 }, { id: 'medpack' }, { id: 'conc' }, { id: 'lazarett', cost: 7 }],
    build: { bulk: 0.94, height: 0.98, helmet: 'medic', pads: 0.9, pack: 'medic' },
    skins: skinSet({ primary: 0xdfe4e8, secondary: 0x2c3a40, accent: 0x40ff90, metal: 0.3, rough: 0.4 }),
  },
  {
    id: 'juno', name: 'JUNO', role: 'Ingenieurin', hp: 100, speed: 1.0,
    desc: 'Sichert Flanken mit Technik: Stolperdrähte, Sensoren und ein Wächter-Turm.',
    primary: 'shotgun', secondary: 'pistol', melee: 'hammer',
    kit: [{ id: 'tripwire', charges: 2 }, { id: 'turret' }, { id: 'sensor' }, { id: 'lockdown', cost: 8 }],
    build: { bulk: 1.0, height: 0.96, helmet: 'goggles', pads: 1.0, pack: 'tool' },
    skins: skinSet({ primary: 0xc8782a, secondary: 0x2a2a2e, accent: 0xffd040, metal: 0.45, rough: 0.45 }),
  },
  {
    id: 'korda', name: 'KORDA', role: 'Sprengmeister', hp: 100, speed: 1.0,
    desc: 'Räumt Stellungen frei: Brandsatz, Splittergranaten und schwerer Mörser.',
    primary: 'grenadelauncher', secondary: 'revolver', melee: 'hammer',
    kit: [{ id: 'molotov' }, { id: 'frag', charges: 2 }, { id: 'conc' }, { id: 'mortar', cost: 8 }],
    build: { bulk: 1.12, height: 1.0, helmet: 'gasmask', pads: 1.2, pack: 'bombs' },
    skins: skinSet({ primary: 0x7a2a22, secondary: 0x241a18, accent: 0xff5020, metal: 0.5, rough: 0.5 }),
  },
  {
    id: 'hawk', name: 'HAWK', role: 'Aufklärung', hp: 100, speed: 1.0,
    desc: 'Findet den Gegner, bevor er schießt: Pfeil, Sensor und Drohne.',
    primary: 'sniper', secondary: 'machinepistol', melee: 'knife',
    kit: [{ id: 'flash', charges: 1 }, { id: 'dart' }, { id: 'sensor' }, { id: 'drone', cost: 7 }],
    build: { bulk: 0.95, height: 1.02, helmet: 'hood', pads: 0.8, pack: 'antenna' },
    skins: skinSet({ primary: 0x4a5a3a, secondary: 0x22261c, accent: 0xffe040, metal: 0.35, rough: 0.5 }),
  },
  {
    id: 'volt', name: 'VOLT', role: 'Kontrolle', hp: 100, speed: 1.0,
    desc: 'Nimmt dem Gegner die Sicht: Rauch, Feuer und Draht teilen die Karte.',
    primary: 'autoshotgun', secondary: 'pistol', melee: 'katana',
    kit: [{ id: 'molotov' }, { id: 'smoke', charges: 2 }, { id: 'wire' }, { id: 'smokewall', cost: 7 }],
    build: { bulk: 1.15, height: 1.03, helmet: 'crest', pads: 1.3, pack: 'coil' },
    skins: skinSet({ primary: 0x2a4a8a, secondary: 0x161a24, accent: 0x60c0ff, metal: 0.6, rough: 0.35 }),
  },
];

export const ENEMY_SKIN = { name: 'Synth', primary: 0x2a2c30, secondary: 0x121214, accent: 0xff2020, metal: 0.7, rough: 0.35 };
export const ENEMY_BOSS_SKIN = { name: 'Titan', primary: 0x3a1a1a, secondary: 0x100808, accent: 0xff5010, metal: 0.8, rough: 0.3 };

export function charById(id) {
  return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
}

export const TEAM_COLORS = [0x3aa0ff, 0xff4a3a];
export const TEAM_NAMES = ['Blau', 'Rot'];
