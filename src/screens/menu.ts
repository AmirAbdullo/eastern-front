import { canInstall, install, onAppChange, update, updateReady } from '../pwa';
import { part } from '../render/parts';
import { listenForClicks } from '../sound';
import { t } from '../text';
import { currentCampaign } from './campaign';
import './help';
import { savesWork } from './saves';
import { showSwitches } from './settings';

const menu = document.querySelector<HTMLElement>('#menu')!;
const button = part<HTMLButtonElement>(menu, 'menu-button');
const list = part(menu, 'menu-list');
const toCampaign = part(menu, 'to-campaign');
const installButton = part(menu, 'install');
const updateButton = part(menu, 'update');

/** An update reloads the page, which must not cost the player a campaign the browser cannot keep. */
const mayUpdate = (): boolean => updateReady() && (savesWork() || !currentCampaign());

function refresh(): void {
  toCampaign.hidden = currentCampaign() === null;
  installButton.hidden = !canInstall();
  updateButton.hidden = !mayUpdate();
  showSwitches();
  button.classList.toggle('news', mayUpdate());
  button.setAttribute('aria-label', t(mayUpdate() ? 'menu.labelUpdate' : 'menu.label'));
}

function open(isOpen: boolean): void {
  if (isOpen) refresh();
  list.hidden = !isOpen;
  button.setAttribute('aria-expanded', String(isOpen));
}

/** Marks where the player is. Called whenever another screen opens. */
export function showPlace(address: string): void {
  open(false);
  refresh();
  for (const link of list.querySelectorAll('a')) {
    if (link.hash === `#${address}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

button.addEventListener('click', () => open(list.hidden !== false));
list.addEventListener('click', (event) => {
  // The menu stays open for a switch, so the player sees what it does.
  if (!(event.target as Element).closest('.toggle')) open(false);
});
document.addEventListener('pointerdown', (event) => {
  if (!menu.contains(event.target as Node)) open(false);
});
menu.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || list.hidden) return;
  open(false);
  button.focus();
});
menu.addEventListener('focusout', (event) => {
  if (event.relatedTarget && !menu.contains(event.relatedTarget as Node)) open(false);
});

listenForClicks();

installButton.addEventListener('click', install);
updateButton.addEventListener('click', update);
onAppChange(() => {
  const before = button.classList.contains('news');
  refresh();
  if (!before && mayUpdate()) part(menu, 'menu-news').textContent = t('menu.updateReady');
});
