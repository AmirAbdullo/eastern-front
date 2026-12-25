import { describe, expect, it, vi } from 'vitest';
import { loadMap } from '../../../data/map';
import { applyOrder } from '../../core/campaign/orders';
import { createCampaign } from '../../core/campaign/world';
import { shapesOf } from '../../screens/shapes';
import { worldOf } from '../../screens/worlds';
import { standsOf } from '../stands';
import type { WorldScene } from '../worldView';
import type { Bakery } from './bakery';
import type { FrameInfo } from './frame';

/** How often each of the two sheets, plans and marches, was wiped to be drawn anew. */
const wiped: number[] = [];
vi.mock('pixi.js', () => ({
  Container: class { addChild() {} },
  Graphics: class {
    readonly number = wiped.push(0) - 1;
    clear() { wiped[this.number]!++; }
    poly() { return this; }
    fill() { return this; }
    stroke() { return this; }
    moveTo() { return this; }
    lineTo() { return this; }
  },
}));
vi.mock('./pool', () => ({ createPool: () => ({ container: {}, begin() {}, take() {}, end() {} }) }));
vi.mock('../flags', () => ({ drawFlag: () => {} }));
vi.mock('../models/sprites', () => ({ spriteOf: () => null }));

const { createOrders } = await import('./orders');
await loadMap();
const world = worldOf('world1939');
const shapes = shapesOf('world1939');
const start = createCampaign(world, 1);
const marcher = start.units.find(({ side }) => side === 'germany')!;
/** Next to it, in the same country */
const to = Object.keys(world.scenario.provinces[marcher.province]!.neighbors).find((id) => start.holders[id] === 'germany')!;
const marching = applyOrder(start, world, 'germany', { type: 'move', unitIds: [marcher.id], to }).state;

const sceneOf = (state: typeof start, more: object = {}, part = 0) => ({
  // A new list each time, as in a campaign with reduced motion
  state, world, shapes, stands: [...standsOf(state, world, shapes, part)], player: 'germany', chosen: new Set(), selected: null, group: null, drawn: [], path: [],
  camera: { x: 0, y: 0, scale: 1 }, view: { width: 1440, height: 900 }, when: { day: 1, days: 0, running: false }, ...more,
}) as unknown as WorldScene;
const frame = { resolution: 1, still: false, passed: 16 } as unknown as FrameInfo;

describe('marches on the map', () => {
  it('cost a new picture only when something about them is new', () => {
    const orders = createOrders({ get: () => ({}) } as unknown as Bakery);
    const draws = (scene: WorldScene, info = frame) => orders.update(scene, info).drawing;
    draws(sceneOf(start));
    expect(draws(sceneOf(start))).toBe(false);
    expect(draws(sceneOf(marching))).toBe(true);
    const before = [...wiped];
    for (let i = 0; i < 5; i++) expect(draws(sceneOf(marching))).toBe(false);
    expect(wiped).toEqual(before);
    // Moving the map changes nothing on it, but coming closer makes arrows thinner.
    expect(draws(sceneOf(marching, { camera: { x: 50, y: 9, scale: 1 } }))).toBe(false);
    expect(draws(sceneOf(marching, { camera: { x: 0, y: 0, scale: 1.4 } }))).toBe(true);
    expect(draws(sceneOf(marching))).toBe(true);
    // Halfway through a tick they are a little farther.
    expect(draws(sceneOf(marching, {}, 0.5))).toBe(true);
    // The way under the cursor, and the empty map after the last arrow
    expect(draws(sceneOf(start))).toBe(true);
    expect(draws(sceneOf(start, { path: [marcher.province, to] }))).toBe(true);
    expect(draws(sceneOf(start, { path: [marcher.province, to] }))).toBe(false);
    expect(draws(sceneOf(start))).toBe(true);
    expect(draws(sceneOf(start))).toBe(false);
  });

  it('run on only while the clock does, and never for people who want no motion', () => {
    const orders = createOrders({ get: () => ({}) } as unknown as Bakery);
    const running = { when: { day: 1, days: 0, running: true } };
    orders.update(sceneOf(marching), frame);
    expect(orders.update(sceneOf(marching, running), frame).drawing).toBe(true);
    expect(orders.update(sceneOf(marching), frame).drawing).toBe(false);
    const still = { ...frame, still: true };
    orders.update(sceneOf(marching, running), still);
    expect(orders.update(sceneOf(marching, running), still).drawing).toBe(false);
  });
});
