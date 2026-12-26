/**
 * Draws what stands on the map close up: trees, houses, churches, factories and harbors. Everything is worked out from formulas
 * here, and nothing comes from a picture of somebody else. Run `node scripts/art/scenery.mjs` after a change; the file
 * src/art/scenery.webp is committed. With `--sheet <file>` it also saves a sheet in which they have light and colors, to look at.
 *
 * Each thing is a formula that says how far a point is from its surface. From every pixel a ray goes toward it until it is there.
 * What the picture holds is explained in src/render/gl/sceneryAtlas.ts.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { ATLAS, boxes, fills, FOOT, LOOK_DOWN } from '../../src/render/gl/sceneryAtlas.ts';

const OUT = fileURLToPath(new URL('../../src/art/scenery.webp', import.meta.url));
/** So many rays for each pixel, across and down. */
const FINE = 4;

const { abs, atan2, cos, floor, hypot, max, min, PI, sin, sqrt } = Math;
const RAD = PI / 180;
const [SIN, COS] = [sin(LOOK_DOWN * RAD), cos(LOOK_DOWN * RAD)];

const clamp = (value, least = 0, most = 1) => min(max(value, least), most);
const smooth = (from, to, value) => {
  const part = clamp((value - from) / (to - from));
  return part * part * (3 - 2 * part);
};
const mix = (a, b, share) => a + (b - a) * share;

/** The same number from 0 to 1 every time for the same three. */
const chance = (a, b = 0, c = 0) => {
  const x = sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return x - floor(x);
};
/** Soft noise in space, from 0 to 1. */
function noise(x, y, z) {
  const [i, j, k] = [floor(x), floor(y), floor(z)];
  const [u, v, w] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
  const at = (a, b, c) => chance(i + a, j + b, k + c);
  const row = (b, c) => mix(at(0, b, c), at(1, b, c), u);
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w);
}

/*
 * A thing is a list of parts. Each part has `far(x, y, z)`, about how far a point is from it (x to the right, y toward the eye, z up,
 * in map units), and says what it is made of: `leaf` (1 for leaves and roofs, 0 for walls and trunks), `tone` (1 is neutral), and
 * how much `snow` stays on it. `near` is a ball around it, so that rays that pass far away need not ask.
 */

const box = (px, py, pz, a, b, c) => {
  const [dx, dy, dz] = [abs(px) - a, abs(py) - b, abs(pz) - c];
  return hypot(max(dx, 0), max(dy, 0), max(dz, 0)) + min(max(dx, dy, dz), 0);
};
/** Moves a part, and turns it clockwise as seen from above. */
const placed = (part, x, y, turn = 0) => {
  const [c, s] = [cos(turn), sin(turn)];
  return { ...part, far: (px, py, pz) => {
    const [dx, dy] = [px - x, py - y];
    return part.far(dx * c + dy * s, dy * c - dx * s, pz);
  } };
};
const all = (parts, x, y, turn = 0) => parts.map((part) => placed(part, x, y, turn));

