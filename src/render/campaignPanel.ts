import { sideLook } from '../../data/look';
import { attackersOf, forecast, isSurprised } from '../core/campaign/combat';
import { canFight } from '../core/campaign/orders';
import { daysTo } from '../core/campaign/route';
import type { CampaignRules, CampaignState, CampaignUnit, World } from '../core/campaign/types';
import {
  aidFor, areEnemies, areFriends, armyIn, dayOf, grossIncome, hasWon, hourOf, income, isWing, onGround, outputFor,
  regionDef, sharesVictory, ticksPerDay, trainingProblem, upkeep,
} from '../core/campaign/world';
import { t } from '../text';
import { element, part, sideButton, symbolIcon, unitName } from './parts';

/** One line of the report, and the region it is about. */
export interface News {
  readonly text: string;
  readonly region: string | null;
}

export interface CampaignView {
  readonly world: World;
  readonly state: CampaignState;
  /** The side the person plays, or null while there is no campaign. */
  readonly player: string | null;
  readonly selected: string | null;
  /** The units that will follow the next order. */
  readonly chosen: readonly CampaignUnit[];
  /** The way they would take to the region in focus, or null when they cannot get there. */
  readonly path: readonly string[] | null;
  /** Ids of units without supply. */
  readonly hungry: ReadonlySet<string>;
  readonly focus: string | null;
  readonly report: readonly News[];
  readonly paused: boolean;
  readonly speed: number;
  readonly speeds: number;
}

