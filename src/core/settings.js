// Persistent settings + player profile (localStorage).
const KEY = 'voltstrike.v1';

export const DEFAULT_SETTINGS = {
  quality: 'auto',
  renderScale: 1,
  fov: 90,
  mouseSens: 1,
  adsSens: 1,
  padSens: 1,
  invertY: false,
  aimAssist: true,
  aimAssistStrength: 1,
  bob: 1,
  shake: 1,
  sfx: 0.8,
  music: 0.45,
  split2: 'h',
  showFps: false,
};

const DEFAULT_PROFILE = {
  xp: 0,
  matches: 0,
  wins: 0,
  kills: 0,
  players: {}, // per slot index: { char, skin, primary, secondary }
  lastMatch: null,
};

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    /* ignore */
  }
  return {};
}

const data = load();
export const settings = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
export const profile = { ...DEFAULT_PROFILE, ...(data.profile || {}) };

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ settings, profile }));
  } catch (e) {
    /* ignore quota / private mode */
  }
}

export function levelFromXp(xp) {
  // 1000 xp per level early, slowly increasing
  let lvl = 1;
  let need = 800;
  let rest = xp;
  while (rest >= need && lvl < 99) {
    rest -= need;
    lvl++;
    need = Math.round(need * 1.12);
  }
  return { level: lvl, into: rest, need };
}
