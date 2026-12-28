import { kitOf } from '../../data/equipment';
import { officerOf, type Cap } from '../../data/officers';
import { seeded, seedOf } from '../audio/dsp';

/*
 * Portraits of officers who never lived, painted by code: a bust in the light of a desk lamp from the upper left, one half of the
 * face in shadow. Nothing on them is an emblem: no cockade, no eagle, no medal. Planes and tanks carry the roundels of their countries
 * (data/look.ts), but signs of the Nazi party, swastikas and SS signs are nowhere in the game. The same army always gets the same face.
 */

/** They are painted in a box of this size, and scaled. */
const [WIDE, HIGH] = [100, 128];
const SHARP = 2;
const painted = new Map<string, HTMLCanvasElement>();

const channels = (color: string): number[] => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
/** A color with some of another one in it, both as "#rrggbb". */
function mix(a: string, b: string, share: number): string {
  const [from, to] = [channels(a), channels(b)];
  return `#${from.map((value, i) => Math.round(value + (to[i]! - value) * share).toString(16).padStart(2, '0')).join('')}`;
}
const INK = '#17130f';
const LAMP = '#ffe2ad';

type Ctx = CanvasRenderingContext2D;

function shape(ctx: Ctx, fill: string | CanvasGradient, draw: (path: Path2D) => void): Path2D {
  const path = new Path2D();
  draw(path);
  ctx.fillStyle = fill;
  ctx.fill(path);
  return path;
}

/** Light on the left, shadow on the right. */
function turned(ctx: Ctx, x: number, wide: number, light: string, base: string, dark: string): CanvasGradient {
  const paint = ctx.createLinearGradient(x - wide, 0, x + wide, 0);
  paint.addColorStop(0, light);
  paint.addColorStop(0.38, base);
  paint.addColorStop(0.72, dark);
  paint.addColorStop(1, dark);
  return paint;
}

