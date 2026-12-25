import { sideLook } from '../../data/look';
import { attackersOf, forecast, isSurprised, skillOf } from '../core/campaign/combat';
import { daysLeft, treeOf } from '../core/campaign/focus';
import { factoriesFor, factoriesOf, needsOf, resourcesOf, supplyOf } from '../core/campaign/industry';
import { canFight } from '../core/campaign/orders';
import { joinProblem, warProblem } from '../core/campaign/politics';
import { daysTo } from '../core/campaign/route';
import type { ArmyGroup, CampaignRules, CampaignState, CampaignUnit, Stance, World } from '../core/campaign/types';
import {
  areEnemies, areFriends, armyIn, dayOf, hasWon, hourOf, isAtWar, isThere, isWing, onGround, regionDef, sharesVictory, ticksPerDay,
  trainingProblem,
} from '../core/campaign/world';
import { hasText, t } from '../text';
import { fill, flagged, flagIcons } from './flags';
import { icon, setIcon, type IconName } from './icons';
import { named } from './named';
import { colorOf } from './plans';
import {
  element, fact, flaggedLine, gauge, nationChips, part, setLabel, showSide, sideButton, symbolIcon, unitName,
} from './parts';
import { equipmentRow } from './pictures';
import { newsIcons } from './toasts';
import { setTip, tipText } from './tooltip';

/** What a piece of news is about, which decides its picture and color. */
export type NewsKind =
  | 'war' | 'peace' | 'battle' | 'battleWon' | 'battleLost' | 'regionTaken' | 'regionLost' | 'region' | 'focus' | 'unit'
  | 'faction' | 'capitulation' | 'supply' | 'factory' | 'aid' | 'plan' | 'info';

/** One line of the report, and the region it is about. */
export interface News {
  readonly kind: NewsKind;
  /** The day it happened, in a short form. */
  readonly day?: string;
  /** Its countries are `named()`, so that they show with their flags. */
  readonly text: string;
  readonly region: string | null;
}

/** What the next stroke on the map is for. */
export type Tool = 'line' | 'arrow' | 'front' | 'units';

export interface CampaignView {
  readonly world: World;
  readonly state: CampaignState;
  /** The side the person plays, or null while there is no campaign. */
  readonly player: string | null;
  readonly selected: string | null;
  /** The units that will follow the next order. */
  readonly chosen: readonly CampaignUnit[];
  /** The picked army, and what is about to be drawn for it. */
  readonly group: ArmyGroup | null;
  readonly tool: Tool | null;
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
  selectGroup(id: string): void;
  organize(): void;
  assign(group: string | 'new' | null): void;
  useTool(tool: Tool): void;
  runPlan(): void;
  setStance(stance: Stance): void;
  toggleRecruits(): void;
  disband(): void;
  train(unitType: string): void;
  openProduction(): void;
  openFocuses(): void;
  halt(): void;
  fight(): void;
  declareWar(on: string): void;
  joinFaction(faction: string): void;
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

export function groupName({ number }: Pick<ArmyGroup, 'number'>): string {
  return t('group.name', { number });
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

/** What wins on the map of the world, for somebody in a faction or on their own. */
export function worldTask(world: World, state: Pick<CampaignState, 'factions'>, side: string): string {
  const { victory = {}, deadline } = world.scenario;
  const date = deadline ? longDate(deadline.date) : '';
  const faction = state.factions[side];
  if (!faction || !victory[faction]) return t('campaign.task.alone', { date });
  return t('campaign.task.faction', { faction: t(`faction.${faction}`), goal: regionList(victory[faction]), date });
}

const NUMBER = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });

