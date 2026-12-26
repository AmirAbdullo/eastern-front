import { Container, type Sprite, type Texture } from 'pixi.js';
import { sideLook } from '../../../data/look';
import type { CampaignUnit } from '../../core/campaign/types';
import { areEnemies } from '../../core/campaign/world';
import type { Point } from '../../core/hex';
import { badgesOf, HUNGER_WIDE, MORE_DIGITS, shoulderOf, WINGS_HIGH, WINGS_WIDE, type Badge } from '../badges';
import { toScreen } from '../camera';
import { drawFlash } from '../effects';
import { buildAt, figuresOf, partsOf, placesOf, type Figure } from '../formations';
import { share } from '../lod';
import { DIRECTIONS } from '../models/sprites';
import { createSlider } from '../mover';
import { FAR, modelsFor, SMALL } from '../overview';
import {
  AT_EASE, drawFigure, drawPane, drawRing, drawSign, drawSmallPiece, drawWings, FONT, muzzlesOf, PIECE, RING, RING_HIGH, SIGN_HIGH, SIGN_TOP, smallOutlineOf, type Piece,
} from '../pieces';
import { gather, type Counter } from '../stands';
import { battlesOn, keepSeen, markSize, pieceOf, placedMarks, wingsOf, type SeenCounter, type WorldScene } from '../worldView';
import type { Bakery } from './bakery';
import type { FrameInfo, MapLayer } from './frame';
import { createPool } from './pool';

/* The armies: dots from far away, small models closer by, and pieces with all their numbers from close up. */

export interface Armies extends MapLayer {
  readonly screen: Container;
  /** How battles go: above the names, because that matters more. */
  readonly top: Container;
  update(scene: WorldScene, frame: FrameInfo): ReturnType<MapLayer['update']>;
}

/** While the map zooms, pictures come in sizes this far apart. As soon as it rests, everything is painted exactly as large as it shows. */
const STEP = 1.22;
const roughly = (pixels: number): number => STEP ** Math.ceil(Math.log(pixels) / Math.log(STEP) - 0.01);
/** A zoom that has not changed for so many milliseconds rests. */
const RESTS = 90;

/** So long do small models and counters take to change places, in milliseconds. */
const SWITCH = 200;
/** Counters stay until the map is a little farther away than where they come, or both would change places again and again. */
const HOLDS = 0.985;

/** The numbers of the models of a formation. */
const ORDER = [0, 1, 2, 3, 4, 5, 6, 7, 8];

const quarter = 360 / DIRECTIONS;
const turned = (heading: number | null | undefined): number => Math.round((heading ?? AT_EASE) / quarter) * quarter;

const colorOfLean = (lean: number): string => (lean > 0.57 ? '#4f8f3a' : lean < 0.43 ? '#c03524' : '#b98a22');

