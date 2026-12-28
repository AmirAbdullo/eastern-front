import { describe, expect, it } from 'vitest';
import text from '../../data/textEnglish.json';
import source from '../core/campaign/deals.ts?raw';
import { worldOf } from '../screens/worlds';
import type { Deal } from '../core/campaign/types';
import { dealTitle, termsOf } from './dealText';

const deals: Deal[] = [
  { type: 'exchange', give: 10, get: 5 }, { type: 'trade', give: { steel: 3 }, get: { oil: 2 } }, { type: 'armistice', men: 8 },
  { type: 'peace', terms: 'lines' }, { type: 'peace', terms: 'before' },
  { type: 'request', what: 'aid' }, { type: 'request', what: 'front' },
];
const world = worldOf('world1941')!;

describe('the words for deals', () => {
  it('give every reason for whoever is asked and for whoever asks', () => {
    // Every `id: 'reason'` of the rules, also those that are picked from two
    const ids = [...source.matchAll(/\{ id: (.+?), weight/g)].flatMap(([, part]) => [...part!.matchAll(/(?<!=== )'([a-zA-Z]+)'/g)].map(([, id]) => id!));
    expect(new Set(ids).size).toBeGreaterThan(20);
    for (const id of [...ids, 'yes', 'no']) for (const topic of ['deal', 'offer']) expect(text).toHaveProperty([`reason.${topic}.${id}`]);
  });

  it('name each deal, and what it brings and costs both sides', () => {
    for (const deal of deals) {
      expect(dealTitle(deal)).not.toBe('');
      const [asks, answers] = [termsOf(world, deal, true, 'ussr'), termsOf(world, deal, false, 'germany')];
      expect(asks.gains.length + asks.costs.length).toBeGreaterThan(0);
      expect(answers.gains.length + answers.costs.length).toBeGreaterThan(0);
    }
    // What one of them gives, the other one gets.
    expect(termsOf(world, deals[1]!, true, 'ussr').costs[0]).toContain('3 Steel');
    expect(termsOf(world, deals[1]!, false, 'germany').gains[0]).toContain('3 Steel');
  });

  it('name the land a peace is about, and only count the rest', () => {
    const { gains, costs } = termsOf(world, deals[3]!, true, 'ussr', { gains: ['minsk'], losses: ['berlin', 'hamburg', 'munich', 'cologne', 'prague', 'paris', 'lyon', 'kiev'] });
    expect(gains.some((line) => line.includes('Minsk'))).toBe(true);
    expect(costs[0]).toMatch(/Berlin.* and 2 more/);
  });
});
