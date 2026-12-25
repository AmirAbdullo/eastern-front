import { closeFromOutside } from '../render/dialogs';
import { setIcon } from '../render/icons';
import { part, showSwitch } from '../render/parts';
import { t } from '../text';
import { desktop } from '../desktop';
import { isMuted, setMuted, setVolume, volumes, type Channel } from './adapters';
import { pausesForBattles, switchPause } from './campaign';
import { hintsOn, switchHints } from './teacher';

const dialog = document.querySelector<HTMLDialogElement>('#settings')!;
const all = (action: string) => [...document.querySelectorAll<HTMLButtonElement>(`[data-action=${action}]`)];

const sound = all('toggle-sound');
const pause = all('pause-for-battles');
const hints = all('toggle-hints');
const fullscreen = all('toggle-fullscreen');
const sliders = [...dialog.querySelectorAll<HTMLInputElement>('[data-channel]')];

/** Shows how everything is set, here and in the menu. */
export function showSwitches(): void {
  for (const button of sound) {
    showSwitch(button, !isMuted());
    setIcon(button, isMuted() ? 'soundOff' : 'soundOn');
  }
  for (const button of pause) showSwitch(button, pausesForBattles());
  for (const button of hints) showSwitch(button, hintsOn());
  for (const button of fullscreen) {
    showSwitch(button, desktop ? desktop.isFullscreen() : document.fullscreenElement !== null);
    // iPhones have no full screen for pages.
    (button.closest('section') ?? button).hidden = !desktop && !document.fullscreenEnabled;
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

for (const opener of all('open-settings')) {
  opener.addEventListener('click', () => {
    showSwitches();
    dialog.showModal();
  });
}
part(dialog, 'close').addEventListener('click', () => dialog.close());
closeFromOutside(dialog);
