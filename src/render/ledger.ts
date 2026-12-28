import { daysLeft, isHeldUp } from '../core/campaign/focus';
import { rivalOf, trendOf } from '../core/campaign/ideology';
import type { Amounts, CampaignState, World } from '../core/campaign/types';
import { t } from '../text';
import { countDays, countUnits } from './campaignText';
import { countMen } from './dealText';
import { icon, kindIcon, type IconName } from './icons';
import { aidNow, factorySums, flowSums, menSum, politicsSum, storeSums, supplySum } from './ledgerSums';
import { element } from './parts';
import { placeName } from './placeNames';
import { capital, exact, holdOf, ideologyName, signed, whole } from './politicsText';
import { setTip, type TipContent } from './tooltip';

const NUMBER = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
const SIGNED = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });
/** Most places that an explanation names. */
const MOST_PLACES = 5;

export type LedgerAction = 'production' | 'focuses' | 'men' | 'supply' | 'politics';

/** One number with its picture. */
interface Cell {
  readonly id: string;
  readonly icon: IconName;
  readonly text: string;
  readonly short?: boolean;
  tip?(): TipContent;
}

/** Some of them on one plate, and what a click on it does. */
interface Plate {
  readonly id: string;
  readonly action: LedgerAction;
  /** In words, for those who cannot see the pictures. */
  readonly label: string;
  /** What the numbers have in common, where their own pictures do not say it */
  readonly mark?: IconName;
  readonly cells: readonly Cell[];
  tip(): TipContent;
}

type Facts = (readonly [name: string, value: string])[];

/** Only what is not nothing. */
const facts = (rows: readonly (readonly [key: string, amount: number, format?: Intl.NumberFormat])[]): Facts =>
  rows.filter(([, amount]) => Math.abs(amount) >= 0.05).map(([key, amount, format = NUMBER]) => [t(key), format.format(amount)]);

const amounts = (sum: Amounts, name: string): Facts =>
  Object.entries(sum).filter(([, amount]) => amount > 0).map(([id, amount]) => [t(`${name}.${id}`), SIGNED.format(amount)]);

function factoriesPlate(world: World, state: CampaignState, player: string): Plate {
  const { all, idle, lines } = factorySums(state, world, player);
  const made = (id: string, amount: number) =>
    (id === 'building' ? t('ledger.building', { percent: Math.round((100 * amount) / world.rules.industry.buildCost) }) : t('ledger.month', { amount: NUMBER.format(amount) }));
  return {
    id: 'factories', action: 'production',
    label: t('ledger.factories.label', {
      count: all, lines: new Intl.ListFormat('en-GB').format(lines.map(({ id, factories }) => `${t(`line.${id}`)} ${factories}`)),
    }),
    cells: [
      { id: 'factories', icon: 'factory', text: String(all) },
      ...lines.map(({ id, factories, made: amount, short }): Cell => ({
        id: `line-${id}`, icon: kindIcon(id), text: String(factories), short: short !== null,
        tip: () => ({
          title: t('ledger.line', { line: t(`line.${id}`) }), icon: kindIcon(id), key: 'P',
          facts: [[t('ledger.factories'), String(factories)], [t('ledger.made'), made(id, amount)]],
          ...(short ? { warning: t('production.short', { resource: t(`resource.${short}`) }) } : {}),
        }),
      })),
      ...(idle > 0 ? [{ id: 'idle', icon: 'idle' as const, text: String(idle), short: true }] : []),
    ],
    tip: () => ({
      title: t('ledger.factories.title', { count: all }), icon: 'factory', key: 'P', text: t('ledger.factories.text'),
      facts: lines.map(({ id, factories, made: amount }) => [`${t(`line.${id}`)}: ${factories}`, made(id, amount)] as const),
      ...(idle > 0 ? { warning: t('ledger.idle', { count: idle }) } : {}),
    }),
  };
}

