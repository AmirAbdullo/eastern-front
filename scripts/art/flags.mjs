// Flags for governments that a country never had: node scripts/art/flags.mjs
//   Puts one of five plain signs on the real flag of the country and writes data/flags/<country>-<ideology>.svg, and a bolder .small.svg.
//   A government that did exist has a flag drawn by hand and is not in the table below. Run it again after changing a drawing it starts from.
// The signs belong to no party: a wreath for an elected government, a crown or the golden edge of army colors for a royal or military
// one, a star for a communist one as on the flag of Yugoslavia, and a black band at the pole for a fascist one.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const FOLDER = new URL('../../data/flags/', import.meta.url);
/** Another folder to write to, for a look before the drawings go into the game */
const OUT = process.argv[2] ? pathToFileURL(`${process.argv[2]}/`) : FOLDER;
const [GOLD, DARK, RED] = ['#f2c230', '#5a3d08', '#cc0000'];

/**
 * Country, government, sign, and where that is not the middle: `at` in parts of the length and the height, `size` next to the usual one,
 * `on` another drawing to start from, `gold` a star that would drown on red, `cover` a plain canton under it.
 * `move` says how the flag makes room for a band: by half of it, by all of it, or with narrower stripes.
 */
const derived = [
  ['uk', 'neutral', 'crown'], ['uk', 'communist', 'star'], ['uk', 'fascist', 'band', { move: 'half' }],
  ['usa', 'neutral', 'fringe'], ['usa', 'communist', 'star', { at: [0.2, 0.269], size: 0.8, cover: [0.4, 7 / 13, '#0a3161'] }], ['usa', 'fascist', 'band', { from: 'fly' }],
  ['ussr', 'fascist', 'band', { on: 'ussr-democratic' }],
  ['france', 'fascist', 'band', { move: 'squeeze' }],
  ['italy', 'communist', 'star', { on: 'italy-democratic' }],
  ['japan', 'communist', 'star', { gold: true }],
  ['poland', 'fascist', 'band'],
  ['czechoslovakia', 'neutral', 'fringe'], ['czechoslovakia', 'communist', 'star', { at: [0.17, 0.5], size: 0.8 }], ['czechoslovakia', 'fascist', 'band', { move: 'whole' }],
  ['austria', 'communist', 'star'], ['austria', 'fascist', 'band'],
  ['romania', 'fascist', 'band', { move: 'squeeze' }],
  ['bulgaria', 'democratic', 'wreath'], ['bulgaria', 'fascist', 'band'],
  ['yugoslavia', 'democratic', 'wreath'], ['yugoslavia', 'fascist', 'band'],
  ['greece', 'fascist', 'band', { on: 'greece-democratic', move: 'half' }],
  ['albania', 'fascist', 'band', { move: 'half' }],
  ['slovakia', 'neutral', 'fringe'], ['slovakia', 'communist', 'star'],
  ['belgium', 'neutral', 'crown'], ['belgium', 'communist', 'star'], ['belgium', 'fascist', 'band', { move: 'squeeze' }],
  ['netherlands', 'neutral', 'crown'], ['netherlands', 'communist', 'star'], ['netherlands', 'fascist', 'band'],
  ['luxembourg', 'neutral', 'crown'], ['luxembourg', 'communist', 'star'], ['luxembourg', 'fascist', 'band'],
  ['denmark', 'communist', 'star', { at: [14 / 37, 0.5] }], ['denmark', 'fascist', 'band', { move: 'whole' }],
  ['norway', 'communist', 'star', { at: [8 / 22, 0.5] }], ['norway', 'fascist', 'band', { move: 'whole' }],
  ['sweden', 'communist', 'star', { at: [3 / 8, 0.5] }], ['sweden', 'fascist', 'band', { move: 'whole' }],
  ['finland', 'fascist', 'band', { move: 'whole' }],
  ['estonia', 'democratic', 'wreath'], ['estonia', 'fascist', 'band'],
  ['latvia', 'democratic', 'wreath'], ['latvia', 'fascist', 'band'],
  ['lithuania', 'democratic', 'wreath'], ['lithuania', 'fascist', 'band'],
  ['switzerland', 'neutral', 'fringe'], ['switzerland', 'communist', 'star'], ['switzerland', 'fascist', 'band', { move: 'half' }],
  ['spain', 'communist', 'star', { on: 'spain-democratic' }],
  ['portugal', 'democratic', 'wreath', { at: [0.8, 0.5], size: 0.75 }], ['portugal', 'communist', 'star', { at: [0.8, 0.5], size: 0.75, gold: true }], ['portugal', 'fascist', 'band', { move: 'whole' }],
  ['turkey', 'democratic', 'wreath', { at: [0.82, 0.5], size: 0.65 }], ['turkey', 'communist', 'star', { at: [0.82, 0.5], size: 0.65, gold: true }], ['turkey', 'fascist', 'band', { move: 'whole' }],
  ['persia', 'fascist', 'band', { move: 'half' }], ['ethiopia', 'fascist', 'band'],
  ['siam', 'democratic', 'wreath'], ['siam', 'communist', 'star'], ['siam', 'fascist', 'band'],
  ['mongolia', 'fascist', 'band', { on: 'mongolia-democratic', move: 'whole' }],
  ['china', 'fascist', 'band', { move: 'whole' }],
  ['brazil', 'communist', 'star', { at: [0.13, 0.2], size: 0.55 }], ['brazil', 'fascist', 'band', { move: 'half' }],
  ['mexico', 'communist', 'star', { at: [1 / 6, 0.5], size: 0.8 }], ['mexico', 'fascist', 'band', { move: 'half' }],
];

