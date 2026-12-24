import * as worldMap from '../data/campaigns/worldMap';
import { buildShapes, landNeighbors } from '../src/render/regionShapes';

/** Reads off the drawing which regions of the world touch: the text of worldNeighbors.ts. */
export function neighborsFile(): string {
  const lines = [...landNeighbors(buildShapes(worldMap))].map(([id, others]) => `  ${id}: '${others.join(' ')}',`);
  return [
    '/** Neighbors over land. Made from the drawing by `node scripts/run-neighbors.mjs`: do not change it by hand. */',
    'export const worldNeighbors: Readonly<Record<string, string>> = {', ...lines, '};', '',
  ].join('\n');
}
