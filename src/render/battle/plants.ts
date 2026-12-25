import { hash, mix } from './random';

/* Trees, bushes and stones as small pictures that are drawn once and then planted by the thousand. The light comes from the upper left. */

export interface Stamp {
  readonly image: HTMLCanvasElement;
  /** Its size and the spot where it stands, in map units. */
  readonly width: number;
  readonly height: number;
  readonly footX: number;
  readonly footY: number;
}

/** Pixels for each map unit. */
const SHARP = 4;
type Tint = readonly [number, number, number];
const css = ([r, g, b]: Tint, alpha = 1): string => `rgba(${r | 0}, ${g | 0}, ${b | 0}, ${alpha})`;
const blend = (a: Tint, b: Tint, part: number): Tint => [mix(a[0], b[0], part), mix(a[1], b[1], part), mix(a[2], b[2], part)];

export function stamp(width: number, height: number, footX: number, footY: number, draw: (ctx: CanvasRenderingContext2D) => void, sharp = SHARP): Stamp {
  const image = document.createElement('canvas');
  [image.width, image.height] = [Math.ceil(width * sharp), Math.ceil(height * sharp)];
  const ctx = image.getContext('2d')!;
  ctx.scale(sharp, sharp);
  ctx.translate(footX, footY);
  ctx.lineCap = ctx.lineJoin = 'round';
  draw(ctx);
  return { image, width, height, footX, footY };
}

export function plant(ctx: CanvasRenderingContext2D, { image, width, height, footX, footY }: Stamp, x: number, y: number, size = 1): void {
  ctx.drawImage(image, x - footX * size, y - footY * size, width * size, height * size);
}

/** A fir: skirts of branches, each narrower than the one below. */
function fir(n: number): Stamp {
  const tall = 17 + 4 * hash(n, 1);
  const wide = 4.5 + 0.8 * hash(n, 2);
  const [dark, lit]: [Tint, Tint] = [[33 + 8 * hash(n, 3), 54, 38], [98 + 16 * hash(n, 4), 128, 74]];
  return stamp(14, 25, 7, 23.4, (ctx) => {
    ctx.fillStyle = '#4a3826';
    ctx.fillRect(-0.7, -3, 1.4, 3);
    const tiers = 6;
    for (let k = 0; k < tiers; k++) {
      const foot = -1.6 - (k * tall * 0.78) / tiers;
      const top = foot - tall * 0.36;
      const half = wide * (1 - k / (tiers + 0.6));
      const skirt = (from: number, to: number): void => {
        ctx.beginPath();
        ctx.moveTo(0, top);
        const teeth = 7;
        for (let i = 0; i <= teeth; i++) {
          const p = from + ((to - from) * i) / teeth;
          ctx.lineTo(p * half, foot + (i % 2 ? -0.9 : 0.25) - Math.abs(p) * 0.5 + 1.1 * (1 - p * p) + 0.5 * hash(n + k, i, 5));
        }
        ctx.closePath();
      };
      skirt(-1, 1);
      ctx.fillStyle = css(blend(dark, lit, 0.06 + 0.05 * k));
      ctx.fill();
      ctx.strokeStyle = 'rgba(16, 28, 20, 0.55)';
      ctx.lineWidth = 0.35;
      ctx.stroke();
      skirt(-1, -0.05);
      ctx.fillStyle = css(blend(dark, lit, 0.52 + 0.07 * k), 0.9);
      ctx.fill();
      skirt(-0.96, -0.5);
      ctx.fillStyle = css(blend(lit, [190, 196, 120], 0.25), 0.55);
      ctx.fill();
    }
  });
}