const round = (value) => String(Math.round(value * 100) / 100).replace(/^(-?)0\./, '$1.');
const point = (x, y) => `${round(x)} ${round(y)}`;

/** Five rays, one up, in a circle around the middle. */
function starPath(radius) {
  const corners = Array.from({ length: 10 }, (_, i) => {
    const [away, angle] = [i % 2 ? radius * 0.382 : radius, (i * Math.PI) / 5];
    return point(away * Math.sin(angle), -away * Math.cos(angle));
  });
  return `M${corners.join('L')}z`;
}

/** Two branches of laurel, tied at the bottom and open at the top. Leaves stand in pairs along a ring. */
function wreathPath(radius, leaves, long, wide) {
  const parts = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < leaves; i++) {
      const along = 0.16 + (i / (leaves - 1)) * 2.35;
      const [x, y] = [side * radius * Math.sin(along), radius * Math.cos(along)];
      for (const lean of [0.5, -0.5]) {
        // The way along the ring, turned a little in or out
        const way = Math.atan2(-Math.sin(along), side * Math.cos(along)) + side * lean;
        const [dx, dy] = [Math.cos(way), Math.sin(way)];
        const [mx, my] = [x + (dx * long) / 2, y + (dy * long) / 2];
        parts.push(`M${point(x, y)}Q${point(mx - dy * wide, my + dx * wide)} ${point(x + dx * long, y + dy * long)}Q${point(mx + dy * wide, my - dx * wide)} ${point(x, y)}z`);
      }
    }
  }
  return parts.join('');
}

/** The wreath where nobody can see a leaf */
const RING = 'M-14-21A25 25 0 1 0 14-21';

const signs = {
  star: ({ gold }, small) => {
    const radius = small ? 32 : 27;
    return `<path fill="${gold ? GOLD : RED}" stroke="${gold ? DARK : GOLD}" stroke-width="${gold ? 1.5 : small ? 5 : 3.4}" d="${starPath(radius)}"/>`;
  },
  wreath: (_, small) => (small
    ? `<g fill="none" stroke-linecap="round"><path stroke="${DARK}" stroke-width="16" d="${RING}"/><path stroke="${GOLD}" stroke-width="10" d="${RING}"/></g>`
    : `<path fill="${GOLD}" stroke="${DARK}" stroke-width=".7" d="${wreathPath(23, 9, 9.5, 4)}"/><path fill="none" stroke="${GOLD}" stroke-width="1.6" d="M-6 24Q0 20 6 24M-6 28Q0 22 6 28"/>`),
  // A band, five leaves, two arches with an orb and a cross. It is the crown of no country.
  crown: (_, small) => (small
    ? `<path fill="${GOLD}" stroke="${DARK}" stroke-width="3" stroke-linejoin="round" d="M-25 22L-30-10L-14 4L0-22L14 4L30-10L25 22z"/>`
    : `<g stroke="${DARK}" stroke-width="1" stroke-linejoin="round"><path fill="#a01c28" d="M-17 10Q-26-14 0-15Q26-14 17 10z"/>` +
      `<path fill="${GOLD}" d="M-18 11Q-32-16-1.5-18V-14Q-23-12-13.5 11zM18 11Q32-16 1.5-18V-14Q23-12 13.5 11zM-2-17H2V11H-2z"/>` +
      `<path fill="${GOLD}" d="M-19 18L-21 5L-15.5 9.5L-10.5 2L-5.5 9.5L0 1L5.5 9.5L10.5 2L15.5 9.5L21 5L19 18z"/><path fill="${GOLD}" d="M-20 12H20L19 21H-19z"/>` +
      `<circle cy="-19.5" r="3.2" fill="${GOLD}"/><path fill="${GOLD}" d="M-1.2-22V-24.5H-3.7V-27H-1.2V-29.5H1.2V-27H3.7V-24.5H1.2V-22z"/></g>` +
      `<g fill="#1c4f9c"><circle cx="-11" cy="16.5" r="1.9"/><circle cx="11" cy="16.5" r="1.9"/></g><circle cy="16.5" r="2.1" fill="#a01c28"/>`),
};

