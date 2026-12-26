import type { Point } from '../core/hex';

/**
 * Takes the edge off sharp corners, which would show close up. The scripts that measure how far the coast is need the very
 * line that is drawn, so this file must not know PixiJS or the page.
 */
export function soften(ring: readonly Point[]): Point[] {
  const soft: Point[] = [];
  ring.forEach((point, i) => {
    const [before, after] = [ring.at(i - 1)!, ring[i + 1] ?? ring[0]!];
    const [ax, ay, bx, by] = [before.x - point.x, before.y - point.y, after.x - point.x, after.y - point.y];
    const [a, b] = [Math.hypot(ax, ay) || 1, Math.hypot(bx, by) || 1];
    if ((ax * bx + ay * by) / (a * b) < -0.93) {
      soft.push(point);
      return;
    }
    const [p, q] = [Math.min(0.3, 5 / a), Math.min(0.3, 5 / b)];
    soft.push({ x: point.x + ax * p, y: point.y + ay * p }, { x: point.x + ((ax * p + bx * q) * 0.25), y: point.y + ((ay * p + by * q) * 0.25) }, { x: point.x + bx * q, y: point.y + by * q });
  });
  return soft;
}
