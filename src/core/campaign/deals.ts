import { IllegalActionError } from '../actions';
import { commonFoes, doctrineOf, pledgeOf, viewsOf } from './doctrine';
import { resourcesOf, type Supply } from './industry';
import { occupied, isMajor, makePeace, partiesOf, settlement, stopShooting } from './peace';
import { enemiesOf, shareLost, trusted } from './politics';
import { heldBy, powerOf, release, sumOf } from './prisoners';
import type { Amounts, CampaignEvent, CampaignState, Deal, Offer, Reason, Request, World } from './types';
import { areEnemies, areFriends, contactsOf, hasShips, homeOf, isOnHold, isThere, menFor, neighborsOf, pairOf, provinceDef, sizeOf, ticksPerDay } from './world';

/*
 * What countries offer each other. Whoever gets an offer weighs it by reasons that are the same for everybody: the computer goes by
 * their sum, and a player sees them. There are no dice in it.
 */

/** There is only one offer of a kind between two countries at a time, and each sort of peace is a kind of its own. */
export const offerId = (from: string, to: string, deal: Deal): string => `${from}|${to}|${kindOf(deal)}`;
export const kindOf = (deal: Deal): string => (deal.type === 'peace' ? `peace-${deal.terms}` : deal.type === 'request' ? `request-${deal.what}` : deal.type);

/** Days until an offer is off the table, and before the same one is made again. */
const STANDS = 15;
export const AGAIN = 90;
/** Days for which a trade and an armistice last. */
export const TRADE_DAYS = 365;
export const TRUCE_DAYS = 90;
/** What a trade does for the trust between two countries. */
const TRADE_TRUST = 6;

const amount = (value: unknown): boolean => typeof value === 'number' && value >= 0 && value <= 1e6;
const amounts = (value: unknown): boolean =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && Object.values(value).every(amount);

/** Whether something out of a file is a deal. */
export function isDeal(deal: Deal): boolean {
  switch (deal.type) {
    case 'exchange':
      return amount(deal.give) && amount(deal.get);
    case 'trade':
      return amounts(deal.give) && amounts(deal.get);
    case 'armistice':
      return amount(deal.men);
    case 'peace':
      return ['lines', 'before'].includes(deal.terms);
    case 'request':
      return ['aid', 'front'].includes(deal.what);
    default:
      return false;
  }
}

/** Why a deal is not possible right now, or null when it is. */
export function dealProblem(state: CampaignState, world: World, from: string, to: string, deal: Deal): 'gone' | 'war' | 'peace' | 'prisoners' | 'goods' | 'blockade' | 'front' | 'request' | null {
  if (from === to || !isThere(state, world, from) || !isThere(state, world, to)) return 'gone';
  switch (deal.type) {
    case 'exchange':
      if (deal.give + deal.get <= 0) return 'prisoners';
      return heldBy(state, from, to) + 0.05 >= deal.give && heldBy(state, to, from) + 0.05 >= deal.get ? null : 'prisoners';
    case 'trade': {
      if (areEnemies(state, from, to)) return 'war';
      const { resources } = world.rules.industry;
      const goods = [...Object.entries(deal.give).map(([kind, count]) => [from, kind, count] as const), ...Object.entries(deal.get).map(([kind, count]) => [to, kind, count] as const)];
      if (isCutOff(state, world, from, to)) return 'blockade';
      if (!goods.some(([, , count]) => count > 0) || tradeBetween(state, from, to)) return 'goods';
      return goods.every(([side, kind, count]) => resources.includes(kind) && resourcesOf(state, world, side)[kind]!.own >= count) ? null : 'goods';
    }
    case 'armistice':
      if (!world.scenario.capitals) return 'front';
      if (!areEnemies(state, from, to) || isOnHold(state, from, to)) return 'peace';
      return heldBy(state, from, to) + 0.05 >= deal.men ? null : 'prisoners';
    case 'peace':
      // A map of one front shows armies, not governments.
      if (!world.scenario.capitals) return 'front';
      return areEnemies(state, from, to) ? null : 'peace';
    case 'request': {
      if (!doctrineOf(world, from)?.asks?.includes(deal.what) || areFriends(state, from, to) || !isMajor(state, world, to) || state.fallen.includes(to)) return 'request';
      const foes = commonFoes(state, world, from, to);
      if (foes.length === 0 || pledgeOf(state, to, from, deal.what)) return 'request';
      return deal.what === 'aid' || (hasShips(state, world, to) && !isAshore(state, world, to, foes)) ? null : 'request';
    }
  }
}

