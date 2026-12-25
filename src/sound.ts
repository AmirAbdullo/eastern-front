import type { stings } from '../data/music';
import { sounds, type Sound } from '../data/sounds';
import { createBank, type Bank } from './audio/bank';
import type { EffectName } from './audio/effects';
import { createMixer, type Mixer } from './audio/mixer';
import { createPlayer, playersOf, playSting, type Player } from './audio/player';
import { gainOf, isMuted, keepMuted, keepVolume, volumes, type Channel } from './audio/volumes';

export { isMuted, volumes, type Channel, type Volumes } from './audio/volumes';

/*
 * The only part of the sound that the rest of the game talks to. Sounds are recipes in data/sounds.ts, the music is
 * written in data/music.ts, and src/audio/ makes them heard. docs/sound.md has the whole picture.
 */

type StingName = keyof typeof stings;
const STINGS: Readonly<Record<StingName, true>> = { victory: true, defeat: true, battleWon: true, battleLost: true };
/** What some sounds were called before. */
const OLD_NAMES = {
  move: 'march', shot: 'tankGun', battle: 'battleStarts', strike: 'plane', won: 'victory', lost: 'defeat',
} as const satisfies Readonly<Record<string, EffectName | StingName>>;
export type SoundName = EffectName | StingName | keyof typeof OLD_NAMES;

export interface PlayOptions {
  /** From -1, left, to 1, right. */
  readonly pan?: number;
  /** 1 is as loud as usual. */
  readonly strength?: number;
  /** Seconds to wait. */
  readonly delay?: number;
}

/** What is on the screen. `war` is the campaign while the player is at war. */
export type Scene = 'title' | 'campaign' | 'war' | 'battle' | 'silent';

/** Our sounds have nothing above 16 kHz. Fewer samples cost less work and less memory. */
const RATE = 32_000;
/** Seconds that are made at once. A click may be this late, and longer stretches are less work. */
const LATENCY = 0.03;
const PUMP_MS = 200;
/** Without music, the audio sleeps when nothing has been heard for so long. */
const REST_MS = 6000;
/** No more than this at once, however much goes on. */
const MOST_VOICES = 22;
const INTERFACE: readonly EffectName[] = ['click', 'hover', 'open', 'close', 'stamp', 'type', 'error', 'order'];
const BATTLE: readonly EffectName[] = [
  'tankGun', 'rifle', 'machineGun', 'howitzer', 'impactGround', 'impactArmor', 'explosion', 'destroyed', 'engine', 'boots', 'wheels', 'flak', 'turn', 'whistle', 'plane',
];
const CAMPAIGN: readonly EffectName[] = ['march', 'battleStarts', 'regionTaken', 'regionLost', 'factoryDone', 'focusDone', 'warDeclared'];

interface Engine {
  readonly context: AudioContext;
  readonly mixer: Mixer;
  readonly bank: Bank;
}

let engine: Engine | null = null;
let scene: Scene = 'silent';
let tension = 0;
/** What plays now, and what is on its way out. */
let player: Player | null = null;
let playing: Scene = 'silent';
let leaving: Player[] = [];
let timer = 0;
/** Whether the audio should be awake. */
let up = false;
let busyUntil = 0;
let voices = 0;
/** For each sound, when it started last, and how many of it can be heard. */
const heard = new Map<EffectName, { at: number; count: number }>();

/* ---------- On and off ---------- */

const audible = (): boolean => !isMuted() && volumes().master > 0;
const musical = (): boolean => audible() && volumes().music > 0;

/** Browsers only allow sound after the first click or key, so everything starts with it. */
function start(): Engine | null {
  if (engine) return engine;
  if (!audible() || typeof AudioContext === 'undefined' || !navigator.userActivation?.hasBeenActive) return null;
  const context = new AudioContext({ sampleRate: RATE, latencyHint: LATENCY });
  const mixer = createMixer(context);
  const bank = createBank(context, mixer.setHall);
  engine = { context, mixer, bank };
  for (const channel of ['master', 'music', 'effects'] as const) mixer.setVolume(channel, gainOf(volumes()[channel]));
  // The last one asked for is made first: what the player hears next, and everything else while nobody waits.
  bank.hurry(Object.keys(sounds) as EffectName[], ['bell', ...playersOf('title'), ...playersOf('battle')]);
  bank.hurry(CAMPAIGN, []);
  hurryForScene();
  return engine;
}

function hurryForScene(): void {
  if (!engine) return;
  engine.bank.hurry([...INTERFACE, ...(scene === 'battle' ? BATTLE : [])], scene !== 'silent' && musical() ? playersOf(scene) : []);
}

/** Wakes the audio up or sends it to sleep, whatever fits. While it sleeps it costs nothing at all. */
function wake(): void {
  const awake = audible() && !document.hidden && (musical() || leaving.length > 0 || performance.now() < busyUntil);
  if (awake) start();
  if (!engine) return;
  const { context, mixer } = engine;
  if (awake !== up) {
    up = awake;
    // It goes quiet first, or it would end with a crack.
    mixer.setVolume('master', awake ? gainOf(volumes().master) : 0);
    if (!awake) setTimeout(() => !up && void context.suspend(), 180);
  }
  if (awake && context.state !== 'running') void context.resume();
  if (awake && !timer) timer = window.setInterval(pump, PUMP_MS);
  if (!awake) {
    clearInterval(timer);
    timer = 0;
  }
}

