import type { CampaignEvent, CampaignState, World } from '../core/campaign/types';
import { areEnemies, areFriends, armyIn, atlasOf, dayOf, isThere, onGround, regionDef, regionOf, ruleOf, ticksPerDay } from '../core/campaign/world';
import { attackersOf } from '../core/campaign/combat';
import { campaignsBy, isNextTo } from '../core/campaign/ideology';
import { isMajor } from '../core/campaign/peace';
import type { News, NewsKind } from '../render/campaignPanel';
import { countUnits, groupName, shortDate } from '../render/campaignText';
import { countMen, dealTitle } from '../render/dealText';
import { decisionText } from '../render/decisionBoard';
import { named } from '../render/named';
import { placeName, shortList } from '../render/placeNames';
import { t } from '../text';

/*
 * What the player hears about. Every day dozens of provinces change hands and as many small battles begin, so this only tells
 * what matters: states and cities, big battles, and the rest summed up once a week.
 */

/** With so many units on the ground, a battle is a big one. */
const BIG = 8;
/** So much strength lost on both sides together makes a battle worth a line, however small it was at the start. */
const COSTLY = 20;
/** Battles for a city that cost less than this are not worth one either. */
const SKIRMISH = 5;
/** Days until the same thing is told again about the same place, where attacks can start and break off all the time. */
const QUIET_DAYS = 12;
const WEEK = 7;
/** Fewer provinces than this in a week are no advance. */
const FEW = 3;

export interface Newsroom {
  /** Looks at one step of the campaign. The state is the one after it. */
  follow(events: readonly CampaignEvent[], state: CampaignState): News[];
}

