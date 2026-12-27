import { Container, Graphics, GraphicsContext } from 'pixi.js';
import { sideLook } from '../../../data/look';
import { climateAt } from '../../../data/map/climate';
import { locate } from '../../../data/map/projection';
import type { ArmyGroup } from '../../core/campaign/types';
import type { Point } from '../../core/hex';
import { toScreen } from '../camera';
import { roomsOn } from '../formations';
import { share } from '../lod';
import { FONT, PIECE } from '../pieces';
import { BANNER, BANNER_HIGH, drawBanner, type Banner } from '../banners';
import { BADGE, badgeSize, bannersAt, colorOf, evened, frontLines, marchesOf, meanOf, middleOf, placeBadges } from '../plans';
import { wayThrough } from '../regionShapes';
import { marksOn, pieceSize, type WorldScene } from '../worldView';
import { bow, drawInkArrow, drawStaffLine, drawTrail, drawWedge, smoothLine, trailOf, type Trail } from './arrows';
import type { Bakery } from './bakery';
import type { FrameInfo, MapLayer } from './frame';
import { createPool } from './pool';

/* Orders on the map: attacks, marches, the plans of armies, and what the player is drawing. */

export interface Orders extends MapLayer {
  /** Arrows and lines. */
  readonly drawing: Container;
  /** The numbers of the armies. */
  readonly top: Container;
  update(scene: WorldScene, frame: FrameInfo): ReturnType<MapLayer['update']>;
}

const PENCIL = '#ffe14d';

/**
 * An arrow is drawn anew when its way is off by more than this many pixels. An army walks on in every frame, and what is new
 * about its way lies under its own counter.
 */
const NEW = 0.6;

/** The arrow of one march. What is costly about it, its line, stays until something about it changes. */
interface Ink {
  readonly line: Graphics;
  readonly wedges: Container;
  points: readonly Point[];
  /** Everything else that its line depends on. */
  look: string;
  size: number;
  trail: Trail | null;
  /** How white the land is along it, on this day. */
  snow: readonly number[];
  day: number;
}

/** At so many places along a march somebody looks whether there is snow. */
const LOOKS = 5;
/** Snow comes and goes over weeks, so these many days are soon enough. */
const DAYS = 4;
/** Most of the land that armies march through is about as high as this, in meters. */
const PLAINS = 150;

/** While the map rests, the numbers of armies look for other places so often, in milliseconds. */
const REST = 100;
/** Banners and numbers of armies come in so many milliseconds. */
const COMES = 200;

