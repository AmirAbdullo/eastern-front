import { battleTerrain, COLUMNS, LINES, wayOf, type Way } from '../../data/map/battleground';
import { decodeRuns } from '../../data/map/lines';
import { provinceFacts } from '../../data/map/provinces';
import type { World } from '../core/campaign/types';

type Maps = Readonly<Record<string, Partial<Readonly<Record<Way, string>>>>>;

let maps: Maps = {};

/** Fetches the ground for battles, which nobody needs before the first one. Battles before that make up their own. */
export async function loadBattlegrounds(): Promise<void> {
  maps = (await import('../../data/map/battles.json')).default as Maps;
}

export const battleground: NonNullable<World['battleground']> = (province, from) => {
  const [here, there] = [provinceFacts[province]?.at, provinceFacts[from]?.at];
  if (!here || !there) return null;
  const way = wayOf(there, here);
  const runs = maps[province]?.[way];
  if (!runs) return null;
  const terrain = decodeRuns(runs, COLUMNS * LINES);
  return {
    attackersLeft: way === 'west' || way === 'north',
    rows: Array.from({ length: LINES }, (_, row) => Array.from({ length: COLUMNS }, (_, col) => battleTerrain[terrain[row * COLUMNS + col]!]!)),
  };
};
