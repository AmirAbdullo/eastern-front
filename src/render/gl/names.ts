import { Container, Sprite, type Texture } from 'pixi.js';
import { factorySymbol, sideLook } from '../../../data/look';
import { t } from '../../text';
import type { Rect } from '../camera';
import { meet } from '../layer';
import { goalCities, isFar } from '../overview';
import { gather } from '../stands';
import { FONT, outlineOf, PIECE, plateIn } from '../pieces';
import { badgeBox, badgeSpot } from '../plans';
import { toScreen } from '../camera';
import { countersOn, marksOn, pieceSize, type WorldScene } from '../worldView';
import type { Bakery } from './bakery';
import type { FrameInfo, MapLayer } from './frame';
import { countryLabels, seaLabels, SERIF, type MapLabel } from './labels';
import { createPool } from './pool';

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
/** From these zooms on there is room for the towns that matter, and for all of them. */
const [CLOSE, CLOSER] = [0.95, 1.35];
/** Farther than this from where the armies stand, a city has its name for itself. */
const APART = 30;
/** Width and height of the star of a goal. */
const STAR = 16;
/** The same of the ring of every other town. */
const DOT = 8;
/** Height of a plate with factories. */
const PLATE = 14;

type Style = 'city' | 'place' | 'goal' | 'town' | 'abroad';
const styles: Readonly<Record<Style, { font: string; size: number; color: string; halo: string; spacing: string }>> = {
  goal: { font: `700 SIZE ${FONT}`, size: 15, color: '#ffe9b0', halo: 'rgba(18, 14, 6, 0.95)', spacing: '0.3px' },
  city: { font: `650 SIZE ${FONT}`, size: 13.5, color: '#fbf4e0', halo: 'rgba(18, 16, 8, 0.92)', spacing: '0.3px' },
  place: { font: `500 SIZE ${FONT}`, size: 12.5, color: '#ece4cc', halo: 'rgba(20, 18, 10, 0.8)', spacing: '0.3px' },
  town: { font: `italic 400 SIZE ${SERIF}`, size: 10.5, color: '#e6dcc0', halo: 'rgba(20, 18, 10, 0.75)', spacing: '0.2px' },
  abroad: { font: `italic 400 SIZE ${SERIF}`, size: 14, color: '#e9dfc4', halo: 'rgba(30, 26, 14, 0.6)', spacing: '1.5px' },
};

const around = (x: number, y: number, width: number, height: number): Rect => ({ x: x - width / 2, y: y - height / 2, width, height });

const paper = document.createElement('canvas').getContext('2d')!;
const widths = new Map<string, number>();

interface Shown {
  readonly texture: Texture;
  x: number;
  y: number;
  alpha: number;
  aim: number;
}

