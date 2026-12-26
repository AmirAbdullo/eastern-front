import { describe, expect, it, vi } from 'vitest';
import { loadMap } from '../../data/map';
import type { ProvinceBattle } from '../core/campaign/types';
import { createCampaign, provinceDef } from '../core/campaign/world';
import { shapesOf } from '../screens/shapes';
import { worldOf } from '../screens/worlds';
import data from '../../data/graphics.json';
import { centerOn, FLAT, toMap, toScreen, type Rect } from './camera';
import { drawCounter, numberIn, outlineOf, plateIn } from './pieces';
import { gather, standsOf, type Counter, type Stand } from './stands';
import { battleAt, battleMarks, counterAt, countersOn, drawBattle, keepSeen, marksOn, placedMarks, type WorldScene } from './worldView';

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
    let down = 0;
    const before: number[] = [];
    const shadow = { addColorStop: () => {} };
    const box = (x: number, y: number, width: number, height: number) => {
      // Shadows are soft, and may lie under something else.
      if (known.fillStyle !== shadow) painted.push([x, y + down, x + width, y + height + down]);
    };
    const known: Record<string, unknown> = {
      globalAlpha: 1,
      save: () => before.push(down),
      restore: () => (down = before.pop()!),
      translate: (_: number, y: number) => (down += y),
      createRadialGradient: () => shadow,
      createLinearGradient: () => ({ addColorStop: () => {} }),
      ellipse: (x: number, y: number, wide: number, high: number) => box(x - wide, y - high, 2 * wide, 2 * high),
      roundRect: box,
      fillRect: box,
      fillText: (_: string, x: number, y: number) => written.push({ x, y: y + down }),
    };
    const ctx = new Proxy(known, { get: (all, key: string) => all[key] ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
    drawCounter(ctx, { side: 'germany', model: 'infantry', text: '9', health: 1, order: 1, selected: false, pile: 9 }, 2);
    vi.unstubAllGlobals();
    const { x, y, width, height } = outlineOf({ x: 0, y: 0 }, 1);
    expect(painted.length).toBeGreaterThan(5);
    expect(painted.filter(([left, top, right, bottom]) => left! < x || top! < y || right! > x + width || bottom! > y + height)).toEqual([]);
    const number = numberIn(outlineOf({ x: 0, y: 0 }, 1));
    expect(written.map((at) => at.x > number.x && at.x < number.x + number.width && at.y > number.y && at.y < number.y + number.height)).toEqual([true]);
  });
});

