import { laneLook, lensLook, minimapLook } from '../../data/lensLook';
import { t } from '../text';
import { icon, type IconName } from './icons';
import { airColors } from './lens';
import { mapModes, nextMode, type MapMode } from './mapMode';
import { element, part } from './parts';
import { setTip, tipText } from './tooltip';

/* The five buttons next to the small map, and the legend on the large one. */

const icons: Readonly<Record<MapMode, IconName>> = { political: 'flag', terrain: 'mountains', supply: 'supply', air: 'air', naval: 'anchor' };

/** One line of the legend: its colors, a dash for each that is a sea lane, and the words. */
interface Line {
  readonly colors: readonly string[];
  readonly lane?: string;
  /** The broad ribbon of ships that are on their way */
  readonly convoy?: boolean;
  readonly text: string;
}

const convoys: readonly Line[] = [{ colors: [], convoy: true, text: t('legend.convoy') }];

function linesOf(mode: MapMode): readonly Line[] {
  switch (mode) {
    case 'political': return [];
    case 'terrain': return Object.entries(lensLook.terrain).map(([kind, { color }]) => ({ colors: [color], text: t(`terrain.${kind}`) }));
    case 'supply': return [...Object.entries(lensLook.supply).map(([kind, { color }]) => ({ colors: [color], text: t(`legend.supply.${kind}`) })), ...convoys];
    case 'air': return [
      ...(['own', 'enemy', 'both'] as const).map((kind) => ({ colors: airColors(kind), text: t(`legend.air.${kind}`) })),
      { colors: [lensLook.air.rest!.color], text: t('legend.air.rest') },
    ];
    case 'naval': return [
      { colors: [lensLook.naval.own!.color], lane: laneLook.own, text: t('legend.naval.own') },
      { colors: [lensLook.naval.enemy!.color], lane: laneLook.enemy, text: t('legend.naval.enemy') },
      { colors: [lensLook.naval.neutral!.color], text: t('legend.naval.neutral') },
      { colors: [], lane: laneLook.others, text: t('legend.naval.others') },
      { colors: [lensLook.naval.inland!.color], text: t('legend.naval.inland') },
      ...convoys,
    ];
  }
}

function rowOf({ colors, lane, convoy, text }: Line): HTMLElement {
  const row = element('li', '');
  const signs = element('span', 'legend-signs');
  signs.append(...colors.map((color) => {
    const patch = element('i', 'patch');
    patch.style.setProperty('--color', color);
    return patch;
  }));
  if (lane) {
    const dash = element('i', 'lane');
    dash.style.setProperty('--color', lane);
    signs.append(dash);
  }
  if (convoy) signs.append(element('i', 'convoy'));
  row.append(signs, element('span', '', text));
  return row;
}

/** Returns what shows a mode as the one that is on. */
export function createModeButtons(screen: HTMLElement, pick: (mode: MapMode) => void): (mode: MapMode) => void {
  const legend = part(screen, 'legend');
  legend.style.setProperty('--sea', minimapLook.sea);
  let shown: MapMode | null = null;
  const buttons = mapModes.map((mode) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.action = 'map-mode';
    button.dataset.mode = mode;
    button.setAttribute('aria-label', t(`mapMode.${mode}`));
    button.append(icon(icons[mode]));
    // The key goes to the next one, so only that one names it.
    setTip(button, () => tipText(`mapMode.${mode}`, shown !== null && nextMode(shown) === mode ? { key: t('key.V') } : {}), `mapMode.${mode}`);
    button.addEventListener('click', () => pick(mode));
    return button;
  });
  part(screen, 'map-modes').replaceChildren(...buttons);
  return (mode) => {
    if (mode === shown) return;
    shown = mode;
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    const lines = linesOf(mode);
    legend.hidden = lines.length === 0;
    const list = element('ul', '');
    list.append(...lines.map(rowOf));
    const steps = mode === 'air' ? [element('p', 'legend-note', t('legend.air.steps'))] : [];
    legend.replaceChildren(element('p', 'legend-title', t(`mapMode.${mode}`)), list, ...steps);
  };
}
