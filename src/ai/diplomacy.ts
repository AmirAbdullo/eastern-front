import { AGAIN, mayTalk, offerId, openDeals, weighOwn, wouldTake } from '../core/campaign/deals';
import { hopeOf, sumOf } from '../core/campaign/prisoners';
import { choiceOf } from '../core/campaign/story';
import type { CampaignState, Order, World } from '../core/campaign/types';
import { isThere, ticksPerDay } from '../core/campaign/world';

/*
 * How the computer talks: when its pockets give up, what it answers, and what it proposes. It goes by the same reasons that a
 * player can read, and by nothing else.
 */

/** What a government has to decide goes along its path, or as in history. */
export function planDecisions(state: CampaignState, world: World, side: string): Order[] {
  return (state.story[side]?.open ?? []).slice(0, 1).map(({ id }) => ({ type: 'decide', decision: id, option: choiceOf(state, world, side, id) }));
}

/** Pockets without any hope left lay down their arms. */
export function givingUp(state: CampaignState, world: World, side: string): Order[] {
  return state.pockets.flatMap((pocket): Order[] =>
    pocket.side === side && sumOf(hopeOf(state, world, pocket)) < 0 ? [{ type: 'surrender', province: pocket.provinces[0]! }] : []);
}

/** Answers to all offers, or else one of its own: whatever both sides have reason to want. */
export function planTalks(state: CampaignState, world: World, side: string): Order[] {
  if (!isThere(state, world, side)) return [];
  const answers = state.offers.filter(({ to }) => to === side)
    .map((offer): Order => ({ type: 'answer', offer: offer.id, yes: wouldTake(state, world, side, offer) }));
  // The world is another one after that.
  if (answers.length > 0) return answers.slice(0, 1);
  const pause = AGAIN * ticksPerDay(world);
  for (const other of world.scenario.sides) {
    if (other === side || !isThere(state, world, other) || !mayTalk(state, world, side, other)) continue;
    for (const deal of openDeals(state, world, side, other)) {
      // Presents are for those who have plans with somebody.
      if (deal.type === 'trade' && Object.keys(deal.get).length === 0) continue;
      const asked = Math.max(state.asked[offerId(side, other, deal)] ?? -Infinity, state.asked[offerId(other, side, deal)] ?? -Infinity);
      if (state.tick - asked < pause || sumOf(weighOwn(state, world, side, other, deal)) < 0 || !wouldTake(state, world, other, { from: side, deal })) continue;
      return [{ type: 'offer', to: other, deal }];
    }
  }
  return [];
}
