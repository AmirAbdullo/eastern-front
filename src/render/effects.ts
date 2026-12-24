import type { Point } from '../core/hex';

/*
 * Fire, smoke and shells. All of it is drawn from how far along it is, from 0 to 1, so nothing here remembers anything.
 */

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

/** Puffs that rise and spread. `seed` keeps two clouds from looking the same. */
export function drawSmoke(ctx: CanvasRenderingContext2D, { x, y }: Point, size: number, part: number, seed = 0, color = '70, 66, 58'): void {
  for (let i = 0; i < 4; i++) {
    const age = part * 1.25 - i * 0.08;
    if (age <= 0 || age >= 1) continue;
    const side = Math.sin(seed * 7.3 + i * 2.4);
    ctx.beginPath();
    ctx.arc(x + side * size * (0.25 + 0.5 * age), y - size * (0.2 + 1.1 * age) - i * size * 0.12, size * (0.22 + 0.42 * age), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${color}, ${0.5 * (1 - age)})`;
    ctx.fill();
  }
}

/** Dust behind something that drives or walks. */
export function drawDust(ctx: CanvasRenderingContext2D, { x, y }: Point, size: number, part: number): void {
  if (part <= 0 || part >= 1) return;
  ctx.beginPath();
  ctx.ellipse(x, y - size * part * 0.4, size * (0.35 + 0.6 * part), size * (0.2 + 0.35 * part), 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(178, 160, 118, ${0.6 * (1 - part)})`;
  ctx.fill();
}

/** Where something hits: a ball of fire, clods of earth, then smoke. */
export function drawBlast(ctx: CanvasRenderingContext2D, at: Point, size: number, part: number, seed = 0): void {
  if (part <= 0 || part >= 1) return;
  drawSmoke(ctx, at, size, part, seed);
  const burst = part / 0.4;
  for (let i = 0; i < 7; i++) {
    const angle = -Math.PI * (0.1 + (0.8 * i) / 6) + Math.sin(seed + i * 5) * 0.2;
    const way = size * (0.5 + 0.9 * Math.abs(Math.sin(seed * 3 + i * 1.9))) * Math.min(part * 2.2, 1);
    const fall = size * 1.5 * part * part;
    ctx.fillStyle = `rgba(66, 52, 34, ${1 - part})`;
    ctx.fillRect(at.x + Math.cos(angle) * way - 1.2, at.y + Math.sin(angle) * way + fall - 1.2, 2.4, 2.4);
  }
  if (burst >= 1) return;
  for (const [color, r] of [['255, 140, 40', 0.75], ['255, 232, 150', 0.42]] as const) {
    ctx.beginPath();
    ctx.arc(at.x, at.y - size * 0.15, size * r * (0.4 + 0.6 * burst), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${color}, ${1 - burst})`;
    ctx.fill();
  }
}

/** How high a shell is over the ground at a point of its way, for guns that fire over a distance. */
export const arcHeight = (distance: number, part: number): number => 4 * distance * 0.38 * part * (1 - part);

/** A shell in the air, with a glowing trail along its arc and its shadow on the ground. */
export function drawShell(ctx: CanvasRenderingContext2D, from: Point, to: Point, part: number, arc: boolean): void {
  if (part <= 0 || part >= 1) return;
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const at = (p: number, lift = 1): Point => ({
    x: from.x + (to.x - from.x) * p,
    y: from.y + (to.y - from.y) * p - (arc ? arcHeight(distance, p) * lift : 0),
  });
  if (arc) {
    const ground = at(part, 0);
    ctx.beginPath();
    ctx.ellipse(ground.x, ground.y, 3.4, 1.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(25, 28, 18, 0.4)';
    ctx.fill();
  }
  const TAIL = 9;
  const length = arc ? 0.3 : 0.22;
  for (let i = TAIL; i > 0; i--) {
    const [a, b] = [at(Math.max(part - (length * i) / TAIL, 0)), at(Math.max(part - (length * (i - 1)) / TAIL, 0))];
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = `rgba(255, 196, 84, ${0.85 * (1 - i / (TAIL + 1))})`;
    ctx.lineWidth = 3.4 * (1 - i / (TAIL + 2));
    ctx.stroke();
  }
  const head = at(part);
  ctx.beginPath();
  ctx.arc(head.x, head.y, arc ? 2.6 : 1.9, 0, Math.PI * 2);
  ctx.fillStyle = '#fff6cf';
  ctx.fill();
  ctx.strokeStyle = '#7a3c10';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}
