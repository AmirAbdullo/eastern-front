import { hash, smoothstep } from './random';
import { mixTint as blend, seasonKey, SUMMER, type Season, type Tint } from './season';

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
const css = ([r, g, b]: Tint, alpha = 1): string => `rgba(${r | 0}, ${g | 0}, ${b | 0}, ${alpha})`;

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

/** A trunk that forks again and again. Calls `draw` for every piece of it, from the trunk to the twigs. */
function branches(n: number, size: number, draw: (from: readonly [number, number], to: readonly [number, number], width: number) => void): void {
  const grow = (x: number, y: number, angle: number, long: number, width: number, depth: number, id: number): void => {
    const [toX, toY] = [x + Math.cos(angle) * long, y + Math.sin(angle) * long];
    draw([x, y], [toX, toY], width);
    if (depth === 0) return;
    const forks = depth > 2 ? 3 : 2;
    for (let i = 0; i < forks; i++) {
      const roll = hash(n, id * 5 + i, 61);
      const lean = ((i + 0.5) / forks - 0.5) * (depth > 2 ? 1.9 : 1.35) + (roll - 0.5) * 0.5;
      // Branches reach for the light, so those that hang bend up again.
      const next = angle + lean;
      grow(toX, toY, next + (-Math.PI / 2 - next) * 0.12, long * (0.66 + 0.2 * hash(n, id * 5 + i, 62)), width * 0.62, depth - 1, id * 3 + i + 1);
    }
  };
  grow(0, 0, -Math.PI / 2 + (hash(n, 0, 60) - 0.5) * 0.2, 4.1 * size, 1.15 * size, 4, 0);
}