export function createNames(bakery: Bakery): Names {
  const large = new Container();
  const small = new Container();
  const pool = createPool();
  small.addChild(pool.container);
  const [seas, countries] = [new Container(), new Container()];
  large.addChild(seas, countries);
  let from: readonly unknown[] = [];
  const shown = new Map<string, Shown>();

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
    const { font, size, color, halo, spacing } = styles[style];
    return bakery.get(`name ${style} ${resolution} ${text}`, (widthOf(text, style) + 14) * resolution, (size * 1.5 + 8) * resolution, (ctx) => {
      ctx.scale(resolution, resolution);
      ctx.font = font.replace('SIZE', `${size}px`);
      ctx.letterSpacing = spacing;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = halo;
      ctx.shadowBlur = 4 * resolution;
      ctx.strokeStyle = halo;
      ctx.lineWidth = 2.6;
      ctx.strokeText(text, 0, 0);
      ctx.shadowColor = 'transparent';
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

  function place(container: Container, labels: readonly MapLabel[]): void {
    for (const old of container.removeChildren()) old.destroy();
    for (const { texture, at, scale, size } of labels) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      sprite.position.set(at.x, at.y);
      sprite.scale.set(scale);
      sprite.label = String(size);
      container.addChild(sprite);
    }
  }

  return {
    drawing: large,
    screen: small,
    destroy() {
      for (const container of [large, small]) container.destroy({ children: true });
    },
    update(scene, { resolution, still, passed }) {
      const { state, shapes, world, camera, view, player } = scene;
      const { scale } = camera;
      const now = [shapes, state.owners, world];
      if (now[0] !== from[0]) place(seas, seaLabels(shapes));
      const changed = now.some((part, i) => part !== from[i]);
      if (changed) place(countries, countryLabels(state, shapes, world));
      from = now;
      const close = 1 - 0.62 * smooth(0.42, 0.72, scale);
      for (const [container, most] of [[seas, 0.85], [countries, close]] as const) {
        for (const sprite of container.children) {
          const pixels = Number(sprite.label) * scale;
          sprite.alpha = smooth(6.5, 11, pixels) * (1 - smooth(75, 170, pixels)) * most;
          sprite.visible = sprite.alpha > 0.01;
        }
      }

      const far = isFar(camera);
      const goals = goalCities(world);
      const counters = gather(scene.stands, scale);
      const crowded = new Set(counters.filter(({ next }) => next === null).map(({ province }) => province));
      const wanted = new Map<string, { texture: Texture; x: number; y: number }>();
      const taken: Rect[] = [];
      /** The part of it that nothing may ever be written on. */
      const kept: Rect[] = [];
      const take = (box: Rect) => {
        taken.push(box);
        kept.push(box);
      };
      const onScreen = ({ x, y }: { x: number; y: number }, rim = 80) => x > -rim && y > -rim && x < view.width + rim && y < view.height + rim;
      /** Whether nothing else is there, apart from the place's own star. */
      const isFree = (box: Rect, own: Rect | null) => !taken.some((other) => other !== own && meet(other, box));
      /** The same, but it may cover the soldiers of a counter, as long as its number can be read. */
      const isNearlyFree = (box: Rect, own: Rect | null) => !kept.some((other) => other !== own && meet(other, box));
      const put = (key: string, text: string, style: Style, x: number, y: number, always = false, own: Rect | null = null, free = isFree): boolean => {
        const box = around(x, y, widthOf(text, style) + 4, styles[style].size * 1.05);
        if (!always && !free(box, own)) return false;
        take(box);
        if (onScreen({ x, y })) wanted.set(key, { texture: write(text, style, resolution), x, y });
        return true;
      };
      const size = pieceSize(scale) * scale;
      const boxOnScreen = ({ x, y, width, height }: Rect): Rect => ({ ...toScreen(camera, { x, y }), width: width * scale, height: height * scale });
      const isNear = (box: Rect) => meet(box, { x: -200, y: -200, width: view.width + 400, height: view.height + 400 });
      const pieces = countersOn(scene).map(boxOnScreen).filter(isNear);
      taken.push(...pieces);
      kept.push(...pieces.map(plateIn));
      for (const box of marksOn(scene).map(boxOnScreen).filter(isNear)) take(box);
      for (const group of state.groups) {
        const spot = group.side === player && badgeSpot(state, shapes, group);
        if (spot) take(boxOnScreen(badgeBox(spot, scale)));
      }
      const weight = (id: string) => (goals.has(id) ? 100 : 0) + (crowded.has(id) ? 50 : 0) + (state.factories[id] ?? 0);
      // With the whole world on the screen there is only room for countries.
      const list = far ? (scale > 0.1 ? [...goals] : []) : [...shapes.regions.keys()];
      const near = list.filter((id) => onScreen(toScreen(camera, shapes.regions.get(id)!.city), 160 + 200 * scale));
      const places = near.toSorted((a, b) => weight(b) - weight(a)).flatMap((id) => {
        const shape = shapes.regions.get(id)!;
        const goal = goals.has(id);
        const apart = far || Math.hypot(shape.city.x - shape.center.x, shape.city.y - shape.center.y) > APART;
        const busy = crowded.has(id) && !apart;
        const spot = toScreen(camera, apart ? shape.city : shape.center);
        if (!onScreen(spot, 160)) return [];
        // The mark would hide how many units a counter has that stands on the place.
        const mark = around(spot.x, spot.y, goal ? STAR : DOT, goal ? STAR : DOT);
        const over = busy ? undefined : pieces.find((box) => meet(plateIn(box), mark));
        // An army that belongs to another province can stand on the dot as well.
        const guest = busy ? undefined : pieces.find((box) => meet(box, mark));
        // No name may cover the star of another place.
        const star = goal && !busy && !over ? mark : null;
        if (star) take(star);
        return [{ id, goal, busy, spot, star, over, guest, factories: state.factories[id] ?? 0 }];
      });
      // The middle of a plate right under an army
      const { y: top, height } = outlineOf({ x: 0, y: 0 }, size);
      const foot = top + height + PLATE / 2 + 1;
      for (const { id, goal, busy, spot, star, over, guest, factories } of places) {
        const above = busy ? (PIECE / 2 + 1) * size + 8 : goal ? 14 : 12;
        const important = !far && (goal || scene.selected === id);
        const [text, style] = [t(`region.${id}`), goal ? 'goal' : factories > 0 ? 'city' : 'place'] as const;
        const half = widthOf(text, style) / 2;
        if (goal && over) {
          // The star stands beside the name then, and both above or below the counter, whichever is closer and free.
          const boxAt = (y: number) => around(spot.x, y, 2 * half + STAR + 6, STAR);
          const ways = [over.y - 9, over.y + over.height + 9].toSorted((a, b) => Math.abs(a - spot.y) - Math.abs(b - spot.y));
          const y = ways.find((way) => isFree(boxAt(way), null)) ?? ways.find((way) => isNearlyFree(boxAt(way), null)) ?? ways[0]!;
          put(`region ${id}`, text, style, spot.x + STAR / 2, y, true);
          const beside = { x: spot.x - half - 2, y: y - 1 };
          take(around(beside.x, beside.y, STAR, STAR));
          if (onScreen(beside)) wanted.set(`mark ${id}`, { texture: markOf(true, resolution), ...beside });
          continue;
        }
        // Above the place or, for one that matters, below it: under an army there is room for the plate in between.
        const below = busy ? foot + PLATE + 2 : above;
        const ways = star || important || factories > 0 ? [-above, below] : [-above];
        // Or around the army that stands on it
        if (guest && factories > 0) ways.push(guest.y - 9 - spot.y, guest.y + guest.height + PLATE + 9 - spot.y);
        const write = (free: typeof isFree, always = false) => ways.some((dy) => put(`region ${id}`, text, style, spot.x, spot.y + dy, always, star, free));
        const written = write(isFree) || ((star !== null || important) && write(isNearlyFree)) || (important && write(isFree, true));
        // A city without a name still has its dot, or nobody would know where its factories are.
        const dotted = goal || (written && !guest) || (factories > 0 && isFree(around(spot.x, spot.y, DOT, DOT), star));
        if (!busy && !over && dotted && onScreen(spot)) wanted.set(`mark ${id}`, { texture: markOf(goal, resolution), ...spot });
      }
      for (const { country, at } of shapes.abroad) {
        if (!(country in sideLook)) continue;
        const spot = toScreen(camera, at);
        if (scale > 0.16 && onScreen(spot)) put(`abroad ${country}`, t(`side.${country}`), 'abroad', spot.x, spot.y);
      }
      // Plates come after the names, and only where they cover neither those nor the numbers of an army.
      if (!far && scale > 0.62) for (const { id, busy, spot, star, guest, factories } of places) {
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
      if (scale > CLOSE) for (const { name, at, important } of shapes.towns) {
        const spot = toScreen(camera, at);
        if ((important || scale > CLOSER) && onScreen(spot) && isFree(around(spot.x, spot.y, DOT, DOT), null) && put(`town ${name}`, name, 'town', spot.x, spot.y - 9)) {
          wanted.set(`mark ${name}`, { texture: markOf(false, resolution), ...spot });
        }
      }

      // Names come and go softly. What fades out stays where its spot on the map is.
      let moving = false;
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
}