function storesPlate(world: World, state: CampaignState, player: string): Plate {
  const { pool } = state.industry[player]!;
  const kinds = Object.keys(world.rules.industry.equipment);
  return {
    id: 'stores', action: 'production', mark: 'aid',
    label: t('ledger.stores.label', { stock: new Intl.ListFormat('en-GB').format(kinds.map((id) => `${t(`line.${id}`)} ${Math.floor(pool[id]!)}`)) }),
    cells: kinds.map((id) => ({
      id: `store-${id}`, icon: kindIcon(id), text: String(Math.floor(pool[id]!)), short: pool[id]! < 1,
      tip: () => {
        const { stock, made, sent, worn, missing } = storeSums(state, world, player).find((one) => one.id === id)!;
        return {
          title: t('ledger.store', { line: t(`line.${id}`), stock }), icon: kindIcon(id), key: 'P',
          facts: [
            ...facts([['ledger.own', made, SIGNED], ['ledger.sent', sent, SIGNED], ['ledger.worn', -worn, SIGNED]]),
            [t('ledger.change'), SIGNED.format(made + sent - worn)] as const, ...facts([['ledger.missing', missing]]),
          ],
          ...(stock < 1 ? { warning: t('ledger.store.empty') } : {}),
        };
      },
    })),
    tip: () => ({
      title: t('ledger.stores'), icon: 'aid', key: 'P', text: t('ledger.stores.text'),
      facts: storeSums(state, world, player).map(({ id, stock, made, sent, worn }) =>
        [`${t(`line.${id}`)}: ${stock}`, t('ledger.month', { amount: SIGNED.format(made + sent - worn) })] as const),
    }),
  };
}

function menPlate(world: World, state: CampaignState, player: string): Plate {
  const { field, training, most, inWar, atWar, captive, held, missing, burden } = menSum(state, world, player);
  const all = field + training;
  const full = all >= most;
  return {
    id: 'men', action: 'men', label: t(most === Infinity ? 'ledger.men.labelOpen' : 'ledger.men.label', { count: all, most }),
    cells: [{ id: 'men', icon: 'manpower', text: most === Infinity ? String(all) : t('ledger.of', { have: all, most }), short: full }],
    tip: () => ({
      title: t('ledger.men'), icon: 'manpower', text: t('ledger.men.text'),
      facts: [
        [t('ledger.men.field'), String(field)], [t('ledger.men.training'), String(training)],
        ...(most === Infinity ? [] : [[t(atWar ? 'ledger.men.most' : 'ledger.men.mostPeace'), String(most)] as const]),
        ...(most === Infinity || atWar ? [] : [[t('ledger.men.inWar'), String(inWar)] as const]),
        ...(captive > 0 ? [[t('ledger.men.captive'), countMen(captive)] as const] : []),
        ...(captive > 0 && most !== Infinity ? [[t('ledger.men.missing'), String(missing)] as const] : []),
        ...(held > 0 ? [[t('ledger.men.held'), countMen(held)] as const] : []),
        ...(burden > 0 ? [[t('ledger.men.burden'), `−${Math.round(100 * burden)}%`] as const] : []),
      ],
      ...(full ? { warning: t('ledger.men.full') } : {}),
    }),
  };
}

function resourcesPlate(world: World, state: CampaignState, player: string): Plate {
  const flows = flowSums(state, world, player);
  const text = ({ have, need }: (typeof flows)[number]) => t('ledger.of', { have: Math.round(have), most: Math.round(need) });
  return {
    id: 'resources', action: 'production',
    label: t('ledger.resources.label', { list: new Intl.ListFormat('en-GB').format(flows.map((flow) => `${t(`resource.${flow.id}`)} ${text(flow)}`)) }),
    cells: flows.map((flow) => ({
      id: `flow-${flow.id}`, icon: flow.id as IconName, text: text(flow), short: flow.short,
      tip: () => ({
        title: t(flow.id === 'oil' ? 'ledger.fuel' : `resource.${flow.id}`), icon: flow.id as IconName, text: t('ledger.flow.text'),
        facts: [
          ...facts([['ledger.flow.states', flow.states], ['ledger.flow.imports', flow.imports], ['ledger.flow.focuses', flow.focuses], ['ledger.flow.friends', flow.friends]]),
          [t('ledger.flow.need'), NUMBER.format(flow.need)] as const,
        ],
        ...(flow.short ? { warning: t('tooltip.resource.short') } : {}),
      }),
    })),
    tip: () => ({
      title: t('ledger.resources'), icon: 'steel', text: t('ledger.flow.text'),
      facts: flows.map((flow) => [t(`resource.${flow.id}`), text(flow)] as const),
    }),
  };
}

