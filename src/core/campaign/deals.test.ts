import { describe, expect, it } from 'vitest';
import { barbarossa } from '../../../data/campaigns/barbarossa';
import { campaignRules } from '../../../data/campaigns/campaignRules';
import { planTalks } from '../../ai/diplomacy';
import { dealProblem, dealsFor, offerId, TRADE_DAYS, tradeBetween, TRUCE_DAYS, weigh, wouldTake } from './deals';
import { frontProvinces } from './groups';
import { resourcesOf } from './industry';
import { isMajor, partiesOf, PEACE_DAYS } from './peace';
import { declareWar, enterWars, warProblem } from './politics';
import { heldBy, sumOf } from './prisoners';
import { canEnter } from './route';
import { readSave, writeSave } from './save';
import { give, holding, pass, testWorld } from './testWorld';
import type { CampaignScenario, CampaignState, Deal, Offer, World } from './types';
import { areEnemies, areFriends, canInvade, createCampaign, isAtWar, isOnHold, pairOf } from './world';

/* Red fights blue, and green, a small country in the wood, stands with blue. Grey lives in redWood and is nobody's enemy. */
const armies: CampaignScenario['armies'] = { redField: { foot: 3 }, middle: { foot: 2 }, blueWood: { foot: 1 }, blueCity: { foot: 2 } };
function begin(more: Partial<CampaignScenario> = {}, troops = armies): World {
  const base = testWorld(troops);
  const { regions } = base.scenario;
  return {
    ...base,
    scenario: {
      ...base.scenario, sides: ['red', 'blue', 'green', 'grey'], majors: ['red', 'blue'], wars: [['red', 'blue'], ['red', 'green']],
      factions: { blue: 'votes', green: 'votes', red: 'fists' }, capitals: { red: 'redCity', blue: 'blueCity', green: 'blueWood', grey: 'redWood' },
      surrender: { exiles: [], limits: {} }, blocs: { votes: 'democratic', fists: 'fascist' },
      regions: { ...regions, blueWood: { ...regions.blueWood!, home: 'green' }, redWood: { ...regions.redWood!, home: 'grey', factories: 2, resources: { iron: 0, fuel: 9 } } },
      ...more,
    },
  };
}
const world = begin();
const start = createCampaign(world);
const peace = (terms: 'lines' | 'before'): Deal => ({ type: 'peace', terms });
const armistice: Deal = { type: 'armistice', men: 0 };
/** Somebody offers something, and the other one takes it. */
const agreed = (w: World, state: CampaignState, from: string, to: string, deal: Deal): CampaignState =>
  give(w, give(w, state, from, { type: 'offer', to, deal }), to, { type: 'answer', offer: offerId(from, to, deal), yes: true });
const weight = (state: CampaignState, side: string, offer: Pick<Offer, 'from' | 'deal'>, id: string, w = world): number =>
  weigh(state, w, side, offer).find((reason) => reason.id === id)?.weight ?? 0;