/** The tick from which on one can ask the same thing of somebody again. */
export const mayAskFrom = (state: Pick<CampaignState, 'asked'>, world: World, side: string, other: string, what: Request): number =>
  (state.asked[offerId(side, other, { type: 'request', what })] ?? -Infinity) + world.rules.requests.again * ticksPerDay(world);

/** So many provinces from the capital, over land, still count as the heart of a country. A desert on the other side of the sea does not. */
const HEARTLAND = 14;
const heartlands = new WeakMap<World, Map<string, ReadonlySet<string>>>();

function heartlandOf(world: World, side: string): ReadonlySet<string> {
  let known = heartlands.get(world);
  if (!known) heartlands.set(world, (known = new Map()));
  let found = known.get(side);
  if (!found) {
    const capital = world.scenario.capitals?.[side];
    const land = new Set(capital === undefined ? [] : [capital]);
    let edge = [...land];
    for (let steps = 0; steps < HEARTLAND && edge.length > 0; steps++) {
      edge = edge.flatMap((id) => neighborsOf(world, id).filter((near) => !provinceDef(world, id).sea?.includes(near) && !land.has(near) && land.add(near)));
    }
    known.set(side, (found = land));
  }
  return found;
}

/** Whether one of these enemies stands at the border of a country's own land, not far from its heart. */
const isAtTheDoor = (state: CampaignState, world: World, side: string, foes: readonly string[]): boolean =>
  contactsOf(state, world).some(([a, b]) => [[a, b], [b, a]].some(([own, other]) =>
    homeOf(state, world, own!) === side && heartlandOf(world, side).has(own!) && foes.some((foe) => areFriends(state, foe, state.holders[other!]!)) && !provinceDef(world, own!).sea?.includes(other!)));

/** Whether somebody fights not far from the heart of one of these enemies already: then nobody has to ask for a front. */
const isAshore = (state: CampaignState, world: World, side: string, foes: readonly string[]): boolean =>
  contactsOf(state, world).some(([a, b]) => [[a, b], [b, a]].some(([own, other]) =>
    areFriends(state, side, state.holders[own!]!) && foes.includes(state.holders[other!]!) && heartlandOf(world, state.holders[other!]!).has(other!) && !provinceDef(world, own!).sea?.includes(other!)));

/** Whether enemies with a navy keep the ships of one of the two in port. Then goods only get to those next door, or next door to a friend. */
function isCutOff(state: CampaignState, world: World, from: string, to: string): boolean {
  const { blockades, sides } = world.scenario;
  if (!blockades) return false;
  const blocked = [from, to].some((side) => !blockades.includes(side) && enemiesOf(state, side).some((id) => blockades.includes(id) && isThere(state, world, id)));
  if (!blocked) return false;
  const [ours, theirs] = [from, to].map((side) => new Set(sides.filter((id) => areFriends(state, side, id)))) as [Set<string>, Set<string>];
  return !contactsOf(state, world).some(([a, b]) => {
    const [one, other] = [state.holders[a]!, state.holders[b]!];
    return (ours.has(one) && theirs.has(other)) || (theirs.has(one) && ours.has(other));
  });
}

