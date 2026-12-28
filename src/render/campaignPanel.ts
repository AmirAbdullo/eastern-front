import { sideLook } from '../../data/look';
import { attackersOf, forecast, skillOf } from '../core/campaign/combat';
import { doctrineOf, scorchedAt, viewsOf } from '../core/campaign/doctrine';
import { daysLeft, isAlert, isHeldUp, isMet, treeOf } from '../core/campaign/focus';
import { factoriesFor, needsOf } from '../core/campaign/industry';
import { trendOf } from '../core/campaign/ideology';
import { joinProblem, warProblem } from '../core/campaign/politics';
import { heldBy, hopeOf, pocketAt } from '../core/campaign/prisoners';
import type { ArmyGroup, CampaignRules, CampaignState, CampaignUnit, Stance, World } from '../core/campaign/types';
import {
  areEnemies, areFriends, armyIn, dayOf, homeOf, hourOf, isAtWar, isOnHold, isThere, isWing, onGround, provinceDef, regionDef, regionOf, ruleOf, sharesOf, sharesVictory, ticksPerDay,
  trainingProblem,
} from '../core/campaign/world';
import type { SoundName } from '../sound';
import { hasText, t } from '../text';
import {
  regionName, comingUnits, countFront, countryAt, countUnits, groupName, countDays, groundEffect, totalHp, meanOrg, leanPercent, dateOf,
  sharePercents, shortDate, taskText, victoryText, worldTask,
} from './campaignText';
import { countMen, reasonList } from './dealText';
import { fill, flagged, flagIcons } from './flags';
import { icon, setIcon, type IconName } from './icons';
import { ideaBar, ideaNames } from './ideas';
import { named } from './named';
import { orderLines, type Way } from './orderText';
import { colorOf } from './plans';
import {
  element, fact, flaggedLine, gauge, moveWithFocus, nationChips, part, setLabel, showSide, sideButton, symbolIcon, unitName,
} from './parts';
import { equipmentRow } from './pictures';
import { placeList, placeName, shortList } from './placeNames';
import { dateOn, ideologyName, isStill, signed, willFight } from './politicsText';
import { battleToFight, describedProvince, pocketToDecide, talksOf } from './subject';
import { newsIcons } from './toasts';
import { setTip, tipText } from './tooltip';

/** What a piece of news is about, which decides its picture and color. */
export type NewsKind =
  | 'war' | 'peace' | 'battle' | 'battleWon' | 'battleLost' | 'regionTaken' | 'regionLost' | 'region' | 'advance' | 'retreat' | 'focus' | 'unit'
  | 'faction' | 'capitulation' | 'prisoners' | 'talks' | 'decision' | 'supply' | 'factory' | 'aid' | 'plan' | 'regime' | 'info';

/** One line of the report, and the province it is about. */
export interface News {
  readonly kind: NewsKind;
  /** The day it happened, in a short form. */
  readonly day?: string;
  /** Its countries are `named()`, so that they show with their flags. */
  readonly text: string;
  readonly province: string | null;
  /** Only for the dispatches: nobody has to look up from the map for it. */
  readonly quiet?: boolean;
  readonly sound?: SoundName;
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
  /** The provinces whose units the list offers, also when some of them were left behind. */
  readonly places: readonly string[];
  /** The picked army, and what is about to be drawn for it. */
  readonly group: ArmyGroup | null;
  readonly tool: Tool | null;
  /** The ways they would take to the province in focus, or null when they cannot get there. */
  readonly ways: readonly Way[] | null;
  /** Ids of units without supply. */
  readonly hungry: ReadonlySet<string>;
  readonly focus: string | null;
  /** The map is seen from far away, where states matter more than single provinces. */
  readonly far: boolean;
  readonly report: readonly News[];
  readonly paused: boolean;
  readonly speed: number;
  readonly speeds: number;
}

export interface CampaignPanelActions {
  selectProvince(id: string): void;
  selectBattle(id: string): void;
  /** Picks them, or leaves them out when all of them are picked. */
  toggleUnits(ids: readonly string[]): void;
  selectGroup(id: string): void;
  organize(): void;
  assign(group: string | 'new' | null): void;
  useTool(tool: Tool): void;
  runPlan(): void;
  setStance(stance: Stance): void;
  toggleRecruits(): void;
  disband(): void;
  train(unitType: string): void;
  openFocuses(): void;
  halt(): void;
  fight(): void;
  declareWar(on: string): void;
  joinFaction(faction: string): void;
  talk(to: string): void;
  /** Opens the board about the government of a country. */
  openPolitics(side: string): void;
  decidePocket(province: string): void;
  togglePause(): void;
  setSpeed(speed: number): void;
  newCampaign(player: string): void;
}