describe('an armistice', () => {
  const quiet = agreed(world, start, 'red', 'blue', armistice);

  it('stops all attacks, but not the war', () => {
    expect(isAtWar(quiet, world, 'red', 'blue')).toBe(true);
    expect(isOnHold(quiet, 'red', 'blue')).toBe(true);
    expect(canInvade(start, world, 'red', 'redField', 'middle')).toBe(true);
    expect(canInvade(quiet, world, 'red', 'redField', 'middle')).toBe(false);
    expect(canEnter(quiet, world, 'red', 'redField', 'middle')).toBe(false);
    const unitIds = quiet.units.filter(({ side }) => side === 'red').map(({ id }) => id);
    expect(() => give(world, quiet, 'red', { type: 'move', unitIds, to: 'middle' })).toThrow();
    // The armies stay where they are.
    expect(frontProvinces(quiet, world, 'red')).toEqual(frontProvinces(start, world, 'red'));
  });

  it('ends battles and marches that are going on', () => {
    const unitIds = start.units.filter(({ side }) => side === 'red').map(({ id }) => id);
    const fighting = pass(world, give(world, start, 'red', { type: 'move', unitIds, to: 'middle' }), 0.5).state;
    expect(Object.keys(fighting.battles)).toEqual(['middle']);
    const after = agreed(world, fighting, 'red', 'blue', armistice);
    expect(after.battles).toEqual({});
    expect(after.units.every(({ path }) => path.length === 0)).toBe(true);
    expect(pass(world, after, 5).state.holders).toEqual(after.holders);
  });

  it('counts for the small friends of a great power, too', () => {
    expect(isOnHold(quiet, 'red', 'green')).toBe(true);
    const alone = agreed(world, start, 'green', 'red', armistice);
    expect(isOnHold(alone, 'red', 'green')).toBe(true);
    expect(isOnHold(alone, 'red', 'blue')).toBe(false);
  });

  it('runs out by itself, and says so', () => {
    expect(isOnHold(pass(world, quiet, TRUCE_DAYS - 1).state, 'red', 'blue')).toBe(true);
    const { state, events } = pass(world, quiet, TRUCE_DAYS + 1);
    expect(isOnHold(state, 'red', 'blue')).toBe(false);
    expect(canInvade(state, world, 'red', 'redField', 'middle')).toBe(true);
    expect(events.filter(({ type }) => type === 'truceOver')).toHaveLength(2);
  });

  it('can be bought with prisoners, who go home at once', () => {
    const state = { ...start, prisoners: { 'red|blue': 20, 'blue|red': 10 } };
    const after = agreed(world, state, 'red', 'blue', { type: 'armistice', men: 20 });
    expect(heldBy(after, 'red', 'blue')).toBe(0);
    // The others are held on to until there is peace.
    expect(heldBy(pass(world, after, 2).state, 'blue', 'red')).toBe(10);
    expect(weight(state, 'blue', { from: 'red', deal: { type: 'armistice', men: 20 } }, 'menHome')).toBeGreaterThan(0);
    expect(dealProblem(start, world, 'red', 'blue', { type: 'armistice', men: 20 })).toBe('prisoners');
  });
});

describe('a peace', () => {
  const won = holding(world, start, 'red', 'middle');
  const occupied: CampaignState = { ...won, owners: { ...won.owners, middle: 'red' }, prisoners: { 'red|blue': 10, 'blue|red': 10 } };

  it('lets everybody keep the regions they run, for good', () => {
    const after = agreed(world, occupied, 'red', 'blue', peace('lines'));
    expect(after.wars).toEqual([]);
    expect(after.owners.middle).toBe('red');
    expect(after.homes.middle).toBe('red');
    // Whoever was there goes back to their own side.
    for (const { side, province } of after.units) expect(areFriends(after, side, after.holders[province]!)).toBe(true);
    expect(pass(world, after, 1).state.prisoners).toEqual({});
  });

  it('or gives everything back', () => {
    const after = agreed(world, occupied, 'red', 'blue', peace('before'));
    expect(after.owners.middle).toBe('blue');
    expect(after.holders.middle).toBe('blue');
    expect(after.units.some(({ side, province }) => side === 'red' && after.holders[province] !== 'red')).toBe(false);
  });

  it('leaves provinces to whoever runs their region', () => {
    // Red has marched in, but the region is still blue's.
    const after = agreed(world, { ...won, owners: { ...won.owners, middle: 'blue' } }, 'red', 'blue', peace('lines'));
    expect(after.holders.middle).toBe('blue');
  });

  it('cannot be broken for a year, not even by joining the war of a friend', () => {
    const after = agreed(world, start, 'red', 'blue', peace('lines'));
    expect(warProblem(after, world, 'red', 'blue')).toBe('truce');
    const later = pass(world, after, PEACE_DAYS + 1).state;
    expect(warProblem(later, world, 'red', 'blue')).toBeNull();
    // Red fights on for a friend of its own, and grey has just made peace.
    const greys: CampaignState = { ...start, wars: [...start.wars, pairOf('blue', 'grey')].toSorted() };
    const alone = agreed(world, greys, 'grey', 'blue', peace('lines'));
    expect(areEnemies(enterWars(alone, world, 'grey', 'red', []), 'grey', 'blue')).toBe(false);
  });

  it('is signed by a small country alone, which then leaves its faction', () => {
    const after = agreed(world, start, 'green', 'red', peace('lines'));
    expect(after.wars).toEqual(['blue|red']);
    expect(after.factions).not.toHaveProperty('green');
    // Blue's great power would have signed for both.
    expect(partiesOf(start, world, 'blue', 'red')).toEqual(['blue', 'green']);
    expect(partiesOf(start, world, 'green', 'red')).toEqual(['green']);
    expect(agreed(world, start, 'blue', 'red', peace('lines')).wars).toEqual([]);
  });

  it('is worth nothing any more once there is a new war', () => {
    const after = agreed(world, start, 'red', 'blue', peace('lines'));
    const again = declareWar(after, world, 'blue', 'red', []);
    expect(isOnHold(again, 'red', 'blue')).toBe(false);
    expect(again.begun['blue|red']).toBe(again.tick);
  });

  it('is not for a map with only one front', () => {
    const { capitals: _, ...scenario } = world.scenario;
    expect(dealProblem(start, { ...world, scenario }, 'red', 'blue', peace('lines'))).toBe('front');
    expect(dealProblem(start, { ...world, scenario }, 'red', 'blue', armistice)).toBe('front');
  });

  it('knows who is a great power without a list, by the factories at the start', () => {
    const { majors: _, ...scenario } = world.scenario;
    expect(['red', 'blue', 'green'].map((side) => isMajor(start, { ...world, scenario }, side))).toEqual([true, true, false]);
  });
});

