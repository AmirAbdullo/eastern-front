import { Container, Sprite, type Texture } from 'pixi.js';
import { factorySymbol, sideLook } from '../../../data/look';
import { climateAt } from '../../../data/map/climate';
import { t } from '../../text';
import type { Point } from '../../core/hex';
import { heightOf, placeOn } from '../battle/season';
import type { Rect } from '../camera';
import { meet } from '../layer';
import { roomsOn } from '../formations';
import { share } from '../lod';
import { goalCities, isFar } from '../overview';
import { gather } from '../stands';
import { FONT, plateIn } from '../pieces';
import { badgeBox, badgeSpot } from '../plans';
import { toScreen } from '../camera';
import type { WorldShapes } from '../regionShapes';
import { marksOn, type WorldScene } from '../worldView';
import type { Bakery } from './bakery';
import type { FrameInfo, MapLayer } from './frame';
import { abroadLabels, countryNames, isPainted, pictureOf, seaLabels, SERIF, sweepPictures, type CountryName, type MapLabel } from './labels';
import { createPool } from './pool';
import { besides, bestSpot, coverOf, isApart, mostHidden, worthUnder, type Cover, type Spot, type Thing } from './spread';

/* Everything written on the map. Large names belong to the land and grow with it; names of places keep their size on the screen. */

export interface Names extends MapLayer {
  /** Names of countries and seas. */
  readonly drawing: Container;
  /** Names of places. */
  readonly screen: Container;
  /** Comes after the orders: names keep clear of the numbers of armies. */
  update(scene: WorldScene, frame: FrameInfo): ReturnType<MapLayer['update']>;
}

const smooth = (from: number, to: number, x: number): number => {
  const part = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return part * part * (3 - 2 * part);
};

/** A name fades in or out over this many milliseconds. */
const FADE = 180;
/** Farther than this from where the armies stand, a city has its name for itself. */
const APART = 30;
/** Width and height of the star of a goal. */
const STAR = 16;
/** The same of the ring of every other town. */
const DOT = 8;
/** Where the star of a goal goes when something lies on its city: the closest places first, 24 pixels away at most. */
const STEPS_ASIDE: readonly (readonly [number, number])[] = [[0, 0], ...[10, 17, 24].flatMap((far) =>
  [0, 180, 90, 270, 45, 135, 225, 315].map((turn): [number, number] => [Math.round(far * Math.cos((turn * Math.PI) / 180)), Math.round(far * Math.sin((turn * Math.PI) / 180))]))];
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
  readonly texture: Texture;
  x: number;
  y: number;
  alpha: number;
  aim: number;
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
/** Letters of a country that are paler than this are only a part of the ground, and cities may be written on them. */
const FAINT = 0.3;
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
/** Names of countries look for their places for so many milliseconds in one frame. */
const PATIENCE = 2;
/** Letters of a country are readable from this size on. Smaller names do not show at all. */
const READABLE = 12.5;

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
  fade: number;
  aim: 0 | 1;
}

/** How much shows of letters that are so many pixels high. */
function strengthOf({ size }: Spot, isSnowy: boolean, scale: number): number {
  const pixels = size * scale;
  // Close up the land is what counts, and giant letters are paler on it. Small ones still have to be read: far behind a front, they
  // say whose land it is.
  const pale = 0.12 + 0.38 * smooth(42, 95, pixels);
  const close = 1 - (isSnowy ? pale * 0.6 : pale) * smooth(0.42, 0.78, scale);
  return smooth(READABLE - 1, READABLE + 0.5, pixels) * (1 - smooth(110, 180, pixels)) * close;
}

