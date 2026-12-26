import { halfOf, layerOf, layers, noisePicture } from './detail';

/* Makes the detail of the land away from the page, which would not answer for several seconds. */

/** The noise, or some of the layers in pictures of this many pixels on a side. */
export type Wish = 'noise' | { readonly numbers: readonly number[]; readonly size: number };
/** One layer, from its largest picture down to a single pixel. */
export interface Layer {
  readonly number: number;
  readonly levels: readonly Uint8Array<ArrayBuffer>[];
}

/** All sizes of one layer, from `size` down. */
export function levelsOf(number: number, size: number): Uint8Array<ArrayBuffer>[] {
  const levels = [layerOf(layers[number]!)];
  while (levels.at(-1)!.length > 4) levels.push(halfOf(levels.at(-1)!));
  return levels.filter(({ length }) => length <= size * size * 4);
}

if ('WorkerGlobalScope' in globalThis) {
  addEventListener('message', ({ data }: MessageEvent<Wish>) => {
    if (data === 'noise') {
      const picture = noisePicture();
      postMessage(picture, { transfer: [picture.buffer] });
      return;
    }
    for (const number of data.numbers) {
      const levels = levelsOf(number, data.size);
      postMessage({ number, levels } satisfies Layer, { transfer: levels.map(({ buffer }) => buffer) });
    }
  });
}
