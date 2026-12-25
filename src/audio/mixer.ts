/*
 * Where all sound comes together: music and effects each have their volume and their share of the same reverb. At
 * the end a limiter keeps ten explosions at once from tearing the speakers.
 */

export interface Bus {
  /** Close by. */
  readonly near: AudioNode;
  /** Through the reverb. */
  readonly far: AudioNode;
}

export interface Mixer {
  readonly context: BaseAudioContext;
  readonly music: Bus;
  readonly effects: Bus;
  setVolume(channel: 'master' | 'music' | 'effects', gain: number): void;
  setHall(buffer: AudioBuffer): void;
  /** Turns the music down for a moment, from a time on, in seconds. */
  duck(from: number, seconds: number): void;
}

/** The orchestra is recorded quietly, so that everybody can play at once. */
const ORCHESTRA = 2.6;
/** Guns have to be heard over it. */
const ACTION = 1.8;
/** Nothing gets over -1 dB. */
const CEILING = 0.89;
const THRESHOLD = -6;
const RATIO = 12;

/** The compressor of the browser makes everything louder to make up for what it takes away. This is how much, by the standard. */
const makeup = (): number => 10 ** ((-(THRESHOLD - THRESHOLD / RATIO) * 0.6) / 20);

/** Straight up to 0.7, then it bends and never gets over the ceiling. */
export function ceilingCurve(): Float32Array<ArrayBuffer> {
  const knee = 0.7;
  return Float32Array.from({ length: 4097 }, (_, i) => {
    const x = (i / 2048 - 1) * 2;
    const size = Math.abs(x);
    return Math.sign(x) * (size <= knee ? size : knee + (CEILING - knee) * Math.tanh((size - knee) / (CEILING - knee)));
  });
}

export function createMixer(context: BaseAudioContext): Mixer {
  const gain = (value: number, ...to: readonly AudioNode[]): GainNode => {
    const node = context.createGain();
    node.gain.value = value;
    for (const each of to) node.connect(each);
    return node;
  };

  const ceiling = context.createWaveShaper();
  ceiling.curve = ceilingCurve();
  ceiling.connect(context.destination);
  // The curve covers twice the usual range, so it gets half.
  const trim = gain(0.5 / makeup(), ceiling);
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = THRESHOLD;
  limiter.knee.value = 0;
  limiter.ratio.value = RATIO;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.18;
  limiter.connect(trim);

  // Silent until the volumes are set.
  const master = gain(0, limiter);
  const hall = context.createConvolver();
  hall.connect(gain(1, master));

  const inputs = (to: Bus, loud: number): Bus & { readonly near: GainNode; readonly far: GainNode } => ({ near: gain(loud, to.near), far: gain(loud, to.far) });
  const bus = (): Bus & { readonly volumes: readonly GainNode[] } => {
    const [near, far] = [gain(0, master), gain(0, hall)];
    return { near, far, volumes: [near, far] };
  };
  const [music, effects] = [bus(), bus()];
  const [orchestra, action] = [inputs(music, ORCHESTRA), inputs(effects, ACTION)];

  return {
    context,
    music: orchestra,
    effects: action,
    setVolume(channel, value) {
      const nodes = { master: [master], music: music.volumes, effects: effects.volumes }[channel];
      // At once would crack.
      for (const node of nodes) node.gain.setTargetAtTime(value, context.currentTime, 0.03);
    },
    setHall(buffer) {
      hall.buffer = buffer;
    },
    duck(from, seconds) {
      for (const { gain: level } of [orchestra.near, orchestra.far]) {
        level.cancelScheduledValues(from);
        level.setTargetAtTime(ORCHESTRA * 0.1, from, 0.12);
        level.setTargetAtTime(ORCHESTRA, from + seconds, 1.1);
      }
    },
  };
}
