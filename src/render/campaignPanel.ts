import { sideLook } from '../../data/look';
import { forecastClash } from '../core/campaign/clash';
import type { MarchTarget } from '../core/campaign/march';
import type { CampaignState, CampaignUnit, World } from '../core/campaign/types';
import {
  armyIn, income, outputFor, regionDef, trainingProblem,
} from '../core/campaign/world';
import { t } from '../text';
import { element, part, showReport, sideButton, symbolIcon } from './parts';

export interface CampaignView {
  readonly state: CampaignState;
  /** The side the person plays, or null while they still have to choose. */
  readonly player: string | null;
  readonly selected: string | null;
  /** The units of the selected army that will march or attack. */
  readonly chosen: readonly CampaignUnit[];
  readonly reach: ReadonlyMap<string, MarchTarget> | null;
  readonly targets: readonly string[];
  readonly spent: ReadonlySet<string>;
  readonly hungry: ReadonlySet<string>;
  readonly focus: string | null;
  readonly report: readonly string[];
}

export interface CampaignPanelActions {
  selectRegion(id: string): void;
  toggleUnit(id: string): void;
  train(unitType: string): void;
  endTurn(): void;
  skip(): void;
  newCampaign(player: string): void;
}

export interface CampaignPanel {
  update(view: CampaignView): void;
  announce(message: string): void;
}

export function regionName(id: string): string {
  return t(`region.${id}`);
}

export function countUnits(count: number): string {
  return t(count === 1 ? 'count.units.one' : 'count.units.other', { count });
}

export function totalHp(units: readonly CampaignUnit[]): number {
  return units.reduce((sum, unit) => sum + unit.hp, 0);
}

/** A forecast from a few dozen tries cannot promise anything. */
export function winPercent(share: number): number {
  return Math.min(Math.max(Math.round(share * 100), 1), 99);
}

