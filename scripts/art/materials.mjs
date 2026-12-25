/**
 * Makes the materials of the interface: grain for iron, brass and paper, the riveted frame and the paper sheet.
 * Run `node scripts/art/materials.mjs` after a change; the files in src/art are committed.
 */
import { writeFileSync } from 'node:fs';
import { png16 } from './png.mjs';

const OUT = new URL('../../src/art/', import.meta.url);
const save = (name, data) => {
  writeFileSync(new URL(name, OUT), data);
  console.log(name, data.length);
};

/** The same numbers every time, so that the files only change when this script does. */
function randomFrom(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Soft noise from -1 to 1 that repeats without a seam. */
function noise(random, width, height, cellX, cellY) {
  const [columns, rows] = [width / cellX, height / cellY];
  const grid = Array.from({ length: columns * rows }, () => random() * 2 - 1);
  const ease = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const [gx, gy] = [Math.floor(x / cellX), Math.floor(y / cellY)];
    const [fx, fy] = [ease(x / cellX - gx), ease(y / cellY - gy)];
    const at = (i, j) => grid[((gy + j) % rows) * columns + ((gx + i) % columns)];
    return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
  };
}

/** Eight steps of shade and eight of light, as see-through colors that go over any metal. */
const shades = (dark, light, most) => Array.from({ length: 16 }, (_, i) => {
  const level = (i - 7.5) / 7.5;
  return [...(level < 0 ? dark : light), Math.round(Math.abs(level) * most)];
});
/** A level from -1 to 1 as one of the 16 colors. A little chance hides the steps. */
const step = (random, level) => Math.min(Math.max(Math.round((level + 1) * 7.5 + random() - 0.5), 0), 15);

/* ---------- Iron: cast and painted, with fine pores and a few scratches ---------- */
{
  const [size, random] = [256, randomFrom(1941)];
  const pores = Float32Array.from({ length: size * size }, () => random() * 2 - 1);
  const soft = noise(random, size, size, 4, 4);
  const wide = noise(random, size, size, 64, 64);
  const scratch = new Float32Array(size * size);
  for (let i = 0; i < 26; i++) {
    const [x, y, long, tilt, depth] = [random() * size, random() * size, 14 + random() * 60, (random() - 0.5) * 0.5, 0.25 + random() * 0.4];
    for (let s = 0; s < long; s += 0.5) {
      const at = (Math.round(y + s * tilt + size) % size) * size + (Math.round(x + s) % size);
      scratch[at] = Math.max(scratch[at], depth * Math.sin((s / long) * Math.PI));
    }
  }
  save('iron.png', png16(size, size, shades([0, 0, 0], [222, 235, 228], 40), (x, y) =>
    step(random, pores[y * size + x] * 0.34 + soft(x, y) * 0.3 + wide(x, y) * 0.24 + scratch[y * size + x])));
}

/* ---------- Brass: brushed from left to right ---------- */
{
  const [width, height, random] = [256, 128, randomFrom(1936)];
  const strokes = [noise(random, width, height, 128, 1), noise(random, width, height, 32, 1), noise(random, width, height, 8, 1)];
  save('brass.png', png16(width, height, shades([58, 38, 8], [255, 246, 214], 26), (x, y) =>
    step(random, strokes[0](x, y) * 0.4 + strokes[1](x, y) * 0.35 + strokes[2](x, y) * 0.25)));
}

/* ---------- Paper: cloudy pulp with short fibers ---------- */
{
  const [size, random] = [256, randomFrom(1939)];
  const clouds = [noise(random, size, size, 64, 64), noise(random, size, size, 32, 32), noise(random, size, size, 8, 8)];
  const fibers = new Float32Array(size * size);
  for (let i = 0; i < 260; i++) {
    let [x, y, way] = [random() * size, random() * size, random() * Math.PI * 2];
    const depth = random() < 0.6 ? -0.55 : 0.5;
    for (let s = 5 + random() * 12; s > 0; s--) {
      fibers[(Math.floor(y + size) % size) * size + (Math.floor(x + size) % size)] = depth;
      [x, y, way] = [x + Math.cos(way), y + Math.sin(way), way + (random() - 0.5) * 0.5];
    }
  }
  save('paper.png', png16(size, size, shades([120, 88, 40], [255, 252, 240], 58), (x, y) =>
    step(random, clouds[0](x, y) * 0.2 + clouds[1](x, y) * 0.16 + clouds[2](x, y) * 0.12 + (random() - 0.5) * 0.3 + fibers[y * size + x] * 0.5)));
}

