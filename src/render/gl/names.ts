import { Container, Sprite, type Texture } from 'pixi.js';
import { factorySymbol, sideLook } from '../../../data/look';
import { climateAt } from '../../../data/map/climate';
import { t } from '../../text';
import type { CampaignState, World } from '../../core/campaign/types';
import type { Point } from '../../core/hex';
import { heightOf, placeOn } from '../battle/season';
import type { Rect } from '../camera';
import { meet } from '../layer';
import { roomsOn } from '../formations';
import { share } from '../lod';
import { keepWritten, starSize, starsOf, type StarSize } from '../marks';
import { drawStar, starRoom } from '../markSigns';
import { goalCities, isFar, keepCities, type SeenCity } from '../overview';
import { gather } from '../stands';
import { FONT, plateIn } from '../pieces';
import { armyRoom, badgeSpot } from '../plans';
import { provinceAtSpot } from '../provinceFinder';
import { toScreen } from '../camera';
import type { WorldShapes } from '../regionShapes';
import { countersAt, marksOn, type WorldScene } from '../worldView';
import type { Bakery } from './bakery';
import type { FrameInfo, MapLayer } from './frame';
import { abroadLabels, countryNames, isPainted, pictureOf, seaLabels, SERIF, sweepPictures, type CountryName, type MapLabel, type Picture, type Water } from './labels';
import { createPool } from './pool';
import { besides, bestSpot, coverOf, isApart, mostHidden, stayOrGo, worthUnder, type Spot, type Stay, type Thing } from './spread';

/* Everything written on the map. Large names belong to the land and grow with it; names of places keep their size on the screen. */

export interface Names extends MapLayer {
  /** Names of countries and seas. */
  readonly drawing: Container;
  /** Names of places. */
  readonly screen: Container;
  /** Writes the names of another map in small steps, before anybody sees it. Without it, the first `update` does all of it at once. */
  prepare(scene: WorldScene, frame: FrameInfo): Generator<void>;
  /** Comes after the orders: names keep clear of the numbers of armies. */
  update(scene: WorldScene, frame: FrameInfo): ReturnType<MapLayer['update']>;
}

const smooth = (from: number, to: number, x: number): number => {
  const part = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return part * part * (3 - 2 * part);
};

/** The name of a place fades in over so many milliseconds: while somebody moves the map, and while it rests. It goes a little faster. */
const FADE = { moving: 180, resting: 400 } as const;
/** Names of countries and seas come and go in so many. */
const SWITCH = 250;
/** Farther than this from where the armies stand, a city has its name for itself. */
const APART = 30;
/** Width and height of the star of a goal. */
const STAR = 16;
/** Where the star of a goal goes when something lies on its city: the closest places first, 24 pixels away at most. */
const STEPS_ASIDE: readonly (readonly [number, number])[] = [[0, 0], ...[10, 17, 24].flatMap((far) =>
  [0, 180, 90, 270, 45, 135, 225, 315].map((turn): [number, number] => [Math.round(far * Math.cos((turn * Math.PI) / 180)), Math.round(far * Math.sin((turn * Math.PI) / 180))]))];
/** Names of places keep so far away from the letters of a country, in pixels, or they would read as one word. */
const BESIDE = 5;
/** Height of a plate with factories. */
const PLATE = 14;

type Style = 'city' | 'place' | 'goal' | 'town' | 'snowy' | 'abroad';
interface Lettering {
  readonly font: string;
  readonly size: number;
  readonly color: string;
  readonly halo: string;
  readonly spacing: string;
  /** The font has no heavier letters of this kind, so they get a line of their own color around them, so many pixels wide. */
  readonly heavier?: number;
}
const small: Lettering = { font: `italic 400 SIZE ${SERIF}`, size: 12, color: '#f2e9d0', halo: 'rgba(20, 17, 9, 0.9)', spacing: '0.35px', heavier: 0.35 };
const styles: Readonly<Record<Style, Lettering>> = {
  goal: { font: `700 SIZE ${FONT}`, size: 15, color: '#ffe9b0', halo: 'rgba(18, 14, 6, 0.95)', spacing: '0.3px' },
  city: { font: `650 SIZE ${FONT}`, size: 13.5, color: '#fbf4e0', halo: 'rgba(18, 16, 8, 0.92)', spacing: '0.3px' },
  place: { font: `600 SIZE ${FONT}`, size: 13, color: '#f1e9d2', halo: 'rgba(20, 18, 10, 0.9)', spacing: '0.3px' },
  town: small,
  // Dark ink on snow, as on paper
  snowy: { ...small, color: '#1f160a', halo: 'rgba(252, 249, 240, 0.95)', heavier: 0.6 },
  abroad: { font: `italic 400 SIZE ${SERIF}`, size: 14, color: '#e9dfc4', halo: 'rgba(30, 26, 14, 0.6)', spacing: '1.5px' },
};

const around = (x: number, y: number, width: number, height: number): Rect => ({ x: x - width / 2, y: y - height / 2, width, height });

/** With an odd number of pixels, a picture around the middle of a pixel would be blurred. */
const even = (pixels: number): number => 2 * Math.ceil(pixels / 2);

const paper = document.createElement('canvas').getContext('2d')!;
const widths = new Map<string, number>();

interface Shown {
  texture: Texture;
  x: number;
  y: number;
  alpha: number;
  aim: number;
}

/** Where the name of a city can be on the screen, and where its star is then, because that goes aside when something lies on it. */
interface Place extends Point {
  /** Which of its places it is. That stays the same while the map moves. */
  readonly side: number;
  readonly box: Rect;
  readonly star: Point;
}

interface Wanted {
  readonly texture: Texture;
  readonly x: number;
  readonly y: number;
}

/** While the map rests, names look for other places so often, in milliseconds. */
const REST = 100;

/** Names of countries look for a place once the map has rested for so long, and again after so long when armies have moved. */
const SETTLED = 200;
const AGAIN = 2000;
/** The name of a country goes over to another place in so many milliseconds. */
const MOVE = 600;
/** So many of their pictures are painted in one frame. */
const AT_ONCE = 2;
/** Another place for the name of a country has to be so much better: after a zoom, and when only armies have moved. */
const BETTER = { zoomed: 1.12, marched: 2 } as const;
/** After a name has changed its place, or has gone, marching armies leave it alone for so long. */
const CALM = 25_000;
/** What covers letters weighs so much. A corner of it is as bad as half a letter under the name of a town. */
const HIDES = 1.5;
/** From this height on, the name of a very large country gives way to smaller ones that are repeated all over it. */
const GIANT = 105;
/** A name with a letter that armies hide by more than this does not show at all. It comes back when it is less. */
const HIDDEN = { goes: 0.8, comes: 0.45 } as const;
/** Letters of this size, in pixels, can be read with an army on them. */
const LARGER = 60;
/** So many places are looked at more closely when armies hide a letter at the best one, or it reaches over a border. */
const OTHERS = 12;
/** Names of countries look for their places for so many milliseconds in one frame. */
const PATIENCE = 2;
/** Letters of a country are readable from this size on, in pixels. Smaller names do not show at all, and nor do those that are only gray bars. */
const READABLE = { least: 11.5, most: 165 } as const;
/** Names of seas and of lands outside the war show from these sizes on, but are never drawn smaller or larger than `from` and `to`. */
const SEAS = { least: 7.4, from: 11.8, to: 66 } as const;
const OUTSIDE = { least: 10.4, from: 12, to: 74 } as const;
/** A name that shows stays until it is smaller by this share than one has to be to come. So it does not blink at the limit. */
const SLACK = 0.03;
/** With more ice than this at one of its ends, the name of a sea gets a firm rim, and with so much everywhere dark letters. It keeps them until there is less by `slack`. */
const ICE = { floes: 0.04, closed: 0.62, slack: 0.03 } as const;
/** A city with so many factories always has its name, like those that decide the campaign and the capitals. */
const VITAL = 4;
/** A name is no longer that of its city when it is farther than this from every place where it could be, in pixels. */
const STRAY = 16;
/** So long after a zoom, names of countries may still be on their way, and names of cities keep off them. */
const UNSETTLED = 1000;