const cube = (x, y, z, wide, deep, high, look) => ({ leaf: 0, tone: 1, snow: 1, ...look, far: (px, py, pz) => box(px - x, py - y, pz - z - high / 2, wide / 2, deep / 2, high / 2) });
/** A roof with its ridge along x. `hip` is how far its ends lean in, 0 for a plain gable. */
const roof = (x, y, z, wide, deep, high, hip = 0, look = {}) => {
  const slope = high / (deep / 2);
  const steep = 1 / hypot(slope, 1);
  const end = hip > 0 ? high / hip : 0;
  const endSteep = 1 / hypot(end, 1);
  return {
    leaf: 1, tone: 1, snow: 1, ...look,
    far: (px, py, pz) => {
      const [dx, dy, dz] = [abs(px - x) - wide / 2, abs(py - y), pz - z];
      const side = (dz - high + dy * slope) * steep;
      const ends = hip > 0 ? (dz + dx * end) * endSteep : dx;
      return max(side, ends, -dz);
    },
  };
};
/** Round, and thinner toward the top. */
const pole = (x, y, z, low, top, high, look) => ({
  leaf: 0, tone: 1, snow: 0, ...look,
  far: (px, py, pz) => {
    const dz = pz - z;
    const r = mix(low, top, clamp(dz / high));
    return max((hypot(px - x, py - y) - r) * 0.97, abs(dz - high / 2) - high / 2);
  },
});
const ball = (x, y, z, r, tall, look) => ({
  leaf: 1, tone: 1, snow: 1, ...look,
  far: (px, py, pz) => (hypot(px - x, py - y, (pz - z) / tall) - r) * min(tall, 1),
});
/** A pole from one point to another. */
const beam = (a, b, r, look) => {
  const way = b.map((part, i) => part - a[i]);
  const long = way.reduce((sum, part) => sum + part * part, 0);
  return {
    leaf: 0, tone: 1, snow: 0, ...look,
    far: (px, py, pz) => {
      const [dx, dy, dz] = [px - a[0], py - a[1], pz - a[2]];
      const share = clamp((dx * way[0] + dy * way[1] + dz * way[2]) / long);
      return hypot(dx - way[0] * share, dy - way[1] * share, dz - way[2] * share) - r;
    },
  };
};

/* ---------- Trees ---------- */

/** Rows of branches, one above the other, each like a skirt with a ragged hem. */
function spruce(seed, high, wide) {
  const rows = 5;
  const lean = (chance(seed, 9) - 0.5) * 0.12;
  return [
    pole(0, 0, 0, 0.09, 0.05, high * 0.4, { tone: 0.8 }),
    {
      leaf: 1, tone: 1, snow: 1,
      far: (px, py, pz) => {
        const up = pz / high;
        const [x, y] = [px - lean * up * up, py];
        const turn = atan2(y, x);
        let near = 9;
        for (let i = 0; i < rows; i++) {
          const from = 0.12 + (i / rows) * 0.74;
          const long = 0.36 - i * 0.03;
          const share = (up - from) / long;
          if (share < -0.3 || share > 1.2) continue;
          const hem = 1 + 0.2 * sin(turn * (6 + (i % 2)) + i * 2.1 + seed) + 0.1 * sin(turn * 13 + i + seed * 3);
          const r = wide * (1 - from * 0.94) * hem * (1 - clamp(share)) + 0.02;
          near = min(near, max((hypot(x, y) - r) * 0.62, (from - up) * high * 0.8, (up - from - long) * high));
        }
        return near + (noise(px * 7 + seed, py * 7, pz * 7) - 0.5) * 0.07;
      },
      shade: (px, py, pz) => 0.7 + 0.45 * smooth(0, 1, pz / high) + 0.3 * (noise(px * 9, py * 9 + seed, pz * 9) - 0.5),
    },
  ];
}

/** A crown of several balls, and lumps on them. */
function leafy(seed, high, wide) {
  const parts = Array.from({ length: 9 }, (_, i) => {
    const turn = i * 2.4 + seed;
    const out = i === 0 ? 0 : wide * (0.4 + 0.18 * chance(seed, i, 1));
    const r = wide * (i === 0 ? 0.66 : 0.4 + 0.16 * chance(seed, i, 2));
    return [cos(turn) * out, sin(turn) * out, high - wide * 0.72 + (i === 0 ? 0.08 : (chance(seed, i, 3) - 0.62) * wide * 0.75), r];
  });
  return [
    pole(0, 0, 0, 0.12, 0.08, high * 0.55, { tone: 0.9 }),
    {
      leaf: 1, tone: 1, snow: 0.8,
      far: (px, py, pz) => {
        let near = 9;
        for (const [x, y, z, r] of parts) {
          const away = hypot(px - x, py - y, (pz - z) * 1.06) - r;
          const both = clamp(0.5 + (near - away) / 0.16);
          near = mix(near, away, both) - 0.08 * both * (1 - both);
        }
        return (near + (noise(px * 5 + seed, py * 5, pz * 5) - 0.5) * 0.2 + (noise(px * 11, py * 11 + seed, pz * 11) - 0.5) * 0.09) * 0.75;
      },
      shade: (px, py, pz) => 0.7 + 0.4 * smooth(high - wide * 1.5, high, pz) + 0.4 * (noise(px * 8 + seed, py * 8, pz * 8) - 0.5),
    },
  ];
}

