import { describe, expect, it } from 'vitest';
import { barbarossa } from '../../../data/campaigns/barbarossa';
import { campaignRules } from '../../../data/campaigns/campaignRules';
import { strategicWeights } from '../../../data/strategicAi';
import { planTalks } from '../../ai/diplomacy';
import { playTick } from '../../ai/strategic';
import { dealProblem, dealsFor, weigh, wouldTake } from './deals';
import { burdenOf, heldBy, hopeOf, listOf, pocketAt, release, sumOf } from './prisoners';
import { readSave, writeSave } from './save';
import { give, holding, pass, placed, stateWorld, testRules, testWorld } from './testWorld';
import type { CampaignState, World } from './types';
import { createCampaign, menFor } from './world';

/** Blue has two units in the wood, and red stands all around them. */
const world = testWorld({ blueWood: { foot: 2 }, blueCity: { foot: 1 }, redField: { foot: 1 }, redWood: { foot: 1 } }, {}, { men: { red: 20, blue: 20 } });
const cutOff = placed(placed(holding(world, createCampaign(world), 'red', 'middle', 'blueField'), 'redField', 'middle'), 'redWood', 'blueField');
const inPocket = (state: CampaignState) => state.units.filter(({ province }) => province === 'blueWood');
/** Red and blue hold some of each other's men. */
const withPrisoners = (red: number, blue: number): CampaignState => ({
  ...createCampaign(world), prisoners: { ...(red > 0 && { 'red|blue': red }), ...(blue > 0 && { 'blue|red': blue }) },
});

describe('a pocket', () => {
  const { state, events } = pass(world, cutOff, 0.25);

  it('is told of once, and keeps its age', () => {
    expect(events.filter(({ type }) => type === 'encircled')).toEqual([{ type: 'encircled', side: 'blue', by: 'red', province: 'blueWood', units: 2 }]);
    const later = pass(world, state, 2);
    expect(later.events.some(({ type }) => type === 'encircled')).toBe(false);
    expect(pocketAt(later.state, 'blue', 'blueWood')).toMatchObject({ since: 1, provinces: ['blueWood'] });
  });

  it('is only there where the enemy is next to it', () => {
    // Nobody is around: they have only lost their way.
    const { scenario } = world;
    const calm: World = { ...world, scenario: { ...scenario, sides: ['red', 'blue', 'green'], wars: [] } };
    expect(pass(calm, { ...cutOff, wars: [] }, 0.25).state.pockets).toEqual([]);
  });

  it('gets weaker every day when it fights on', () => {
    const [before, after] = [inPocket(state), inPocket(pass(world, state, 2).state)];
    expect(after).toHaveLength(2);
    expect(after[0]!.hp).toBeLessThan(before[0]!.hp);
    expect(after[0]!.org).toBeLessThan(before[0]!.org);
  });

  it('can lay down its arms at any time, and its men are prisoners', () => {
    const men = inPocket(state).reduce((sum, { hp }) => sum + hp, 0);
    const after = give(world, state, 'blue', { type: 'surrender', province: 'blueWood' });
    expect(inPocket(after)).toEqual([]);
    expect(after.pockets).toEqual([]);
    expect(heldBy(after, 'red', 'blue')).toBeCloseTo(men);
    expect(() => give(world, state, 'red', { type: 'surrender', province: 'blueWood' })).toThrow();
    expect(() => give(world, state, 'blue', { type: 'surrender', province: 'blueCity' })).toThrow();
  });

  it('is saved by whoever opens a way to it', () => {
    const relieved = pass(world, holding(world, state, 'blue', 'blueField'), 0.25);
    expect(relieved.events).toContainEqual({ type: 'relieved', side: 'blue', province: 'blueWood', units: 2 });
    expect(pocketAt(relieved.state, 'blue', 'blueWood')).toBeNull();
    expect(relieved.state.prisoners).toEqual({});
  });

  it('is taken prisoner when it cannot go on, instead of vanishing', () => {
    const quiet = { ...cutOff, units: cutOff.units.filter(({ side }) => side === 'blue') };
    const { state: after, events: news } = pass(world, quiet, 12);
    expect(inPocket(after)).toEqual([]);
    expect(news.filter(({ type }) => type === 'surrendered')).toHaveLength(2);
    expect(heldBy(after, 'red', 'blue')).toBeGreaterThan(0);
  });
});

