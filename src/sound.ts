import { sounds } from '../data/sounds';

/** One tone or burst of noise. A sound is a few of them together. */
export interface Tone {
  /** Noise is filtered to the given pitch. */
  readonly wave: 'sine' | 'triangle' | 'sawtooth' | 'noise';
  /** Pitch in hertz, and what it slides to. */
  readonly from: number;
  readonly to?: number;
  /** Seconds from the start of the sound, and how long it lasts. */
  readonly at?: number;
  readonly length: number;
  /** From 0 to 1. */
  readonly volume: number;
}
export type Sound = readonly Tone[];
export type SoundName = keyof typeof sounds;

const KEY = 'eastern-front.sound';
const VOLUME = 0.35;
/** The same sound again within this many milliseconds would only be louder. */
const TOO_SOON = 60;

let on = kept();
let audio: { context: AudioContext; out: GainNode; noise: AudioBuffer } | null = null;
const played = new Map<SoundName, number>();

function kept(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function soundOn(): boolean {
  return on;
}

export function switchSound(next: boolean): void {
  on = next;
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Without storage the choice lasts until the page is closed.
  }
  if (on) play('click');
  else void audio?.context.suspend();
}

/** Browsers only allow sound after the first click or key, so the synthesizer starts with it. */
function start(): typeof audio {
  if (audio) return audio;
  if (typeof AudioContext === 'undefined' || !navigator.userActivation?.hasBeenActive) return null;
  const context = new AudioContext();
  const out = context.createGain();
  out.gain.value = VOLUME;
  out.connect(context.destination);
  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return (audio = { context, out, noise });
}

export function play(name: SoundName): void {
  const now = performance.now();
  if (!on || document.hidden || now - (played.get(name) ?? -Infinity) < TOO_SOON) return;
  const ready = start();
  if (!ready) return;
  played.set(name, now);
  if (ready.context.state !== 'running') void ready.context.resume();
  for (const tone of sounds[name] as Sound) playTone(ready, tone);
}

function playTone({ context, out, noise }: NonNullable<typeof audio>, tone: Tone): void {
  const { wave, from, to = from, at = 0, length, volume } = tone;
  const start = context.currentTime + at;
  const end = start + length;
  // Quick in and slow out, or every tone would start and end with a crack.
  const level = context.createGain();
  level.gain.setValueAtTime(0, start);
  level.gain.linearRampToValueAtTime(volume, start + Math.min(0.01, length / 4));
  level.gain.exponentialRampToValueAtTime(0.001, end);
  level.connect(out);

  const slide = (pitch: AudioParam): void => {
    pitch.setValueAtTime(from, start);
    pitch.exponentialRampToValueAtTime(to, end);
  };
  let source: AudioScheduledSourceNode;
  if (wave === 'noise') {
    const buffer = context.createBufferSource();
    buffer.buffer = noise;
    buffer.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    slide(filter.frequency);
    buffer.connect(filter).connect(level);
    source = buffer;
  } else {
    const oscillator = context.createOscillator();
    oscillator.type = wave;
    slide(oscillator.frequency);
    oscillator.connect(level);
    source = oscillator;
  }
  source.start(start);
  source.stop(end);
}

/** Buttons and links click, wherever they are. */
export function listenForClicks(): void {
  document.addEventListener('click', ({ target }) => {
    const pressed = (target as Element).closest('button, a, input[type=radio]');
    if (pressed && pressed.getAttribute('aria-disabled') !== 'true') play('click');
  });
}
