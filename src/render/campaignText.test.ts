import { expect, test } from 'vitest';
import { campaignRules } from '../../data/campaigns/campaignRules';
import { groundEffect, sharePercents } from './campaignText';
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
