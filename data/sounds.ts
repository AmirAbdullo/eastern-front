/*
 * Every sound of the game as a recipe for our own synthesizer (src/audio/effects.ts). There are no recordings, so
 * there is nothing to license. docs/sound.md explains how to change one.
 */

/** A value over time. One number stays; two slide, fast at first; or points of [seconds, value]. */
export type Curve = number | readonly [from: number, to: number] | readonly (readonly [seconds: number, value: number])[];

export interface FilterDef {
  readonly kind: 'low' | 'high' | 'band' | 'peak';
  /** In hertz. */
  readonly at: Curve;
  readonly q?: number;
  /** Decibels, for peaks. */
  readonly gain?: number;
}

interface LayerBase {
  /** Seconds from the start of the sound. */
  readonly at?: number;
  /** Seconds until it cannot be heard anymore. */
  readonly length: number;
  /** Seconds to get to full volume. Without it, almost at once. */
  readonly rise?: number;
  /** Seconds at full volume before it fades. */
  readonly hold?: number;
  readonly volume: number;
  readonly filters?: readonly FilterDef[];
  /** Pushes the wave into its limits, from 1. Guns need it, or they sound like doors. */
  readonly drive?: number;
  /** Trembles: how often in a second, and how much of the volume it takes away. */
  readonly flutter?: readonly [rate: number, depth: number];
  /** Plays the layer again and again. `loose` moves each one by a share of `every`, `fade` is the volume of the next. */
  readonly again?: { readonly count: number; readonly every: number; readonly loose?: number; readonly fade?: number };
}

export type Layer = LayerBase & (
  | { readonly from: 'noise'; readonly color?: 'white' | 'pink' | 'brown' }
  | { readonly from: 'tone'; readonly wave: 'sine' | 'saw' | 'square'; readonly pitch: Curve }
  /** Something solid that was struck: its partials with pitch, volume and seconds. */
  | { readonly from: 'body'; readonly partials: readonly (readonly [hertz: number, volume: number, seconds: number])[] }
  /** Many small knocks: stones, dirt, tracks, fire. `rate` is how many in a second, `grain` how long one is. */
  | { readonly from: 'grains'; readonly rate: Curve; readonly grain: number }
);

export interface Sound {
  readonly layers: readonly Layer[];
  /** How loud its loudest moment is, in decibels. The synthesizer brings every sound there, so this is the mix. */
  readonly loud: number;
  /** So many versions with other noise, other pitches and other gaps. */
  readonly variants?: number;
  /** Each time it is played, pitch and volume move by up to this share. */
  readonly vary?: readonly [pitch: number, volume: number];
  /** At most so many at once, and not again within so many milliseconds. */
  readonly most?: number;
  readonly gap?: number;
  /** How much goes into the reverb. */
  readonly far?: number;
}

const low = (at: Curve, q?: number): FilterDef => ({ kind: 'low', at, q });
const high = (at: Curve, q?: number): FilterDef => ({ kind: 'high', at, q });
const band = (at: Curve, q = 1): FilterDef => ({ kind: 'band', at, q });

/** The air that a gun or a bomb leaves rolling between the woods. */
const echo = (volume: number, length: number, at: Curve, start = 0.05): Layer[] => [
  { from: 'noise', color: 'brown', at: start, length, rise: 0.05, volume, filters: [low(at)], flutter: [7, 0.55] },
  // Back from the edge of a wood, a little later each time
  {
    from: 'noise', color: 'pink', at: start + 0.13, length: length * 0.3, rise: 0.03, volume: volume * 0.4, filters: [low(at)],
    again: { count: 3, every: 0.17, loose: 0.5, fade: 0.55 },
  },
];