describe('a click on a counter', () => {
  const [one, other] = standsOf(state, world, shapes).filter(({ atSea }) => !atSea) as [Stand, Stand];
  const box = (x: number, y: number) => ({ x, y, width: 10, height: 10 });

  it('finds the sign that is seen, then the models in front, and then what is close by', () => {
    const stands = [{ ...one }, { ...other }];
    const [back, front] = stands.map((stand): Counter => ({ ...stand, parts: [stand] })) as [Counter, Counter];
    keepSeen(stands, 2, [{ counter: back, at: back.at, parts: () => [box(0, 0), box(0, 20)] }, { counter: front, at: front.at, parts: () => [box(40, 0), box(0, 5), box(5, 20)] }]);
    const at = (x: number, y: number, scale = 2) => counterAt(stands, { x, y }, { ...FLAT, scale, x: 0, y: 0 }, null);
    // The sign of the one at the back is above the models of the other one.
    expect(at(5, 7)).toBe(back);
    expect(at(5, 13)).toBe(front);
    expect(at(7, 25)).toBe(front);
    expect(at(2, 25)).toBe(back);
    // Right at the edge of the front one there is still the back one.
    expect(at(4.5, 25)).toBe(back);
    expect(at(50.8, 5)).toBe(front);
    expect(at(80, 80)).toBeNull();
    // At another zoom than the one that was drawn, the rooms of the counters count.
    const [counter] = gather(stands, 1);
    expect(at(counter!.at.x, counter!.at.y, 1)).not.toBeNull();
  });

  it('is found where it is seen when the world is bent', () => {
    const { globe } = data;
    const bounds: Rect = { x: 0, y: 0, width: 16_200, height: 7383, cover: true, most: 5, globe };
    const view = { width: 1920, height: 1080 };
    const camera = centerOn({ x: 8100, y: 3690 }, 0.15, bounds, view);
    expect(camera.bend).toBeGreaterThan(0);
    for (const at of [{ x: 8100, y: 3690 }, { x: 2300, y: 1200 }, { x: 14_300, y: 6000 }]) {
      const stands = [{ ...one, at }];
      const [counter] = stands.map((stand): Counter => ({ ...stand, parts: [stand] })) as [Counter];
      // 24 pixels wide and 16 high, and always as large as that on the screen
      keepSeen(stands, 0.15, [{ counter, at, parts: () => [{ x: at.x - 80, y: at.y - 160 / 3, width: 160, height: 320 / 3 }] }]);
      const middle = toScreen(camera, at);
      const found = (dx: number, dy: number) => counterAt(stands, toMap(camera, { x: middle.x + dx, y: middle.y + dy }), camera, null) === counter;
      for (const [dx, dy] of [[0, 0], [13, 0], [-13, 0], [0, 9], [0, -9], [13, 9], [-13, -9]] as const) expect(found(dx, dy)).toBe(true);
      // A dot is found as well, but not from this far.
      for (const [dx, dy] of [[30, 0], [-30, 0], [0, 30], [0, -30]] as const) expect(found(dx, dy)).toBe(false);
    }
  });

  it('finds dots from far away, the own ones first', () => {
    const stands = [{ ...one, side: 'ussr', at: { x: 0, y: 0 } }, { ...other, side: 'germany', at: { x: 60, y: 0 } }];
    const at = (x: number, player: string | null) => counterAt(stands, { x, y: 0 }, { ...FLAT, scale: 0.1, x: 0, y: 0 }, player)?.side ?? null;
    expect(at(10, null)).toBe('ussr');
    expect(at(10, 'germany')).toBe('germany');
    expect(at(300, null)).toBeNull();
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
    state: { ...state, battles }, world, shapes, stands, player: 'germany', selected, chosen: new Set(), hungry: new Set(), balances: new Map(places.map((id) => [id, 0.5])), camera: { ...FLAT, x: 0, y: 0, scale },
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

  it.each([0.18, 0.3, 0.42, 0.5, 0.6])('leave the numbers of armies free, at zoom %d', (scale) => {
    // An army of the defender in the middle of each province as well
    const home = places.map((province, i): Stand => ({ ...some, key: `home ${i}`, province, next: null, fighting: false, at: shapes.provinces.get(province)!.center }));
    const scene = { ...sceneAt(scale), stands: [...stands, ...home] };
    const plates = countersOn(scene).map(plateIn);
    const covered = (marks: Iterable<{ x: number; y: number }>) => [...marks].filter(({ x, y }) => plates.some((plate) => {
      const [right, down] = [Math.max(plate.x - x, 0, x - plate.x - plate.width), Math.max(plate.y - y, 0, y - plate.y - plate.height)];
      return Math.hypot(right, down) < (marksOn(scene)[0]!.width / 2) * 0.99;
    })).length;
    const [before, now] = [battleMarks(scene), placedMarks(scene)];
    expect(covered(before.values())).toBeGreaterThan(0);
    // Where armies stand close together, there may be no room at all.
    expect(covered(now.values())).toBeLessThanOrEqual(covered(before.values()) / 4);
    expect([...now.keys()]).toEqual([...before.keys()]);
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
    // Where it is seen, which may be beside the plate of an army
    for (const [id, at] of placedMarks(scene)) expect(battleAt(scene, at)).toBe(id);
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