export const tradeBetween = ({ trades }: Pick<CampaignState, 'trades'>, a: string, b: string): CampaignState['trades'][number] | undefined =>
  trades.find((trade) => (trade.a === a && trade.b === b) || (trade.a === b && trade.b === a));

export function makeOffer(state: CampaignState, world: World, from: string, to: string, deal: Deal, events: CampaignEvent[]): CampaignState {
  if (dealProblem(state, world, from, to, deal)) throw new IllegalActionError('That is not to be had');
  const id = offerId(from, to, deal);
  const offer: Offer = { id, from, to, deal, until: state.tick + STANDS * ticksPerDay(world) };
  events.push({ type: 'offered', offer });
  return { ...state, offers: [...state.offers.filter((other) => other.id !== id), offer], asked: { ...state.asked, [id]: state.tick } };
}

/** The one who got an offer takes it or turns it down. */
export function answer(state: CampaignState, world: World, side: string, id: string, yes: boolean, events: CampaignEvent[]): CampaignState {
  const offer = state.offers.find((other) => other.id === id && other.to === side);
  if (!offer) throw new IllegalActionError('There is no such offer');
  const next = { ...state, offers: state.offers.filter((other) => other !== offer) };
  events.push({ type: 'answered', offer, yes });
  if (!yes) return offer.deal.type === 'request' ? trusted(next, offer.from, side, -world.rules.requests.refused) : next;
  if (dealProblem(state, world, offer.from, offer.to, offer.deal)) throw new IllegalActionError('That is not to be had any more');
  return carryOutDeal(next, world, offer, events);
}

function carryOutDeal(state: CampaignState, world: World, { from, to, deal }: Offer, events: CampaignEvent[]): CampaignState {
  switch (deal.type) {
    case 'exchange':
      return release(release(state, world, from, to, deal.give, events), world, to, from, deal.get, events);
    case 'trade':
      return trusted({
        ...state, trades: [...state.trades, { a: from, b: to, give: deal.give, get: deal.get, until: state.tick + TRADE_DAYS * ticksPerDay(world) }],
      }, from, to, TRADE_TRUST);
    case 'armistice':
      return stopShooting(deal.men > 0 ? release(state, world, from, to, deal.men, events) : state, world, from, to, TRUCE_DAYS, events);
    case 'peace':
      return trusted(makePeace(state, world, from, to, deal.terms, events), from, to, deal.terms === 'before' ? 30 : 10);
    case 'request':
      return { ...state, pledges: [...state.pledges, { by: to, to: from, what: deal.what, until: state.tick + world.rules.requests.days[deal.what] * ticksPerDay(world) }] };
  }
}

/** Once a day: trades end with their time, with war, when no ship gets through any more, or when somebody has nothing to give any more. */
export function endTrades(state: CampaignState, world: World): CampaignState {
  const trades = state.trades.filter(({ a, b, until, give, get }) => {
    if (until <= state.tick || areEnemies(state, a, b) || isCutOff(state, world, a, b) || !isThere(state, world, a) || !isThere(state, world, b)) return false;
    // What it gets from others does not count, but what it gives away is gone already.
    const canPay = (side: string) => Object.values(resourcesOf(state, world, side)).every(({ own }) => own >= -0.01);
    return (Object.keys(give).length === 0 || canPay(a)) && (Object.keys(get).length === 0 || canPay(b));
  });
  return trades.length === state.trades.length ? state : { ...state, trades };
}

/* ---------- Weighing ---------- */

const powers = new WeakMap<readonly unknown[], Map<string, number>>();

/** What a side has in the field, all together. */
function strengthOf(state: Pick<CampaignState, 'units'>, world: World, side: string): number {
  let known = powers.get(state.units);
  if (!known) {
    powers.set(state.units, (known = new Map()));
    const bySide = new Map<string, CampaignState['units'][number][]>();
    for (const unit of state.units) {
      const own = bySide.get(unit.side);
      if (own) own.push(unit);
      else bySide.set(unit.side, [unit]);
    }
    for (const [id, units] of bySide) known.set(id, powerOf(world, units));
  }
  return known.get(side) ?? 0;
}

