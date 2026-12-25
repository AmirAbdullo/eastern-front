import { Container, Graphics } from 'pixi.js';
import { sideLook } from '../../../data/look';
import type { Point } from '../../core/hex';
import { toScreen } from '../camera';
import { isFar } from '../overview';
import { FONT, PIECE } from '../pieces';
import { badgeSpot, colorOf, frontLines, meanOf, middleOf } from '../plans';
import { wayThrough } from '../regionShapes';
import { pieceSize, type WorldScene } from '../worldView';
import { bow, drawInkArrow, drawStaffLine, drawWedges, smoothLine } from './arrows';
import type { Bakery } from './bakery';
import { createPool } from './pool';

/* Orders on the map: attacks, marches, the plans of armies, and what the player is drawing. */

export interface Orders {
  /** Arrows and lines, in map units. */
  readonly container: Container;
  /** The numbers of the armies, in pixels of the screen. */
  readonly badges: Container;
  update(scene: WorldScene, resolution: number, time: number | null): void;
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
      ctx.roundRect(-13, -13, 26, 26, 4);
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
      const points = wayThrough(shapes, plan.provinces);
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

  function drawMoves({ state, shapes, stands, player, chosen, drawn, path, camera }: WorldScene, zoom: number, time: number | null): void {
    moves.clear();
    const far = isFar(camera);
    const reach = (PIECE / 2) * pieceSize(camera.scale);
    for (const stand of stands) {
      if (stand.next === null || !(stand.fighting || stand.side === player)) continue;
      const picked = stand.units.some(({ id }) => chosen.has(id));
      if (far && !picked && !stand.fighting) continue;
      if (far && camera.scale < 0.13 && !picked) continue;
      const color = picked ? PENCIL : sideLook[stand.side]!.color;
      const longest = stand.units.reduce((a, b) => (b.path.length > a.path.length ? b : a));
      const points = wayThrough(shapes, stand.fighting ? [stand.next] : longest.path, stand.at);
      if (stand.fighting) drawInkArrow(moves, bow(points[0]!, points[1]!), { width: 10 * zoom, color, gap: state.battles[stand.next] ? reach * 0.5 : 0, rim: picked ? '#3a2f08' : '#f6ecd2' });
      else drawWedges(moves, points.length === 2 ? bow(points[0]!, points[1]!, 0.05) : smoothLine(points), 11 * zoom, color, time === null ? 0 : time * 0.45);
    }
    if (drawn.length > 0) drawStaffLine(moves, wayThrough(shapes, drawn), PENCIL, 6 * zoom, true, null);
    if (path.length > 1) {
      const points = wayThrough(shapes, path);
      drawInkArrow(moves, points.length === 2 ? bow(points[0]!, points[1]!, 0.05) : smoothLine(points), { width: 8 * zoom, color: PENCIL, rim: '#2c2408' });
    }
  }

  return {
    container,
    badges: badges.container,
    update(scene, resolution, time) {
      const { state, shapes, player, group, camera, stands, chosen, drawn, path } = scene;
      // Seen from far away, lines and arrows would be too thin, and close up too thick.
      const zoom = Math.max(Math.min(0.85 / camera.scale, 0.55 / camera.scale + 0.35), 0.6);
      const step = Math.round(Math.log(zoom) / Math.log(1.08));
      const wide = 1.08 ** step;
      const now = [state.groups, state.holders, state.wars, shapes, player, group, step];
      if (now.some((part, i) => part !== known[i])) drawPlans(scene, wide);
      known = now;
      const some = drawn.length > 0 || path.length > 1 || stands.some((stand) => stand.next !== null && (stand.fighting || stand.side === player || stand.units.some(({ id }) => chosen.has(id))));
      if (some) drawMoves(scene, wide, time);
      else moves.clear();
      badges.begin();
      for (const army of state.groups) {
        const spot = army.side === player && badgeSpot(state, shapes, army);
        if (!spot) continue;
        const { x, y } = toScreen(camera, spot);
        const size = isFar(camera) ? 0.72 : Math.min(Math.max(camera.scale, 0.85), 1.3);
        badges.take(badgeOf(army.number, colorOf(army), army.id === group, resolution), x, y, size / resolution);
      }
      badges.end();
    },
  };
}