/** Boxes on the screen, sorted into squares, so that nobody has to look at all of them. */
interface Field {
  add(box: Rect): void;
  /** Whether one of them meets the box, apart from its own. */
  isHit(box: Rect, own: Rect | null): boolean;
}

const SQUARE = 96;

function createField(): Field {
  const squares = new Map<number, Rect[]>();
  const each = ({ x, y, width, height }: Rect, see: (key: number) => boolean): boolean => {
    const [right, bottom] = [Math.floor((x + width) / SQUARE), Math.floor((y + height) / SQUARE)];
    for (let row = Math.floor(y / SQUARE); row <= bottom; row++) {
      for (let column = Math.floor(x / SQUARE); column <= right; column++) if (see(row * 4096 + column)) return true;
    }
    return false;
  };
  return {
    add(box) {
      each(box, (key) => {
        const square = squares.get(key);
        if (square) square.push(box);
        else squares.set(key, [box]);
        return false;
      });
    },
    isHit: (box, own) => each(box, (key) => {
      const square = squares.get(key);
      return square !== undefined && square.some((other) => other !== own && meet(other, box));
    }),
  };
}

/** The name of a country as it shows, or as it goes. */
interface Written {
  readonly name: CountryName;
  readonly spot: Spot;
  readonly isSnowy: boolean;
  readonly sprite: Sprite;
  /** How far it has come to this place, or gone. */
  fade: number;
  aim: 0 | 1;
  /** Whether its letters have a size that can be read, and how far it has changed for that. */
  lit: boolean;
  glow: number;
}

/** Whether letters of a size show, or still show. It is one or the other: a name that is half there looks like dirt. */
export function shows(pixels: number, was: boolean, least: number, most = Infinity): boolean {
  const slack = was ? -SLACK : SLACK;
  return pixels >= least * (1 + slack) && pixels <= most * (1 - slack);
}

/** How strong the name of a country is when it shows. */
export function strengthOf({ size }: Pick<Spot, 'size'>, isSnowy: boolean, scale: number): number {
  // Close up the land is what counts, and giant letters are paler on it. Small ones still have to be read: far behind a front, they
  // say whose land it is.
  const pale = 0.12 + 0.18 * smooth(48, 100, size * scale);
  return 1 - (isSnowy ? pale * 0.6 : pale) * smooth(0.42, 0.78, scale);
}

/** The name of a sea or of a land outside the war, as it shows. */
interface Engraved {
  readonly label: MapLabel;
  sprite: Sprite;
  /** Map units for each pixel of its picture. */
  scale: number;
  /** How its letters look now, and how they should: the other picture waits until this one is gone. */
  water: Water;
  due: Water;
  lit: boolean;
  glow: number;
}

const waterOn = (ice: readonly number[], before: Water): Water => {
  if (ice.length > 0 && Math.min(...ice) > ICE.closed - (before === 'ice' ? ICE.slack : 0)) return 'ice';
  return Math.max(...ice) > ICE.floes - (before === 'open' ? 0 : ICE.slack) ? 'floes' : 'open';
};

/** Which cities matter: those that decide the campaign, the capitals, and those with many factories. And all cities, the most important ones first. */
interface Ranks {
  readonly vital: ReadonlySet<string>;
  readonly capitals: ReadonlySet<string>;
  readonly place: ReadonlyMap<string, number>;
}
let ranked: { readonly from: readonly unknown[]; readonly ranks: Ranks } | null = null;
function ranksOf({ factories }: CampaignState, world: World, { regions }: WorldShapes): Ranks {
  const from = [factories, world, regions];
  if (ranked && from.every((part, i) => part === ranked!.from[i])) return ranked.ranks;
  const [goals, capitals] = [goalCities(world), new Set(Object.values(world.scenario.capitals ?? {}))];
  const weight = (id: string): number => (goals.has(id) ? 100 : 0) + (capitals.has(id) ? 4 : 0) + (factories[id] ?? 0);
  const ids = [...regions.keys()].toSorted((a, b) => weight(b) - weight(a));
  const ranks = { vital: new Set(ids.filter((id) => weight(id) >= VITAL)), capitals, place: new Map(ids.map((id, i) => [id, i])) };
  ranked = { from, ranks };
  return ranks;
}
/** The cities that may have a name at a zoom. They come one after the other, or a zoom would bring dozens at once. */
function namedAt(scale: number, state: CampaignState, world: World, shapes: WorldShapes): (id: string) => boolean {
  const goals = goalCities(world);
  const { place } = ranksOf(state, world, shapes);
  const most = share('cityNames', scale) * place.size;
  const hasGoals = share('goalCities', scale) > 0;
  return (id) => place.get(id)! < most || (hasGoals && goals.has(id));
}

/** Brings a name closer to showing or not. Returns whether that changed anything. */
function switchOn(one: { readonly lit: boolean; glow: number }, passed: number): boolean {
  const aim = one.lit ? 1 : 0;
  if (one.glow === aim) return false;
  const step = passed / SWITCH;
  one.glow = one.lit ? Math.min(one.glow + step, 1) : Math.max(one.glow - step, 0);
  return true;
}

/** By how much a name is larger than on the map, because it may be neither too small nor too large on the screen. */
const grownBy = (pixels: number, smallest: number, largest: number): number => Math.min(Math.max(pixels, smallest), largest) / pixels;