describe('the hope of a pocket', () => {
  const { state } = pass(world, cutOff, 0.25);
  const pocket = pocketAt(state, 'blue', 'blueWood')!;
  const hope = (of: CampaignState) => sumOf(hopeOf(of, world, pocketAt(of, 'blue', 'blueWood')!));

  it('sinks with its strength, with time, and with every enemy around it', () => {
    const tired = { ...state, units: state.units.map((unit) => (unit.province === 'blueWood' ? { ...unit, org: 10 } : unit)) };
    expect(hope(tired)).toBeLessThan(hope(state));
    expect(hope({ ...state, tick: state.tick + 80 })).toBeLessThan(hope(state));
    const more = { ...state, units: [...state.units, { ...state.units.find(({ side }) => side === 'red')!, id: 'more' }] };
    expect(hope(more)).toBeLessThan(hope(state));
  });

  it('rises when friends in supply come near', () => {
    // Two steps away, in their own city.
    expect(hopeOf(state, world, pocket).find(({ id }) => id === 'relief')?.weight).toBeGreaterThan(0);
    const alone = { ...state, units: state.units.filter(({ province }) => province !== 'blueCity') };
    expect(hopeOf(alone, world, pocket).some(({ id }) => id === 'relief')).toBe(false);
  });

  it('decides for the computer, without dice', () => {
    let now: CampaignState = { ...state, units: state.units.map((unit) => (unit.province === 'blueWood' ? { ...unit, org: 0 } : unit)), seed: 1 };
    expect(hope(now)).toBeLessThan(0);
    const other = { ...now, seed: 99 };
    now = playTick(now, world, strategicWeights, (side) => side === 'blue').state;
    expect(now.prisoners).toEqual(playTick(other, world, strategicWeights, (side) => side === 'blue').state.prisoners);
    expect(heldBy(now, 'red', 'blue')).toBeGreaterThan(0);
    // A person decides for themselves.
    expect(playTick(other, world, strategicWeights, () => false).state.prisoners).toEqual({});
  });
});

describe('prisoners', () => {
  const rules = { ...testRules, prisoners: { ...testRules.prisoners, upkeep: 0.25, mostUpkeep: 0.15 } };

  it('cost whoever holds them a little supply, but never more than a set share', () => {
    const costly = { ...world, rules };
    expect(burdenOf(withPrisoners(0, 0), costly, 'red')).toBe(0);
    const few = burdenOf(withPrisoners(4, 0), costly, 'red');
    expect(few).toBeGreaterThan(0);
    expect(burdenOf(withPrisoners(4000, 0), costly, 'red')).toBe(0.15);
    const tired = (prisoners: CampaignState['prisoners']) => {
      const state = { ...createCampaign(costly), prisoners };
      return pass(costly, { ...state, units: state.units.filter(({ province }) => province !== 'redWood').map((unit) => ({ ...unit, org: 20 })) }, 1)
        .state.units.find(({ side }) => side === 'red')!.org;
    };
    expect(tired({ 'red|blue': 4000 })).toBeLessThan(tired({}));
  });

  it('are missing from the army of their country', () => {
    expect(menFor(withPrisoners(0, 0), world, 'blue')).toBe(20);
    expect(menFor(withPrisoners(60, 0), world, 'blue')).toBe(17);
    expect(listOf(withPrisoners(60, 5), 'blue', 'lost')).toEqual([['red', 60]]);
    expect(listOf(withPrisoners(60, 5), 'blue', 'held')).toEqual([['red', 5]]);
  });

  it('fill the ranks when they come home, and then form new units', () => {
    const state = withPrisoners(40, 0);
    const hurt = { ...state, units: state.units.map((unit) => (unit.side === 'blue' && unit.province === 'blueCity' ? { ...unit, hp: 4 } : unit)) };
    const events: Parameters<typeof release>[5] = [];
    const after = release(hurt, world, 'red', 'blue', 40, events);
    expect(after.prisoners).toEqual({});
    // Half of 40 is fit: 6 for the hurt unit, and 14 for new ones.
    expect(after.units.find(({ id }) => id === hurt.units.find(({ province }) => province === 'blueCity')!.id)!.hp).toBe(10);
    expect(events).toMatchObject([{ type: 'freed', side: 'blue', from: 'red', men: 40 }]);
    expect(after.units.length).toBeGreaterThan(hurt.units.length);
    const gained = (of: CampaignState) => of.units.filter(({ side }) => side === 'blue').reduce((sum, { hp }) => sum + hp, 0);
    expect(gained(after) - gained(hurt)).toBeLessThanOrEqual(20);
  });

  it('go home when there is no war any more', () => {
    const { state, events } = pass(world, { ...withPrisoners(20, 10), wars: [] }, 1);
    expect(state.prisoners).toEqual({});
    expect(events.filter(({ type }) => type === 'freed')).toHaveLength(2);
  });

  it('are taken where a beaten army has nowhere to go', () => {
    const doomed = stateWorld({ 'redCity-1': { fast: 4 }, 'town': { foot: 1 } });
    const held = holding(doomed, createCampaign(doomed), 'red', 'town-1', 'town-2', 'town-3', 'blueCity-1');
    const alone = { ...held, units: held.units.map((unit, i) => ({ ...unit, province: unit.side === 'red' ? ['town-1', 'town-3', 'blueCity-1'][i % 3]! : 'town' })) };
    const state = give(doomed, alone, 'red', { type: 'move', unitIds: alone.units.filter(({ side }) => side === 'red').map(({ id }) => id), to: 'town' });
    const { events, state: after } = pass(doomed, state, 8);
    // Beaten or starved, whichever comes first.
    expect(events.filter((event) => event.type === 'trapped' || event.type === 'surrendered')).toMatchObject([{ side: 'blue', by: 'red', units: 1 }]);
    expect(after.units.some(({ side }) => side === 'blue')).toBe(false);
    expect(heldBy(after, 'red', 'blue')).toBeGreaterThan(0);
  });

  it('are kept in a save, and a save from before has none', () => {
    const real: World = { scenario: barbarossa, rules: campaignRules };
    const start = createCampaign(real, 5);
    const pocket = { side: 'ussr', provinces: ['bialystok-1'], unitIds: ['ussr-infantry-1'], since: 0 };
    const saved = { player: 'ussr', campaign: { ...start, pockets: [pocket], prisoners: { 'germany|ussr': 12.5 } } };
    expect(readSave(writeSave(saved), [real])).toEqual(saved);
    const { pockets: _, prisoners: __, offers: ___, asked: ____, truces: _____, ...old } = saved.campaign;
    const back = readSave(writeSave({ player: 'ussr', campaign: old as CampaignState }), [real]);
    expect(back.campaign).toMatchObject({ pockets: [], prisoners: {}, offers: [], truces: {} });
    expect(() => readSave(writeSave({ player: 'ussr', campaign: { ...saved.campaign, prisoners: { 'ussr|nobody': 3 } } }), [real])).toThrow();
  });
});

