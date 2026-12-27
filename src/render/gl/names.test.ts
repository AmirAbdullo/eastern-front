import { describe, expect, it, vi } from 'vitest';
import { loadMap } from '../../../data/map';
import { createCampaign } from '../../core/campaign/world';
import { shapesOf } from '../../screens/shapes';
import { worldOf } from '../../screens/worlds';
import type { Point } from '../../core/hex';
import data from '../../../data/graphics.json';
import { centerOn, FLAT, toScreen, type Rect } from '../camera';
import { meet } from '../layer';
import { cityAt, goalCities } from '../overview';
import { outlineOf } from '../pieces';
import { standsOf, type Stand } from '../stands';
import { pieceSize, type WorldScene } from '../worldView';
import type { Bakery } from './bakery';
import type { FrameInfo } from './frame';
import type { CountryName, MapLabel } from './labels';
import type { Spot } from './spread';

/** What was put on the map in the last frame: the names of pictures, and where. */
let written: ({ key: string } & Point)[] = [];
/** The names of countries on the map. */
let countries: CountryName[] = [];
/** The names of seas and of lands outside the war, and everything that was ever drawn for a country or a sea. */
let [seas, abroad]: [MapLabel[], MapLabel[]] = [[], []];
let sprites: { alpha: number; visible: boolean }[] = [];
vi.mock('pixi.js', () => ({ Container: class { children = []; addChild() {} removeChildren() { return []; } }, Sprite: class { alpha = 1; visible = true; constructor() { sprites.push(this); } anchor = { set() {} }; position = { set() {} }; scale = { set() {} }; destroy() {} } }));
vi.mock('./labels', () => ({
  countryNames: function* () { return countries; }, seaLabels: () => seas, abroadLabels: () => abroad, isPainted: () => true, pictureOf: () => ({ texture: {}, scale: 1 }), sweepPictures: () => {}, SERIF: 'serif',
}));
vi.mock('./pool', () => ({
  createPool: () => ({ container: {}, begin: () => (written = []), take: ({ key }: { key: string }, x: number, y: number) => written.push({ key, x, y }), end() {} }),
}));
vi.mock('../flags', () => ({ drawFlag: () => {} }));
vi.mock('../models/sprites', () => ({ spriteOf: () => null }));
/** Every letter is six pixels wide. */
vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ measureText: (text: string) => ({ width: 6 * text.length }) }) }) });

const { createNames, shows, strengthOf } = await import('./names');
await loadMap();
const world = worldOf('world1939');
const shapes = shapesOf('world1939');
const state = createCampaign(world, 1);
const pictures = new Map<string, object>();
const bakery = {
  get: (key: string) => {
    if (!pictures.has(key)) pictures.set(key, { key, destroyed: false });
    return pictures.get(key);
  },
} as unknown as Bakery;

const [some] = standsOf(state, world, shapes) as [Stand];
const view = { width: 1440, height: 900 };
/** A city of no special importance, and where its name belongs: it is more than 30 map units away from where its armies stand, or not. */
const CITY = 'reims';
const { center, city } = shapes.regions.get(CITY)!;
const place = Math.hypot(city.x - center.x, city.y - center.y) > 30 ? city : center;

/** Armies of one side that are close to each other would be one. */
const sides = [...new Set(Object.values(state.owners))];
/** Armies all around the city. */
const crowd = [-64, -32, 0, 32, 64].flatMap((x) => [-60, -30, 0, 30, 60].map((y) => ({ x, y })));

/** The map around the city, with armies so far away from it. */
function sceneOf(armies: readonly Point[], scale = 1, factories = 2): WorldScene {
  const stands = armies.map(({ x, y }, i) => ({ ...some, side: sides[i % sides.length]!, province: `none ${i}`, next: 'none', at: { x: place.x + x / scale, y: place.y + y / scale } }));
  return {
    state: { ...state, groups: [], training: [], battles: {}, factories: { [CITY]: factories } }, world, shapes, stands, view, player: 'germany',
    camera: { ...FLAT, scale, x: view.width / 2 - place.x * scale, y: view.height / 2 - place.y * scale }, selected: null, chosen: new Set(), balances: new Map(),
  } as unknown as WorldScene;
}
const frame = (now: number, still: boolean, passed = 0): FrameInfo => ({ resolution: 1, still, now, passed, graphics: { formations: false }, sky: { day: 200 } } as FrameInfo);