/* ---------- The frame of dialogs: an iron band with a brass line that steps around a riveted corner plate ---------- */
{
  const [size, band, cut] = [120, 12, 9];
  /** Every corner is the first one, turned over. */
  const corners = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sy]) =>
    `<use href="#corner" transform="matrix(${sx} 0 0 ${sy} ${sx < 0 ? size : 0} ${sy < 0 ? size : 0})"/>`).join('');
  const outline = (inset, corner) => {
    const [a, b, c, d] = [inset, inset + corner, size - inset - corner, size - inset];
    return `M${b} ${a}H${c}L${d} ${b}V${c}L${c} ${d}H${b}L${a} ${c}V${b}Z`;
  };
  const inside = `M${band} ${band}H${size - band}V${size - band}H${band}Z`;
  save('frame.svg', `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
<defs>
<linearGradient id="iron" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#46504c"/><stop offset=".12" stop-color="#303735"/><stop offset=".9" stop-color="#1f2423"/><stop offset="1" stop-color="#141817"/></linearGradient>
<linearGradient id="brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e2c27c"/><stop offset=".5" stop-color="#a8843f"/><stop offset="1" stop-color="#6d5425"/></linearGradient>
<radialGradient id="rivet" cx=".36" cy=".3" r=".75"><stop offset="0" stop-color="#f3dfae"/><stop offset=".45" stop-color="#b8924a"/><stop offset="1" stop-color="#4a3714"/></radialGradient>
<g id="corner"><path d="M${cut} 0H33V21H21V33H0V${cut}Z" fill="#2b3230"/><path d="M${cut + 0.5} .5H33M.5 33V${cut + 0.5}L${cut + 0.5} .5" fill="none" stroke="#5f6a65"/><path d="M34 13.2H28.5V22.5H22.5V28.5H13.2V34" fill="none" stroke="#0b0d0c" stroke-width="3.4"/><path d="M34 12.7H28V22H22V28H12.7V34" fill="none" stroke="url(#brass)" stroke-width="1.4"/><circle cx="15.4" cy="16" r="4.6" fill="#0b0d0c" opacity=".6"/><circle cx="15" cy="15" r="4.2" fill="url(#rivet)"/></g>
</defs>
<path fill-rule="evenodd" d="${outline(0, cut)}${inside}" fill="url(#iron)"/>
<path d="${outline(0.5, cut)}" fill="none" stroke="#070908"/>
<path d="M${cut} 1.5H${size - cut}" stroke="#75817b" opacity=".7"/>
<path d="M34 13.2H${size - 34}M34 ${size - 13.2}H${size - 34}M13.2 34V${size - 34}M${size - 13.2} 34V${size - 34}" stroke="#0b0d0c" stroke-width="3.4"/>
<path d="M34 12.7H${size - 34}M34 ${size - 12.7}H${size - 34}M12.7 34V${size - 34}M${size - 12.7} 34V${size - 34}" stroke="#a8843f" stroke-width="1.4"/>
${corners}
</svg>
`);
}

/* ---------- A sheet of paper: the cut is never quite straight ---------- */
{
  const [size, edge, random] = [160, 12, randomFrom(1944)];
  /** Offsets along an edge. They are zero where the slices meet, so that the middle part can repeat. */
  const rough = (most) => Array.from({ length: 33 }, (_, i) => ([0, 4, 28, 32].includes(i) ? 0 : (random() - 0.4) * most));
  const along = (i) => edge / 2 + (i / 32) * (size - edge);
  const n = (value) => Number(value.toFixed(2));
  const [top, right, bottom, left] = [rough(0.9), rough(0.9), rough(2.6), rough(0.9)];
  const near = 2.6;
  const points = [
    ...top.map((o, i) => [along(i), near + o]), ...right.map((o, i) => [size - near - o, along(i)]),
    ...bottom.map((o, i) => [size - along(i), size - near - o]), ...left.map((o, i) => [near + o, size - along(i)]),
  ];
  const line = `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`;
  save('sheet.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
<path d="${line}" fill="#241d10" opacity=".5" transform="translate(0 1.6)"/>
<path d="${line}" fill="#e6dbc0"/>
<path d="${line}" fill="none" stroke="#fffaf0" stroke-opacity=".55" stroke-width=".8"/>
</svg>
`);
}