export interface CampaignPanel {
  update(view: CampaignView): void;
  /** Something else was picked, and its name is at the top. */
  scrollUp(): void;
  announce(message: string): void;
}

const NUMBER = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
/** Changes in percent, with a sign. */
const CHANGE = new Intl.NumberFormat('en-GB', { style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero' });
/** Most battles in the list, and most units in it one by one. */
const MOST_BATTLES = 8;
const MOST_SINGLE = 8;

export function createCampaignPanel(
  screen: HTMLElement,
  rules: CampaignRules,
  actions: CampaignPanelActions,
): CampaignPanel {
  const { unitTypes } = rules.battle;
  const maxHp = (units: readonly CampaignUnit[]): number => units.reduce((sum, { type }) => sum + unitTypes[type]!.hp, 0);
  const aside = screen.querySelector('aside')!;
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

  const badge = part<HTMLButtonElement>(screen, 'side');
  badge.addEventListener('click', () => actions.openPolitics(badge.dataset.side!));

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

    badge.hidden = player === null;
    if (player === null) focusButton.hidden = true;
    if (player === null) return;
    showSide(badge, player, 24);
    // Campaigns that are only about the war have no governments.
    badge.disabled = !state.politics[player];
    // There is no board to explain then.
    if (badge.disabled) delete badge.dataset.tip;
    else badge.dataset.tip = 'government';
    badge.setAttribute('aria-label', badge.disabled ? t(`side.${player}`) : t('badge.politics', { side: t(`side.${player}`) }));
    badge.dataset.side = player;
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
    const held = isHeldUp(state, world, player);
    const label = current === null ? t('focus.pick') : t(held ? 'focus.held' : 'focus.now', { focus: text, days: left });
    if (focusButton.getAttribute('aria-label') !== label) {
      focusButton.setAttribute('aria-label', label);
      focusTip = label;
      focusDays.textContent = current === null ? '' : held ? t('focus.onHold') : countDays(left);
      focusButton.style.setProperty('--share', current === null ? '0' : String(1 - left / tree[current]!.days));
    }
  }

  /* ---------- Other countries ---------- */

  const declare = part<HTMLButtonElement>(screen, 'declare');
  const join = part<HTMLButtonElement>(screen, 'join');
  declare.addEventListener('click', () => actions.declareWar(declare.dataset.on!));
  join.addEventListener('click', () => actions.joinFaction(join.dataset.faction!));
  const talk = part<HTMLButtonElement>(screen, 'talk');
  const politics = part<HTMLButtonElement>(screen, 'politics');
  const pocket = part<HTMLButtonElement>(screen, 'pocket');
  talk.addEventListener('click', () => actions.talk(talk.dataset.to!));
  politics.addEventListener('click', () => actions.openPolitics(politics.dataset.side!));
  pocket.addEventListener('click', () => actions.decidePocket(pocket.dataset.province!));

  /** What the player can have with the country that the panel describes. */
  function updateTalks(view: CampaignView): void {
    const { declare: other, join: faction, talk: to, politics: governed } = talksOf(view);
    const cutOff = pocketToDecide(view);
    pocket.hidden = cutOff === null;
    if (cutOff !== null) pocket.dataset.province = cutOff;
    talk.hidden = to === null;
    if (to !== null) {
      talk.dataset.to = to;
      fill(part(talk, 'label'), flagged(t('country.talk', { side: named(to) }), 16));
    }
    politics.hidden = governed === null;
    if (governed !== null) {
      politics.dataset.side = governed;
      fill(part(politics, 'label'), flagged(t('country.politics', { side: named(governed) }), 16));
    }
    declare.hidden = other === null;
    join.hidden = faction === null;
    if (other !== null) {
      declare.dataset.on = other;
      fill(part(declare, 'label'), flagged(t('country.declare', { side: named(other) }), 16));
    }
    if (faction !== null) {
      join.dataset.faction = faction;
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

  /** What a province is like: the ground, rivers, bunkers, and what the towns in it count for. */
  function describeGround(world: World, state: CampaignState, id: string): HTMLElement[] {
    const { terrain, points, rivers = [], fort } = provinceDef(world, id);
    const line = element('p', 'stats held', t('province.held', { terrain: t(`terrain.${terrain}`), side: t(`side.${state.holders[id]}`) }));
    line.prepend(icon(terrain as IconName));
    line.dataset.tip = `terrain.${terrain}`;
    const { march, defense } = groundEffect(world.rules, terrain);
    const facts = [
      ...(points ? [fact('star', t(points === 1 ? 'province.point' : 'province.points'), String(points), 'points')] : []),
      ...(march !== 0 ? [fact('moves', t('province.march'), CHANGE.format(march), `terrain.${terrain}`)] : []),
      ...(defense !== 0 ? [fact('shield', t('province.defense'), CHANGE.format(defense), `terrain.${terrain}`)] : []),
      ...(fort && areFriends(state, homeOf(state, world, id), state.holders[id]!) ? [fact('fortress', t('province.fort'), CHANGE.format(fort), 'fort')] : []),
      ...(rivers.length > 0 ? [fact('river', t(rivers.length === 1 ? 'province.river' : 'province.rivers'), String(rivers.length), 'riverHere')] : []),
    ];
    const burnt = scorchedAt(state, world, id);
    return [line, ...factRow(facts), ...(burnt ? [warning(t('province.scorched', {
      rest: Math.round(100 * burnt.rest), speed: Math.round(100 * burnt.speed), date: shortDate(dayOf(world, state.scorched[id]!)),
    }), 'scorched')] : [])];
  }

  /** What is special about how a country fights. */
  function describeDoctrine(world: World, state: CampaignState, side: string): HTMLElement[] {
    const doctrine = doctrineOf(world, side);
    const { reserve, scorched } = doctrine ?? {};
    const lines = [
      ...(reserve ? [t('doctrine.reserve', { count: reserve.waiting, percent: Math.round(100 * reserve.rest) })] : []),
      ...(scorched && (scorched.when ?? []).every((one) => isMet(state, world, side, one)) ? [t('doctrine.scorched', { days: scorched.days })] : []),
      ...viewsOf(state, world, side, 'pocket').map(({ id }) => t(`doctrine.${id}`)),
      ...(isAlert(state, world, side) ? [t('doctrine.alert')] : []),
    ];
    if (lines.length === 0) return [];
    const list = element('ul', 'terms doctrine');
    list.append(...lines.map((line) => element('li', '', line)));
    return [element('h3', 'kicker', t('doctrine.title')), list];
  }

  function factRow(facts: readonly HTMLElement[]): HTMLElement[] {
    if (facts.length === 0) return [];
    const row = element('ul', 'facts');
    row.append(...facts);
    return [row];
  }

  /** The state around a province: whose it is, who holds how much of it while that is open, and what it gives. */
  function describeState(world: World, state: CampaignState, region: string, titled: boolean): HTMLElement {
    const { resources = {} } = regionDef(world, region);
    const [owner, home] = [state.owners[region]!, state.homes[region]!];
    const node = element('section', 'state-box');
    if (titled) node.append(element('h3', 'kicker', t('state.title', { state: regionName(region) })));
    const line = flaggedLine('p', 'state-owner', t(owner === home ? 'state.owner' : 'state.occupied', { side: named(owner), home: t(`side.${home}`) }), 16);
    line.classList.toggle('occupied', owner !== home);
    node.append(line);
    const shares = sharePercents(sharesOf(state, world, region));
    if (shares.length > 1) {
      const bar = element('div', 'shares');
      bar.setAttribute('aria-hidden', 'true');
      bar.append(...shares.map(([side, percent]) => {
        const piece = element('i', '');
        piece.style.setProperty('--share', String(percent));
        piece.style.setProperty('--side', sideLook[side]!.color);
        return piece;
      }));
      const names = element('ul', 'chips');
      names.append(...shares.map(([side, percent]) => flaggedLine('li', '', t('state.share', { side: named(side), percent }), 16)));
      node.dataset.tip = 'shares';
      node.append(bar, names);
    }
    const factories = state.factories[region] ?? 0;
    const working = factoriesFor(state, world, region);
    node.append(...factRow([
      ...(factories > 0 ? [fact('factory', t(factories === 1 && working === 1 ? 'state.factory' : 'state.factories'), working < factories
        ? t('gauge.of', { left: NUMBER.format(working), total: factories }) : String(factories), working < factories ? 'factoriesTaken' : 'factoriesHere')] : []),
      ...Object.keys(resources).map((kind) => fact(kind as IconName, t(`resource.${kind}`), String(resources[kind]), 'resourceHere')),
    ]));
    return node;
  }

  function describeProvince({ world, state, hungry, player, far }: CampaignView, id: string): HTMLElement[] {
    const region = regionOf(world, id);
    const { nation, home } = regionDef(world, region);
    const side = countryAt(state, world, id, far);
    const capital = Object.values(world.scenario.capitals ?? {}).includes(far ? region : id);
    const land = t(`nation.${nation ?? home}`);
    const isForeign = world.scenario.ideologies !== undefined && player !== null && side !== player;
    const country = isForeign ? describeCountry(world, state, player, side) : side === player ? describeIdeas(world, state, side, player) : [];
    if (world.scenario.skill && side === player && capital) {
      country.push(element('p', 'stats', t('country.skillOwn', { percent: Math.round(100 * skillOf(state, world, side)) })));
    }
    // A map of one front has no capitals, only cities to fight for.
    const seat = world.scenario.capitals ? capital : Object.values(world.scenario.goals).flat().includes(id);
    if (seat) country.push(...describeDoctrine(world, state, side));
    const army = armyIn(state, id);
    const forces = [
      ...[...new Set(army.map((unit) => unit.side))].map((one) => force(one, army.filter((unit) => unit.side === one))),
      ...(army.length > 0 ? [equipmentRow(army, 52, true)] : []),
      ...(army.some((unit) => hungry.has(unit.id) && (player === null || unit.side === player)) ? [warning(t('province.hungry'), 'supply')] : []),
      ...[...new Set(army.map((unit) => unit.side))].flatMap((one) => describePocket(world, state, one, id)),
    ];
    if (far) {
      return [
        dossierHead(land, regionName(region), side, capital), describeState(world, state, region, false), ...country,
        ...(id === region ? [] : [element('h3', 'kicker', t('province.title', { province: placeName(id) }))]), ...describeGround(world, state, id), ...forces,
      ];
    }
    return [
      dossierHead(id === region ? land : t('province.of', { state: regionName(region), country: land }), placeName(id), side, capital),
      // Of an enemy the troops matter most, and of everybody else what they are to the player.
      ...describeGround(world, state, id), ...(isForeign && !areEnemies(state, player, side) ? [...country, ...forces] : forces),
      describeState(world, state, region, true), ...(isForeign && !areEnemies(state, player, side) ? [] : country),
    ];
  }

  /** How long troops have been cut off, and what speaks for holding out. */
  function describePocket(world: World, state: CampaignState, side: string, province: string): HTMLElement[] {
    const cutOff = pocketAt(state, side, province);
    if (!cutOff) return [];
    const box = element('section', 'pocket-box');
    const days = Math.floor((state.tick - cutOff.since) / ticksPerDay(world));
    box.append(
      flaggedLine('h3', 'kicker', t('pocket.title', { side: named(side), units: countUnits(cutOff.unitIds.length) }), 14),
      element('p', 'stats', days < 1 ? t('pocket.today') : t('pocket.since', { days: countDays(days) })),
      reasonList('reason.pocket', hopeOf(state, world, cutOff)),
    );
    return [box];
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
    const problem = warProblem(state, world, player, side);
    const relation = areEnemies(state, player, side) ? (isOnHold(state, player, side) ? 'truce' : 'war') : areFriends(state, player, side) ? 'friend'
      : problem === 'democracy' || problem === 'disorder' ? problem : 'neutral';
    const stand = element('p', `relation ${relation}`, t(`country.${relation}`));
    stand.prepend(icon(relation === 'war' ? 'war' : relation === 'friend' ? 'faction' : 'peace'));
    const [ours, theirs] = [heldBy(state, player, side), heldBy(state, side, player)];
    return [
      stand,
      ...(theirs > 0 ? [element('p', 'stats', t('talks.lost', { men: countMen(theirs) }))] : []),
      ...(ours > 0 ? [element('p', 'stats', t('talks.held', { men: countMen(ours) }))] : []),
      element('p', 'stats', [
        t(faction ? 'country.inFaction' : 'country.alone', {
          side: t(`side.${side}`), ideology: t(`ideology.${ruleOf(state, side)}`), faction: faction ? t(`faction.${faction}`) : '',
        }),
        t('country.skill', { percent: Math.round(100 * skillOf(state, world, side)) }),
      ].join(' ')),
      // At war with this very country, nobody wonders why its friends keep the door shut.
      ...(faction && relation !== 'war' && relation !== 'truce' && joinProblem(state, world, player, faction) === 'enemy'
        ? [element('p', 'stats', t('country.join.enemy', { faction: t(`faction.${faction}`) }))] : []),
      ...describeIdeas(world, state, side, player),
    ];
  }

  /** What the people of a country want, and whether that helps their government. */
  function describeIdeas(world: World, state: CampaignState, side: string, player: string | null): HTMLElement[] {
    const own = state.politics[side];
    if (!own) return [];
    const { rule, support, crisis, war, unrest } = own;
    const month = trendOf(state, world, side)[rule];
    const isFallen = state.fallen.includes(side);
    const line = isFallen ? t('politics.causes.fallen')
      : war ? t('country.ideas.war', { date: dateOn(world, war.until), ideology: ideologyName(war.to) })
      : crisis ? t(willFight(state, world, side, player) ? 'country.ideas.fights' : 'country.ideas.crisis', { date: dateOn(world, crisis.until), ideology: ideologyName(crisis.to) })
      : unrest > state.tick ? t('country.ideas.unrest', { date: dateOn(world, unrest) })
      : isStill(month) ? t('country.trend.steady') : t(month > 0 ? 'country.trend' : 'country.trend.less', { by: signed(Math.abs(month)).replace('+', '') });
    const box = element('section', 'ideas-box');
    box.append(element('h3', 'kicker', t('country.ideas')), ideaBar(support), ideaNames(support, world.rules.politics.majority), element('p', (war || crisis) && !isFallen ? 'order alarm' : 'stats', line));
    return [box];
  }

  function describeBattle({ world, state, player }: CampaignView, province: string): HTMLElement[] {
    const attackers = attackersOf(state, world, province);
    const defenders = onGround(world, armyIn(state, province)).filter((unit) => areEnemies(state, unit.side, attackers[0]?.side ?? ''));
    if (attackers.length === 0 || defenders.length === 0) return [];
    const { attacker, defender, attackerLoss, defenderLoss, since } = state.battles[province]!;
    const { balance, days } = forecast(state, world, attackers, defenders, province);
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
      dossierHead(t('battle.kicker', { date: shortDate(dayOf(world, since)) }), t('battle.title', { region: placeName(province) }), null),
      versus,
      element('p', 'order strong', t('battle.leans', {
        percent: leanPercent(lean), side: t(`side.${ours}`), days: countDays(days),
      })),
      force(attacker, attackers, lost(attackerLoss)),
      force(defender, defenders, lost(defenderLoss)),
    ];
  }

  function describeChosen({ world, state, chosen, hungry, focus, ways }: CampaignView): HTMLElement[] {
    const lines = [...health(chosen), equipmentRow(chosen, 52, true)];
    const goals = new Set(chosen.map((unit) => unit.path.at(-1)).filter((id) => id !== undefined));
    if (goals.size > 0) {
      const [first] = chosen.filter((unit) => unit.path.length > 0);
      const attacking = state.battles[first!.path[0]!] && areEnemies(state, first!.side, state.holders[first!.path[0]!]!);
      lines.push(element('p', 'stats', t(attacking ? 'army.attacking' : 'army.marching', { region: placeList([...goals]) })));
    }
    if (chosen.some(({ id }) => hungry.has(id))) lines.push(warning(t('province.hungry'), 'supply'));
    if (chosen.some((unit) => isWing(world, unit)) && onGround(world, chosen).length === 0) {
      lines.push(element('p', 'stats', t('army.wings')));
    }
    // Where they stand, unless the player is looking at where they could go.
    const here = chosen.some(({ province }) => province === focus);
    if (focus !== null && !here) {
      lines.push(...orderLines(state, world, chosen, ways, focus).map(({ text, strong }) => element('p', strong ? 'order strong' : 'order', text)));
      return lines;
    }
    const province = here ? focus! : chosen[0]!.province;
    if (chosen.some((unit) => unit.province !== province)) lines.push(element('h3', 'kicker', t('province.title', { province: placeName(province) })));
    lines.push(...describeGround(world, state, province), describeState(world, state, regionOf(world, province), true));
    return lines;
  }

  function describeGroup({ world, state, group, tool, hungry }: CampaignView): HTMLElement[] {
    const { id, plan, running, front } = group!;
    const units = state.units.filter((unit) => unit.group === id);
    const head = dossierHead(t('group.kicker', { units: countUnits(units.length), front: countFront(front.length) }), groupName(group!), null);
    head.style.setProperty('--army', colorOf(group!));
    head.classList.add('army-head');
    const lines = [head, ...(units.length > 0 ? health(units) : [])];
    if (tool) lines.push(element('p', 'order strong', t(`group.how.${tool}`)));
    else if (!plan) lines.push(element('p', 'stats', t('group.holding')));
    else {
      const key = plan.type === 'line' ? 'group.toLine' : 'group.toPoint';
      // A line goes over many provinces, so it is named after the states.
      const goal = plan.type === 'line'
        ? shortList([...new Set(plan.provinces.map((one) => regionName(regionOf(world, one))))], 4) : placeName(plan.provinces.at(-1)!);
      lines.push(element('p', running ? 'order' : 'stats', `${t(key, { goal })} ${t(running ? 'group.running' : 'group.waiting')}`));
    }
    const cut = units.filter((unit) => hungry.has(unit.id)).length;
    if (cut > 0) lines.push(warning(t('group.hungry', { units: countUnits(cut) }), 'supply'));
    return lines;
  }

  function describe(view: CampaignView): HTMLElement[] {
    const { world, state, chosen, player } = view;
    if (view.group) return describeGroup(view);
    if (chosen.length > 0) {
      const from = new Set(chosen.map(({ province }) => province));
      const head = dossierHead(t('army.picked', { units: countUnits(chosen.length) }), placeList([...from], 2), chosen[0]!.side);
      head.classList.toggle('several', from.size > 1);
      return [head, ...describeChosen(view)];
    }
    const id = describedProvince(view);
    if (id !== null) {
      const battle = state.battles[id] ? describeBattle(view, id) : [];
      return battle.length > 0 ? battle : describeProvince(view, id);
    }
    if (player === null) return [];
    const task = world.scenario.victory ? worldTask(world, state, player) : taskText('campaign.task', world, player);
    const orders = element('div', 'note-paper');
    orders.append(element('p', 'kicker', t('campaign.orders')), element('p', 'task', task));
    return [orders, element('p', 'stats', t('campaign.hint')), ...describeIdeas(world, state, player, player), ...describeDoctrine(world, state, player)];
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
  const trainTitle = element('h3', 'kicker');
  train.append(trainTitle, ...trainButtons.map(({ button }) => button), trainNote);

  function problemText(problem: string, world: World, state: CampaignState, player: string): string {
    const key = `train.problem.${problem === 'men' && !isAtWar(state, world, player) ? 'menPeace' : problem}`;
    return hasText(key) ? t(key, { limit: rules.trainLimit }) : '';
  }

  function updateTraining({ world, state, player, selected: at, chosen, group }: CampaignView): void {
    // Training belongs to the state, wherever in it the player looks. Whoever leads troops in its fields does not think of it.
    const region = at === null ? null : regionOf(world, at);
    const selected = chosen.length > 0 && at !== region ? null : region;
    const mine = player !== null && !state.winner && selected !== null && group === null;
    const problems = trainButtons.map(({ type }) =>
      mine ? trainingProblem(state, world, player, selected, type) : 'notHome',
    );
    train.hidden = problems.includes('notHome');
    trainWorld = world;
    if (train.hidden) return;
    const title = t('train.title', { state: regionName(selected!) });
    if (trainTitle.textContent !== title) trainTitle.textContent = title;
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
      ...comingUnits(coming, state, world),
      problem ? t(`train.problem.${problem}`, { limit: rules.trainLimit }) : '',
    ].filter(Boolean).join(' ');
    if (trainNote.textContent !== note) trainNote.textContent = note;
  }

  /* ---------- List: battles and armies, or the units of the selected one ---------- */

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

  /** The battles of the player, the biggest and those for cities first. */
  function battleRows({ world, state, player }: CampaignView): HTMLElement[] {
    const rows = Object.keys(state.battles).flatMap((province) => {
      const attackers = attackersOf(state, world, province);
      const defenders = onGround(world, armyIn(state, province));
      const [mine, theirs] = [attackers, defenders].map((units) => units.some(({ side }) => side === player));
      if ((!mine && !theirs) || attackers.length === 0 || defenders.length === 0) return [];
      const { balance } = forecast(state, world, attackers, defenders, province);
      const lean = leanPercent(mine ? balance : 1 - balance);
      const button = listButton(t(mine ? 'list.attack' : 'list.defense', { region: placeName(province) }), `${lean}%`, icon(mine ? 'war' : 'shield', 'symbol'), lean / 100);
      button.classList.add('battle-row', lean >= 57 ? 'good' : lean <= 43 ? 'bad' : 'even');
      button.dataset.action = 'select-battle';
      button.dataset.key = `battle ${province}`;
      button.addEventListener('click', () => actions.selectBattle(province));
      return [{ button, weight: attackers.length + defenders.length + (state.factories[province] ? 10 : 0) }];
    }).toSorted((a, b) => b.weight - a.weight);
    const more = rows.length - MOST_BATTLES;
    return [
      ...rows.slice(0, MOST_BATTLES).map(({ button }) => button),
      ...(more > 0 ? [element('p', 'stats', t(more === 1 ? 'list.moreBattles.one' : 'list.moreBattles.other', { count: more }))] : []),
    ];
  }

  /** As long as there are no armies, the staff offers to set them up. */
  function organizeButton({ state, player }: CampaignView): HTMLButtonElement[] {
    if (state.groups.some(({ side }) => side === player) || !state.units.some(({ side }) => side === player)) return [];
    const button = listButton(t('group.organize'), '', icon('front', 'symbol'));
    button.dataset.tip = 'organize';
    button.dataset.action = 'organize';
    button.dataset.key = 'organize';
    button.addEventListener('click', actions.organize);
    return [button];
  }

  /** A line for every state where some of these units are: those that fight first, then the biggest armies. */
  function standButtons({ world, state }: CampaignView, units: readonly CampaignUnit[]): HTMLButtonElement[] {
    const stands = new Map<string, CampaignUnit[]>();
    for (const unit of units) {
      const region = regionOf(world, unit.province);
      const stand = stands.get(region);
      if (stand) stand.push(unit);
      else stands.set(region, [unit]);
    }
    const fights = (there: readonly CampaignUnit[]) => there.some(({ province, path }) => state.battles[province] || (path[0] && state.battles[path[0]]));
    return [...stands].toSorted(([, a], [, b]) => Number(fights(b)) - Number(fights(a)) || b.length - a.length).map(([region, there]) => {
      const button = listButton(
        regionName(region), t('list.armyRow', { units: countUnits(there.length), org: meanOrg(there) }), symbolIcon(there[0]!.type), meanOrg(there) / 100,
      );
      button.dataset.action = 'select-army';
      button.dataset.key = region;
      button.classList.toggle('spent', there.every(({ path }) => path.length > 0));
      // The province where most of them are
      const counts = new Map<string, number>();
      for (const { province } of there) counts.set(province, (counts.get(province) ?? 0) + 1);
      const [[most]] = [...counts].toSorted((a, b) => b[1] - a[1]) as [[string, number]];
      // Written on it as well, so that a line whose army went elsewhere counts as another one
      button.dataset.province = most;
      button.addEventListener('click', () => actions.selectProvince(most));
      return button;
    });
  }

  /** The units to pick from, under the names of their provinces when they are from several. */
  function unitRows(view: CampaignView, armies: readonly (readonly [province: string, army: readonly CampaignUnit[]])[]): HTMLElement[] {
    const single = armies.reduce((sum, [, army]) => sum + army.length, 0) <= MOST_SINGLE;
    return armies.flatMap(([province, army]) => [
      ...(armies.length > 1 ? [element('h3', 'kicker', placeName(province))] : []), ...unitButtons(view, province, army, single),
    ]);
  }

  /** The units of a province: one by one, or by type when there are many. */
  function unitButtons({ chosen }: CampaignView, province: string, army: readonly CampaignUnit[], single: boolean): HTMLButtonElement[] {
    const order = Object.keys(unitTypes);
    const byType = Object.groupBy(army, ({ type }) => type);
    const rows = !single
      ? order.flatMap((type) => (byType[type] ? [{ units: byType[type], key: `${province} ${type}`, name: t('equipment.count', { count: byType[type].length, name: t(`unit.${type}`) }) }] : []))
      : army.toSorted((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || b.org - a.org).map((unit) => ({ units: [unit], key: unit.id, name: unitName(unit) }));
    return rows.map(({ units, key, name }) => {
      const button = listButton(name, t('list.unitRow', { hp: totalHp(units), org: meanOrg(units) }), symbolIcon(units[0]!.type), meanOrg(units) / 100);
      button.dataset.action = 'toggle-unit';
      button.dataset.key = key;
      // Written on it as well, so that a line that now stands for other units counts as another one
      button.dataset.units = units.map(({ id }) => id).join(' ');
      const picked = units.filter((unit) => chosen.includes(unit)).length;
      button.setAttribute('aria-pressed', picked === 0 ? 'false' : picked === units.length ? 'true' : 'mixed');
      button.addEventListener('click', () => actions.toggleUnits(units.map(({ id }) => id)));
      return button;
    });
  }

  function updateList(view: CampaignView): void {
    const { state, player, places, group } = view;
    const armies = places.map((id) => [id, armyIn(state, id).filter(({ side }) => side === player)] as const).filter(([, army]) => army.length > 0);
    const leading = group !== null || armies.length > 0;
    if (aside.classList.contains('leading') !== leading) {
      aside.classList.toggle('leading', leading);
      // Training goes right below the state that was picked, but not between an army and the list of who is in it.
      moveWithFocus(train, () => (leading ? assign.after(train) : part(screen, 'list-title').before(train)));
    }
    const title = part(screen, 'list-title');
    const buttons: HTMLElement[] = [];
    if (group) {
      title.textContent = t('list.group', { army: groupName(group) });
      buttons.push(...standButtons(view, state.units.filter((unit) => unit.group === group.id)));
    } else if (armies.length > 0) {
      title.textContent = armies.length > 1 ? t('list.several') : t('list.army', { region: placeName(armies[0]![0]) });
      buttons.push(...unitRows(view, armies));
    } else if (player !== null) {
      // The armies lie as cards in the deck, so here is only what those do not say.
      const battles = battleRows(view);
      const free = standButtons(view, state.units.filter((unit) => unit.side === player && unit.group === null));
      title.textContent = t(battles.length > 0 ? 'list.battles' : free.length > 0 ? 'list.free' : 'list.armies');
      buttons.push(...battles, ...organizeButton(view), ...(battles.length > 0 && free.length > 0 ? [element('h3', 'kicker', t('list.free'))] : []), ...free);
      if (buttons.length === 0) buttons.push(element('p', 'stats', t('list.quiet')));
    }
    const active = document.activeElement;
    const key = list.contains(active) ? (active as HTMLElement).dataset.key : undefined;
    // Only the lines that changed. For a whole new list the page would have to be laid out twice, and the place in it would be lost.
    for (const [i, button] of buttons.entries()) {
      const item = list.children[i] ?? list.appendChild(document.createElement('li'));
      if (!item.firstElementChild?.isEqualNode(button)) item.replaceChildren(button);
    }
    while (list.childElementCount > buttons.length) list.lastElementChild!.remove();
    if (key === undefined || list.contains(document.activeElement)) return;
    const shown = [...list.querySelectorAll<HTMLElement>('[data-key]')];
    (shown.find((button) => button.dataset.key === key) ?? shown[0])?.focus({ preventScroll: true });
  }

  /* ---------- Report ---------- */

  const reportBox = part(screen, 'report');
  let reported: readonly News[] = [];

  function updateReport(news: readonly News[]): void {
    if (news === reported) return;
    reported = news;
    reportBox.replaceChildren(...news.map(({ text, province, kind, day }) => {
      const line = flaggedLine(province === null ? 'p' : 'button', `news ${kind}`, text);
      if (day) line.prepend(element('span', 'news-day', day), ' ');
      line.prepend(icon(newsIcons[kind]));
      if (province === null) return line;
      (line as HTMLButtonElement).type = 'button';
      line.dataset.action = 'show-news';
      line.addEventListener('click', () => actions.selectBattle(province));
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
      const won = player !== null && sharesVictory(state, world, player);
      bannerTitle.textContent = t(won ? 'victory.won' : 'victory.lost');
      part(screen, 'banner-text').textContent = `${victoryText(state, world)} ${t('victory.again')}`;
    } else {
      bannerTitle.textContent = t('victory.lost');
      part(screen, 'banner-text').textContent = `${t('campaign.fallen', { side: t(`side.${player!}`), date: dateOf(state.tick, world) })} ${t('victory.again')}`;
    }
    sides.replaceChildren(...(scenario.playable ?? scenario.sides).map((id) => sideButton(id, actions.newCampaign)));
    bannerTitle.focus();
  }

  return {
    update(view) {
      updateClock(view);
      details.replaceChildren(...describe(view));
      halt.hidden = !view.chosen.some(({ path }) => path.length > 0);
      const target = battleToFight(view);
      fight.hidden = target === null;
      fight.dataset.province = target ?? '';
      updateTalks(view);
      updateArmy(view);
      updateTraining(view);
      updateReport(view.report);
      updateList(view);
      updateBanner(view);
    },
    scrollUp() {
      aside.scrollTop = details.scrollTop = 0;
    },
    announce(message) {
      part(screen, 'live').textContent = message;
    },
  };
}
