import { describe, expect, it, vi } from 'vitest';
import { loadMap } from '../../../data/map';
import { createCampaign } from '../../core/campaign/world';
import { shapesOf } from '../../screens/shapes';
import { worldOf } from '../../screens/worlds';
import type { Point } from '../../core/hex';
import { FLAT } from '../camera';
import { meet } from '../layer';
import { outlineOf } from '../pieces';
import { standsOf, type Stand } from '../stands';
import { pieceSize, type WorldScene } from '../worldView';
import type { Bakery } from './bakery';
import type { FrameInfo } from './frame';
import type { CountryName } from './labels';
import type { Spot } from './spread';

/** What was put on the map in the last frame: the names of pictures, and where. */
let written: ({ key: string } & Point)[] = [];
/** The names of countries on the map. */
let countries: CountryName[] = [];
vi.mock('pixi.js', () => ({ Container: class { children = []; addChild() {} removeChildren() { return []; } }, Sprite: class { anchor = { set() {} }; position = { set() {} }; scale = { set() {} }; destroy() {} } }));
vi.mock('./labels', () => ({
  countryNames: () => countries, seaLabels: () => [], abroadLabels: () => [], isPainted: () => true, pictureOf: () => ({ texture: {}, scale: 1 }), sweepPictures: () => {}, SERIF: 'serif',
}));
vi.mock('./pool', () => ({
  createPool: () => ({ container: {}, begin: () => (written = []), take: ({ key }: { key: string }, x: number, y: number) => written.push({ key, x, y }), end() {} }),
}));
vi.mock('../flags', () => ({ drawFlag: () => {} }));
vi.mock('../models/sprites', () => ({ spriteOf: () => null }));
/** Every letter is six pixels wide. */
vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ measureText: (text: string) => ({ width: 6 * text.length }) }) }) });

const { createNames } = await import('./names');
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

/** Writes the names around the city, with an army so far away from it. Returns how to find what is next to the city, as seen from there. */
function look(army: Point | null): (what: string) => Point | null {
  const stands = army ? [{ ...some, province: 'none', next: 'none', at: { x: place.x + army.x, y: place.y + army.y } }] : [];
  const scene = {
    state: { ...state, groups: [], training: [], battles: {}, factories: { [CITY]: 2 } }, world, shapes, stands, view, player: 'germany',
    camera: { ...FLAT, scale: 1, x: view.width / 2 - place.x, y: view.height / 2 - place.y }, selected: null, chosen: new Set(), balances: new Map(),
  } as unknown as WorldScene;
  createNames(bakery).update(scene, { resolution: 1, still: true, now: 0, graphics: { formations: false }, sky: { day: 200 } } as FrameInfo);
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
    expect(find('mark false')).not.toBeNull();
    expect(meet(around(find(name)!, 34), around(find('plate 2')!, 30))).toBe(false);
  });

  it('is on the other side when an army stands beside the dot', () => {
    const find = look({ x: 27, y: -9 });
    expect(find(name)!.x).toBeLessThan(-10);
    expect(find('mark false')).toMatchObject({ x: 0, y: 0 });
    expect(find('plate 2')).not.toBeNull();
  });

  it('gives way to the letters of a country, and comes back when they are gone', () => {
    const letters = { x: place.x - 60, y: place.y - 30, width: 120, height: 26 };
    const spot: Spot = { at: { x: place.x, y: place.y - 17 }, turn: 0, bend: 0, long: 120, size: 35, spacing: 0, worth: 1, letters: [letters] };
    countries = [{ key: 'some land', text: 'A', widths: [1], spots: [spot], repeats: null, giant: 0, again: () => spot }];
    expect(look(null)(name)!.y).toBeGreaterThan(0);
    countries = [];
    expect(look(null)(name)!.y).toBeLessThan(0);
  });

  it('is above an army that stands on the dot, and the factories are below that', () => {
    const find = look({ x: 0, y: 8 });
    expect(find(name)!.y).toBeLessThan(8 + top);
    expect(find('mark false')).toBeNull();
    expect(find('plate 2')!.y).toBeGreaterThan(8 + top + height);
  });
});
