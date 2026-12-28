import type { PlaneDesign } from '../../../data/equipment';
import type { Roundel } from '../../../data/look';
import { ball, body, both, box, place, profile, tube, wings, type Mesh, type Paint, type Vec } from './mesh';
import { BLACK, burn, GLASS, STEEL, tint, type Model } from './model';
import { sign } from './signs';

interface Plane {
  readonly mesh: (paint: Paint) => Mesh;
  /** The tip of the nose, for the propeller. */
  readonly nose: Vec;
  readonly guns: readonly Vec[];
  /** The middle of the roundel on a wing, as [forward, out], and half its width. */
  readonly wing: Vec;
  /** The same on the side of the body, as [forward, up]. */
  readonly side: Vec;
}

const canopy = (x: number, z: number, length: number, wide = 0.42, high = 0.5): Mesh => ball([x, 0, z], [length / 2, wide, high], GLASS, { from: 0, rings: 3 });
const fin = (x: number, z: number, length: number, high: number, paint: Paint): Mesh =>
  profile([[x + length * 0.55, z], [x + length * 0.1, z + high], [x - length * 0.35, z + high], [x - length * 0.5, z]], 0, 0.14, paint);
/** Wheels that do not fold away, in their fairings. */
const spats = (x: number, y: number, top: number, paint: Paint): Mesh => both((s) => [
  ...tube([x, s * y, top], [x + 0.1, s * y, top - 0.95], 0.16, paint, 0.2, 6),
  ...ball([x + 0.1, s * y, top - 1.1], [0.52, 0.2, 0.3], paint, { corners: 7, rings: 3 }),
]);

