import { describe, expect, it, vi } from 'vitest';
import { loadMap } from '../../data/map';
import { createCampaign } from '../core/campaign/world';
import { shapesOf } from '../screens/shapes';
import { worldOf } from '../screens/worlds';
import { badgesOf } from './badges';
import { FLAT, type Rect } from './camera';
import { buildAt, partsOf } from './formations';
import { sharedArea } from './layer';
import { gather, standsOf } from './stands';
import { battlesOn, marksOn, type WorldScene } from './worldView';

vi.mock('./models/sprites', () => ({ spriteOf: () => null }));
vi.mock('./flags', () => ({ drawFlag: () => {} }));

const world = worldOf('world1939');
await loadMap();
const shapes = shapesOf('world1939');
const state = createCampaign(world, 1);
const stands = standsOf(state, world, shapes);
/** Every third army gets no supply. */
const hungry = new Set(stands.filter((_, i) => i % 3 === 0).map(({ key }) => key));
const sceneAt = (scale: number) => ({
  state, world, shapes, stands, player: 'germany', selected: null, chosen: new Set(), hungry, balances: new Map(), camera: { ...FLAT, x: 0, y: 0, scale },
}) as unknown as WorldScene;

describe('the small signs over armies', () => {
  it.each([0.5, 0.8, 1.2, 2, 3, 5])('are whole and cover no number, at zoom %d', (scale) => {
    const scene = sceneAt(scale);
    const badges = badgesOf(scene, battlesOn(scene), false);
    expect(new Set(badges.map(({ kind }) => kind))).toEqual(new Set(['wings', 'hunger']));
    const build = buildAt(scale, false);
    const sign = partsOf(1, build)[0]!;
    const plates = gather(stands, scale).map(({ at }): Rect => ({
      x: at.x + sign.x * build.size, y: at.y + sign.y * build.size, width: sign.width * build.size, height: sign.height * build.size,
    }));
    const cut = badges.filter(({ room }, i) => {
      const others: Rect[] = [...plates, ...badges.slice(0, i).map((other) => other.room)];
      return others.some((other) => sharedArea(room, other) > room.width * room.height * 0.1);
    });
    // Where many armies stand close together, there may be no room at all.
    expect(cut.length).toBeLessThanOrEqual(badges.length * 0.03);
  });

  it('keep their room free of names', () => {
    const scene = sceneAt(1);
    const rooms = badgesOf(scene, battlesOn(scene), true).map(({ room }) => room);
    expect(rooms.length).toBeGreaterThan(0);
    expect(marksOn(scene)).toEqual(expect.arrayContaining(rooms));
  });

  it('are left out over the small models from far away', () => {
    expect(badgesOf(sceneAt(0.3), [], true)).toEqual([]);
  });
});
