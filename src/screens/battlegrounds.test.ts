import { beforeAll, describe, expect, it } from 'vitest';
import { campaigns } from '../../data/campaigns';
import { battleground, loadBattlegrounds } from './battlegrounds';

const count = (region: string, from: string, terrain: string): number =>
  battleground(region, from)!.rows.flat().filter((id) => id === terrain).length;

describe('real ground for battles', () => {
  it('is made up as long as it has not been fetched', () => {
    expect(battleground('kiev', 'zhitomir')).toBeNull();
  });

  describe('once it is there', () => {
    beforeAll(loadBattlegrounds);

    it('exists for every attack that a campaign allows, with land for both sides', () => {
      const missing = campaigns.flatMap(({ scenario }) => Object.entries(scenario.provinces).flatMap(([province, { neighbors }]) =>
        Object.keys(neighbors).filter((from) => {
          const real = battleground(province, from);
          if (!real) return true;
          const land = (from: number, to: number) => real.rows.flatMap((row) => row.slice(from, to)).filter((id) => id !== 'sea').length;
          return land(0, 6) < 30 || land(13, 19) < 30;
        }).map((from) => `${scenario.id}: ${from} to ${province}`)));
      expect(missing).toEqual([]);
    });

    it('has the rivers, hills and coasts that are there', () => {
      expect(count('kiev', 'zhitomir', 'river')).toBeGreaterThan(9);
      expect(count('dnepropetrovsk', 'poltava', 'river')).toBeGreaterThan(9);
      expect(count('stalingrad', 'rostov', 'river')).toBeGreaterThan(9);
      expect(count('bern', 'stuttgart', 'hills')).toBeGreaterThan(50);
      expect(count('caen', 'southampton', 'sea')).toBeGreaterThan(10);
      expect(count('kursk', 'poltava', 'sea')).toBe(0);
    });

    it('lies as maps do: whoever comes from the west or the north is on the left', () => {
      expect(battleground('kiev', 'zhitomir')!.attackersLeft).toBe(true);
      expect(battleground('zhitomir', 'kiev')!.attackersLeft).toBe(false);
      expect(battleground('caen', 'southampton')!.attackersLeft).toBe(true);
      // Across the edge of the map
      expect(battleground('wake', 'midway')!.attackersLeft).toBe(false);
    });
  });
});
