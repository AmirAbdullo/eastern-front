import type { Point } from '../core/hex';

/** Adds a line to the path of a canvas. */
export function trace(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  points.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

/** Adds closed lines to it. Not with closePath(): Chrome then measures the whole path again for each one, which took most of the time for the world's islands. */
export function traceRings(ctx: CanvasRenderingContext2D, rings: readonly (readonly Point[])[]): void {
  for (const ring of rings) {
    trace(ctx, ring);
    if (ring.length > 0) ctx.lineTo(ring[0]!.x, ring[0]!.y);
  }
}
