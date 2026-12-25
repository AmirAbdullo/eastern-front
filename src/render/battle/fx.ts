import type { Point } from '../../core/hex';
import type { Effect } from '../stage';
import { hash, smoothstep } from './random';
import { oneOf, sprites } from './sprites';

/*
 * Fire, smoke, dirt and light. Everything is worked out from how far along it is, from 0 to 1, and a number that says which of many it is.
 * So there are no particles to keep, to pool or to throw away, and a frame that is skipped changes nothing.
 */

const TAU = Math.PI * 2;
const out = (part: number): number => 1 - (1 - part) ** 3;

/** One cloud, turned by a bit. */
function puff(ctx: CanvasRenderingContext2D, image: HTMLCanvasElement, x: number, y: number, radius: number, alpha: number, turn = 0): void {
  if (alpha <= 0.01 || radius <= 0.2) return;
  const before = ctx.getTransform();
  ctx.globalAlpha = Math.min(alpha, 1);
  ctx.translate(x, y);
  if (turn) ctx.rotate(turn);
  ctx.drawImage(image, -radius, -radius, 2 * radius, 2 * radius);
  ctx.setTransform(before);
  ctx.globalAlpha = 1;
}

/** Light that a flash throws on the ground around it. */
export function drawGlow(ctx: CanvasRenderingContext2D, { x, y }: Point, radius: number, strength: number): void {
  if (strength <= 0.01) return;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(strength, 1);
  ctx.drawImage(sprites().glow, x - radius, y - radius * 0.66, 2 * radius, 1.32 * radius);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** The flash of a gun: a star that points the way it fires, and its light. */
export function drawMuzzle(ctx: CanvasRenderingContext2D, at: Point, heading: number, size: number, part: number, seed: number): void {
  const strength = 1 - part;
  drawGlow(ctx, { x: at.x, y: at.y + size * 0.6 }, size * 5, strength * 0.75);
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate((heading * Math.PI) / 180);
  const alpha = Math.min(strength * 1.7, 1);
  const long = size * (2.1 + 0.8 * hash(seed, 1));
  const tongue = (s: number, wide: number): void => {
    ctx.beginPath();
    ctx.moveTo(-0.3 * size * s, 0);
    ctx.quadraticCurveTo(0.1 * size, -wide * size * s, 0.55 * size * s, -0.36 * wide * size * s);
    ctx.quadraticCurveTo(long * 0.6 * s, -0.2 * wide * size * s, long * s, 0);
    ctx.quadraticCurveTo(long * 0.6 * s, 0.2 * wide * size * s, 0.55 * size * s, 0.36 * wide * size * s);
    ctx.quadraticCurveTo(0.1 * size, wide * size * s, -0.3 * size * s, 0);
    ctx.fill();
  };
  // Red fire that fades out to its tip, with white heat in the middle
  const flame = ctx.createLinearGradient(0, 0, long, 0);
  flame.addColorStop(0, `rgba(255, 176, 60, ${alpha})`);
  flame.addColorStop(0.5, `rgba(250, 118, 26, ${0.85 * alpha})`);
  flame.addColorStop(1, 'rgba(236, 80, 16, 0)');
  ctx.fillStyle = flame;
  tongue(0.75 + 0.25 * strength, 1);
  ctx.fillStyle = `rgba(255, 246, 206, ${alpha})`;
  tongue(0.42 + 0.16 * strength, 0.9);
  ctx.globalCompositeOperation = 'lighter';
  puff(ctx, sprites().spark, size * 0.15, 0, size * 1.15, 0.9 * alpha, seed);
  ctx.restore();
}

/** Smoke that rises, spreads and goes with the wind, which blows to the right. */
export function drawPlume(ctx: CanvasRenderingContext2D, { x, y }: Point, size: number, part: number, seed: number, pale = false): void {
  const { smoke, haze } = sprites();
  const from = pale ? haze : smoke;
  for (let i = 0; i < 4; i++) {
    const age = part * 1.3 - i * 0.1;
    if (age <= 0 || age >= 1) continue;
    const side = hash(seed, i, 1) - 0.5;
    puff(ctx, oneOf(from, seed, i), x + size * (side * (0.5 + age) + 0.9 * age * age), y - size * (0.2 + 1.7 * out(age)) - i * size * 0.1, size * (0.4 + 0.95 * age), 0.62 * (1 - age) * Math.min(age * 8, 1), side * 2 + age);
  }
}

/** Smoke and fire that go on for as long as something burns. `now` is in milliseconds. */
export function drawBurning(ctx: CanvasRenderingContext2D, { x, y }: Point, size: number, now: number, seed: number, flames: number): void {
  const { smoke, fire } = sprites();
  const COUNT = 7;
  for (let i = 0; i < COUNT; i++) {
    const age = (now / 3600 + i / COUNT + hash(seed, 1)) % 1;
    const wind = 12 * age * age * size * 0.16;
    const side = hash(seed, i, 2) - 0.5;
    puff(ctx, oneOf(smoke, seed, i), x + side * size * 0.5 + wind, y - size * 0.35 - age * size * 3.3, size * (0.28 + 0.8 * age), 0.5 * Math.min(age * 6, 1) * (1 - age) ** 1.2, side + age * 1.4);
  }
  if (flames <= 0) return;
  // It licks slowly, never as fast as a flicker.
  drawGlow(ctx, { x, y: y + 3 }, size * 2.1, flames * (0.36 + 0.06 * Math.sin(now / 260 + seed)));
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i++) {
    const age = (now / 820 + i / 5 + hash(seed, i, 3)) % 1;
    const side = hash(seed, i, 4) - 0.5;
    puff(ctx, oneOf(fire, seed, i), x + side * size * 0.9 + Math.sin(now / 300 + i * 2 + seed) * 1.2, y - age * size * 0.95, size * 0.36 * (1 - age * 0.55), flames * 0.85 * Math.min(age * 5, 1) * (1 - age), age * 2 + i);
  }
  ctx.globalCompositeOperation = 'source-over';
}