/** A trunk whose branches part again and again. */
function bare(seed, high) {
  const parts = [];
  const grow = (from, turn, lift, long, thick, left, id) => {
    const to = [from[0] + cos(turn) * cos(lift) * long, from[1] + sin(turn) * cos(lift) * long, from[2] + sin(lift) * long];
    parts.push(beam(from, to, thick, { leaf: 1, tone: 1, snow: 0.7 }));
    if (left === 0) return;
    const count = left === 3 ? 4 : 3;
    for (let i = 0; i < count; i++) {
      grow(to, turn + (i / count) * 2 * PI + chance(seed, id, i) * 1.3, lift - 0.28 - 0.35 * chance(seed, id + 5, i), long * 0.68, thick * 0.66, left - 1, id * 4 + i + 1);
    }
  };
  grow([0, 0, 0], seed, PI / 2 - 0.05, high * 0.36, 0.085, 3, 1);
  return parts;
}

function palm(seed, high) {
  const lean = (chance(seed) - 0.5) * 0.5;
  const top = [lean, 0, high * 0.8];
  const fans = Array.from({ length: 8 }, (_, i) => {
    const turn = (i / 8) * 2 * PI + seed;
    const [mid, end] = [0.45, 0.95].map((out, k) => [top[0] + cos(turn) * out, top[1] + sin(turn) * out, top[2] + (k === 0 ? 0.22 : -0.16)]);
    return [beam(top, mid, 0.09, { leaf: 1, tone: 1.05, snow: 1 }), beam(mid, end, 0.07, { leaf: 1, tone: 0.95, snow: 1 })];
  }).flat();
  return [beam([0, 0, 0], top, 0.07, { tone: 1.1 }), ...fans];
}

/** Trees at some places, those in front last. */
const group = (make, seed, count, reach) => Array.from({ length: count }, (_, i) => {
  // Spread evenly like the seeds of a sunflower, and then moved a little
  const [turn, out] = [i * 2.4 + seed, reach * sqrt((i + 0.4) / count)];
  return all(make(seed + i * 1.7, chance(seed, i)), cos(turn) * out + (chance(seed, i, 4) - 0.5) * 0.3, sin(turn) * out * 0.85 + (chance(seed, i, 5) - 0.5) * 0.3);
}).flat();

/* ---------- Houses ---------- */

/** How far a house has to be turned so that it lies on the screen the way it lies on the map, where nothing gets shorter upward. */
const turnFor = (degrees) => atan2(sin(degrees * RAD) / SIN, cos(degrees * RAD));

