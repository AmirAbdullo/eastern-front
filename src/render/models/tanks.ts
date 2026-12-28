import type { TankDesign } from '../../../data/equipment';
import type { SignLayer } from '../../../data/look';
import { ball, both, box, place, profile, slab, tube, wheel, type Flat, type Mesh, type Paint, type Vec } from './mesh';
import { BLACK, burn, LEATHER, movePoint, STEEL, tint, TRACK, type Model } from './model';
import { sign } from './signs';

interface Tank {
  readonly hull: Mesh;
  /** Around its own axis. */
  readonly turret: Mesh;
  readonly at: Vec;
  readonly muzzle: Vec;
  /** Where a sign has room on both sides, as [forward, up], and half its width. */
  readonly room?: { readonly on: 'hull' | 'turret'; readonly spot: Vec };
}

/** The two sides of a flat shape mirrored around the middle line. */
const mirror = (half: readonly Flat[]): Flat[] => [...half, ...half.toReversed().map(([x, y]): Flat => [x, -y])];

/** Tracks on both sides with their wheels: an outline seen from the side, and the wheels as [forward, up, radius]. */
const tracks = (outline: readonly Flat[], y: number, width: number, wheels: readonly Vec[], hub: Paint): Mesh => both((s) => [
  ...profile(outline, s * y, width, TRACK),
  ...wheels.flatMap(([x, z, r]) => wheel(x, s * (y + 0.05), z, r, width, TRACK, hub, r > 0.3 ? 10 : 7)),
]);

const even = (from: number, to: number, count: number, z: number, r: number): Vec[] =>
  Array.from({ length: count }, (_, i) => [from + ((to - from) * i) / (count - 1), z, r]);