/** Writes the names around the city, with an army so far away from it. Returns how to find what is next to the city, as seen from there. */
function look(...armies: readonly (Point | null)[]): (what: string) => Point | null {
  createNames(bakery).update(sceneOf(armies.filter((army) => army !== null)), frame(0, true));
  const near = written.map(({ key, x, y }) => ({ key, x: x - view.width / 2, y: y - view.height / 2 })).filter(({ x, y }) => Math.hypot(x, y) < 51);
  return (what) => near.find(({ key }) => key.startsWith(what)) ?? null;
}

describe('the name of a city', () => {
  const name = 'name city 1 Reims';
  const around = ({ x, y }: Point, width: number) => ({ x: x - width / 2, y: y - 7, width, height: 14 });
  const { y: top, height } = outlineOf({ x: 0, y: 0 }, pieceSize(1));

  it('is above its dot, and the factories are below', () => {
    const find = look(null);
    expect(find(name)!.y).toBeLessThan(0);
    expect(find('plate 2')!.y).toBeGreaterThan(0);
  });

  it('is below when an army takes the room above, and the factories find another place', () => {
    // The lowest bar of the army ends right above the dot.
    const find = look({ x: 0, y: -(top + height) - 5 });
    expect(find(name)!.y).toBeGreaterThan(0);
    expect(find('mark ')).not.toBeNull();
    expect(meet(around(find(name)!, 34), around(find('plate 2')!, 30))).toBe(false);
  });

  it('is on the other side when an army stands beside the dot', () => {
    const find = look({ x: 27, y: -9 });
    expect(find(name)!.x).toBeLessThan(-10);
    expect(find('mark ')).toMatchObject({ x: 0, y: 0 });
    expect(find('plate 2')).not.toBeNull();
  });

  it('gives way to the letters of a country, and comes back when they are gone', () => {
    const letters = { x: place.x - 60, y: place.y - 30, width: 120, height: 26 };
    const spot: Spot = { at: { x: place.x, y: place.y - 17 }, turn: 0, bend: 0, long: 120, size: 35, spacing: 0, worth: 1, letters: [letters] };
    countries = [{ key: 'some land', side: 'france', text: 'A', widths: [1], spots: [spot], repeats: null, giant: 0, again: () => spot }];
    expect(look(null)(name)!.y).toBeGreaterThan(0);
    countries = [];
    expect(look(null)(name)!.y).toBeLessThan(0);
  });

  it('is above an army that stands on the dot, and the factories are below that', () => {
    const find = look({ x: 0, y: 8 });
    expect(find(name)!.y).toBeLessThan(8 + top);
    // Its star would be below the army, so that goes in front of the name.
    expect(find('mark ')!.x).toBeLessThan(find(name)!.x);
    expect(Math.abs(find('mark ')!.y - find(name)!.y)).toBeLessThan(2);
    expect(find('plate 2')!.y).toBeGreaterThan(8 + top + height);
  });
});

describe('names while the clock runs', () => {
  const name = 'name city 1 Reims';
  const { y: top, height } = outlineOf({ x: 0, y: 0 }, pieceSize(1));
  /** On the name, but not on the dot below it. */
  const over = { x: 0, y: -(top + height) - 5 };
  /** Steps of a twentieth of a second with armies around the city. Returns on which side of its dot the name is at the end of each. */
  function play(): (armies: readonly Point[], time: number) => (number | null)[] {
    const names = createNames(bakery);
    let now = 0;
    names.update(sceneOf([]), frame(now, true));
    return (armies, time) => Array.from({ length: time / 50 }, () => {
      now += 50;
      names.update(sceneOf(armies), frame(now, false, 50));
      const found = written.filter(({ key, x, y }) => key === name && Math.hypot(x - view.width / 2, y - view.height / 2) < 51);
      return found.length > 0 ? Math.sign(found.at(-1)!.y - view.height / 2) : null;
    });
  }

  it('stay where they are when an army only passes', () => {
    const run = play();
    expect(new Set([...run([], 2000), ...run([over], 300), ...run([], 2000)])).toEqual(new Set([-1]));
  });

  it('go to the other side of an army that stays, and do not hurry back', () => {
    const run = play();
    run([], 2000);
    expect(run([over], 2000).at(-1)).toBe(1);
    expect(run([], 3000).at(-1)).toBe(1);
  });

  it('come back only when their spot has been free for a while', () => {
    const run = play();
    run([], 2000);
    expect(run(crowd, 3000).at(-1)).toBeNull();
    expect(run([], 1000).at(-1)).toBeNull();
    expect(run([], 2000).at(-1)).not.toBeNull();
  });
});

