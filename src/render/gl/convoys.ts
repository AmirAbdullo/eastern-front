import { Container } from 'pixi.js';
import { sideLook } from '../../../data/look';
import type { Point } from '../../core/hex';
import { convoysOf, isMain, markShare, type Convoy } from '../marks';
import { seenFrom, type WorldShapes } from '../regionShapes';
import type { WorldScene } from '../worldView';
import { ribbons } from './geometry';
import { strokeOf, type Spot, type Stroke } from './view';

/*
 * The sea lanes that somebody uses: dashes in the color of the side, running the way its ships go. They lie on the water, below the
 * land, and only change when other lanes are used. Between two of those moments the graphics card moves them alone.
 */

/** Where ships go both ways, each keeps to the right of the lane. In map units. */
const ASIDE = 4;
/** A dash and the next one, and pixels in a second. */
const [EVERY, DASH, SPEED] = [15, 8.5, 9] as const;

/** The way of a convoy, from the middle of one province to that of the other, and once more where it comes in on the other side of the map. */
export function wayOf(shapes: Pick<WorldShapes, 'around' | 'width'> & { readonly provinces: ReadonlyMap<string, { readonly center: Point }> }, { lane: { a, b }, forward }: Pick<Convoy, 'lane' | 'forward'>, aside: number): readonly (readonly Point[])[] {
  const from = shapes.provinces.get(forward ? a : b)!.center;
  const to = seenFrom(shapes as WorldShapes, from, shapes.provinces.get(forward ? b : a)!.center);
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const [x, y] = [(-(to.y - from.y) / length) * aside, ((to.x - from.x) / length) * aside];
  const way = [{ x: from.x + x, y: from.y + y }, { x: to.x + x, y: to.y + y }];
  const { around, width } = shapes;
  if (around === null || (to.x >= 0 && to.x <= width)) return [way];
  const back = to.x < 0 ? around : -around;
  return [way, way.map((at) => ({ x: at.x + back, y: at.y }))];
}

/** Milliseconds until somebody looks again which lanes are in use. */
const AGAIN = 700;

export interface Convoys {
  readonly container: Container;
  update(scene: WorldScene, now: number): void;
}

export function createConvoys(spot: Spot, shapes: WorldShapes): Convoys {
  const container = new Container();
  let known: readonly Convoy[] = [];
  let asked = -Infinity;
  let strokes: { readonly stroke: Stroke; readonly alpha: number; readonly dashed: boolean }[] = [];

  function draw(convoys: readonly Convoy[]): void {
    for (const { stroke: { mesh } } of strokes) {
      const { geometry } = mesh;
      mesh.destroy();
      geometry.destroy(true);
    }
    const sides = new Map<string, Convoy[]>();
    const lanes = new Set<unknown>();
    const shared = new Set(convoys.map(({ lane }) => lane).filter((lane) => lanes.has(lane) || !lanes.add(lane)));
    for (const convoy of convoys) sides.set(convoy.side, [...(sides.get(convoy.side) ?? []), convoy]);
    strokes = [...sides].flatMap(([side, own]) => {
      const lines = own.flatMap((convoy) => wayOf(shapes, convoy, shared.has(convoy.lane) ? ASIDE : 0)).map((points) => ({ points }));
      // Pale below, because many colors of countries are as dark as the sea
      return ([['#e9f0e6', 0.5, false], [sideLook[side]!.color, 1, true]] as const).map(([color, alpha, dashed]) =>
        ({ stroke: strokeOf(spot, ribbons(lines).geometry, color, alpha, { width: 0 }), alpha, dashed }));
    });
    if (strokes.length > 0) container.addChild(...strokes.map(({ stroke }) => stroke.mesh));
  }

  return {
    container,
    update(scene, now) {
      const { state, world, camera: { scale }, mode = 'political', fire } = scene;
      const shown = markShare('convoy', mode, scale);
      container.visible = shown > 0;
      if (shown === 0) return;
      // While the clock runs, units go somewhere all the time.
      if (fire == null || now - asked > AGAIN) {
        const convoys = convoysOf(state, world, shapes);
        if (convoys !== known) draw(convoys);
        [known, asked] = [convoys, now];
      }
      const strong = isMain('convoy', mode);
      // Nobody sails while the clock stands still.
      const speed = fire == null ? 0 : SPEED;
      for (const { stroke: { uniforms }, alpha, dashed } of strokes) {
        uniforms.uLeast = (dashed ? 2.4 : 3.8) * (strong ? 1.25 : 1);
        uniforms.uColor4[3] = alpha * shown * (strong ? 1 : 0.8);
        if (dashed) uniforms.uDash.set([EVERY, DASH, speed]);
      }
    },
  };
}
