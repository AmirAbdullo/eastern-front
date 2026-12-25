import { describe, expect, it } from 'vitest';
import { campaigns } from '../../data/campaigns';
import { t } from '../text';
import { named, pieces, plain } from './named';

const line = (side: string, enemy: string, region: string) =>
  t('campaignReport.won', { side: named(side), enemy: named(enemy), region: t(`region.${region}`), hp: 5, enemyHp: 6 });

describe('names with flags', () => {
  it('put the flag before the country, not before a city with the same name', () => {
    expect(pieces(line('usa', 'mexico', 'mexicocity')).filter(({ id }) => id).map(({ id, text }) => [id, text.split(/[ ,.]/)[0]]))
      .toEqual([['usa', 'United'], ['mexico', 'Mexico']]);
    expect(pieces(line('usa', 'mexico', 'mexicocity')).at(-1)!.text).toMatch(/^Mexico 6/);
  });

  it('show each flag once', () => {
    expect(pieces(`${named('ussr')}, ${named('ussr', 'nation')}, ${named('uk')}`).map(({ id }) => id)).toEqual(['ussr', undefined, 'uk']);
  });

  it('leave nothing behind in plain text', () => {
    expect(plain(t('campaignReport.war', { side: named('germany'), enemy: named('poland') }))).toBe('Germany declares war on Poland.');
    expect(pieces('No names here')).toEqual([{ text: 'No names here' }]);
    expect(pieces('')).toEqual([]);
  });

  it('exist for every side and for the country of every region', () => {
    for (const { scenario } of campaigns) {
      for (const side of scenario.sides) expect(plain(named(side))).not.toBe('');
      for (const { home, nation = home } of Object.values(scenario.regions)) expect(plain(named(nation, 'nation'))).not.toBe('');
    }
  });
});
