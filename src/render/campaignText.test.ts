import { describe, expect, it, test } from 'vitest';
import { barbarossa } from '../../data/campaigns/barbarossa';
import { campaignRules } from '../../data/campaigns/campaignRules';
import type { World } from '../core/campaign/types';
import { createCampaign, provincesOf, ticksPerDay } from '../core/campaign/world';
import { loadMap } from '../../data/map';
import { worldOf } from '../screens/worlds';
import { comingUnits, countFront, countryAt, groundEffect, sharePercents, splitText, victoryText } from './campaignText';
import { iconNames } from './icons';

test('the shares of a state are whole percents that add up to 100', () => {
  expect(sharePercents([['germany', 1]])).toEqual([['germany', 100]]);
  expect(sharePercents([['germany', 1 / 3], ['ussr', 1 / 3], ['finland', 1 / 3]])).toEqual([['germany', 34], ['ussr', 33], ['finland', 33]]);
  expect(sharePercents([['germany', 5 / 8], ['ussr', 3 / 8]])).toEqual([['germany', 62], ['ussr', 38]]);
});

test('whoever holds anything of a state has at least one percent of it', () => {
  expect(sharePercents([['germany', 0.997], ['ussr', 0.003]])).toEqual([['germany', 99], ['ussr', 1]]);
});

test('open ground changes nothing, and forests slow down and protect', () => {
  expect(groundEffect(campaignRules, 'plains')).toEqual({ march: 0, defense: 0 });
  const { march, defense } = groundEffect(campaignRules, 'forest');
  expect(march).toBeLessThan(0);
  expect(defense).toBeGreaterThan(0);
});

test('every kind of ground has its picture', () => {
  expect(Object.keys(campaignRules.ground).filter((terrain) => !iconNames.some((name) => name === terrain))).toEqual([]);
});

const world: World = { scenario: barbarossa, rules: campaignRules };
const start = createCampaign(world, 1);
const provinces = provincesOf(world, 'smolensk');
const [taken] = provinces.filter((id) => id !== 'smolensk') as [string];
/** Germany holds one province of a state that still belongs to the USSR. */
const split = { owners: start.owners, holders: { ...start.holders, [taken]: 'germany' } };

describe('how a campaign was won', async () => {
  await loadMap();
  const whole = worldOf('world1936');
  const first = createCampaign(whole, 1);
  const heldBy = (holders: Readonly<Record<string, string>>): typeof first =>
    ({ ...first, winner: 'uk', factions: { ...first.factions, uk: 'allies' }, holders: { ...first.holders, ...holders } });

  it('says that cities were taken only when all of them were', () => {
    expect(victoryText(heldBy({ berlin: 'uk', rome: 'uk', tokyo: 'uk' }), whole)).toBe('Allies took Berlin, Rome and Tokyo on 1 January 1936.');
  });

  it('does not say so of a country that has only changed its government', () => {
    const free = heldBy({ rome: 'uk', tokyo: 'uk' });
    const changed = { ...free, politics: { ...free.politics, germany: { ...free.politics.germany!, rule: 'democratic' as const, since: 0 } } };
    expect(victoryText(changed, whole)).toMatch(/^Allies reached the goal on .* no enemy any more\.$/);
  });

  it('still says it of a front without governments', () => {
    const won = { ...start, winner: 'germany', holders: { ...start.holders, moscow: 'germany' } };
    expect(victoryText(won, world)).toBe('Germany took Moscow on 22 June 1941.');
  });
});

describe('the country that a look is about', () => {
  it('is the owner of the state from far away, and the holder of the province close up', () => {
    expect(countryAt(split, world, taken, true)).toBe('ussr');
    expect(countryAt(split, world, taken, false)).toBe('germany');
  });
});

describe('a state in words', () => {
  it('says whose it is and who holds how much once it is split', () => {
    const [text] = splitText(split, world, taken);
    expect(text).toContain('belongs to USSR');
    expect(text).toMatch(/USSR \d+% and Germany \d+%/);
  });

  it('says nothing about a state that is whole', () => {
    expect(splitText(start, world, 'smolensk')).toEqual([]);
  });
});

describe('counts', () => {
  it('have a singular', () => {
    expect(countFront(1)).toBe('1 province of front');
    expect(countFront(4)).toBe('4 provinces of front');
  });

  it('put units in training that are ready on the same day into one line', () => {
    const order = (unitType: string, days: number) => ({ side: 'ussr', region: 'smolensk', unitType, ready: start.tick + days * ticksPerDay(world) });
    const orders = [order('infantry', 24), order('infantry', 24), order('tank', 24), order('infantry', 30), order('infantry', 24)];
    expect(comingUnits(orders, start, world).map((line) => line.replace(/\s/g, ' '))).toEqual([
      '3 × Infantry ready in 24 days.', 'Tank ready in 24 days.', 'Infantry ready in 30 days.',
    ]);
  });
});