export function drawDust(ctx: CanvasRenderingContext2D, { x, y }: Point, size: number, part: number, seed: number): void {
  const { dust } = sprites();
  for (let i = 0; i < 2; i++) {
    const side = hash(seed, i, 5) - 0.5;
    puff(ctx, oneOf(dust, seed, i), x + side * size * 0.9 + size * 0.5 * part, y - size * 0.45 * out(part) * (0.6 + i * 0.5), size * (0.3 + 0.62 * out(part)), 0.62 * (1 - part), side * 3);
  }
}

/** Something that is thrown up and comes down again. Gives its place for a share of its time in the air. */
const thrown = (at: Point, angle: number, far: number, high: number, part: number): Point => ({
  x: at.x + Math.cos(angle) * far * part,
  y: at.y + Math.sin(angle) * far * 0.55 * part - 4 * high * part * (1 - part),
});

/** Clods of earth, or pieces of a machine */
function drawPieces(ctx: CanvasRenderingContext2D, at: Point, count: number, size: number, part: number, seed: number, colors: readonly string[]): void {
  for (let i = 0; i < count; i++) {
    const life = 0.45 + 0.5 * hash(seed, i, 6);
    const age = part / life;
    if (age >= 1) continue;
    const { x, y } = thrown(at, hash(seed, i, 7) * TAU, size * (0.5 + 1.5 * hash(seed, i, 8)), size * (0.5 + 1.4 * hash(seed, i, 9)), age);
    const r = size * (0.03 + 0.055 * hash(seed, i, 10));
    ctx.globalAlpha = Math.min((1 - age) * 4, 1);
    ctx.fillStyle = colors[i % colors.length]!;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.35, r, hash(seed, i, 11) * 3 + age * 9, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawSparks(ctx: CanvasRenderingContext2D, at: Point, count: number, size: number, part: number, seed: number): void {
  if (part >= 1) return;
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const life = 0.4 + 0.6 * hash(seed, i, 12);
    const age = part / life;
    if (age >= 1) continue;
    const angle = hash(seed, i, 13) * TAU;
    const [far, high] = [size * (0.8 + 1.6 * hash(seed, i, 14)), size * (0.3 + 0.9 * hash(seed, i, 15))];
    const [head, tail] = [thrown(at, angle, far, high, out(age)), thrown(at, angle, far, high, out(Math.max(age - 0.14, 0)))];
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(head.x, head.y);
    ctx.strokeStyle = `rgba(255, ${190 + 50 * (1 - age)}, ${90 + 90 * (1 - age)}, ${1 - age})`;
    ctx.lineWidth = 1.3 * (1 - age * 0.6);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
}

const EARTH = ['#4a3a24', '#6b5434', '#37291a'];
const STEEL = ['#2b2a28', '#4a443c', '#1c1b1a', '#6a4a30'];

/** Where a shell or a bomb lands: a column of earth that stands for a moment and falls back. */
export function drawImpact(ctx: CanvasRenderingContext2D, at: Point, size: number, part: number, seed: number): void {
  const { dirt, dust, fire } = sprites();
  const flash = part / 0.16;
  if (flash < 1) drawGlow(ctx, at, size * 3, 0.8 * (1 - flash));
  // Dust that rolls away on the ground
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * TAU + hash(seed, i, 16);
    puff(ctx, oneOf(dust, seed, i), at.x + Math.cos(angle) * size * 1.15 * out(part) + size * 0.5 * part, at.y + Math.sin(angle) * size * 0.5 * out(part), size * (0.3 + 0.6 * out(part)), 0.5 * (1 - part), i);
  }
  // The column
  const up = out(Math.min(part * 2.2, 1));
  const fall = Math.max(part - 0.35, 0);
  for (let i = 0; i < 6; i++) {
    const level = i / 5;
    const lean = (hash(seed, i, 17) - 0.5) * size * 0.7 * level + size * 0.5 * part * level;
    puff(ctx, oneOf(dirt, seed, i), at.x + lean, at.y - size * 2 * level * up + size * 1.3 * fall * fall * level, size * (0.5 - 0.22 * level + 0.42 * part), 0.95 * (1 - smoothstep(0.3, 0.95, part)), hash(seed, i, 18) * 4);
  }
  drawPieces(ctx, at, 13, size, part, seed, EARTH);
  if (flash < 1) {
    ctx.globalCompositeOperation = 'lighter';
    puff(ctx, oneOf(fire, seed), at.x, at.y - size * 0.15, size * (0.35 + 0.45 * flash), 1 - flash, seed);
    ctx.globalCompositeOperation = 'source-over';
  }
}

/** Bullets that hit the ground one after the other, all around */
function drawSpatter(ctx: CanvasRenderingContext2D, at: Point, size: number, part: number, seed: number): void {
  const { dirt, dust } = sprites();
  for (let i = 0; i < 9; i++) {
    const age = (part - i * 0.035) / 0.6;
    if (age <= 0 || age >= 1) continue;
    const angle = hash(seed, i, 21) * TAU;
    const far = size * (0.6 + 1.3 * hash(seed, i, 22));
    const [x, y] = [at.x + Math.cos(angle) * far, at.y + 4 + Math.sin(angle) * far * 0.55];
    puff(ctx, oneOf(dust, seed, i), x + 3 * age, y - 2 * age, size * (0.25 + 0.4 * out(age)), 0.6 * (1 - age), i);
    puff(ctx, oneOf(dirt, seed, i), x, y - size * 0.55 * out(age), size * (0.16 + 0.16 * out(age)), 0.95 * (1 - age), i * 2);
  }
}

/** A shell on armor: a hard flash, a shower of sparks and a little dark smoke */
export function drawHit(ctx: CanvasRenderingContext2D, at: Point, size: number, part: number, seed: number): void {
  const { fire, spark } = sprites();
  const spot = { x: at.x, y: at.y - 5 };
  drawPlume(ctx, spot, size * 0.75, Math.min(part * 1.05, 1), seed);
  drawSparks(ctx, spot, 16, size * 1.25, part * 1.5, seed);
  const flash = part / 0.22;
  if (flash >= 1) return;
  drawGlow(ctx, at, size * 2.8, 0.8 * (1 - flash));
  ctx.globalCompositeOperation = 'lighter';
  puff(ctx, oneOf(fire, seed), spot.x, spot.y, size * (0.4 + 0.5 * flash), 1 - flash, seed);
  puff(ctx, spark, spot.x, spot.y, size * 0.6, 1 - flash);
  ctx.globalCompositeOperation = 'source-over';
}

/** A unit blows up: a ball of fire that turns into smoke, a ring of pressure, and pieces with smoke behind them. */
export function drawExplosion(ctx: CanvasRenderingContext2D, at: Point, size: number, part: number, seed: number): void {
  const { fire, smoke, spark, dust } = sprites();
  const spot = { x: at.x, y: at.y - 4 };
  drawGlow(ctx, at, size * 3.6, 0.95 * (1 - smoothstep(0, 0.42, part)));
  const ring = part / 0.3;
  if (ring < 1) {
    ctx.beginPath();
    ctx.ellipse(at.x, at.y + 3, size * 2.1 * out(ring), size * 1.25 * out(ring), 0, 0, TAU);
    ctx.strokeStyle = `rgba(255, 238, 205, ${0.75 * (1 - ring)})`;
    ctx.lineWidth = size * 0.17 * (1 - ring) + 0.4;
    ctx.stroke();
  }
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * TAU + hash(seed, i, 19);
    puff(ctx, oneOf(dust, seed, i), at.x + Math.cos(angle) * size * 1.5 * out(part), at.y + 4 + Math.sin(angle) * size * 0.75 * out(part), size * (0.25 + 0.5 * out(part)), 0.55 * (1 - part), i);
  }
  // Smoke that rolls up out of the fire
  for (let i = 0; i < 9; i++) {
    const age = part * 1.15 - 0.05 - i * 0.02;
    if (age <= 0 || age >= 1) continue;
    const angle = hash(seed, i, 20) * TAU;
    const far = size * 0.7 * hash(seed, i, 21) * out(age);
    puff(ctx, oneOf(smoke, seed, i), spot.x + Math.cos(angle) * far + size * 0.8 * age * age, spot.y + Math.sin(angle) * far * 0.6 - size * 1.9 * out(age) * (0.35 + 0.65 * hash(seed, i, 22)), size * (0.35 + 0.62 * out(age)), 0.92 * Math.min(age * 9, 1) * (1 - age) ** 0.8, angle + age);
  }
  const burn = part / 0.42;
  if (burn < 1) {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 8; i++) {
      const angle = hash(seed, i, 23) * TAU;
      const far = size * 0.72 * out(burn) * hash(seed, i, 24);
      puff(ctx, oneOf(fire, seed, i), spot.x + Math.cos(angle) * far, spot.y + Math.sin(angle) * far * 0.7 - size * 0.75 * burn * hash(seed, i, 25), size * (0.32 + 0.45 * out(burn)), 0.85 * (1 - burn) ** 0.8, angle);
    }
    if (burn < 0.35) puff(ctx, spark, spot.x, spot.y, size * 1.05, 1 - burn / 0.35);
    ctx.globalCompositeOperation = 'source-over';
  }
  drawPieces(ctx, spot, 15, size * 1.05, part * 1.25, seed, STEEL);
  drawSparks(ctx, spot, 18, size * 1.1, part * 1.2, seed + 3);
}