const gable = () => [
  cube(0, 0, 0, 1.55, 0.98, 0.62),
  roof(0, 0, 0.6, 1.72, 1.18, 0.62),
  cube(0.4, -0.16, 0.8, 0.16, 0.16, 0.55, { tone: 0.8 }),
];
const block = () => [
  cube(0, 0, 0, 2.05, 1.25, 1.35, { rows: 3 }),
  roof(0, 0, 1.33, 2.2, 1.42, 0.52, 0.5),
  cube(0.55, -0.1, 1.45, 0.17, 0.17, 0.58, { tone: 0.8 }),
  cube(-0.6, 0.05, 1.45, 0.17, 0.17, 0.55, { tone: 0.8 }),
];
const hut = () => [cube(0, 0, 0, 1.25, 0.85, 0.45), roof(0, 0, 0.42, 1.42, 1.1, 0.62), cube(-0.3, 0.1, 0.6, 0.14, 0.14, 0.5, { tone: 0.8 })];
const flat = () => [
  cube(0, 0, 0, 1.45, 1.05, 0.72),
  cube(0, 0, 0.7, 1.33, 0.93, 0.05, { leaf: 1 }),
  cube(-0.3, -0.12, 0.7, 0.72, 0.68, 0.45),
  cube(-0.3, -0.12, 1.12, 0.62, 0.58, 0.05, { leaf: 1 }),
];
const church = () => [
  cube(0.45, 0, 0, 2.3, 1.05, 0.95), roof(0.45, 0, 0.93, 2.4, 1.24, 0.72),
  cube(-1, 0, 0, 0.82, 0.82, 2.15), {
    leaf: 1, tone: 0.9, snow: 0.5,
    // Eight-sided and steep
    far: (px, py, pz) => {
      const [x, y] = [abs(px + 1), abs(py)];
      const out = max(x, y, (x + y) * 0.7071);
      return max((out - 0.46 * (1 - (pz - 2.13) / 1.75)) * 0.95, 2.13 - pz);
    },
  },
  pole(-1, 0, 3.75, 0.03, 0.02, 0.35),
];
/** A dome like an onion, on a drum. */
const onionOn = (x, y, z, r) => [
  pole(x, y, z, r * 0.72, r * 0.72, r * 1.1, { tone: 1.1 }),
  {
    leaf: 1, tone: 1.1, snow: 0.45,
    far: (px, py, pz) => {
      const up = (pz - z - r * 1.05) / (r * 2.5);
      if (up < -0.2 || up > 1.3) return hypot(px - x, py - y, pz - z - r * 2.2) - r * 1.4;
      const t = clamp(up);
      const out = r * (t < 0.32 ? mix(0.72, 1.06, sin((t / 0.32) * PI / 2)) : 1.06 * (1 - (t - 0.32) / 0.68) ** 1.55);
      return max((hypot(px - x, py - y) - out) * 0.6, (up - 1) * r * 2.5, -up * r * 2.5);
    },
  },
  pole(x, y, z + r * 3.4, 0.03, 0.025, r * 0.9),
];
const onion = () => [
  cube(0, 0, 0, 1.7, 1.45, 1.25, { tone: 1.12 }), roof(0, 0, 1.23, 1.8, 1.55, 0.3, 0.6),
  ...onionOn(0, 0, 1.35, 0.42),
  ...[[-0.58, -0.45], [0.58, -0.45], [-0.58, 0.45], [0.58, 0.45]].flatMap(([x, y]) => onionOn(x, y, 1.25, 0.22)),
  cube(1.35, 0.1, 0, 0.6, 0.6, 1.8, { tone: 1.12 }), ...onionOn(1.35, 0.1, 1.75, 0.27),
];
const dome = () => [
  cube(0, 0, 0, 1.9, 1.7, 0.95), pole(0, 0, 0.9, 0.72, 0.72, 0.35),
  { ...ball(0, 0, 1.2, 0.74, 0.95), snow: 0.8 },
  pole(1.35, 0.3, 0, 0.17, 0.14, 2.6), pole(1.35, 0.3, 1.95, 0.24, 0.24, 0.1, { snow: 1 }), ball(1.35, 0.3, 2.62, 0.17, 1.5),
];

