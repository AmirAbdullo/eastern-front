import { describe, expect, it } from 'vitest';
import { strategicWeights } from '../../data/strategicAi';
import { tutorialWorld as world, worldOf } from '../../scripts/campaigns';
import { playTick } from '../ai/strategic';
import { applyOrder } from '../core/campaign/orders';
import type { Order } from '../core/campaign/types';
import { armyIn, createCampaign } from '../core/campaign/world';
import page from '../../index.html?raw';
import panel from '../render/campaignPanel.ts?raw';
import { hasText } from '../text';
import { hintNow, hints, lessonNow, lessons, opening, type Desk } from './lessons';

const start = (more: Partial<Desk> = {}): Desk => ({
  world, campaign: applyOrder(createCampaign(world, 7), world, 'ussr', opening).state, player: 'ussr', screen: 'campaign', selected: null, chosen: 0, looked: false,
  paused: true, board: null, pickedInBattle: null, hungry: 0, ...more,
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

describe('the lessons', () => {
  it('have their texts, and every region they point to is there', () => {
    for (const { id, region } of lessons) {
      expect(hasText(`lesson.${id}`) && hasText(`lesson.${id}.text`), id).toBe(true);
      if (region) expect(world.scenario.regions[region], region).toBeDefined();
    }
  });

  it('point to buttons that are there', () => {
    for (const { show } of [...lessons, ...hints]) {
      if (!show) continue;
      const action = /^\[data-action=([a-z-]+)\]$/.exec(show)![1]!;
      expect(page.includes(`data-action="${action}"`) || panel.includes(`dataset.action = '${action}'`), action).toBe(true);
    }
  });

  it('let go of the region when the button is only there without one', () => {
    for (const { show, clears } of lessons) if (show === '[data-action=organize]') expect(clears).toBe(true);
  });

  it('go on one by one as the player does what they ask', () => {
    let desk = start();
    expect(lessonNow(desk, 0)).toBe(at('welcome'));
    expect(lessonNow(desk, 1)).toBe(at('look'));
    desk = { ...desk, looked: true };
    expect(lessonNow(desk, 1)).toBe(at('pick'));
    desk = { ...desk, selected: 'krasnodar', chosen: 4 };
    expect(lessonNow(desk, 1)).toBe(at('attack'));
    desk = march(desk, 'krasnodar', 'rostov');
    expect(lessonNow(desk, 1)).toBe(at('pincer'));
    desk = march(desk, 'stavropol', 'rostov');
    expect(lessonNow(desk, 1)).toBe(at('time'));
    desk = run(desk, 1);
    expect(lessonNow(desk, at('time'))).toBe(at('zoomIn'));
    // There is a battle to zoom in on as soon as time has passed.
    desk = give(desk, { type: 'fight', region: 'rostov' });
    expect(lessonNow(desk, at('zoomIn'))).toBe(at('battle.pick'));
    const unit = desk.campaign.hexBattle!.state.units.find(({ side }) => side === 'ussr')!;
    desk = { ...desk, screen: 'battle', pickedInBattle: unit.id };
    expect(lessonNow(desk, at('battle.pick'))).toBe(at('battle.act'));
    const { hexBattle } = desk.campaign;
    const moved = hexBattle!.state.units.map((one) => (one === unit ? { ...one, movesLeft: one.movesLeft - 1 } : one));
    desk = { ...desk, campaign: { ...desk.campaign, hexBattle: { ...hexBattle!, state: { ...hexBattle!.state, units: moved } } } };
    expect(lessonNow(desk, at('battle.act'))).toBe(at('battle.end'));
    desk = { ...desk, campaign: { ...desk.campaign, hexBattle: { ...hexBattle!, state: { ...hexBattle!.state, turn: 2 } } } };
    expect(lessonNow(desk, at('battle.end'))).toBe(at('battle.win'));
    desk = { ...desk, screen: 'campaign', campaign: { ...desk.campaign, hexBattle: null } };
    expect(lessonNow(desk, at('battle.win'))).toBe(at('production'));
    desk = { ...desk, board: 'production' };
    expect(lessonNow(desk, at('production'))).toBe(at('lines'));
    desk = { ...desk, board: null };
    expect(lessonNow(desk, at('lines'))).toBe(at('train'));
    desk = give(desk, { type: 'train', region: 'stalingrad', unitType: 'infantry' });
    expect(lessonNow(desk, at('train'))).toBe(at('take'));
    desk = { ...desk, campaign: { ...desk.campaign, owners: { ...desk.campaign.owners, rostov: 'ussr' } } };
    expect(lessonNow(desk, at('take'))).toBe(at('plan'));
    desk = give(desk, { type: 'organize' });
    expect(lessonNow(desk, at('plan'))).toBe(at('finish'));
    desk = { ...desk, campaign: { ...desk.campaign, winner: 'ussr' } };
    expect(lessonNow(desk, at('finish'))).toBe(at('over'));
  });

  it('do not hold up a player who runs ahead', () => {
    const desk = run(march(start(), 'krasnodar', 'rostov'), 4);
    expect(lessonNow(desk, 1)).toBe(at('zoomIn'));
    const taken = { ...desk, campaign: { ...desk.campaign, owners: { ...desk.campaign.owners, rostov: 'ussr' } } };
    expect(lessonNow(taken, 1)).toBe(at('production'));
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