export function createNames(bakery: Bakery): Names {
  const large = new Container();
  const small = new Container();
  const pool = createPool();
  small.addChild(pool.container);
  const [seas, outside, countries] = [new Container(), new Container(), new Container()];
  large.addChild(seas, outside, countries);
  let from: readonly unknown[] = [];
  const shown = new Map<string, Shown>();
  /** Which name each sprite of a sea or of a land outside the war shows. */
  const engraved = new WeakMap<object, MapLabel>();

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
  /** The same for most letters of a name. */
  const isInSnow = (shapes: WorldShapes, day: number, { letters }: Spot): boolean =>
    letters.filter(({ x, y, width, height }) => isSnowyAt(shapes, day, { x: x + width / 2, y: y + height / 2 })).length * 2 >= letters.length;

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

  /** The mark of a town: a ring, or a star where the campaign is decided. */
  const markOf = (goal: boolean, resolution: number): Texture => bakery.get(`mark ${goal} ${resolution}`, 26 * resolution, 26 * resolution, (ctx) => {
    ctx.scale(resolution, resolution);
    ctx.beginPath();
    if (goal) {
      for (let i = 0; i < 10; i++) {
        const [r, turn] = [i % 2 === 0 ? 7.6 : 3.3, (i * Math.PI) / 5 - Math.PI / 2];
        ctx.lineTo(Math.cos(turn) * r, Math.sin(turn) * r);
      }
      ctx.closePath();
    } else ctx.arc(0, 0, 3.1, 0, Math.PI * 2);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = 3 * resolution;
    ctx.strokeStyle = '#1c170b';
    ctx.lineWidth = goal ? 2.6 : 3;
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = goal ? '#e3b75c' : '#fbf4e0';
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

  function put(container: Container, { texture, at, scale }: Pick<MapLabel, 'texture' | 'at' | 'scale'>): Sprite {
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.position.set(at.x, at.y);
    sprite.scale.set(scale);
    container.addChild(sprite);
    return sprite;
  }
  function putAll(container: Container, labels: Iterable<MapLabel>): void {
    for (const old of container.removeChildren()) old.destroy();
    for (const label of labels) engraved.set(put(container, label), label);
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
    // From far away the world is bent, and lands near its rim are smaller than on the flat map. What stands on them is not.
    const wider = 1 + 0.15 * camera.rim;
    const sized = ({ x, y, width, height }: Rect, weight: number): Thing =>
      ({ x: x - (width * (wider - 1)) / 2, y: y - (height * (wider - 1)) / 2, width: width * wider, height: height * wider, weight });
    const spot = ({ x, y }: Point, box: Rect, weight: number): Thing =>
      sized({ x: x + box.x / scale, y: y + box.y / scale, width: box.width / scale, height: box.height / scale }, weight);
    const rooms = roomsOn(scene, formations);
    const things = [...rooms, ...marksOn(scene)].map((box) => sized(box, HIDES));
    for (const group of state.groups) {
      const at = group.side === player && badgeSpot(state, shapes, group);
      if (at) things.push(sized(badgeBox(at, scale), HIDES));
    }
    const armies = new Map<string, Rect>();
    if (!far) gather(scene.stands, scale).forEach(({ next, province }, i) => { if (next === null && !armies.has(province)) armies.set(province, rooms[i]!); });
    const goals = goalCities(world);
    for (const id of far ? goals : shapes.regions.keys()) {
      const { city, center } = shapes.regions.get(id)!;
      const goal = goals.has(id);
      const at = far || Math.hypot(city.x - center.x, city.y - center.y) > APART ? city : center;
      const wide = widthOf(t(`region.${id}`), goal ? 'goal' : 'city');
      const army = at === center ? armies.get(id) : undefined;
      if (army) {
        // The factories are under the army, and the name is above it or under both.
        const middle = { x: army.x + army.width / 2, y: army.y };
        const foot = { ...middle, y: army.y + army.height };
        things.push(spot(foot, around(0, PLATE / 2, 40, PLATE + 2), 1), spot(foot, around(0, PLATE + 8, wide, 14), 0.95), spot(middle, around(0, -7, wide, 14), 0.3));
        continue;
      }
      if (goal) things.push(spot(at, around(0, 0, STAR, STAR), HIDES));
      // From far away the name of a goal can go around its star. Close up, others are above their dot, with factories below.
      if (far) things.push(spot(at, around(0, 0, wide * 1.4, 38), 0.35));
      else things.push(spot(at, around(0, 6, 36, 28), 0.95), spot(at, around(0, -12, wide, 14), 0.5));
    }
    const main = share('mainTowns', scale) > 0;
    if (main) for (const { name, at, important } of shapes.towns) {
      if (important || share('towns', scale) > 0) things.push(spot(at, around(0, -5, widthOf(name, 'town'), 24), 0.5));
    }
    return things;
  }

  /** Looks where each name should be now. `atOnce`: whoever finds a better place goes there, also when only armies have moved. */
  function* look(scene: WorldScene, day: number, formations: boolean, atOnce: boolean, time: number): Generator<void> {
    const { shapes, camera, view } = scene;
    const { scale } = camera;
    const things = thingsOn(scene, formations);
    const [cover, hiding]: [Cover, Cover] = [coverOf(things, 160 / scale), coverOf(things.filter(({ weight }) => weight === HIDES).map((thing) => ({ ...thing, weight: 1 })), 160 / scale)];
    // With the whole world on the screen, a name that is cut off at its edge cannot be read by moving the map a little.
    const seen = ({ letters }: Spot): number => (camera.rim < 0.5 ? 1 : letters.filter(({ x, y, width, height }) => {
      const at = toScreen(camera, { x: x + width / 2, y: y + height / 2 });
      return at.x > 14 && at.y > 14 && at.x < view.width - 14 && at.y < view.height - 14;
    }).length / letters.length);
    const taken = new Map<string, Point[]>();
    for (const name of names) {
      const { key, text, spots, repeats, giant } = name;
      const old = written.get(key);
      const near = repeats === null ? [] : (taken.get(text) ?? []);
      const isClear = ({ at }: Spot): boolean => repeats === null || near.every((other) => isApart(other, at, repeats.width));
      const now = old && isClear(old.spot) ? old.spot : null;
      // A name that would be too small to read is worth nothing, wherever it is.
      const worth = (spot: Spot): number => (isClear(spot) ? worthUnder(cover, spot) * (0.3 + 0.7 * seen(spot)) * (0.02 + 0.98 * smooth(READABLE - 1, READABLE + 1.5, spot.size * scale)) * (1 - 0.7 * smooth(70, 150, spot.size * scale)) : -1);
      const isCalm = !atOnce && time - (since.get(key) ?? -Infinity) < CALM;
      let best = isCalm ? now : bestSpot(spots, now, atOnce ? BETTER.zoomed : BETTER.marched, worth);
      if (best && best !== now) best = bestSpot(besides(best).map(name.again).filter((spot) => spot !== null), best, 1, worth);
      if (now && best !== now && !atOnce && !wishes.has(key)) {
        // It may be an army on its march.
        wishes.add(key);
        best = now;
      } else wishes.delete(key);
      waiting.delete(key);
      if (best && best.size * scale < READABLE - 1) best = null;
      if (best && giant === 0 && !isCalm && mostHidden(hiding, best) > (now ? HIDDEN.goes : HIDDEN.comes)) best = null;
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
      const sprite = put(countries, { ...pictureOf(next.name, next.spot, next.isSnowy), at: next.spot.at });
      written.set(key, { ...next, sprite, fade: isFirst ? 1 : 0, aim: 1 });
      changed = true;
    }
    if (changed) sweepPictures(new Set([...seas.children, ...outside.children, ...countries.children].map((sprite) => (sprite as Sprite).texture)));
    return changed;
  }

  let wanted = new Map<string, Wanted>();
  /** On which side of its place each name was, and at which zoom. While that stays the same, it does not change sides without need. */
  let sides = new Map<string, number>();
  let sidesAt = 0;
  /** When the names were given their places, and for which part of the map. */
  let laidOut = -Infinity;
  let place: readonly unknown[] = [];

  return {
    drawing: large,
    screen: small,
    destroy() {
      for (const container of [large, small]) container.destroy({ children: true });
    },
    update(scene, { resolution, still, passed, graphics, now: time, sky: { day } }) {
      const { state, shapes, world, camera, view } = scene;
      const { scale } = camera;
      const now = [shapes, state.owners, world];
      const isFirst = now[0] !== from[0];
      if (isFirst) {
        putAll(seas, seaLabels(shapes));
        putAll(outside, abroadLabels(shapes));
        written.clear();
        since.clear();
        checked = null;
        leaving.clear();
        for (const old of countries.removeChildren()) old.destroy();
      }
      let changed = now.some((part, i) => part !== from[i]);
      if (changed) rename(countryNames(state, shapes, world));
      from = now;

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
      // Not all in one frame, unless nobody has seen the map yet.
      const until = performance.now() + PATIENCE;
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
        one.sprite.alpha = strengthOf(one.spot, one.isSnowy, scale) * one.fade;
        one.sprite.visible = one.sprite.alpha > 0.01;
      }
      changed ||= isMoved;
      for (const [container, least, most] of [[seas, 6.5, 0.85], [outside, 9.5, 0.9]] as const) {
        for (const sprite of container.children) {
          const pixels = engraved.get(sprite)!.size * scale;
          sprite.alpha = smooth(least, 11, pixels) * (1 - smooth(75, 170, pixels)) * most;
          sprite.visible = sprite.alpha > 0.01;
        }
      }
      const isSearching = search !== null || waiting.size > 0 || (isNew && !isDue);

      // While the map rests, armies that march by are no reason to look for room in every frame.
      const at = [camera.x, camera.y, scale, camera.bend, view.width, view.height, resolution, shapes, scene.selected];
      const waits = !isMoved && !still && time - laidOut < REST && at.every((part, i) => part === place[i]);
      if (!waits) [laidOut, place] = [time, at];
      if (!waits) wanted = findPlaces(scene, resolution, graphics.formations, day);

      // Names come and go softly. What fades out stays where its spot on the map is.
      let moving = waits || isSearching || isFading;
      for (const [key, { texture, x, y }] of wanted) {
        const before = shown.get(key);
        if (before && before.texture === texture) [before.x, before.y, before.aim] = [x, y, 1];
        else shown.set(key, { texture, x, y, alpha: before?.alpha ?? 0, aim: 1 });
      }
      pool.begin();
      for (const [key, name] of shown) {
        if (!wanted.has(key)) name.aim = 0;
        const step = still ? 1 : passed / FADE;
        name.alpha = name.aim > name.alpha ? Math.min(name.alpha + step, 1) : Math.max(name.alpha - step * 1.6, name.aim);
        if (name.alpha !== name.aim) moving = true;
        if (name.alpha <= 0 && name.aim === 0) {
          shown.delete(key);
          continue;
        }
        if (name.texture.destroyed) {
          shown.delete(key);
          continue;
        }
        const dot = key.startsWith('mark') && isFar(camera) ? 0.8 : 1;
        pool.take(name.texture, Math.round(name.x * resolution) / resolution, Math.round(name.y * resolution) / resolution, dot / resolution, name.alpha);
      }
      pool.end();
      return { more: moving, drawing: changed };
    },
  };

  /** Every name that has room, and the mark and the plate of its place. */
  function findPlaces(scene: WorldScene, resolution: number, formations: boolean, day: number): Map<string, Wanted> {
    const { state, shapes, world, camera, view, player } = scene;
    const { scale } = camera;
    const far = isFar(camera);
    const goals = goalCities(world);
    const counters = gather(scene.stands, scale);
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
    const take = (box: Rect) => {
      taken.add(box);
      kept.add(box);
    };
    /** Letters of countries. Nothing that has another place to go to is written on them. */
    const letters = createField();
    for (const one of written.values()) {
      if (strengthOf(one.spot, one.isSnowy, scale) < FAINT) continue;
      for (const { x, y, width, height } of one.spot.letters) {
        const middle = toScreen(camera, { x: x + width / 2, y: y + height / 2 });
        if (onScreen(middle, 200)) letters.add(around(middle.x, middle.y, width * scale, height * scale));
      }
    }
    // While only armies move, names stay on the side where they are.
    const before = scale === sidesAt ? sides : new Map<string, number>();
    [sides, sidesAt] = [new Map(), scale];
    /** Whether nothing else is there, apart from the place's own star. */
    const isFree = (box: Rect, own: Rect | null) => !taken.isHit(box, own);
    /** The same, and no letters of a country either. */
    const isClear = (box: Rect, own: Rect | null) => isFree(box, own) && !letters.isHit(box, null);
    /** The same, but it may cover the soldiers of a counter, as long as its number can be read. */
    const isNearlyFree = (box: Rect, own: Rect | null) => !kept.isHit(box, own);
    const put = (key: string, text: string, style: Style, x: number, y: number, always = false, own: Rect | null = null, free = isFree): boolean => {
      const box = around(x, y, widthOf(text, style) + 4, styles[style].size * 1.05);
      if (!always && !free(box, own)) return false;
      take(box);
      if (onScreen({ x, y })) wanted.set(key, { texture: write(text, style, resolution), x, y });
      return true;
    };
    // What stands on the map keeps its size where the world is bent, so its middle counts.
    const boxOnScreen = ({ x, y, width, height }: Rect): Rect => {
      const middle = toScreen(camera, { x: x + width / 2, y: y + height / 2 });
      return { x: middle.x - (width * scale) / 2, y: middle.y - (height * scale) / 2, width: width * scale, height: height * scale };
    };
    const isNear = (box: Rect) => meet(box, { x: -200, y: -200, width: view.width + 400, height: view.height + 400 });
    const pieces = rooms.map(boxOnScreen).filter(isNear);
    for (const box of pieces) {
      taken.add(box);
      kept.add(plateIn(box));
    }
    /** How battles go, and the numbers of armies. */
    const badges = marksOn(scene).map(boxOnScreen).filter(isNear);
    for (const group of state.groups) {
      const spot = group.side === player && badgeSpot(state, shapes, group);
      if (spot) badges.push(boxOnScreen(badgeBox(spot, scale)));
    }
    for (const box of badges) take(box);
    /** Tries some places in turn, and first the one where the name was. */
    const tryEach = (key: string, ways: readonly (readonly [number, number])[], write: (dx: number, dy: number) => boolean): boolean => {
      const last = before.get(key);
      const order = ways.map((_, i) => i);
      if (last !== undefined && last < ways.length) order.unshift(last);
      return order.some((i) => {
        if (!write(...ways[i]!)) return false;
        sides.set(key, i);
        return true;
      });
    };
    /**
     * A star with its name beside it, on whichever side there is room. The star only leaves its city when something lies on it, and
     * then by no more than it has to, so nobody has to search for the city of a name.
     */
    const putGoal = (id: string, text: string, spot: Point): void => {
      const half = widthOf(text, 'goal') / 2;
      const beside: readonly (readonly [number, number])[] = [
        [half + 11, 0], [-half - 11, 0], [0, -15], [0, 15], [half + 6, -11], [half + 6, 11], [-half - 6, -11], [-half - 6, 11],
      ];
      const starAt = ([dx, dy]: readonly [number, number]) => around(spot.x + dx, spot.y + dy, STAR, STAR);
      const nameAt = ([dx, dy]: readonly [number, number], [nx, ny]: readonly [number, number]) => around(spot.x + dx + nx, spot.y + dy + ny, 2 * half + 4, styles.goal.size * 1.05);
      const last = before.get(id);
      // Nobody moves a star that can be seen where it is.
      const steps = kept.isHit(starAt([0, 0]), null) ? STEPS_ASIDE : STEPS_ASIDE.slice(0, 1);
      const all = steps.flatMap((step, i) => beside.map((side, k) => ({ step, side, number: i * beside.length + k })));
      if (last !== undefined && last < all.length) all.unshift(all[last]!);
      const found = all.find(({ step, side }) => !kept.isHit(starAt(step), null) && isClear(nameAt(step, side), null))
        ?? all.find(({ step, side }) => !kept.isHit(starAt(step), null) && isFree(nameAt(step, side), null))
        ?? all.find(({ step, side }) => !kept.isHit(starAt(step), null) && isNearlyFree(nameAt(step, side), null))
        ?? all.find(({ number }) => number === 0)!;
      sides.set(id, found.number);
      const star = { x: spot.x + found.step[0], y: spot.y + found.step[1] };
      take(starAt(found.step));
      take(nameAt(found.step, found.side));
      if (onScreen(star)) wanted.set(`mark ${id}`, { texture: markOf(true, resolution), ...star });
      const at = { x: star.x + found.side[0], y: star.y + found.side[1] };
      if (onScreen(at)) wanted.set(`region ${id}`, { texture: write(text, 'goal', resolution), ...at });
    };
    const weight = (id: string) => (goals.has(id) ? 100 : 0) + (crowded.has(id) ? 50 : 0) + (state.factories[id] ?? 0);
    // With the whole world on the screen there is only room for countries.
    const list = far ? (scale > 0.1 ? [...goals] : []) : [...shapes.regions.keys()];
    const near = list.filter((id) => onScreen(toScreen(camera, shapes.regions.get(id)!.city), 160 + 200 * scale));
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
      const mark = around(spot.x, spot.y, goal ? STAR : DOT, goal ? STAR : DOT);
      const over = busy ? undefined : (pieces.find((box) => meet(plateIn(box), mark)) ?? badges.find((box) => meet(box, mark)));
      // An army that belongs to another province can stand on the dot as well.
      const guest = busy ? undefined : pieces.find((box) => meet(box, mark));
      // No name may cover the star of another place.
      const star = goal && !busy && !over && !far ? mark : null;
      if (star) take(star);
      const [head, foot] = own ? [spot.y - own.y, own.y + own.height - spot.y + PLATE / 2 + 1] : [0, 0];
      return [{ id, goal, busy, spot, star, over, guest, head, foot, factories: state.factories[id] ?? 0 }];
    });
    for (const { id, goal, busy, spot, star, over, guest, head, foot, factories } of places) {
      const above = busy ? head + 7 : goal ? 14 : 12;
      const important = !far && (goal || scene.selected === id);
      const [text, style] = [t(`region.${id}`), goal ? 'goal' : factories > 0 ? 'city' : 'place'] as const;
      const half = widthOf(text, style) / 2;
      if (goal && !busy && (far || over)) {
        putGoal(id, text, spot);
        continue;
      }
      // Above the place or, for one that matters, below it: under an army there is room for the plate in between.
      const below = busy ? foot + PLATE + 2 : above;
      const ways: [number, number][] = [[0, -above], [0, below]];
      if (!busy) ways.push([half + 9, 0], [-half - 9, 0]);
      // Or around the army that stands on it
      if (guest && factories > 0) ways.push([0, guest.y - 9 - spot.y], [0, guest.y + guest.height + PLATE + 9 - spot.y]);
      const write = (free: typeof isFree, always = false) => tryEach(id, ways, (dx, dy) => put(`region ${id}`, text, style, spot.x + dx, spot.y + dy, always, star, free));
      const written = write(isClear) || ((star !== null || important || factories > 0) && write(isFree)) || ((star !== null || important) && write(isNearlyFree)) || (important && write(isFree, true));
      // A city without a name still has its dot, or nobody would know where its factories are.
      const dotted = goal || (written && !guest) || (factories > 0 && isFree(around(spot.x, spot.y, DOT, DOT), star));
      if (!busy && !over && dotted && onScreen(spot)) wanted.set(`mark ${id}`, { texture: markOf(goal, resolution), ...spot });
    }
    for (const { country, at } of shapes.abroad) {
      if (!(country in sideLook)) continue;
      const spot = toScreen(camera, at);
      if (scale > 0.16 && onScreen(spot)) put(`abroad ${country}`, t(`side.${country}`), 'abroad', spot.x, spot.y, false, null, isClear);
    }
    // Plates come after the names, and only where they cover neither those nor the numbers of an army.
    if (!far && scale > 0.62) for (const { id, busy, spot, star, guest, foot, factories } of places) {
      const coming = state.training.filter((order) => order.region === id).length;
      if ((factories === 0 && coming === 0) || !onScreen(spot)) continue;
      const wide = plateWidth(factories, coming);
      const beside = wide / 2 + 10;
      // Under the army or a little to the side. Without one under the dot, next to it just below or above the name, or beyond the name
      const spots: [number, number][] = busy ? [[0, foot], [10, foot], [-10, foot]]
        : [
          [0, 15], [beside, 3], [-beside, 3], ...(guest ? [[0, guest.y + guest.height + PLATE / 2 + 1 - spot.y] as [number, number]] : []),
          [beside, -3], [-beside, -3], [0, 28], [0, -15],
        ];
      for (const [dx, dy] of spots) {
        const [x, y] = [spot.x + dx, spot.y + dy];
        const box = around(x, y, wide, PLATE);
        if (!isFree(box, star)) continue;
        take(box);
        wanted.set(`plate ${id} ${factories} ${coming}`, { texture: plateOf(factories, coming, resolution), x, y });
        break;
      }
    }
    if (share('mainTowns', scale) > 0) for (const { name, at, important } of shapes.towns) {
      const spot = toScreen(camera, at);
      if (!(important || share('towns', scale) > 0) || !onScreen(spot) || !isFree(around(spot.x, spot.y, DOT, DOT), null)) continue;
      const beside = widthOf(name, 'town') / 2 + 8;
      const style = isSnowyAt(shapes, day, at) ? 'snowy' : 'town';
      if (tryEach(`town ${name}`, [[0, -10], [0, 11], [beside, 0], [-beside, 0]], (dx, dy) => put(`town ${name}`, name, style, spot.x + dx, spot.y + dy, false, null, isClear))) {
        wanted.set(`mark ${name}`, { texture: markOf(false, resolution), ...spot });
      }
    }

    return wanted;
  }
}
