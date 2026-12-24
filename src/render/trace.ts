import type { Point } from '../core/hex';

/** Adds a line to the path of a canvas. */
export function trace(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  points.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

/** Adds closed lines to it. */
export function traceRings(ctx: CanvasRenderingContext2D, rings: readonly (readonly Point[])[]): void {
  for (const ring of rings) {
    trace(ctx, ring);
    ctx.closePath();
  }
}
