// Playable operators: stats, abilities, passives, default loadouts and skins.

export const SKIN_UNLOCKS = { 0: 0, 1: 0, 2: 2, 3: 4, 4: 7 };

const skinSet = (std, alt) => [
  { name: 'Standard', ...std },
  { name: 'Phantom', primary: 0x1b1d22, secondary: 0x0c0d10, accent: 0xff2a3c, metal: 0.55, rough: 0.35 },
  { name: 'Arktis', primary: 0xe4eaf0, secondary: 0x6e7c8c, accent: 0x40b8ff, metal: 0.25, rough: 0.45 },
  { name: 'Gold-Elite', primary: 0xd8a83a, secondary: 0x1a1612, accent: 0xffe090, metal: 1.0, rough: 0.22 },
  { name: 'Prisma', primary: 0x202430, secondary: 0x101218, accent: 0xff40ff, metal: 0.8, rough: 0.2, prism: true, ...alt },
];

export const CHARACTERS = [
  {
    id: 'kairo', name: 'KAIRO', role: 'Sturm', hp: 100, speed: 1.0,
    desc: 'Vielseitiger Frontkämpfer. Adrenalin pusht Tempo und Feuerrate.',
    primary: 'ar', secondary: 'pistol', melee: 'knife',
    ability: { id: 'adrenaline', name: 'Adrenalin', desc: '+30% Tempo & Feuerrate für 6 s', cd: 20, dur: 6 },
    passive: { id: 'fastreload', name: 'Schnellladen', desc: 'Nachladen 25% schneller' },
    build: { bulk: 1.0, height: 1.0, helmet: 'visor', pads: 1.0, pack: 'standard' },
    skins: skinSet({ primary: 0x4a5a6c, secondary: 0x23272e, accent: 0x30e8ff, metal: 0.5, rough: 0.42 }),
  },
  {
    id: 'brakka', name: 'BRAKKA', role: 'Tank', hp: 150, speed: 0.88,
    desc: 'Gepanzerter Koloss. Stellt eine Energie-Barriere gegen Kugeln auf.',
    primary: 'lmg', secondary: 'revolver', melee: 'hammer',
    ability: { id: 'barrier', name: 'Energie-Barriere', desc: 'Kugelsichere Wand für 8 s', cd: 22, dur: 8 },
    passive: { id: 'armored', name: 'Panzerung', desc: '15% weniger Schaden' },
    build: { bulk: 1.3, height: 1.06, helmet: 'heavy', pads: 1.5, pack: 'heavy' },
    skins: skinSet({ primary: 0x6a5a3a, secondary: 0x2a2620, accent: 0xffa020, metal: 0.6, rough: 0.5 }),
  },
  {
    id: 'nyx', name: 'NYX', role: 'Infiltratorin', hp: 85, speed: 1.12,
    desc: 'Schnell und tödlich. Tarnfeld macht sie fast unsichtbar.',
    primary: 'smg', secondary: 'machinepistol', melee: 'katana',
    ability: { id: 'cloak', name: 'Phasen-Tarnung', desc: 'Nahezu unsichtbar für 6 s', cd: 18, dur: 6 },
    passive: { id: 'doublejump', name: 'Doppelsprung', desc: 'Kann in der Luft erneut springen' },
    build: { bulk: 0.86, height: 0.97, helmet: 'sleek', pads: 0.6, pack: 'slim' },
    skins: skinSet({ primary: 0x3a2a4a, secondary: 0x141018, accent: 0xb040ff, metal: 0.4, rough: 0.35 }),
  },
  {
    id: 'sera', name: 'SERA', role: 'Sanitäterin', hp: 100, speed: 1.0,
    desc: 'Hält das Team am Leben. Nano-Puls heilt sich und Verbündete.',
    primary: 'burst', secondary: 'pistol', melee: 'knife',
    ability: { id: 'heal', name: 'Nano-Puls', desc: 'Heilt 60 LP (dich + Team im Umkreis)', cd: 16, dur: 0 },
    passive: { id: 'regen', name: 'Bio-Regeneration', desc: 'Regeneriert früher und schneller' },
    build: { bulk: 0.94, height: 0.98, helmet: 'medic', pads: 0.9, pack: 'medic' },
    skins: skinSet({ primary: 0xdfe4e8, secondary: 0x2c3a40, accent: 0x40ff90, metal: 0.3, rough: 0.4 }),
  },
  {
    id: 'juno', name: 'JUNO', role: 'Ingenieurin', hp: 100, speed: 0.98,
    desc: 'Tüftlerin mit automatischem Geschützturm.',
    primary: 'shotgun', secondary: 'pistol', melee: 'hammer',
    ability: { id: 'turret', name: 'Wächter-Turm', desc: 'Auto-Geschütz für 20 s', cd: 26, dur: 20 },
    passive: { id: 'scavenger', name: 'Plünderer', desc: 'Kills geben Munition, +1 Granate' },
    build: { bulk: 1.0, height: 0.96, helmet: 'goggles', pads: 1.0, pack: 'tool' },
    skins: skinSet({ primary: 0xc8782a, secondary: 0x2a2a2e, accent: 0xffd040, metal: 0.45, rough: 0.45 }),
  },
  {
    id: 'raze', name: 'RAZE', role: 'Sprengmeister', hp: 110, speed: 0.96,
    desc: 'Liebt Explosionen. Wirft eine Cluster-Bombe.',
    primary: 'grenadelauncher', secondary: 'revolver', melee: 'hammer',
    ability: { id: 'cluster', name: 'Cluster-Bombe', desc: 'Granate, die in 5 Sprengsätze zerfällt', cd: 15, dur: 0 },
    passive: { id: 'blastproof', name: 'Sprengschutz', desc: '50% weniger Explosionsschaden' },
    build: { bulk: 1.12, height: 1.0, helmet: 'gasmask', pads: 1.2, pack: 'bombs' },
    skins: skinSet({ primary: 0x7a2a22, secondary: 0x241a18, accent: 0xff5020, metal: 0.5, rough: 0.5 }),
  },
  {
    id: 'hawk', name: 'HAWK', role: 'Scharfschütze', hp: 90, speed: 1.0,
    desc: 'Präzise auf Distanz. Puls-Scan zeigt Gegner durch Wände.',
    primary: 'sniper', secondary: 'machinepistol', melee: 'knife',
    ability: { id: 'scan', name: 'Puls-Scan', desc: 'Gegner im Umkreis 45 m sichtbar (7 s)', cd: 20, dur: 7 },
    passive: { id: 'steady', name: 'Ruhige Hand', desc: '+15% Kopfschuss-Schaden, schnelleres Zielen' },
    build: { bulk: 0.95, height: 1.02, helmet: 'hood', pads: 0.8, pack: 'antenna' },
    skins: skinSet({ primary: 0x4a5a3a, secondary: 0x22261c, accent: 0xffe040, metal: 0.35, rough: 0.5 }),
  },
  {
    id: 'volt', name: 'VOLT', role: 'Brawler', hp: 120, speed: 1.05,
    desc: 'Nahkampf-Monster. Blitz-Sprint rammt alles um.',
    primary: 'autoshotgun', secondary: 'pistol', melee: 'katana',
    ability: { id: 'dash', name: 'Blitz-Sprint', desc: 'Schneller Sprint nach vorn, 60 Schaden bei Treffer', cd: 8, dur: 0.35 },
    passive: { id: 'brawler', name: 'Schläger', desc: '+50% Nahkampfschaden' },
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