describe('an offer to end the war', () => {
  const offer = { from: 'red', deal: peace('lines') };
  const late: CampaignState = { ...start, tick: 4 * 500 };

  it('is more welcome the worse the war goes', () => {
    const strong = { ...late, units: late.units.filter(({ side }) => side !== 'red') };
    const weak = { ...late, units: late.units.filter(({ side }) => side === 'red') };
    expect(sumOf(weigh(weak, world, 'blue', offer))).toBeGreaterThan(sumOf(weigh(late, world, 'blue', offer)));
    expect(sumOf(weigh(late, world, 'blue', offer))).toBeGreaterThan(sumOf(weigh(strong, world, 'blue', offer)));
    expect(wouldTake(strong, world, 'blue', offer)).toBe(false);
  });

  it('is weighed by land, prisoners, trust and time', () => {
    const lost: CampaignState = { ...late, owners: { ...late.owners, middle: 'red' }, prisoners: { 'red|blue': 40 } };
    expect(weight(lost, 'blue', offer, 'landLost')).toBeLessThan(0);
    expect(weight(lost, 'blue', { from: 'red', deal: peace('before') }, 'landBack')).toBeGreaterThan(0);
    expect(weight(lost, 'red', { from: 'blue', deal: peace('before') }, 'landReturned')).toBeLessThan(0);
    // Prisoners are a chip in the hands of whoever holds them.
    expect(weight(lost, 'blue', offer, 'menHome')).toBeGreaterThan(0);
    expect(weight(lost, 'red', { from: 'blue', deal: peace('lines') }, 'menGone')).toBeLessThan(0);
    expect(weight({ ...late, trust: { 'blue|red': 50 } }, 'blue', offer, 'trust')).toBeGreaterThan(0);
    expect(weight({ ...late, trust: { 'blue|red': -50 } }, 'blue', offer, 'mistrust')).toBeLessThan(0);
    expect(weight(start, 'blue', offer, 'early')).toBeLessThan(0);
    expect(weight(late, 'blue', offer, 'weary')).toBeGreaterThan(0);
  });

  it('never comes from or to a government that has gone on from abroad', () => {
    expect(wouldTake({ ...late, fallen: ['blue'] }, world, 'blue', offer)).toBe(false);
  });

  it('comes from the computer when both sides want it, and always for the same reasons', () => {
    // Nothing has moved for years, and nobody can win.
    const tired: CampaignState = { ...start, tick: 4 * 1600, trust: { 'blue|red': 30 } };
    const calm = begin({ ideologies: {} });
    const [order] = planTalks(tired, calm, 'red');
    expect(order).toMatchObject({ type: 'offer' });
    expect(planTalks(tired, calm, 'red')).toEqual([order]);
    expect(planTalks({ ...tired, tick: 0 }, calm, 'red')).toEqual([]);
  });

  it('is shown to a player with what both sides think of it', () => {
    const kinds = dealsFor(late, world, 'red', 'blue').map(({ deal }) => deal.type);
    expect(kinds).toEqual(['armistice', 'peace']);
    for (const { own, theirs } of dealsFor(late, world, 'red', 'blue')) expect(own.length * theirs.length).toBeGreaterThan(0);
  });
});