/** Keeps the music going and follows the scene. */
function pump(): void {
  if (!engine || engine.context.state !== 'running') {
    wake();
    return;
  }
  const { context, mixer, bank } = engine;
  leaving = leaving.filter((each) => {
    each.pump();
    return !each.gone();
  });
  const wanted = musical() ? scene : 'silent';
  const sameMusic = wanted === playing || (isCampaign(wanted) && isCampaign(playing));
  if (!sameMusic && (wanted === 'silent' || bank.has(playersOf(wanted)))) {
    // Into a battle it goes fast. Back to the map there is time to breathe.
    const seconds = wanted === 'battle' ? 1.6 : 2.6;
    const pause = playing === 'silent' ? 0.15 : wanted === 'battle' ? 0.9 : 2;
    if (player) {
      player.leave(seconds);
      leaving.push(player);
    }
    player = wanted === 'silent' ? null : createPlayer(mixer, bank, wanted, tension, context.currentTime + pause, crypto.getRandomValues(new Uint32Array(1))[0]!);
    playing = wanted;
  }
  if (player && wanted !== 'silent' && (wanted === playing || sameMusic)) {
    playing = wanted;
    player.set(wanted, tension);
  }
  player?.pump();
  wake();
}

const isCampaign = (name: Scene): boolean => name === 'campaign' || name === 'war';

/* ---------- For the rest of the game ---------- */

/** Says what is on the screen, so that the music fits. The tension of a battle goes from 0 to 1. */
export function setScene(next: Scene, tense = 0): void {
  tension = Math.min(Math.max(tense, 0), 1);
  if (next === scene) return;
  scene = next;
  hurryForScene();
  wake();
}

export function setVolume(channel: Channel, value: number): void {
  keepVolume(channel, value);
  // While the audio sleeps, the master stays shut until it wakes. The others have to know right away.
  if (up || channel !== 'master') engine?.mixer.setVolume(channel, gainOf(volumes()[channel]));
  wake();
}

export function setMuted(on: boolean): void {
  keepMuted(on);
  if (!on) hurryForScene();
  wake();
}

export function play(name: SoundName, { pan = 0, strength = 1, delay = 0 }: PlayOptions = {}): void {
  if (!audible() || volumes().effects === 0 || document.hidden) return;
  const ready = start();
  if (!ready) return;
  // Screen readers click without a pointer, so this may be the first sign of the player.
  wake();
  const real = Object.hasOwn(OLD_NAMES, name) ? OLD_NAMES[name as keyof typeof OLD_NAMES] : (name as EffectName | StingName);
  if (Object.hasOwn(STINGS, real)) startSting(ready, real as StingName, delay);
  else if (Object.hasOwn(sounds, real)) startEffect(ready, real as EffectName, pan, strength, delay);
}

/** Keeps the audio awake for as long as something can be heard. */
function stayAwake(seconds: number): void {
  busyUntil = Math.max(busyUntil, performance.now() + seconds * 1000 + REST_MS);
  wake();
}

function startEffect({ context, mixer, bank }: Engine, name: EffectName, pan: number, strength: number, delay: number): void {
  const { vary = [0, 0], most = 3, gap = 60, far = 0 }: Sound = sounds[name];
  const at = context.currentTime + Math.max(delay, 0);
  const before = heard.get(name) ?? { at: -Infinity, count: 0 };
  // The same again right away would only be louder. While the audio sleeps its clock stands still.
  if (context.state === 'running' && Math.abs(at - before.at) < gap / 1000) return;
  if (before.count >= most || voices >= MOST_VOICES) return;
  const buffer = bank.effect(name);
  if (!buffer) return;
  const other = (share: number): number => 1 + (Math.random() * 2 - 1) * share;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = other(vary[0]);
  const level = context.createGain();
  level.gain.value = strength * other(vary[1]);
  const place = context.createStereoPanner();
  place.pan.value = Math.min(Math.max(pan, -1), 1) * 0.8;
  source.connect(level).connect(place).connect(mixer.effects.near);
  if (far > 0) {
    const send = context.createGain();
    send.gain.value = far;
    place.connect(send).connect(mixer.effects.far);
  }
  const count = { at, count: before.count + 1 };
  heard.set(name, count);
  voices++;
  source.onended = () => {
    voices--;
    heard.set(name, { at: heard.get(name)!.at, count: heard.get(name)!.count - 1 });
    place.disconnect();
  };
  source.start(at);
  stayAwake(delay + buffer.duration);
}

function startSting({ context, mixer, bank }: Engine, name: StingName, delay: number): void {
  const seconds = playSting(mixer, bank, name, context.currentTime + 0.05 + Math.max(delay, 0), mixer.effects);
  stayAwake(delay + seconds + 2);
}

/** Buttons and links click, wherever they are, and what opens a window or closes one sounds like it. */
export function listenForClicks(): void {
  // Passive listeners first, so that the sound is there when the click itself comes.
  for (const type of ['pointerup', 'keydown'] as const) document.addEventListener(type, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', wake);
  document.addEventListener('click', ({ target }) => {
    const pressed = (target as Element).closest?.<HTMLElement>('button, a, summary, input[type=radio], input[type=checkbox], [role=button]');
    if (!pressed) return;
    const action = pressed.dataset.action ?? '';
    if (pressed.getAttribute('aria-disabled') === 'true') play('error');
    else play(action.startsWith('open-') ? 'open' : action.startsWith('close-') ? 'close' : 'click');
  });
  document.addEventListener('pointerover', ({ target, relatedTarget, pointerType }) => {
    if (pointerType !== 'mouse') return;
    const over = (target as Element).closest?.('button, a, summary, [role=button]');
    // Not again for the picture inside the button.
    if (over && !over.contains(relatedTarget as Node | null)) play('hover');
  });
}

/* ---------- The switch in the menu ---------- */

export const soundOn = (): boolean => !isMuted();

export function switchSound(on: boolean): void {
  setMuted(!on);
  if (on) play('click');
}