/** How a war goes for a side against another, from -1 to 1: by what they have in the field, and by the land they have lost. */
export function fortune(state: CampaignState, world: World, side: string, foe: string): number {
  const [own, theirs] = [strengthOf(state, world, side), strengthOf(state, world, foe)];
  const field = (own - theirs) / Math.max(own + theirs, 1);
  const land = shareLost(state, world, foe) - shareLost(state, world, side);
  return Math.min(Math.max(field + 1.5 * land, -1), 1);
}

/**
 * How the war as a whole goes for a side, from -1 to 1: everybody who fights on it against everybody it fights. A small country
 * with strong friends has not lost, however big its enemy is. What it has lost of its own land counts for more.
 */
function outlook(state: CampaignState, world: World, side: string, foe: string, foes: readonly string[]): number {
  const all = (sides: readonly string[]) => sides.reduce((sum, id) => sum + strengthOf(state, world, id), 0);
  const own = all(world.scenario.sides.filter((id) => areFriends(state, side, id) && foes.some((other) => areEnemies(state, id, other))));
  const theirs = all(foes);
  const land = shareLost(state, world, foe) - shareLost(state, world, side);
  return Math.min(Math.max((own - theirs) / Math.max(own + theirs, 1) + 1.5 * land, -1), 1);
}

/** What men are worth to a side: more when there are no others left to call up. */
const needForMen = (state: CampaignState, world: World, side: string): number =>
  (menFor(state, world, side) === Infinity ? 1 : 0.8 + 0.6 * Math.min(sizeOf(state, side) / menFor(state, world, side), 1));

export interface Option {
  readonly deal: Deal;
  /** What speaks for it and against it for the one who would make the offer, and for the one who would get it. */
  readonly own: readonly Reason[];
  readonly theirs: readonly Reason[];
}

/** What a side could offer another one now, whether or not it would be taken. */
export function openDeals(state: CampaignState, world: World, side: string, other: string): Deal[] {
  const deals: Deal[] = [];
  const [ours, theirs] = [heldBy(state, side, other), heldBy(state, other, side)];
  if (areEnemies(state, side, other)) {
    // Man for man, or everybody for everybody.
    const even = Math.min(ours, theirs);
    if (even >= LEAST) deals.push({ type: 'exchange', give: even, get: even });
    if (ours + theirs >= LEAST && Math.abs(ours - theirs) >= LEAST) deals.push({ type: 'exchange', give: ours, get: theirs });
    deals.push({ type: 'armistice', men: 0 });
    if (ours >= LEAST) deals.push({ type: 'armistice', men: ours });
    deals.push({ type: 'peace', terms: 'lines' });
    if (Object.keys(settlement(state, world, side, other, 'before')).length > 0) deals.push({ type: 'peace', terms: 'before' });
  } else deals.push(...barter(state, world, side, other), ...(doctrineOf(world, side)?.asks ?? []).filter((what) => mayAskFrom(state, world, side, other, what) <= state.tick).map((what): Deal => ({ type: 'request', what })));
  return deals.filter((deal) => dealProblem(state, world, side, other, deal) === null);
}

/** The same with what both sides think of it. */
export const dealsFor = (state: CampaignState, world: World, side: string, other: string): Option[] =>
  openDeals(state, world, side, other).map((deal) => ({ deal, own: weighOwn(state, world, side, other, deal), theirs: weigh(state, world, other, { from: side, deal }) }));

/** What speaks for and against a deal for the one who offers it. */
export const weighOwn = (state: CampaignState, world: World, side: string, to: string, deal: Deal): Reason[] =>
  deal.type === 'request' ? [{ id: 'needed', weight: 1 }] : weigh(state, world, side, { from: to, deal: mirrored(deal) });