describe('the name of an important city', () => {
  const isNamed = (factories: number): boolean => {
    createNames(bakery).update(sceneOf(crowd, 1, factories), frame(0, true));
    return written.some(({ key, x, y }) => key === 'name city 1 Reims' && Math.hypot(x - view.width / 2, y - view.height / 2) < 200);
  };

  it('always shows, whatever stands around it', () => {
    expect(isNamed(4)).toBe(true);
    expect(isNamed(1)).toBe(false);
  });

  it('survives when something comes to lie on its star', () => {
    const paris = shapes.regions.get('paris')!;
    const names = createNames(bakery);
    const at = Math.hypot(paris.city.x - paris.center.x, paris.city.y - paris.center.y) > 30 ? paris.city : paris.center;
    const away = { x: at.x - place.x, y: at.y - place.y };
    names.update(sceneOf([]), frame(0, true));
    for (let now = 100; now < 4000; now += 100) names.update(sceneOf([away]), frame(now, false, 100));
    expect(written.some(({ key }) => key === 'name goal 1 Paris')).toBe(true);
  });
});

describe('a city that decides the campaign, from far away', () => {
  const goals = [...goalCities(world)];
  const bounds: Rect = { x: 0, y: 0, width: shapes.width, height: shapes.height, cover: true, most: 5, globe: data.globe };
  const berlin = shapes.regions.get('berlin')!.city;
  const farScene = (scale: number, stands: WorldScene['stands'] = [], globe: Rect['globe'] = data.globe): WorldScene =>
    ({ ...sceneOf([]), stands, camera: centerOn(berlin, scale, { ...bounds, globe }, view) });
  /** The names and stars of the last picture: the middle of each, and how wide and high it is. */
  const drawn = () => written.flatMap(({ key, x, y }): (Rect & { name: string | null })[] => {
    if (key === 'mark 3 true 1') return [{ name: null, x, y, width: 16, height: 16 }];
    const name = /^name goal 1 (.*)/.exec(key)?.[1];
    return name ? [{ name, x, y, width: 6 * name.length, height: 15 }] : [];
  });

  it('is found where its star and its name are, and nowhere else', () => {
    // Every army of the campaign is there, so names and stars go aside.
    const stands = standsOf(state, world, shapes);
    let aside = 0;
    for (const globe of [data.globe, undefined]) for (const scale of [0.115, 0.14, 0.2, 0.3, 0.44]) {
      const scene = farScene(scale, stands, globe);
      const { camera } = scene;
      createNames(bakery).update(scene, frame(0, true));
      const things = drawn();
      expect(things.some(({ name }) => name === 'Berlin')).toBe(true);
      for (const { name, x, y, width, height } of things) {
        const found = [[0, 0], [0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]].map(([across, down]) => cityAt(shapes, camera, { x: x + across! * width, y: y + down! * height }));
        expect(new Set(found).size).toBe(1);
        expect(goals).toContain(found[0]);
        if (name === null) continue;
        expect(found[0]).toBe(name.toLowerCase());
        const city = toScreen(camera, shapes.regions.get(found[0]!)!.city);
        if (Math.abs(x - city.x) > width / 2) aside++;
      }
      for (let x = 0; x < view.width; x += 9) for (let y = 0; y < view.height; y += 9) {
        if (cityAt(shapes, camera, { x, y }) === null) continue;
        expect(things.some((thing) => Math.abs(thing.x - x) < thing.width / 2 + 5 && Math.abs(thing.y - y) < thing.height / 2 + 5)).toBe(true);
      }
    }
    // Or this would not have shown what it is about.
    expect(aside).toBeGreaterThan(5);
  });

  it('is found no longer when its name fades out or the map is close', () => {
    const names = createNames(bakery);
    names.update(farScene(0.12), frame(0, true));
    const scene = farScene(0.095);
    names.update(scene, frame(16, false, 16));
    // They are still there, but on their way out.
    const things = drawn();
    expect(things.length).toBeGreaterThan(0);
    for (const at of things) expect(cityAt(shapes, scene.camera, at)).toBeNull();
    const close = farScene(1);
    names.update(close, frame(5000, true));
    expect(drawn().length).toBeGreaterThan(0);
    for (const at of drawn()) expect(cityAt(shapes, close.camera, at)).toBeNull();
  });
});

