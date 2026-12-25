import { registerSW } from 'virtual:pwa-register';
import { count } from './analytics';
import { desktop } from './desktop';

/** Chrome's and Edge's offer to install the game. Safari and Firefox never make one. */
interface InstallOffer extends Event {
  prompt(): Promise<unknown>;
}

const HOUR_MS = 3_600_000;

let offer: InstallOffer | null = null;
let ready = false;
let changed: () => void = () => {};

// The desktop app has all files at hand and gets new versions as a whole.
const reload = desktop ? () => {} : registerSW({
  onNeedRefresh() {
    ready = true;
    changed();
  },
  onRegisteredSW(_, registration) {
    // A game can stay open for days. Being offline is no news here.
    if (registration) setInterval(() => void registration.update().catch(() => {}), HOUR_MS);
  },
});

addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  offer = event as InstallOffer;
  changed();
});
addEventListener('appinstalled', () => {
  offer = null;
  count('app_install', {});
  changed();
});

export const canInstall = (): boolean => offer !== null;
export const updateReady = (): boolean => ready;

/** Calls back whenever one of the two above changes. */
export function onAppChange(listener: () => void): void {
  changed = listener;
}

export function install(): void {
  // The browser accepts each offer only once.
  const taken = offer;
  offer = null;
  changed();
  void taken?.prompt();
}

/** Switches to the new version, which reloads the page. The campaign goes on from its save. */
export function update(): void {
  void reload();
}
