import { Container, type Texture } from 'pixi.js';
import { sideLook } from '../../../data/look';
import { areEnemies } from '../../core/campaign/world';
import { toScreen } from '../camera';
import { drawFlash } from '../effects';
import { DIRECTIONS } from '../models/sprites';
import { modelsFor, SMALL } from '../overview';
import { AT_EASE, drawPiece, drawSmallPiece, drawWings, FONT, muzzlesOf, PIECE, type Piece } from '../pieces';
import { gather, type Counter } from '../stands';
import { battleMarks, markSize, pieceOf, pieceSize, wingsOf, type WorldScene } from '../worldView';
import type { Bakery } from './bakery';
import type { FrameInfo, MapLayer } from './frame';
import { createPool } from './pool';

/* The armies: dots from far away, small models closer by, and pieces with all their numbers from close up. */

export interface Armies extends MapLayer {
  readonly screen: Container;
  /** The light of battles. */
  readonly glow: Container;
  /** How battles go: above the names, because that matters more. */
  readonly top: Container;
  update(scene: WorldScene, frame: FrameInfo): ReturnType<MapLayer['update']>;
}

const smooth = (from: number, to: number, x: number): number => {
  const part = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return part * part * (3 - 2 * part);
};

/** Pictures of pieces come in sizes this far apart. */
const STEP = 1.22;
const sharpnessFor = (pixels: number): number => STEP ** Math.ceil(Math.log(pixels) / Math.log(STEP) - 0.01);
/** Around the zoom where small models turn into pieces, one fades into the other. */
const [FADE_FROM, FADE_TO] = [0.43, 0.49];

/** Closer than this scale, the light and the smoke of a battle keep their size on the screen, as the pieces do. */
const NEAR = 1.9;

const quarter = 360 / DIRECTIONS;
const turned = (heading: number | null | undefined): number => Math.round((heading ?? AT_EASE) / quarter) * quarter;

const colorOfLean = (lean: number): string => (lean > 0.57 ? '#4f8f3a' : lean < 0.43 ? '#c03524' : '#b98a22');

