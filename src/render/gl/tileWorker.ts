import { detailTile } from './tiles';

/** Makes the tile away from the page, which would not answer for a third of a second, or over a second on a slow device. */
const tile = detailTile();
postMessage(tile, { transfer: [tile.buffer] });
