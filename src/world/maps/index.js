import neon from './neon.js';
import desert from './desert.js';
import arctic from './arctic.js';
import foundry from './foundry.js';
import jungle from './jungle.js';

export const MAPS = [neon, desert, arctic, foundry, jungle];

export function mapById(id) {
  return MAPS.find((m) => m.id === id) || MAPS[0];
}