export const sounds = {
  /* ---------- Buttons and paper ---------- */

  hover: {
    loud: -45, variants: 3, vary: [0.08, 0.2], most: 2, gap: 45,
    layers: [{ from: 'noise', length: 0.022, rise: 0.003, volume: 1, filters: [band([2300, 1500], 1.6)] }],
  },
  // A switch on an iron panel: the spring gives, then it snaps in
  click: {
    loud: -29, variants: 4, vary: [0.05, 0.15], most: 3, gap: 50,
    layers: [
      { from: 'noise', length: 0.012, volume: 0.45, filters: [band(2600, 0.9)] },
      { from: 'body', length: 0.05, volume: 0.35, partials: [[410, 1, 0.04], [1130, 0.5, 0.025], [2180, 0.25, 0.015]] },
      { from: 'noise', at: 0.032, length: 0.016, volume: 0.8, filters: [band(1900, 0.8)] },
      { from: 'body', at: 0.032, length: 0.09, volume: 0.8, partials: [[290, 1, 0.08], [760, 0.6, 0.04], [1640, 0.35, 0.02]] },
    ],
  },
  // A drawer of a map cabinet, with paper in it
  open: {
    loud: -33, variants: 3, vary: [0.06, 0.15], most: 1, gap: 120,
    layers: [
      { from: 'noise', color: 'pink', length: 0.26, rise: 0.08, volume: 0.7, filters: [band([[0, 700], [0.2, 2100]], 0.8)], flutter: [38, 0.4] },
      { from: 'grains', length: 0.24, rise: 0.05, volume: 0.35, rate: 160, grain: 0.004, filters: [high(1800), low(5200)] },
      { from: 'body', at: 0.19, length: 0.14, volume: 0.6, partials: [[165, 1, 0.12], [390, 0.4, 0.05]] },
    ],
  },
  close: {
    loud: -33, variants: 3, vary: [0.06, 0.15], most: 1, gap: 120,
    layers: [
      { from: 'noise', color: 'pink', length: 0.17, rise: 0.03, volume: 0.6, filters: [band([[0, 1900], [0.15, 650]], 0.8)], flutter: [38, 0.4] },
      { from: 'body', at: 0.11, length: 0.18, volume: 0.9, partials: [[128, 1, 0.16], [305, 0.45, 0.07], [720, 0.2, 0.03]] },
      { from: 'noise', at: 0.11, length: 0.03, volume: 0.35, filters: [low(1400)] },
    ],
  },
  // A rubber stamp on a paper on a heavy desk
  stamp: {
    loud: -25, variants: 3, vary: [0.05, 0.12], most: 2, gap: 90, far: 0.12,
    layers: [
      { from: 'tone', wave: 'sine', length: 0.2, volume: 0.9, pitch: [150, 74], drive: 1.5 },
      { from: 'noise', length: 0.05, volume: 0.6, filters: [low([2600, 500])] },
      { from: 'body', length: 0.16, volume: 0.45, partials: [[212, 1, 0.13], [530, 0.5, 0.07], [1270, 0.25, 0.03]] },
      { from: 'grains', at: 0.11, length: 0.12, rise: 0.03, volume: 0.16, rate: 220, grain: 0.004, filters: [high(1500), low(5000)] },
    ],
  },
  // One key of a typewriter
  type: {
    loud: -34, variants: 6, vary: [0.07, 0.25], most: 4, gap: 28, far: 0.04,
    layers: [
      { from: 'noise', length: 0.01, volume: 0.8, filters: [band(3100, 0.8)] },
      { from: 'body', length: 0.06, volume: 0.5, partials: [[620, 1, 0.045], [1480, 0.7, 0.03], [2350, 0.4, 0.02]] },
      { from: 'tone', wave: 'sine', length: 0.05, volume: 0.5, pitch: [190, 120] },
    ],
  },
  // Two knocks on a door that stays shut
  error: {
    loud: -27, variants: 2, vary: [0.03, 0.1], most: 1, gap: 220, far: 0.06,
    layers: [
      { from: 'tone', wave: 'sine', length: 0.16, volume: 0.7, pitch: [122, 78], drive: 2.4, again: { count: 2, every: 0.135, fade: 0.75 } },
      { from: 'body', length: 0.12, volume: 0.75, partials: [[233, 1, 0.1], [410, 0.6, 0.06], [655, 0.25, 0.03]], again: { count: 2, every: 0.135, fade: 0.75 } },
      { from: 'noise', length: 0.035, volume: 0.45, filters: [low(1100)], again: { count: 2, every: 0.135, fade: 0.75 } },
    ],
  },

  // A card or a counter is taken up from the table
  pick: {
    loud: -33, variants: 4, vary: [0.07, 0.15], most: 2, gap: 70,
    layers: [
      { from: 'noise', color: 'pink', length: 0.07, rise: 0.02, volume: 0.5, filters: [band([[0, 1500], [0.06, 3000]], 0.8)] },
      { from: 'body', at: 0.045, length: 0.07, volume: 0.7, partials: [[470, 1, 0.05], [1190, 0.4, 0.025]] },
    ],
  },
  // A slip of paper slides into a wire tray
  slip: {
    loud: -30, variants: 3, vary: [0.06, 0.15], most: 1, gap: 1500, far: 0.06,
    layers: [
      { from: 'noise', length: 0.2, rise: 0.07, volume: 0.55, filters: [band([[0, 1700], [0.18, 3400]], 0.7)], flutter: [44, 0.5] },
      { from: 'grains', length: 0.19, rise: 0.05, volume: 0.3, rate: 210, grain: 0.003, filters: [high(2200), low(6500)] },
      { from: 'body', at: 0.17, length: 0.2, volume: 0.35, partials: [[1320, 1, 0.16], [2110, 0.5, 0.1], [3050, 0.2, 0.05]] },
    ],
  },
  // A heavy knob turns by one notch, and a slide falls into place behind the glass
  lens: {
    loud: -29, variants: 3, vary: [0.04, 0.12], most: 2, gap: 80, far: 0.04,
    layers: [
      { from: 'noise', length: 0.014, volume: 0.7, filters: [band(1500, 0.8)] },
      { from: 'body', length: 0.1, volume: 0.7, partials: [[215, 1, 0.09], [560, 0.6, 0.05], [1390, 0.3, 0.02]] },
      { from: 'noise', color: 'pink', at: 0.05, length: 0.09, rise: 0.03, volume: 0.4, filters: [band([900, 1900], 0.9)] },
      { from: 'body', at: 0.13, length: 0.08, volume: 0.6, partials: [[340, 1, 0.06], [905, 0.5, 0.03]] },
    ],
  },
  // An amber lamp: the field telephone rings once, short
  alarm: {
    loud: -29, variants: 2, vary: [0.02, 0.1], most: 1, gap: 6000, far: 0.16,
    layers: [
      {
        from: 'body', length: 0.3, volume: 0.6, partials: [[1046, 1, 0.24], [1318, 0.7, 0.2], [2640, 0.25, 0.08]],
        again: { count: 7, every: 0.052, loose: 0.08, fade: 0.97 },
      },
      { from: 'noise', length: 0.01, volume: 0.25, filters: [band(2400)], again: { count: 7, every: 0.052, loose: 0.08, fade: 0.97 } },
    ],
  },
  // A red lamp: a buzzer in an iron box, twice
  alarmGrave: {
    loud: -26, variants: 2, vary: [0.01, 0.08], most: 1, gap: 6000, far: 0.14,
    layers: [
      { from: 'tone', wave: 'square', length: 0.24, rise: 0.008, hold: 0.14, volume: 0.5, pitch: 196, filters: [low(1500), band(620, 0.5)], drive: 1.6, flutter: [50, 0.55], again: { count: 2, every: 0.31 } },
      { from: 'tone', wave: 'saw', length: 0.24, rise: 0.008, hold: 0.14, volume: 0.25, pitch: 233, filters: [low(1200)], flutter: [50, 0.55], again: { count: 2, every: 0.31 } },
      { from: 'body', length: 0.14, volume: 0.35, partials: [[180, 1, 0.12], [435, 0.5, 0.06]], again: { count: 2, every: 0.31 } },
    ],
  },

  /* ---------- The campaign ---------- */

  // A wooden piece is pushed over the map and put down
  order: {
    loud: -28, variants: 4, vary: [0.07, 0.15], most: 2, gap: 90, far: 0.05,
    layers: [
      { from: 'noise', color: 'pink', length: 0.15, rise: 0.06, volume: 0.35, filters: [band([[0, 800], [0.13, 1500]], 0.9)], flutter: [31, 0.5] },
      { from: 'body', at: 0.11, length: 0.12, volume: 0.9, partials: [[330, 1, 0.07], [815, 0.5, 0.04], [1560, 0.2, 0.02]] },
      { from: 'tone', wave: 'sine', at: 0.11, length: 0.09, volume: 0.6, pitch: [170, 105] },
    ],
  },
  // A column sets out: many boots, not quite together
  march: {
    loud: -27, variants: 4, vary: [0.05, 0.15], most: 2, gap: 160, far: 0.14,
    layers: [
      {
        from: 'grains', length: 0.13, rise: 0.02, volume: 0.8, rate: 240, grain: 0.006, filters: [band(950, 0.6), low(2600)],
        again: { count: 5, every: 0.29, loose: 0.07, fade: 0.88 },
      },
      { from: 'tone', wave: 'sine', length: 0.11, rise: 0.012, volume: 0.55, pitch: [96, 62], again: { count: 5, every: 0.29, loose: 0.07, fade: 0.88 } },
      { from: 'noise', color: 'brown', length: 0.12, rise: 0.02, volume: 0.5, filters: [low(420)], again: { count: 5, every: 0.29, loose: 0.07, fade: 0.88 } },
    ],
  },
  // Steam, and two blows of a hammer
  factoryDone: {
    loud: -27, variants: 2, vary: [0.02, 0.1], most: 1, gap: 4000, far: 0.3,
    layers: [
      { from: 'noise', length: 0.75, rise: 0.12, hold: 0.12, volume: 0.16, filters: [band([1500, 2600], 0.7), low(5200)] },
      {
        from: 'body', at: 0.34, length: 1.1, volume: 0.6,
        partials: [[587, 1, 0.9], [1424, 0.6, 0.5], [2310, 0.3, 0.3], [3270, 0.12, 0.16]], again: { count: 2, every: 0.33, fade: 0.8 },
      },
      { from: 'noise', at: 0.34, length: 0.05, volume: 0.6, filters: [low(2400)], again: { count: 2, every: 0.33, fade: 0.8 } },
      { from: 'tone', wave: 'sine', at: 0.34, length: 0.2, volume: 0.7, pitch: [135, 70], again: { count: 2, every: 0.33, fade: 0.8 } },
    ],
  },
  // Signed and stamped, and the bell of the front desk
  focusDone: {
    loud: -25, variants: 2, vary: [0.01, 0.08], most: 1, gap: 900, far: 0.3,
    layers: [
      { from: 'tone', wave: 'sine', length: 0.2, volume: 0.8, pitch: [150, 74], drive: 1.5 },
      { from: 'noise', length: 0.05, volume: 0.5, filters: [low([2600, 500])] },
      { from: 'body', at: 0.24, length: 2.4, volume: 0.42, partials: [[587, 1, 2.2], [880, 0.35, 1.6], [1175, 0.5, 1.4], [1762, 0.2, 0.8]] },
      { from: 'noise', at: 0.24, length: 0.02, volume: 0.15, filters: [band(1800)] },
    ],
  },
  // A great bell, and thunder far away
  warDeclared: {
    loud: -17, variants: 1, vary: [0, 0], most: 1, gap: 3000, far: 0.55,
    layers: [
      {
        from: 'body', length: 5.2, volume: 0.8,
        // The partials of a cast bell: hum, prime, tierce, quint, nominal and above
        partials: [
          [73.4, 0.75, 5], [73.7, 0.4, 4.6], [146.8, 1, 3.8], [147.5, 0.5, 3.4], [174.6, 0.75, 3.2], [220, 0.4, 2.6], [293.7, 0.75, 2.4],
          [367, 0.22, 1.5], [440, 0.28, 1.3], [587, 0.2, 0.9], [881, 0.08, 0.5],
        ],
        again: { count: 2, every: 2.1, fade: 0.8 },
      },
      { from: 'noise', length: 0.07, volume: 0.3, filters: [low(900)], again: { count: 2, every: 2.1, fade: 0.8 } },
      { from: 'noise', color: 'brown', at: 0.4, length: 4.6, rise: 1.3, hold: 0.5, volume: 0.35, filters: [low([[0, 90], [1.8, 260], [4, 110]])], flutter: [5, 0.6] },
    ],
  },
  // A ruffle and two strokes of a field drum
  regionTaken: {
    loud: -25, variants: 3, vary: [0.03, 0.1], most: 1, gap: 2500, far: 0.3,
    layers: [
      { from: 'noise', length: 0.07, volume: 0.28, filters: [band(1700, 0.6)], again: { count: 5, every: 0.055, loose: 0.12, fade: 1.12 } },
      { from: 'body', length: 0.09, volume: 0.22, partials: [[190, 1, 0.08], [345, 0.5, 0.05]], again: { count: 5, every: 0.055, loose: 0.12, fade: 1.12 } },
      { from: 'noise', at: 0.31, length: 0.2, volume: 0.6, filters: [band(1500, 0.5)], again: { count: 2, every: 0.27, fade: 1.1 } },
      { from: 'body', at: 0.31, length: 0.4, volume: 0.95, partials: [[146.8, 1, 0.34], [221, 0.5, 0.22], [310, 0.25, 0.12]], again: { count: 2, every: 0.27, fade: 1.1 } },
    ],
  },
  // Something heavy falls, a street away
  regionLost: {
    loud: -24, variants: 3, vary: [0.03, 0.1], most: 1, gap: 2500, far: 0.4,
    layers: [
      { from: 'body', length: 0.9, volume: 0.9, partials: [[110, 1, 0.7], [165, 0.6, 0.45], [233, 0.4, 0.3], [330, 0.25, 0.16]] },
      { from: 'body', at: 0.36, length: 1.3, volume: 1, partials: [[73.4, 1, 1.2], [110, 0.7, 0.8], [155, 0.45, 0.4], [220, 0.35, 0.3], [311, 0.18, 0.15]] },
      { from: 'noise', length: 0.09, volume: 0.6, filters: [low(1100)], again: { count: 2, every: 0.36 } },
      { from: 'noise', color: 'brown', at: 0.36, length: 1.5, rise: 0.05, volume: 0.75, filters: [low([900, 160])], flutter: [6, 0.5] },
    ],
  },
  // Guns behind the horizon
  battleStarts: {
    loud: -21, variants: 3, vary: [0.06, 0.15], most: 1, gap: 4000, far: 0.45,
    layers: [
      { from: 'tone', wave: 'sine', length: 0.5, rise: 0.012, volume: 0.8, pitch: [88, 36], drive: 1.8, again: { count: 6, every: 0.36, loose: 0.7, fade: 0.93 } },
      { from: 'noise', color: 'brown', length: 0.55, rise: 0.015, volume: 1, filters: [low([1100, 170])], again: { count: 6, every: 0.36, loose: 0.7, fade: 0.93 } },
      { from: 'noise', color: 'brown', at: 0.2, length: 3, rise: 0.7, hold: 0.7, volume: 0.5, filters: [low(190)], flutter: [8, 0.6] },
    ],
  },

  /* ---------- The battle ---------- */

  rifle: {
    loud: -21, variants: 5, vary: [0.07, 0.18], most: 3, gap: 60, far: 0.16,
    layers: [
      { from: 'noise', length: 0.02, volume: 1, filters: [high(900), low(6500)], drive: 2, again: { count: 6, every: 0.085, loose: 0.75, fade: 0.93 } },
      { from: 'noise', length: 0.11, volume: 0.75, filters: [low([3600, 420])], drive: 1.6, again: { count: 6, every: 0.085, loose: 0.75, fade: 0.93 } },
      { from: 'tone', wave: 'sine', length: 0.09, volume: 0.5, pitch: [230, 80], again: { count: 6, every: 0.085, loose: 0.75, fade: 0.93 } },
      ...echo(0.3, 0.9, [1500, 320], 0.12),
    ],
  },
  machineGun: {
    loud: -21, variants: 5, vary: [0.05, 0.15], most: 2, gap: 80, far: 0.14,
    layers: [
      { from: 'noise', length: 0.016, volume: 1, filters: [high(700), low(5600)], drive: 2, again: { count: 11, every: 0.071, loose: 0.08 } },
      { from: 'noise', length: 0.062, volume: 0.9, filters: [low([2600, 380])], drive: 1.6, again: { count: 11, every: 0.071, loose: 0.08 } },
      { from: 'tone', wave: 'sine', length: 0.06, volume: 0.75, pitch: [175, 68], again: { count: 11, every: 0.071, loose: 0.08 } },
      { from: 'body', at: 0.028, length: 0.03, volume: 0.13, partials: [[1240, 1, 0.02], [2050, 0.6, 0.014]], again: { count: 11, every: 0.071, loose: 0.1 } },
      ...echo(0.3, 1.1, [1100, 260], 0.2),
    ],
  },
  tankGun: {
    loud: -14, variants: 4, vary: [0.06, 0.12], most: 3, gap: 70, far: 0.24,
    layers: [
      { from: 'noise', length: 0.016, volume: 1, filters: [high(500), low(7000)], drive: 2.5 },
      { from: 'noise', length: 0.3, volume: 1, filters: [low([4200, 260])], drive: 2.6 },
      { from: 'tone', wave: 'sine', length: 0.45, volume: 1.1, pitch: [128, 40], drive: 2.2 },
      { from: 'body', at: 0.02, length: 0.4, volume: 0.1, partials: [[418, 1, 0.3], [893, 0.7, 0.2], [1377, 0.4, 0.13]] },
      ...echo(0.5, 1.5, [900, 170]),
    ],
  },
  howitzer: {
    loud: -13, variants: 4, vary: [0.06, 0.12], most: 3, gap: 70, far: 0.32,
    layers: [
      { from: 'noise', length: 0.02, volume: 0.6, filters: [low(3800)], drive: 2 },
      { from: 'noise', length: 0.5, rise: 0.004, hold: 0.04, volume: 1, filters: [low([1900, 150])], drive: 2.8 },
      { from: 'tone', wave: 'sine', length: 0.75, volume: 1.3, pitch: [92, 29], drive: 2.4 },
      ...echo(0.6, 2.1, [620, 120]),
    ],
  },
  // A shell on its way down
  whistle: {
    loud: -31, variants: 3, vary: [0.08, 0.15], most: 2, gap: 120, far: 0.2,
    layers: [
      { from: 'tone', wave: 'sine', length: 1, rise: 0.72, volume: 0.5, pitch: [[0, 1650], [0.4, 1380], [1, 560]], flutter: [23, 0.3] },
      { from: 'noise', length: 1, rise: 0.78, volume: 0.9, filters: [band([[0, 2300], [0.4, 1800], [1, 700]], 5)] },
    ],
  },
  impactGround: {
    loud: -18, variants: 5, vary: [0.08, 0.15], most: 3, gap: 60, far: 0.16,
    layers: [
      { from: 'noise', length: 0.24, volume: 1, filters: [low([2700, 200])], drive: 2 },
      { from: 'tone', wave: 'sine', length: 0.3, volume: 1.1, pitch: [105, 38], drive: 1.8 },
      { from: 'grains', at: 0.08, length: 0.85, rise: 0.05, volume: 0.42, rate: [150, 18], grain: 0.009, filters: [band(1100, 0.5), low(3200)] },
      ...echo(0.25, 0.8, [500, 140]),
    ],
  },
  impactArmor: {
    loud: -18, variants: 5, vary: [0.08, 0.15], most: 3, gap: 60, far: 0.2,
    layers: [
      { from: 'noise', length: 0.03, volume: 1, filters: [high(600), low(6000)], drive: 2 },
      { from: 'noise', length: 0.16, volume: 0.7, filters: [low([2600, 300])], drive: 1.8 },
      {
        from: 'body', length: 0.95, volume: 0.75, drive: 1.4,
        partials: [[214, 0.9, 0.4], [337, 1, 0.75], [611, 0.8, 0.6], [953, 0.6, 0.5], [1490, 0.42, 0.34], [2130, 0.2, 0.2], [2870, 0.09, 0.12]],
      },
      { from: 'tone', wave: 'sine', length: 0.22, volume: 0.9, pitch: [120, 48] },
    ],
  },
  explosion: {
    loud: -11, variants: 4, vary: [0.07, 0.1], most: 3, gap: 80, far: 0.3,
    layers: [
      { from: 'noise', length: 0.03, volume: 0.8, filters: [low(6500)], drive: 2.5 },
      { from: 'noise', length: 0.8, rise: 0.004, hold: 0.07, volume: 1, filters: [low([3600, 130])], drive: 3 },
      { from: 'noise', color: 'brown', at: 0.02, length: 1.4, rise: 0.02, volume: 1.1, filters: [low([900, 90])], drive: 2, flutter: [11, 0.4] },
      { from: 'tone', wave: 'sine', length: 0.95, volume: 1.3, pitch: [78, 26], drive: 2.4 },
      { from: 'grains', at: 0.22, length: 1.6, rise: 0.12, volume: 0.24, rate: [110, 10], grain: 0.01, filters: [band(1300, 0.5), low(3600)] },
      ...echo(0.5, 2.4, [520, 100], 0.1),
    ],
  },
  explosionFar: {
    loud: -21, variants: 4, vary: [0.1, 0.2], most: 3, gap: 120, far: 0.4,
    layers: [
      { from: 'noise', color: 'pink', length: 0.8, rise: 0.018, volume: 1.2, filters: [low([1050, 150])], drive: 1.8 },
      { from: 'tone', wave: 'sine', length: 0.7, rise: 0.015, volume: 0.6, pitch: [70, 32], drive: 2 },
      ...echo(0.6, 2, [260, 90], 0.12),
    ],
  },
  // It comes in, passes and goes, and the pitch of its engine falls
  plane: {
    loud: -21, variants: 3, vary: [0.07, 0.12], most: 2, gap: 300, far: 0.18,
    layers: [
      {
        from: 'tone', wave: 'saw', length: 2.6, rise: 0.75, hold: 0.12, volume: 0.6, pitch: [[0, 104], [0.6, 102], [0.95, 84], [2.6, 78]], flutter: [27, 0.35],
        filters: [low([[0, 500], [0.75, 2100], [1.1, 900], [2.6, 260]])],
      },
      {
        from: 'tone', wave: 'saw', length: 2.6, rise: 0.75, hold: 0.12, volume: 0.45, pitch: [[0, 157], [0.6, 154.5], [0.95, 127], [2.6, 118]], flutter: [23, 0.35],
        filters: [low([[0, 500], [0.75, 1900], [1.1, 800], [2.6, 240]])],
      },
      { from: 'noise', color: 'pink', length: 2.4, rise: 0.78, volume: 0.6, filters: [band([[0, 500], [0.8, 1300], [1.2, 700], [2.4, 300]], 0.7)], flutter: [27, 0.4] },
    ],
  },
  // A diesel under load, and the links of the tracks
  engine: {
    loud: -26, variants: 4, vary: [0.08, 0.15], most: 2, gap: 200, far: 0.1,
    layers: [
      { from: 'tone', wave: 'saw', length: 1.7, rise: 0.18, hold: 0.55, volume: 0.8, pitch: [[0, 38], [0.4, 52], [1, 49], [1.7, 36]], filters: [low(750), { kind: 'peak', at: 210, q: 0.9, gain: 8 }], drive: 2.4, flutter: [12, 0.35] },
      { from: 'noise', color: 'brown', length: 1.7, rise: 0.18, hold: 0.5, volume: 0.45, filters: [low(520)], flutter: [25, 0.6] },
      { from: 'body', length: 0.06, volume: 0.32, partials: [[470, 1, 0.04], [1130, 0.7, 0.03], [1910, 0.35, 0.02]], again: { count: 17, every: 0.088, loose: 0.3, fade: 0.97 } },
      { from: 'grains', length: 1.6, rise: 0.2, hold: 0.4, volume: 0.36, rate: 70, grain: 0.01, filters: [band(850, 0.6)] },
    ],
  },
  // A gun on its carriage, pulled over a field
  wheels: {
    loud: -28, variants: 3, vary: [0.08, 0.15], most: 2, gap: 200, far: 0.08,
    layers: [
      { from: 'noise', color: 'brown', length: 1.5, rise: 0.2, hold: 0.5, volume: 0.8, filters: [low(620)], flutter: [9, 0.7] },
      { from: 'grains', length: 1.45, rise: 0.15, hold: 0.45, volume: 0.6, rate: 85, grain: 0.009, filters: [band(900, 0.6), low(2600)] },
      { from: 'body', at: 0.08, length: 0.12, volume: 0.45, partials: [[238, 1, 0.1], [522, 0.6, 0.06], [1180, 0.25, 0.03]], again: { count: 7, every: 0.19, loose: 0.7, fade: 0.94 } },
    ],
  },
  // Light guns against a plane, up on a hill
  flak: {
    loud: -23, variants: 4, vary: [0.06, 0.15], most: 2, gap: 150, far: 0.26,
    layers: [
      { from: 'noise', length: 0.13, volume: 0.9, filters: [low([2400, 300])], drive: 1.8, again: { count: 6, every: 0.13, loose: 0.35, fade: 0.95 } },
      { from: 'tone', wave: 'sine', length: 0.13, volume: 0.8, pitch: [205, 74], drive: 1.6, again: { count: 6, every: 0.13, loose: 0.35, fade: 0.95 } },
      ...echo(0.35, 1.1, [900, 220], 0.15),
    ],
  },
  boots: {
    loud: -29, variants: 4, vary: [0.06, 0.18], most: 2, gap: 120, far: 0.08,
    layers: [
      { from: 'grains', length: 0.12, rise: 0.012, volume: 0.9, rate: 210, grain: 0.007, filters: [band(1050, 0.6), low(3000)], again: { count: 4, every: 0.21, loose: 0.16, fade: 0.9 } },
      { from: 'tone', wave: 'sine', length: 0.09, rise: 0.006, volume: 0.5, pitch: [105, 64], again: { count: 4, every: 0.21, loose: 0.16, fade: 0.9 } },
      { from: 'noise', color: 'brown', length: 0.1, rise: 0.01, volume: 0.5, filters: [low(480)], again: { count: 4, every: 0.21, loose: 0.16, fade: 0.9 } },
    ],
  },
  // A blast, steel that comes down, and a fire
  destroyed: {
    loud: -12, variants: 4, vary: [0.06, 0.1], most: 2, gap: 120, far: 0.3,
    layers: [
      { from: 'noise', length: 0.6, hold: 0.05, volume: 1, filters: [low([4000, 170])], drive: 3 },
      { from: 'tone', wave: 'sine', length: 0.8, volume: 1.3, pitch: [96, 29], drive: 2.4 },
      { from: 'body', at: 0.03, length: 0.9, volume: 0.3, partials: [[187, 1, 0.7], [421, 0.8, 0.5], [733, 0.6, 0.4], [1260, 0.3, 0.25]], drive: 1.5 },
      { from: 'body', at: 0.5, length: 0.4, volume: 0.17, partials: [[352, 1, 0.3], [868, 0.7, 0.2], [1530, 0.4, 0.12]], again: { count: 4, every: 0.23, loose: 0.8, fade: 0.68 } },
      { from: 'grains', at: 0.25, length: 2.3, rise: 0.3, volume: 0.22, rate: [90, 24], grain: 0.008, filters: [band(1500, 0.5), low(3800)] },
      ...echo(0.5, 2.2, [560, 110], 0.1),
    ],
  },
  // The next side: two strokes on a big muffled drum
  turn: {
    loud: -24, variants: 2, vary: [0.02, 0.08], most: 1, gap: 400, far: 0.4,
    layers: [
      { from: 'body', length: 0.9, volume: 0.6, partials: [[73.4, 1, 0.8], [110, 0.7, 0.5], [147, 0.5, 0.35], [220, 0.35, 0.2], [294, 0.2, 0.12]] },
      { from: 'body', at: 0.26, length: 1.2, volume: 1, partials: [[73.4, 1, 1.1], [110, 0.7, 0.7], [147, 0.5, 0.45], [220, 0.35, 0.25], [294, 0.2, 0.15]] },
      { from: 'noise', length: 0.05, volume: 0.45, filters: [low(1300)], again: { count: 2, every: 0.26, fade: 1.3 } },
    ],
  },
  // Pinned on: a small bright ring in D, and the clasp
  medal: {
    loud: -26, variants: 2, vary: [0, 0.08], most: 2, gap: 150, far: 0.35,
    layers: [
      { from: 'noise', length: 0.014, volume: 0.35, filters: [band(2100, 1)] },
      { from: 'body', length: 1.7, volume: 0.6, partials: [[587, 0.6, 1.5], [1175, 1, 1.4], [1762, 0.45, 1], [2350, 0.2, 0.7], [2960, 0.08, 0.4]] },
      { from: 'body', at: 0.13, length: 1.6, volume: 0.45, partials: [[880, 1, 1.4], [1762, 0.5, 0.9], [2637, 0.15, 0.5]] },
    ],
  },
} as const satisfies Readonly<Record<string, Sound>>;
