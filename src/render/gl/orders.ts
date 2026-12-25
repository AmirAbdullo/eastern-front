import { Container, Graphics } from 'pixi.js';
import { sideLook } from '../../../data/look';
import type { Point } from '../../core/hex';
import { toScreen } from '../camera';
import { isFar } from '../overview';
import { FONT, PIECE } from '../pieces';
import { BADGE, badgeSize, colorOf, evened, frontLines, marchesOf, meanOf, middleOf, placeBadges } from '../plans';
import { wayThrough } from '../regionShapes';
import { countersOn, marksOn, pieceSize, type WorldScene } from '../worldView';
import { bow, drawInkArrow, drawMarch, drawStaffLine, smoothLine } from './arrows';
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

export function createOrders(bakery: Bakery): Orders {
  const [plans, moves] = [new Graphics(), new Graphics()];
  const container = new Container();
  container.addChild(plans, moves);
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

  /** Returns whether there are any. */
  function drawMoves(scene: WorldScene, zoom: number, time: number | null): boolean {
    const { state, shapes, drawn, path, camera } = scene;
    moves.clear();
    const reach = (PIECE / 2) * pieceSize(camera.scale);
    const marches = marchesOf(scene, isFar(camera));
    for (const { side, points, count, picked, attacks, joins } of marches) {
      if (camera.scale < 0.13 && !picked) continue;
      const color = picked ? PENCIL : sideLook[side]!.color;
      if (attacks !== null) drawInkArrow(moves, bow(points[0]!, points[1]!), { width: 10 * zoom, color, gap: state.battles[attacks] ? reach * 0.5 : 0, rim: picked ? '#3a2f08' : '#f6ecd2' });
      else drawMarch(moves, points.length === 2 ? bow(points[0]!, points[1]!, 0.05) : smoothLine(points), Math.min(9 + count * 0.25, 14) * zoom, color, time === null ? 0 : time * 0.22, !joins);
    }
    if (drawn.length > 0) drawStaffLine(moves, evened(wayThrough(shapes, drawn)), PENCIL, 6 * zoom, true, null);
    if (path.length > 1) {
      const points = evened(wayThrough(shapes, path));
      drawInkArrow(moves, points.length === 2 ? bow(points[0]!, points[1]!, 0.05) : smoothLine(points), { width: 8 * zoom, color: PENCIL, rim: '#2c2408' });
    }
    return marches.length > 0 || drawn.length > 0 || path.length > 1;
  }

  let moved = false;

  return {
    drawing: container,
    top: badges.container,
    destroy() {
      for (const part of [container, badges.container]) part.destroy({ children: true });
    },
    update(scene, { resolution, time }) {
      const { state, shapes, player, group, camera } = scene;
      // Seen from far away, lines and arrows would be too thin, and close up too thick.
      const zoom = Math.max(Math.min(0.85 / camera.scale, 0.55 / camera.scale + 0.35), 0.6);
      const step = Math.round(Math.log(zoom) / Math.log(1.08));
      const wide = 1.08 ** step;
      const now = [state.groups, state.holders, state.wars, shapes, player, group, step];
      const planned = now.some((part, i) => part !== known[i]);
      if (planned) drawPlans(scene, wide);
      known = now;
      // Arrows are drawn anew each time, and so is the empty map after the last one.
      const before = moved;
      moved = drawMoves(scene, wide, time);
      badges.begin();
      const spots = placeBadges(scene, countersOn(scene), marksOn(scene));
      for (const army of state.groups) {
        const spot = spots.get(army.id);
        if (!spot) continue;
        const { x, y } = toScreen(camera, spot);
        badges.take(badgeOf(army.number, colorOf(army), army.id === group, resolution), x, y, badgeSize(camera.scale) / resolution);
      }
      badges.end();
      return { more: false, drawing: planned || moved || before };
    },
  };
}
