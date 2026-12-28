import { desktop } from '../desktop';
import { closeFromOutside } from '../render/dialogs';
import { element, part } from '../render/parts';
import { t } from '../text';

const help = document.querySelector<HTMLDialogElement>('#help')!;
const tabs = [...help.querySelectorAll<HTMLButtonElement>('[role=tab]')];

/** Keys, and the text for what they do. Several keys next to each other do it together or one by one. */
const KEYS: readonly (readonly [keys: readonly string[], does: string])[] = [
  [['W', 'A', 'S', 'D'], 'steer'], [['Arrows'], 'arrows'], [['Space'], 'pause'], [['1', '5'], 'speed'], [['G'], 'army'], [['N'], 'idle'], [['Enter'], 'enter'], [['M'], 'join'], [['H'], 'halt'],
  [['P'], 'production'], [['F'], 'focuses'], [['R'], 'politics'], [['O'], 'overview'], [['V'], 'mapMode'], [['+', '−'], 'zoom'], [['Esc'], 'escape'],
  ...(desktop ? [[['F11'], 'fullscreen']] as const : []),
];
part(help, 'keys').append(...KEYS.map(([keys, does]) => {
  const row = element('div', '');
  const names = element('dt', '');
  keys.forEach((key, i) => names.append(...(i > 0 ? [does === 'speed' ? t('keys.to') : ' '] : []), element('kbd', '', t(`key.${key}`))));
  row.append(names, element('dd', '', t(`keys.${does}`)));
  return row;
}));

function show(tab: HTMLButtonElement): void {
  for (const one of tabs) {
    one.setAttribute('aria-selected', String(one === tab));
    one.tabIndex = one === tab ? 0 : -1;
    help.querySelector<HTMLElement>(`#${one.getAttribute('aria-controls')}`)!.hidden = one !== tab;
  }
  part(help, 'manual').scrollTop = 0;
}

for (const tab of tabs) tab.addEventListener('click', () => show(tab));
part(help, 'tabs').addEventListener('keydown', (event) => {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (step === undefined) return;
  const next = tabs[(tabs.findIndex((tab) => tab.tabIndex === 0) + step + tabs.length) % tabs.length]!;
  show(next);
  next.focus();
  event.preventDefault();
});
show(tabs[0]!);

for (const opener of document.querySelectorAll('[data-action=open-help]')) {
  opener.addEventListener('click', () => {
    // Whoever asks in the middle of a battle wants to read about battles.
    show(tabs[location.hash === '#battle' || location.hash === '#practice' ? 1 : 0]!);
    help.showModal();
  });
}
part(help, 'close-help').addEventListener('click', () => help.close());
closeFromOutside(help);
