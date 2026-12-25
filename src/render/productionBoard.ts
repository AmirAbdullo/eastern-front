import {
  BUILDING, buildSite, factoriesOf, lineIds, missingOf, outputOf, resourcesOf, supplyOf, wearOf,
} from '../core/campaign/industry';
import type { CampaignState, World } from '../core/campaign/types';
import { t } from '../text';
import { closeFromOutside } from './dialogs';
import { icon, type IconName } from './icons';
import { element, gauge, part } from './parts';
import { equipmentName, productPicture } from './pictures';
import { setTip, tipText } from './tooltip';

export interface ProductionActions {
  /** Puts so many factories on a line. */
  setLine(line: string, factories: number): void;
  setStaff(what: 'lines' | 'training', on: boolean): void;
}

export interface ProductionBoard {
  open(): void;
  update(world: World, state: CampaignState, player: string): void;
}

const whole = (value: number) => String(Math.round(value));
/** More factories than this on a line show as a number only. */
const MOST_PIPS = 24;

/** The dialog with a side's factories: what each line makes, what is in store, and the resources it takes. */
export function createProductionBoard(dialog: HTMLDialogElement, actions: ProductionActions): ProductionBoard {
  const summary = part(dialog, 'summary');
  const resources = part(dialog, 'resources');
  const table = part(dialog, 'lines');
  const staff = {
    lines: part<HTMLButtonElement>(dialog, 'staff-lines'),
    training: part<HTMLButtonElement>(dialog, 'staff-training'),
  };
  const rows = new Map<string, ReturnType<typeof createRow>>();
  part(dialog, 'close').addEventListener('click', () => dialog.close());
  closeFromOutside(dialog);
  for (const what of ['lines', 'training'] as const) {
    staff[what].addEventListener('click', () => actions.setStaff(what, staff[what].getAttribute('aria-checked') !== 'true'));
  }

  function createRow(line: string, nation: string) {
    const name = t(`line.${line}`);
    const row = element('li', 'line');
    const stock = element('p', 'stock');
    const flow = element('div', 'flow');
    const facts = element('p', 'facts');
    const pips = element('div', 'factory-pips');
    pips.setAttribute('aria-hidden', 'true');
    const number = element('output', 'number');
    const step = (picture: IconName, key: string, by: number) => {
      const button = element('button', '') as HTMLButtonElement;
      button.type = 'button';
      button.append(icon(picture));
      button.dataset.action = key;
      button.dataset.line = line;
      button.dataset.tip = key;
      button.setAttribute('aria-label', t(`production.${key}`, { line: name }));
      button.addEventListener('click', () => {
        if (button.getAttribute('aria-disabled') !== 'true') actions.setLine(line, Number(number.textContent) + by);
      });
      return button;
    };
    const [less, more] = [step('minus', 'fewer', -1), step('plus', 'more', 1)];
    const steps = element('div', 'steps');
    steps.append(less, number, more);
    const head = element('h3', '', name);
    const model = element('small', '', equipmentName(line, nation));
    const label = element('div', 'label');
    label.append(head, model, pips, facts);
    row.append(productPicture(line, nation, 124), label, stock, flow, steps);
    return { row, model, stock, flow, facts, pips, number, less, more };
  }

  /** So many a month, coming in or wearing out */
  function rate(sign: string, amount: string, key: string): HTMLElement {
    const node = element('p', key);
    node.append(element('strong', '', `${sign}${amount}`), ' ', element('span', '', t(`production.${key}`)));
    node.dataset.tip = key;
    return node;
  }

  return {
    open() {
      if (!dialog.open) dialog.showModal();
    },
    update(world, state, player) {
      const { lines, pool, built, staff: does } = state.industry[player]!;
      const total = factoriesOf(state, world, player);
      const free = total - Object.values(lines).reduce((sum, { factories }) => sum + factories, 0);
      const said = t(free > 0 ? 'production.summaryFree' : 'production.summary', { factories: total, free });
      if (summary.textContent !== said) summary.textContent = said;
      summary.classList.toggle('short', free > 0);
      for (const what of ['lines', 'training'] as const) {
        staff[what].setAttribute('aria-checked', String(does[what]));
        part(staff[what], 'state').textContent = t(does[what] ? 'menu.on' : 'menu.off');
      }

      resources.replaceChildren(...Object.entries(resourcesOf(state, world, player)).map(([id, { need, got, own }]) => {
        const have = Math.max(own, got);
        const short = got < need - 0.05;
        const item = element('li', short ? 'short' : '');
        item.dataset.resource = id;
        item.append(gauge(t(`resource.${id}`), t('production.resource', { have: whole(have), need: whole(need) }), have / Math.max(need, have, 1), {
          icon: id as IconName, level: false,
        }));
        setTip(item, () => tipText('resource', {
          title: t(`resource.${id}`), icon: id as IconName,
          facts: [[t('tooltip.resource.have'), whole(have)], [t('tooltip.resource.need'), whole(need)]],
          ...(short ? { warning: t('tooltip.resource.short') } : {}),
        }), id);
        return item;
      }));

      const ids = lineIds(world);
      if (rows.size !== ids.length || table.dataset.nation !== player) {
        table.dataset.nation = player;
        rows.clear();
        for (const id of ids) rows.set(id, createRow(id, player));
        table.replaceChildren(...[...rows.values()].map(({ row }) => row));
      }
      const wear = wearOf(state, world, player);
      const missing = missingOf(state, world, player);
      for (const [id, { row, model, stock, flow, facts, pips, number, less, more }] of rows) {
        const { factories, efficiency } = lines[id]!;
        const { short } = supplyOf(state, world, player, id);
        const made = outputOf(state, world, player, id);
        const { buildCost } = world.rules.industry;
        number.textContent = String(factories);
        number.setAttribute('aria-label', t('production.factories', { count: factories }));
        less.setAttribute('aria-disabled', String(factories === 0));
        more.setAttribute('aria-disabled', String(free <= 0));
        if (pips.childElementCount !== Math.min(factories, MOST_PIPS)) {
          pips.replaceChildren(...Array.from({ length: Math.min(factories, MOST_PIPS) }, () => icon('factory')));
        }
        const parts: string[] = [];
        const inStore = (amount: string, key: string) => {
          if (stock.dataset.now === amount) return;
          stock.dataset.now = amount;
          stock.dataset.tip = key;
          stock.replaceChildren(element('strong', '', amount), ' ', element('span', '', t(`production.${key}`)));
        };
        if (id === BUILDING) {
          inStore(`${Math.floor((built / buildCost) * 100)}%`, 'finished');
          const site = buildSite(state, world, player);
          const place = site === null ? t('production.noSite') : t('production.site', { region: t(`region.${site}`) });
          if (model.textContent !== place) model.textContent = place;
          const days = made > 0 && site !== null ? whole(((buildCost - built) / made) * 30) : null;
          flow.replaceChildren(...(days === null ? [] : [rate('', days, 'daysLeft')]));
        } else {
          inStore(whole(Math.floor(pool[id]!)), 'inStore');
          stock.classList.toggle('none', pool[id]! < 1);
          flow.replaceChildren(rate('+', whole(made), 'made'), rate('−', whole(wear[id] ?? 0), 'worn'));
          if ((missing[id] ?? 0) >= 1) parts.push(t('production.missing', { missing: whole(missing[id]!) }));
        }
        if (factories > 0 && efficiency < 0.995) parts.push(t('production.efficiency', { percent: whole(efficiency * 100) }));
        if (factories > 0 && short) parts.push(t('production.short', { resource: t(`resource.${short}`) }));
        facts.textContent = parts.join(' ');
        row.classList.toggle('short', factories > 0 && short !== null);
      }
    },
  };
}