/** Three rows of roofs like the teeth of a saw, a house for the boilers, and chimneys. */
const factory = (chimneys) => () => [
  cube(0.3, 0.35, 0, 3.5, 1.9, 0.85),
  ...[-0.86, 0.02, 0.9, 1.78].map((x) => ({
    leaf: 1, tone: 1, snow: 1,
    far: (px, py, pz) => {
      const [dx, dz] = [px - x - 0.3 + 0.16, pz - 0.84];
      return max(((dz - 0.52) + (dx + 0.44) * 0.6) * 0.857, -0.44 - dx, dx - 0.44, -dz, abs(py - 0.35) - 0.97);
    },
  })),
  cube(-1.95, -0.1, 0, 1.0, 1.6, 1.35), roof(-1.95, -0.1, 1.33, 1.12, 1.72, 0.3, 0.4),
  ...chimneys.flatMap(([x, y, high]) => [pole(x, y, 0, 0.21, 0.13, high, { tone: 0.92 }), pole(x, y, high - 0.12, 0.17, 0.17, 0.12, { tone: 0.55, snow: 0.6 })]),
];
/** A quay with a warehouse and two cranes that reach over the water, which is to the right. */
const harbor = () => {
  const crane = (y) => [
    ...[[0.75, -0.28], [0.75, 0.28], [1.35, -0.28], [1.35, 0.28]].map(([x, dy]) => beam([x, y + dy, 0.2], [1.05 + (x - 1.05) * 0.4, y + dy * 0.4, 1.25], 0.065, { tone: 0.6 })),
    cube(1.05, y, 1.2, 0.52, 0.46, 0.42, { tone: 0.75 }),
    beam([1.05, y, 1.55], [2.75, y, 2.75], 0.075, { tone: 0.62 }), beam([1.05, y, 2.15], [2.75, y, 2.75], 0.035, { tone: 0.55 }), beam([0.85, y, 1.5], [1.05, y, 2.2], 0.06, { tone: 0.6 }),
    beam([2.72, y, 2.7], [2.72, y, 1.7], 0.03, { tone: 0.5 }),
  ];
  return [
    cube(0, 0, -0.4, 3.4, 4.4, 0.6, { tone: 0.92 }),
    cube(-0.75, -1.05, 0.1, 1.25, 1.9, 0.75), placed(roof(0, 0, 0.83, 2.0, 1.38, 0.42), -0.75, -1.05, PI / 2),
    cube(-0.75, 1.15, 0.1, 1.25, 1.7, 0.75), placed(roof(0, 0, 0.83, 1.8, 1.38, 0.42), -0.75, 1.15, PI / 2),
    ...crane(-0.85), ...crane(1.25),
    ...[[0.35, 0.2, 0.3], [0.55, -0.12, 0.24], [0.3, 1.9, 0.28]].map(([x, y, s]) => cube(x, y, 0.2, s, s, s, { tone: 0.7 })),
  ];
};

const turns = (make, count, step) => Array.from({ length: count }, (_, i) => all(make(), 0, 0, turnFor(i * step)));

const things = {
  spruce: [[1, 3, 0.92], [2, 2.65, 0.86], [3, 3.2, 0.84]].map((how) => spruce(...how)),
  spruces: [[4, 6], [15, 7], [28, 5]].map(([seed, count]) => group((own, size) => spruce(own, 2.35 + size * 0.95, 0.72 + size * 0.2), seed, count, 1.75)),
  leafy: [[1, 2.35, 1.05], [5, 2.1, 1.14], [9, 2.6, 0.98]].map((how) => leafy(...how)),
  leaves: [[3, 5], [14, 6], [27, 5]].map(([seed, count]) => group((own, size) => leafy(own, 1.95 + size * 0.7, 0.84 + size * 0.22), seed, count, 1.65)),
  bare: [[2, 2.5], [7, 2.7]].map((how) => bare(...how)),
  bares: [[3, 5], [14, 6]].map(([seed, count]) => group((own, size) => bare(own, 2.1 + size * 0.7), seed, count, 1.65)),
  bush: [[1, 0.95, 0.7], [6, 0.85, 0.75]].map(([seed, high, wide]) => [...all(leafy(seed, high, wide).slice(1), -0.3, 0), ...all(leafy(seed + 4, high * 0.8, wide * 0.72).slice(1), 0.52, 0.15)]),
  palm: [[1, 2.9], [4, 2.6]].map((how) => palm(...how)),
  gable: turns(gable, 8, 22.5),
  block: turns(block, 8, 22.5),
  hut: turns(hut, 8, 22.5),
  flat: turns(flat, 4, 22.5),
  church: turns(church, 4, 45),
  onion: turns(onion, 2, 90),
  dome: turns(dome, 2, 90),
  factory: [[[-1.6, 0.9, 3.7], [-0.75, -1, 3.2]], [[-2.2, 0.85, 3.5]], [[-1.7, 0.9, 3.9], [-1.05, 0.95, 3.9], [1.7, -1, 3.1]], [[-1.95, 0.85, 3.3], [1.2, -1.05, 3.6]]]
    .map((chimneys, i) => all(factory(chimneys)(), 0.1, 0, i % 2 === 0 ? 0 : 0.3)),
  harbor: [0, 90, 180, 270].map((degrees) => all(harbor(), 0, 0, degrees * RAD)),
};

