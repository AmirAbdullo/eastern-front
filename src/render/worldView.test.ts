import { describe, expect, it, vi } from 'vitest';
import { loadMap } from '../../data/map';
import type { ProvinceBattle } from '../core/campaign/types';
import { createCampaign, provinceDef } from '../core/campaign/world';
import { shapesOf } from '../screens/shapes';
import { worldOf } from '../screens/worlds';
import { drawPiece, outlineOf } from './pieces';
import { standsOf, type Stand } from './stands';
import { battleMarks, type WorldScene } from './worldView';

vi.mock('./models/sprites', () => ({ spriteOf: () => null }));
vi.mock('./flags', () => ({ drawFlag: () => {} }));

const world = worldOf('world1939');
await loadMap();
const shapes = shapesOf('world1939');
const state = createCampaign(world, 1);

describe('the outline of a counter', () => {
  it('has room for its base, its plate and both of its bars', () => {
    vi.stubGlobal('Path2D', class {});
    const painted: number[][] = [];
    const known: Record<string, unknown> = {
      globalAlpha: 1,
      ellipse: (x: number, y: number, wide: number, high: number) => painted.push([x - wide, y - high, x + wide, y + high]),
      roundRect: (x: number, y: number, width: number, height: number) => painted.push([x, y, x + width, y + height]),
      fillRect: (x: number, y: number, width: number, height: number) => painted.push([x, y, x + width, y + height]),
    };
    const ctx = new Proxy(known, { get: (all, key: string) => all[key] ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
    drawPiece(ctx, { x: 0, y: 0 }, { side: 'germany', model: 'infantry', text: '9', health: 1, order: 1, selected: false, pile: 9 }, 2);
    vi.unstubAllGlobals();
    const { x, y, width, height } = outlineOf({ x: 0, y: 0 }, 1);
    expect(painted.length).toBeGreaterThan(5);
    expect(painted.filter(([left, top, right, bottom]) => left! < x || top! < y || right! > x + width || bottom! > y + height)).toEqual([]);
  });
});

describe('the marks of battles', () => {
  /** Battles all over a country, each with an army that attacks. The third one is the player's. */
  const places = [...shapes.provinces].filter(([, { region }]) => state.owners[region] === 'poland').map(([id]) => id);
  const battles = Object.fromEntries(places.map((id, i): [string, ProvinceBattle] => [id, {
    since: i, attacker: i === 2 ? 'germany' : 'ussr', defender: 'poland', attackerLoss: 0, defenderLoss: 0,
  }]));
  const [some] = standsOf(state, world, shapes) as [Stand];
  const stands = places.map((next, i): Stand => {
    const province = Object.keys(provinceDef(world, next).neighbors)[0]!;
    return { ...some, key: `${i}`, province, next, fighting: true, at: shapes.provinces.get(province)!.center, units: Array.from({ length: 1 + (i * 7) % 11 }, () => some.units[0]!) };
  });
  const sceneAt = (scale: number, selected: string | null = null) => ({
    state: { ...state, battles }, world, shapes, stands, player: 'germany', selected, chosen: new Set(), balances: new Map(places.map((id) => [id, 0.5])), camera: { x: 0, y: 0, scale },
  }) as unknown as WorldScene;

  it.each([0.1, 0.2, 0.4, 0.6, 1])('do not cover each other at zoom %d', (scale) => {
    const marks = [...battleMarks(sceneAt(scale)).values()];
    const least = Math.min(...marks.flatMap((a, i) => marks.slice(0, i).map((b) => Math.hypot(a.x - b.x, a.y - b.y) * scale)));
    expect(marks.length).toBeGreaterThan(0);
    expect(least).toBeGreaterThan(14);
  });

  it('leave out those of others before that of the player, and never the picked one', () => {
    expect(battleMarks(sceneAt(0.1)).has(places[2]!)).toBe(true);
    expect(battleMarks(sceneAt(0.1, places[7]!)).has(places[7]!)).toBe(true);
    expect(battleMarks(sceneAt(0.1)).size).toBeLessThan(places.length / 3);
    expect(battleMarks(sceneAt(2.5)).size).toBeGreaterThan(places.length / 2);
  });
});