export function createOrders(bakery: Bakery): Orders {
  const [plans, moves, pencil] = [new Graphics(), new Container(), new Graphics()];
  const container = new Container();
  container.addChild(plans, moves, pencil);
  const badges = createPool();
  let known: readonly unknown[] = [];

  const badgeOf = (number: number, color: string, picked: boolean, resolution: number) =>
    bakery.get(`army ${number} ${color} ${picked} ${resolution}`, 44 * resolution, 44 * resolution, (ctx) => {
      ctx.scale(resolution, resolution);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
      ctx.shadowBlur = 5 * resolution;
      ctx.beginPath();
      ctx.roundRect(-BADGE / 2, -BADGE / 2, BADGE, BADGE, 4);
      ctx.fillStyle = '#1b1e19';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = picked ? PENCIL : '#d9b36a';
      ctx.lineWidth = picked ? 3 : 1.6;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillRect(-11.5, 6.5, 23, 5);
      ctx.fillStyle = '#fff6df';
      ctx.font = `800 17px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(number), 0, -2.4);
    });

  /** Organization in so many steps, or each hour would need another picture. */
  const bannerOf = (army: ArmyGroup, { units, order }: Banner, picked: boolean, resolution: number) => {
    const step = Math.round(order * 12) / 12;
    return bakery.get(`banner ${army.number} ${units} ${step} ${picked} ${resolution}`, (BANNER + 7) * resolution, (BANNER_HIGH + 7) * resolution, (ctx) => {
      ctx.scale(resolution, resolution);
      drawBanner(ctx, army, colorOf(army), { units, order: step }, picked);
    }, `banner ${army.id}`);
  };

  function drawPlans({ state, shapes, player, group: open }: WorldScene, zoom: number): void {
    plans.clear();
    for (const group of state.groups) {
      const { plan, running } = group;
      if (group.side !== player || !plan) continue;
      const color = colorOf(group);
      const lines = frontLines(state, shapes, group);
      const middle = middleOf(lines);
      const points = evened(wayThrough(shapes, plan.provinces));
      const look = { width: (group.id === open ? 17 : 14) * zoom, color, alpha: running ? 1 : 0.8, hollow: !running };
      if (plan.type === 'line') {
        drawStaffLine(plans, points, color, 6 * zoom, running, middle);
        if (middle) drawInkArrow(plans, bow(middle, meanOf(points)), { ...look, gap: 6 * zoom });
      } else {
        const far = (at: Point) => Math.hypot(at.x - points[0]!.x, at.y - points[0]!.y);
        const start = lines.map((line) => line[Math.floor(line.length / 2)]!).toSorted((a, b) => far(a) - far(b))[0] ?? middle;
        if (start) drawInkArrow(plans, points.length === 1 ? bow(start, points[0]!) : smoothLine([start, ...points]), look);
      }
    }
  }

  /** The arrows by the keys of their marches, in the order in which they lie on each other. */
  let inks = new Map<string, Ink>();
  /** How far the wedges have run along their marches, counted in the room between two of them. */
  let run = 0;
  /** What the player draws right now, as text. Empty means nothing. */
  let penciled = '';
  /** A wedge in each color. */
  const wedges = new Map<string, GraphicsContext>();
  const wedgeOf = (color: string): GraphicsContext => {
    let wedge = wedges.get(color);
    if (!wedge) {
      wedges.set(color, (wedge = new GraphicsContext()));
      drawWedge(wedge, color);
    }
    return wedge;
  };

  const isNear = (a: readonly Point[], b: readonly Point[], reach: number): boolean =>
    a.length === b.length && a.every(({ x, y }, i) => Math.abs(x - b[i]!.x) < reach && Math.abs(y - b[i]!.y) < reach);

  /** How white the land is along a way, from its start to its end. */
  const snowAlong = ({ origin }: WorldScene['shapes'], points: readonly Point[], day: number): number[] => Array.from({ length: LOOKS }, (_, i) => {
    const far = ((points.length - 1) * i) / (LOOKS - 1);
    const [a, b] = [points[Math.floor(far)]!, points[Math.ceil(far)]!];
    const [lon, lat] = locate(origin.x + a.x + (b.x - a.x) * (far % 1), origin.y + a.y + (b.y - a.y) * (far % 1));
    return climateAt(lon, lat, PLAINS, day).snow;
  });

  /** Draws the marches of which something is new. Returns whether there was any: that costs a new picture of all lines on the map. */
  function drawMoves(scene: WorldScene, zoom: number, { area: { left, top, width, height }, sky }: FrameInfo, ran: boolean): boolean {
    const { state, shapes, drawn, path, camera } = scene;
    const reach = (PIECE / 2) * pieceSize(camera.scale);
    const shown = share('marches', camera.scale);
    const marches = marchesOf(scene, shown === 0).filter(({ picked }) => picked || camera.scale >= 0.13);
    const day = Math.round(sky.day / DAYS) * DAYS;
    let fresh = marches.length !== inks.size;
    const kept = new Map<string, Ink>();
    for (const { key, side, points, count, picked, attacks, joins } of marches) {
      const color = picked ? PENCIL : sideLook[side]!.color;
      const isFought = attacks !== null && state.battles[attacks] !== undefined;
      const size = attacks !== null ? 10 * zoom : Math.min(9 + count * 0.25, 14) * zoom;
      const gap = isFought ? reach * 0.5 : 0;
      const look = `${color} ${attacks} ${size} ${gap} ${joins} ${shapes.width}`;
      const known = inks.get(key);
      const ink: Ink = known ?? { line: new Graphics(), wedges: new Container(), points: [], look: '', size, trail: null, snow: [], day: -1 };
      kept.set(key, ink);
      inks.delete(key);
      const isNew = look !== ink.look || !isNear(points, ink.points, NEW / camera.scale);
      let isSnowNew = false;
      if (attacks === null && (isNew || day !== ink.day)) {
        const snow = snowAlong(shapes, points, day);
        isSnowNew = snow.some((white, i) => Math.abs(white - (ink.snow[i] ?? -1)) > 0.1);
        if (isSnowNew) ink.snow = snow;
        ink.day = day;
      }
      if (isNew || isSnowNew) {
        fresh = true;
        ink.line.clear();
        [ink.look, ink.points, ink.size] = [look, points, size];
        if (attacks !== null) {
          drawInkArrow(ink.line, bow(points[0]!, points[1]!), { width: size, color, gap, rim: picked ? '#3a2f08' : '#f6ecd2' });
          ink.trail = null;
        } else {
          const line = points.length === 2 ? bow(points[0]!, points[1]!, 0.05) : smoothLine(points);
          const { snow } = ink;
          drawTrail(ink.line, line, size, picked, (part) => {
            const [i, more] = [Math.min(Math.floor(part * (LOOKS - 1)), LOOKS - 2), (part * (LOOKS - 1)) % 1];
            return snow[i]! + (snow[i + 1]! - snow[i]!) * more;
          });
          ink.trail = trailOf(line, size);
        }
      }
      // Arrows of marches come up little by little as the map comes closer.
      ink.line.alpha = ink.wedges.alpha = picked || attacks !== null ? 1 : shown;
      let used = 0;
      const spots = ink.wedges.children as Graphics[];
      for (const { at, turn, large, alpha } of ink.trail?.wedges(run, !joins, picked) ?? []) {
        // Marches go through half the world, and most of it is not on the screen.
        const rim = 2 * size;
        if (at.x < left - rim || at.y < top - rim || at.x > left + width + rim || at.y > top + height + rim) continue;
        const wedge = spots[used] ?? ink.wedges.addChild(new Graphics(wedgeOf(color)));
        used++;
        wedge.context = wedgeOf(color);
        wedge.position.set(at.x, at.y);
        wedge.rotation = turn;
        wedge.scale.set(size * large);
        wedge.alpha = alpha;
        wedge.visible = true;
        fresh ||= ran;
      }
      for (let i = used; i < spots.length; i++) spots[i]!.visible = false;
    }
    fresh ||= inks.size > 0;
    for (const { line, wedges: old } of inks.values()) {
      line.destroy();
      old.destroy({ children: true });
    }
    inks = kept;
    const order = [...kept.values()].flatMap(({ line, wedges: own }) => [line, own]);
    if (order.length !== moves.children.length || order.some((part, i) => part !== moves.children[i])) {
      moves.removeChildren();
      if (order.length > 0) moves.addChild(...order);
      fresh = true;
    }
    return drawPencil(shapes, drawn, path, zoom) || fresh;
  }

  /** What the player is drawing, and the way to the province under the cursor. */
  function drawPencil(shapes: WorldScene['shapes'], drawn: readonly string[], path: readonly string[], zoom: number): boolean {
    const now = drawn.length > 0 || path.length > 1 ? JSON.stringify([drawn, path, zoom, shapes.width]) : '';
    if (now === penciled) return false;
    penciled = now;
    pencil.clear();
    if (drawn.length > 0) drawStaffLine(pencil, evened(wayThrough(shapes, drawn)), PENCIL, 6 * zoom, true, null);
    if (path.length > 1) {
      const points = evened(wayThrough(shapes, path));
      drawInkArrow(pencil, points.length === 2 ? bow(points[0]!, points[1]!, 0.05) : smoothLine(points), { width: 8 * zoom, color: PENCIL, rim: '#2c2408' });
    }
    return true;
  }

  /** Whether armies show as banners, and since when. */
  let far: { readonly is: boolean; readonly since: number } | null = null;
  let badged: { since: number; scale: number; groups: unknown; shapes: unknown; spots: ReadonlyMap<string, Point> } =
    { since: -Infinity, scale: 0, groups: null, shapes: null, spots: new Map() };

  return {
    drawing: container,
    top: badges.container,
    destroy() {
      for (const part of [container, badges.container]) part.destroy({ children: true });
      for (const wedge of wedges.values()) wedge.destroy();
    },
    update(scene, frame) {
      const { resolution, still, passed, graphics, now: time } = frame;
      const { state, shapes, player, group, camera } = scene;
      // Seen from far away, lines and arrows would be too thin, and close up too thick.
      const zoom = Math.max(Math.min(0.85 / camera.scale, 0.55 / camera.scale + 0.35), Math.min(1.32 / camera.scale, 0.6));
      const step = Math.round(Math.log(zoom) / Math.log(1.08));
      const wide = 1.08 ** step;
      const now = [state.groups, state.holders, state.wars, shapes, player, group, step];
      const planned = now.some((part, i) => part !== known[i]);
      if (planned) drawPlans(scene, wide);
      known = now;
      // Nobody marches while the clock of the campaign stands still.
      const before = run;
      if (still) run = 0;
      else if (scene.when.running) run = (run + passed * 0.00022) % 1;
      const moved = drawMoves(scene, wide, frame, run !== before);
      badges.begin();
      // Armies that march by are no reason to look for room in every frame.
      const waits = !still && time - badged.since < REST && badged.scale === camera.scale && badged.groups === state.groups && badged.shapes === shapes;
      if (!waits) {
        badged = { since: time, scale: camera.scale, groups: state.groups, shapes, spots: placeBadges(scene, roomsOn(scene, graphics.formations), marksOn(scene)) };
      }
      const { spots } = badged;
      const banners = bannersAt(shapes);
      const isBanner = banners.size > 0;
      if (far?.is !== isBanner) far = { is: isBanner, since: far && !still ? time : -Infinity };
      const shown = Math.min((time - far.since) / COMES, 1);
      for (const army of state.groups) {
        const spot = spots.get(army.id);
        if (!spot) continue;
        const { x, y } = toScreen(camera, spot);
        const banner = banners.get(army.id);
        if (banner) {
          const snap = (value: number) => Math.round(value * resolution) / resolution;
          badges.take(bannerOf(army, banner, army.id === group, resolution), snap(x), snap(y), 1 / resolution, shown);
        } else badges.take(badgeOf(army.number, colorOf(army), army.id === group, resolution), x, y, badgeSize(camera.scale) / resolution, shown);
      }
      badges.end();
      return { more: waits || shown < 1, drawing: planned || moved };
    },
  };
}
