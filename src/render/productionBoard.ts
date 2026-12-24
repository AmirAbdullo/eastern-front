import {
  BUILDING, buildSite, factoriesOf, lineIds, missingOf, outputOf, resourcesOf, supplyOf, wearOf,
} from '../core/campaign/industry';
import type { CampaignState, World } from '../core/campaign/types';
import { t } from '../text';
import { element, part } from './parts';
import { equipmentName, productPicture } from './pictures';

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
  for (const what of ['lines', 'training'] as const) {
    staff[what].addEventListener('click', () => actions.setStaff(what, staff[what].getAttribute('aria-checked') !== 'true'));
  }

  function createRow(line: string, nation: string) {
    const name = t(`line.${line}`);
    const row = element('li', 'line');
    const stock = element('strong', 'stock');
    const facts = element('p', 'facts');
    const number = element('output', 'number');
    const step = (sign: string, key: string, by: number) => {
      const button = element('button', '', sign) as HTMLButtonElement;
      button.type = 'button';
      button.dataset.action = key;
      button.dataset.line = line;
      button.setAttribute('aria-label', t(`production.${key}`, { line: name }));
      button.addEventListener('click', () => {
        if (button.getAttribute('aria-disabled') !== 'true') actions.setLine(line, Number(number.textContent) + by);
      });
      return button;
    };
    const [less, more] = [step('−', 'fewer', -1), step('+', 'more', 1)];
    const steps = element('div', 'steps');
    steps.append(less, number, more);
    const head = element('h3', '');
    const label = element('span', 'label', name);
    const model = equipmentName(line, nation);
    if (model) label.append(element('small', '', model));
    head.append(productPicture(line, nation), label);
    row.append(head, stock, facts, steps);
    return { row, stock, facts, number, less, more };
  }

  return {
    open() {
      if (!dialog.open) dialog.showModal();
    },
    update(world, state, player) {
      const { lines, pool, built, staff: does } = state.industry[player]!;
      const total = factoriesOf(state, world, player);
      const free = total - Object.values(lines).reduce((sum, { factories }) => sum + factories, 0);
      summary.textContent = t('production.summary', { factories: total, free });
      for (const what of ['lines', 'training'] as const) {
        staff[what].setAttribute('aria-checked', String(does[what]));
        part(staff[what], 'state').textContent = t(does[what] ? 'menu.on' : 'menu.off');
      }

      resources.replaceChildren(...Object.entries(resourcesOf(state, world, player)).map(([id, { need, got, own }]) => {
        const short = got < need - 0.05;
        const item = element('li', short ? 'short' : '');
        item.append(
          element('span', '', t(`resource.${id}`)),
          element('strong', '', t('production.resource', { have: whole(Math.max(own, got)), need: whole(need) })),
        );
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
      for (const [id, { row, stock, facts, number, less, more }] of rows) {
        const { factories, efficiency } = lines[id]!;
        const { short } = supplyOf(state, world, player, id);
        const made = outputOf(state, world, player, id);
        const { buildCost } = world.rules.industry;
        number.textContent = String(factories);
        number.setAttribute('aria-label', t('production.factories', { count: factories }));
        less.setAttribute('aria-disabled', String(factories === 0));
        more.setAttribute('aria-disabled', String(free <= 0));
        const parts: string[] = [];
        if (id === BUILDING) {
          stock.textContent = `${Math.floor((built / buildCost) * 100)}%`;
          const site = buildSite(state, world, player);
          parts.push(site === null ? t('production.noSite') : t('production.site', { region: t(`region.${site}`) }));
          if (made > 0 && site !== null) parts.push(t('production.ready', { days: whole(((buildCost - built) / made) * 30) }));
        } else {
          stock.textContent = whole(Math.floor(pool[id]!));
          parts.push(t('production.makes', { made: whole(made), wear: whole(wear[id] ?? 0) }));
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