/** How high a shell is over the ground at a point of its way, for guns that fire over a distance. */
const arcHeight = (distance: number, part: number): number => 4 * distance * 0.4 * part * (1 - part);

export function drawShell(ctx: CanvasRenderingContext2D, from: Point, to: Point, part: number, arc: boolean, thin: boolean): void {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const at = (p: number): Point => ({ x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p - (arc ? arcHeight(distance, p) : 0) });
  if (arc) {
    const ground = { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };
    ctx.beginPath();
    ctx.ellipse(ground.x + 3, ground.y + 5, 3.2, 1.6, 0, 0, TAU);
    ctx.fillStyle = 'rgba(18, 22, 16, 0.42)';
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  const STEPS = arc ? 10 : 5;
  const long = arc ? 0.3 : thin ? 0.4 : 0.55;
  for (let i = STEPS; i > 0; i--) {
    const [a, b] = [at(Math.max(part - (long * i) / STEPS, 0)), at(Math.max(part - (long * (i - 1)) / STEPS, 0))];
    const near = 1 - i / (STEPS + 1);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = `rgba(255, ${150 + 90 * near}, ${60 + 110 * near}, ${(arc ? 0.6 : 0.95) * near})`;
    ctx.lineWidth = (thin ? 1.5 : 3.2) * near;
    ctx.stroke();
  }
  const head = at(part);
  puff(ctx, sprites().spark, head.x, head.y, thin ? 3 : 6.5, 0.95);
  ctx.globalCompositeOperation = 'source-over';
  if (!arc) return;
  ctx.beginPath();
  ctx.arc(head.x, head.y, 1.7, 0, TAU);
  ctx.fillStyle = '#2c241a';
  ctx.fill();
}

/** Shells that burst in the air around a plane */
export function drawFlak(ctx: CanvasRenderingContext2D, at: Point, part: number, seed: number): void {
  const flash = part / 0.1;
  if (flash < 1) {
    ctx.globalCompositeOperation = 'lighter';
    puff(ctx, sprites().spark, at.x, at.y, 9 * (0.5 + flash), 1 - flash);
    ctx.globalCompositeOperation = 'source-over';
  }
  for (let i = 0; i < 3; i++) {
    const angle = hash(seed, i, 26) * TAU;
    puff(ctx, oneOf(sprites().smoke, seed, i), at.x + Math.cos(angle) * 3.4 + 9 * part, at.y + Math.sin(angle) * 2.6 - 2 * part, 4 + 5.5 * out(part), 0.85 * (1 - part), angle);
  }
}

export function drawBlastOf(ctx: CanvasRenderingContext2D, { at, part, seed, size, on }: Extract<Effect, { kind: 'blast' }>): void {
  if (on === 'fire') drawExplosion(ctx, at, size, part, seed);
  else if (on === 'armor') drawHit(ctx, at, size, part, seed);
  else if (size <= 12) drawSpatter(ctx, at, size, part, seed);
  else drawImpact(ctx, at, size, part, seed);
}