describe('names that are written in small steps before the map shows', () => {
  it('are where they would be without that, and show at once', () => {
    const spot: Spot = { at: { x: place.x, y: place.y - 60 }, turn: 0, bend: 0, long: 120, size: 35, spacing: 0, worth: 1, letters: [{ x: place.x - 60, y: place.y - 73, width: 120, height: 26 }] };
    // More than are painted in one go
    countries = ['one', 'two', 'three', 'four', 'five'].map((key) => ({ key, side: 'france', text: key, widths: [1], spots: [spot], repeats: null, giant: 0, again: () => spot }));
    const seen = (inSteps: boolean) => {
      sprites = [];
      const names = createNames(bakery);
      const scene = sceneOf([{ x: 0, y: -40 }]);
      let steps = 0;
      if (inSteps) for (const _ of names.prepare(scene, frame(0, true))) steps++;
      // With motion, so that a name which has to fade in would be missing.
      names.update(scene, frame(0, false));
      return { steps, places: written.map(({ key, x, y }) => ({ key, x, y })), large: sprites.map(({ alpha, visible }) => ({ alpha, visible })) };
    };
    const [atOnce, inSteps] = [seen(false), seen(true)];
    countries = [];
    expect(inSteps.steps).toBeGreaterThan(3);
    expect(inSteps.places).toEqual(atOnce.places);
    expect(inSteps.large).toEqual(atOnce.large);
    expect(inSteps.large.filter(({ alpha, visible }) => visible && alpha > 0.7)).toHaveLength(5);
  });
});

describe('names of countries and seas', () => {
  /** All scales from the whole world to close up, in small steps, and back again. */
  const scales = Array.from({ length: 220 }, (_, i) => 0.13 * (5 / 0.13) ** (i / 219));

  it('are there or not, and never rest half faded', () => {
    const labelOf = (size: number): MapLabel => ({ id: 'some sea', at: place, size, letters: [], iceOn: () => [], pictureOf: () => ({ texture: {}, scale: 1 }) as ReturnType<MapLabel['pictureOf']> });
    const sizes = [9, 14, 24, 46, 66, 130, 190];
    [seas, abroad] = [sizes.map(labelOf), sizes.map(labelOf)];
    sprites = [];
    const names = createNames(bakery);
    const seen = new Set<boolean>();
    let now = 0;
    for (const scale of [...scales, ...scales.toReversed()]) {
      // A quarter of a second is enough for all of them.
      for (const passed of [16, 250, 16]) names.update(sceneOf([], scale), frame((now += passed), false, passed));
      for (const { alpha, visible } of sprites) {
        seen.add(visible);
        if (visible) expect(alpha).toBeGreaterThan(0.7);
      }
    }
    [seas, abroad] = [[], []];
    expect(seen).toEqual(new Set([true, false]));
  });

  it('are strong at any size that shows', () => {
    for (const scale of scales) for (const size of [40, 70, 130, 330]) for (const isSnowy of [true, false]) {
      expect(strengthOf({ size }, isSnowy, scale)).toBeGreaterThanOrEqual(0.7);
    }
  });

  it('do not blink at the limit', () => {
    expect(shows(10.1, false, 10)).toBe(false);
    expect(shows(10.1, true, 10)).toBe(true);
    expect(shows(9.9, true, 10)).toBe(true);
    expect(shows(9.5, true, 10)).toBe(false);
    expect(shows(98, true, 10, 100)).toBe(true);
    expect(shows(98, false, 10, 100)).toBe(false);
  });
});