/* ---------- From things to pixels ---------- */

const EMPTY = 1e3;

/** What a ray meets that goes through a spot of the picture, `across` and `down` from the foot in map units. */
function look(parts, across, down, reach) {
  // The eye is toward y and above. All of the ray, from in front of the thing to behind it.
  const [ox, oy, oz] = [across, down * SIN, -down * COS];
  const [dy, dz] = [-COS, -SIN];
  let far = -reach;
  for (let step = 0; step < 90 && far < reach; step++) {
    const [y, z] = [oy + dy * far, oz + dz * far];
    let near = EMPTY;
    let found = null;
    for (const part of parts) {
      const away = part.far(ox, y, z);
      if (away < near) [near, found] = [away, part];
    }
    // Everything stands on the ground, and what is below it does not show.
    if (z < -0.02) return null;
    if (near < 0.006) return { x: ox, y, z, part: found };
    far += max(near, 0.006);
  }
  return null;
}

function draw(parts, { wide, size }) {
  const count = size * size;
  const planes = { nx: new Float32Array(count), ny: new Float32Array(count), tone: new Float32Array(count), there: new Float32Array(count), snow: new Float32Array(count), leaf: new Float32Array(count) };
  const whole = (x, y, z) => {
    let near = EMPTY;
    for (const { far } of parts) near = min(near, far(x, y, z));
    return near;
  };
  const step = wide / size / FINE;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const at = py * size + px;
      for (let i = 0; i < FINE * FINE; i++) {
        const across = (px * FINE + (i % FINE) + 0.5) * step - wide / 2;
        const down = (py * FINE + floor(i / FINE) + 0.5) * step - wide * FOOT;
        const hit = look(parts, across, down, wide * 1.2);
        if (!hit) continue;
        const { x, y, z, part } = hit;
        const e = 0.02;
        const [gx, gy, gz] = [whole(x + e, y, z) - whole(x - e, y, z), whole(x, y + e, z) - whole(x, y - e, z), whole(x, y, z + e) - whole(x, y, z - e)];
        const long = hypot(gx, gy, gz) || 1;
        const [nx, ny, nz] = [gx / long, gy / long, gz / long];
        // How much of the sky a spot sees: less in corners, below roofs and deep in the leaves.
        let open = 0;
        for (const way of [0.12, 0.3, 0.6]) open += clamp(whole(x + nx * way, y + ny * way, z + nz * way + way * 0.25) / way) / 3;
        let tone = part.tone * (part.shade ? part.shade(x, y, z) : 1) * mix(0.55, 1.08, open);
        // Rows of windows, which are dark by day
        if (part.rows && abs(nz) < 0.3 && (z * part.rows) / 1.35 % 1 > 0.35 && (z * part.rows) / 1.35 % 1 < 0.75) tone *= 0.72;
        planes.nx[at] += nx;
        planes.ny[at] += ny;
        planes.tone[at] += tone;
        planes.snow[at] += part.snow * smooth(0.25, 0.75, nz) * mix(0.5, 1, open);
        planes.leaf[at] += part.leaf;
        planes.there[at] += 1;
      }
    }
  }
  for (let i = 0; i < count; i++) {
    const hits = planes.there[i];
    if (hits === 0) continue;
    for (const name of ['nx', 'ny', 'tone', 'snow', 'leaf']) planes[name][i] /= hits;
    planes.there[i] = hits / (FINE * FINE);
  }
  // What is next to a thing gets its looks as well, or smaller sizes of the picture would mix it with nothing.
  const known = planes.there.map((share) => (share > 0 ? 1 : 0));
  for (let round = 0; round < size; round++) {
    const fresh = [];
    for (let i = 0; i < count; i++) {
      if (known[i]) continue;
      const [x, y] = [i % size, floor(i / size)];
      const near = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].flatMap(([a, b]) => (a >= 0 && b >= 0 && a < size && b < size && known[b * size + a] ? [b * size + a] : []));
      if (near.length === 0) continue;
      for (const name of ['nx', 'ny', 'tone', 'snow', 'leaf']) planes[name][i] = near.reduce((sum, k) => sum + planes[name][k], 0) / near.length;
      fresh.push(i);
    }
    if (fresh.length === 0) break;
    for (const i of fresh) known[i] = 1;
  }
  return planes;
}