/** How a tree without leaves is dressed: `buds` make its twigs green, and `white` is the snow on its branches. */
function bare(n: number, size: number, buds: number, white: number): Stamp {
  const [w, h] = [6.2 * size, 5.4 * size];
  const mid = -h - 2.6 * size;
  const bark = blend([74, 60, 48], [96, 88, 78], hash(n, 1, 63));
  const twigs = blend(blend(bark, [128, 108, 88], 0.55), [150, 168, 78], 0.8 * buds);
  return stamp(2 * w + 4, 2 * h + 6 * size, w + 2, 2 * h + 4.6 * size, (ctx) => {
    // The finest twigs are only a haze, but they are what makes a wood of the trees.
    for (let i = 0; i < 26; i++) {
      const [angle, out] = [hash(n, i, 64) * Math.PI * 2, Math.sqrt(hash(n, i, 65))];
      const [x, y] = [Math.cos(angle) * out * w * 0.74, mid + Math.sin(angle) * out * h * 0.74];
      ctx.fillStyle = css(blend(twigs, [40, 34, 30], 0.5 + 0.35 * (x / w + (y - mid) / h)), 0.2 + 0.14 * buds);
      ctx.beginPath();
      ctx.arc(x, y, (1.5 + hash(n, i, 66)) * size, 0, Math.PI * 2);
      ctx.fill();
    }
    branches(n, size, ([x, y], [toX, toY], width) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(toX, toY);
      ctx.lineWidth = Math.max(width, 0.34);
      ctx.strokeStyle = css(width > 0.4 * size ? blend(bark, [30, 24, 20], 0.35) : blend(twigs, bark, 0.4), width > 0.3 ? 1 : 0.85);
      ctx.stroke();
      if (width <= 0.24 * size || white === 0) return;
      ctx.beginPath();
      ctx.moveTo(x - 0.2, y - width * 0.4);
      ctx.lineTo(toX - 0.2, toY - width * 0.4);
      ctx.lineWidth = Math.max(width * 0.5, 0.36);
      ctx.strokeStyle = `rgba(244, 249, 253, ${0.85 * white})`;
      ctx.stroke();
    });
    for (let i = 0; i < 22 * buds; i++) {
      const [angle, out] = [hash(n, i, 67) * Math.PI * 2, Math.sqrt(hash(n, i, 68))];
      ctx.fillStyle = css([164, 188, 88], 0.75);
      ctx.beginPath();
      ctx.arc(Math.cos(angle) * out * w * 0.8, mid + Math.sin(angle) * out * h * 0.8, 0.55 * size, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** A tree with leaves: many small clumps, brighter toward the sun. A `thin` one has lost some of them, and its branches show. */
function leafy(n: number, size: number, dark: Tint, lit: Tint, thin = 0): Stamp {
  const [w, h] = [5.4 * size, 5 * size];
  const mid = -h - 2.6 * size;
  return stamp(2 * w + 4, 2 * h + 6 * size, w + 2, 2 * h + 4.6 * size, (ctx) => {
    ctx.fillStyle = '#4d3b28';
    ctx.fillRect(-0.55 * size, -3.4 * size, 1.1 * size, 3.4 * size);
    if (thin > 0) {
      branches(n, size, ([x, y], [toX, toY], width) => {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(toX, toY);
        ctx.lineWidth = Math.max(width, 0.34);
        ctx.strokeStyle = '#4d3b28';
        ctx.stroke();
      });
    }
    const clumps = Array.from({ length: Math.round(34 * (1 + 0.5 * thin)) }, (_, i) => {
      const angle = hash(n, i, 1) * Math.PI * 2;
      const out = Math.sqrt(hash(n, i, 2));
      return { x: Math.cos(angle) * out * w * 0.82, y: mid + Math.sin(angle) * out * h * 0.82, r: (1.5 + 0.9 * hash(n, i, 3)) * size * (1 - 0.8 * thin) };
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

/** What a bush is painted with: its rim, its leaves, and those in the sun. */
type Brushes = readonly [string, string, string];

/** A low bush without a trunk */
function bush(n: number, [rim, leaves, lit]: Brushes): Stamp {
  return stamp(8, 6.4, 4, 5.6, (ctx) => {
    for (const [r, color, dx, dy] of [[1, rim, 0, 0], [0.86, leaves, 0, 0], [0.55, lit, -0.6, -0.75]] as const) {
      ctx.fillStyle = color;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc((hash(n, i, 6) - 0.5) * 3.6 + dx, -1.9 - hash(n, i, 7) * 1.3 + dy, (1.2 + 0.6 * hash(n, i, 8)) * r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

/** What is left of a bush in winter: rods that stand close together */
function rods(n: number, buds: number): Stamp {
  return stamp(8, 6.4, 4, 5.6, (ctx) => {
    ctx.fillStyle = css(blend([92, 72, 54], [122, 136, 66], 0.7 * buds), 0.5);
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc((hash(n, i, 6) - 0.5) * 3.4, -1.5 - hash(n, i, 7), 1.1 + 0.4 * hash(n, i, 8), 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 13; i++) {
      const [x, lean, tall] = [(hash(n, i, 70) - 0.5) * 3.6, (hash(n, i, 71) - 0.5) * 1.6, 2.2 + 1.7 * hash(n, i, 72)];
      ctx.beginPath();
      ctx.moveTo(x * 0.7, 0.1);
      ctx.quadraticCurveTo(x, -tall * 0.5, x * 1.15 + lean, -tall);
      ctx.strokeStyle = i % 3 ? '#4c3a2b' : css(blend([136, 108, 80], [150, 170, 80], 0.8 * buds));
      ctx.lineWidth = 0.42;
      ctx.stroke();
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

function reeds(n: number, green: string): Stamp {
  return stamp(7, 7, 3.5, 6.2, (ctx) => {
    for (let i = 0; i < 8; i++) {
      const [x, lean] = [(hash(n, i, 10) - 0.5) * 3.6, (hash(n, i, 11) - 0.5) * 2.4];
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.quadraticCurveTo(x, -2.4, x + lean, -3.2 - 2 * hash(n, i, 12));
      ctx.strokeStyle = i % 3 ? green : '#b3a55e';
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
  for (let n = 0; n < 90; n++) {
    const [x, y] = [hash(n, 1, 77) * snow.width, hash(n, 2, 77) * snow.height];
    flakes.beginPath();
    flakes.ellipse(x, y, snow.width * (0.04 + 0.07 * hash(n, 3, 77)), snow.width * (0.018 + 0.022 * hash(n, 4, 77)), -0.4, 0, Math.PI * 2);
    flakes.fill();
  }
  ctx.drawImage(snow, 0, 0);
  return { image: winter, ...rest };
}

/** The crowns of summer: how large they are, and their colors in the shade and in the sun. */
const CROWNS: readonly { readonly n: number; readonly size: number; readonly dark: Tint; readonly lit: Tint }[] = [
  ...Array.from({ length: 4 }, (_, n) => ({ n, size: 1.15, dark: [40, 62, 32], lit: [132, 156, 78] } as const)),
  ...Array.from({ length: 3 }, (_, n) => ({ n: n + 10, size: 1, dark: [52, 70, 34], lit: [156, 166, 82] } as const)),
  ...Array.from({ length: 3 }, (_, n) => ({ n: n + 20, size: 1.25, dark: [36, 58, 38], lit: [112, 144, 82] } as const)),
];
/** For each of them the colors of its autumn, in an order in which neighbors go together: green that fades, oaks, maples, birches. */
const TURNED: readonly (readonly [Tint, Tint])[] = [
  [[60, 66, 34], [146, 142, 72]], [[74, 62, 32], [164, 134, 66]], [[78, 54, 32], [158, 112, 60]], [[86, 52, 28], [176, 108, 54]], [[98, 52, 28], [186, 104, 54]],
  [[96, 58, 28], [194, 128, 62]], [[108, 72, 30], [202, 146, 68]], [[112, 84, 34], [210, 168, 78]], [[106, 86, 38], [208, 178, 92]], [[88, 76, 34], [184, 158, 74]],
];
const FRESH: readonly [Tint, Tint] = [[78, 102, 40], [178, 196, 94]];
/** Trees do not turn together: the first of them at the first signs of a season, and the last when it is there. */
const TURNS = [0.65, 0.15, 0.85, 0.35, 0.95, 0.05, 0.55, 0.75, 0.25, 0.45] as const;

const HEDGES: Readonly<Record<'summer' | 'spring' | 'autumn', readonly Brushes[]>> = {
  summer: [['#27381f', '#4a632f', '#7a9148']],
  spring: [['#34461f', '#61803a', '#9db558'], ['#3a4a22', '#6e8c3e', '#adc064']],
  autumn: [['#3a2716', '#7a4c26', '#b67f40'], ['#33331a', '#666231', '#9a934e'], ['#40301a', '#8a6a2e', '#c4a052']],
};

/** Which season a plant shows that turns at a point from 0 to 1. */
function stateOf({ spring, autumn, winter }: Season, turns: number): keyof typeof HEDGES | 'winter' {
  if (turns < winter) return 'winter';
  if (turns < winter + autumn) return 'autumn';
  return turns < winter + autumn + spring ? 'spring' : 'summer';
}

function grow(season: Season, white: number): Nursery {
  /** Snow on what stands there all year */
  const snowy = (stamps: readonly Stamp[], most: number, gray: number) => (white === 0 ? stamps : stamps.map((from) => frosted(from, most * white, gray * white)));
  const summer = season === SUMMER ? null : nursery(SUMMER);
  return {
    firs: snowy(summer?.firs ?? some(8, fir), 0.8, 0.12),
    leafy: CROWNS.map(({ n, size, dark, lit }, i) => {
      const state = stateOf(season, TURNS[i]!);
      if (state === 'winter') return bare(n, size, season.buds, white);
      if (state === 'spring') return leafy(n, size, blend(dark, FRESH[0], 0.8), blend(lit, FRESH[1], 0.8), 0.2);
      // Once the first trees are bare, the others have lost leaves as well.
      if (state === 'autumn') return snowy([leafy(n, size, ...TURNED[i]!, 0.15 + 0.5 * season.winter)], 0.5, 0.2)[0]!;
      return summer?.leafy[i] ?? leafy(n, size, dark, lit);
    }),
    bushes: snowy(some(5, (n) => {
      const state = stateOf(season, (n + 0.5) / 5);
      return state === 'winter' ? rods(n, season.buds) : bush(n, HEDGES[state][n % HEDGES[state].length]!);
    }), 0.6, 0.2),
    rocks: snowy(summer?.rocks ?? some(5, rock), 0.7, 0.1),
    // Sheaves are gone before the winter.
    hay: season.spring + season.winter > 0.5 ? [] : summer?.hay ?? some(1, haystack),
    reeds: snowy(some(4, (n) => reeds(n, stateOf(season, (n + 0.5) / 4) === 'summer' ? '#6f8440' : n % 2 ? '#9c8850' : '#8a7a48')), 0.3, 0.2),
    tallShade: summer?.tallShade ?? shade(10, 5.2),
    shortShade: summer?.shortShade ?? shade(7, 5),
    spotShade: summer?.spotShade ?? shade(2.6, 2.4),
  };
}

/** Drawn once for each season. Those of summer stay, and of the others the last few. */
const grown = new Map<string, Nursery>();
const KEPT = 4;
export function nursery(season: Season = SUMMER): Nursery {
  const key = seasonKey(season);
  let found = grown.get(key);
  if (!found) {
    const summer = seasonKey(SUMMER);
    if (grown.size >= KEPT) grown.delete([...grown.keys()].find((other) => other !== summer)!);
    grown.set(key, found = grow(key === summer ? SUMMER : season, smoothstep(0.35, 0.9, season.snow)));
  }
  return found;
}
