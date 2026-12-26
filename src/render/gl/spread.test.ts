import { describe, expect, it } from 'vitest';
import type { Point } from '../../core/hex';
import { besides, bestSpot, coverOf, fieldsOver, finish, isApart, mostHidden, placesFor, stayOrGo, stillFits, worthUnder, type Room, type Spot } from './spread';

const STEP = 100;
/** Land from 0 to `right` and `bottom`, apart from where `water` says so. */
function landOf(right: number, bottom: number, water: (at: Point) => boolean = () => false): Room {
  const has = (at: Point): boolean => at.x >= 0 && at.y >= 0 && at.x < right && at.y < bottom && !water(at);
  const points: Point[] = [];
  for (let y = STEP / 2; y < bottom; y += STEP) for (let x = STEP / 2; x < right; x += STEP) if (has({ x, y })) points.push({ x, y });
  return { points, step: STEP, has };
}

/** The best place in each field that is not next to another one. */
function spreadOver(land: Room, width: number, height: number): Point[] {
  const found: Point[] = [];
  for (const { spots: [best] } of finish(fieldsOver(land, width, height))) if (best && found.every((other) => isApart(other, best, width))) found.push(best);
  return found;
}

describe('a name that is repeated over a very large country', () => {
  it('comes once in each field, and lies on the land from end to end', () => {
    const land = landOf(7600, 2600);
    const spots = spreadOver(land, 700, 70);
    expect(spots).toHaveLength(18);
    for (const { x, y } of spots) for (const side of [-1, 1]) expect(land.has({ x: x + side * 350, y: y + side * 35 })).toBe(true);
  });

  it('keeps away from a sea in the middle of it', () => {
    const sea = ({ x }: Point): boolean => x > 800 && x < 1000;
    for (const { x } of spreadOver(landOf(3800, 1300, sea), 700, 70)) expect(x + 350 <= 800 || x - 350 >= 1000).toBe(true);
  });

  it('is left out where there is too little land, and where it does not fit', () => {
    expect(spreadOver(landOf(500, 500), 100, 50)).toEqual([]);
    expect(spreadOver(landOf(900, 1300), 1000, 70)).toEqual([]);
    expect(spreadOver(landOf(0, 0), 100, 50)).toEqual([]);
  });

  it('never stands next to itself', () => {
    // The land is on both sides of the line between two fields, so both would put their names close to it.
    for (const width of [255, 700]) {
      const spots = spreadOver(landOf(3800, 1300, ({ x }) => x < 800 || x > 1800), width, 70);
      expect(spots.length).toBeGreaterThan(0);
      for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) expect(Math.abs(a.x - b.x) > Math.max(width * 1.3, 650) || Math.abs(a.y - b.y) > 475).toBe(true);
    }
  });
});

describe('the name of a country', () => {
  const widths = [0.7, 0.6, 0.7, 0.8, 0.7];
  const land = landOf(4000, 1600);
  const spots = finish(placesFor(land, widths));
  const [best] = spots as [Spot];
  /** An army on the second letter of a place. */
  const armyOn = ({ letters }: Spot) => coverOf([{ ...letters[1]!, weight: 1 }], 200);

  it('knows many places, the best one first, all on the land', () => {
    expect(spots.length).toBeGreaterThan(20);
    expect(best.worth).toBe(1);
    for (const { worth, letters } of spots) {
      expect(worth).toBeLessThanOrEqual(1);
      expect(letters).toHaveLength(widths.length);
      for (const { x, y, width, height } of letters) expect(land.has({ x: x + width / 2, y: y + height / 2 })).toBe(true);
    }
  });

  it('has none where there is no land', () => {
    expect(finish(placesFor(landOf(0, 0), widths))).toEqual([]);
  });

  it('goes where no army stands on its letters', () => {
    const cover = armyOn(best);
    expect(mostHidden(cover, best)).toBeCloseTo(1);
    const other = bestSpot(spots, null, 1, (spot) => worthUnder(cover, spot))!;
    expect(other).not.toBe(best);
    expect(mostHidden(cover, other)).toBeLessThan(0.2);
  });

  it('stays where it is until another place is much better', () => {
    const [here, there] = [{ worth: 0.5 }, { worth: 0.8 }];
    const worth = (spot: { worth: number }) => spot.worth;
    expect(bestSpot([here, there], here, 2, worth)).toBe(here);
    expect(bestSpot([here, there], here, 1.2, worth)).toBe(there);
    expect(bestSpot([here, there], null, 2, worth)).toBe(there);
  });

  it('stays when a border moves a little, and not when its land is gone', () => {
    const place = stillFits(landOf(3900, 1600), best, best, widths);
    expect(place).toMatchObject({ at: best.at, size: best.size });
    expect(stillFits(landOf(1200, 1600), best, best, widths)).toBeNull();
  });

  it('can step aside a little with all its letters', () => {
    const steps = besides(best);
    expect(steps).toHaveLength(48);
    for (const { at, letters } of steps) {
      expect(letters[0]!.x - best.letters[0]!.x).toBeCloseTo(at.x - best.at.x);
      expect(letters[0]!.y - best.letters[0]!.y).toBeCloseTo(at.y - best.at.y);
    }
  });
});

describe('what lies on a letter', () => {
  const box = { x: 0, y: 0, width: 100, height: 100 };

  it('counts once for each thing, however many squares that covers', () => {
    expect(coverOf([{ x: 0, y: 0, width: 50, height: 100, weight: 1 }], 10)(box)).toBeCloseTo(0.5);
    expect(coverOf([{ x: 0, y: 0, width: 50, height: 100, weight: 0.4 }], 1000)(box)).toBeCloseTo(0.2);
    expect(coverOf([{ x: 200, y: 0, width: 50, height: 100, weight: 1 }], 1000)(box)).toBe(0);
  });
});

describe('a name that waits', () => {
  /** Which places are free. */
  let free: string[] = [];
  let isAstray = false;
  const around = {
    state: (place: string) => (isAstray ? 'astray' as const : free.includes(place) ? 'free' as const : 'covered' as const),
    find: (first: string | null) => (first !== null && free.includes(first) ? first : free[0] ?? null),
  };
  const above = { place: 'above', since: null, next: null };

  it('stays while something passes, and then goes to the next place', () => {
    [free, isAstray] = [['below'], false];
    const covered = stayOrGo(above, around, 1000, false);
    expect(covered).toMatchObject({ place: 'above', since: 1000 });
    expect(stayOrGo(covered, around, 1400, false).place).toBe('above');
    expect(stayOrGo(covered, around, 1500, false)).toMatchObject({ place: 'below', since: null });
    free = ['above'];
    expect(stayOrGo(covered, around, 1400, false)).toMatchObject({ place: 'above', since: null });
  });

  it('comes back when the same place has been free all the time', () => {
    [free, isAstray] = [['above'], false];
    const waiting = stayOrGo({ place: null, since: null, next: null }, around, 1000, false);
    expect(waiting).toEqual({ place: null, since: 1000, next: 'above' });
    expect(stayOrGo(waiting, around, 2400, false).place).toBeNull();
    expect(stayOrGo(waiting, around, 2500, false).place).toBe('above');
    free = ['below'];
    expect(stayOrGo(waiting, around, 2500, false)).toEqual({ place: null, since: 2500, next: 'below' });
  });

  it('does all of that at once when the map moves', () => {
    [free, isAstray] = [['below'], false];
    expect(stayOrGo(above, around, 1000, true).place).toBe('below');
    expect(stayOrGo(undefined, around, 1000, true).place).toBe('below');
  });
});