describe('an exchange of prisoners', () => {
  const even = { type: 'exchange', give: 10, get: 10 } as const;

  it('needs the prisoners it is about', () => {
    expect(dealProblem(withPrisoners(10, 10), world, 'red', 'blue', even)).toBeNull();
    expect(dealProblem(withPrisoners(10, 5), world, 'red', 'blue', even)).toBe('prisoners');
    expect(() => give(world, withPrisoners(10, 5), 'red', { type: 'offer', to: 'blue', deal: even })).toThrow();
  });

  it('brings men home on both sides once the other one says yes', () => {
    const offered = give(world, withPrisoners(30, 10), 'red', { type: 'offer', to: 'blue', deal: even });
    expect(offered.offers).toMatchObject([{ from: 'red', to: 'blue', deal: even }]);
    expect(give(world, offered, 'blue', { type: 'answer', offer: 'red|blue|exchange', yes: true }).prisoners).toEqual({ 'red|blue': 20 });
    const turnedDown = give(world, offered, 'blue', { type: 'answer', offer: 'red|blue|exchange', yes: false });
    expect(turnedDown.prisoners).toEqual(offered.prisoners);
    expect(turnedDown.offers).toEqual([]);
    // Nobody answers their own offer.
    expect(() => give(world, offered, 'red', { type: 'answer', offer: 'red|blue|exchange', yes: true })).toThrow();
  });

  it('is off the table when nobody answers', () => {
    const offered = give(world, withPrisoners(30, 10), 'red', { type: 'offer', to: 'blue', deal: even });
    expect(pass(world, offered, 5).state.offers).toHaveLength(1);
    expect(pass(world, offered, 16).state.offers).toEqual([]);
  });

  it('is weighed by what each side gets out of it', () => {
    const state = withPrisoners(50, 50);
    const sum = (give: number, get: number) => sumOf(weigh(state, world, 'blue', { from: 'red', deal: { type: 'exchange', give, get } }));
    expect(sum(50, 10)).toBeGreaterThan(sum(30, 30));
    expect(sum(30, 30)).toBeGreaterThan(sum(10, 50));
    expect(wouldTake(state, world, 'blue', { from: 'red', deal: { type: 'exchange', give: 0, get: 50 } })).toBe(false);
  });

  it('is something the computer proposes and answers by those reasons', () => {
    const state = withPrisoners(20, 20);
    const [order] = planTalks(state, world, 'red');
    expect(order).toMatchObject({ type: 'offer', to: 'blue', deal: { type: 'exchange', give: 20, get: 20 } });
    const offered = give(world, state, 'red', order!);
    expect(planTalks(offered, world, 'blue')).toEqual([{ type: 'answer', offer: 'red|blue|exchange', yes: true }]);
    const done = give(world, offered, 'blue', ...planTalks(offered, world, 'blue'));
    expect(done.prisoners).toEqual({});
    // It does not come back the next day, even with new prisoners.
    expect(planTalks({ ...done, prisoners: state.prisoners }, world, 'red')).toEqual([]);
    expect(dealsFor(withPrisoners(1, 1), world, 'red', 'blue').filter(({ deal }) => deal.type === 'exchange')).toEqual([]);
  });
});
