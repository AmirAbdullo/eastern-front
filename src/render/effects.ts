import type { Point } from '../core/hex';

/* The flash of a gun on the campaign map. The battle has fire and smoke of its own. */

/** The flash of a gun: a star that points the way it fires. */
export function drawFlash(ctx: CanvasRenderingContext2D, { x, y }: Point, heading: number, size: number, strength: number): void {
  if (strength <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((heading * Math.PI) / 180);
  ctx.globalAlpha = Math.min(strength * 1.6, 1);
  for (const [color, r] of [['#ff9a2e', 1], ['#fff3b8', 0.55]] as const) {
    const s = size * r;
    ctx.beginPath();
    ctx.moveTo(-0.3 * s, 0);
    ctx.lineTo(0.15 * s, -0.55 * s);
    ctx.lineTo(0.55 * s, -0.25 * s);
    ctx.lineTo(1.9 * s, 0);
    ctx.lineTo(0.55 * s, 0.25 * s);
    ctx.lineTo(0.15 * s, 0.55 * s);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();
}