export function createArmies(bakery: Bakery): Armies {
  const container = new Container();
  // Planes fly over all the soldiers, and nothing ever covers a sign. The small ones find room beside the large ones, see badges.ts.
  const [pieces, planes, signs, badges, marks] = [createPool(), createPool(), createPool(), createPool(), createPool()];
  container.addChild(pieces.container, planes.container, signs.container, badges.container);

  /** How large each picture was painted: pixels for each unit of the drawing. */
  const sharpness = new WeakMap<Texture, number>();

  /** A picture of a part, painted so sharp, in a box so many units wide. While there is no time for it, `who` keeps the one it had. */
  function paint(key: string, wide: number, sharp: number, draw: (ctx: CanvasRenderingContext2D) => void, who: string): Texture {
    // An even number of pixels, or its middle would lie between two of them and all of it would be blurred
    const box = 2 * Math.ceil((wide * sharp) / 2);
    const texture = bakery.get(`${key} ${sharp}`, box, box, (ctx) => {
      ctx.imageSmoothingQuality = 'high';
      ctx.scale(sharp, sharp);
      draw(ctx);
    }, who);
    if (!sharpness.has(texture)) sharpness.set(texture, sharp);
    return texture;
  }

  const numberOf = (health: number, parts: number) => Math.round(health * parts);
  const signOf = (piece: Piece, sharp: number, who: string): Texture => paint(
    `sign ${piece.side} ${piece.nation} ${piece.text} ${numberOf(piece.health, 24)} ${numberOf(piece.order ?? 0, 16)} ${piece.selected}`, 42, sharp,
    (ctx) => drawSign(ctx, piece, sharp), `sign ${who}`,
  );
  const figureOf = ({ model, nation }: Figure, pose: Piece['pose'], heading: number, sharp: number, who: string): Texture => paint(
    `figure ${model} ${nation} ${pose} ${heading}`, 76, sharp, (ctx) => drawFigure(ctx, model, nation, pose ?? 0, heading, sharp), `figure ${who}`,
  );
  const paneOf = (side: string, sharp: number): Texture => paint(`pane ${side}`, 56, sharp, (ctx) => drawPane(ctx, side), `pane ${side}`);
  const ringOf = (wide: number, high: number, sharp: number): Texture =>
    paint(`ring ${wide} ${high}`, 2 * wide + 8, sharp, (ctx) => drawRing(ctx, wide, high), `ring ${wide}`);
  const badgeOf = ({ kind, count, counter: { side } }: Badge, sharp: number): Texture => (kind === 'hunger'
    ? paint('hunger', 24, sharp, drawHunger, 'hunger')
    : paint(`wings ${side} ${count}`, 28, sharp, (ctx) => drawCount(ctx, sideLook[side]!.color, count, sharp), `wings ${side}`));
  /** One of them stands for all. How many there are is on a sign of its own. */
  const planeOf = (side: string, nation: string, sharp: number): Texture =>
    paint(`plane ${side} ${nation}`, 78, sharp, (ctx) => drawWings(ctx, { x: 0, y: 0 }, side, nation, 1, sharp), `plane ${side} ${nation}`);

  const slider = createSlider();
  const figures = new WeakMap<readonly CampaignUnit[], readonly Figure[]>();
  /** The zoom of the last frame, and since when it is that. */
  let zoom = { scale: 0, since: 0 };
  let place = { x: 0, y: 0 };
  /** Whether counters show, or small models, and since when. */
  let closeUp: { readonly is: boolean; readonly since: number } | null = null;

  const dotOf = (side: string, selected: boolean, resolution: number): Texture => bakery.get(`dot ${side} ${selected} ${resolution}`, 34 * resolution, 34 * resolution, (ctx) => {
    ctx.scale(resolution, resolution);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
    ctx.shadowBlur = 4 * resolution;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#f8efd8';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.beginPath();
    ctx.arc(0, 0, 6.4, 0, Math.PI * 2);
    ctx.fillStyle = sideLook[side]!.color;
    ctx.fill();
    if (!selected) return;
    ctx.beginPath();
    ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 3.4;
    ctx.stroke();
  });

  const flashOf = (resolution: number): Texture => bakery.get(`flash ${resolution}`, 64 * resolution, 40 * resolution, (ctx) => {
    ctx.scale(resolution, resolution);
    drawFlash(ctx, { x: 0, y: 0 }, 0, 15, 1);
  });

  /** The mark of a battle: how it leans as a ring, and the odds in the middle. */
  const battleOf = (percent: number, resolution: number): Texture => bakery.get(`battle ${percent} ${resolution}`, 48 * resolution, 48 * resolution, (ctx) => {
    ctx.scale(resolution, resolution);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = 6 * resolution;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fillStyle = '#d9b36a';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.beginPath();
    ctx.arc(0, 0, 15.6, 0, Math.PI * 2);
    ctx.fillStyle = '#191b17';
    ctx.fill();
    const start = -Math.PI / 2;
    ctx.lineCap = 'butt';
    ctx.lineWidth = 3.6;
    for (const [from, to, color] of [[0, percent / 100, colorOfLean(percent / 100)], [percent / 100, 1, '#4a3f35']] as const) {
      ctx.beginPath();
      ctx.arc(0, 0, 13.2, start + from * Math.PI * 2, start + to * Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    ctx.fillStyle = '#fff6df';
    ctx.font = `800 14.5px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(percent), 0, 0.8);
  });

  return {
    screen: container,
    top: marks.container,
    destroy() {
      for (const part of [container, marks.container]) part.destroy({ children: true });
    },
    update(scene, { resolution, time, now, still, graphics }) {
      const { world, camera, view, chosen, state, player, balances, fire } = scene;
      const { scale } = camera;
      const stands = gather(scene.stands, scale);
      const seen = (x: number, y: number, rim: number) => x > -rim && y > -rim && x < view.width + rim && y < view.height + rim;
      const isClose = scale >= FAR * (closeUp?.is ? HOLDS : 1);
      const partOfTurn = (): number => (still || !closeUp ? 1 : Math.min((now - closeUp.since) / SWITCH, 1));
      // Whoever turns around halfway goes back from there.
      if (closeUp?.is !== isClose) closeUp = { is: isClose, since: closeUp && !still ? now - (1 - partOfTurn()) * SWITCH : -Infinity };
      const part = partOfTurn();
      // The new ones come before the old ones go, so there is never only half of anything.
      const [comes, goes] = [Math.min(part / 0.6, 1), Math.min((1 - part) / 0.6, 1)];
      const [full, little] = isClose ? [comes, goes] : [goes, comes];
      if (zoom.scale !== scale) zoom = { scale, since: now };
      const rests = still || now - zoom.since >= RESTS;
      // Whole pixels are sharp, but while the map moves they would tremble.
      const isMoving = !still && (!rests || place.x !== camera.x || place.y !== camera.y);
      place = camera;
      const snap = (value: number): number => (isMoving ? value : Math.round(value * resolution) / resolution);
      const { at: seenAt, leaving, settled } = slider.update(stands, 5 / scale, now, still);
      const drawn: SeenCounter[] = [];
      pieces.begin();
      planes.begin();
      signs.begin();
      badges.begin();
      marks.begin();
      const picked = ({ units }: Counter) => chosen.size > 0 && units.some(({ id }) => chosen.has(id));

      if (little > 0) {
        const models = modelsFor(scene, stands);
        const small = Math.min(Math.max(scale / 0.12, 0.6), 1);
        const dot = (counter: Counter, at: Point, alpha: number) => {
          const { x, y } = toScreen(camera, at);
          if (seen(x, y, 20)) pieces.take(dotOf(counter.side, picked(counter), resolution), x, y, ((0.26 + Math.min(counter.units.length, 12) * 0.028) * small) / resolution, alpha);
        };
        for (const { counter, at, alpha } of leaving) dot(counter, at, alpha * little);
        for (const stand of stands) if (!models.has(stand)) dot(stand, seenAt(stand), little);
        const css = SMALL / PIECE;
        for (const stand of [...models].toSorted((a, b) => a.at.y - b.at.y)) {
          const at = seenAt(stand);
          const { x, y } = toScreen(camera, at);
          if (!seen(x, y, 40)) continue;
          const exact = pieceOf(scene, stand);
          const piece = { ...exact, heading: turned(exact.heading) };
          const texture = paint(
            `small ${piece.side} ${piece.nation} ${piece.model} ${piece.heading} ${piece.text} ${numberOf(piece.health, 16)} ${piece.selected}`, 64, css * resolution,
            (ctx) => drawSmallPiece(ctx, { x: 0, y: 0 }, piece, css * resolution), `small ${stand.key}`,
          );
          pieces.take(texture, snap(x), snap(y), 1 / resolution, little);
          if (!isClose) drawn.push({ counter: stand, at, parts: () => [smallOutlineOf(at, css / scale)] });
        }
      }

      if (full > 0) {
        const build = buildAt(scale, graphics.formations);
        const css = build.size * scale;
        const pixels = css * resolution;
        // Close up the land itself carries the models.
        const pane = graphics.formations ? share('counterBase', scale) : 1;
        /** A part of a counter that is `large` times as large as the drawings. */
        const take = (texture: Texture, x: number, y: number, large: number, alpha: number, pool = pieces): Sprite =>
          pool.take(texture, x, y, (css * large) / sharpness.get(texture)!, alpha);
        const sharpFor = (large: number): number => (rests ? Math.round(pixels * large * 1000) / 1000 : roughly(pixels * large));
        const draw = (counter: Counter, at: Point, alpha: number): boolean => {
          const middle = toScreen(camera, at);
          if (!seen(middle.x, middle.y, 60 * css)) return false;
          const [x, y] = [snap(middle.x), snap(middle.y)];
          const exact = pieceOf(scene, counter);
          const { side, nation = side, model, pose, selected } = exact;
          const heading = turned(exact.heading);
          const { size, spots } = placesOf(counter.units.length, build);
          if (pane > 0) take(paneOf(side, sharpFor(1)), x, y, 1, alpha * pane);
          if (selected) {
            const wide = Math.max(...spots.map((spot) => spot.x)) * 0.9;
            const [across, down] = [Math.round(RING + wide), Math.round(RING_HIGH + wide * 0.4)];
            const middleOfAll = Math.min(...spots.map((spot) => spot.y)) * 0.4;
            take(ringOf(across, down, sharpFor(1)), x, snap(y + middleOfAll * css), 1, alpha);
          }
          let own = figures.get(counter.units);
          if (!own || own[0]!.model !== model) figures.set(counter.units, (own = figuresOf(world, counter, { model, nation })));
          const order = spots.length === 1 ? [0] : ORDER.filter((i) => i < spots.length).toSorted((a, b) => spots[a]!.y - spots[b]!.y);
          for (const i of order) {
            const spot = spots[i]!;
            // Nobody is in step in a real army.
            const step = pose === 0 ? 0 : 1 + ((Number(pose) + i) % 2);
            take(figureOf(own[i]!, step, heading, sharpFor(size), `${counter.key} ${i}`), snap(x + spot.x * css), snap(y + spot.y * css), size, alpha);
          }
          if (counter.fighting && fire != null && !counter.atSea) {
            const beat = 520 + (counter.key.length % 5) * 90;
            const age = (fire + counter.key.charCodeAt(0) * 37) % beat;
            if (age < 90) {
              const turn = Math.floor(fire / beat);
              const shooter = turn % spots.length;
              const muzzles = muzzlesOf(own[shooter]!.model, own[shooter]!.nation, heading, 0);
              const muzzle = muzzles[turn % muzzles.length]!;
              const flash = pieces.take(
                flashOf(resolution), x + (spots[shooter]!.x + muzzle.x * size) * css, y + (spots[shooter]!.y + muzzle.y * size) * css, (css * size * 0.42) / resolution, (1 - age / 90) * alpha,
              );
              flash.rotation = (heading * Math.PI) / 180;
            }
          }
          take(signOf(exact, sharpFor(build.sign), counter.key), x, snap(y + (SIGN_TOP + (SIGN_HIGH / 2) * build.sign) * css), build.sign, alpha, signs);
          const [wing] = wingsOf(scene, counter);
          if (wing) {
            // Beside the whole formation, not only beside its first model
            const { aside, up } = shoulderOf(counter.units.length, build);
            take(planeOf(side, wing.nation, sharpFor(1)), snap(x - aside * css), snap(y + up * css), 1, alpha, planes);
          }
          return true;
        };
        // Those that have joined another one slide under it.
        for (const { counter, at, alpha } of leaving) draw(counter, at, alpha * full);
        // Whoever is further down stands in front, and the picked ones before all others.
        const small = new Map<Counter, Badge[]>();
        for (const badge of badgesOf(scene, battlesOn(scene), graphics.formations)) small.set(badge.counter, [...(small.get(badge.counter) ?? []), badge]);
        for (const counter of stands.toSorted((a, b) => Number(picked(a)) - Number(picked(b)) || a.at.y - b.at.y)) {
          const at = seenAt(counter);
          if (!draw(counter, at, full)) continue;
          const own = small.get(counter) ?? [];
          for (const badge of own) {
            const { x, y } = toScreen(camera, at);
            const large = badge.size / css;
            take(badgeOf(badge, sharpFor(large)), snap(x + badge.aside.x * scale), snap(y + badge.aside.y * scale), large, full, badges);
          }
          if (!isClose) continue;
          const { size } = build;
          drawn.push({
            counter, at,
            parts: () => [
              ...partsOf(counter.units.length, build).map(({ x, y, width, height }) => ({ x: at.x + x * size, y: at.y + y * size, width: width * size, height: height * size })),
              ...own.map(({ aside, room: { width, height } }) => ({ x: at.x + aside.x - width / 2, y: at.y + aside.y - height / 2, width, height })),
            ],
          });
        }
      }
      keepSeen(scene.stands, scale, drawn);

      for (const [province, at] of placedMarks(scene)) {
        const spot = toScreen(camera, at);
        if (!seen(spot.x, spot.y, 120)) continue;
        const beat = time === null ? 0.5 : 0.5 + 0.5 * Math.sin(time * 3.1 + province.length);
        const balance = balances.get(province)!;
        const { attacker, defender } = state.battles[province]!;
        const ours = player === attacker || (player !== null && player !== defender && !areEnemies(state, player, attacker));
        const lean = player === null || ours ? balance : 1 - balance;
        const percent = Math.min(Math.max(Math.round(lean * 100), 1), 99);
        marks.take(battleOf(percent, resolution), spot.x, spot.y, (markSize(scale) * (1 + beat * 0.04)) / resolution);
      }
      pieces.end();
      planes.end();
      signs.end();
      badges.end();
      marks.end();
      // One more picture once the zoom has come to rest, sharper than those on the way
      return { more: !settled || !rests || part < 1, drawing: false };
    },
  };
}

/** How many air wings an army has. */
function drawCount(ctx: CanvasRenderingContext2D, color: string, count: number, pixels: number): void {
  // As large as its room in badges.ts, with half a unit left for the shadow
  const [wide, high] = [WINGS_WIDE + (count > 9 ? MORE_DIGITS : 0) - 1, WINGS_HIGH - 1];
  ctx.save();
  ctx.shadowColor = 'rgba(8, 10, 4, 0.75)';
  ctx.shadowBlur = 2.4 * pixels;
  ctx.beginPath();
  ctx.roundRect(-wide / 2, -high / 2, wide, high, 3);
  ctx.fillStyle = '#fffaf0';
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(-wide / 2 + 1, -high / 2 + 1, wide - 2, high - 2, 2.1);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 9.8px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(count), 0, 0.5);
}

/** Troops that get no supply */
function drawHunger(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.arc(0, 0, HUNGER_WIDE / 2 - 0.75, 0, Math.PI * 2);
  ctx.fillStyle = '#ffce3d';
  ctx.fill();
  ctx.strokeStyle = '#23180a';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#23180a';
  ctx.font = `800 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', 0, 0.6);
}
