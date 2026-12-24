import type { GunDesign, Helmet } from '../../../data/equipment';
import { ball, both, box, loft, place, tube, wheel, type Flat, type Mesh, type Paint, type Vec } from './mesh';
import { BLACK, burn, LEATHER, RUBBER, SKIN, STEEL, tint, WOOD, type Model } from './model';

type Pose = 'stand' | 'left' | 'right' | 'kneel';
type Weapon = 'rifle' | 'machineGun' | 'shell' | 'none';

const HELMET_Z = 1.68;

/** Each army is known by its helmet, so they are a little too big. */
const helmets: Record<Helmet, (paint: Paint) => Mesh> = {
  // A round pot with a small rim
  ssh40: (paint) => [
    ...ball([0, 0, HELMET_Z], [0.23, 0.22, 0.24], paint, { from: 0 }),
    ...tube([0, 0, HELMET_Z - 0.05], [0, 0, HELMET_Z + 0.02], 0.27, paint, 0.23),
  ],
  // Pulled down over the neck and the ears, with a visor
  stahlhelm: (paint) => [
    ...ball([-0.01, 0, HELMET_Z], [0.23, 0.22, 0.23], paint, { from: 0 }),
    ...loft(ring(0.29, 0.29, HELMET_Z - 0.13, -0.05), ring(0.23, 0.22, HELMET_Z + 0.02, -0.01), paint),
    ...box([0.24, 0, HELMET_Z - 0.04], [0.14, 0.32, 0.05], paint),
  ],
  // Deep and round
  m1: (paint) => [
    ...ball([0, 0, HELMET_Z - 0.02], [0.25, 0.235, 0.27], paint, { from: 0, corners: 10 }),
    ...tube([0.02, 0, HELMET_Z - 0.08], [0.02, 0, HELMET_Z], 0.25, paint, 0.25),
  ],
  // A shallow bowl with a wide rim
  brodie: (paint) => [
    ...tube([0, 0, HELMET_Z], [0, 0, HELMET_Z + 0.06], 0.37, paint, 0.27, 12),
    ...tube([0, 0, HELMET_Z + 0.06], [0, 0, HELMET_Z + 0.2], 0.27, paint, 0.12, 12),
  ],
  // A crest from the front to the back
  adrian: (paint) => [
    ...ball([0, 0, HELMET_Z], [0.23, 0.21, 0.22], paint, { from: 0 }),
    ...tube([0, 0, HELMET_Z - 0.04], [0, 0, HELMET_Z + 0.01], 0.31, paint, 0.25),
    ...box([-0.02, 0, HELMET_Z + 0.17], [0.34, 0.06, 0.12], tint(paint, 0.2), { top: [0.6, 1] }),
  ],
  m33: (paint) => [
    ...ball([0, 0, HELMET_Z - 0.01], [0.24, 0.225, 0.22], paint, { from: 0 }),
    ...loft(ring(0.26, 0.24, HELMET_Z - 0.09, 0), ring(0.24, 0.225, HELMET_Z, 0), paint),
  ],
  // With a cloth that covers the neck
  type90: (paint) => [
    ...ball([0, 0, HELMET_Z], [0.22, 0.21, 0.24], paint, { from: 0 }),
    ...tube([0, 0, HELMET_Z - 0.04], [0, 0, HELMET_Z + 0.02], 0.26, paint, 0.22),
    ...box([-0.2, 0, HELMET_Z - 0.32], [0.08, 0.36, 0.32], tint(paint, 0.25)),
  ],
  // A soft field cap
  cap: (paint) => [
    ...tube([0, 0, HELMET_Z - 0.02], [0, 0, HELMET_Z + 0.15], 0.21, paint, 0.23),
    ...box([0.22, 0, HELMET_Z - 0.01], [0.16, 0.28, 0.04], paint),
  ],
};

function ring(rx: number, ry: number, z: number, x: number): Vec[] {
  return Array.from({ length: 8 }, (_, i) => {
    const angle = ((i + 0.5) / 8) * Math.PI * 2;
    return [x + Math.cos(angle) * rx, Math.sin(angle) * ry, z];
  });
}

interface Clothes {
  readonly uniform: Paint;
  readonly helmet: Helmet;
  readonly helmetPaint: Paint;
}