/** The content of a drawing, and its size. */
function read(name) {
  const text = readFileSync(new URL(`${name}.svg`, FOLDER), 'utf8').trim();
  const [, wide, high] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(text);
  return { inside: text.slice(text.indexOf('>') + 1, text.lastIndexOf('</svg>')), wide: Number(wide), high: Number(high) };
}

function draw([country, ideology, sign, options = {}], small) {
  const { on = country, at = [0.5, 0.5], size = 1, from = 'pole', cover, move } = options;
  const { inside, wide, high } = read(small && existsSync(new URL(`${on}.small.svg`, FOLDER)) ? `${on}.small` : on);
  let [extra, under] = ['', inside];
  if (sign === 'band') {
    // The white line keeps it apart from flags that begin with black.
    const [broad, line] = [high * 0.3, high * (small ? 0.07 : 0.04)];
    const [band, edge] = from === 'pole' ? [0, broad] : [wide - broad, wide - broad - line];
    const room = broad + line;
    const way = { half: `translate(${round(room / 2)})`, whole: `translate(${round(room)})`, squeeze: `translate(${round(room)}) scale(${round((wide - room) / wide)} 1)` }[move];
    if (way) under = `<g transform="${way}">${inside}</g>`;
    extra = `<g shape-rendering="crispEdges"><path fill="#111" d="M${round(band)} 0h${round(broad)}v${high}h${round(-broad)}z"/><path fill="#fff" d="M${round(edge)} 0h${round(line)}v${high}h${round(-line)}z"/></g>`;
  } else if (sign === 'fringe') {
    const edge = high * (small ? 0.1 : 0.065);
    extra = `<path fill="none" stroke="${GOLD}" stroke-width="${round(edge)}" d="M${round(edge / 2)} ${round(edge / 2)}h${round(wide - edge)}v${round(high - edge)}h${round(edge - wide)}z"/>` +
      (small ? '' : `<path fill="none" stroke="#a87a12" stroke-width="${round(edge * 0.85)}" stroke-dasharray="${round(high / 180)} ${round(high / 90)}" d="M${round(edge / 2)} ${round(edge / 2)}h${round(wide - edge)}v${round(high - edge)}h${round(edge - wide)}z"/>`);
  } else {
    extra = (cover ? `<path fill="${cover[2]}" d="M0 0h${round(wide * cover[0])}v${round(high * cover[1])}H0z"/>` : '') +
      `<g transform="translate(${point(wide * at[0], high * at[1])}) scale(${Number(((high * size) / 100).toFixed(4))})">${signs[sign](options, small)}</g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}" height="${high}" viewBox="0 0 ${wide} ${high}">${under}${extra}</svg>\n`;
}

for (const row of derived) {
  const [country, ideology, sign, { on = country } = {}] = row;
  if (!existsSync(new URL(`${on}.svg`, FOLDER))) { console.log(`no ${on}.svg yet`); continue; }
  const name = `${country}-${ideology}`;
  writeFileSync(new URL(`${name}.svg`, OUT), draw(row, false));
  writeFileSync(new URL(`${name}.small.svg`, OUT), draw(row, true));
  console.log(`${name}: ${sign}`);
}
