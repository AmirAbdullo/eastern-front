import { Container } from 'pixi.js';
import { loadScenery, type Scenery } from '../../../data/map/scenery';
import type { MapLayer } from './frame';
import type { Pictures } from './pictures';
import { discard, type Basis } from './view';

/*
 * What stands on the land and is no part of the game: rails, the ground plans of towns, trees, houses and factories. Nothing
 * of it can be clicked. (Package D, with shaders/scenery.ts. So far there is none.)
 */

const NONE: Scenery = { rails: [], places: [] };

/**
 * One for each map, made in steps with room for others in between. It lies on the land and the rivers, and under all borders.
 * What comes later still has its meshes from the start, with empty shapes, or the graphics card would learn their programs
 * while somebody is looking.
 */
export function* createScenery(basis: Basis, _pictures: Pictures): Generator<void, MapLayer> {
  const surface = new Container();
  let asked = false;
  /** Rails and towns, once they are there. */
  let known: Scenery | null = null;
  return {
    surface,
    update({ when }) {
      // Only the title has an hour of its own. It shows the map from too far away for any of this.
      if (!asked && when.hour === undefined) {
        asked = true;
        void loadScenery().catch(() => NONE).then((scenery) => { known = scenery; });
      }
      return { more: asked && known === null, drawing: false };
    },
    destroy: () => discard([surface], basis),
  };
}