function supplyPlate(world: World, state: CampaignState, player: string): Plate {
  const { units, cut, share } = supplySum(state, world, player);
  const hungry = cut.reduce((sum, [, count]) => sum + count, 0);
  // Never 100% while somebody starves.
  const percent = hungry > 0 ? Math.min(Math.round(share * 100), 99) : 100;
  return {
    id: 'supply', action: 'supply', label: t('ledger.supply.label', { percent }),
    cells: [{ id: 'supply', icon: 'supply', text: `${percent}%`, short: hungry > 0 }],
    tip: () => ({
      title: t('ledger.supply'), icon: 'supply', text: t('ledger.supply.text'),
      facts: [
        [t('ledger.supply.units'), t('ledger.of', { have: units - hungry, most: units })],
        ...cut.slice(0, MOST_PLACES).map(([province, count]) => [placeName(province), countUnits(count)] as const),
        ...(cut.length > MOST_PLACES ? [[t('ledger.supply.more'), String(cut.length - MOST_PLACES)] as const] : []),
      ],
      ...(hungry > 0 ? { warning: t('ledger.supply.cut', { units: countUnits(hungry) }) } : {}),
    }),
  };
}

function politicsPlate(world: World, state: CampaignState, player: string): Plate | null {
  const { done, all, open, current, faction, enemies } = politicsSum(state, world, player);
  if (all === 0) return null;
  return {
    id: 'politics', action: 'focuses', label: t('ledger.politics.label', { done, all }),
    cells: [{ id: 'politics', icon: 'medal', text: t('ledger.of', { have: done, most: all }), short: current === null && open > 0 }],
    tip: () => ({
      title: t('ledger.politics'), icon: 'medal', key: 'F', text: t('ledger.politics.text'),
      facts: [
        ...(current === null ? [] : [[t(`focus.${current}`), isHeldUp(state, world, player) ? t('focus.onHold') : countDays(Math.max(daysLeft(state, world, player), 1))] as const]),
        [t('ledger.politics.done'), t('ledger.of', { have: done, most: all })], [t('ledger.politics.open'), String(open)],
        [t('ledger.politics.faction'), faction ? t(`faction.${faction}`) : t('ledger.politics.alone')],
        [t('ledger.politics.enemies'), String(enemies)],
      ],
      ...(current === null && open > 0 ? { warning: t('ledger.politics.none') } : {}),
    }),
  };
}

/** Whose government it is, and how many want it. Not in campaigns that are only about the war. */
function governmentPlate(world: World, state: CampaignState, player: string): Plate | null {
  const own = state.politics[player];
  if (!own) return null;
  const hold = holdOf(state, world, player);
  const rival = rivalOf(own);
  const percent = whole(own.support[own.rule]);
  return {
    id: 'government', action: 'politics', label: t('ledger.government.label', { ideology: ideologyName(own.rule), percent }),
    cells: [{ id: 'government', icon: 'government', text: `${percent}%`, short: hold !== 'firm' && hold !== 'held' }],
    tip: () => ({
      title: t('ledger.government'), icon: 'government', key: 'R', text: t('ledger.government.text'),
      facts: [
        [capital(ideologyName(own.rule)), `${exact(own.support[own.rule])}%`], [t('ledger.government.month'), signed(trendOf(state, world, player)[own.rule])],
        [t('ledger.government.rival', { ideology: ideologyName(rival) }), `${exact(own.support[rival])}%`],
        ...own.advisers.map(({ id }) => [t('ledger.government.advisers'), t(`adviser.${id}`)] as const),
      ],
      ...(hold === 'firm' || hold === 'held' ? {} : { warning: t(`politics.hold.${hold}`) }),
    }),
  };
}

