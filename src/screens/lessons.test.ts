import { describe, expect, it } from 'vitest';
import { strategicWeights } from '../../data/strategicAi';
import { tutorialWorld as world, worldOf } from '../../scripts/campaigns';
import { playTick } from '../ai/strategic';
import { applyOrder } from '../core/campaign/orders';
import type { Order } from '../core/campaign/types';
import { armyIn, createCampaign, provincesOf } from '../core/campaign/world';
import page from '../../index.html?raw';
import panel from '../render/campaignPanel.ts?raw';
import ledger from '../render/ledger.ts?raw';
import { hasText } from '../text';
import { cardOf, hintNow, hints, INFANTRY, lessonNow, lessons, markOf, opening, TANKS, type Desk } from './lessons';

const start = (more: Partial<Desk> = {}): Desk => ({
  world, campaign: applyOrder(createCampaign(world, 7), world, 'ussr', opening).state, player: 'ussr', screen: 'campaign', selected: null, chosen: 0, looked: false,
  paused: true, board: null, pickedInBattle: null, hungry: 0, group: null, tool: null, ...more,
});
const at = (id: string) => lessons.findIndex((lesson) => lesson.id === id);
const give = (desk: Desk, order: Order): Desk => ({ ...desk, campaign: applyOrder(desk.campaign, desk.world, desk.player, order).state });
const march = (desk: Desk, from: string, to: string) =>
  give(desk, { type: 'move', unitIds: armyIn(desk.campaign, from).map(({ id }) => id), to });
const run = (desk: Desk, ticks: number): Desk => {
  let { campaign } = desk;
  for (let i = 0; i < ticks; i++) campaign = playTick(campaign, desk.world, strategicWeights, (side) => side !== desk.player).state;
  return { ...desk, campaign };
};
/** The state with some provinces in the hands of the player. */
const take = (desk: Desk, ...provinces: string[]): Desk => ({
  ...desk, campaign: { ...desk.campaign, holders: { ...desk.campaign.holders, ...Object.fromEntries(provinces.map((id) => [id, desk.player])) } },
});

