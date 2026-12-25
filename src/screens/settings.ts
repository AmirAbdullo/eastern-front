import { closeFromOutside } from '../render/dialogs';
import { setIcon } from '../render/icons';
import { followMotion, motion, setMotion, type Motion } from '../render/motion';
import { part, showSwitch } from '../render/parts';
import { isMuted, setMuted, setVolume, volumes, type Channel } from '../sound';
import { t } from '../text';
import { desktop } from '../desktop';
import { pausesForBattles, switchPause } from './pausing';
import { scrollsAtEdge, switchEdgeScrolling } from './steering';
import { hintsOn, switchHints } from './teacher';

const dialog = document.querySelector<HTMLDialogElement>('#settings')!;
const all = (action: string) => [...document.querySelectorAll<HTMLButtonElement>(`[data-action=${action}]`)];

const sound = all('toggle-sound');
const pause = all('pause-for-battles');
const hints = all('toggle-hints');
const fullscreen = all('toggle-fullscreen');
const edges = all('toggle-edges');
const motions = [...dialog.querySelectorAll<HTMLInputElement>('[data-action=set-motion]')];
const sliders = [...dialog.querySelectorAll<HTMLInputElement>('[data-channel]')];

// Before the first screen shows, so that it comes in the way the player wants it.
followMotion();

/** Shows how everything is set, here and in the menu. */
export function showSwitches(): void {
  for (const button of sound) {
    showSwitch(button, !isMuted());
    setIcon(button, isMuted() ? 'soundOff' : 'soundOn');
  }
  for (const button of pause) showSwitch(button, pausesForBattles());
  for (const button of hints) showSwitch(button, hintsOn());
  for (const button of edges) showSwitch(button, scrollsAtEdge());
  for (const input of motions) input.checked = input.value === motion();
  for (const button of fullscreen) {
    showSwitch(button, desktop ? desktop.isFullscreen() : document.fullscreenElement !== null);
    // A page inside another one may not have it.
    button.hidden = !desktop && !document.fullscreenEnabled;
  }
  const levels = volumes();
  for (const slider of sliders) {
    const value = Math.round(levels[slider.dataset.channel as Channel] * 100);
    slider.value = String(value);
    showLevel(slider);
    slider.closest('label')!.classList.toggle('muted', isMuted());
  }
}

function showLevel(slider: HTMLInputElement): void {
  slider.style.setProperty('--share', String(Number(slider.value) / 100));
  slider.setAttribute('aria-valuetext', t('settings.percent', { percent: slider.value }));
  slider.closest('label')!.querySelector('output')!.textContent = slider.value;
}

const switches = [
  [sound, () => setMuted(!isMuted())],
  [pause, () => switchPause(!pausesForBattles())],
  [hints, () => switchHints(!hintsOn())],
  [edges, () => switchEdgeScrolling(!scrollsAtEdge())],
  [fullscreen, () => {
    // It can be refused, for example inside a frame. Then nothing changes.
    if (desktop) desktop.toggleFullscreen();
    else if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  }],
] as const;
for (const [buttons, change] of switches) {
  for (const button of buttons) {
    button.addEventListener('click', () => {
      change();
      showSwitches();
    });
  }
}
document.addEventListener('fullscreenchange', showSwitches);
desktop?.onFullscreen(showSwitches);

for (const slider of sliders) {
  slider.addEventListener('input', () => {
    setVolume(slider.dataset.channel as Channel, Number(slider.value) / 100);
    showLevel(slider);
  });
}

for (const input of motions) input.addEventListener('change', () => setMotion(input.value as Motion));

/** Nobody waits longer than this for the part about the graphics, in milliseconds. */
const PATIENCE = 400;
/** It is with the map, which the start screen does not wait for. Offline before it was ever loaded, the rest has to do. */
const loadGraphics = (): Promise<void> => import('./graphicsSettings').then(({ showGraphics }) => showGraphics()).catch(() => {});

for (const opener of all('open-settings')) {
  opener.addEventListener('click', () => {
    showSwitches();
    // Not before it is there, or everything else would jump down.
    void Promise.race([loadGraphics(), new Promise((done) => { setTimeout(done, PATIENCE); })]).then(() => {
      if (!dialog.open) dialog.showModal();
    });
  });
}
part(dialog, 'close').addEventListener('click', () => dialog.close());
closeFromOutside(dialog);
