import { unitLook } from '../../../data/look';
import type { Medal } from './medals';

/*
 * Medals of our own: a ribbon in colors that no country used that way, and a pendant with what it was given for.
 * Pendants are rounds, hexes, shields and eight-pointed stars. There is no cross and no five-pointed star among them.
 */

const NS = 'http://www.w3.org/2000/svg';
type Form = 'star' | 'round' | 'hex' | 'shield';
type Metal = 'gold' | 'silver' | 'bronze';

interface Design {
  readonly form: Form;
  readonly metal: Metal;
  /** Colors of the stripes of its ribbon, from the edge to the middle. */
  readonly ribbon: readonly [string, string, string];
  /** What is on it, as filled paths in a box of 40 x 40. */
  readonly emblem: string;
}

/** The picture of a unit, which is 32 x 20, in the middle of the box */
const unit = (type: string): string => `T:${unitLook[type]!.symbol}`;

const DESIGNS: Readonly<Record<Medal, Design>> = {
  flawless: { form: 'star', metal: 'gold', ribbon: ['#2f6f73', '#f0e6cd', '#2f6f73'], emblem: 'M20 8C13 8 8.5 11 8.5 11V21C8.5 28 14 32 20 34C26 32 31.5 28 31.5 21V11C31.5 11 27 8 20 8ZM18.3 27L12.6 21.2L15 18.8L18.3 22.1L25.4 15L27.8 17.4Z' },
  outnumbered: { form: 'hex', metal: 'gold', ribbon: ['#7a2f4e', '#e0b04a', '#7a2f4e'], emblem: 'M20 6L25 14H15ZM9 20L13 27H5ZM17 20L21 27H13ZM25 20L29 27H21ZM33 20L37 27H29ZM18.6 14H21.4V18H18.6ZM6 29H34V31.6H6Z' },
  quick: { form: 'round', metal: 'gold', ribbon: ['#c8692c', '#f0e6cd', '#3c4a63'], emblem: 'M23.5 5L10 22.5H18.5L16 35L30.5 16.5H21.5Z' },
  heldLine: { form: 'shield', metal: 'silver', ribbon: ['#3f5a36', '#d8c48a', '#3f5a36'], emblem: 'M7 12H19V17H7ZM21 12H33V17H21ZM7 25H19V30H7ZM21 25H33V30H21ZM7 18.5H12.5V23.5H7ZM14.5 18.5H26V23.5H14.5ZM28 18.5H33V23.5H28Z' },
  tankHunters: { form: 'hex', metal: 'silver', ribbon: ['#4a4f55', '#d98b3a', '#4a4f55'], emblem: unit('tank') },
  allFlags: { form: 'round', metal: 'silver', ribbon: ['#2c5a86', '#efe6cf', '#b8432f'], emblem: 'M11 6H13.4V34H11ZM14.4 7.5C20 4.5 24 11 31 8V20C24 23 20 16.5 14.4 19.5Z' },
  fromAbove: { form: 'star', metal: 'silver', ribbon: ['#6fa3bf', '#f0e6cd', '#2c4f6b'], emblem: unit('air') },
  heavyGuns: { form: 'round', metal: 'bronze', ribbon: ['#8a2f24', '#2f2b26', '#d8b04a'], emblem: unit('artillery') },
  oneUnit: { form: 'star', metal: 'gold', ribbon: ['#50356b', '#e2c27c', '#50356b'], emblem: 'M20 6L22.6 14.6L31 11.6L25.8 18.8L33 24L24.2 24L24.4 33L20 25.4L15.6 33L15.8 24L7 24L14.2 18.8L9 11.6L17.4 14.6Z' },
  service: { form: 'round', metal: 'bronze', ribbon: ['#6b6a3a', '#e6d9b2', '#6b6a3a'], emblem: 'M9 29H31V31.6H9ZM12 26L20 9L28 26H23.6L20 18.4L16.4 26Z' },
  dearly: { form: 'shield', metal: 'bronze', ribbon: ['#3a3f44', '#9b8b74', '#8a2f24'], emblem: 'M20 6L31 10V20C31 27 26 31.6 20 34.6L18 27L23 21L16.6 17L20 6ZM17 7L14 17.6L19.6 21.4L15.4 27.6L16.8 33C12 30 9 25.6 9 20V10Z' },
};

const METALS: Readonly<Record<Metal, readonly [string, string, string, string]>> = {
  gold: ['#fff0b8', '#dcae4c', '#8a6322', '#4d3410'],
  silver: ['#ffffff', '#c3c7c6', '#777f80', '#383f41'],
  bronze: ['#f4c79a', '#b9794a', '#6f4022', '#3b1f0e'],
};

const node = (tag: string, attributes: Readonly<Record<string, string | number>>, ...children: Node[]): SVGElement => {
  const made = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, String(value));
  made.append(...children);
  return made;
};