const designs: Record<PlaneDesign, Plane> = {
  // Armored, with a long nose and wheels in pods under the wing
  il2: {
    nose: [4.3, 0, 0], guns: [[1.6, 2, 0], [1.6, -2, 0]], wing: [0.2, 4.4, 0.8], side: [-2.8, 0.12, 0.36],
    mesh: (paint) => [
      ...body([[4.1, 0, 0.35, 0.38], [3.2, 0.02, 0.58, 0.62], [0.6, 0.02, 0.62, 0.72], [-2, 0.08, 0.42, 0.5], [-5, 0.2, 0.12, 0.18]], paint),
      ...wings([[0, 1.75, -0.95, -0.35], [2, 1.7, -0.85, -0.35], [6.3, 0.75, -0.75, 0.15], [6.75, 0.35, -0.5, 0.2]], 0.36, paint),
      ...both((s) => ball([0.75, s * 2, -0.55], [1.3, 0.3, 0.32], tint(paint, -0.15), { corners: 7 })),
      ...canopy(0.1, 0.6, 3.1), ...wings([[0, -3.9, -4.95, 0.25], [2.2, -4.2, -4.9, 0.3]], 0.16, paint), ...fin(-4.6, 0.25, 1.6, 1.35, paint),
    ],
  },
  // Bent wings and fixed wheels
  ju87: {
    nose: [4.2, 0, 0.05], guns: [[1.4, 1.7, -0.5], [1.4, -1.7, -0.5]], wing: [0.12, 4.7, 0.82], side: [-2.9, 0.18, 0.36],
    mesh: (paint) => [
      ...body([[4, 0.05, 0.34, 0.4], [3, 0, 0.55, 0.68], [0.8, 0.05, 0.58, 0.74], [-1.8, 0.12, 0.4, 0.5], [-5, 0.25, 0.12, 0.18]], paint),
      ...tube([3.4, 0, -0.62], [2.3, 0, -0.62], 0.4, tint(paint, -0.2), 0.36),
      ...wings([[0, 1.6, -1.05, -0.2], [1.75, 1.5, -1, -0.85], [6.4, 0.85, -0.75, 0.55], [6.9, 0.4, -0.5, 0.62]], 0.34, paint),
      ...spats(0.9, 1.75, -0.75, tint(paint, -0.1)),
      ...canopy(-0.1, 0.62, 3.5, 0.44, 0.56), ...wings([[0, -3.9, -5, 0.35], [2.5, -4.05, -5, 0.35]], 0.16, paint), ...fin(-4.7, 0.3, 1.5, 1.35, paint),
    ],
  },
  // A barrel with a round engine
  p47: {
    nose: [4, 0, 0], guns: [[1.5, 2.3, 0], [1.5, -2.3, 0]], wing: [0.12, 4.1, 0.85], side: [-2.7, 0.1, 0.45],
    mesh: (paint) => [
      ...tube([3.75, 0, 0], [3.8, 0, 0], 0.62, BLACK, 0.6, 12),
      ...body([[3.75, 0, 0.78, 0.86], [3, 0, 0.88, 0.98], [1, -0.05, 0.82, 1], [-1.6, 0, 0.55, 0.72], [-4.8, 0.25, 0.14, 0.2]], paint, 12),
      ...wings([[0, 1.7, -1.2, -0.3], [2.6, 1.55, -1.1, -0.1], [5, 0.95, -0.75, 0.15], [6.1, 0.3, -0.35, 0.25]], 0.36, paint),
      ...canopy(-0.1, 0.8, 2, 0.4, 0.5), ...wings([[0, -3.6, -4.75, 0.25], [2.4, -4, -4.7, 0.28]], 0.16, paint), ...fin(-4.4, 0.3, 1.7, 1.5, paint),
    ],
  },
  // Wings like leaves
  spitfire: {
    nose: [4.3, 0, 0], guns: [[1.5, 2.2, 0], [1.5, -2.2, 0]], wing: [0.1, 3.8, 0.82], side: [-2.5, 0.15, 0.36],
    mesh: (paint) => [
      ...body([[4.1, 0, 0.3, 0.34], [3, 0.02, 0.46, 0.56], [0.8, 0.05, 0.5, 0.68], [-1.6, 0.1, 0.36, 0.5], [-4.8, 0.25, 0.1, 0.14]], paint),
      ...wings([[0, 1.55, -1.35, -0.38], [1.8, 1.5, -1.25, -0.2], [3.6, 1.22, -0.95, 0], [5, 0.75, -0.55, 0.16], [5.75, 0.2, -0.15, 0.24]], 0.3, paint),
      ...both((s) => box([-0.2, s * 1.6, -0.62], [1.3, 0.5, 0.32], tint(paint, -0.2))),
      ...canopy(-0.2, 0.62, 1.8, 0.36, 0.46), ...wings([[0, -3.8, -4.8, 0.28], [1.3, -3.95, -4.75, 0.3], [2, -4.25, -4.5, 0.3]], 0.14, paint), ...fin(-4.5, 0.28, 1.4, 1.25, paint),
    ],
  },
  // The cockpit sits far back
  d520: {
    nose: [4.2, 0, 0], guns: [[4.3, 0, 0]], wing: [0.12, 3.6, 0.7], side: [-2.8, 0.16, 0.32],
    mesh: (paint) => [
      ...body([[4, 0, 0.3, 0.34], [2.8, 0.02, 0.48, 0.58], [0, 0.05, 0.5, 0.66], [-2, 0.12, 0.34, 0.46], [-4.6, 0.25, 0.1, 0.16]], paint),
      ...wings([[0, 1.5, -0.95, -0.38], [3, 1.15, -0.8, -0.1], [5.1, 0.6, -0.5, 0.12], [5.5, 0.25, -0.25, 0.15]], 0.32, paint),
      ...canopy(-1.15, 0.6, 1.7, 0.36, 0.44), ...wings([[0, -3.6, -4.6, 0.28], [2, -3.9, -4.55, 0.3]], 0.14, paint), ...fin(-4.25, 0.28, 1.4, 1.3, paint),
    ],
  },
  c202: {
    nose: [4.2, 0, 0], guns: [[3.2, 0.3, 0.5], [3.2, -0.3, 0.5]], wing: [0.1, 3.5, 0.7], side: [-2.7, 0.2, 0.34],
    mesh: (paint) => [
      ...body([[4, 0, 0.26, 0.3], [2.8, 0.03, 0.44, 0.56], [0.4, 0.06, 0.5, 0.74], [-1.8, 0.16, 0.34, 0.5], [-4.6, 0.25, 0.1, 0.16]], paint),
      ...wings([[0, 1.45, -1.05, -0.38], [2.8, 1.15, -0.9, -0.12], [5, 0.55, -0.5, 0.12], [5.5, 0.15, -0.2, 0.18]], 0.3, paint),
      ...both((s) => profile([[-0.9, 0.55], [0, 1.15], [-0.4, 1.15], [-2.4, 0.5]], s * 0.2, 0.2, paint)),
      ...canopy(-0.1, 0.7, 1.2, 0.34, 0.5), ...wings([[0, -3.6, -4.6, 0.3], [2.1, -3.95, -4.55, 0.32]], 0.14, paint), ...fin(-4.25, 0.28, 1.5, 1.3, paint),
    ],
  },
  // Light, with a long glass canopy
  zero: {
    nose: [3.75, 0, 0], guns: [[1.5, 2, -0.1], [1.5, -2, -0.1]], wing: [0.12, 4.1, 0.7], side: [-2.6, 0.12, 0.32],
    mesh: (paint) => [
      ...tube([3.3, 0, 0], [3.42, 0, 0], 0.5, BLACK, 0.46, 12),
      ...body([[3.35, 0, 0.62, 0.64], [2.3, 0, 0.68, 0.7]], BLACK, 12),
      ...body([[2.3, 0, 0.62, 0.66], [0, 0.03, 0.55, 0.68], [-2, 0.1, 0.34, 0.44], [-5, 0.22, 0.06, 0.08]], paint, 12),
      ...wings([[0, 1.5, -1.05, -0.35], [3, 1.2, -0.85, -0.05], [5.4, 0.75, -0.55, 0.2], [6.1, 0.25, -0.2, 0.28]], 0.3, paint),
      ...canopy(-0.3, 0.6, 3, 0.36, 0.5), ...wings([[0, -3.6, -4.6, 0.25], [2.2, -3.95, -4.55, 0.28]], 0.14, paint), ...fin(-4.2, 0.24, 1.5, 1.3, paint),
    ],
  },
  // A bomber with fixed wheels, from before the war
  pzl23: {
    nose: [4, 0, 0], guns: [[1.6, 0.5, 0.5]], wing: [0.1, 4.6, 0.78], side: [-2.7, 0.15, 0.4],
    mesh: (paint) => [
      ...tube([3.6, 0, 0], [3.7, 0, 0], 0.6, BLACK, 0.55, 12),
      ...body([[3.65, 0, 0.72, 0.76], [2.8, 0, 0.8, 0.84], [0.8, 0, 0.6, 0.82], [-1.8, 0.1, 0.42, 0.55], [-4.8, 0.25, 0.12, 0.18]], paint, 12),
      ...wings([[0, 1.6, -1.2, -0.4], [2.4, 1.5, -1.05, -0.35], [6.3, 0.65, -0.75, 0.3], [6.7, 0.25, -0.45, 0.32]], 0.36, paint),
      ...spats(1.1, 1.5, -0.45, tint(paint, -0.12)),
      ...canopy(-0.1, 0.72, 2.9, 0.42, 0.5), ...wings([[0, -3.6, -4.75, 0.3], [2.5, -3.9, -4.75, 0.32]], 0.16, paint), ...fin(-4.4, 0.3, 1.6, 1.4, paint),
    ],
  },
};