const { width, height } = ATLAS;
const pixels = Buffer.alloc(width * height * 2 * 3, 128);
pixels.fill(0, width * height * 3);
const byte = (value) => clamp(Math.round(value * 255), 0, 255);
for (const [kind, list] of Object.entries(boxes)) {
  const from = performance.now();
  list.forEach((spot, i) => {
    const { nx, ny, tone, there, snow, leaf } = draw(things[kind][i], spot);
    for (let y = 0; y < spot.size; y++) {
      for (let x = 0; x < spot.size; x++) {
        const at = y * spot.size + x;
        const upper = ((spot.y + y) * width + spot.x + x) * 3;
        pixels.set([byte(nx[at] * 0.5 + 0.5), byte(ny[at] * 0.5 + 0.5), byte(tone[at] * 0.5)], upper);
        pixels.set([byte(there[at]), byte(snow[at]), byte(leaf[at])], upper + width * height * 3);
      }
    }
  });
  const cut = list.flatMap(({ x, y, size }) => {
    const seen = (px, py) => pixels[((y + py) * width + x + px + width * height) * 3] > 0;
    const [left, top, right, bottom] = (fills[kind] ?? [0, 0, 1, 1]).map((part) => part * size);
    const spots = Array.from({ length: size * size }, (_, k) => [k % size, Math.floor(k / size)]);
    return spots.some(([x, y]) => (x < left + 1 || y < top + 1 || x >= right - 1 || y >= bottom - 1) && seen(x, y)) ? ['does not fit into its box'] : [];
  });
  console.log(kind, Math.round(performance.now() - from), 'ms', ...cut);
}
const file = await sharp(pixels, { raw: { width, height: height * 2, channels: 3 } }).webp({ lossless: true, effort: 6 }).toBuffer();
writeFileSync(OUT, file);
console.log('scenery.webp', file.length);

/* ---------- A sheet with light ---------- */

const sheet = process.argv.indexOf('--sheet');
if (sheet > 0) {
  const lit = Buffer.alloc(width * height * 2 * 3);
  const sun = [-0.52, -0.52, 0.67];
  const colorsOf = (kind) => (kind.startsWith('spruce') ? [[62, 92, 66], [90, 70, 50]] : ['leafy', 'leaves', 'bush', 'palm'].includes(kind) ? [[96, 118, 62], [96, 76, 56]]
    : kind.startsWith('bare') ? [[110, 98, 80], [96, 80, 60]] : [[156, 92, 68], [208, 196, 170]]);
  for (const winter of [0, 1]) {
    for (const [kind, list] of Object.entries(boxes)) for (const spot of list) for (let y = 0; y < spot.size; y++) for (let x = 0; x < spot.size; x++) {
      const at = ((spot.y + y) * width + spot.x + x) * 3;
      const [a, b] = [pixels.subarray(at, at + 3), pixels.subarray(at + width * height * 3, at + width * height * 3 + 3)];
      const n = [a[0] / 127.5 - 1, a[1] / 127.5 - 1];
      const up = sqrt(max(1 - n[0] ** 2 - n[1] ** 2, 0));
      const light = 0.36 + 0.75 * max((n[0] * sun[0] + n[1] * sun[1] + up * sun[2]) * 0.7 + 0.3, 0) / 0.77;
      const [leaf, wall] = colorsOf(kind);
      for (let c = 0; c < 3; c++) {
        let color = mix(wall[c], leaf[c], b[2] / 255) * (a[2] / 127.5);
        color = mix(color, [228, 234, 240][c], winter * smooth(0.25, 0.6, b[1] / 255));
        lit[at + winter * width * height * 3 + c] = byte(mix([126, 136, 86][c], color * light, b[0] / 255) / 255);
      }
    }
  }
  await sharp(lit, { raw: { width, height: height * 2, channels: 3 } }).png().toFile(process.argv[sheet + 1]);
}