/** Fewer prisoners than this, in HP, are not worth a talk. */
const LEAST = 5;
/** Most of one thing that is traded, every month, and the least that is worth a ship. */
const LOAD = 6;
const PARCEL = 1;

const spareOf = ({ own, need }: Supply): number => own - need;

/** What one has left over against what it lacks, one kind of thing for another. And a present, for whoever wants to win a friend. */
function barter(state: CampaignState, world: World, side: string, other: string): Deal[] {
  const [ours, theirs] = [resourcesOf(state, world, side), resourcesOf(state, world, other)];
  const loads = (from: Readonly<Record<string, Supply>>, to: Readonly<Record<string, Supply>>): [string, number][] =>
    Object.keys(from).map((kind): [string, number] => [kind, Math.floor(Math.min(spareOf(from[kind]!), -spareOf(to[kind]!), LOAD))])
      .filter(([, count]) => count >= PARCEL).toSorted((a, b) => b[1] - a[1]);
  const [out, back] = [loads(ours, theirs), loads(theirs, ours)];
  const deals: Deal[] = [];
  if (out[0] && back[0]) deals.push({ type: 'trade', give: Object.fromEntries([out[0]]), get: Object.fromEntries([back[0]]) });
  const rich = Object.keys(ours).filter((kind) => spareOf(ours[kind]!) >= 2).toSorted((a, b) => spareOf(ours[b]!) - spareOf(ours[a]!))[0];
  if (rich !== undefined) deals.push({ type: 'trade', give: { [rich]: Math.floor(Math.min(spareOf(ours[rich]!), LOAD)) }, get: {} });
  return deals;
}

/** The same deal, if the other one had proposed it. */
function mirrored(deal: Deal): Deal {
  switch (deal.type) {
    case 'exchange':
      return { ...deal, give: deal.get, get: deal.give };
    case 'trade':
      return { ...deal, give: deal.get, get: deal.give };
    case 'armistice':
      return { ...deal, men: -deal.men };
    case 'peace':
    case 'request':
      return deal;
  }
}

/** Why a side would take what another one offers it. It says yes when all of it together is not below zero. */
export function weigh(state: CampaignState, world: World, side: string, { from, deal }: Pick<Offer, 'from' | 'deal'>): Reason[] {
  const { perUnit } = world.rules.prisoners;
  const trust = (state.trust[pairOf(side, from)] ?? 0) / 100;
  switch (deal.type) {
    case 'exchange': {
      const winning = areEnemies(state, side, from) ? fortune(state, world, side, from) : 0;
      return clean([
        { id: 'menBack', weight: (deal.give / perUnit) * needForMen(state, world, side) },
        // They will be back at the front.
        { id: 'menLost', weight: -(deal.get / perUnit) * needForMen(state, world, from) },
        { id: 'burden', weight: (deal.get / perUnit) * 0.1 },
        // Whoever is losing cannot wait, and whoever is winning can.
        { id: winning > 0 ? 'winning' : 'losing', weight: -winning * 0.25 * ((deal.give + deal.get) / perUnit) },
        { id: 'goodwill', weight: 0.2 },
        ...viewsOf(state, world, side, 'exchange'),
      ]);
    }
    case 'trade': {
      const own = resourcesOf(state, world, side);
      const worth = (goods: Amounts, isIn: boolean) => Object.entries(goods).reduce((sum, [kind, count]) => {
        const spare = spareOf(own[kind]!);
        // What is short stops factories. What is left over is worth little.
        const lacking = Math.min(Math.max(isIn ? -spare : count - Math.max(spare, 0), 0), count);
        return sum + 0.3 * lacking + 0.06 * (count - lacking);
      }, 0);
      const friendsFight = world.scenario.sides.some((id) => id !== side && areFriends(state, side, id) && areEnemies(state, id, from));
      const isGift = Object.keys(deal.get).length === 0;
      return clean([
        { id: 'goodsIn', weight: worth(deal.give, true) },
        { id: 'goodsOut', weight: -worth(deal.get, false) },
        { id: trust > 0 ? 'trust' : 'mistrust', weight: isGift ? trust / 2 : trust },
        { id: 'friendsFight', weight: friendsFight ? -1.5 : 0 },
      ]);
    }
    case 'armistice':
    case 'peace':
      return clean(endOfWar(state, world, side, from, deal, trust));
    case 'request':
      return clean(plea(state, world, side, from, deal.what, trust));
  }
}