function drawCap(ctx: Ctx, kind: Cap, x: number, top: number, half: number, cloth: string, hair: string): void {
  const [light, base, dark] = [mix(cloth, LAMP, 0.28), mix(cloth, INK, 0.22), mix(cloth, INK, 0.68)];
  const paint = turned(ctx, x, half * 1.4, light, base, dark);
  const leather = turned(ctx, x, half * 1.2, '#5c5247', '#241d18', '#0e0b09');
  const visor = (): void => {
    shape(ctx, leather, (path) => {
      path.moveTo(x - half * 0.98, top + 2);
      path.quadraticCurveTo(x, top + 5, x + half * 0.98, top + 2);
      path.quadraticCurveTo(x + half * 0.75, top + 11, x, top + 12);
      path.quadraticCurveTo(x - half * 0.75, top + 11, x - half * 0.98, top + 2);
    });
    // The lamp on the patent leather
    ctx.strokeStyle = 'rgb(255 236 200 / 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - half * 0.72, top + 7);
    ctx.quadraticCurveTo(x - half * 0.4, top + 9.6, x - half * 0.05, top + 10);
    ctx.stroke();
  };
  const band = (color: string | CanvasGradient, high: number): void => void shape(ctx, color, (path) => {
    path.moveTo(x - half, top + 3);
    path.lineTo(x - half * 1.03, top + 3 - high);
    path.quadraticCurveTo(x, top - high + 7, x + half * 1.03, top + 3 - high);
    path.lineTo(x + half, top + 3);
    path.quadraticCurveTo(x, top + 7, x - half, top + 3);
  });
  switch (kind) {
    case 'peaked':
      shape(ctx, paint, (path) => {
        path.moveTo(x - half * 1.02, top - 4);
        path.quadraticCurveTo(x - half * 1.62, top - 15, x - half * 1.2, top - 19);
        path.quadraticCurveTo(x - half * 0.2, top - 27, x + half * 0.9, top - 20);
        path.quadraticCurveTo(x + half * 1.62, top - 15, x + half * 1.02, top - 4);
        path.quadraticCurveTo(x, top + 1, x - half * 1.02, top - 4);
      });
      band(turned(ctx, x, half * 1.3, mix(cloth, INK, 0.3), mix(cloth, INK, 0.55), mix(cloth, INK, 0.82)), 9);
      visor();
      break;
    case 'kepi':
      shape(ctx, paint, (path) => {
        path.moveTo(x - half, top + 3);
        path.lineTo(x - half * 0.86, top - 19);
        path.quadraticCurveTo(x, top - 24, x + half * 0.86, top - 19);
        path.lineTo(x + half, top + 3);
        path.quadraticCurveTo(x, top + 7, x - half, top + 3);
      });
      band(turned(ctx, x, half * 1.3, mix(cloth, INK, 0.25), mix(cloth, INK, 0.5), mix(cloth, INK, 0.8)), 6);
      visor();
      break;
    case 'soft':
      shape(ctx, paint, (path) => {
        path.moveTo(x - half, top + 2);
        path.quadraticCurveTo(x - half * 1.15, top - 14, x - half * 0.5, top - 17);
        path.quadraticCurveTo(x + half * 0.4, top - 21, x + half * 0.95, top - 12);
        path.lineTo(x + half, top + 2);
        path.quadraticCurveTo(x, top + 6, x - half, top + 2);
      });
      shape(ctx, turned(ctx, x, half * 1.2, mix(cloth, LAMP, 0.1), mix(cloth, INK, 0.4), mix(cloth, INK, 0.75)), (path) => {
        path.moveTo(x - half * 0.98, top + 1);
        path.quadraticCurveTo(x, top + 5, x + half * 0.98, top + 1);
        path.quadraticCurveTo(x, top + 14, x - half * 0.98, top + 1);
      });
      break;
    case 'side':
      // Hair shows on the side where the cap does not sit.
      shape(ctx, turned(ctx, x, half * 1.2, mix(hair, LAMP, 0.2), hair, mix(hair, INK, 0.6)), (path) => path.ellipse(x, top + 3, half * 1.01, 11, 0, Math.PI, 0));
      shape(ctx, paint, (path) => {
        path.moveTo(x - half * 1.04, top - 1);
        path.quadraticCurveTo(x - half * 0.7, top - 20, x + half * 0.25, top - 20);
        path.quadraticCurveTo(x + half * 0.95, top - 15, x + half * 0.98, top - 4);
        path.quadraticCurveTo(x, top + 5, x - half * 1.04, top - 1);
      });
      ctx.strokeStyle = mix(cloth, INK, 0.6);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x - half * 0.98, top - 5);
      ctx.quadraticCurveTo(x - half * 0.05, top - 5, x + half * 0.92, top - 11);
      ctx.stroke();
      break;
    case 'fur': {
      shape(ctx, paint, (path) => path.ellipse(x, top - 5, half * 0.95, 15, 0, Math.PI, 0));
      const fur = turned(ctx, x, half * 1.4, '#a08d76', '#5b4c3f', '#241c16');
      shape(ctx, fur, (path) => path.roundRect(x - half * 1.16, top - 11, half * 2.32, 15, 6));
      break;
    }
  }
}