const designs: Record<TankDesign, (paint: Paint) => Tank> = {
  /** Low, with slopes on every side, five large wheels and the turret far forward. */
  t34(paint) {
    const light = tint(paint, 0.16);
    return {
      hull: [
        ...tracks([[-2.95, 0.62], [-2.45, 0.05], [2.3, 0.05], [2.95, 0.58], [2.75, 0.95], [-2.7, 0.98]], 1.25, 0.5, even(-2, 2, 5, 0.47, 0.43), light),
        ...profile([[2.7, 0.42], [2.98, 0.95], [-2.98, 0.95], [-2.55, 0.42]], 0, 2, paint),
        ...slab(mirror([[2.98, -1.5], [-2.98, -1.5]]), 0.95, 1.62, paint, mirror([[1.5, -1], [-2.05, -1]])),
        ...both((s) => tube([-2.35, s * 1.36, 1.24], [-1.05, s * 1.36, 1.24], 0.2, light)),
        ...box([-1.6, 0, 1.62], [0.8, 1.4, 0.07], light),
        ...box([1.95, -0.45, 1.38], [0.5, 0.55, 0.1], light),
        ...ball([2.25, 0.5, 1.3], [0.2, 0.2, 0.2], light),
      ],
      turret: [
        ...slab(mirror([[1.25, -0.42], [0.55, -1.02], [-0.9, -0.85], [-1.25, -0.42]]), 0, 0.72, paint, mirror([[0.85, -0.34], [0.35, -0.7], [-0.75, -0.62], [-1, -0.36]])),
        ...box([1.1, 0, 0.14], [0.55, 0.6, 0.44], light),
        ...tube([1.2, 0, 0.37], [3.3, 0, 0.37], 0.12, light, 0.1),
        ...tube([-0.3, 0, 0.72], [-0.3, 0, 0.8], 0.46, light, 0.42, 10),
      ],
      at: [0.6, 0, 1.62],
      muzzle: [3.35, 0, 0.37],
      room: { on: 'turret', spot: [-0.2, 0.35, 0.33] },
    };
  },
  /** Upright plates, eight small wheels, a square turret with a bin behind it and a long gun with a brake. */
  panzer4(paint) {
    const light = tint(paint, 0.16);
    const dark = tint(paint, -0.14);
    return {
      hull: [
        ...tracks([[-2.9, 0.6], [-2.5, 0.05], [2.2, 0.05], [2.85, 0.5], [2.75, 0.95], [-2.7, 0.95]], 1.24, 0.42,
          [...even(-2.05, 1.85, 8, 0.29, 0.25), [2.5, 0.62, 0.32], [-2.5, 0.58, 0.28], ...even(-1.5, 1.3, 4, 0.86, 0.12)], light),
        ...profile([[2.45, 0.42], [2.8, 0.85], [2.15, 1.12], [-2.75, 1.12], [-2.8, 0.55]], 0, 2, paint),
        ...box([-0.1, 0, 0.98], [5.6, 2.9, 0.07], dark),
        ...box([0.15, 0, 1.05], [3.1, 2.8, 0.62], paint),
        ...box([-2, 0, 1.05], [1.3, 2.4, 0.52], paint, { top: [0.92, 0.92] }),
        ...box([-2, 0, 1.57], [0.8, 1.7, 0.06], dark),
        ...box([1.72, -0.65, 1.28], [0.08, 0.6, 0.2], BLACK),
        ...ball([1.72, 0.75, 1.36], [0.17, 0.17, 0.17], dark),
        ...box([2.5, 0.2, 0.98], [0.5, 1.2, 0.14], dark),
        ...both((s) => box([-1.4, s * 1.52, 1.05], [1.2, 0.18, 0.32], dark)),
      ],
      turret: [
        ...slab(mirror([[1.05, -0.72], [0.2, -1.08], [-1, -0.92]]), 0, 0.68, paint, mirror([[0.85, -0.66], [0.15, -0.92], [-0.95, -0.8]])),
        ...box([-1.3, 0, 0.1], [0.5, 1.5, 0.46], dark),
        ...box([1.05, 0, 0.12], [0.34, 0.75, 0.46], light),
        ...tube([1.2, 0, 0.36], [3.15, 0, 0.36], 0.1, light, 0.085),
        ...tube([3.1, 0, 0.36], [3.42, 0, 0.36], 0.16, dark, 0.16),
        ...tube([-0.6, 0, 0.68], [-0.6, 0, 0.98], 0.36, light, 0.34, 10),
      ],
      at: [0.25, 0, 1.67],
      muzzle: [3.45, 0, 0.36],
      // The order of October 1939 wanted it here and not on the turret.
      room: { on: 'hull', spot: [0.6, 1.36, 0.3] },
    };
  },
  /** Tall and rounded, with three pairs of bogies and a cast turret. */
  sherman(paint) {
    const light = tint(paint, 0.16);
    const dark = tint(paint, -0.16);
    return {
      hull: [
        ...tracks([[-2.75, 0.72], [-2.2, 0.05], [2, 0.05], [2.75, 0.68], [2.45, 1.05], [-2.6, 1.05]], 1.15, 0.48,
          [-1.75, 0, 1.6].flatMap((x): Vec[] => [[x - 0.36, 0.3, 0.27], [x + 0.36, 0.3, 0.27], [x, 0.74, 0.12]]), light),
        ...tube([2.35, -0.95, 0.85], [2.35, 0.95, 0.85], 0.42, dark, 0.42, 10),
        ...slab(mirror([[2.55, -1.15], [2.2, -1.36], [-2.6, -1.36], [-2.75, -1.1]]), 1, 1.95, paint, mirror([[1.35, -0.95], [1.1, -1.24], [-2.4, -1.24], [-2.6, -1]])),
        ...both((s) => box([1.45, s * 0.6, 1.82], [0.55, 0.55, 0.2], light)),
        ...box([-1.75, 0, 1.95], [1.1, 1.8, 0.05], dark),
        ...box([-2.75, 0, 1.3], [0.3, 1.8, 0.35], LEATHER),
      ],
      turret: [
        ...body2(paint),
        ...box([1, 0, 0.1], [0.42, 1, 0.52], light),
        ...tube([1.1, 0, 0.38], [2.85, 0, 0.38], 0.12, light, 0.1),
        ...tube([-0.35, 0.35, 0.8], [-0.35, 0.35, 0.92], 0.36, light, 0.34, 10),
        ...tube([-0.75, 0.35, 1.12], [0.45, 0.35, 1.2], 0.055, BLACK),
        ...tube([-0.35, 0.35, 0.9], [-0.35, 0.35, 1.14], 0.05, BLACK),
      ],
      at: [0.35, 0, 1.95],
      muzzle: [2.9, 0, 0.38],
      room: { on: 'hull', spot: [-0.3, 1.47, 0.4] },
    };
  },
  /** Long, with tracks that run all the way around the hull. */
  churchill(paint) {
    const light = tint(paint, 0.16);
    const dark = tint(paint, -0.2);
    return {
      hull: [
        ...tracks([[-3.4, 0.75], [-2.85, 0.05], [2.7, 0.05], [3.5, 0.75], [3.4, 1.3], [2.9, 1.55], [-2.9, 1.55], [-3.35, 1.25]], 1.22, 0.5,
          [...even(-2.6, 2.4, 10, 0.24, 0.19), [3.02, 0.95, 0.34], [-2.95, 0.92, 0.34]], light),
        ...both((s) => box([-0.1, s * 1.48, 0.62], [5.2, 0.1, 0.72], paint)),
        ...both((s) => box([0.1, s * 1.55, 0.72], [0.7, 0.06, 0.5], dark)),
        ...both((s) => box([-0.2, s * 1.22, 1.55], [5.4, 0.56, 0.08], dark)),
        ...profile([[2.75, 0.35], [3.1, 0.8], [2.5, 1.05], [2.45, 1.68], [-2.95, 1.68], [-3.05, 0.5]], 0, 1.96, paint),
        ...box([2.46, -0.4, 1.28], [0.06, 0.45, 0.24], BLACK),
        ...box([-2, 0, 1.68], [1.4, 1.4, 0.07], dark),
      ],
      turret: [
        ...slab(mirror([[0.95, -0.72], [0.1, -0.98], [-0.95, -0.92]]), 0, 0.78, paint, mirror([[0.85, -0.66], [0.05, -0.88], [-0.9, -0.84]])),
        ...box([0.95, 0, 0.16], [0.16, 0.85, 0.48], light),
        ...tube([1, 0, 0.42], [3, 0, 0.42], 0.11, light, 0.095),
        ...tube([-0.4, 0.2, 0.78], [-0.4, 0.2, 0.9], 0.34, light, 0.32, 10),
        ...box([-1.1, 0, 0.12], [0.34, 1.3, 0.42], dark),
      ],
      at: [0.75, 0, 1.7],
      muzzle: [3.05, 0, 0.42],
    };
  },
  /** A smooth cast hull over skirts, and a small round turret. */
  somua(paint) {
    const light = tint(paint, 0.16);
    const dark = tint(paint, -0.16);
    return {
      hull: [
        ...tracks([[-2.75, 0.72], [-2.3, 0.05], [2.1, 0.05], [2.75, 0.66], [2.5, 1], [-2.55, 1.05]], 1.1, 0.42, [...even(-2, 1.8, 9, 0.24, 0.19), [2.42, 0.66, 0.28]], light),
        ...both((s) => profile([[-2.2, 0.42], [1.9, 0.42], [2.2, 0.98], [-2.5, 0.98]], s * 1.33, 0.08, dark)),
        ...profile([[2.3, 0.4], [2.8, 0.8], [2.3, 1.2], [1.3, 1.78], [-1.3, 1.78], [-2.7, 1.35], [-2.8, 0.7]], 0, 2.4, paint, 0.78),
        ...box([1.62, -0.35, 1.36], [0.5, 0.6, 0.24], light, { top: [0.6, 0.85] }),
        ...box([-1.9, 0.2, 1.5], [0.8, 1.2, 0.09], dark),
      ],
      turret: [
        ...ball([0, 0, -0.1], [0.98, 0.82, 0.95], paint, { from: 0, corners: 10, rings: 3 }),
        ...box([0.78, 0, 0.12], [0.36, 0.55, 0.42], light),
        ...tube([0.9, 0, 0.36], [2.15, 0, 0.36], 0.12, light, 0.1),
        ...ball([-0.3, 0, 0.7], [0.36, 0.36, 0.36], light, { from: 0, corners: 8, rings: 2 }),
      ],
      at: [0.3, 0, 1.76],
      muzzle: [2.2, 0, 0.36],
    };
  },
  /** Riveted boxes on small bogies, with a high front wheel. */
  m13(paint) {
    const light = tint(paint, 0.14);
    const dark = tint(paint, -0.18);
    return {
      hull: [
        ...tracks([[-2.45, 0.6], [-2, 0.05], [1.75, 0.05], [2.5, 0.72], [2.25, 1.05], [-2.25, 0.95]], 1.02, 0.38,
          [...[-1.6, -0.9, 0.5, 1.2].flatMap((x): Vec[] => [[x - 0.15, 0.26, 0.21], [x + 0.2, 0.26, 0.21]]), [2.05, 0.76, 0.3], [-2.05, 0.6, 0.24]], light),
        ...tube([2.05, -0.82, 0.78], [2.05, 0.82, 0.78], 0.42, paint, 0.42, 10),
        ...box([-0.3, 0, 0.45], [4.5, 1.7, 0.62], paint),
        ...box([0.35, 0, 1.0], [2.3, 2.3, 0.72], paint, { top: [0.86, 0.88] }),
        ...box([-1.6, 0, 1.0], [1.5, 2.2, 0.42], paint, { top: [0.9, 0.9] }),
        ...box([-1.6, 0, 1.42], [0.9, 1.4, 0.06], dark),
        ...box([1.4, 0.55, 1.18], [0.3, 0.5, 0.36], light),
        ...both((s) => box([-1.5, s * 1.2, 1.02], [1, 0.25, 0.26], dark)),
      ],
      turret: [
        ...slab(mirror([[0.85, -0.55], [0.2, -0.86], [-0.6, -0.8], [-0.98, -0.42]]), 0, 0.66, paint, mirror([[0.68, -0.48], [0.15, -0.74], [-0.52, -0.7], [-0.86, -0.36]])),
        ...box([0.8, 0, 0.12], [0.28, 0.66, 0.4], light),
        ...tube([0.9, 0, 0.34], [2.2, 0, 0.34], 0.1, light, 0.085),
        ...box([-0.25, 0, 0.66], [0.7, 0.9, 0.06], dark),
      ],
      at: [0.4, 0, 1.72],
      muzzle: [2.25, 0, 0.34],
    };
  },
  /** Low, with a cone for a turret that carries a ring antenna, and a short gun. */
  chiha(paint) {
    const light = tint(paint, 0.16);
    const dark = tint(paint, -0.2);
    const ring = Array.from({ length: 12 }, (_, i): Vec => {
      const angle = (i / 12) * Math.PI * 2;
      return [Math.cos(angle) * 0.98 - 0.1, Math.sin(angle) * 0.92, 0.92];
    });
    return {
      hull: [
        ...tracks([[-2.6, 0.7], [-2.1, 0.05], [1.95, 0.05], [2.65, 0.72], [2.4, 1], [-2.4, 1]], 1.08, 0.4, [...even(-1.8, 1.7, 6, 0.32, 0.28), [2.25, 0.74, 0.28]], light),
        ...profile([[2.2, 0.4], [2.6, 0.75], [1.8, 1.02], [1.3, 1.5], [-1.1, 1.5], [-2.6, 1.2], [-2.6, 0.5]], 0, 2.05, paint, 0.92),
        ...both((s) => box([-0.4, s * 1.1, 1], [3, 0.42, 0.3], paint, { top: [0.92, 0.6] })),
        ...box([1.62, -0.45, 1.12], [0.4, 0.5, 0.3], light),
        ...box([-1.9, 0, 1.33], [0.8, 1.4, 0.07], dark),
      ],
      turret: [
        ...tube([0, 0, 0], [-0.05, 0, 0.62], 0.94, paint, 0.7, 12),
        ...box([0.72, 0, 0.12], [0.34, 0.5, 0.36], light),
        ...tube([0.8, 0, 0.3], [1.85, 0, 0.3], 0.12, light, 0.1),
        ...tube([-0.2, 0.12, 0.62], [-0.2, 0.12, 0.8], 0.34, light, 0.3, 8),
        ...ring.flatMap((point, i) => tube(point, ring[(i + 1) % 12]!, 0.05, BLACK, 0.05, 4)),
        ...[0, 3, 6, 9].flatMap((i) => tube([ring[i]![0] * 0.82, ring[i]![1] * 0.82, 0.5], ring[i]!, 0.04, BLACK, 0.04, 4)),
      ],
      at: [0.25, 0.1, 1.5],
      muzzle: [1.9, 0, 0.3],
    };
  },
  /** A small one from between the wars: four little bogies, and a round turret on one side. */
  vickers(paint) {
    const light = tint(paint, 0.16);
    const dark = tint(paint, -0.2);
    return {
      hull: [
        ...tracks([[-2.45, 0.6], [-1.95, 0.05], [1.85, 0.05], [2.5, 0.6], [2.25, 0.92], [-2.2, 0.92]], 1.04, 0.34,
          [...even(-1.75, 1.65, 8, 0.24, 0.19), [2.1, 0.58, 0.3], [-2.05, 0.58, 0.26]], light),
        ...both((s) => box([-0.1, s * 1.06, 0.92], [4.3, 0.42, 0.06], dark)),
        ...profile([[2.1, 0.4], [2.45, 0.75], [1.45, 0.98], [1.15, 1.55], [-0.9, 1.55], [-1, 1.35], [-2.35, 1.25], [-2.4, 0.5]], 0, 1.8, paint),
        ...box([-1.7, 0, 1.3], [0.9, 1.2, 0.07], dark),
        ...tube([-2, -1, 1.12], [-0.8, -1, 1.12], 0.14, STEEL),
      ],
      turret: [
        ...tube([0, 0, 0], [0, 0, 0.66], 0.86, paint, 0.72, 10),
        ...box([0.72, 0, 0.14], [0.32, 0.56, 0.36], light),
        ...tube([0.8, 0, 0.32], [2.15, 0, 0.32], 0.09, light, 0.07),
        ...tube([-0.2, 0.15, 0.66], [-0.2, 0.15, 0.8], 0.32, light, 0.3, 8),
        ...box([-0.85, 0, 0.1], [0.4, 0.9, 0.4], paint),
      ],
      at: [0.15, 0.12, 1.55],
      muzzle: [2.2, 0, 0.32],
    };
  },
};

