import { beforeAll, describe, expect, it } from 'vitest';
import { campaigns } from '../../data/campaigns';
import { provinceFacts, provinceWays, type ProvinceTerrain, type Way } from '../../data/map/provinces';
import { battleground, loadBattlegrounds } from './battlegrounds';

const count = (province: string, from: string, terrain: string): number =>
  battleground(province, from)!.rows.flat().filter((id) => id === terrain).length;

/** What there has to be plenty of on the way into a province, for its kind of ground. */
const cover: Partial<Readonly<Record<ProvinceTerrain, string>>> = { mountains: 'hills', hills: 'hills', forest: 'forest', marsh: 'forest' };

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

    it('is like the province: hills in the mountains, and woods in forests and marshes', () => {
      const wrong = Object.entries(provinceWays).flatMap(([province, ways]) => {
        const wanted = cover[provinceFacts[province]!.terrain];
        if (!wanted) return [];
        return ways.filter(({ to }) => {
          const land = battleground(province, to)!.rows.flat().filter((id) => id !== 'sea').length;
          return count(province, to, wanted) < land * 0.15;
        }).map(({ to }) => `${to} to ${province}`);
      });
      expect(wrong).toEqual([]);
    });

    it('has houses where a big city is', () => {
      for (const [province, ways] of Object.entries(provinceWays)) {
        if (provinceFacts[province]!.terrain !== 'city') continue;
        for (const { to } of ways) expect(count(province, to, 'city'), `${to} to ${province}`).toBeGreaterThan(0);
      }
    });

    it('has water on it for attacks across a river or the sea, unless the town is too far from it for any map', () => {
      const over = (isIn: (way: Way) => boolean) => Object.entries(provinceWays).flatMap(([province, ways]) => ways.filter(isIn).map(({ to }) => [province, to] as const));
      const crossings = over(({ river }) => river);
      const wet = crossings.filter(([province, from]) => count(province, from, 'river') + count(province, from, 'sea') > 0);
      expect(wet.length / crossings.length).toBeGreaterThan(0.97);
      const landings = over(({ sea }) => sea);
      const coastal = landings.filter(([province, from]) => count(province, from, 'sea') >= 5);
      expect(coastal.length / landings.length).toBeGreaterThan(0.99);
      // The Danube, the Yangtze, the Yellow River, the Dnieper and the Volga
      for (const [from, to] of [['Pleven', 'bucharest'], ['nanking', 'Hofei'], ['Loyang', 'Tsiaotso'], ['dnepropetrovsk', 'melitopol'], ['stalingrad-1', 'stalingrad']] as const) {
        const [one, other] = [from, to].map((name) => Object.keys(provinceFacts).find((id) => id === name || provinceFacts[id]!.name === name)!) as [string, string];
        expect(provinceWays[other]!.find((way) => way.to === one)?.river, `${from} to ${to}`).toBe(true);
        expect(count(other, one, 'river'), `${from} to ${to}`).toBeGreaterThan(6);
      }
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