/** The bust of an officer. `number` is the one of his army. */
export function paintOfficer(ctx: Ctx, side: string, number: number): void {
  const random = seeded(seedOf(`${side} officer ${number}`));
  const between = (from: number, to: number): number => from + (to - from) * random();
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const { look } = officerOf(side, number);
  const cloth = mix(kitOf(side).uniform, '#4b4a3a', 0.35);
  const hair = pick(look.hair);
  const cap = random() < 0.68 ? look.caps[0]! : pick(look.caps);
  const [half, long] = [between(17.5, 21), between(26, 30)];
  const [x, y] = [50 + between(-1.5, 1.5), 60 + between(-1.5, 1)];
  const top = y - long * 0.52;
  const skin = { light: mix(look.skin, LAMP, 0.35), base: mix(look.skin, '#7a4326', 0.18), dark: mix(look.skin, '#24140d', 0.72) };

  // The wall behind, with the lamp on it
  const wall = ctx.createRadialGradient(24, 26, 4, 46, 52, 96);
  wall.addColorStop(0, '#75694c');
  wall.addColorStop(0.45, '#3b382c');
  wall.addColorStop(1, '#131411');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, WIDE, HIGH);

  // Close up, as on a photograph for the files
  ctx.save();
  ctx.translate(50, 60);
  ctx.scale(1.24, 1.24);
  ctx.translate(-50, -58);

  // Shoulders and collar
  const wide = between(42, 48);
  ctx.save();
  ctx.translate(0, -7);
  shape(ctx, turned(ctx, x, wide, mix(cloth, LAMP, 0.22), cloth, mix(cloth, INK, 0.66)), (path) => {
    path.moveTo(x - wide, HIGH + 9);
    path.quadraticCurveTo(x - wide, y + 42, x - wide * 0.52, y + 37);
    path.quadraticCurveTo(x - 14, y + 34, x - 11, y + 27);
    path.lineTo(x + 11, y + 27);
    path.quadraticCurveTo(x + 14, y + 34, x + wide * 0.52, y + 37);
    path.quadraticCurveTo(x + wide, y + 42, x + wide, HIGH + 9);
  });
  shape(ctx, turned(ctx, x, 14, skin.base, mix(look.skin, '#3a2015', 0.45), skin.dark), (path) => {
    path.moveTo(x - 11, y + 16);
    path.lineTo(x - 12, y + 34);
    path.quadraticCurveTo(x, y + 42, x + 12, y + 34);
    path.lineTo(x + 11, y + 16);
  });
  const open = random() < 0.5;
  if (open) {
    // Shirt and tie
    shape(ctx, turned(ctx, x, 14, '#d9d2ba', '#a9a288', '#4c493c'), (path) => {
      path.moveTo(x - 13, y + 30);
      path.lineTo(x, y + 44);
      path.lineTo(x + 13, y + 30);
      path.lineTo(x + 9, y + 56);
      path.lineTo(x - 9, y + 56);
    });
    shape(ctx, '#23231d', (path) => {
      path.moveTo(x - 3, y + 40);
      path.lineTo(x + 3, y + 40);
      path.lineTo(x + 4.5, HIGH);
      path.lineTo(x - 4.5, HIGH);
    });
  }
  for (const way of [-1, 1]) {
    // The collar, or the lapels over the shirt
    shape(ctx, mix(cloth, way < 0 ? LAMP : INK, way < 0 ? 0.3 : 0.5), (path) => {
      path.moveTo(x + way * 13, y + 26);
      path.lineTo(x + way * 22, y + 36);
      path.lineTo(x + way * (open ? 13 : 5), y + (open ? 58 : 41));
      path.lineTo(x + way * (open ? 4 : 0.6), y + (open ? 62 : 37));
    });
    // Plain shoulder straps
    shape(ctx, mix(cloth, way < 0 ? LAMP : INK, way < 0 ? 0.42 : 0.35), (path) => {
      path.moveTo(x + way * 24, y + 38.5);
      path.lineTo(x + way * wide * 0.93, y + 45);
      path.lineTo(x + way * wide * 0.9, y + 49);
      path.lineTo(x + way * 23, y + 42.5);
    });
  }
  ctx.fillStyle = '#c9a45c';
  for (let i = 0; i < 2; i++) ctx.fillRect(x + (open ? 9 : -1), y + 56 + i * 9, 2, 2);

  ctx.restore();

  // Ears, then the head
  for (const way of [-1, 1]) {
    shape(ctx, way < 0 ? skin.base : skin.dark, (path) => path.ellipse(x + way * half * 0.97, y + 3, 3.4, 6, way * 0.15, 0, 2 * Math.PI));
  }
  const jaw = between(0.62, 0.8);
  const head = shape(ctx, turned(ctx, x, half, skin.light, skin.base, skin.dark), (path) => {
    path.moveTo(x - half, y - 8);
    path.quadraticCurveTo(x - half * 0.95, top - 6, x, top - 6);
    path.quadraticCurveTo(x + half * 0.95, top - 6, x + half, y - 8);
    path.quadraticCurveTo(x + half, y + 12, x + half * jaw, y + long * 0.68);
    path.quadraticCurveTo(x + half * 0.3, y + long * 0.98, x, y + long * 0.98);
    path.quadraticCurveTo(x - half * 0.3, y + long * 0.98, x - half * jaw, y + long * 0.68);
    path.quadraticCurveTo(x - half, y + 12, x - half, y - 8);
  });
  ctx.save();
  ctx.clip(head);
  // Hair at the temples, the shadow of the cap, the hollows of eyes and cheeks
  for (const way of [-1, 1]) {
    shape(ctx, mix(hair, way < 0 ? LAMP : INK, way < 0 ? 0.12 : 0.5), (path) => path.rect(x + way * half - (way < 0 ? 0 : 3.2), top - 6, 3.2, long * 0.56));
  }
  soft('#1c0f09', [x, top + 3], [half * 1.3, 11], 0.75);
  const eyes = y - 1.5;
  for (const way of [-1, 1]) soft('#24120a', [x + way * half * 0.44, eyes], [7.5, 5.2], way < 0 ? 0.6 : 0.85);
  const age = random();
  soft('#331a0f', [x - half * 0.62, y + 13], [6, 9], 0.2 + 0.3 * age);
  soft('#ffdcb0', [x - half * 0.5, y + 7], [6, 4.5], 0.4);
  soft('#ffe6c4', [x - 2, y + long * 0.86], [6, 3.5], 0.35);
  ctx.restore();

  // Brows and eyes
  for (const way of [-1, 1]) {
    const eye = x + way * half * 0.44;
    ctx.strokeStyle = mix(hair, INK, way < 0 ? 0.25 : 0.55);
    ctx.lineWidth = between(1.7, 2.6);
    ctx.beginPath();
    ctx.moveTo(eye - way * 5, eyes - 4.2);
    ctx.quadraticCurveTo(eye, eyes - 6.4, eye + way * 5.6, eyes - 3.8);
    ctx.stroke();
    shape(ctx, way < 0 ? '#cbbba6' : '#6f6052', (path) => path.ellipse(eye, eyes, 3.5, 1.5, 0, 0, 2 * Math.PI));
    shape(ctx, '#1a120d', (path) => path.ellipse(eye + 0.4, eyes, 1.5, 1.6, 0, 0, 2 * Math.PI));
    ctx.strokeStyle = 'rgb(20 10 6 / 0.85)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(eye - 3.8, eyes + 0.2);
    ctx.quadraticCurveTo(eye, eyes - 2.4, eye + 3.8, eyes + 0.2);
    ctx.stroke();
    ctx.fillStyle = 'rgb(255 244 220 / 0.9)';
    if (way < 0) ctx.fillRect(eye - 0.5, eyes - 0.8, 0.9, 0.9);
  }
  // The nose: a lit ridge, and its shadow falls to the right
  const nose = between(9.5, 12);
  shape(ctx, 'rgb(40 18 10 / 0.5)', (path) => {
    path.moveTo(x + 1.2, eyes - 1);
    path.lineTo(x + 5.6, eyes + nose - 0.6);
    path.quadraticCurveTo(x + 2, eyes + nose + 2.2, x - 2.6, eyes + nose + 0.9);
    path.lineTo(x + 0.8, eyes + nose - 2);
  });
  shape(ctx, 'rgb(255 226 190 / 0.5)', (path) => {
    path.moveTo(x - 0.8, eyes);
    path.lineTo(x + 1, eyes + 1);
    path.lineTo(x + 0.9, eyes + nose - 1);
    path.quadraticCurveTo(x - 0.8, eyes + nose + 0.2, x - 2.2, eyes + nose - 1.4);
  });
  // The mouth, and what grows above it
  const mouth = eyes + nose + between(6, 7.4);
  ctx.strokeStyle = 'rgb(70 26 18 / 0.85)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x - 6, mouth + 0.3);
  ctx.quadraticCurveTo(x, mouth + between(-1, 0.7), x + 6, mouth + 0.4);
  ctx.stroke();
  soft('#2a120a', [x + 0.5, mouth + 4], [5, 2], 0.45);
  if (random() < 0.27) {
    // From corner to corner. A short square one would look like somebody whom nobody wants to see here.
    shape(ctx, mix(hair, INK, 0.25), (path) => {
      path.moveTo(x, mouth - 4);
      path.quadraticCurveTo(x - 5, mouth - 4.4, x - 8, mouth - 0.4);
      path.quadraticCurveTo(x - 4, mouth - 1.8, x, mouth - 1.8);
      path.quadraticCurveTo(x + 4, mouth - 1.4, x + 8, mouth - 0.4);
      path.quadraticCurveTo(x + 5, mouth - 4.4, x, mouth - 4);
    });
  }
  if (random() < 0.22) {
    ctx.strokeStyle = 'rgb(201 178 130 / 0.9)';
    ctx.lineWidth = 0.9;
    for (const way of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(x + way * half * 0.44, eyes + 0.6, 5.3, 0, 2 * Math.PI);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(x - 3.2, eyes);
    ctx.lineTo(x + 3.2, eyes);
    ctx.stroke();
  }
  if (age > 0.45) {
    ctx.strokeStyle = 'rgb(60 26 14 / 0.4)';
    ctx.lineWidth = 0.9;
    for (const way of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x + way * 4.6, eyes + nose - 0.5);
      ctx.quadraticCurveTo(x + way * 8, mouth - 2, x + way * 8.4, mouth + 3);
      ctx.stroke();
    }
  }
  drawCap(ctx, cap, x, top + 1, half * 1.04, cloth, hair);
  ctx.restore();

  // Old paper: brown over everything, dark corners, and grain
  ctx.save();
  ctx.globalCompositeOperation = 'color';
  ctx.globalAlpha = 0.38;
  ctx.fillStyle = '#8a6a3c';
  ctx.fillRect(0, 0, WIDE, HIGH);
  ctx.restore();
  const rim = ctx.createRadialGradient(44, 52, 34, 50, 64, 88);
  rim.addColorStop(0, 'transparent');
  rim.addColorStop(1, 'rgb(8 8 6 / 0.75)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, WIDE, HIGH);
  for (let i = 0; i < 700; i++) {
    ctx.fillStyle = random() < 0.5 ? 'rgb(255 240 210 / 0.05)' : 'rgb(0 0 0 / 0.09)';
    ctx.fillRect(random() * WIDE, random() * HIGH, 0.8 + random(), 0.8);
  }

  function soft(color: string, at: readonly [number, number], size: readonly [number, number], strength: number): void {
    ctx.save();
    ctx.translate(...at);
    ctx.scale(size[0], size[1]);
    const blot = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    blot.addColorStop(0, color);
    blot.addColorStop(1, 'transparent');
    ctx.globalAlpha = strength;
    ctx.fillStyle = blot;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
}

/** The portrait for a card. Each one is painted once, and then only copied. */
export function officerPicture(side: string, number: number): HTMLCanvasElement {
  const key = `${side} ${number}`;
  let picture = painted.get(key);
  if (!picture) {
    picture = document.createElement('canvas');
    [picture.width, picture.height] = [WIDE * SHARP, HIGH * SHARP];
    const ctx = picture.getContext('2d')!;
    ctx.scale(SHARP, SHARP);
    paintOfficer(ctx, side, number);
    painted.set(key, picture);
  }
  const copy = document.createElement('canvas');
  [copy.width, copy.height] = [picture.width, picture.height];
  copy.className = 'portrait';
  copy.setAttribute('aria-hidden', 'true');
  copy.getContext('2d')!.drawImage(picture, 0, 0);
  return copy;
}