describe('a trade', () => {
  const deal: Deal = { type: 'trade', give: { iron: 4 }, get: { fuel: 3 } };

  it('moves resources every month, until its time is over', () => {
    const [before, after] = [start, agreed(world, start, 'red', 'grey', deal)];
    const own = (state: CampaignState, side: string, kind: string) => resourcesOf(state, world, side)[kind]!.own;
    expect(own(after, 'red', 'iron')).toBe(own(before, 'red', 'iron') - 4);
    expect(own(after, 'red', 'fuel')).toBe(own(before, 'red', 'fuel') + 3);
    expect(own(after, 'grey', 'iron')).toBe(own(before, 'grey', 'iron') + 4);
    expect(after.trust['grey|red']).toBeGreaterThan(0);
    // One at a time
    expect(dealProblem(after, world, 'red', 'grey', deal)).toBe('goods');
    expect(tradeBetween(pass(world, after, TRADE_DAYS - 2).state, 'red', 'grey')).toBeDefined();
    expect(tradeBetween(pass(world, after, TRADE_DAYS + 1).state, 'red', 'grey')).toBeUndefined();
  });

  it('is only for those who have the goods and are not at war', () => {
    expect(dealProblem(start, world, 'red', 'blue', deal)).toBe('war');
    expect(dealProblem(start, world, 'red', 'grey', { ...deal, get: { fuel: 50 } })).toBe('goods');
    expect(dealProblem(start, world, 'red', 'grey', { type: 'trade', give: {}, get: {} })).toBe('goods');
    const traded = agreed(world, start, 'red', 'grey', deal);
    expect(pass(world, { ...traded, wars: [...traded.wars, 'grey|red'].toSorted() }, 1).state.trades).toEqual([]);
  });

  it('is turned down when it has become impossible since it was offered', () => {
    const offered = give(world, start, 'red', { type: 'offer', to: 'grey', deal: { type: 'trade', give: { iron: 4 }, get: {} } });
    expect(planTalks(offered, world, 'grey')).toMatchObject([{ type: 'answer', yes: true }]);
    // Earlier in the same tick, somebody has declared war.
    const war = { ...offered, wars: [...offered.wars, 'grey|red'].toSorted() };
    const [no] = planTalks(war, world, 'grey');
    expect(no).toMatchObject({ type: 'answer', yes: false });
    expect(give(world, war, 'grey', no!).trades).toEqual([]);
  });

  it('does not get past an enemy fleet, but over a border', () => {
    const blocked = begin({ blockades: ['blue'] });
    expect(dealProblem(start, blocked, 'red', 'grey', deal)).toBeNull();
    // Once blue stands all around it, nothing gets there.
    const shut = holding(blocked, start, 'blue', 'redField', 'middle');
    expect(dealProblem(shut, blocked, 'red', 'grey', deal)).toBe('blockade');
  });

  it('is worth more to whoever is short of something', () => {
    const needy = weigh(start, world, 'grey', { from: 'red', deal: { type: 'trade', give: { iron: 4 }, get: {} } });
    expect(sumOf(needy)).toBeGreaterThan(0);
    expect(wouldTake(start, world, 'grey', { from: 'red', deal: { type: 'trade', give: {}, get: { fuel: 9 } } })).toBe(false);
  });
});

describe('what has been agreed on', () => {
  it('is kept in a save, and older ones do without', () => {
    const real: World = { rules: campaignRules, scenario: barbarossa };
    const campaign: CampaignState = {
      ...createCampaign(real), begun: { 'germany|ussr': 0 }, truces: { 'germany|ussr': 40 },
      trades: [{ a: 'germany', b: 'ussr', give: { steel: 1 }, get: { oil: 2 }, until: 90 }],
      offers: [{ id: 'ussr|germany|peace-before', from: 'ussr', to: 'germany', deal: { type: 'peace', terms: 'before' }, until: 20 }],
    };
    expect(readSave(writeSave({ player: 'germany', campaign }), [real]).campaign).toEqual(campaign);
    const saved = JSON.parse(writeSave({ player: 'germany', campaign }));
    const { trades: _, begun: __, ...old } = saved.campaign;
    expect(readSave(JSON.stringify({ ...saved, campaign: old }), [real]).campaign).toMatchObject({ trades: [], begun: {} });
    for (const broken of [
      { trades: [{ ...campaign.trades[0]!, give: { gold: 1 } }] }, { trades: [{ ...campaign.trades[0]!, b: 'atlantis' }] }, { begun: { germany: 1 } },
      { offers: [{ ...campaign.offers[0]!, deal: { type: 'peace', terms: 'all' } }] }, { offers: [{ ...campaign.offers[0]!, id: 'ussr|germany|peace-lines' }] },
    ]) expect(() => readSave(JSON.stringify({ ...saved, campaign: { ...saved.campaign, ...broken } }), [real])).toThrow();
  });
});

