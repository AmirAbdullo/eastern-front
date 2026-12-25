import { describe, expect, it } from 'vitest';
import { createCampaign } from '../core/campaign/world';
import { loadMap } from '../../data/map';
import { shapesOf } from '../screens/shapes';
import { worldOf } from '../screens/worlds';
import { createMover } from './mover';
import { standsOf } from './stands';

const world = worldOf('world1939');
await loadMap();
const shapes = shapesOf('world1939');
const [first] = standsOf(createCampaign(world, 1), world, shapes);
const at = (x: number, y: number, heading: number | null = null) => ({ ...first!, at: { x, y }, heading });

describe('mover', () => {
  it('puts what it has never seen where it belongs', () => {
    const { stands, settled } = createMover().update([at(100, 100)], shapes, 0);
    expect(stands[0]!.at).toEqual({ x: 100, y: 100 });
    expect(settled).toBe(true);
  });

  it('glides from one place to the next without a jump, and arrives', () => {
    const mover = createMover();
    mover.update([at(100, 100)], shapes, 0);
    let [before, longest, steps] = [100, 0, 0];
    let settled = false;
    for (let now = 16; !settled && now < 5000; now += 16) {
      const result = mover.update([at(200, 100, 0)], shapes, now);
      ({ settled } = result);
      const { x } = result.stands[0]!.at;
      longest = Math.max(longest, x - before);
      if (result.stands[0]!.step > 0) steps++;
      before = x;
    }
    expect(longest).toBeLessThan(15);
    expect(before).toBe(200);
    expect(steps).toBeGreaterThan(10);
  });

  it('turns the shorter way around', () => {
    const mover = createMover();
    mover.update([at(100, 100, 170)], shapes, 0);
    const { heading } = mover.update([at(100, 100, -170)], shapes, 16).stands[0]!;
    expect(heading).toBeGreaterThan(170);
    expect(heading).toBeLessThan(190);
  });

  it('keeps looking where it went, and does not fly across the map', () => {
    const mover = createMover();
    mover.update([at(100, 100, 90)], shapes, 0);
    expect(mover.update([at(100, 100)], shapes, 16).stands[0]!.heading).toBe(90);
    expect(mover.update([at(3000, 100)], shapes, 32).stands[0]!.at.x).toBe(3000);
  });

  it('has everything in its place after a reset', () => {
    const mover = createMover();
    mover.update([at(100, 100)], shapes, 0);
    mover.reset();
    expect(mover.update([at(180, 100)], shapes, 16)).toMatchObject({ settled: true, stands: [{ at: { x: 180, y: 100 } }] });
  });
});