function tradePlate(world: World, state: CampaignState, player: string): Plate {
  const imports = world.scenario.imports?.[player] ?? {};
  const sent = aidNow(state, world, player);
  const total = (sum: Amounts) => Object.values(sum).reduce((a, b) => a + b, 0);
  const nothing = total(imports) === 0 && total(sent) === 0;
  return {
    id: 'trade', action: 'production', label: t('ledger.trade.label', { imports: NUMBER.format(total(imports)), aid: NUMBER.format(total(sent)) }),
    cells: [
      { id: 'trade', icon: 'trade', text: SIGNED.format(total(imports)) },
      ...(total(sent) > 0 ? [{ id: 'aid', icon: 'aid' as const, text: SIGNED.format(total(sent)) }] : []),
    ],
    tip: () => ({
      title: t('ledger.trade'), icon: 'trade', text: t(nothing ? 'ledger.trade.none' : 'ledger.trade.text'),
      facts: [
        ...amounts(imports, 'resource'), ...amounts(sent, 'line').map(([name, amount]) => [t('ledger.trade.aid', { line: name }), amount] as const),
      ],
    }),
  };
}

export interface Ledger {
  update(world: World, state: CampaignState, player: string | null): void;
}

/** The second row at the top of the campaign: what the country has. Every plate is one button, and each number explains itself. */
export function createLedger(host: HTMLElement, open: (action: LedgerAction) => void): Ledger {
  const buttons = new Map<string, { node: HTMLButtonElement; key: string; plate: Plate }>();

  function show(plate: Plate): HTMLButtonElement {
    let known = buttons.get(plate.id);
    if (!known) {
      const node = element('button', `plate for-${plate.id}`) as HTMLButtonElement;
      node.type = 'button';
      // The lessons know this one by its name.
      node.dataset.action = plate.id === 'factories' ? 'open-production' : `ledger-${plate.id}`;
      buttons.set(plate.id, (known = { node, key: '', plate }));
      const { id } = plate;
      node.addEventListener('click', () => open(buttons.get(id)!.plate.action));
      setTip(node, () => buttons.get(id)!.plate.tip(), `ledger-${id}`);
    }
    known.plate = plate;
    const key = plate.cells.map(({ id, text, short }) => `${id} ${text} ${short}`).join();
    if (known.key === key) return known.node;
    known.key = key;
    known.node.setAttribute('aria-label', plate.label);
    known.node.replaceChildren(...(plate.mark ? [icon(plate.mark, 'plate-mark')] : []), ...plate.cells.map((cell) => {
      const node = element('span', cell.short ? 'short' : '');
      node.append(icon(cell.icon, 'symbol'), cell.text);
      const at = plate.cells.indexOf(cell);
      // The newest numbers, not those from when it was drawn
      if (cell.tip) setTip(node, () => buttons.get(plate.id)!.plate.cells[at]?.tip?.() ?? null, `ledger-${cell.id}`);
      return node;
    }));
    return known.node;
  }

  return {
    update(world, state, player) {
      host.hidden = player === null;
      if (player === null) return;
      const plates = [factoriesPlate, storesPlate, menPlate, resourcesPlate, supplyPlate, politicsPlate, governmentPlate, tradePlate]
        .map((plate) => plate(world, state, player)).filter((plate) => plate !== null);
      const nodes = plates.map(show);
      if (nodes.length !== host.childElementCount || nodes.some((node, i) => host.children[i] !== node)) host.replaceChildren(...nodes);
    },
  };
}
