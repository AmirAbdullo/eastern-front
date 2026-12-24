import type { ShipDesign } from '../../../data/equipment';
import { both, box, place, slab, tube, type Flat, type Mesh, type Paint, type Vec } from './mesh';
import { BLACK, burn, plain, STEEL, tint, type Model } from './model';

const DECK = plain('#a58a62');
const RED = plain('#7c4038');

/** An outline like a leaf, blunt at the stern, for the line where the ship meets the water and for its deck. */
const leaf = (length: number, width: number, bow: number): Flat[] => {
  const half: Flat[] = [[length / 2 + bow, 0], [length * 0.32, width * 0.3], [length * 0.12, width * 0.5], [-length * 0.36, width * 0.46], [-length / 2, width * 0.26]];
  return [...half, ...half.slice(1).toReversed().map(([x, y]): Flat => [x, -y])];
};

function hull(length: number, width: number, high: number, paint: Paint): Mesh {
  return [
    ...slab(leaf(length - 0.5, width * 0.86, 0), -0.04, 0.12, RED),
    ...slab(leaf(length - 0.45, width * 0.88, 0), 0.12, high, paint, leaf(length, width, 0.3)),
    ...slab(leaf(length - 0.35, width * 0.84, 0.2), high, high + 0.05, DECK),
  ];
}

const turret = (x: number, z: number, back: boolean, paint: Paint, scale = 1): Mesh => {
  const s = back ? -1 : 1;
  return [
    ...box([x, 0, z], [0.78 * scale, 0.66 * scale, 0.32 * scale], paint, { top: [0.72, 0.85] }),
    ...both((side) => tube([x + s * 0.3 * scale, side * 0.14 * scale, z + 0.18 * scale], [x + s * 1.15 * scale, side * 0.14 * scale, z + 0.26 * scale], 0.055 * scale, STEEL, 0.05 * scale, 6)),
  ];
};

const funnel = (x: number, z: number, high: number, paint: Paint, lean = -0.12): Mesh => [
  ...tube([x, 0, z], [x + lean, 0, z + high], 0.27, paint, 0.24, 10), ...tube([x + lean, 0, z + high], [x + lean, 0, z + high + 0.12], 0.25, BLACK, 0.24, 10),
];
const mast = (x: number, z: number, high: number): Mesh => [
  ...tube([x, 0, z], [x, 0, z + high], 0.045, STEEL, 0.03, 5), ...tube([x, -0.35, z + high * 0.7], [x, 0.35, z + high * 0.7], 0.03, STEEL, 0.03, 4),
];

/** What stands on the deck of a warship, from the bow to the stern. */
const designs: Record<ShipDesign, (paint: Paint) => Mesh> = {
  tall: (paint) => [
    ...turret(2.9, 0.85, false, paint), ...turret(1.95, 1.05, false, paint), ...turret(-3, 0.8, true, paint),
    ...box([0.75, 0, 0.8], [1.3, 1, 0.65], paint), ...box([0.85, 0, 1.45], [0.75, 0.75, 0.75], paint, { top: [0.8, 0.8] }), ...mast(0.55, 2.2, 1),
    ...funnel(-0.45, 0.8, 1.25, paint), ...box([-1.5, 0, 0.8], [0.9, 0.85, 0.55], paint), ...mast(-1.7, 1.35, 0.9),
  ],
  long: (paint) => [
    ...turret(3, 0.85, false, paint), ...turret(-1.85, 1, true, paint), ...turret(-3.05, 0.8, true, paint),
    ...box([1.4, 0, 0.8], [1.1, 0.95, 0.55], paint), ...box([1.5, 0, 1.35], [0.6, 0.65, 0.55], paint), ...mast(1.2, 1.9, 1.1),
    ...funnel(0.45, 0.8, 1.15, paint), ...funnel(-0.75, 0.8, 1.05, paint),
  ],
  twin: (paint) => [
    ...turret(3, 0.85, false, paint, 0.9), ...turret(2.1, 1.05, false, paint, 0.9), ...turret(-3, 0.8, true, paint, 0.9),
    ...box([1, 0, 0.8], [1.2, 1.05, 0.6], paint), ...box([1.05, 0, 1.4], [0.7, 0.7, 0.45], paint), ...mast(0.75, 1.85, 1.3),
    ...box([-0.6, 0, 0.8], [2.1, 0.8, 0.35], paint), ...funnel(0.1, 1.1, 1.05, paint, -0.05), ...funnel(-1.05, 1.1, 1.05, paint, -0.05), ...mast(-1.75, 1.1, 0.9),
  ],
  // One high tower of platforms
  pagoda: (paint) => [
    ...turret(3, 0.85, false, paint), ...turret(2.1, 1.08, false, paint), ...turret(-3, 0.8, true, paint), ...turret(-2.15, 1.02, true, paint),
    ...box([0.95, 0, 0.8], [1.1, 1.05, 0.5], paint),
    ...[1.3, 1.72, 2.14, 2.5].flatMap((z, i) => [...box([1, 0, z], [0.5 - i * 0.05, 0.5 - i * 0.05, 0.42], tint(paint, -0.18)), ...box([1, 0, z + 0.3], [0.82 - i * 0.1, 0.86 - i * 0.12, 0.1], paint)]),
    ...funnel(-0.2, 0.8, 1.3, paint, -0.45), ...mast(-1.2, 0.8, 1.6),
  ],
};

/** The freighter that carries an army, with its cargo under cloth. */
export function freighter(paint: Paint): Mesh {
  const cloth = plain('#7c7a52');
  return [
    ...hull(8, 2, 0.75, paint),
    ...box([3.4, 0, 0.75], [0.8, 1, 0.3], paint),
    ...box([-0.4, 0, 0.8], [1.5, 1.4, 0.55], plain('#d8d3c2')), ...box([-0.2, 0, 1.35], [0.8, 1.2, 0.45], plain('#d8d3c2')), ...funnel(-0.75, 1.35, 0.85, RED, -0.05),
    ...[2.35, 1.25, -1.9, -2.9].flatMap((x, i) => box([x, 0, 0.8], [0.85, 1, 0.34], i % 2 ? cloth : tint(cloth, -0.15), { top: [0.8, 0.8] })),
    ...[1.8, -2.4].flatMap((x) => [...tube([x, 0, 0.8], [x, 0, 2.5], 0.07, plain('#b99a5a'), 0.05, 6), ...both((s) => tube([x, 0, 1], [x + 0.7 * s, s * 0.3, 2.1], 0.035, plain('#b99a5a'), 0.03, 4))]),
  ];
}

/** Drawn far smaller than it is. */
const SHIP = 0.86;

export function shipModel(design: ShipDesign, paint: Paint): Model {
  const escort = [...hull(8.4, 1.75, 0.8, paint), ...designs[design](paint)];
  const convoy: Mesh = [...place(freighter(tint(paint, -0.22)), { to: [-0.7, 1.35, 0], scale: SHIP }), ...place(escort, { to: [0.8, -1.25, 0], scale: SHIP * 0.82 })];
  return { poses: [convoy], wreck: burn(place(escort, { roll: 20, pitch: 12, to: [0, 0, -0.4] })), muzzles: [[3.9, -1.25, 0.95] as Vec] };
}

/** The warship alone, for pictures. */
export const warship = (design: ShipDesign, paint: Paint): Mesh => [...hull(8.4, 1.75, 0.8, paint), ...designs[design](paint)];