/** The cast turret of the Sherman, wider at the back. */
const body2 = (paint: Paint): Mesh => [
  ...slab(mirror([[1, -0.55], [0.4, -1.02], [-0.6, -1], [-1.25, -0.6]]), 0, 0.5, paint, mirror([[0.95, -0.5], [0.35, -0.92], [-0.65, -0.92], [-1.25, -0.56]])),
  ...slab(mirror([[0.95, -0.5], [0.35, -0.92], [-0.65, -0.92], [-1.25, -0.56]]), 0.5, 0.8, paint, mirror([[0.6, -0.32], [0.2, -0.62], [-0.6, -0.62], [-1, -0.36]])),
];

export function tankModel(design: TankDesign, paint: Paint, layers?: readonly SignLayer[]): Model {
  const { hull, turret, at, muzzle, room } = designs[design](paint);
  const marked = (mesh: Mesh, part: 'hull' | 'turret'): Mesh => {
    if (!layers || room?.on !== part) return mesh;
    const [x, z, half] = room.spot;
    return ([-1, 1] as const).reduce((done, s) => sign(done, layers, { at: [x, 0, z], right: [-s, 0, 0], up: [0, 0, 1], out: [0, s, 0], half }), mesh);
  };
  // Blown off its ring, with the gun hanging down
  const off = { to: [at[0] - 0.5, at[1] + 0.35, at[2] + 0.05], turn: 38, pitch: -9, roll: 13 } as const;
  return {
    poses: [[...marked(hull, 'hull'), ...place(marked(turret, 'turret'), { to: at })]],
    wreck: burn(place([...hull, ...place(turret, off)], { roll: 4, to: [0, 0, -0.08] })),
    muzzles: [movePoint(muzzle, { to: at })],
  };
}
