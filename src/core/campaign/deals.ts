import { IllegalActionError } from '../actions';
import { heldBy, powerOf, release, sumOf } from './prisoners';
import { shareLost } from './politics';
import type { CampaignEvent, CampaignState, Deal, Offer, Reason, World } from './types';
import { areEnemies, isThere, menFor, sizeOf, ticksPerDay } from './world';

/*
 * What countries offer each other. Whoever gets an offer weighs it by reasons that are the same for everybody: the computer goes by
 * their sum, and a player sees them. There are no dice in it.
 */

export const offerId = (from: string, to: string, { type }: Deal): string => `${from}|${to}|${type}`;

/** Days until an offer is off the table, and before the same one is made again. */
const STANDS = 15;
export const AGAIN = 90;

const amount = (value: unknown): boolean => typeof value === 'number' && value >= 0 && value <= 1e6;

/** Whether something out of a file is a deal. */
export function isDeal(deal: Deal): boolean {
  return deal.type === 'exchange' && amount(deal.give) && amount(deal.get);
}

/** Why a deal is not possible right now, or null when it is. */
export function dealProblem(state: CampaignState, world: World, from: string, to: string, deal: Deal): 'gone' | 'friend' | 'prisoners' | null {
  if (from === to || !isThere(state, world, from) || !isThere(state, world, to)) return 'gone';
  switch (deal.type) {
    case 'exchange':
      if (deal.give + deal.get <= 0) return 'prisoners';
      return heldBy(state, from, to) + 0.05 >= deal.give && heldBy(state, to, from) + 0.05 >= deal.get ? null : 'prisoners';
  }
}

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
  if (!yes) return next;
  if (dealProblem(state, world, offer.from, offer.to, offer.deal)) throw new IllegalActionError('That is not to be had any more');
  return carryOutDeal(next, world, offer, events);
}

function carryOutDeal(state: CampaignState, world: World, { from, to, deal }: Offer, events: CampaignEvent[]): CampaignState {
  switch (deal.type) {
    case 'exchange':
      return release(release(state, world, from, to, deal.give, events), world, to, from, deal.get, events);
  }
}

/* ---------- Weighing ---------- */

/** How a war goes for a side against another, from -1 to 1: by what they have in the field, and by the land they have lost. */
export function fortune(state: CampaignState, world: World, side: string, foe: string): number {
  const own = powerOf(world, state.units.filter((unit) => unit.side === side));
  const theirs = powerOf(world, state.units.filter((unit) => unit.side === foe));
  const field = (own - theirs) / Math.max(own + theirs, 1);
  const land = shareLost(state, world, foe) - shareLost(state, world, side);
  return Math.min(Math.max(field + 1.5 * land, -1), 1);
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
export function dealsFor(state: CampaignState, world: World, side: string, other: string): Option[] {
  const deals: Deal[] = [];
  const [ours, theirs] = [heldBy(state, side, other), heldBy(state, other, side)];
  if (areEnemies(state, side, other)) {
    // Man for man, or everybody for everybody.
    const even = Math.min(ours, theirs);
    if (even >= LEAST) deals.push({ type: 'exchange', give: even, get: even });
    if (ours + theirs >= LEAST && Math.abs(ours - theirs) >= LEAST) deals.push({ type: 'exchange', give: ours, get: theirs });
  }
  return deals.filter((deal) => dealProblem(state, world, side, other, deal) === null)
    .map((deal) => ({ deal, own: weigh(state, world, side, { from: other, deal: mirrored(deal) }), theirs: weigh(state, world, other, { from: side, deal }) }));
}

/** Fewer prisoners than this, in HP, are not worth a talk. */
const LEAST = 5;

/** The same deal, if the other one had proposed it. */
function mirrored(deal: Deal): Deal {
  switch (deal.type) {
    case 'exchange':
      return { type: 'exchange', give: deal.get, get: deal.give };
  }
}

/** Why a side would take what another one offers it. It says yes when all of it together is not below zero. */
export function weigh(state: CampaignState, world: World, side: string, { from, deal }: Pick<Offer, 'from' | 'deal'>): Reason[] {
  switch (deal.type) {
    case 'exchange': {
      const { perUnit } = world.rules.prisoners;
      const winning = areEnemies(state, side, from) ? fortune(state, world, side, from) : 0;
      return clean([
        { id: 'menBack', weight: (deal.give / perUnit) * needForMen(state, world, side) },
        // They will be back at the front.
        { id: 'menLost', weight: -(deal.get / perUnit) * needForMen(state, world, from) },
        { id: 'burden', weight: (deal.get / perUnit) * 0.1 },
        // Whoever is losing cannot wait, and whoever is winning can.
        { id: winning > 0 ? 'winning' : 'losing', weight: -winning * 0.25 * ((deal.give + deal.get) / perUnit) },
        { id: 'goodwill', weight: 0.2 },
      ]);
    }
  }
}

const clean = (reasons: readonly Reason[]): Reason[] => reasons.filter(({ weight }) => Math.abs(weight) > 0.005);

export const wouldTake = (state: CampaignState, world: World, side: string, offer: Pick<Offer, 'from' | 'deal'>): boolean =>
  sumOf(weigh(state, world, side, offer)) >= 0;