/** What speaks for and against helping somebody who fights the same enemy. */
function plea(state: CampaignState, world: World, side: string, from: string, what: Request, trust: number): Reason[] {
  const foes = commonFoes(state, world, side, from);
  const all = (sides: readonly string[]) => sides.reduce((sum, id) => sum + strengthOf(state, world, id), 0);
  const theirs = Math.max(all(foes), 1);
  const common: Reason[] = [
    { id: 'sameEnemy', weight: 0.5 },
    // Whoever fights there does not fight here.
    { id: 'theyHold', weight: 0.8 * Math.min(strengthOf(state, world, from) / theirs, 1) },
    { id: 'theyLose', weight: 1.5 * shareLost(state, world, from) },
    { id: trust > 0 ? 'trust' : 'mistrust', weight: 1.5 * trust },
    { id: 'ownLand', weight: -3 * shareLost(state, world, side) },
    ...viewsOf(state, world, from, what, 'pleas'),
    ...viewsOf(state, world, side, what),
  ];
  if (what === 'aid') {
    const { aid } = world.rules.requests;
    // Enough in store for four months of it is enough to give some away.
    const store = Math.min(...Object.keys(aid).map((kind) => (state.industry[side]!.pool[kind] ?? 0) / (4 * aid[kind]!)));
    return [...common, { id: 'frontAtHome', weight: isAtTheDoor(state, world, side, foes) ? -2.5 : 0 }, { id: 'emptyStores', weight: -2.2 * (1 - Math.min(store, 1)) }];
  }
  const ours = all(world.scenario.sides.filter((id) => areFriends(state, side, id) && foes.some((foe) => areEnemies(state, id, foe))));
  const others = all(enemiesOf(state, side).filter((id) => !foes.includes(id) && isMajor(state, world, id)));
  return [
    ...common,
    { id: 'notReady', weight: -3 * Math.max(1 - ours / theirs, 0) },
    { id: 'coast', weight: -1.6 },
    { id: 'otherWar', weight: -0.6 * Math.min(others / theirs, 1) },
  ];
}

const ideologyOf = ({ scenario }: World, side: string): string => scenario.ideologies?.[side] ?? 'neutral';

/** Days for which both sides still believe that a war will be over soon. */
const HOPEFUL = 300;