/** A tree with leaves: many small clumps, brighter toward the sun. */
function leafy(n: number, size: number, dark: Tint, lit: Tint): Stamp {
  const [w, h] = [5.4 * size, 5 * size];
  const mid = -h - 2.6 * size;
  return stamp(2 * w + 4, 2 * h + 6 * size, w + 2, 2 * h + 4.6 * size, (ctx) => {
    ctx.fillStyle = '#4d3b28';
    ctx.fillRect(-0.55 * size, -3.4 * size, 1.1 * size, 3.4 * size);
    const clumps = Array.from({ length: 34 }, (_, i) => {
      const angle = hash(n, i, 1) * Math.PI * 2;
      const out = Math.sqrt(hash(n, i, 2));
      return { x: Math.cos(angle) * out * w * 0.82, y: mid + Math.sin(angle) * out * h * 0.82, r: (1.5 + 0.9 * hash(n, i, 3)) * size };
    });
    ctx.fillStyle = css(blend(dark, [14, 24, 16], 0.5));
    for (const { x, y, r } of clumps) {
      ctx.beginPath();
      ctx.arc(x, y, r + 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    // From the shade to the light
    const sun = ({ x, y }: { x: number; y: number }) => (-x / w) * 0.5 + (-(y - mid) / h) * 0.6;
    for (const clump of clumps.toSorted((a, b) => sun(a) - sun(b))) {
      const part = Math.min(Math.max(0.42 + 0.62 * sun(clump) + 0.16 * (hash(n, clump.r * 1000, 4) - 0.5), 0), 1);
      ctx.fillStyle = css(blend(dark, lit, part));
      ctx.beginPath();
      ctx.arc(clump.x, clump.y, clump.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = css(blend(dark, lit, Math.min(part + 0.22, 1.1)), 0.8);
      ctx.beginPath();
      ctx.arc(clump.x - clump.r * 0.3, clump.y - clump.r * 0.35, clump.r * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** A low bush without a trunk */
function bush(n: number): Stamp {
  return stamp(8, 6.4, 4, 5.6, (ctx) => {
    for (const [r, color, dx, dy] of [[1, '#27381f', 0, 0], [0.86, '#4a632f', 0, 0], [0.55, '#7a9148', -0.6, -0.75]] as const) {
      ctx.fillStyle = color;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc((hash(n, i, 6) - 0.5) * 3.6 + dx, -1.9 - hash(n, i, 7) * 1.3 + dy, (1.2 + 0.6 * hash(n, i, 8)) * r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

function rock(n: number): Stamp {
  return stamp(8, 7, 4, 6, (ctx) => {
    const [w, h] = [2 + hash(n, 1, 9), 2.2 + 1.4 * hash(n, 2, 9)];
    const [peak, foot] = [(hash(n, 3, 9) - 0.6) * w, 0.6 * w];
    const face = (color: string, ...points: [number, number][]): void => {
      ctx.beginPath();
      points.forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    };
    face('#4f4a40', [-w - 0.3, 0.3], [-w * 0.7, -h * 0.7], [peak, -h - 0.4], [w * 0.7, -h * 0.6], [w + 0.3, 0.3]);
    face('#b5ab95', [-w, 0], [-w * 0.7, -h * 0.6], [peak, -h], [foot * 0.3, 0]);
    face('#7b7363', [peak, -h], [w * 0.7, -h * 0.55], [w, 0], [foot * 0.3, 0]);
  });
}

/** Sheaves that were put up to dry */
function haystack(): Stamp {
  return stamp(8, 7, 4, 6, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(-2.4, 0);
    ctx.quadraticCurveTo(-2.2, -3.6, 0, -4.4);
    ctx.quadraticCurveTo(2.2, -3.6, 2.4, 0);
    ctx.quadraticCurveTo(0, 0.9, -2.4, 0);
    ctx.fillStyle = '#a07c36';
    ctx.fill();
    ctx.strokeStyle = 'rgba(60, 44, 18, 0.7)';
    ctx.lineWidth = 0.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-2.1, -0.1);
    ctx.quadraticCurveTo(-2, -3.3, -0.1, -4.1);
    ctx.quadraticCurveTo(0.4, -2, 0, 0.3);
    ctx.fillStyle = '#e0bf70';
    ctx.fill();
  });
}

function reeds(n: number): Stamp {
  return stamp(7, 7, 3.5, 6.2, (ctx) => {
    for (let i = 0; i < 8; i++) {
      const [x, lean] = [(hash(n, i, 10) - 0.5) * 3.6, (hash(n, i, 11) - 0.5) * 2.4];
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.quadraticCurveTo(x, -2.4, x + lean, -3.2 - 2 * hash(n, i, 12));
      ctx.strokeStyle = i % 3 ? '#6f8440' : '#b3a55e';
      ctx.lineWidth = 0.55;
      ctx.stroke();
    }
  });
}

/** A long soft shadow that lies to the lower right. */
function shade(long: number, wide: number): Stamp {
  return stamp(long * 2 + 4, long * 1.4 + 4, 2 + wide, 2 + wide * 0.7, (ctx) => {
    ctx.rotate(0.42);
    const soft = ctx.createLinearGradient(0, 0, long * 1.5, 0);
    soft.addColorStop(0, 'rgba(18, 26, 22, 0.5)');
    soft.addColorStop(1, 'rgba(18, 26, 22, 0.16)');
    ctx.fillStyle = soft;
    ctx.beginPath();
    ctx.ellipse(long * 0.7, 0, long * 0.85, wide * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
  });
}

const some = (count: number, make: (n: number) => Stamp): readonly Stamp[] => Array.from({ length: count }, (_, n) => make(n));

export interface Nursery {
  readonly firs: readonly Stamp[];
  readonly leafy: readonly Stamp[];
  readonly bushes: readonly Stamp[];
  readonly rocks: readonly Stamp[];
  readonly hay: readonly Stamp[];
  readonly reeds: readonly Stamp[];
  readonly tallShade: Stamp;
  readonly shortShade: Stamp;
  readonly spotShade: Stamp;
}

/** The same plant in winter: less green, and white where the snow falls on it. */
function frosted(from: Stamp, white: number, bare: number): Stamp {
  const { image, ...rest } = from;
  const winter = document.createElement('canvas');
  [winter.width, winter.height] = [image.width, image.height];
  const ctx = winter.getContext('2d')!;
  ctx.drawImage(image, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = `rgba(92, 84, 74, ${bare})`;
  ctx.fillRect(0, 0, winter.width, winter.height);
  // Each branch carries its own snow: the picture of the plant, moved down a little, cuts it out.
  const snow = document.createElement('canvas');
  [snow.width, snow.height] = [image.width, image.height];
  const flakes = snow.getContext('2d')!;
  const light = flakes.createLinearGradient(0, 0, snow.width, snow.height);
  light.addColorStop(0, `rgba(250, 253, 255, ${white})`);
  light.addColorStop(0.6, `rgba(232, 240, 246, ${white * 0.72})`);
  light.addColorStop(1, `rgba(206, 220, 232, ${white * 0.25})`);
  flakes.fillStyle = light;
  for (let n = 0; n < 46; n++) {
    const [x, y] = [hash(n, 1, 77) * snow.width, hash(n, 2, 77) * snow.height];
    flakes.beginPath();
    flakes.ellipse(x, y, snow.width * (0.05 + 0.09 * hash(n, 3, 77)), snow.width * (0.03 + 0.04 * hash(n, 4, 77)), -0.4, 0, Math.PI * 2);
    flakes.fill();
  }
  ctx.drawImage(snow, 0, 0);
  return { image: winter, ...rest };
}

let grown: Nursery | null = null;
let winter: Nursery | null = null;
export function nursery(snow = false): Nursery {
  if (snow) {
    const summer = nursery();
    const turn = (stamps: readonly Stamp[], white: number, bare: number) => stamps.map((from) => frosted(from, white, bare));
    return (winter ??= {
      ...summer, firs: turn(summer.firs, 0.8, 0.12), leafy: turn(summer.leafy, 0.62, 0.62), bushes: turn(summer.bushes, 0.6, 0.55),
      rocks: turn(summer.rocks, 0.7, 0.1), hay: turn(summer.hay, 0.75, 0.2), reeds: turn(summer.reeds, 0.3, 0.45),
    });
  }
  return (grown ??= {
    firs: some(8, fir),
    leafy: [
      ...some(4, (n) => leafy(n, 1.15, [40, 62, 32], [132, 156, 78])),
      ...some(3, (n) => leafy(n + 10, 1, [52, 70, 34], [156, 166, 82])),
      ...some(3, (n) => leafy(n + 20, 1.25, [36, 58, 38], [112, 144, 82])),
    ],
    bushes: some(5, bush),
    rocks: some(5, rock),
    hay: some(1, haystack),
    reeds: some(4, reeds),
    tallShade: shade(10, 5.2),
    shortShade: shade(7, 5),
    spotShade: shade(2.6, 2.4),
  });
}