/** Drawn smaller than it is, or it would cover its neighbors. */
const PLANE = 0.68;
/** How high it hangs over the ground. */
export const FLIGHT = 1.7;

/** With roundels on top of the wings and on both sides of the body. Nobody looks from below. The fins stay plain, whatever was on them. */
function marked(mesh: Mesh, { wing: [x, y, half], side: [back, z, small] }: Plane, { layers, leftWingOnly, grow = 1 }: Roundel): Mesh {
  const up: Vec = [0, 0, 1];
  return ([-1, 1] as const).reduce((done, s) => {
    const body = sign(done, layers, { at: [back, 0, z], right: [-s, 0, 0], up, out: [0, s, 0], half: small * grow });
    return leftWingOnly && s > 0 ? body : sign(body, layers, { at: [x, s * y, 0], right: [0, 1, 0], up: [1, 0, 0], out: up, half: half * grow });
  }, mesh);
}

/** On its own, for the factory's picture: on the ground, with a standing propeller. */
export function planeMesh(design: PlaneDesign, paint: Paint, roundel?: Roundel, turn = 20): Mesh {
  const { mesh, nose } = designs[design];
  const blade = (angle: number): Mesh => place(box([0, 0, 0.1], [0.07, 0.26, 1.45], BLACK, { top: [1, 0.6] }), { roll: angle, to: [nose[0] + 0.1, 0, nose[2]] });
  return [
    ...(roundel ? marked(mesh(paint), designs[design], roundel) : mesh(paint)),
    ...tube(nose, [nose[0] + 0.65, 0, nose[2]], 0.26, STEEL, 0.05),
    ...[0, 120, 240].flatMap((angle) => blade(angle + turn)),
  ];
}

export function planeModel(design: PlaneDesign, paint: Paint, roundel?: Roundel): Model {
  const flying = (turn: number): Mesh => place(planeMesh(design, paint, roundel, turn), { to: [0, 0, FLIGHT + 1.1], scale: PLANE });
  return {
    poses: [flying(20), flying(60), flying(100)],
    wreck: burn(place(designs[design].mesh(paint), { to: [0, 0, 0.55], scale: PLANE, pitch: -9, roll: 11 })),
    muzzles: designs[design].guns.map(([x, y, z]) => [x * PLANE, y * PLANE, z * PLANE + FLIGHT + 1.1]),
  };
}