const rifle = (from: Vec, to: Vec): Mesh => {
  const at = (part: number): Vec => [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part, from[2] + (to[2] - from[2]) * part];
  return [...tube(from, at(0.62), 0.055, WOOD, 0.045, 5), ...tube(at(0.55), to, 0.032, BLACK, 0.028, 5)];
};

/** One man, with a big head and thick limbs so that he can be made out at the size of a fingernail. */
function man({ uniform, helmet, helmetPaint }: Clothes, pose: Pose, weapon: Weapon): Mesh {
  const trousers = tint(uniform, -0.16);
  const kneel = pose === 'kneel';
  const drop = kneel ? -0.36 : 0;
  const leg = (s: 1 | -1, step: number): Mesh => {
    const hip: Vec = [0, s * 0.13, 0.86 + drop];
    if (kneel) {
      const knee: Vec = s > 0 ? [0.36, s * 0.15, 0.48] : [0.05, s * 0.16, 0.1];
      const foot: Vec = s > 0 ? [0.36, s * 0.15, 0.08] : [-0.38, s * 0.16, 0.08];
      return [...tube(hip, knee, 0.13, trousers, 0.11, 6), ...tube(knee, foot, 0.11, trousers, 0.1, 6), ...box([foot[0] + 0.05, foot[1], 0], [0.32, 0.17, 0.13], LEATHER)];
    }
    const foot: Vec = [step, s * 0.15, step < 0 ? 0.16 : 0.08];
    const knee: Vec = [step * 0.5 + 0.07, s * 0.145, 0.47];
    return [...tube(hip, knee, 0.14, trousers, 0.115, 6), ...tube(knee, foot, 0.115, trousers, 0.1, 6), ...box([foot[0] + 0.05, foot[1], foot[2] - 0.08], [0.32, 0.17, 0.14], LEATHER)];
  };
  const step = pose === 'left' ? 0.32 : pose === 'right' ? -0.32 : 0.05;
  const lean = pose === 'left' || pose === 'right' ? 0.08 : 0;
  const arm = (s: 1 | -1, hand: Vec): Mesh => {
    const shoulder: Vec = [lean, s * 0.3, 1.36];
    const elbow: Vec = [(shoulder[0] + hand[0]) / 2 - 0.02, s * 0.36, (shoulder[2] + hand[2]) / 2 - 0.1];
    return [...tube(shoulder, elbow, 0.1, uniform, 0.085, 6), ...tube(elbow, hand, 0.085, uniform, 0.07, 6), ...ball(hand, [0.075, 0.075, 0.075], SKIN, { corners: 5, rings: 2 })];
  };
  const holds: Record<Weapon, Mesh> = {
    rifle: [...rifle([-0.12, 0.2, 1.02], [1.05, -0.02, kneel ? 1.3 : 1.42]), ...arm(1, [0.18, 0.18, 1.08]), ...arm(-1, [0.5, 0.06, 1.2])],
    machineGun: [
      ...tube([-0.05, 0.12, 1.2], [0.55, 0.08, 1.2], 0.075, BLACK, 0.07, 6), ...tube([0.5, 0.08, 1.2], [1.35, 0.03, 1.2], 0.05, STEEL, 0.05, 6),
      ...both((s) => tube([1, 0.04, 1.2], [1.08, s * 0.2, 0.36], 0.03, BLACK, 0.03, 4)), ...arm(1, [0.12, 0.14, 1.14]), ...arm(-1, [0.42, 0.04, 1.16]),
    ],
    shell: [...tube([0.3, -0.18, 1.1], [0.3, 0.3, 1.12], 0.1, { color: [176, 142, 74] }, 0.06, 6), ...arm(1, [0.28, 0.2, 1.06]), ...arm(-1, [0.28, -0.14, 1.06])],
    none: [...arm(1, [0.36, 0.22, 1.2]), ...arm(-1, [0.4, -0.24, 1.28])],
  };
  const upper: Mesh = [
    ...box([0, 0, 0.8], [0.3, 0.46, 0.66], uniform, { top: [0.95, 1.18], shift: lean }),
    ...box([0, 0, 0.82], [0.34, 0.5, 0.1], LEATHER),
    ...box([-0.24 + lean / 2, 0, 0.98], [0.2, 0.4, 0.38], tint(uniform, -0.28)),
    ...place([...tube([0, 0, 1.4], [0.01, 0, 1.56], 0.09, SKIN), ...ball([0.03, 0, 1.6], [0.165, 0.15, 0.17], SKIN, { corners: 7 }), ...helmets[helmet](helmetPaint)], { to: [lean, 0, 0] }),
    ...holds[weapon],
  ];
  return [...leg(1, step), ...leg(-1, -step), ...place(upper, { to: [0, 0, drop] })];
}

