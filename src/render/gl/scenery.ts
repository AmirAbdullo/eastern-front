import { Container } from 'pixi.js';
import type { WorldShapes } from '../regionShapes';
import type { MapLayer } from './frame';
import type { Pictures } from './pictures';
import type { Sky } from './sky';

/*
 * What stands on the land and is no part of the game: rails, the ground plans of towns, trees, houses and factories. Nothing
 * of it can be clicked. (Package D, with shaders/scenery.ts. So far there is none.)
 */

/** One for each map, made in steps with room for others in between. It lies on the land and the rivers, and under all borders. */
export function* createScenery(_shapes: WorldShapes, _pictures: Pictures, _sky: Sky): Generator<void, MapLayer> {
  const surface = new Container();
  return {
    surface,
    update: () => ({ more: false, drawing: false }),
    destroy: () => surface.destroy({ children: true }),
  };
}
