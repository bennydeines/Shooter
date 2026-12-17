import neon from './neon.js';

export const MAPS = [neon];

export function mapById(id) {
  return MAPS.find((m) => m.id === id) || MAPS[0];
}