const MAN = 1.72;

/** Five men with rifles and one machine gun, spread out. */
export function squadModel(clothes: Clothes): Model {
  const places: readonly { at: Flat; weapon: Weapon; turn: number }[] = [
    { at: [1.75, 0.15], weapon: 'rifle', turn: 0 },
    { at: [0.55, -1.75], weapon: 'rifle', turn: -10 },
    { at: [0.35, 1.8], weapon: 'machineGun', turn: 6 },
    { at: [-1.35, -0.75], weapon: 'rifle', turn: 4 },
    { at: [-1.6, 1.1], weapon: 'rifle', turn: -4 },
  ];
  const few: typeof places = [
    { at: [1.5, 0.3], weapon: 'rifle', turn: 0 }, { at: [-0.7, -1.55], weapon: 'rifle', turn: -6 }, { at: [-1.1, 1.75], weapon: 'rifle', turn: 6 },
  ];
  const squad = (moving: number, men = places, size = MAN): Mesh => men.flatMap(({ at: [x, y], weapon, turn }, i) => {
    const pose: Pose = moving === 0 ? (weapon === 'machineGun' ? 'kneel' : i % 3 === 1 && men === places ? 'kneel' : 'stand') : (i + moving) % 2 === 0 ? 'left' : 'right';
    return place(man(clothes, pose, weapon), { to: [x, y, 0], turn, scale: size });
  });
  // What stays behind: sandbags, a helmet on a rifle, a crate. No people.
  const bag: Paint = { color: [150, 132, 92] };
  const left: Mesh = [
    ...[-1.5, -0.9, -0.3, 0.3, 0.9, 1.5].flatMap((y, i) => ball([1.5 - Math.abs(y) * 0.45, y, 0.18], [0.3, 0.42, 0.22], tint(bag, i % 2 ? -0.1 : 0), { corners: 7, rings: 3 })),
    ...[-0.7, 0, 0.7].flatMap((y) => ball([1.35 - Math.abs(y) * 0.4, y, 0.48], [0.28, 0.4, 0.2], bag, { corners: 7, rings: 3 })),
    ...rifle([-0.4, -0.7, 1.9], [-0.4, -0.7, 0]),
    ...place(helmets[clothes.helmet](clothes.helmetPaint), { to: [-0.4, -0.7, 0.2], scale: 1.17 }),
    ...box([-1.1, 0.9, 0], [0.9, 0.6, 0.5], WOOD),
  ];
  return { poses: [squad(0), squad(1), squad(2)], small: [0, 1, 2].map((step) => squad(step, few, MAN * 1.32)), wreck: left, muzzles: [[1.75 + 1.05 * MAN, 0.12, 1.42 * MAN], [0.35 + 1.3 * MAN, 2.1, 0.86 * MAN]] };
}

interface Gun {
  /** Of the barrel, from the shield. */
  readonly length: number;
  readonly thick: number;
  readonly lift: number;
  readonly brake?: boolean;
  /** Seen from the front: half of the outline, as [out, up]. */
  readonly shield: readonly Flat[];
  readonly wheel: { readonly radius: number; readonly spokes?: boolean };
  readonly trail: 'split' | 'box';
  /** Stands on a round plate. */
  readonly plate?: boolean;
  /** A second tube above the barrel. */
  readonly above?: boolean;
}