export function createArmies(bakery: Bakery): Armies {
  const container = new Container();
  // The planes lie under all counters, or how many one has would be read as the number of another one.
  const [glow, planes, pieces, marks] = [createPool(), createPool(), createPool(), createPool()];
  container.addChild(planes.container, pieces.container);

  const keyOf = (piece: Piece): string => [
    piece.side, piece.nation, piece.model, piece.pose ?? 0, turned(piece.heading), piece.text, Math.round(piece.health * 16), Math.round((piece.order ?? 0) * 12), piece.selected,
  ].join();

  function pictureOf(scene: WorldScene, stand: Counter, pixels: number): { texture: Texture; piece: Piece; heading: number } {
    const exact = pieceOf(scene, stand);
    const piece = { ...exact, heading: turned(exact.heading) };
    const hungry = stand.parts.some(({ key }) => scene.hungry.has(key));
    const sharp = sharpnessFor(pixels);
    const texture = bakery.get(`piece ${keyOf(piece)} ${hungry} ${sharp.toFixed(2)}`, 78 * sharp, 78 * sharp, (ctx) => {
      ctx.scale(sharp, sharp);
      drawPiece(ctx, { x: 0, y: 0 }, piece, sharp);
      if (hungry) drawBadge(ctx);
    }, `piece ${stand.key}`);
    return { texture, piece, heading: piece.heading };
  }

  function planesOf(side: string, wings: ReturnType<typeof wingsOf>, pixels: number): Texture {
    const [{ nation }] = wings as [(typeof wings)[number]];
    const sharp = sharpnessFor(pixels);
    return bakery.get(`planes ${side} ${nation} ${wings.length} ${sharp.toFixed(2)}`, 78 * sharp, 78 * sharp, (ctx) => {
      ctx.scale(sharp, sharp);
      drawWings(ctx, { x: 0, y: 0 }, side, nation, wings.length, sharp);
    });
  }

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

  const lightOf = (): Texture => bakery.get('light', 128, 128, (ctx) => {
    const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 64);
    light.addColorStop(0, 'rgba(255, 150, 60, 0.85)');
    light.addColorStop(0.4, 'rgba(255, 90, 24, 0.36)');
    light.addColorStop(1, 'rgba(255, 60, 10, 0)');
    ctx.fillStyle = light;
    ctx.fillRect(-64, -64, 128, 128);
  });

  const puffOf = (): Texture => bakery.get('puff', 64, 64, (ctx) => {
    const puff = ctx.createRadialGradient(-6, -8, 2, 0, 0, 31);
    puff.addColorStop(0, 'rgba(92, 86, 78, 0.8)');
    puff.addColorStop(0.55, 'rgba(58, 54, 48, 0.45)');
    puff.addColorStop(1, 'rgba(40, 38, 34, 0)');
    ctx.fillStyle = puff;
    ctx.fillRect(-32, -32, 64, 64);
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
    glow: glow.container,
    top: marks.container,
    destroy() {
      for (const part of [container, glow.container, marks.container]) part.destroy({ children: true });
    },
    update(scene, { resolution, time, pixel }) {
      const { camera, view, chosen, state, player, balances, shapes, fire } = scene;
      const { scale } = camera;
      const stands = gather(scene.stands, scale);
      const seen = (x: number, y: number, rim: number) => x > -rim && y > -rim && x < view.width + rim && y < view.height + rim;
      const full = smooth(FADE_FROM, FADE_TO, scale);
      glow.begin();
      planes.begin();
      pieces.begin();
      marks.begin();
      const picked = ({ units }: Counter) => units.some(({ id }) => chosen.has(id));

      if (full < 1) {
        const models = modelsFor(scene, stands);
        const small = Math.min(Math.max(scale / 0.12, 0.6), 1);
        for (const stand of stands) {
          if (models.has(stand)) continue;
          const { x, y } = toScreen(camera, stand.at);
          if (!seen(x, y, 20)) continue;
          pieces.take(dotOf(stand.side, picked(stand), resolution), x, y, ((0.26 + Math.min(stand.units.length, 12) * 0.028) * small) / resolution, 1 - full);
        }
        const css = SMALL / PIECE;
        for (const stand of [...models].toSorted((a, b) => a.at.y - b.at.y)) {
          const { x, y } = toScreen(camera, stand.at);
          if (!seen(x, y, 40)) continue;
          const exact = pieceOf(scene, stand);
          const piece = { ...exact, heading: turned(exact.heading) };
          const pixels = css * resolution;
          const texture = bakery.get(`small ${keyOf({ ...piece, order: 0, pose: 0 })} ${resolution}`, 58 * pixels, 62 * pixels, (ctx) => {
            ctx.scale(pixels, pixels);
            drawSmallPiece(ctx, { x: 0, y: 0 }, piece, pixels);
          }, `small ${stand.key}`);
          pieces.take(texture, x, y, 1 / resolution, 1 - full);
        }
      }

      if (full > 0) {
        const css = pieceSize(scale) * scale;
        // Whoever is further down stands in front, and the picked ones before all others.
        for (const stand of stands.toSorted((a, b) => Number(picked(a)) - Number(picked(b)) || a.at.y - b.at.y)) {
          const { x, y } = toScreen(camera, stand.at);
          if (!seen(x, y, 60 * css)) continue;
          const { texture, piece, heading } = pictureOf(scene, stand, css * resolution);
          // The picture may be one of another size, as long as the right one is not painted yet.
          pieces.take(texture, x, y, (78 * css) / texture.width, full);
          const wings = wingsOf(scene, stand);
          if (wings.length > 0) {
            const plane = planesOf(stand.side, wings, css * resolution);
            planes.take(plane, x, y, (78 * css) / plane.width, full);
          }
          if (stand.fighting && fire != null && !stand.atSea) {
            const beat = 520 + (stand.key.length % 5) * 90;
            const age = (fire + stand.key.charCodeAt(0) * 37) % beat;
            if (age < 90) {
              const muzzles = muzzlesOf(piece.model, piece.nation ?? piece.side, heading);
              const muzzle = muzzles[Math.floor((fire / beat) % muzzles.length)]!;
              const flash = pieces.take(flashOf(resolution), x + muzzle.x * css, y + muzzle.y * css, (css * 0.42) / resolution, (1 - age / 90) * full);
              flash.rotation = (heading * Math.PI) / 180;
            }
          }
        }
      }

      const shown = battleMarks(scene);
      for (const province of Object.keys(state.battles)) {
        const { center } = shapes.provinces.get(province)!;
        const middle = toScreen(camera, center);
        if (!seen(middle.x, middle.y, 120)) continue;
        const beat = time === null ? 0.5 : 0.5 + 0.5 * Math.sin(time * 3.1 + province.length);
        // As large as the land that is fought over, but never too small to see, nor so large that all of the screen is in its haze.
        const near = Math.min(scale, NEAR);
        const reach = Math.max(near * 105, 24);
        const light = glow.take(lightOf(), center.x, center.y, ((reach * (1.6 + beat * 0.25)) / 128) * pixel, 0.5 + 0.32 * beat);
        light.blendMode = 'add';
        if (time !== null && scale > 0.2) for (let i = 0; i < 4; i++) {
          const part = (time * 0.16 + i / 4 + province.length * 0.13) % 1;
          const [dx, dy] = [Math.sin(i * 2.4 + province.length) * 34 + part * 16, Math.cos(i * 3.9 + province.length) * 16 - part * 58];
          const size = Math.max(near, 0.32);
          marks.take(puffOf(), middle.x + dx * size, middle.y + dy * size, ((22 + 40 * part) * size) / 64, 0.75 * Math.sin(part * Math.PI));
        }
        const at = shown.get(province);
        if (!at) continue;
        const balance = balances.get(province)!;
        const { attacker, defender } = state.battles[province]!;
        const ours = player === attacker || (player !== null && player !== defender && !areEnemies(state, player, attacker));
        const lean = player === null || ours ? balance : 1 - balance;
        const percent = Math.min(Math.max(Math.round(lean * 100), 1), 99);
        const spot = toScreen(camera, at);
        marks.take(battleOf(percent, resolution), spot.x, spot.y, (markSize(scale) * (1 + beat * 0.04)) / resolution);
      }
      glow.end();
      planes.end();
      pieces.end();
      marks.end();
      return { more: false, drawing: false };
    },
  };
}

/** Troops that get no supply */
function drawBadge(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.arc(20, -13, 8.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffce3d';
  ctx.fill();
  ctx.strokeStyle = '#23180a';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#23180a';
  ctx.font = `800 13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', 20, -12.4);
}
