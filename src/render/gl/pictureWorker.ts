/*
 * Reads the grey pictures of the world away from the page: the largest have 30 million pixels. It gathers the numbers that
 * belong together, and cuts them into pieces that the graphics card takes in one go.
 */

/** A file with grey planes of the same size, one below the other. */
export interface Sheet {
  readonly url: string;
  readonly planes: number;
}

export interface Order {
  /** From left to right. The planes of all sheets of a part, in this order, are the channels of its pixels. */
  readonly parts: readonly (readonly Sheet[])[];
  /** Half as wide and as high as the files. */
  readonly half: boolean;
}

export interface Piece {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array<ArrayBuffer>;
}

export interface Picture {
  readonly width: number;
  readonly height: number;
  readonly pieces: readonly Piece[];
}

/** Bytes that go to the graphics card at once. More would be felt as a stutter. */
const MOST = 2 ** 21;

/** The numbers must stay what they are, so nothing may be made of them for a certain screen. */
const plain: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };

async function load({ url }: Sheet): Promise<Blob> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  return answer.blob();
}

async function decode(file: Blob, half: boolean): Promise<ImageBitmap> {
  const whole = await createImageBitmap(file, plain);
  if (!half) return whole;
  const small = await createImageBitmap(whole, { ...plain, resizeWidth: whole.width >> 1, resizeHeight: whole.height >> 1, resizeQuality: 'medium' });
  whole.close();
  return small;
}

/** Old browsers have no canvas for workers. There the page does it, with one of its own. */
function canvasOf(width: number, height: number): OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D {
  const canvas = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width, height }) : new OffscreenCanvas(width, height);
  const pen = canvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | null;
  if (!pen) throw new Error('No canvas to read pictures with');
  return pen;
}

export async function cut({ parts, half }: Order): Promise<Picture> {
  // All files at once, but one part after the other as pixels: each sheet takes 60 MB of memory then.
  const files = await Promise.all(parts.map((sheets) => Promise.all(sheets.map(load))));
  const pieces: Piece[] = [];
  let [left, high] = [0, 0];
  for (const [part, sheets] of parts.entries()) {
    const bitmaps = await Promise.all(files[part]!.map((file) => decode(file, half)));
    const { width } = bitmaps[0]!;
    const planes = sheets.flatMap(({ planes: count }, i) => Array.from({ length: count }, (_, plane) => ({ bitmap: bitmaps[i]!, plane })));
    high = Math.floor(bitmaps[0]!.height / sheets[0]!.planes);
    const channels = planes.length;
    const rows = Math.min(Math.max(Math.floor(MOST / (width * channels)), 1), high);
    const pen = canvasOf(width, rows);
    // What was there from the piece before must not shine through.
    pen.globalCompositeOperation = 'copy';
    for (let y = 0; y < high; y += rows) {
      const height = Math.min(rows, high - y);
      const data = new Uint8Array(width * height * channels);
      planes.forEach(({ bitmap, plane }, channel) => {
        pen.drawImage(bitmap, 0, plane * high + y, width, height, 0, 0, width, height);
        const { data: colors } = pen.getImageData(0, 0, width, height);
        for (let from = 0, to = channel; from < colors.length; from += 4, to += channels) data[to] = colors[from]!;
      });
      pieces.push({ x: left, y, width, height, data });
    }
    for (const bitmap of bitmaps) bitmap.close();
    left += width;
  }
  return { width: left, height: high, pieces };
}

// The page imports `cut` as well, for when there are no workers.
if ('WorkerGlobalScope' in globalThis) {
  addEventListener('message', ({ data }: MessageEvent<Order>) => {
    cut(data).then(
      (picture) => postMessage(picture, { transfer: picture.pieces.map(({ data: { buffer } }) => buffer) }),
      (error: unknown) => postMessage(String(error)),
    );
  });
}