const guns: Record<GunDesign, Gun> = {
  // Long and low, behind a wide shield
  zis3: { length: 2.9, thick: 0.085, lift: 17, brake: true, shield: [[0, 0.45], [0.95, 0.45], [0.95, 1.05], [0.6, 1.5], [0, 1.4]], wheel: { radius: 0.5 }, trail: 'split' },
  // A thick howitzer with folded shield corners
  lefh18: { length: 2.1, thick: 0.125, lift: 32, brake: true, shield: [[0, 0.5], [0.92, 0.5], [1.05, 1.1], [0.75, 1.62], [0, 1.62]], wheel: { radius: 0.56, spokes: true }, trail: 'split', above: true },
  m2a1: { length: 1.85, thick: 0.12, lift: 34, shield: [[0, 0.7], [0.85, 0.55], [0.85, 1.25], [0.45, 1.3], [0, 1.1]], wheel: { radius: 0.58 }, trail: 'split', above: true },
  // On its round platform
  pounder25: { length: 2, thick: 0.11, lift: 28, brake: true, shield: [[0, 0.6], [0.8, 0.6], [0.8, 1.35], [0, 1.35]], wheel: { radius: 0.62 }, trail: 'box', plate: true },
  // From the war before, on wooden wheels
  canon75: { length: 2.1, thick: 0.085, lift: 12, shield: [[0, 0.45], [0.7, 0.45], [0.7, 1.3], [0, 1.45]], wheel: { radius: 0.72, spokes: true }, trail: 'box' },
  type90gun: { length: 2.5, thick: 0.08, lift: 18, brake: true, shield: [[0, 0.5], [0.85, 0.5], [0.7, 1.25], [0, 1.45]], wheel: { radius: 0.7, spokes: true }, trail: 'split' },
};

const GUN = 1.5;

/** The gun alone, for the factory's picture too. */
export function gunMesh(design: GunDesign, paint: Paint, broken = false): { mesh: Mesh; muzzle: Vec } {
  const { length, thick, lift, brake, shield, wheel: { radius, spokes }, trail, plate, above } = guns[design];
  const light = tint(paint, 0.16);
  const dark = tint(paint, -0.18);
  const rolls = (s: 1 | -1): Mesh => {
    if (broken && s > 0) return place(wheel(0, 0, 0, radius, 0.14, spokes ? WOOD : RUBBER, light, 12), { to: [0.6, 1.5, 0.12], roll: 84 });
    const tire = wheel(0, s * 0.92, radius, radius, 0.17, spokes ? tint(WOOD, -0.4) : RUBBER, spokes ? tint(WOOD, 0.25) : light, 14);
    return spokes ? [...tire, ...tube([0, s * 0.9, radius], [0, s * 1.08, radius], 0.13, STEEL)] : tire;
  };
  const angle = ((broken ? -8 : lift) * Math.PI) / 180;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const along = (d: number, up = 0): Vec => [0.05 + d * c - up * s, 0, 1 + d * s + up * c];
  const outline: Flat[] = [...shield, ...shield.slice(1, -1).toReversed().map(([y, z]): Flat => [-y, z])];
  const tilt = (x: number) => outline.map(([y, z]): Vec => [x - (z - 0.45) * 0.28, y, z]);
  const mesh: Mesh = [
    ...both(rolls),
    ...tube([0, -0.85, radius], [0, 0.85, radius], 0.07, STEEL),
    ...box([-0.1, 0, radius - 0.12], [0.75, 0.5, 1 - radius + 0.05], dark),
    ...loft(tilt(0.42), tilt(0.36), paint),
    ...tube(along(-0.75), along(0.5), thick * 1.6, light, thick * 1.45),
    ...tube(along(0.4), along(length), thick, light, thick * 0.85),
    ...tube(along(-0.5, -thick * 2.3), along(length * 0.55, -thick * 2.3), thick * 0.8, dark),
    ...(above ? tube(along(-0.4, thick * 2.3), along(length * 0.45, thick * 2.3), thick * 0.75, dark) : []),
    ...(brake ? tube(along(length - 0.05), along(length + 0.24), thick * 1.7, dark) : []),
    ...box([-0.72, 0, 0.84], [0.3, 0.3, 0.34], STEEL),
    ...(trail === 'split'
      ? both((side) => [...tube([-0.2, side * 0.2, 0.55], [-2.5, side * 0.95, 0.12], 0.1, paint, 0.08, 6), ...box([-2.55, side * 0.97, 0], [0.12, 0.42, 0.32], dark)])
      : [...both((side) => tube([-0.2, side * 0.3, 0.55], [-2.3, side * 0.12, 0.14], 0.1, paint, 0.09, 6)), ...box([-1.4, 0, 0.24], [0.5, 0.4, 0.08], dark), ...box([-2.35, 0, 0], [0.12, 0.6, 0.32], dark)]),
    ...(plate ? tube([0, 0, 0], [0, 0, 0.09], 1.25, dark, 1.2, 16) : []),
  ];
  return { mesh: place(mesh, { scale: GUN, ...(broken && { roll: 9 }) }), muzzle: along(length + 0.25).map((part) => part * GUN) as unknown as Vec };
}

