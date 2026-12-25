import { version } from '../../package.json';
import { allowCounting, canCount, countingAllowed } from '../analytics';
import { part, showSwitch } from '../render/parts';
import { t } from '../text';

const about = document.querySelector<HTMLElement>('#about')!;
const consent = document.querySelector<HTMLElement>('#title .consent')!;
const toggle = part<HTMLButtonElement>(about, 'toggle-statistics');
const settings = document.querySelector<HTMLElement>('#settings .statistics-settings')!;
const inSettings = part<HTMLButtonElement>(settings, 'statistics-switch');

part(about, 'version').textContent = t('about.version', { version });

/** Says what is counted and whether it is on. Asks on the start screen until there is an answer. */
export function showStatistics(): void {
  const allowed = countingAllowed();
  consent.hidden = !canCount || allowed !== null;
  settings.hidden = toggle.hidden = !canCount;
  showSwitch(inSettings, allowed === true);
  toggle.textContent = t(allowed ? 'about.stopStatistics' : 'about.allowStatistics');
  part(about, 'statistics').textContent = !canCount
    ? t('about.noStatistics')
    : [t('about.statistics'), t(allowed ? 'about.statisticsOn' : 'about.statisticsOff')].join(' ');
}

for (const button of [toggle, inSettings]) {
  button.addEventListener('click', () => {
    allowCounting(!countingAllowed());
    showStatistics();
  });
}

for (const [action, allowed] of [['allow-statistics', true], ['refuse-statistics', false]] as const) {
  consent.querySelector(`[data-action=${action}]`)!.addEventListener('click', () => {
    allowCounting(allowed);
    showStatistics();
    // The button that had the focus is gone.
    document.querySelector<HTMLElement>('.title-box')!.focus();
  });
}
