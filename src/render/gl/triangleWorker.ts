import { finish } from './steps';
import { trianglesFor, type Packed } from './triangles';

/** Turns the land of the whole world into triangles away from the page, which would not answer for a third of a second. */
addEventListener('message', ({ data: { id, packed } }: MessageEvent<{ id: number; packed: Packed }>) => {
  const made = finish(trianglesFor(packed));
  postMessage({ id, made }, { transfer: [made.corners.buffer, made.triangles.buffer, made.ends.buffer, ...(made.far ? [made.far.triangles.buffer, made.far.ends.buffer] : [])] });
});