/** A gun with the three men who serve it. */
export function gunModel(design: GunDesign, paint: Paint, clothes: Clothes): Model {
  const { mesh, muzzle } = gunMesh(design, paint);
  const crew = (pose: Pose): Mesh => [
    ...place(man(clothes, pose === 'stand' ? 'kneel' : pose, 'none'), { to: [-1.45, -1.05, 0], turn: 8, scale: MAN * 0.95 }),
    ...place(man(clothes, pose, 'shell'), { to: [-2.2, 1.25, 0], turn: -24, scale: MAN * 0.95 }),
    ...place(man(clothes, pose === 'left' ? 'right' : pose === 'right' ? 'left' : pose, 'none'), { to: [-3.4, -0.35, 0], turn: 0, scale: MAN * 0.95 }),
  ];
  const larger = place(mesh, { scale: 1.15 });
  const one = (pose: Pose): Mesh => [...larger, ...place(man(clothes, pose, 'none'), { to: [-2.3, -1.15, 0], turn: 8, scale: MAN * 1.25 })];
  return {
    small: [one('stand'), one('left'), one('right')],
    poses: [[...mesh, ...crew('stand')], [...mesh, ...crew('left')], [...mesh, ...crew('right')]],
    wreck: [...burn(gunMesh(design, paint, true).mesh), ...burn(box([-2.3, 1.2, 0], [0.9, 0.6, 0.5], WOOD))],
    muzzles: [muzzle],
  };
}

/** What a line for guns makes: a rifle against a crate, a machine gun on its legs, and a helmet. */
export function armsMesh(helmet: Helmet, helmetPaint: Paint): Mesh {
  const crate = tint(WOOD, 0.12);
  const stock = tint(WOOD, 0.18);
  return [
    ...box([-0.2, -1.05, 0], [2.3, 1, 0.95], crate),
    ...[-1.05, 0.65].flatMap((x) => box([x, -1.05, -0.01], [0.2, 1.08, 0.99], tint(WOOD, -0.2))),
    ...place(helmets[helmet](helmetPaint), { to: [0.35, -1.05, -2.95], scale: 2.35 }),
    // Leans on the crate
    ...place([
      ...box([-1.35, 0, -0.2], [0.8, 0.13, 0.32], stock, { top: [0.9, 1], shift: 0.1 }), ...tube([-1, 0, 0], [0.95, 0, 0.02], 0.1, stock, 0.075, 6),
      ...tube([0.8, 0, 0.05], [1.9, 0, 0.05], 0.05, STEEL, 0.045, 6), ...box([-0.75, 0, 0.08], [0.55, 0.13, 0.12], STEEL), ...tube([-0.7, 0, 0.12], [-0.72, 0.28, 0.02], 0.045, STEEL, 0.06, 5),
    ], { to: [-0.25, -0.1, 0.88], pitch: 25, roll: -20, scale: 1.12 }),
    ...place([
      ...box([-1.6, 0, -0.18], [0.75, 0.15, 0.36], stock, { top: [0.8, 1], shift: 0.08 }), ...box([-0.65, 0, -0.12], [1.25, 0.22, 0.3], STEEL),
      ...tube([0, 0, 0.03], [1.25, 0, 0.03], 0.13, BLACK, 0.12), ...tube([1.2, 0, 0.03], [1.7, 0, 0.03], 0.06, STEEL, 0.07),
      ...both((side) => tube([1, 0, 0], [1.15, side * 0.42, -0.75], 0.045, STEEL, 0.04, 5)), ...tube([-0.5, -0.16, 0.05], [-0.5, -0.42, 0.05], 0.3, helmetPaint, 0.3, 12),
      ...box([-0.85, 0, -0.42], [0.16, 0.13, 0.32], BLACK),
    ], { to: [0.05, 0.95, 0.78], scale: 1.12 }),
  ];
}

export type { Clothes };