/** Watches one campaign for whoever plays `player`, from the moment that `start` shows. */
export function createNewsroom(world: World, player: string, start: CampaignState): Newsroom {
  const { majors, capitals = {} } = world.scenario;
  const centers = new Set(Object.values(capitals));
  const big = new Set<string>();
  /** When something was last told, by what it was. */
  const told = new Map<string, number>();
  let week = { tick: start.tick, holders: start.holders };
  /** Units that got ready since the last summary: how many of each type, and where the last one was. */
  let ready = new Map<string, number>();
  let readyAt = '';
  /** Units that had nowhere to go today. A pocket falls piece by piece, and one line tells of all of it. */
  let trapped = new Map<string, { side: string; by: string; province: string; units: number; men: number }>();

  const targetsOf = (state: CampaignState): ReadonlySet<string> => new Set(campaignsBy(state, player).map(({ on }) => on));
  /** Where the player ran campaigns before this step. A change that ends one takes it out of the state after it. */
  let targets = targetsOf(start);

  const isOurs = (...sides: readonly (string | undefined)[]): boolean => sides.includes(player);
  /** On the map of the world, only capitals matter to those who have nothing to do with it. */
  const isMinor = (region: string, ...sides: readonly string[]): boolean => majors !== undefined && !isOurs(...sides) && !centers.has(region);
  const line = (kind: NewsKind, key: string, province: string | null, vars: Readonly<Record<string, string | number>> = {}): News =>
    ({ kind, text: t(`campaignReport.${key}`, { ...vars, region: province === null ? '' : placeName(province) }), province });

  function isNew(what: string, tick: number): boolean {
    const before = told.get(what);
    if (before !== undefined && tick - before < QUIET_DAYS * ticksPerDay(world)) return false;
    told.set(what, tick);
    return true;
  }

  const isCity = (state: CampaignState, province: string): boolean => state.factories[province] !== undefined;

  /** A state or its city has changed hands. */
  function taken(state: CampaignState, key: string, region: string, side: string, from: string): News[] {
    const { home } = regionDef(world, region);
    if ((!isCity(state, region) && !isOurs(side, from, home)) || isMinor(region, side, from, home)) return [];
    const kind = areFriends(state, player, side) ? 'regionTaken' : areFriends(state, player, from) ? 'regionLost' : 'region';
    return [{
      ...line(kind, key, region, { side: named(side) }),
      ...(isOurs(side) ? { sound: 'regionTaken' } : isOurs(from) ? { sound: 'regionLost' } : {}),
    }];
  }

  /** Whether the government of a country matters to the player: it is a great one, a friend or theirs, or they pay for a campaign there. */
  const cares = (state: CampaignState, side: string): boolean =>
    (majors?.includes(side) ?? true) || areFriends(state, player, side) || targets.has(side);

  /**
   * Whether a change of government is worth looking up from the map. A friend that leaves the faction with it is no friend any more in
   * the state after it, so the news of that day are asked as well.
   */
  const isClose = (state: CampaignState, side: string, events: readonly CampaignEvent[]): boolean =>
    cares(state, side) || isNextTo(state, world, player, side)
    || events.some((event) => event.type === 'left' && event.side === side && event.faction === state.factions[player]);

  function describe(event: CampaignEvent, events: readonly CampaignEvent[], state: CampaignState): News[] {
    switch (event.type) {
      case 'battleStarted': {
        const { province, attacker, defender } = event;
        if (!isOurs(attacker, defender)) return [];
        const units = attackersOf(state, world, province).length + onGround(world, armyIn(state, province)).length;
        if (units < BIG && !isCity(state, province)) return [];
        big.add(province);
        if (!isNew(`start ${province}`, state.tick)) return [];
        return [{
          ...line('battle', 'started', province, { side: named(attacker), enemy: named(defender) }), sound: 'battleStarts',
          ...(isCity(state, province) ? {} : { quiet: true }),
        }];
      }
      case 'battleEnded': {
        const { province, attacker, defender, won, attackerLoss, defenderLoss } = event;
        const loss = attackerLoss + defenderLoss;
        const matters = big.delete(province) ? loss >= SKIRMISH : loss >= COSTLY;
        if (!isOurs(attacker, defender) || !matters || !isNew(`${won ? 'won' : 'lost'} ${province}`, state.tick)) return [];
        return [line(won === areFriends(state, player, attacker) ? 'battleWon' : 'battleLost', won ? 'won' : 'lost', province, {
          side: named(attacker), enemy: named(defender), hp: Math.round(attackerLoss), enemyHp: Math.round(defenderLoss),
        })];
      }
      case 'captured': {
        const { side, province } = event;
        const owner = state.owners[province];
        // Only the city of a state, and only while the rest of it still holds out: otherwise the whole state is news.
        if (owner === undefined || events.some((other) => other.type === 'regionTaken' && other.region === province)) return [];
        if (!isNew(`city ${province} ${side}`, state.tick)) return [];
        return taken(state, areFriends(state, owner, side) ? 'cityBack' : 'city', province, side, owner);
      }
      case 'regionTaken':
        return taken(state, 'captured', event.region, event.side, event.from);
      case 'planDone': {
        const group = state.groups.find(({ id }) => id === event.group);
        return group && isOurs(event.side) ? [line('plan', 'planDone', event.province, { army: groupName(group) })] : [];
      }
      case 'trapped':
      case 'surrendered': {
        const { side, by, province, units, men } = event;
        if (majors && !isOurs(side, by)) return [];
        const key = `${side} ${province}`;
        const before = trapped.get(key);
        trapped.set(key, { side, by, province, units: units + (before?.units ?? 0), men: men + (before?.men ?? 0) });
        return [];
      }
      case 'encircled': {
        const { side, by, province, units } = event;
        // A single unit that has lost its way is not worth a word, unless it is one of ours.
        if (!isOurs(side, by) || (units < FEW && !isOurs(side))) return [];
        return [line('supply', 'encircled', province, { side: named(side), enemy: named(by), units: countUnits(units) })];
      }
      case 'relieved':
        return isOurs(event.side) ? [line('supply', 'relieved', event.province, { units: countUnits(event.units) })] : [];
      case 'freed':
        return isOurs(event.side) ? [line('prisoners', 'freed', null, { side: named(event.from), men: countMen(event.men) })]
          : isOurs(event.from) ? [{ ...line('prisoners', 'sentHome', null, { side: named(event.side), men: countMen(event.men) }), quiet: true }] : [];
      case 'offered':
        return isOurs(event.offer.to) ? [line('talks', 'offered', null, { side: named(event.offer.from), deal: dealTitle(event.offer.deal) })] : [];
      case 'answered':
        return isOurs(event.offer.from)
          ? [line('talks', event.yes ? 'taken' : 'turnedDown', null, { side: named(event.offer.to), deal: dealTitle(event.offer.deal) })] : [];
      case 'armistice':
      case 'truceOver': {
        if (majors && !isOurs(event.side, event.with) && !(isMajor(state, world, event.side) && isMajor(state, world, event.with))) return [];
        const date = event.type === 'armistice' ? shortDate(dayOf(world, event.until)) : '';
        return [line('talks', event.type, null, { side: named(event.side), enemy: named(event.with), date })];
      }
      case 'peace':
        return [line('talks', `peace.${event.terms}`, null, { side: named(event.side), enemy: named(event.with) })];
      case 'decision':
        return isOurs(event.side) ? [{ ...line('decision', 'decision', null, { decision: decisionText(world, event.side, event.decision) }), quiet: true }] : [];
      case 'decided': {
        const { side, decision, option } = event;
        return isOurs(side) ? [line('decision', 'decided', null, {
          decision: decisionText(world, side, decision), option: decisionText(world, side, decision, option),
        })] : [];
      }
      case 'consequence': {
        // What a country far away has set in motion shows in what its neighbors do.
        const { side, decision, option, index } = event;
        return isOurs(side) ? [line('decision', 'consequence', null, { text: decisionText(world, side, decision, option, index) })] : [];
      }
      case 'promise':
        return isOurs(event.side, event.to)
          ? [line('talks', `promise.${event.what}.${event.kept ? 'kept' : 'broken'}`, null, { side: named(event.side), other: named(event.to) })] : [];
      case 'aid':
        return majors && !isOurs(event.side) ? [] : [line('aid', 'aid', null, { side: named(event.side) })];
      case 'built':
        return isOurs(event.side) ? [{ ...line('factory', 'built', event.region), sound: 'factoryDone' }] : [];
      case 'arrived':
        // What the others train shows on the map. In the report it would only be noise.
        if (!isOurs(event.side)) return [];
        ready.set(event.unitType, (ready.get(event.unitType) ?? 0) + 1);
        readyAt = event.region;
        return [];
      case 'focusDone':
        return isOurs(event.side) ? [{ ...line('focus', 'focusDone', null, { focus: t(`focus.${event.focus}`) }), sound: 'focusDone' }] : [];
      case 'joined':
        return [line('faction', 'joined', null, { side: named(event.side), faction: t(`faction.${event.faction}`) })];
      case 'guaranteed':
        if (majors && !isOurs(event.side, event.other)) return [];
        return [line('faction', 'guaranteed', null, { side: named(event.side), other: named(event.other) })];
      case 'annexed':
        return [line('capitulation', 'annexed', null, { side: named(event.side), other: named(event.other) })];
      case 'capitulated':
        return [line('capitulation', 'capitulated', null, { side: named(event.side) })];
      case 'handedOver':
        if (isMinor(event.region, event.side, regionDef(world, event.region).home)) return [];
        return [line(areFriends(state, player, event.side) ? 'regionTaken' : 'region', 'handedOver', event.region, { side: named(event.side) })];
      case 'crisis':
        return cares(state, event.side) ? [line('regime', `crisis.${event.way}`, null, { side: named(event.side), ideology: t(`ideology.${event.to}`) })] : [];
      case 'crisisOver':
        return cares(state, event.side) ? [{ ...line('regime', 'crisisOver', null, { side: named(event.side) }), quiet: true }] : [];
      case 'civilWar': {
        const how = event.won === undefined ? 'begins' : event.won ? 'won' : 'lost';
        return [{
          ...line('regime', `civilWar.${how}`, null, { side: named(event.side), ideology: t(`ideology.${event.to}`) }),
          // A new government has a new flag, wherever it is. How it comes to that is only news for those close to it.
          quiet: !event.won && !isClose(state, event.side, events),
        }];
      }
      case 'regime':
        // The end of the civil war has said it.
        if (event.way === 'civilWar') return [];
        return [{
          ...line('regime', event.by === undefined ? `regime.${event.way}` : 'regime.abroad', null, {
            side: named(event.side), from: t(`ideology.${event.from}`), to: t(`ideology.${event.to}`), other: event.by === undefined ? '' : named(event.by),
          }),
        }];
      case 'influence':
        return isOurs(event.on) || (isOurs(event.by) && event.stop)
          ? [{ ...line('regime', event.stop ? 'campaignOver' : 'campaign', null, { side: named(event.by), other: named(event.on) }), quiet: event.stop }] : [];
      case 'armed':
        return isOurs(event.by, event.on)
          ? [line('aid', event.rebels ? 'armed.rebels' : 'armed.government', null, { side: named(event.by), other: named(event.on) })] : [];
      case 'left':
        return [line('faction', 'left', null, { side: named(event.side), faction: t(`faction.${event.faction}`) })];
      case 'war':
      case 'hexBattle':
      case 'won':
        return [];
    }
  }

  /** Campaigns abroad that ended by themselves, and why. Those that the player stopped have an event of their own. */
  function campaignsOver(events: readonly CampaignEvent[], state: CampaignState): News[] {
    const now = targetsOf(state);
    const gone = [...targets].filter((on) => !now.has(on) && !events.some((event) => event.type === 'influence' && event.stop && event.by === player && event.on === on));
    targets = now;
    if (gone.length === 0 || !isThere(state, world, player)) return [];
    if (events.some((event) => event.type === 'regime' && event.side === player)) {
      const others = new Intl.ListFormat('en-GB').format(gone.map((on) => named(on)));
      return [line('regime', `campaignsOver.${gone.length === 1 ? 'one' : 'other'}`, null, { others })];
    }
    const why = (on: string): string => (!isThere(state, world, on) ? 'gone' : state.fallen.includes(on) ? 'country'
      : areEnemies(state, player, on) ? 'war' : ruleOf(state, on) === ruleOf(state, player) ? 'same' : 'other');
    return gone.map((on) => line('regime', `campaignOver.${why(on)}`, null, { other: named(on) }));
  }

  /** Who was taken prisoner today. A single unit of the others is no news. */
  function countTrapped(): News[] {
    const news = [...trapped.values()].filter(({ side, units }) => isOurs(side) || units > 1)
      .map(({ side, by, province, units, men }) =>
        line('prisoners', 'trapped', province, { side: named(side), enemy: named(by), units: countUnits(units), men: countMen(men) }));
    trapped = new Map();
    return news;
  }

  /** What has added up in a week: land taken and lost, and new units. Only for the dispatches. */
  function sumUp(state: CampaignState): News[] {
    const counts = { advance: new Map<string, number>(), retreat: new Map<string, number>() };
    for (const id of atlasOf(world).ids) {
      const [before, now] = [week.holders[id]!, state.holders[id]!];
      if (before === now || !areEnemies(state, before, now) || !isOurs(before, now)) continue;
      const { home, nation = home } = regionDef(world, regionOf(world, id));
      const count = counts[now === player ? 'advance' : 'retreat'];
      count.set(nation, (count.get(nation) ?? 0) + 1);
    }
    const news = (['advance', 'retreat'] as const).flatMap((kind) => [...counts[kind]].filter(([, count]) => count >= FEW)
      .map(([nation, count]) => line(kind, kind, null, { country: named(nation, 'nation'), count })));
    const units = [...ready.values()].reduce((sum, count) => sum + count, 0);
    if (units > 0) {
      const types = [...ready].map(([type, count]) => (count === 1 ? t(`unit.${type}`) : t('equipment.count', { count, name: t(`unit.${type}`) })));
      news.push(units === 1 ? line('unit', 'arrived', readyAt, { type: types[0]! })
        : line('unit', 'arrivedMany', null, { units: new Intl.ListFormat('en-GB').format(types) }));
    }
    ready = new Map();
    return news.map((one) => ({ ...one, quiet: true }));
  }

  return {
    follow(events, state) {
      const news = [...describeWars(events, player), ...events.flatMap((event) => describe(event, events, state)), ...campaignsOver(events, state)];
      if (state.tick % ticksPerDay(world) === 0) news.push(...countTrapped());
      // Land that goes over with a signature is no advance.
      if (events.some(({ type }) => type === 'capitulated' || type === 'peace' || type === 'annexed' || type === 'handedOver')) week = { ...week, holders: state.holders };
      if (state.tick - week.tick < WEEK * ticksPerDay(world)) return news;
      news.push(...sumUp(state));
      week = { tick: state.tick, holders: state.holders };
      return news;
    },
  };
}

/** A few names, and how many more there are. */
const names = (sides: readonly string[]): string => shortList(sides.map((id) => named(id)), 4);

/** Alliances go to war together, so everybody who attacks the same countries on the same day shares a line. */
function describeWars(events: readonly CampaignEvent[], player: string): News[] {
  const foes = new Map<string, string[]>();
  for (const event of events) if (event.type === 'war') foes.set(event.side, [...(foes.get(event.side) ?? []), event.on]);
  const wars = new Map<string, { sides: string[]; on: string[] }>();
  for (const [side, on] of foes) {
    const war = wars.get(on[0]!);
    if (war) war.sides.push(side);
    else wars.set(on[0]!, { sides: [side], on });
  }
  return [...wars.values()].map(({ sides, on }) => ({
    kind: 'war',
    text: sides.length === 1 && on.length === 1
      ? t('campaignReport.war', { side: names(sides), enemy: names(on) }) : t('campaignReport.wars', { sides: names(sides), enemies: names(on) }),
    province: null,
    ...([...sides, ...on].includes(player) ? { sound: 'warDeclared' } : {}),
  }));
}