export function createNames(bakery: Bakery): Names {
  const large = new Container();
  const small = new Container();
  const pool = createPool();
  small.addChild(pool.container);
  const [seas, outside, countries] = [new Container(), new Container(), new Container()];
  large.addChild(seas, outside, countries);
  let from: readonly unknown[] = [];
  const shown = new Map<string, Shown>();
  /** What fades out where a name was before it went to the other side of its city. */
  const ghosts: Shown[] = [];
  /** The names of seas and of lands outside the war. */
  const engraved: { readonly seas: Engraved[]; readonly outside: Engraved[] } = { seas: [], outside: [] };
  /** For which day somebody has looked where the sea is frozen. */
  let iceDay = NaN;

  /** All names of countries, and which of them are to be seen, by the key of the name. Those that go away are in `leaving`. */
  let names: readonly CountryName[] = [];
  const written = new Map<string, Written>();
  const leaving = new Set<Written>();
  /** Names whose picture has to be painted before they can go to another place. */
  const waiting = new Map<string, Pick<Written, 'name' | 'spot' | 'isSnowy'>>();
  /** For which zoom and armies the places were found, and when. A name only moves for armies that are still there the next time. */
  let checked: { readonly scale: number; readonly stands: unknown; readonly time: number } | null = null;
  const wishes = new Set<string>();
  /** When each name came to its place, or went. */
  const since = new Map<string, number>();
  /** The search that goes on. */
  let search: Generator<void> | null = null;
  /** The names for new borders, as long as somebody works them out. */
  let naming: ReturnType<typeof countryNames> | null = null;
  /** Since when the map is at rest, and at which zoom. */
  let [restsSince, restsAt] = [0, 0];

  /** Whether snow lies on places of the map, on one day. */
  let [snowDay, snowMap]: [number, unknown] = [NaN, null];
  const snow = new Map<string, boolean>();
  const isSnowyAt = (shapes: WorldShapes, day: number, at: Point): boolean => {
    if (Math.floor(day) !== snowDay || shapes !== snowMap) {
      [snowDay, snowMap] = [Math.floor(day), shapes];
      snow.clear();
    }
    const key = `${Math.round(at.x)} ${Math.round(at.y)}`;
    let isSnowy = snow.get(key);
    if (isSnowy === undefined) snow.set(key, (isSnowy = climateAt(...placeOn(shapes.origin, at), heightOf(shapes.groundAt(at)), snowDay).snow > 0.5));
    return isSnowy;
  };
  /** The same for a third of the letters of a name or more: on snow they need a firm rim, and elsewhere it does no harm. */
  const isInSnow = (shapes: WorldShapes, day: number, { letters }: Spot): boolean =>
    letters.filter(({ x, y, width, height }) => isSnowyAt(shapes, day, { x: x + width / 2, y: y + height / 2 })).length * 3 >= letters.length;

  const widthOf = (text: string, style: Style): number => {
    const key = `${style} ${text}`;
    let width = widths.get(key);
    if (width === undefined) {
      const { font, size, spacing } = styles[style];
      paper.font = font.replace('SIZE', `${size}px`);
      paper.letterSpacing = spacing;
      widths.set(key, (width = paper.measureText(text).width));
    }
    return width;
  };
  /** The room of a name around its middle. */
  const boxOf = (text: string, style: Style, x: number, y: number): Rect => around(x, y, widthOf(text, style) + 4, styles[style].size * 1.05);

  const write = (text: string, style: Style, resolution: number): Texture => {
    const { font, size, color, halo, spacing, heavier } = styles[style];
    return bakery.get(`name ${style} ${resolution} ${text}`, even((widthOf(text, style) + 14) * resolution), even((size * 1.5 + 8) * resolution), (ctx) => {
      ctx.scale(resolution, resolution);
      ctx.font = font.replace('SIZE', `${size}px`);
      ctx.letterSpacing = spacing;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = halo;
      ctx.shadowBlur = 4 * resolution;
      ctx.strokeStyle = halo;
      ctx.lineWidth = 3;
      ctx.strokeText(text, 0, 0);
      ctx.shadowColor = 'transparent';
      if (heavier !== undefined) {
        ctx.strokeStyle = color;
        ctx.lineWidth = heavier;
        ctx.strokeText(text, 0, 0);
      }
      ctx.fillStyle = color;
      ctx.fillText(text, 0, 0);
    });
  };

  /** The mark of a town: a ring, or a star where there are victory points, and the brightest one where the campaign is decided. */
  const markOf = (star: StarSize, goal: boolean, resolution: number): Texture => bakery.get(`mark ${star} ${goal} ${resolution}`, 26 * resolution, 26 * resolution, (ctx) => {
    ctx.scale(resolution, resolution);
    if (goal || star > 0) {
      drawStar(ctx, star, goal);
      return;
    }
    ctx.beginPath();
    ctx.arc(0, 0, 3.1, 0, Math.PI * 2);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = 3 * resolution;
    ctx.strokeStyle = '#1c170b';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#fbf4e0';
    ctx.fill();
  });

  /** How many factories a region has, and how many units are in training. */
  const plateText = (count: number, coming: number): string => [count > 0 ? String(count) : '', coming > 0 ? `+${coming}` : ''].join(' ').trim();
  const plateWidth = (count: number, coming: number): number => {
    const text = plateText(count, coming);
    let width = widths.get(`plate ${text}`);
    if (width === undefined) {
      paper.font = `700 11px ${FONT}`;
      paper.letterSpacing = '0px';
      widths.set(`plate ${text}`, (width = paper.measureText(text).width));
    }
    return width + (count > 0 ? 24 : 11);
  };

  /** The same on a small iron plate. */
  const plateOf = (count: number, coming: number, resolution: number): Texture => bakery.get(`plate ${count} ${coming} ${resolution}`, 74 * resolution, 22 * resolution, (ctx) => {
    ctx.scale(resolution, resolution);
    ctx.font = `700 11px ${FONT}`;
    ctx.textBaseline = 'middle';
    const wide = plateWidth(count, coming);
    ctx.beginPath();
    ctx.roundRect(-wide / 2, -PLATE / 2, wide, PLATE, 2.5);
    ctx.fillStyle = 'rgba(22, 24, 20, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(201, 162, 90, 0.75)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    if (count > 0) {
      ctx.save();
      ctx.translate(-wide / 2 + 4, -4.4);
      ctx.scale(0.4, 0.4);
      ctx.fillStyle = '#d8b06a';
      ctx.fill(new Path2D(factorySymbol));
      ctx.restore();
    }
    ctx.fillStyle = coming > 0 && count === 0 ? '#ffe14d' : '#f3ead2';
    ctx.fillText(plateText(count, coming), -wide / 2 + (count > 0 ? 19 : 5.5), 0.6);
  });

  function put(container: Container, { texture, scale }: Picture, at: Point): Sprite {
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.position.set(at.x, at.y);
    sprite.scale.set(scale);
    container.addChild(sprite);
    return sprite;
  }

  /* ---------- Seas, and lands outside the war ---------- */

  function engraveAll(shapes: WorldShapes, day: number): void {
    for (const [list, container, labels] of [[engraved.seas, seas, seaLabels(shapes)], [engraved.outside, outside, abroadLabels(shapes)]] as const) {
      for (const old of container.removeChildren()) old.destroy();
      list.length = 0;
      for (const label of labels) {
        const water = waterOn(label.iceOn(day), 'open');
        const picture = label.pictureOf(water);
        list.push({ label, sprite: put(container, picture, label.at), scale: picture.scale, water, due: water, lit: false, glow: 0 });
      }
    }
    iceDay = Math.floor(day);
  }

  /** Other letters where the sea has frozen, and when the ice is gone. One in each frame, because each is a new picture. Returns whether some still wait. */
  function freeze(day: number): boolean {
    if (iceDay !== Math.floor(day)) {
      iceDay = Math.floor(day);
      for (const one of engraved.seas) one.due = waterOn(one.label.iceOn(day), one.water);
    }
    // Not half of one and half of the other
    const next = engraved.seas.find(({ water, due, glow }) => due !== water && glow === 0);
    if (next) {
      const { texture, scale } = next.label.pictureOf(next.due);
      [next.water, next.scale, next.sprite.texture] = [next.due, scale, texture];
    }
    return engraved.seas.some(({ water, due }) => due !== water);
  }

  /* ---------- Where the names of countries are ---------- */

  function leave(one: Written): void {
    one.aim = 0;
    leaving.add(one);
  }

  /** Other borders: names stay where they are, as long as that is still on their land. */
  function rename(next: readonly CountryName[]): void {
    const before = new Map(written);
    names = next;
    written.clear();
    waiting.clear();
    wishes.clear();
    const keep = (name: CountryName, key: string | undefined): boolean => {
      const old = key === undefined ? undefined : before.get(key);
      const spot = old && name.again(old.spot);
      if (!old || !spot) return false;
      written.set(name.key, { ...old, name, spot });
      before.delete(key!);
      return true;
    };
    const others = names.filter((name) => !keep(name, name.key));
    // The largest land of a country may be the second one now.
    for (const name of others) {
      if (name.repeats === null) [...before].some(([key, { name: { text, repeats } }]) => repeats === null && text === name.text && keep(name, key));
    }
    for (const one of before.values()) {
      leave(one);
      since.delete(one.name.key);
    }
    // New names look for a place at once. For the others a border is no more than an army on its march.
    if (checked) checked = { ...checked, stands: null, time: -Infinity };
    search = null;
  }

  /** What names of countries keep clear of, in map units: armies, battles, cities and what is written beside them. */
  function thingsOn(scene: WorldScene, formations: boolean): Thing[] {
    const { state, shapes, world, camera, player } = scene;
    const { scale } = camera;
    const far = isFar(camera);
    // From far away the world is bent, and most lands are smaller than on the flat map. What stands on them is not.
    const sized = ({ x, y, width, height }: Rect, weight: number): Thing => {
      if (camera.rim === 0) return { x, y, width, height, weight };
      const [left, right] = [toScreen(camera, { x, y: y + height / 2 }), toScreen(camera, { x: x + width, y: y + height / 2 })];
      const [top, bottom] = [toScreen(camera, { x: x + width / 2, y }), toScreen(camera, { x: x + width / 2, y: y + height })];
      const [wider, higher] = [(width * scale) / Math.hypot(right.x - left.x, right.y - left.y), (height * scale) / Math.hypot(bottom.x - top.x, bottom.y - top.y)].map((grown) => Math.min(Math.max(grown, 1), 2)) as [number, number];
      return { x: x - (width * (wider - 1)) / 2, y: y - (height * (higher - 1)) / 2, width: width * wider, height: height * higher, weight };
    };
    const spot = ({ x, y }: Point, box: Rect, weight: number): Thing =>
      sized({ x: x + box.x / scale, y: y + box.y / scale, width: box.width / scale, height: box.height / scale }, weight);
    const rooms = roomsOn(scene, formations);
    const things = [...rooms, ...marksOn(scene)].map((box) => sized(box, HIDES));
    for (const group of state.groups) {
      const at = group.side === player && badgeSpot(state, shapes, group);
      if (at) things.push(sized(armyRoom(shapes, group, at, scale), HIDES));
    }
    const armies = new Map<string, Rect>();
    if (!far) gather(scene.stands, scale).forEach(({ next, province }, i) => { if (next === null && !armies.has(province)) armies.set(province, rooms[i]!); });
    const goals = goalCities(world);
    const { vital } = ranksOf(state, world, shapes);
    const isNamed = namedAt(scale, state, world, shapes);
    for (const id of shapes.regions.keys()) {
      if (!isNamed(id)) continue;
      const { city, center } = shapes.regions.get(id)!;
      const goal = goals.has(id);
      const at = far || Math.hypot(city.x - center.x, city.y - center.y) > APART ? city : center;
      // Nobody may write a country over the name of a city that always has one. A corner of a letter is enough to spoil both.
      const [more, heavy] = vital.has(id) ? [10, 3] : [0, 0.5];
      const wide = widthOf(t(`region.${id}`), goal ? 'goal' : 'city') + more;
      const army = at === center ? armies.get(id) : undefined;
      if (army) {
        // The factories are under the army, and the name is above it or under both.
        const middle = { x: army.x + army.width / 2, y: army.y };
        const foot = { ...middle, y: army.y + army.height };
        things.push(spot(foot, around(0, PLATE / 2, 40, PLATE + 2), 1), spot(foot, around(0, PLATE + 8, wide, 14 + more / 2), Math.max(heavy * 0.7, 0.95)), spot(middle, around(0, -7, wide, 14 + more / 2), heavy * 0.7));
        continue;
      }
      if (goal) things.push(spot(at, around(0, 0, STAR, STAR), HIDES));
      // From far away the name of a goal can go around its star. Close up, others are above their dot, with factories below.
      if (far && goal) things.push(spot(at, around(0, 0, STAR + 12, STAR + 10), HIDES), spot(at, around(0, 0, wide * 1.4, 38), 0.35), spot(at, around(wide / 2 + 6, 0, wide, 14 + more / 2), 0.7));
      else things.push(spot(at, around(0, 6, 36, 28), 0.95), spot(at, around(0, -12, wide, 14 + more / 2), heavy));
    }
    const main = share('mainTowns', scale) > 0;
    if (main) for (const { name, at, important } of shapes.towns) {
      if (important || share('towns', scale) > 0) things.push(spot(at, around(0, -5, widthOf(name, 'town'), 24), 0.5));
    }
    return things;
  }

  /** Looks where each name should be now. `atOnce`: whoever finds a better place goes there, also when only armies have moved. */
  function* look(scene: WorldScene, day: number, formations: boolean, atOnce: boolean, time: number): Generator<void> {
    const { state, shapes, camera, view } = scene;
    const { scale } = camera;
    const things = thingsOn(scene, formations);
    yield;
    const cover = coverOf(things, 160 / scale);
    const hiding = coverOf(things.filter(({ weight }) => weight === HIDES).map((thing) => ({ ...thing, weight: 1 })), 160 / scale);
    yield;
    // With the whole world on the screen, a name that is cut off at its edge cannot be read by moving the map a little.
    const seen = ({ letters }: Spot): number => (camera.rim < 0.5 ? 1 : letters.filter(({ x, y, width, height }) => {
      const at = toScreen(camera, { x: x + width / 2, y: y + height / 2 });
      return at.x > 14 && at.y > 14 && at.x < view.width - 14 && at.y < view.height - 14;
    }).length / letters.length);
    const isHidden = (spot: Spot, most: number): boolean => mostHidden(hiding, spot) > most;
    const checked = new Map<Spot, boolean>();
    /** Whether a letter would lie where somebody else has marched in. A country is written over its states, and those change hands later. */
    const strays = ({ side }: CountryName, spot: Spot): boolean => {
      let isAbroad = checked.get(spot);
      if (isAbroad === undefined) {
        checked.set(spot, (isAbroad = spot.letters.some(({ x, y, width, height }) => {
          const at = { x: x + width / 2, y: y + height / 2 };
          const province = shapes.groundAt(at) === 'water' ? null : provinceAtSpot(shapes, at);
          return province !== null && state.holders[province] !== side;
        })));
      }
      return isAbroad;
    };
    const taken = new Map<string, Point[]>();
    for (const name of names) {
      const { key, text, spots, repeats, giant } = name;
      const old = written.get(key);
      const near = repeats === null ? [] : (taken.get(text) ?? []);
      const isClear = ({ at }: Spot): boolean => repeats === null || near.every((other) => isApart(other, at, repeats.width));
      const now = old && isClear(old.spot) ? old.spot : null;
      // A name that would be too small to read is worth nothing, wherever it is.
      const straying = new Set<Spot>(now && strays(name, now) ? [now] : []);
      const worth = (spot: Spot): number => (isClear(spot) ? (straying.has(spot) ? 0.6 : 1) * worthUnder(cover, spot) * (0.3 + 0.7 * seen(spot)) * (0.02 + 0.98 * smooth(READABLE.least - 0.5, READABLE.least + 2, spot.size * scale)) * (1 - 0.7 * smooth(70, 150, spot.size * scale)) : -1);
      const isCalm = !atOnce && time - (since.get(key) ?? -Infinity) < CALM;
      let best = isCalm ? now : bestSpot(spots, now, atOnce ? BETTER.zoomed : BETTER.marched, worth);
      // Only the best ones are worth a close look at the border.
      for (let i = 0; i < OTHERS && best && best !== now && !straying.has(best) && strays(name, best); i++) {
        straying.add(best);
        best = bestSpot(spots, now, atOnce ? BETTER.zoomed : BETTER.marched, worth);
        yield;
      }
      if (best && best !== now) {
        const step = bestSpot(besides(best).map(name.again).filter((spot) => spot !== null), best, 1, worth);
        if (step && !strays(name, step)) best = step;
      }
      // Between many armies, a small step from another place may be what frees all letters.
      if (best && best !== now && isHidden(best, HIDDEN.comes)) {
        yield;
        const others = spots.map((spot) => ({ spot, value: worth(spot) })).toSorted((a, b) => b.value - a.value).slice(0, OTHERS);
        for (const { spot } of others) {
          best = bestSpot(besides(spot).map(name.again).filter((step) => step !== null).filter((step) => !isHidden(step, HIDDEN.comes) && !strays(name, step)), isHidden(best, HIDDEN.comes) ? null : best, 1, worth) ?? best;
          yield;
        }
      }
      if (now && best !== now && !atOnce && !wishes.has(key)) {
        // It may be an army on its march.
        wishes.add(key);
        best = now;
      } else wishes.delete(key);
      waiting.delete(key);
      if (best && !shows(best.size * scale, best === now, READABLE.least)) best = null;
      // The letters of a giant are larger than armies.
      if (best && best.size * scale < LARGER && !isCalm && isHidden(best, now ? HIDDEN.goes : HIDDEN.comes)) best = null;
      // One or the other, or the same name would show twice.
      if (giant > 0 && (giant * scale > GIANT) !== (repeats !== null)) best = null;
      if (!best) {
        if (old) {
          leave(old);
          since.set(key, time);
        }
        written.delete(key);
        yield;
        continue;
      }
      if (repeats !== null) taken.set(text, [...near, best.at]);
      const isSnowy = isInSnow(shapes, day, best);
      if (old?.spot !== best || old.isSnowy !== isSnowy) waiting.set(key, { name, spot: best, isSnowy });
      yield;
    }
  }

  /** Brings names to their new places, a few in each frame. Returns whether one has changed. */
  function bring(isFirst: boolean, time: number): boolean {
    let [painted, changed] = [0, false];
    for (const [key, next] of waiting) {
      if (!isPainted(next.name, next.spot, next.isSnowy)) {
        if (painted >= AT_ONCE) continue;
        painted++;
      }
      waiting.delete(key);
      const old = written.get(key);
      if (old) leave(old);
      if (old?.spot !== next.spot) since.set(key, time);
      const sprite = put(countries, pictureOf(next.name, next.spot, next.isSnowy), next.spot.at);
      written.set(key, { ...next, sprite, fade: isFirst ? 1 : 0, aim: 1, lit: true, glow: 1 });
      changed = true;
    }
    if (changed) sweepPictures(new Set([...seas.children, ...outside.children, ...countries.children].map((sprite) => (sprite as Sprite).texture)));
    return changed;
  }

  let wanted = new Map<string, Wanted>();
  /** Where the name of each place is, its star and its factories. It does not change sides without need, and never in a hurry. */
  let stays = new Map<string, Stay<Place>>();
  /** Whether a name waits for its time to go or to come back. */
  let isWaiting = false;
  /** When the names were given their places, and for which part of the map. */
  let laidOut = -Infinity;
  let place: readonly unknown[] = [];

  /** Another map: nothing of the last one stays. */
  function startOver(shapes: WorldShapes, day: number): void {
    engraveAll(shapes, day);
    stays = new Map();
    written.clear();
    since.clear();
    checked = null;
    naming = null;
    leaving.clear();
    for (const old of countries.removeChildren()) old.destroy();
  }

  /** The map was made ready by `prepare`, and nobody has seen it yet. */
  let isFresh = false;

  return {
    drawing: large,
    screen: small,
    destroy() {
      for (const container of [large, small]) container.destroy({ children: true });
    },
    * prepare(scene, { graphics, now: time, sky: { day } }) {
      const { state, shapes, world, camera: { scale } } = scene;
      startOver(shapes, day);
      from = [shapes, state.owners, world];
      yield;
      rename(yield* countryNames(state, shapes, world));
      [restsSince, restsAt] = [time, scale];
      checked = { scale, stands: scene.stands, time };
      yield* look(scene, day, graphics.formations, true, time);
      while (waiting.size > 0) {
        bring(true, time);
        yield;
      }
      isFresh = true;
    },
    update(scene, { resolution, still, passed, graphics, now: time, sky: { day } }) {
      const { state, shapes, world, camera, view } = scene;
      const { scale } = camera;
      const now = [shapes, state.owners, world];
      const isOther = now[0] !== from[0];
      if (isOther) startOver(shapes, day);
      const isFirst = isOther || isFresh;
      isFresh = false;
      let changed = isFirst;
      // Whoever has begun finishes first. Otherwise nobody would ever get there while borders move all the time.
      if (!naming && now.some((part, i) => part !== from[i])) [naming, from] = [countryNames(state, shapes, world), now];
      // Not all in one frame, unless nobody has seen the map yet.
      const until = performance.now() + PATIENCE;
      while (naming && (isFirst || performance.now() < until)) {
        const { done, value } = naming.next();
        if (!done) continue;
        rename(value);
        [naming, changed] = [null, true];
      }

      // Names of countries only look around when the map rests: not while it zooms, and seldom while armies march.
      if (scale !== restsAt) {
        [restsSince, restsAt] = [time, scale];
        if (search) [search, checked] = [null, null];
      }
      const isNew = checked === null || checked.scale !== scale;
      const isDue = checked === null || (isNew ? time - restsSince >= SETTLED : checked.stands !== scene.stands && time - checked.time >= AGAIN);
      let isMoved = false;
      if (isDue) {
        search = look(scene, day, graphics.formations, isNew, time);
        checked = { scale, stands: scene.stands, time };
      }
      while (search && (isFirst || performance.now() < until)) if (search.next().done) search = null;
      if (waiting.size > 0) isMoved = bring(isFirst, time);
      let isFading = false;
      for (const one of [...written.values(), ...leaving]) {
        const step = still ? 1 : passed / MOVE;
        if (one.fade !== one.aim) {
          one.fade = one.aim > one.fade ? Math.min(one.fade + step, 1) : Math.max(one.fade - step, 0);
          isFading = changed = true;
        }
        if (one.aim === 0 && one.fade === 0) {
          leaving.delete(one);
          one.sprite.destroy();
          continue;
        }
        one.lit = shows(one.spot.size * scale, one.lit, READABLE.least, READABLE.most);
        if (switchOn(one, still ? Infinity : passed)) isFading = changed = true;
        one.sprite.alpha = strengthOf(one.spot, one.isSnowy, scale) * one.fade * one.glow;
        one.sprite.visible = one.sprite.alpha > 0.01;
      }
      changed ||= isMoved;
      if (freeze(day)) isFading = true;
      for (const [list, { least, from: smallest, to: largest }, most] of [[engraved.seas, SEAS, 0.95], [engraved.outside, OUTSIDE, 0.95]] as const) {
        for (const one of list) {
          const pixels = one.label.size * scale;
          one.lit = shows(pixels, one.lit, least) && one.due === one.water;
          if (switchOn(one, still || isFirst ? Infinity : passed)) isFading = changed = true;
          const { sprite } = one;
          sprite.visible = one.glow > 0;
          if (!sprite.visible) continue;
          sprite.alpha = one.glow * most;
          sprite.scale.set(one.scale * grownBy(pixels, smallest, largest));
        }
      }
      const isSearching = naming !== null || search !== null || waiting.size > 0 || (isNew && !isDue);

      // While the map rests, armies that march by are no reason to look for room in every frame.
      // Names of countries only follow after a zoom. Until then, no city is written over them.
      const isUnsettled = !still && time - restsSince < UNSETTLED;
      const at = [camera.x, camera.y, scale, camera.bend, view.width, view.height, resolution, shapes, scene.selected, isUnsettled];
      const rests = at.every((part, i) => part === place[i]);
      const waits = rests && !isMoved && !still && time - laidOut < REST;
      if (!waits) {
        [laidOut, place] = [time, at];
        wanted = findPlaces(scene, resolution, graphics.formations, day, time, !rests, isUnsettled);
      }

      // Names come and go softly. What fades out stays where its spot on the map is.
      let moving = waits || isSearching || isFading || isUnsettled || isWaiting;
      for (const [key, { texture, x, y }] of wanted) {
        const before = shown.get(key);
        // While the map rests, a name does not jump: it fades out here and comes back there.
        const jumps = before !== undefined && rests && !still && Math.hypot(before.x - x, before.y - y) > 3;
        if (jumps) ghosts.push({ ...before, aim: 0 });
        if (before && !jumps) [before.texture, before.x, before.y, before.aim] = [texture, x, y, 1];
        else shown.set(key, { texture, x, y, alpha: 0, aim: 1 });
      }
      if (!rests) ghosts.length = 0;
      const step = still ? 1 : passed / (rests ? FADE.resting : FADE.moving);
      pool.begin();
      for (const [key, name] of shown) {
        if (!wanted.has(key)) name.aim = 0;
        name.alpha = name.aim > name.alpha ? Math.min(name.alpha + step, 1) : Math.max(name.alpha - step * 1.6, name.aim);
        if (name.alpha !== name.aim) moving = true;
        if (name.texture.destroyed || (name.alpha <= 0 && name.aim === 0)) {
          shown.delete(key);
          continue;
        }
        const dot = key.startsWith('mark') && isFar(camera) ? 0.8 : 1;
        pool.take(name.texture, Math.round(name.x * resolution) / resolution, Math.round(name.y * resolution) / resolution, dot / resolution, name.alpha);
      }
      for (let i = ghosts.length - 1; i >= 0; i--) {
        const { texture, x, y, alpha } = ghosts[i]!;
        const left = alpha - step * 1.6;
        if (left <= 0 || texture.destroyed) {
          ghosts.splice(i, 1);
          continue;
        }
        ghosts[i]!.alpha = left;
        moving = true;
        pool.take(texture, Math.round(x * resolution) / resolution, Math.round(y * resolution) / resolution, 1 / resolution, left);
      }
      pool.end();
      keepCities(shapes, isFar(camera) ? seenGoals(scene) : []);
      return { more: moving, drawing: changed };
    },
  };

  /** The cities that decide the campaign, with what shows of each. What fades out counts no more, and what waits for room not yet. */
  function seenGoals({ shapes, world, camera }: WorldScene): SeenCity[] {
    return [...goalCities(world)].map((id) => {
      const city = toScreen(camera, shapes.regions.get(id)!.city);
      const [star, name] = [shown.get(`mark ${id}`), shown.get(`region ${id}`)].map((one) => (one && one.aim > 0 && one.alpha > 0 ? { x: one.x - city.x, y: one.y - city.y } : null));
      return { id, boxes: [...(star ? [around(star.x, star.y, STAR, STAR)] : []), ...(name ? [boxOf(t(`region.${id}`), 'goal', name.x, name.y)] : [])] };
    });
  }

  /** Every name that has room, and the mark and the plate of its place. */
  function findPlaces(scene: WorldScene, resolution: number, formations: boolean, day: number, time: number, atOnce: boolean, isUnsettled: boolean): Map<string, Wanted> {
    const { state, shapes, world, camera, view, player } = scene;
    const { scale } = camera;
    const far = isFar(camera);
    const goals = goalCities(world);
    const { vital, capitals } = ranksOf(state, world, shapes);
    const counters = countersAt(scene);
    const rooms = roomsOn(scene, formations);
    /** The counter that stands in each province, and its room. From far away only those with a model have one. */
    const crowded = new Map<string, { at: Point; room: Rect | undefined }>();
    counters.forEach(({ next, province, at }, i) => {
      if (next === null && !crowded.has(province)) crowded.set(province, { at, room: far ? undefined : rooms[i] });
    });
    const wanted = new Map<string, Wanted>();
    const onScreen = ({ x, y }: { x: number; y: number }, rim = 80) => x > -rim && y > -rim && x < view.width + rim && y < view.height + rim;
    const taken = createField();
    /** The part of it that nothing may ever be written on. */
    const kept = createField();
    /** Everything that the marks of gl/marks.ts keep clear of. */
    const everything: Rect[] = [];
    const take = (box: Rect) => {
      taken.add(box);
      kept.add(box);
      everything.push(box);
    };
    /** Letters of countries and seas. Nothing that has another place to go to is written on them. */
    const letters = createField();
    const addLetters = ({ x, y }: Point, all: readonly Rect[], grown: number): void => {
      for (const letter of all) {
        const [across, down] = [(letter.x + letter.width / 2 - x) * grown, (letter.y + letter.height / 2 - y) * grown];
        const middle = toScreen(camera, { x: x + across, y: y + down });
        if (!onScreen(middle, 200)) continue;
        const box = around(middle.x, middle.y, letter.width * grown * scale + 2 * BESIDE, letter.height * grown * scale + BESIDE);
        letters.add(box);
        everything.push(box);
      }
    };
    for (const { lit, spot } of written.values()) if (lit) addLetters(spot.at, spot.letters, 1);
    for (const [list, { from: smallest, to: largest }] of [[engraved.seas, SEAS], [engraved.outside, OUTSIDE]] as const) {
      for (const { lit, label: { at, letters: all, size } } of list) if (lit) addLetters(at, all, grownBy(size * scale, smallest, largest));
    }
    const before = stays;
    [stays, isWaiting] = [new Map(), false];
    /** Where names are now. Others may pass over them only if they have no other place, or one that moves would make the next one move. */
    const held = createField();
    // Plates make way for names.
    if (!atOnce) for (const [key, { place: spot }] of before) if (spot && !key.startsWith('plate')) held.add(spot.box);
    /** Dots of places. No name lies on that of another one. */
    const dots = createField();
    /** Whether nothing else is there, apart from the place's own star. */
    const isFree = (box: Rect, own: Rect | null) => !taken.isHit(box, own);
    /** The same, and no letters of a country either. */
    const isClear = (box: Rect, own: Rect | null, dot: Rect | null = null) => isFree(box, own) && !letters.isHit(box, null) && !dots.isHit(box, dot);
    /** The same, but it may cover the soldiers of a counter, as long as its number can be read. */
    const isNearlyFree = (box: Rect, own: Rect | null) => !kept.isHit(box, own);
    /**
     * Puts something where it was, as long as nothing lies there, or else at the first of its places where `tests` find room: one
     * test after the other, each for all places. With `isLast` it shows in any case, and one that `hurries` does not wait. Returns where it is.
     */
    const settle = (key: string, places: readonly Place[], tests: readonly ((place: Place) => boolean)[], isLast = false, hurries = false): Place | null => {
      const old = before.get(key);
      const stay = stayOrGo(old, {
        state: (now) => (!places.some(({ x, y }) => Math.hypot(x - now.x, y - now.y) < STRAY) ? 'astray' : tests[0]!(now) ? 'free' : 'covered'),
        find(first) {
          // On a map that moves, the same side as before. On one that rests, the very same spot.
          const same = first === null ? undefined : atOnce ? places.find(({ side }) => side === first.side) : first;
          const isApart = (spot: Place): boolean => atOnce || hurries || !held.isHit(spot.box, old?.place?.box ?? null);
          for (const test of tests) {
            if (same && test(same)) return same;
            const found = places.find((spot) => test(spot) && isApart(spot));
            if (found) return found;
          }
          return isLast ? places[0]! : null;
        },
      }, time, atOnce || hurries);
      stays.set(key, stay);
      if (stay.since !== null) isWaiting = true;
      return stay.place;
    };
    /** `lead` is room in front of the name. */
    const placeOf = (text: string, style: Style, x: number, y: number, side: number, star: Point, lead = 0): Place => {
      const box = boxOf(text, style, x, y);
      return { x, y, side, box: lead === 0 ? box : { ...box, x: box.x - lead / 2, width: box.width + lead }, star };
    };
    const show = (key: string, texture: () => Texture, { x, y }: Point): void => {
      if (onScreen({ x, y })) wanted.set(key, { texture: texture(), x, y });
    };
    // What stands on the map keeps its size where the world is bent, so its middle counts.
    const boxOnScreen = ({ x, y, width, height }: Rect): Rect => {
      const middle = toScreen(camera, { x: x + width / 2, y: y + height / 2 });
      return { x: middle.x - (width * scale) / 2, y: middle.y - (height * scale) / 2, width: width * scale, height: height * scale };
    };
    const isNear = (box: Rect) => meet(box, { x: -200, y: -200, width: view.width + 400, height: view.height + 400 });
    const pieces = rooms.map(boxOnScreen).filter(isNear);
    for (const box of pieces) {
      everything.push(box);
      taken.add(box);
      kept.add(plateIn(box));
    }
    /** How battles go, and the numbers of armies. */
    const badges = marksOn(scene).map(boxOnScreen).filter(isNear);
    for (const group of state.groups) {
      const spot = group.side === player && badgeSpot(state, shapes, group);
      if (spot) badges.push(boxOnScreen(armyRoom(shapes, group, spot, scale)));
    }
    for (const box of badges) take(box);
    /**
     * A star with its name beside it, on whichever side there is room. The star only leaves its city when something lies on it, and
     * then by no more than it has to, so nobody has to search for the city of a name.
     */
    const putGoal = (id: string, text: string, spot: Point): void => {
      const half = widthOf(text, 'goal') / 2;
      const beside: readonly (readonly [number, number])[] = [
        [half + 11, 0], [-half - 11, 0], [0, -15], [0, 15], [half + 6, -11], [half + 6, 11], [-half - 6, -11], [-half - 6, 11],
      ];
      const starAt = ({ x, y }: Point): Rect => around(x, y, STAR, STAR);
      // Nobody moves a star that can be seen where it is.
      const steps = kept.isHit(starAt(spot), null) ? STEPS_ASIDE : STEPS_ASIDE.slice(0, 1);
      const places = steps.flatMap(([dx, dy], i) => beside.map(([nx, ny], k) => placeOf(text, 'goal', spot.x + dx + nx, spot.y + dy + ny, i * beside.length + k, { x: spot.x + dx, y: spot.y + dy })));
      const isSeen = ({ star }: Place): boolean => !kept.isHit(starAt(star), null);
      const clear = (place: Place): boolean => isSeen(place) && isClear(place.box, null);
      const tests = isUnsettled ? [clear] : [clear, (place: Place) => isSeen(place) && isFree(place.box, null), (place: Place) => isSeen(place) && isNearlyFree(place.box, null)];
      const found = settle(`region ${id}`, places, tests, !isUnsettled);
      const star = found?.star ?? spot;
      take(starAt(star));
      show(`mark ${id}`, () => markOf(3, true, resolution), star);
      if (!found) return;
      take(found.box);
      show(`region ${id}`, () => write(text, 'goal', resolution), found);
    };
    const weight = (id: string) => (goals.has(id) ? 1000 : 0) + (vital.has(id) ? 500 : 0) + (crowded.has(id) ? 50 : 0) + (state.factories[id] ?? 0);
    const hasPlates = !far && scale > 0.62;
    const isNamed = namedAt(scale, state, world, shapes);
    const near = [...shapes.regions.keys()].filter((id) => (isNamed(id) || (!far && scene.selected === id)) && onScreen(toScreen(camera, shapes.regions.get(id)!.city), 160 + 200 * scale));
    const places = near.toSorted((a, b) => weight(b) - weight(a)).flatMap((id) => {
      const shape = shapes.regions.get(id)!;
      const goal = goals.has(id);
      const apart = far || Math.hypot(shape.city.x - shape.center.x, shape.city.y - shape.center.y) > APART;
      const army = apart ? undefined : crowded.get(id);
      const busy = army !== undefined;
      const spot = toScreen(camera, army?.at ?? (apart ? shape.city : shape.center));
      /** The room of the army that stands there, above and below the spot. */
      const own = army?.room && boxOnScreen(army.room);
      if (!onScreen(spot, 160)) return [];
      // The mark would hide how many units a counter has that stands on the place, or lie under a badge.
      const size = starSize(world.scenario.provinces[id]?.points);
      const mark = around(spot.x, spot.y, starRoom(size, goal), starRoom(size, goal));
      const over = busy ? undefined : (pieces.find((box) => meet(plateIn(box), mark)) ?? badges.find((box) => meet(box, mark)));
      // An army that belongs to another province can stand on the dot as well.
      const guest = busy ? undefined : pieces.find((box) => meet(box, mark));
      // No name may cover the star of another place.
      const star = goal && !busy && !over && !far ? mark : null;
      if (star) take(star);
      if (!busy && !guest && !star) dots.add(mark);
      const [head, foot] = own ? [spot.y - own.y, own.y + own.height - spot.y + PLATE / 2 + 1] : [0, 0];
      return [{ id, goal, size, busy, spot, mark, star, own, over, guest, head, foot, factories: state.factories[id] ?? 0 }];
    });
    for (const { id, goal, size, busy, spot, mark, star, own, over, guest, head, foot, factories } of places) {
      const above = busy ? head + 7 : goal ? 14 : 12;
      const isVital = vital.has(id) || (!far && scene.selected === id);
      const [text, style] = [t(`region.${id}`), goal ? 'goal' : factories > 0 || capitals.has(id) ? 'city' : 'place'] as const;
      // Whoever stands on the city hides its star, so that goes in front of the name.
      const lead = (goal || size > 0) && (busy || over || guest) ? starRoom(size, goal) + 1 : 0;
      const half = (widthOf(text, style) + lead) / 2;
      if (goal && !busy && (far || over)) {
        putGoal(id, text, spot);
        continue;
      }
      // Above the place or, for one that matters, below it: under an army there is room for the plate in between.
      const below = busy ? foot + (hasPlates ? PLATE + 2 : 2) : above;
      const ways: (readonly [number, number])[] = [[0, -above], [0, below]];
      // To the right and left of the dot, or of the army that stands on it
      const besideOf = ({ x, y, width, height }: Rect): void => {
        for (const dy of [y + height / 2 - spot.y, y + height - 6 - spot.y]) ways.push([x + width + half + 5 - spot.x, dy], [x - half - 5 - spot.x, dy]);
      };
      if (own) besideOf(own);
      else if (!busy) ways.push([half + 9, 0], [-half - 9, 0]);
      if (guest && (factories > 0 || isVital)) ways.push([0, guest.y - 9 - spot.y], [0, guest.y + guest.height + PLATE + 9 - spot.y]);
      if (isVital) {
        if (guest) besideOf(guest);
        for (const dy of [-above, below]) ways.push([half * 0.8 + 8, dy], [-half * 0.8 - 8, dy]);
        for (const dy of [-above - 15, below + 15]) ways.push([0, dy], [half * 0.8 + 8, dy], [-half * 0.8 - 8, dy]);
      }
      const clear = ({ box }: Place): boolean => isClear(box, star, mark);
      const tests = isVital && !isUnsettled ? [clear, ({ box }: Place) => isFree(box, star), ({ box }: Place) => isNearlyFree(box, star)] : [clear];
      const found = settle(`region ${id}`, ways.map(([dx, dy], i) => placeOf(text, style, spot.x + dx, spot.y + dy, i, spot, lead)), tests, isVital && !isUnsettled);
      if (found) {
        take(found.box);
        show(`region ${id}`, () => write(text, style, resolution), { x: found.x + lead / 2, y: found.y });
        if (lead > 0) show(`mark ${id}`, () => markOf(size, goal, resolution), { x: found.box.x + 2 + lead / 2, y: found.y - 0.5 });
      }
      // A city without a name still has its dot, or nobody would know where its factories are.
      const dotted = goal || (found && !guest) || (factories > 0 && isFree(mark, star));
      if (!busy && !over && dotted && lead === 0) {
        show(`mark ${id}`, () => markOf(size, goal, resolution), spot);
        everything.push(mark);
      }
    }
    for (const { country, at } of shapes.abroad) {
      if (!(country in sideLook)) continue;
      const spot = toScreen(camera, at);
      if (scale <= 0.16 || !onScreen(spot)) continue;
      const name = t(`side.${country}`);
      const found = settle(`abroad ${country}`, [placeOf(name, 'abroad', spot.x, spot.y, 0, spot)], [({ box }) => isClear(box, null)]);
      if (!found) continue;
      take(found.box);
      show(`abroad ${country}`, () => write(name, 'abroad', resolution), found);
    }
    // Plates come after the names, and only where they cover neither those nor the numbers of an army.
    if (hasPlates) for (const { id, busy, spot, mark, star, guest, foot, factories } of places) {
      const coming = state.training.filter((order) => order.region === id).length;
      if ((factories === 0 && coming === 0) || !onScreen(spot)) continue;
      const wide = plateWidth(factories, coming);
      // The name may have gone to where the plate was.
      const hasMoved = stays.get(`region ${id}`)?.place?.side !== before.get(`region ${id}`)?.place?.side;
      const beside = wide / 2 + 10;
      // Under the army or a little to the side. Without one under the dot, next to it just below or above the name, or beyond the name
      const spots: [number, number][] = busy ? [[0, foot], [10, foot], [-10, foot]]
        : [
          [0, 15], [beside, 3], [-beside, 3], ...(guest ? [[0, guest.y + guest.height + PLATE / 2 + 1 - spot.y] as [number, number]] : []),
          [beside, -3], [-beside, -3], [0, 28], [0, -15],
        ];
      const found = settle(`plate ${id}`, spots.map(([dx, dy], side) => ({ x: spot.x + dx, y: spot.y + dy, side, star: spot, box: around(spot.x + dx, spot.y + dy, wide, PLATE) })), [({ box }) => isClear(box, star, mark), ({ box }) => isFree(box, star)], false, hasMoved);
      if (!found) continue;
      take(found.box);
      show(`plate ${id}`, () => plateOf(factories, coming, resolution), found);
    }
    const starAt = starsOf(world, shapes);
    if (share('mainTowns', scale) > 0) for (const { name, at, important } of shapes.towns) {
      const spot = toScreen(camera, at);
      if (!(important || share('towns', scale) > 0) || !onScreen(spot)) continue;
      const size = starAt(at);
      const dot = around(spot.x, spot.y, starRoom(size), starRoom(size));
      const beside = widthOf(name, 'town') / 2 + 8;
      const style = isSnowyAt(shapes, day, at) ? 'snowy' : 'town';
      const ways: readonly (readonly [number, number])[] = [[0, -10], [0, 11], [beside, 0], [-beside, 0]];
      const found = settle(`town ${name}`, ways.map(([dx, dy], side) => placeOf(name, style, spot.x + dx, spot.y + dy, side, spot)), [({ box }) => isFree(dot, null) && isClear(box, null)]);
      if (!found) continue;
      take(found.box);
      show(`town ${name}`, () => write(name, style, resolution), found);
      show(`mark ${name}`, () => markOf(size, false, resolution), spot);
      everything.push(dot);
    }
    // From far away the few great cities have a star before they have a name.
    if (far && share('bigStars', scale) > 0) for (const [id, { city }] of shapes.regions) {
      const size = starSize(world.scenario.provinces[id]?.points);
      if (size < 3 || goals.has(id) || isNamed(id)) continue;
      const spot = toScreen(camera, city);
      const mark = around(spot.x, spot.y, starRoom(size), starRoom(size));
      if (!onScreen(spot) || !isClear(mark, null)) continue;
      take(mark);
      show(`mark ${id}`, () => markOf(size, false, resolution), spot);
    }
    keepWritten(shapes, everything);

    return wanted;
  }
}