export function dateOf(state: CampaignState, { scenario }: World): string {
  const date = new Date(`${scenario.startDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + (state.turn - 1) * scenario.daysPerTurn);
  return date.toLocaleDateString('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

export function createCampaignPanel(
  screen: HTMLElement,
  world: World,
  actions: CampaignPanelActions,
): CampaignPanel {
  const { rules, scenario } = world;
  const { unitTypes } = rules.battle;
  const details = part(screen, 'details');
  const list = part(screen, 'units');
  const train = part(screen, 'train');
  const banner = part(screen, 'banner');
  const bannerTitle = part(screen, 'banner-title');
  const endTurn = part<HTMLButtonElement>(screen, 'end-turn');
  let computerMoves = false;
  endTurn.addEventListener('click', () => (computerMoves ? actions.skip() : actions.endTurn()));

  /* ---------- Details ---------- */

  function describeRegion({ state, hungry }: CampaignView, id: string): HTMLElement[] {
    const { terrain, output = 0 } = regionDef(world, id);
    const lines = [
      element('h2', '', regionName(id)),
      element('p', 'stats', t(output > 0 ? 'region.groundCity' : 'region.ground', {
        terrain: t(`terrain.${terrain}`),
        side: t(`side.${state.owners[id]}`),
        output: outputFor(state, world, id),
      })),
    ];
    const army = armyIn(state, id);
    if (army.length > 0) {
      const maxHp = army.reduce((sum, unit) => sum + unitTypes[unit.type]!.hp, 0);
      lines.push(element('p', 'stats', t('region.army', {
        units: countUnits(army.length), hp: totalHp(army), maxHp,
      })));
    }
    if (hungry.has(id)) lines.push(element('p', 'order', t('region.hungry', { hp: rules.hungerHp })));
    return lines;
  }

  /** What picking the focused region would do with the chosen units. */
  function describeOrder(view: CampaignView, focus: string): HTMLElement[] {
    const { state, chosen, reach, targets } = view;
    const region = regionName(focus);
    if (targets.includes(focus)) {
      const enemies = armyIn(state, focus);
      const { terrain, neighbors } = regionDef(world, focus);
      const odds = forecastClash(rules, chosen, enemies, terrain);
      const lines = [t('attack.odds', {
        win: winPercent(odds.win),
        own: Math.round(odds.attackerLoss),
        enemy: Math.round(odds.defenderLoss),
      })];
      if (neighbors.every((id) => state.owners[id] !== enemies[0]!.side)) lines.push(t('attack.noWayOut'));
      const units = countUnits(enemies.length);
      return [
        element('p', 'order strong', t('attack.target', { region, units, hp: totalHp(enemies) })),
        element('p', 'order', lines.join(' ')),
      ];
    }
    const target = reach?.get(focus);
    const units = countUnits(chosen.length);
    let line = t(armyIn(state, focus).some((unit) => unit.side !== chosen[0]!.side)
      ? 'march.enemy'
      : 'march.outOfReach', { region });
    if (target) {
      const taking = state.owners[focus] !== chosen[0]!.side;
      if (target.canStop) line = t(taking ? 'march.take' : 'march.here', { region, units });
      else line = t('march.full', { region, units, limit: rules.stackLimit });
    }
    return [element('p', 'order strong', line)];
  }

  function describe(view: CampaignView): HTMLElement[] {
    const { state, selected, focus, chosen, player } = view;
    if (selected !== null) {
      const lines = describeRegion(view, selected);
      if (focus !== null && focus !== selected && chosen.length > 0) lines.push(...describeOrder(view, focus));
      return lines;
    }
    if (focus !== null) return describeRegion(view, focus);
    if (player === null) return [];
    if (state.battle) {
      return [element('p', '', t('campaign.fighting', { region: regionName(state.battle.region) }))];
    }
    return [element('p', '', t('campaign.hint', { goal: regionName(scenario.goals[player]!) }))];
  }

  /* ---------- Training ---------- */

  const trainButtons = Object.entries(unitTypes).map(([type, { cost }]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.action = 'train';
    button.dataset.unitType = type;
    button.append(
      symbolIcon(type),
      element('span', '', t(`unit.${type}`)),
      element('span', '', t('train.cost', { cost })),
    );
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-disabled') !== 'true') actions.train(type);
    });
    return { type, cost, button };
  });
  const trainNote = element('p', '');
  train.append(...trainButtons.map(({ button }) => button), trainNote);

  function updateTraining({ state, player, selected }: CampaignView): void {
    const mine = player !== null && state.activeSide === player && !state.winner && selected !== null;
    const problems = trainButtons.map(({ type }) =>
      mine ? trainingProblem(state, world, player, selected, type) : 'notHome',
    );
    train.hidden = problems.includes('notHome');
    if (train.hidden) return;
    trainButtons.forEach(({ type, cost, button }, i) => {
      // Not `disabled`, which would drop the keyboard focus after the last unit.
      button.setAttribute('aria-disabled', String(problems[i] !== null));
      button.setAttribute('aria-label', t('train.button', {
        type: t(`unit.${type}`), region: regionName(selected!), cost,
      }));
    });
    const coming = state.training.filter((order) => order.region === selected).length;
    const problem = problems.find((why) => why !== null && why !== 'points') ??
      (problems.every((why) => why === 'points') ? 'points' : null);
    trainNote.textContent = [
      coming > 0 ? `${t('train.coming', { units: countUnits(coming) })}.` : '',
      problem ? t(`train.problem.${problem}`, { limit: rules.trainLimit }) : '',
    ].join(' ').trim();
  }

  /* ---------- List: all armies, or the units of the selected one ---------- */

  let listed = '';

  function listButton(name: string, status: string, unitType: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'unit';
    button.append(symbolIcon(unitType), element('span', 'unit-name', name), element('span', 'unit-status', status));
    return button;
  }

  function updateList(view: CampaignView): void {
    const { state, player, selected, chosen, spent } = view;
    const side = player ?? state.activeSide;
    const army = selected === null ? [] : armyIn(state, selected).filter((unit) => unit.side === side);
    const title = part(screen, 'list-title');
    const buttons: HTMLButtonElement[] = [];
    if (army.length > 0) {
      title.textContent = t('list.army', { region: regionName(selected!) });
      for (const unit of army) {
        const name = t('unit.label', { type: t(`unit.${unit.type}`), number: unit.number });
        const button = listButton(name, t('list.unitRow', { hp: unit.hp }), unit.type);
        button.dataset.action = 'toggle-unit';
        button.dataset.key = unit.id;
        button.setAttribute('aria-pressed', String(chosen.includes(unit)));
        button.classList.toggle('spent', unit.movesLeft === 0);
        button.addEventListener('click', () => actions.toggleUnit(unit.id));
        buttons.push(button);
      }
    } else {
      title.textContent = t('list.armies');
      const regions = new Set(state.units.filter((unit) => unit.side === side).map((unit) => unit.region));
      for (const id of regions) {
        const units = armyIn(state, id);
        const status = t('list.armyRow', { units: countUnits(units.length), hp: totalHp(units) });
        const button = listButton(regionName(id), status, units[0]!.type);
        button.dataset.action = 'select-army';
        button.dataset.key = id;
        button.classList.toggle('spent', state.activeSide === side && spent.has(id));
        button.addEventListener('click', () => actions.selectRegion(id));
        buttons.push(button);
      }
    }
    // Rebuilding drops the focus and the scroll position, so only when something changed.
    const now = title.textContent + buttons.map((button) => button.outerHTML).join('');
    if (now === listed) return;
    listed = now;
    const active = document.activeElement;
    const key = list.contains(active) ? (active as HTMLElement).dataset.key : undefined;
    const scroll = list.scrollTop;
    list.replaceChildren(...buttons.map((button) => {
      const item = document.createElement('li');
      item.append(button);
      return item;
    }));
    list.scrollTop = scroll;
    if (key !== undefined) (buttons.find((button) => button.dataset.key === key) ?? buttons[0])?.focus();
  }

  /* ---------- Banner ---------- */

  function updateBanner({ state, player }: CampaignView): void {
    const show = state.winner !== null;
    const wasHidden = banner.hidden;
    banner.hidden = !show;
    const sides = part(screen, 'sides');
    if (!show || (!wasHidden && sides.childElementCount > 0)) return;
    if (state.winner) {
      const goal = regionName(scenario.goals[state.winner]!);
      bannerTitle.textContent = t(state.winner === player ? 'victory.won' : 'victory.lost');
      part(screen, 'banner-text').textContent = `${t('campaign.wonBy', {
        side: t(`side.${state.winner}`), goal, date: dateOf(state, world),
      })} ${t('victory.again')}`;
    }
    sides.replaceChildren(...scenario.sides.map((id) => sideButton(id, actions.newCampaign)));
    bannerTitle.focus();
  }

  return {
    update(view) {
      const { state, player } = view;
      const badge = part(screen, 'side');
      part(screen, 'turn').textContent = dateOf(state, world);
      badge.textContent = t(`side.${state.activeSide}`);
      badge.style.setProperty('--side', sideLook[state.activeSide]!.color);

      const flags = part(screen, 'flags');
      flags.hidden = player === null;
      if (player !== null) {
        const points = element('li', '', t('campaign.points', {
          points: state.points[player]!, income: income(state, world, player),
        }));
        points.style.setProperty('--side', sideLook[player]!.color);
        flags.replaceChildren(points);
      }

      details.replaceChildren(...describe(view));
      updateTraining(view);
      showReport(part(screen, 'report'), view.report);
      updateList(view);
      endTurn.disabled = state.winner !== null || player === null || state.battle !== null;
      computerMoves = !endTurn.disabled && state.activeSide !== player;
      endTurn.textContent = t(computerMoves ? 'turn.skip' : 'turn.end');
      updateBanner(view);
    },
    announce(message) {
      part(screen, 'live').textContent = message;
    },
  };
}