export interface CampaignPanelActions {
  selectRegion(id: string): void;
  selectBattle(id: string): void;
  toggleUnit(id: string): void;
  train(unitType: string): void;
  halt(): void;
  fight(): void;
  togglePause(): void;
  setSpeed(speed: number): void;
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

export function countDays(days: number): string {
  const count = Math.max(Math.round(days), 1);
  return t(count === 1 ? 'count.days.one' : 'count.days.other', { count });
}

/** Strength in whole points. A unit that is still there never shows as 0. */
export function totalHp(units: readonly CampaignUnit[]): number {
  return Math.ceil(units.reduce((sum, unit) => sum + unit.hp, 0) - 1e-6);
}

export function meanOrg(units: readonly CampaignUnit[]): number {
  return Math.round(units.reduce((sum, unit) => sum + unit.org, 0) / Math.max(units.length, 1));
}

/** How a battle leans, in percent. It never promises anything. */
export function leanPercent(share: number): number {
  return Math.min(Math.max(Math.round(share * 100), 1), 99);
}

/** "Moscow", or "Moscow and Alexandria" */
export function regionList(ids: readonly string[]): string {
  return new Intl.ListFormat('en-GB').format(ids.map(regionName));
}

export function dateOf(tick: number, world: World): string {
  return longDate(dayOf(world, tick));
}

/** "1 January 1942" for 1942-01-01 */
export function longDate(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

/** "1 Jan 1942" */
export function shortDate(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

export function countryList(nations: Iterable<string>): string {
  return new Intl.ListFormat('en-GB').format([...nations].map((id) => t(`nation.${id}`)).sort());
}

/** The countries on a side besides the one it is named after: those that fight, and those under occupation. */
export function countriesOf({ scenario: { regions, troops = {} } }: World, side: string): { free: Set<string>; occupied: Set<string> } {
  const free = new Set<string>();
  const occupied = new Set<string>();
  for (const [id, { home, holder = home, nation = home }] of Object.entries(regions)) {
    if (holder === side) free.add(holder === home ? nation : (troops[id] ?? side));
    else if (home === side) occupied.add(nation);
  }
  free.delete(side);
  return { free, occupied: new Set([...occupied].filter((nation) => !free.has(nation) && nation !== side)) };
}

/** What a side has to do to win, in the words for one of the texts that start with `key`. */
export function taskText(key: string, world: World, side: string): string {
  const { goals, deadline } = world.scenario;
  const wanted = goals[side] ?? [];
  const vars = {
    side: t(`side.${side}`),
    goal: regionList(wanted),
    date: deadline ? longDate(deadline.date) : '',
  };
  const holdsOut = deadline?.winner === side;
  if (wanted.length === 0) return t(`${key}.hold`, vars);
  return t(`${key}.${holdsOut ? 'both' : deadline ? 'takeBy' : 'take'}`, vars);
}

const NUMBER = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });

export function createCampaignPanel(
  screen: HTMLElement,
  rules: CampaignRules,
  actions: CampaignPanelActions,
): CampaignPanel {
  const { unitTypes } = rules.battle;
  const details = part(screen, 'details');
  const list = part(screen, 'units');
  const train = part(screen, 'train');
  const banner = part(screen, 'banner');
  const bannerTitle = part(screen, 'banner-title');
  const halt = part<HTMLButtonElement>(screen, 'halt');
  const fight = part<HTMLButtonElement>(screen, 'fight');
  halt.addEventListener('click', actions.halt);
  fight.addEventListener('click', actions.fight);

  /* ---------- Clock ---------- */

  const pause = part<HTMLButtonElement>(screen, 'pause');
  const slower = part<HTMLButtonElement>(screen, 'slower');
  const faster = part<HTMLButtonElement>(screen, 'faster');
  const pips = part(screen, 'pips');
  let speedNow = 1;
  pause.addEventListener('click', actions.togglePause);
  slower.addEventListener('click', () => actions.setSpeed(speedNow - 1));
  faster.addEventListener('click', () => actions.setSpeed(speedNow + 1));

  function updateClock({ world, state, player, paused, speed, speeds }: CampaignView): void {
    const day = shortDate(dayOf(world, state.tick));
    const text = `${day}, ${String(hourOf(world, state.tick)).padStart(2, '0')}:00`;
    const date = part(screen, 'date');
    if (date.textContent !== text) date.textContent = text;
    speedNow = speed;
    const off = player === null || state.winner !== null || state.hexBattle !== null;
    pause.disabled = off;
    pause.setAttribute('aria-label', t(paused ? 'clock.play' : 'clock.pause'));
    pause.classList.toggle('stopped', paused);
    slower.disabled = speed <= 1;
    faster.disabled = speed >= speeds;
    if (pips.childElementCount !== speeds) pips.replaceChildren(...Array.from({ length: speeds }, () => element('i', '')));
    [...pips.children].forEach((pip, i) => pip.classList.toggle('on', i < speed));
    pips.setAttribute('aria-label', t('clock.speed', { speed, speeds }));
    screen.classList.toggle('paused', paused && !off);

    const badge = part(screen, 'side');
    badge.hidden = player === null;
    const purse = part(screen, 'purse');
    purse.hidden = player === null;
    if (player === null) return;
    badge.textContent = t(`side.${player}`);
    badge.style.setProperty('--side', sideLook[player]!.color);
    const aid = aidFor(world, player, dayOf(world, state.tick));
    const line = t('campaign.points', {
      points: Math.floor(state.points[player]!), income: NUMBER.format(income(state, world, player)),
    });
    if (purse.textContent !== line) purse.textContent = line;
    purse.title = t(aid > 0 ? 'campaign.pointsAid' : 'campaign.pointsFrom', {
      gross: NUMBER.format(grossIncome(state, world, player)), upkeep: NUMBER.format(upkeep(state, world, player)), aid,
    });
  }

  /* ---------- Details ---------- */

  function describeRegion({ world, state, hungry, player }: CampaignView, id: string): HTMLElement[] {
    const { terrain, output = 0, nation, home } = regionDef(world, id);
    const lines = [
      element('h2', '', regionName(id)),
      element('p', 'stats', t(output > 0 ? 'region.groundCity' : 'region.ground', {
        nation: t(`nation.${nation ?? home}`),
        terrain: t(`terrain.${terrain}`),
        side: t(`side.${state.owners[id]}`),
        output: NUMBER.format(outputFor(state, world, id)),
      })),
    ];
    const army = armyIn(state, id);
    for (const side of new Set(army.map((unit) => unit.side))) {
      const units = army.filter((unit) => unit.side === side);
      lines.push(element('p', 'stats', t('region.army', {
        side: t(`side.${side}`), units: countUnits(units.length), hp: totalHp(units), org: meanOrg(units),
      })));
    }
    if (army.some((unit) => hungry.has(unit.id) && (player === null || unit.side === player))) {
      lines.push(element('p', 'order', t('region.hungry')));
    }
    return lines;
  }

  function describeBattle({ world, state, player }: CampaignView, region: string): HTMLElement[] {
    const attackers = attackersOf(state, world, region);
    const defenders = onGround(world, armyIn(state, region)).filter((unit) => areEnemies(state, unit.side, attackers[0]?.side ?? ''));
    if (attackers.length === 0 || defenders.length === 0) return [];
    const { attacker, defender, attackerLoss, defenderLoss, since } = state.battles[region]!;
    const { balance, days } = forecast(state, world, attackers, defenders, region);
    const ours = player !== null && areFriends(state, player, defender) ? defender : attacker;
    const lean = ours === attacker ? balance : 1 - balance;
    const row = (side: string, units: readonly CampaignUnit[], lost: number) => element('p', 'stats', t('battle.army', {
      side: t(`side.${side}`), units: countUnits(units.length), hp: totalHp(units), org: meanOrg(units), lost: Math.round(lost),
    }));
    return [
      element('h2', '', t('battle.title', { region: regionName(region) })),
      element('p', 'order strong', t('battle.leans', {
        percent: leanPercent(lean), side: t(`side.${ours}`), days: countDays(days),
      })),
      row(attacker, attackers, attackerLoss),
      row(defender, defenders, defenderLoss),
      element('p', 'stats', t('battle.since', { date: shortDate(dayOf(world, since)) })),
    ];
  }

  /** What picking the focused region would do with the chosen units. */
  function describeOrder({ world, state, chosen, path }: CampaignView, focus: string): HTMLElement[] {
    const { side, region: from } = chosen[0]!;
    const region = regionName(focus);
    const owner = state.owners[focus]!;
    const units = countUnits(chosen.length);
    if (path === null || path.length === 0) {
      const why = !areFriends(state, side, owner) && !areEnemies(state, side, owner) ? 'neutral'
        : onGround(world, chosen).length === 0 ? 'wings' : 'noWay';
      return [element('p', 'order strong', t(`march.${why}`, { region, side: t(`side.${owner}`) }))];
    }
    const walkers = onGround(world, chosen);
    const pace = (unit: CampaignUnit) =>
      path.reduce((sum, step, i) => sum + daysTo(state, world, side, unit.type, path[i - 1] ?? from, step), 0);
    const days = countDays(Math.max(...(walkers.length > 0 ? walkers : chosen).map(pace)));
    const defenders = onGround(world, armyIn(state, focus)).filter((unit) => areEnemies(state, unit.side, side));
    if (defenders.length === 0) {
      const taking = areEnemies(state, side, owner);
      return [element('p', 'order strong', t(taking ? 'march.take' : 'march.here', { region, units, days }))];
    }
    const lines = [element('p', 'order strong', t('attack.target', {
      region, units: countUnits(defenders.length), hp: totalHp(defenders), org: meanOrg(defenders),
    }))];
    if (isSurprised(state, world, side)) {
      lines.push(element('p', 'order', t('attack.surprised', { date: longDate(world.scenario.surprised!.until) })));
    } else {
      const { balance, days: long } = forecast(state, world, chosen, defenders, focus);
      lines.push(element('p', 'order', t(path.length > 1 ? 'attack.oddsLater' : 'attack.odds', {
        percent: leanPercent(balance), days: countDays(long), march: days,
      })));
    }
    return lines;
  }

  function describeChosen({ world, state, chosen, hungry }: CampaignView): HTMLElement[] {
    const lines = [element('p', 'stats', t('army.chosen', {
      units: countUnits(chosen.length), hp: totalHp(chosen), org: meanOrg(chosen),
    }))];
    const goals = new Set(chosen.map((unit) => unit.path.at(-1)).filter((id) => id !== undefined));
    if (goals.size > 0) {
      const [first] = chosen.filter((unit) => unit.path.length > 0);
      const attacking = state.battles[first!.path[0]!] && areEnemies(state, first!.side, state.owners[first!.path[0]!]!);
      lines.push(element('p', 'stats', t(attacking ? 'army.attacking' : 'army.marching', { region: regionList([...goals]) })));
    }
    if (chosen.some(({ id }) => hungry.has(id))) lines.push(element('p', 'order', t('region.hungry')));
    if (chosen.some((unit) => isWing(world, unit)) && onGround(world, chosen).length === 0) {
      lines.push(element('p', 'stats', t('army.wings')));
    }
    return lines;
  }

  function describe(view: CampaignView): HTMLElement[] {
    const { world, state, selected, focus, chosen, player } = view;
    if (chosen.length > 0) {
      const lines = [element('h2', '', regionName(chosen[0]!.region)), ...describeChosen(view)];
      if (focus !== null && focus !== chosen[0]!.region) lines.push(...describeOrder(view, focus));
      return lines;
    }
    for (const id of [focus, selected]) {
      if (id === null) continue;
      const battle = state.battles[id] ? describeBattle(view, id) : [];
      return battle.length > 0 ? battle : describeRegion(view, id);
    }
    if (player === null) return [];
    return [element('p', '', `${taskText('campaign.task', world, player)} ${t('campaign.hint')}`)];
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

  function updateTraining({ world, state, player, selected }: CampaignView): void {
    const mine = player !== null && !state.winner && selected !== null;
    const problems = trainButtons.map(({ type }) =>
      mine ? trainingProblem(state, world, player, selected, type) : 'notHome',
    );
    train.hidden = problems.includes('notHome');
    if (train.hidden) return;
    trainButtons.forEach(({ type, cost, button }, i) => {
      // Not `disabled`, which would drop the keyboard focus after the last unit.
      button.setAttribute('aria-disabled', String(problems[i] !== null));
      button.setAttribute('aria-label', t('train.button', {
        type: t(`unit.${type}`), region: regionName(selected!), cost, days: rules.trainDays[type]!,
      }));
    });
    const coming = state.training.filter((order) => order.region === selected);
    const problem = problems.includes('busy') ? 'busy'
      : problems.every((why) => why === 'points' || why === 'type') ? 'points' : null;
    const { nation, trains } = regionDef(world, selected!);
    const note = [
      trains && nation ? t('train.minor', {
        nation: t(`nation.${nation}`), types: new Intl.ListFormat('en-GB').format(trains.map((type) => t(`unit.${type}`).toLowerCase())),
      }) : '',
      ...coming.map(({ unitType, ready }) => t('train.coming', {
        type: t(`unit.${unitType}`), days: countDays((ready - state.tick) / ticksPerDay(world)),
      })),
      problem ? t(`train.problem.${problem}`, { limit: rules.trainLimit }) : '',
    ].filter(Boolean).join(' ');
    if (trainNote.textContent !== note) trainNote.textContent = note;
  }

  /* ---------- List: battles and armies, or the units of the selected one ---------- */

  let listed = '';

  function listButton(name: string, status: string, icon: string | null): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'unit';
    if (icon !== null) button.append(symbolIcon(icon));
    button.append(element('span', 'unit-name', name), element('span', 'unit-status', status));
    return button;
  }

  function battleButtons({ world, state, player }: CampaignView): HTMLButtonElement[] {
    return Object.keys(state.battles).flatMap((region) => {
      const attackers = attackersOf(state, world, region);
      const defenders = onGround(world, armyIn(state, region));
      const [mine, theirs] = [attackers, defenders].map((units) => units.some(({ side }) => side === player));
      if ((!mine && !theirs) || attackers.length === 0 || defenders.length === 0) return [];
      const { balance } = forecast(state, world, attackers, defenders, region);
      const lean = leanPercent(mine ? balance : 1 - balance);
      const button = listButton(t(mine ? 'list.attack' : 'list.defense', { region: regionName(region) }), `${lean}%`, null);
      button.classList.add('battle-row', lean >= 57 ? 'good' : lean <= 43 ? 'bad' : 'even');
      button.dataset.action = 'select-battle';
      button.dataset.key = `battle ${region}`;
      button.addEventListener('click', () => actions.selectBattle(region));
      return [button];
    });
  }

  function updateList(view: CampaignView): void {
    const { state, player, selected, chosen } = view;
    const army = selected === null || player === null ? [] : armyIn(state, selected).filter((unit) => unit.side === player);
    const title = part(screen, 'list-title');
    const buttons: HTMLButtonElement[] = [];
    if (army.length > 0) {
      title.textContent = t('list.army', { region: regionName(selected!) });
      for (const unit of army) {
        const button = listButton(unitName(unit), t('list.unitRow', { hp: totalHp([unit]), org: Math.round(unit.org) }), unit.type);
        button.dataset.action = 'toggle-unit';
        button.dataset.key = unit.id;
        button.setAttribute('aria-pressed', String(chosen.includes(unit)));
        button.addEventListener('click', () => actions.toggleUnit(unit.id));
        buttons.push(button);
      }
    } else if (player !== null) {
      title.textContent = t('list.armies');
      buttons.push(...battleButtons(view));
      const armies = new Map<string, CampaignUnit[]>();
      for (const unit of state.units) {
        if (unit.side !== player) continue;
        const units = armies.get(unit.region);
        if (units) units.push(unit);
        else armies.set(unit.region, [unit]);
      }
      for (const [id, units] of armies) {
        const button = listButton(
          regionName(id), t('list.armyRow', { units: countUnits(units.length), org: meanOrg(units) }), units[0]!.type,
        );
        button.dataset.action = 'select-army';
        button.dataset.key = id;
        button.classList.toggle('spent', units.every(({ path }) => path.length > 0));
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

  /* ---------- Report ---------- */

  const reportBox = part(screen, 'report');
  let reported: readonly News[] = [];

  function updateReport(news: readonly News[]): void {
    if (news === reported) return;
    reported = news;
    reportBox.replaceChildren(...news.map(({ text, region }) => {
      if (region === null) return element('p', '', text);
      const button = element('button', 'news', text) as HTMLButtonElement;
      button.type = 'button';
      button.dataset.action = 'show-news';
      button.addEventListener('click', () => actions.selectBattle(region));
      return button;
    }));
    reportBox.scrollTop = reportBox.scrollHeight;
  }

  /* ---------- Banner ---------- */

  function updateBanner({ world, state, player }: CampaignView): void {
    const { scenario } = world;
    const show = state.winner !== null;
    const wasHidden = banner.hidden;
    banner.hidden = !show;
    const sides = part(screen, 'sides');
    if (!show || (!wasHidden && sides.childElementCount > 0)) return;
    if (state.winner) {
      const byGoal = hasWon(state, world, state.winner);
      const won = player !== null && sharesVictory(state, player);
      bannerTitle.textContent = t(won ? 'victory.won' : 'victory.lost');
      part(screen, 'banner-text').textContent = `${t(byGoal ? 'campaign.wonBy' : 'campaign.heldOut', {
        side: t(`side.${state.winner}`),
        goal: regionList(scenario.goals[state.winner] ?? []),
        date: dateOf(state.tick, world),
      })} ${t('victory.again')}`;
    }
    sides.replaceChildren(...(scenario.playable ?? scenario.sides).map((id) => sideButton(id, actions.newCampaign)));
    bannerTitle.focus();
  }

  return {
    update(view) {
      const { world, state, player, selected, chosen } = view;
      updateClock(view);
      details.replaceChildren(...describe(view));
      const battle = selected ?? (chosen.length > 0 ? null : view.focus);
      halt.hidden = !chosen.some(({ path }) => path.length > 0);
      const target = chosen.map(({ path }) => path[0]).find((id) => id !== undefined && state.battles[id]) ?? battle;
      fight.hidden = player === null || target === null || !canFight(state, world, player, target);
      fight.dataset.region = target ?? '';
      updateTraining(view);
      updateReport(view.report);
      updateList(view);
      updateBanner(view);
    },
    announce(message) {
      part(screen, 'live').textContent = message;
    },
  };
}