export function createCampaignPanel(
  screen: HTMLElement,
  rules: CampaignRules,
  actions: CampaignPanelActions,
): CampaignPanel {
  const { unitTypes } = rules.battle;
  const maxHp = (units: readonly CampaignUnit[]): number => units.reduce((sum, { type }) => sum + unitTypes[type]!.hp, 0);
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

  const date = part(screen, 'date');
  /** The windows of the calendar: day, month, year, hour. The text around them is for readers of the screen. */
  const windows = ['day', 'month', 'year', 'hour'].map((name) => element('span', `window ${name}`));
  date.append(windows[0]!, ' ', windows[1]!, ' ', windows[2]!, element('span', 'comma', ', '), windows[3]!);

  function updateDate(day: string, hour: string): void {
    [...day.split(' '), hour].forEach((text, i) => {
      if (windows[i]!.textContent !== text) windows[i]!.textContent = text;
    });
  }

  function updateClock({ world, state, player, paused, speed, speeds }: CampaignView): void {
    updateDate(shortDate(dayOf(world, state.tick)), `${String(hourOf(world, state.tick)).padStart(2, '0')}:00`);
    speedNow = speed;
    const off = player === null || state.winner !== null || state.hexBattle !== null;
    pause.disabled = off;
    pause.setAttribute('aria-label', t(paused ? 'clock.play' : 'clock.pause'));
    pause.classList.toggle('stopped', paused);
    setIcon(pause, paused ? 'play' : 'pause');
    slower.disabled = speed <= 1;
    faster.disabled = speed >= speeds;
    if (pips.childElementCount !== speeds) pips.replaceChildren(...Array.from({ length: speeds }, () => element('i', '')));
    [...pips.children].forEach((pip, i) => pip.classList.toggle('on', i < speed));
    pips.setAttribute('aria-label', t('clock.speed', { speed, speeds }));
    screen.classList.toggle('paused', paused && !off);

    const badge = part(screen, 'side');
    badge.hidden = player === null;
    purse.hidden = player === null;
    if (player === null) focusButton.hidden = true;
    if (player === null) return;
    showSide(badge, player, 24);
    updatePurse(world, state, player);
    updateFocus(world, state, player);
  }

  const focusButton = part(screen, 'focus-button');
  focusButton.addEventListener('click', actions.openFocuses);
  const focusDays = part(focusButton, 'days');
  let focusTip = '';
  setTip(focusButton, () => tipText('focus', { title: focusTip }), 'focus');

  function updateFocus(world: World, state: CampaignState, player: string): void {
    const tree = treeOf(world, player);
    const { current } = state.focus[player]!;
    focusButton.hidden = Object.keys(tree).length === 0;
    focusButton.classList.toggle('free', current === null);
    const text = current === null ? t('focus.pick') : t(`focus.${current}`);
    setLabel(focusButton, text);
    const left = Math.max(Math.ceil(daysLeft(state, world, player)), 1);
    const label = current === null ? t('focus.pick') : t('focus.now', { focus: text, days: left });
    if (focusButton.getAttribute('aria-label') !== label) {
      focusButton.setAttribute('aria-label', label);
      focusTip = label;
      focusDays.textContent = current === null ? '' : countDays(left);
      focusButton.style.setProperty('--share', current === null ? '0' : String(1 - left / tree[current]!.days));
    }
  }

  const purse = part(screen, 'purse');
  purse.addEventListener('click', actions.openProduction);
  setTip(purse, () => tipText('production'), 'production');

  /** The factories, and what is in store. */
  function updatePurse(world: World, state: CampaignState, player: string): void {
    const { pool } = state.industry[player]!;
    const facts: { id: string; text: string; short: boolean; resource?: IconName }[] = [
      { id: 'building', text: String(factoriesOf(state, world, player)), short: false },
      ...Object.keys(rules.industry.equipment).map((id) => ({
        id, text: String(Math.floor(pool[id]!)), short: pool[id]! < 1 || supplyOf(state, world, player, id).short !== null,
      })),
    ];
    // Only on a wide screen: what the factories run on, and turn red about.
    const needs = resourcesOf(state, world, player);
    const flows = Object.entries(needs).map(([id, { need, got, own }]) => ({
      id, text: String(Math.round(Math.max(own, got))), short: got < need - 0.05, resource: id as IconName, need: Math.round(need),
    }));
    const now = [...facts, ...flows].map(({ text, short }) => text + short).join();
    if (purse.dataset.now === now) return;
    purse.dataset.now = now;
    purse.setAttribute('aria-label', t('production.open', {
      factories: facts[0]!.text,
      stock: new Intl.ListFormat('en-GB').format(facts.slice(1).map(({ id, text }) => `${t(`line.${id}`)} ${text}`)),
    }));
    purse.replaceChildren(...[...facts, ...flows].map((one) => {
      const { id, text, short, resource } = one;
      const node = element('span', `${short ? 'short' : ''} ${resource ? 'flow' : ''}`.trim());
      node.append(resource ? icon(resource, 'symbol') : symbolIcon(id), text);
      setTip(node, () => (resource
        ? tipText('resource', {
          title: t(`resource.${id}`), icon: resource,
          facts: [[t('tooltip.resource.have'), text], [t('tooltip.resource.need'), String((one as typeof flows[number]).need)]],
          ...(short ? { warning: t('tooltip.resource.short') } : {}),
        })
        : tipText(id === 'building' ? 'factories' : 'stock', {
          title: `${t(id === 'building' ? 'tooltip.factories' : `line.${id}`)}: ${text}`, key: 'P',
          ...(short ? { warning: t('tooltip.stock.short') } : {}),
        })), `purse-${id}`);
      return node;
    }));
  }

  /* ---------- Other countries ---------- */

  const declare = part<HTMLButtonElement>(screen, 'declare');
  const join = part<HTMLButtonElement>(screen, 'join');
  declare.addEventListener('click', () => actions.declareWar(declare.dataset.on!));
  join.addEventListener('click', () => actions.joinFaction(join.dataset.faction!));

  /** What the player can have with the country they have picked a region of. */
  function updateTalks({ world, state, player, selected, chosen, group }: CampaignView): void {
    const owner = selected === null || chosen.length > 0 || group ? undefined : state.owners[selected];
    const other = world.scenario.ideologies && player !== null && !state.winner && owner !== player ? owner : undefined;
    const faction = other && state.factions[other];
    declare.hidden = !other || warProblem(state, world, player!, other) !== null;
    join.hidden = !faction || joinProblem(state, world, player!, faction) !== null;
    if (!declare.hidden) {
      declare.dataset.on = other!;
      fill(part(declare, 'label'), flagged(t('country.declare', { side: named(other!) }), 16));
    }
    if (!join.hidden) {
      join.dataset.faction = faction!;
      setLabel(join, t('country.join', { faction: t(`faction.${faction}`) }));
    }
  }

  /* ---------- Details ---------- */

  /** The top of a dossier: what it is about, with the flag of who holds it. */
  function dossierHead(kicker: string, title: string, side: string | null, star = false): HTMLElement {
    const head = element('div', 'dossier-head');
    const words = element('div', '');
    const name = element('h2', '', title);
    if (star) name.append(icon('star'));
    words.append(element('p', 'kicker', kicker), name);
    head.append(words);
    if (side !== null) {
      const flags = element('span', 'dossier-flags');
      flags.append(...flagIcons(side, 34));
      head.append(flags);
    }
    return head;
  }

  /** Strength and organization of some units, as two instruments. */
  function health(units: readonly CampaignUnit[]): HTMLElement[] {
    const [hp, org] = [totalHp(units), meanOrg(units)];
    return [
      gauge(t('gauge.strength'), t('gauge.hp', { hp }), hp / Math.max(maxHp(units), 1), { icon: 'strength', tip: 'strength' }),
      gauge(t('gauge.organization'), `${org}%`, org / 100, { icon: 'organization', tip: 'organization' }),
    ];
  }

  function force(side: string, units: readonly CampaignUnit[], ...more: HTMLElement[]): HTMLElement {
    const block = element('div', 'force');
    const head = flaggedLine('p', 'force-head', named(side), 16);
    head.append(' ', element('strong', '', countUnits(units.length)));
    block.append(head, ...health(units), ...nationChips(side, units), ...more);
    return block;
  }

  function describeRegion({ world, state, hungry, player }: CampaignView, id: string): HTMLElement[] {
    const { terrain, resources = {}, nation, home } = regionDef(world, id);
    const factories = state.factories[id] ?? 0;
    const owner = state.owners[id]!;
    const capital = Object.values(world.scenario.capitals ?? {}).includes(id);
    const lines = [
      dossierHead(t(`nation.${nation ?? home}`), regionName(id), owner, capital),
      element('p', 'stats held', t('region.held', { terrain: t(`terrain.${terrain}`), side: t(`side.${owner}`) })),
    ];
    lines[1]!.prepend(icon(terrain as IconName));
    lines[1]!.dataset.tip = `terrain.${terrain}`;
    const working = factoriesFor(state, world, id);
    const facts = [
      ...(factories > 0 ? [fact('factory', t('region.factoriesHere'), working < factories
        ? t('gauge.of', { left: NUMBER.format(working), total: factories }) : String(factories), working < factories ? 'factoriesTaken' : 'factoriesHere')] : []),
      ...Object.keys(resources).map((kind) => fact(kind as IconName, t(`resource.${kind}`), String(resources[kind]), 'resourceHere')),
    ];
    if (facts.length > 0) {
      const row = element('ul', 'facts');
      row.append(...facts);
      lines.push(row);
    }
    if (world.scenario.ideologies && player !== null && owner !== player) lines.push(...describeCountry(world, state, player, owner));
    if (world.scenario.skill && owner === player && capital) {
      lines.push(element('p', 'stats', t('country.skillOwn', { percent: Math.round(100 * skillOf(state, world, owner)) })));
    }
    const army = armyIn(state, id);
    for (const side of new Set(army.map((unit) => unit.side))) lines.push(force(side, army.filter((unit) => unit.side === side)));
    if (army.length > 0) lines.push(equipmentRow(army, 52, true));
    if (army.some((unit) => hungry.has(unit.id) && (player === null || unit.side === player))) lines.push(warning(t('region.hungry'), 'supply'));
    return lines;
  }

  function warning(text: string, tip: string): HTMLElement {
    const line = element('p', 'order alarm', text);
    line.prepend(icon('warning'));
    line.dataset.tip = tip;
    return line;
  }

  /** How a country is governed, where it stands, and what it is to the player. */
  function describeCountry(world: World, state: CampaignState, player: string, side: string): HTMLElement[] {
    const faction = state.factions[side];
    const relation = areEnemies(state, player, side) ? 'war' : areFriends(state, player, side) ? 'friend'
      : warProblem(state, world, player, side) === 'democracy' ? 'democracy' : 'neutral';
    const stand = element('p', `relation ${relation}`, t(`country.${relation}`));
    stand.prepend(icon(relation === 'war' ? 'war' : relation === 'friend' ? 'faction' : 'peace'));
    return [
      stand,
      element('p', 'stats', [
        t(faction ? 'country.inFaction' : 'country.alone', {
          side: t(`side.${side}`), ideology: t(`ideology.${world.scenario.ideologies![side] ?? 'neutral'}`), faction: faction ? t(`faction.${faction}`) : '',
        }),
        t('country.skill', { percent: Math.round(100 * skillOf(state, world, side)) }),
      ].join(' ')),
    ];
  }

  function describeBattle({ world, state, player }: CampaignView, region: string): HTMLElement[] {
    const attackers = attackersOf(state, world, region);
    const defenders = onGround(world, armyIn(state, region)).filter((unit) => areEnemies(state, unit.side, attackers[0]?.side ?? ''));
    if (attackers.length === 0 || defenders.length === 0) return [];
    const { attacker, defender, attackerLoss, defenderLoss, since } = state.battles[region]!;
    const { balance, days } = forecast(state, world, attackers, defenders, region);
    const ours = player !== null && areFriends(state, player, defender) ? defender : attacker;
    const lean = ours === attacker ? balance : 1 - balance;
    // A tug of war: the longer color is winning.
    const versus = element('div', 'versus');
    versus.dataset.tip = 'lean';
    versus.setAttribute('aria-hidden', 'true');
    versus.style.setProperty('--share', String(leanPercent(balance) / 100));
    versus.style.setProperty('--one', sideLook[attacker]!.color);
    versus.style.setProperty('--other', sideLook[defender]!.color);
    versus.append(element('strong', '', `${leanPercent(balance)}%`), element('strong', '', `${100 - leanPercent(balance)}%`));
    const lost = (hp: number) => element('p', 'stats losses', t('battle.lost', { hp: Math.round(hp) }));
    return [
      dossierHead(t('battle.kicker', { date: shortDate(dayOf(world, since)) }), t('battle.title', { region: regionName(region) }), null),
      versus,
      element('p', 'order strong', t('battle.leans', {
        percent: leanPercent(lean), side: t(`side.${ours}`), days: countDays(days),
      })),
      force(attacker, attackers, lost(attackerLoss)),
      force(defender, defenders, lost(defenderLoss)),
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
      lines.push(element('p', 'order', t('attack.surprised', { date: longDate(state.caught[side]!) })));
    } else {
      const { balance, days: long } = forecast(state, world, chosen, defenders, focus);
      lines.push(element('p', 'order', t(path.length > 1 ? 'attack.oddsLater' : 'attack.odds', {
        percent: leanPercent(balance), days: countDays(long), march: days,
      })));
    }
    return lines;
  }

  function describeChosen({ world, state, chosen, hungry }: CampaignView): HTMLElement[] {
    const lines = [...health(chosen), equipmentRow(chosen, 52, true)];
    const goals = new Set(chosen.map((unit) => unit.path.at(-1)).filter((id) => id !== undefined));
    if (goals.size > 0) {
      const [first] = chosen.filter((unit) => unit.path.length > 0);
      const attacking = state.battles[first!.path[0]!] && areEnemies(state, first!.side, state.owners[first!.path[0]!]!);
      lines.push(element('p', 'stats', t(attacking ? 'army.attacking' : 'army.marching', { region: regionList([...goals]) })));
    }
    if (chosen.some(({ id }) => hungry.has(id))) lines.push(warning(t('region.hungry'), 'supply'));
    if (chosen.some((unit) => isWing(world, unit)) && onGround(world, chosen).length === 0) {
      lines.push(element('p', 'stats', t('army.wings')));
    }
    return lines;
  }

  function describeGroup({ state, group, tool, hungry }: CampaignView): HTMLElement[] {
    const { id, plan, running, front } = group!;
    const units = state.units.filter((unit) => unit.group === id);
    const head = dossierHead(t('group.kicker', { units: countUnits(units.length), front: front.length }), groupName(group!), null);
    head.style.setProperty('--army', colorOf(group!));
    head.classList.add('army-head');
    const lines = [head, ...(units.length > 0 ? health(units) : [])];
    if (tool) lines.push(element('p', 'order strong', t(`group.how.${tool}`)));
    else if (!plan) lines.push(element('p', 'stats', t('group.holding')));
    else {
      const key = plan.type === 'line' ? 'group.toLine' : 'group.toPoint';
      const goal = plan.type === 'line' ? regionList(plan.regions) : regionName(plan.regions.at(-1)!);
      lines.push(element('p', running ? 'order' : 'stats', `${t(key, { goal })} ${t(running ? 'group.running' : 'group.waiting')}`));
    }
    const cut = units.filter((unit) => hungry.has(unit.id)).length;
    if (cut > 0) lines.push(warning(t('group.hungry', { units: countUnits(cut) }), 'supply'));
    return lines;
  }

  function describe(view: CampaignView): HTMLElement[] {
    const { world, state, selected, focus, chosen, player } = view;
    if (view.group) return describeGroup(view);
    if (chosen.length > 0) {
      const lines = [dossierHead(t('army.picked', { units: countUnits(chosen.length) }), regionName(chosen[0]!.region), chosen[0]!.side), ...describeChosen(view)];
      if (focus !== null && focus !== chosen[0]!.region) lines.push(...describeOrder(view, focus));
      return lines;
    }
    for (const id of [focus, selected]) {
      if (id === null) continue;
      const battle = state.battles[id] ? describeBattle(view, id) : [];
      return battle.length > 0 ? battle : describeRegion(view, id);
    }
    if (player === null) return [];
    const task = world.scenario.victory ? worldTask(world, state, player) : taskText('campaign.task', world, player);
    const orders = element('div', 'note-paper');
    orders.append(element('p', 'kicker', t('campaign.orders')), element('p', 'task', task));
    return [orders, element('p', 'stats', t('campaign.hint'))];
  }

  /* ---------- Armies ---------- */

  const army = part(screen, 'army');
  const assign = part(screen, 'assign');
  const run = part<HTMLButtonElement>(army, 'run');
  const recruits = part<HTMLButtonElement>(army, 'recruits');
  const tools = [...army.querySelectorAll<HTMLButtonElement>('[data-tool]')];
  const stances = [...army.querySelectorAll<HTMLButtonElement>('[data-stance]')];
  run.addEventListener('click', actions.runPlan);
  recruits.addEventListener('click', actions.toggleRecruits);
  part(army, 'disband').addEventListener('click', actions.disband);
  for (const button of tools) button.addEventListener('click', () => actions.useTool(button.dataset.tool as Tool));
  for (const button of stances) button.addEventListener('click', () => actions.setStance(button.dataset.stance as Stance));

  function updateArmy({ state, player, group, tool, chosen }: CampaignView): void {
    army.hidden = group === null || state.winner !== null;
    army.classList.toggle('drawing', tool !== null);
    if (group) {
      run.setAttribute('aria-disabled', String(group.plan === null));
      setLabel(run, t(group.running ? 'group.stop' : 'group.run'), group.running ? 'halt' : 'attack');
      recruits.setAttribute('aria-pressed', String(group.recruits));
      for (const button of tools) button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
      for (const button of stances) button.setAttribute('aria-pressed', String(button.dataset.stance === group.stance));
    }
    assign.hidden = chosen.length === 0 || group !== null || state.winner !== null;
    if (assign.hidden) return;
    const own = state.groups.filter(({ side }) => side === player);
    const together = chosen.every((unit) => unit.group === chosen[0]!.group) ? chosen[0]!.group : null;
    const key = `${together} ${own.map(({ id }) => id).join()}`;
    if (assign.dataset.key === key) return;
    assign.dataset.key = key;
    assign.replaceChildren(
      ...own.map((one) => {
        const button = element('button', 'chip', String(one.number)) as HTMLButtonElement;
        button.type = 'button';
        button.dataset.tip = 'assign';
        button.dataset.action = 'assign';
        button.dataset.group = one.id;
        button.style.setProperty('--army', colorOf(one));
        button.setAttribute('aria-label', groupName(one));
        button.setAttribute('aria-pressed', String(one.id === together));
        button.addEventListener('click', () => (one.id === together ? actions.selectGroup(one.id) : actions.assign(one.id)));
        return button;
      }),
      ...[['new', 'group.new'], ...(together === null ? [] : [['none', 'group.leave']])].map(([to, text]) => {
        const button = element('button', '', t(text!)) as HTMLButtonElement;
        button.type = 'button';
        button.dataset.action = 'assign';
        button.dataset.tip = to === 'new' ? 'newArmy' : 'leaveArmy';
        button.dataset.group = to;
        button.addEventListener('click', () => actions.assign(to === 'new' ? 'new' : null));
        return button;
      }),
    );
  }

  /* ---------- Training ---------- */

  let trainWorld: World | null = null;
  const trainButtons = Object.keys(unitTypes).map((type) => {
    const ready = element('span', 'ready');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.action = 'train';
    button.dataset.unitType = type;
    button.append(
      symbolIcon(type),
      element('span', 'train-name', t(`unit.${type}`)),
      ready,
    );
    setTip(button, () => ({
      title: t('tooltip.train', { type: t(`unit.${type}`) }), text: t('tooltip.train.text'),
      facts: [
        ...Object.entries(needsOf(trainWorld!, type)).map(([kind, amount]) => [t(`line.${kind}`), String(amount)] as const),
        [t('tooltip.train.days'), countDays(rules.trainDays[type]!)],
      ],
      ...(button.dataset.problem ? { warning: button.dataset.problem } : {}),
    }), `train-${type}`);
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-disabled') !== 'true') actions.train(type);
    });
    return { type, ready, button };
  });
  const trainNote = element('p', '');
  train.append(...trainButtons.map(({ button }) => button), trainNote);

  function problemText(problem: string, world: World, state: CampaignState, player: string): string {
    const key = `train.problem.${problem === 'men' && !isAtWar(state, world, player) ? 'menPeace' : problem}`;
    return hasText(key) ? t(key, { limit: rules.trainLimit }) : '';
  }

  function updateTraining({ world, state, player, selected, group }: CampaignView): void {
    const mine = player !== null && !state.winner && selected !== null && group === null;
    const problems = trainButtons.map(({ type }) =>
      mine ? trainingProblem(state, world, player, selected, type) : 'notHome',
    );
    train.hidden = problems.includes('notHome');
    trainWorld = world;
    if (train.hidden) return;
    const { pool } = state.industry[player!]!;
    trainButtons.forEach(({ type, ready, button }, i) => {
      const needs = Object.entries(needsOf(world, type));
      const count = Math.floor(Math.min(...needs.map(([kind, amount]) => pool[kind]! / amount)));
      ready.textContent = t('train.ready', { count });
      // Not `disabled`, which would drop the keyboard focus after the last unit.
      button.setAttribute('aria-disabled', String(problems[i] !== null));
      button.dataset.problem = problems[i] ? problemText(problems[i]!, world, state, player!) : '';
      button.setAttribute('aria-label', t('train.button', {
        type: t(`unit.${type}`), region: regionName(selected!),
        needs: new Intl.ListFormat('en-GB').format(needs.map(([kind, amount]) => `${t(`line.${kind}`)} ${amount}`)), days: rules.trainDays[type]!,
      }));
    });
    const coming = state.training.filter((order) => order.region === selected);
    const problem = problems.includes('busy') ? 'busy'
      : problems.includes('men') ? (isAtWar(state, world, player!) ? 'men' : 'menPeace')
      : problems.every((why) => why === 'equipment' || why === 'type') ? 'equipment' : null;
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

  /** One line of the list. The bar at its foot shows `share`, from 0 to 1. */
  function listButton(name: string, status: string, picture: SVGSVGElement | null, share?: number): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'unit';
    if (picture !== null) button.append(picture);
    button.append(element('span', 'unit-name', name), ' ', element('span', 'unit-status', status));
    if (share !== undefined) {
      button.append(element('i', 'bar'));
      button.style.setProperty('--share', String(share));
      button.classList.toggle('whole', share > 0.995);
      button.dataset.level = share > 0.6 ? 'good' : share > 0.3 ? 'fair' : 'poor';
    }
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
      const button = listButton(t(mine ? 'list.attack' : 'list.defense', { region: regionName(region) }), `${lean}%`, icon(mine ? 'war' : 'shield', 'symbol'), lean / 100);
      button.classList.add('battle-row', lean >= 57 ? 'good' : lean <= 43 ? 'bad' : 'even');
      button.dataset.action = 'select-battle';
      button.dataset.key = `battle ${region}`;
      button.addEventListener('click', () => actions.selectBattle(region));
      return [button];
    });
  }

  function groupButtons({ state, player }: CampaignView): HTMLButtonElement[] {
    const own = state.groups.filter(({ side }) => side === player);
    if (own.length === 0 && state.units.some(({ side }) => side === player)) {
      const button = listButton(t('group.organize'), '', icon('front', 'symbol'));
      button.dataset.tip = 'organize';
      button.dataset.action = 'organize';
      button.dataset.key = 'organize';
      button.addEventListener('click', actions.organize);
      return [button];
    }
    return own.map((group) => {
      const units = state.units.filter((unit) => unit.group === group.id);
      const status = [
        t('list.armyRow', { units: countUnits(units.length), org: units.length > 0 ? meanOrg(units) : 0 }),
        ...(group.plan ? [t(group.running ? 'list.advancing' : 'list.planned')] : []),
      ].join(', ');
      const button = listButton(groupName(group), status, null, units.length > 0 ? meanOrg(units) / 100 : 0);
      button.classList.add('army-row');
      button.style.setProperty('--army', colorOf(group));
      const badge = element('span', 'badge', String(group.number));
      badge.setAttribute('aria-hidden', 'true');
      button.prepend(badge);
      button.dataset.action = 'select-group';
      button.dataset.key = `group ${group.id}`;
      button.addEventListener('click', () => actions.selectGroup(group.id));
      return button;
    });
  }

  /** A line for every region where some of these units are. */
  function standButtons(units: readonly CampaignUnit[]): HTMLButtonElement[] {
    const stands = new Map<string, CampaignUnit[]>();
    for (const unit of units) {
      const stand = stands.get(unit.region);
      if (stand) stand.push(unit);
      else stands.set(unit.region, [unit]);
    }
    return [...stands].map(([id, there]) => {
      const button = listButton(
        regionName(id), t('list.armyRow', { units: countUnits(there.length), org: meanOrg(there) }), symbolIcon(there[0]!.type), meanOrg(there) / 100,
      );
      button.dataset.action = 'select-army';
      button.dataset.key = id;
      button.classList.toggle('spent', there.every(({ path }) => path.length > 0));
      button.addEventListener('click', () => actions.selectRegion(id));
      return button;
    });
  }

  function updateList(view: CampaignView): void {
    const { state, player, selected, chosen, group } = view;
    const army = selected === null || player === null ? [] : armyIn(state, selected).filter((unit) => unit.side === player);
    const title = part(screen, 'list-title');
    const buttons: HTMLButtonElement[] = [];
    if (group) {
      title.textContent = t('list.group', { army: groupName(group) });
      buttons.push(...standButtons(state.units.filter((unit) => unit.group === group.id)));
    } else if (army.length > 0) {
      title.textContent = t('list.army', { region: regionName(selected!) });
      for (const unit of army) {
        const button = listButton(unitName(unit), t('list.unitRow', { hp: totalHp([unit]), org: Math.round(unit.org) }), symbolIcon(unit.type), unit.org / 100);
        button.dataset.action = 'toggle-unit';
        button.dataset.key = unit.id;
        button.setAttribute('aria-pressed', String(chosen.includes(unit)));
        button.addEventListener('click', () => actions.toggleUnit(unit.id));
        buttons.push(button);
      }
    } else if (player !== null) {
      title.textContent = t('list.armies');
      buttons.push(...battleButtons(view), ...groupButtons(view));
      buttons.push(...standButtons(state.units.filter((unit) => unit.side === player && unit.group === null)));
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
    if (key !== undefined) (buttons.find((button) => button.dataset.key === key) ?? buttons[0])?.focus({ preventScroll: true });
  }

  /* ---------- Report ---------- */

  const reportBox = part(screen, 'report');
  let reported: readonly News[] = [];

  function updateReport(news: readonly News[]): void {
    if (news === reported) return;
    reported = news;
    reportBox.replaceChildren(...news.map(({ text, region, kind, day }) => {
      const line = flaggedLine(region === null ? 'p' : 'button', `news ${kind}`, text);
      if (day) line.prepend(element('span', 'news-day', day), ' ');
      line.prepend(icon(newsIcons[kind]));
      if (region === null) return line;
      (line as HTMLButtonElement).type = 'button';
      line.dataset.action = 'show-news';
      line.addEventListener('click', () => actions.selectBattle(region));
      return line;
    }));
    reportBox.scrollTop = reportBox.scrollHeight;
  }

  /* ---------- Banner ---------- */

  function updateBanner({ world, state, player }: CampaignView): void {
    const { scenario } = world;
    const gone = player !== null && !isThere(state, world, player);
    const show = state.winner !== null || gone;
    const wasHidden = banner.hidden;
    banner.hidden = !show;
    const sides = part(screen, 'sides');
    if (!show || (!wasHidden && sides.childElementCount > 0)) return;
    if (state.winner) {
      const byGoal = hasWon(state, world, state.winner);
      const faction = scenario.victory && state.factions[state.winner];
      const won = player !== null && sharesVictory(state, world, player);
      bannerTitle.textContent = t(won ? 'victory.won' : 'victory.lost');
      part(screen, 'banner-text').textContent = `${t(byGoal ? 'campaign.wonBy' : faction ? 'campaign.strongest' : 'campaign.heldOut', {
        side: faction ? t(`faction.${faction}`) : t(`side.${state.winner}`),
        goal: regionList((faction ? scenario.victory![faction] : scenario.goals[state.winner]) ?? []),
        date: dateOf(state.tick, world),
      })} ${t('victory.again')}`;
    } else {
      bannerTitle.textContent = t('victory.lost');
      part(screen, 'banner-text').textContent = `${t('campaign.fallen', { side: t(`side.${player!}`), date: dateOf(state.tick, world) })} ${t('victory.again')}`;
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
      updateTalks(view);
      updateArmy(view);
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