describe('the lessons', () => {
  it('have their texts, and every province they point to is there', () => {
    for (const { id, province, then } of lessons) {
      expect(hasText(`lesson.${id}`) && hasText(`lesson.${id}.text`), id).toBe(true);
      for (const one of [province, then]) if (typeof one === 'string') expect(world.scenario.provinces[one], one).toBeDefined();
    }
  });

  it('begin with armies of the player where they point to', () => {
    for (const province of [INFANTRY, TANKS]) {
      const army = armyIn(start().campaign, province);
      expect(army.length).toBeGreaterThan(2);
      expect(army.every(({ side }) => side === 'ussr')).toBe(true);
    }
  });

  it('point to buttons that are there', () => {
    for (const { show } of [...lessons, ...hints]) {
      if (!show) continue;
      const action = /^\[data-action=([a-z-]+)\]$/.exec(show)![1]!;
      expect(page.includes(`data-action="${action}"`) || panel.includes(`dataset.action = '${action}'`) || ledger.includes(`'${action}'`), action).toBe(true);
    }
  });

  it('let go of the province when the button is only there without one', () => {
    for (const { show, clears } of lessons) if (show === '[data-action=organize]') expect(clears).toBe(true);
  });

  it('go on one by one as the player does what they ask', () => {
    let desk = start();
    expect(lessonNow(desk, 0)).toBe(at('welcome'));
    expect(lessonNow(desk, 1)).toBe(at('look'));
    desk = { ...desk, looked: true };
    expect(lessonNow(desk, 1)).toBe(at('pick'));
    desk = { ...desk, selected: INFANTRY, chosen: 4 };
    expect(lessonNow(desk, 1)).toBe(at('attack'));
    desk = march(desk, INFANTRY, 'rostov');
    expect(lessonNow(desk, 1)).toBe(at('pincer'));
    desk = march(desk, TANKS, 'rostov');
    expect(lessonNow(desk, 1)).toBe(at('time'));
    desk = run(desk, 1);
    expect(lessonNow(desk, at('time'))).toBe(at('zoomIn'));
    // There is a battle to zoom in on as soon as time has passed.
    const battle = markOf(desk, at('zoomIn'))!;
    expect(desk.campaign.battles[battle]).toBeDefined();
    desk = give(desk, { type: 'fight', province: battle });
    expect(lessonNow(desk, at('zoomIn'))).toBe(at('battle.pick'));
    const unit = desk.campaign.hexBattle!.state.units.find(({ side }) => side === 'ussr')!;
    desk = { ...desk, screen: 'battle', pickedInBattle: unit.id };
    expect(lessonNow(desk, at('battle.pick'))).toBe(at('battle.act'));
    const { hexBattle } = desk.campaign;
    const moved = hexBattle!.state.units.map((one) => (one === unit ? { ...one, movesLeft: one.movesLeft - 1 } : one));
    desk = { ...desk, campaign: { ...desk.campaign, hexBattle: { ...hexBattle!, state: { ...hexBattle!.state, units: moved } } } };
    expect(lessonNow(desk, at('battle.act'))).toBe(at('battle.end'));
    // While the enemy moves, there is no turn to end.
    desk = { ...desk, campaign: { ...desk.campaign, hexBattle: { ...hexBattle!, state: { ...hexBattle!.state, activeSide: 'germany' } } } };
    expect(lessonNow(desk, at('battle.end'))).toBe(at('battle.flank'));
    expect(lessonNow(desk, at('battle.pick'))).toBe(at('battle.flank'));
    // Bringing in the reserve shows that the player has understood.
    const called = { ...hexBattle!, state: { ...hexBattle!.state, committed: true } };
    expect(lessonNow({ ...desk, campaign: { ...desk.campaign, hexBattle: called } }, at('battle.flank'))).toBe(at('battle.wayOut'));
    expect(lessonNow(desk, at('battle.win'))).toBe(at('battle.win'));
    desk = { ...desk, screen: 'campaign', campaign: { ...desk.campaign, hexBattle: null } };
    expect(lessonNow(desk, at('battle.win'))).toBe(at('production'));
    desk = { ...desk, board: 'production' };
    expect(lessonNow(desk, at('production'))).toBe(at('lines'));
    desk = { ...desk, board: null };
    expect(lessonNow(desk, at('lines'))).toBe(at('train'));
    desk = give(desk, { type: 'train', region: 'stalingrad', unitType: 'infantry' });
    expect(lessonNow(desk, at('train'))).toBe(at('take'));
    desk = take(desk, 'rostov');
    expect(lessonNow(desk, at('take'))).toBe(at('state'));
    desk = { ...desk, campaign: { ...desk.campaign, owners: { ...desk.campaign.owners, rostov: 'ussr' } } };
    expect(lessonNow(desk, at('state'))).toBe(at('plan'));
    desk = give(desk, { type: 'organize' });
    expect(lessonNow(desk, at('plan'))).toBe(at('finish'));
    desk = { ...desk, campaign: { ...desk.campaign, winner: 'ussr' } };
    expect(lessonNow(desk, at('finish'))).toBe(at('over'));
  });

  it('do not hold up a player who runs ahead', () => {
    const desk = run(march(start(), INFANTRY, 'rostov'), 4);
    expect(lessonNow(desk, 1)).toBe(at('zoomIn'));
    expect(lessonNow(take(desk, 'rostov'), 1)).toBe(at('production'));
  });

  it('count an attack on any province around the city', () => {
    const near = markOf(run(march(start(), INFANTRY, 'rostov'), 1), at('zoomIn'))!;
    expect(near).not.toBe('rostov');
    const desk = march({ ...start(), looked: true }, INFANTRY, near);
    expect(lessonNow(desk, at('attack'))).toBe(at('pincer'));
    expect(lessonNow(run(desk, 1), at('pincer'))).toBe(at('zoomIn'));
  });

  it('lead from the city to what the enemy still holds of its state', () => {
    const desk = take(start(), ...provincesOf(world, 'rostov').filter((id) => id !== 'rostov-2'));
    expect(markOf(desk, at('state'))).toBe('rostov-2');
    expect(markOf(take(desk, 'rostov-2'), at('state'))).toBeNull();
  });

  it('still teach the attack to a player who presses Play first', () => {
    const early = { ...run(start(), 20), paused: false };
    expect(lessonNow(early, 1)).toBe(at('look'));
    expect(lessonNow({ ...early, looked: true }, 1)).toBe(at('pick'));
    // Time has passed, but not for the attack that is ordered now.
    let desk: Desk = { ...early, looked: true, paused: true };
    desk = march(march(desk, INFANTRY, 'rostov'), TANKS, 'rostov');
    expect(lessonNow(desk, 1)).toBe(at('time'));
    expect(lessonNow({ ...desk, paused: false }, 1)).toBe(at('time'));
    expect(lessonNow({ ...run(desk, 1), paused: false }, 1)).toBe(at('zoomIn'));
  });

  it('ask for nothing that is not there', () => {
    // Nobody was sent, so there will be no battle.
    expect(lessonNow(start(), at('time'))).toBe(at('time'));
    expect(lessonNow({ ...start(), paused: false }, at('time'))).toBe(at('production'));
    // The battle was over before the player looked at it.
    expect(lessonNow(march(start(), INFANTRY, 'rostov'), at('zoomIn'))).toBe(at('production'));
    // The army of the lesson has gone somewhere else.
    const units = start().campaign.units.map((unit) => (unit.province === INFANTRY ? { ...unit, province: 'stalingrad' } : unit));
    expect(lessonNow({ ...start(), campaign: { ...start().campaign, units } }, at('pick'))).toBe(at('pincer'));
  });

  it('come to an end with the campaign, whatever is left', () => {
    const over = { ...start(), campaign: { ...start().campaign, winner: 'ussr' } };
    for (const { id } of lessons) expect(lessonNow(over, at(id))).toBe(at('over'));
  });

  it('point back to an army that is no longer picked', () => {
    expect(markOf(start({ selected: INFANTRY, chosen: 4 }), at('attack'))).toBe('rostov');
    expect(markOf(start(), at('attack'))).toBe(INFANTRY);
    expect(markOf(start({ selected: INFANTRY }), at('attack'))).toBe(INFANTRY);
    expect(markOf(start(), at('take'))).toBe('rostov');
  });

  it('show the way back to a battle that was left, and stay out of later ones', () => {
    expect(cardOf(start({ screen: 'battle' }), at('battle.act'))).toBe('battle.act');
    expect(cardOf(start(), at('battle.act'))).toBe('away');
    expect(cardOf(start({ screen: 'battle' }), at('production'))).toBeNull();
    expect(cardOf(start(), at('production'))).toBe('production');
    expect(hasText('lesson.away') && hasText('lesson.away.text') && page.includes('data-action="open-battle"')).toBe(true);
  });

  it('leave the first unit to the player: the store has enough for one of each kind', () => {
    for (const unitType of ['infantry', 'tank', 'artillery']) {
      expect(() => give(start(), { type: 'train', region: 'stalingrad', unitType })).not.toThrow();
    }
  });
});

describe('the hints', () => {
  const desk = start({ world: worldOf('barbarossa'), campaign: createCampaign(worldOf('barbarossa'), 3), player: 'ussr' });

  it('have their texts', () => {
    for (const { id } of hints) expect(hasText(`hint.${id}`) && hasText(`hint.${id}.text`), id).toBe(true);
  });

  it('come up when they fit, and only once', () => {
    expect(hintNow(desk, new Set())?.id).toBe('begin');
    expect(hintNow(desk, new Set(['begin']))).toBeNull();
    const later = run(desk, 3);
    expect(hintNow(later, new Set(['begin']))?.id).toBe('fight');
    expect(hintNow({ ...later, hungry: 2 }, new Set(['begin', 'fight']))?.id).toBe('supply');
    expect(hintNow({ ...later, chosen: 2 }, new Set(['begin', 'fight']))?.id).toBe('units');
    expect(hintNow(later, new Set(hints.map(({ id }) => id)))).toBeNull();
  });
});