/** What speaks for and against laying down arms, for a while or for good. */
function endOfWar(state: CampaignState, world: World, side: string, from: string, deal: Extract<Deal, { type: 'armistice' | 'peace' }>, trust: number): Reason[] {
  const { perUnit } = world.rules.prisoners;
  const isPeace = deal.type === 'peace';
  const foes = enemiesOf(state, side).filter((id) => isThere(state, world, id));
  const going = outlook(state, world, side, from, foes);
  const others = foes.reduce((sum, id) => sum + (id === from ? 0 : strengthOf(state, world, id)), 0);
  const elsewhere = others / Math.max(others + strengthOf(state, world, from), 1);
  /** A few are worth asking for. A hundred thousand more or less decide nothing when it is about the war. */
  const chip = (men: number) => (Math.abs(men) / (Math.abs(men) + 6 * perUnit)) * Math.sign(men);
  const men = isPeace ? heldBy(state, from, side) - heldBy(state, side, from) : deal.men;
  const major = isMajor(state, world, side);
  const sideshow = major && !isMajor(state, world, from);
  const allies = world.scenario.sides.filter((id) => id !== side && areFriends(state, side, id) && isMajor(state, world, id) && areEnemies(state, id, from) &&
    !partiesOf(state, world, side, from).includes(id));
  const capital = world.scenario.capitals?.[side];
  const inExile = state.fallen.includes(side);
  const days = (state.tick - (state.begun[pairOf(side, from)] ?? 0)) / ticksPerDay(world);
  const reasons: Reason[] = [
    // Beating a small country is not worth much to a great power that has bigger enemies.
    { id: going > 0 ? 'ahead' : 'behind', weight: -going * (isPeace ? 2.5 : 1.8) * (sideshow && going > 0 ? 0.5 : 1) },
    { id: 'capital', weight: capital !== undefined && !inExile && areEnemies(state, side, state.holders[capital]!) ? 1.2 : 0 },
    // Whoever has gone on from abroad has done so in order not to sign.
    { id: 'exile', weight: inExile ? -4 : 0 },
    // Nobody goes to war to end it after a few weeks. After years, everybody is tired of it.
    { id: days < HOPEFUL ? 'early' : 'weary', weight: days < HOPEFUL ? -1.5 * (1 - days / HOPEFUL) : Math.min((0.2 * (days - HOPEFUL)) / 365, 0.6) },
    { id: 'elsewhere', weight: elsewhere * (sideshow ? 1.4 : major ? 1 : 0.3) },
    { id: 'allies', weight: allies.length > 0 ? -1.4 : 0 },
    { id: trust > 0 ? 'trust' : 'mistrust', weight: trust * (isPeace ? 2 : 1) },
    { id: men > 0 ? 'menHome' : 'menGone', weight: chip(men) },
    { id: 'cause', weight: major && isMajor(state, world, from) && ideologyOf(world, side) !== ideologyOf(world, from) ? -1.6 : 0 },
    // An army whose land nobody can reach has no need to hurry.
    { id: 'safe', weight: shareLost(state, world, side) === 0 && going < 0 ? -1.2 : 0 },
  ];
  if (!isPeace) return [...reasons, { id: 'breath', weight: -0.4 }];
  const [ours, theirs] = [partiesOf(state, world, side, from), partiesOf(state, world, from, side)];
  const worth = (regions: readonly string[]) => regions.reduce((sum, id) => sum + 1 + (state.factories[id] ?? 0), 0);
  const all = Math.max(worth(Object.keys(world.scenario.regions).filter((id) => [side, from].includes(world.scenario.regions[id]!.home))), 1);
  const share = (holders: readonly string[], homes: readonly string[]) => worth(holders.flatMap((a) => homes.flatMap((b) => occupied(state, a, b)))) / all;
  const [lost, won] = [share(theirs, ours), share(ours, theirs)];
  return [
    ...reasons,
    { id: 'home', weight: lost > 0 && !major && going > -0.98 ? -1.5 : 0 },
    { id: deal.terms === 'before' ? 'landBack' : 'landLost', weight: lost * (deal.terms === 'before' ? 4 : -4) },
    { id: deal.terms === 'before' ? 'landReturned' : 'landKept', weight: won * (deal.terms === 'before' ? -4 : 3) },
  ];
}

const clean = (reasons: readonly Reason[]): Reason[] => reasons.filter(({ weight }) => Math.abs(weight) > 0.005);

export const wouldTake = (state: CampaignState, world: World, side: string, offer: Pick<Offer, 'from' | 'deal'>): boolean =>
  dealProblem(state, world, offer.from, side, offer.deal) === null && sumOf(weigh(state, world, side, offer)) >= 0;

/** Whether two countries have anything to talk about at all, before anybody starts to count. */
export const mayTalk = (state: CampaignState, world: World, side: string, other: string): boolean =>
  areEnemies(state, side, other) || (!areFriends(state, side, other) && (isMajor(state, world, side) || isMajor(state, world, other)));