const ring = (points: number, far: (i: number) => number, turn = 0): string =>
  `M${Array.from({ length: points }, (_, i) => {
    const angle = (i / points) * Math.PI * 2 - Math.PI / 2 + turn;
    return `${(60 + Math.cos(angle) * far(i)).toFixed(1)} ${(118 + Math.sin(angle) * far(i)).toFixed(1)}`;
  }).join('L')}Z`;

const SHAPES: Readonly<Record<Form, string>> = {
  star: ring(16, (i) => (i % 2 ? 31 : 45)),
  hex: ring(6, () => 41),
  round: 'M60 79A39 39 0 0 1 60 157A39 39 0 0 1 60 79Z',
  shield: 'M60 78C73 84 84 85 96 84C98 116 90 141 60 159C30 141 22 116 24 84C36 85 47 84 60 78Z',
};

let serial = 0;

/** The medal as a picture. Its name has to stand next to it. */
export function medalPicture(medal: Medal): SVGSVGElement {
  const { form, metal, ribbon, emblem } = DESIGNS[medal];
  const [bright, body, shade, dark] = METALS[metal];
  const id = `medal-${++serial}`;
  const stops = (colors: readonly (readonly [number, string])[]) => colors.map(([offset, color]) => node('stop', { offset, 'stop-color': color }));
  const stripe = (x: number, wide: number, color: string) => node('rect', { x, y: 0, width: wide, height: 74, fill: color });
  const [edge, band, middle] = ribbon;
  const isUnit = emblem.startsWith('T:');
  const picture = (color: string, shift: number) => node('path', {
    d: isUnit ? emblem.slice(2) : emblem, fill: color, 'fill-rule': isUnit ? 'nonzero' : 'evenodd',
    transform: isUnit ? `translate(${41 + shift} ${106 + shift}) scale(1.19)` : `translate(${60 - 22.4 + shift} ${118 - 22.4 + shift}) scale(1.12)`,
  });
  const svg = node('svg', { viewBox: '0 0 120 168', class: 'medal-picture', 'aria-hidden': 'true' },
    node('defs', {},
      node('linearGradient', { id: `${id}-m`, x1: 0.1, y1: 0, x2: 0.8, y2: 1 }, ...stops([[0, bright], [0.42, body], [1, shade]])),
      node('linearGradient', { id: `${id}-i`, x1: 0.9, y1: 1, x2: 0.2, y2: 0 }, ...stops([[0, bright], [0.5, body], [1, shade]])),
      node('linearGradient', { id: `${id}-r`, x1: 0, y1: 0, x2: 1, y2: 0 }, ...stops([[0, 'rgba(0,0,0,0.38)'], [0.24, 'rgba(255,255,255,0.14)'], [0.6, 'rgba(255,255,255,0)'], [1, 'rgba(0,0,0,0.42)']])),
      node('clipPath', { id: `${id}-c` }, node('path', { d: 'M34 6H86V52L60 72L34 52Z' })),
    ),
    // The ribbon, with a bar above it
    node('g', { 'clip-path': `url(#${id}-c)` },
      stripe(34, 52, edge), stripe(41, 38, band), stripe(49, 22, middle), stripe(57.5, 5, band),
      node('rect', { x: 34, y: 0, width: 52, height: 74, fill: `url(#${id}-r)` }),
      node('path', { d: 'M34 52L60 72L86 52V46L60 66L34 46Z', fill: 'rgba(0,0,0,0.26)' })),
    node('path', { d: 'M31 3H89V11H31Z', fill: `url(#${id}-m)`, stroke: dark, 'stroke-width': 1.4 }),
    node('circle', { cx: 60, cy: 73, r: 6.4, fill: 'none', stroke: dark, 'stroke-width': 5 }),
    node('circle', { cx: 60, cy: 73, r: 6.4, fill: 'none', stroke: body, 'stroke-width': 2.8 }),
    // The pendant
    node('path', { d: SHAPES[form], fill: `url(#${id}-m)`, stroke: dark, 'stroke-width': 2, 'stroke-linejoin': 'round' }),
    ...(form === 'star'
      ? [node('path', { d: ring(16, (i) => (i % 2 ? 0 : 44)), stroke: shade, 'stroke-width': 0.9, fill: 'none', opacity: 0.55 }), node('circle', { cx: 60, cy: 118, r: 27, fill: `url(#${id}-i)`, stroke: dark, 'stroke-width': 1.3 })]
      : [node('path', { d: SHAPES[form], fill: `url(#${id}-i)`, stroke: shade, 'stroke-width': 1.2, transform: 'translate(60 118) scale(0.83) translate(-60 -118)' })]),
    node('g', form === 'star' ? { transform: 'translate(60 118) scale(0.84) translate(-60 -118)' } : {}, picture(bright, 0.9), picture(dark, 0)),
  );
  return svg as SVGSVGElement;
}
