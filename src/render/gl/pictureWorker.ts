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
  /** One plane whose steps would show: gives numbers for a texture of 16 bits, from 0 to 1, with the steps taken out. */
  readonly fine?: boolean;
}

export interface Piece {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array<ArrayBuffer> | Uint16Array<ArrayBuffer>;
}

export interface Picture {
  readonly width: number;
  readonly height: number;
  readonly pieces: readonly Piece[];
}

/** Bytes that go to the graphics card at once. More would be felt as a stutter. */
export const MOST = 2 ** 21;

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

/** Pixels to each side that take part in rounding off a step, and how often that is done. */
const [REACH, ROUNDS] = [2, 6];

/**
 * A picture with whole numbers turns a gentle slope into stairs. This gives the slope back: it blurs, but never moves a number
 * by more than the half that was lost when it was rounded. So nothing gets less exact, and what is steep stays as it is.
 */
export function withoutSteps(steps: Uint8Array, width: number): Float32Array {
  const height = steps.length / width;
  let [now, next] = [Float32Array.from(steps), new Float32Array(steps.length)];
  const blur = (start: number, step: number, count: number): void => {
    const at = (i: number): number => now[start + Math.min(Math.max(i, 0), count - 1) * step]!;
    let sum = 0;
    for (let i = -REACH; i <= REACH; i++) sum += at(i);
    for (let i = 0; i < count; i++) {
      next[start + i * step] = sum / (2 * REACH + 1);
      sum += at(i + REACH + 1) - at(i - REACH);
    }
  };
  for (let round = 0; round < ROUNDS; round++) {
    for (let y = 0; y < height; y++) blur(y * width, 1, width);
    [now, next] = [next, now];
    for (let x = 0; x < width; x++) blur(x, width, height);
    [now, next] = [next, now];
    for (let i = 0; i < steps.length; i++) now[i] = Math.min(Math.max(now[i]!, steps[i]! - 0.5), steps[i]! + 0.5);
  }
  return now;
}

/** Numbers from 0 to 1 as the 16 bits that graphics cards call half a float. */
export function halves(values: Float32Array): Uint16Array<ArrayBuffer> {
  const bits = new Uint32Array(values.buffer, values.byteOffset, values.length);
  // The same parts in fewer bits, and 0 for what is smaller than its smallest power of two
  return Uint16Array.from(bits, (value) => Math.max(((value + 0x1000) >>> 13) - (112 << 10), 0));
}

/** The one plane of a picture, for a texture of 16 bits. */
function refine({ width, height, pieces }: Picture): Picture {
  const steps = new Uint8Array(width * height);
  for (const { y, data } of pieces) steps.set(data, y * width);
  const all = halves(withoutSteps(steps, width).map((value) => Math.max(value, 0) / 255));
  const rows = Math.max(Math.floor(MOST / (width * 2)), 1);
  return {
    width, height,
    pieces: Array.from({ length: Math.ceil(height / rows) }, (_, i) => {
      const data = all.slice(i * rows * width, (i + 1) * rows * width);
      return { x: 0, y: i * rows, width, height: data.length / width, data };
    }),
  };
}

export async function cut({ parts, half, fine = false }: Order): Promise<Picture> {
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
  const picture = { width: left, height: high, pieces };
  return fine ? refine(picture) : picture;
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
