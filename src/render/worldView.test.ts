import { describe, expect, it, vi } from 'vitest';
import { loadMap } from '../../data/map';
import type { ProvinceBattle } from '../core/campaign/types';
import { createCampaign, provinceDef } from '../core/campaign/world';
import { shapesOf } from '../screens/shapes';
import { worldOf } from '../screens/worlds';
import { drawPiece, numberIn, outlineOf } from './pieces';
import { standsOf, type Stand } from './stands';
import { battleAt, battleMarks, drawBattle, marksOn, type WorldScene } from './worldView';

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
    const written: { x: number; y: number }[] = [];
    const known: Record<string, unknown> = {
      globalAlpha: 1,
      ellipse: (x: number, y: number, wide: number, high: number) => painted.push([x - wide, y - high, x + wide, y + high]),
      roundRect: (x: number, y: number, width: number, height: number) => painted.push([x, y, x + width, y + height]),
      fillRect: (x: number, y: number, width: number, height: number) => painted.push([x, y, x + width, y + height]),
      fillText: (_: string, x: number, y: number) => written.push({ x, y }),
    };
    const ctx = new Proxy(known, { get: (all, key: string) => all[key] ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
    drawPiece(ctx, { x: 0, y: 0 }, { side: 'germany', model: 'infantry', text: '9', health: 1, order: 1, selected: false, pile: 9 }, 2);
    vi.unstubAllGlobals();
    const { x, y, width, height } = outlineOf({ x: 0, y: 0 }, 1);
    expect(painted.length).toBeGreaterThan(5);
    expect(painted.filter(([left, top, right, bottom]) => left! < x || top! < y || right! > x + width || bottom! > y + height)).toEqual([]);
    const number = numberIn(outlineOf({ x: 0, y: 0 }, 1));
    expect(written.map((at) => at.x > number.x && at.x < number.x + number.width && at.y > number.y && at.y < number.y + number.height)).toEqual([true]);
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

  it('never go away while the map comes closer, and never touch', () => {
    let before: string[] = [];
    for (let scale = 0.05; scale < 2.5; scale *= 1.02) {
      const now = battleMarks(sceneAt(scale));
      expect(before.filter((id) => !now.has(id)), `zoom ${scale}`).toEqual([]);
      before = [...now.keys()];
      const boxes = marksOn(sceneAt(scale));
      const least = Math.min(...boxes.flatMap((a, i) => boxes.slice(0, i).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
      expect(least, `zoom ${scale}`).toBeGreaterThan(boxes[0]!.width * 0.999);
    }
    expect(before.length).toBeGreaterThan(places.length / 2);
  });

  it.each([0.3, 0.6, 1, 2.5])('are drawn as large as the room that is kept for them, at zoom %d', (scale) => {
    const scene = sceneAt(scale);
    let radius = 0;
    const known: Record<string, unknown> = { lineWidth: 0, arc: (_x: number, _y: number, r: number) => (radius = r) };
    const ctx = new Proxy(known, { get: (all, key: string) => all[key] ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
    const [[id, at]] = [...battleMarks(scene)] as [[string, { x: number; y: number }]];
    drawBattle(ctx, scene, id, at);
    expect(radius * 2 + (known.lineWidth as number)).toBeCloseTo(marksOn(scene)[0]!.width);
  });

  it.each([0.5, 1, 2.5])('are the only ones that a tap finds, at zoom %d', (scale) => {
    const scene = sceneAt(scale);
    const shown = battleMarks(scene);
    for (const [id, at] of shown) expect(battleAt(scene, at)).toBe(id);
    // Where all the others would be if there was room for them
    const hidden = places.filter((id) => !shown.has(id));
    expect(hidden.length).toBeGreaterThan(0);
    for (const id of hidden) {
      const alone = { ...scene, balances: new Map([[id, 0.5]]) };
      const found = battleAt(scene, battleMarks(alone).get(id)!);
      expect(found === null || shown.has(found)).toBe(true);
    }
  });

  it('leave out those of others before that of the player, and never the picked one', () => {
    expect(battleMarks(sceneAt(0.1)).has(places[2]!)).toBe(true);
    expect(battleMarks(sceneAt(0.1, places[7]!)).has(places[7]!)).toBe(true);
    expect(battleMarks(sceneAt(0.1)).size).toBeLessThan(places.length / 3);
    expect(battleMarks(sceneAt(2.5)).size).toBeGreaterThan(places.length / 2);
  });
});
