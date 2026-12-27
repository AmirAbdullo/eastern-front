import { ruleset } from '../../../data/ruleset';
import type { Forecast } from '../../core/combat';
import { hexDistance, hexToPoint, inGrid, sameHex, type Hex, type Point } from '../../core/hex';
import type { Reach } from '../../core/movement';
import type { BattleState } from '../../core/types';
import { t } from '../../text';
import { HEX_SIZE, type Camera, type Size } from '../camera';
import { drawModel, drawPiece, muzzlesOf } from '../pieces';
import type { Effect, StageFrame } from '../stage';
import { createDiorama, type Diorama } from './diorama';
import { drawBlastOf, drawBurning, drawDust, drawFlak, drawMuzzle, drawPlume, drawShell } from './fx';
import { groundArea, trayArea } from './layout';
import { drawObjectiveFlag, drawObjectiveRing } from './objective';
import { drawFocus, drawForecast, drawGone, drawLoss, drawPath, drawReach, drawTarget } from './orders';
import { hash } from './random';
import { seasonKey, type Season } from './season';
import { drawTable, drawVignette } from './tray';
import { drawClouds, drawWater } from './water';
import { drawCutOff, drawPin, drawWorks, facingOf } from './works';

export interface Target {
  readonly hex: Hex;
  readonly forecast: Forecast;
}

/** Everything one frame needs. Drawing never changes any of it. */
export interface BoardScene {
  readonly state: BattleState;
  readonly season: Season;
  readonly camera: Camera;
  readonly view: Size;
  readonly pixelRatio: number;
  /** Milliseconds, as the stage counts them. */
  readonly now: number;
  readonly selectedId: string | null;
  readonly reach: Reach | null;
  readonly path: readonly Hex[];
  /** The hex under the mouse or the keyboard cursor. */
  readonly focus: Hex | null;
  /** The focus was picked, and is not only what the mouse happens to be over. */
  readonly firm: boolean;
  /** The units, wrecks, fire and smoke of this moment. */
  readonly stage: StageFrame;
  /** Enemies the selected unit can attack, and how that would go. */
  readonly targets: readonly Target[];
  /** The country that attacks them. */
  readonly attacker: string | null;
  /** Units with no way out to their own edge of the map. */
  readonly cutOff: ReadonlySet<string>;
  /** Units of the active side with nothing left to do this turn. */
  readonly spent: ReadonlySet<string>;
  /** Nothing moves by itself, for players who want less motion. */
  readonly still: boolean;
}

export interface Board {
  /** Whether the ground of the last battle that was prepared is finished. */
  readonly ready: boolean;
  /** Gets the ground of a battle ready, before it is shown for the first time. */
  prepare(state: BattleState, season: Season): void;
  /** Returns whether the ground is still being painted. */
  draw(ctx: CanvasRenderingContext2D, scene: BoardScene): boolean;
}

/** Pieces fill their hexes. */
const BIG = 1.2;
/** How long the ground may be painted for in one frame, in milliseconds. */
const PAINT_MS = 7;
/** Vehicles burn for this long. After that they only smoke. */
const BURN_MS = 45_000;
const FOOT_BURN_MS = 6000;

export function createBoard(changed: () => void): Board {
  let diorama: Diorama | null = null;
  /** When the ground was first there, to fade it in. */
  let shownAt = 0;
  const prepare = (state: BattleState, season: Season): Diorama => {
    if (diorama?.map !== state.map || seasonKey(diorama.season) !== seasonKey(season)) {
      diorama = createDiorama(state, season, changed);
      shownAt = 0;
    }
    return diorama;
  };

  return {
    get ready() { return diorama?.ready ?? false; },
    prepare,
    draw(ctx, scene) {
      const { state, camera, view, pixelRatio, now, still } = scene;
      const ground = prepare(state, scene.season);
      const more = ground.work(scene.stage.busy ? PAINT_MS : 2 * PAINT_MS);
      const time = still ? 0 : now / 1000;

      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      ctx.globalAlpha = 1;
      ctx.imageSmoothingQuality = 'medium';
      const tray = trayArea(state.map);
      const covers = ground.ready && camera.x + tray.x * camera.scale < 0 && camera.y + tray.y * camera.scale < 0 &&
        camera.x + (tray.x + tray.width) * camera.scale > view.width && camera.y + (tray.y + tray.height) * camera.scale > view.height;
      if (!covers) drawTable(ctx, tray, view, camera);
      ctx.translate(camera.x, camera.y);
      ctx.scale(camera.scale, camera.scale);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (!ground.ready) return more;

      shownAt ||= now;
      const fresh = still ? 1 : Math.min((now - shownAt) / 220, 1);
      ground.scar(scene.stage.marks);
      ctx.globalAlpha = fresh;
      ground.draw(ctx);
      ctx.globalAlpha = 1;
      if (fresh < 1) return true;

      drawWater(ctx, ground, time);
      if (!still) drawClouds(ctx, ground, time);
      drawOrders(ctx, scene, time);
      drawActors(ctx, scene, time);
      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      drawVignette(ctx, view);
      ctx.translate(camera.x, camera.y);
      ctx.scale(camera.scale, camera.scale);
      drawWords(ctx, scene);

      return more;
    },
  };
}

const at = (hex: Hex): Point => hexToPoint(hex, HEX_SIZE);

function drawOrders(ctx: CanvasRenderingContext2D, { state, reach, focus, firm, path, selectedId, targets, stage }: BoardScene, time: number): void {
  const selected = state.units.find(({ id }) => id === selectedId);
  if (reach && !stage.acting) drawReach(ctx, reach, groundArea(state.map), selected?.hex ?? null);
  for (const { hex, owner } of state.objectives) drawObjectiveRing(ctx, at(hex), owner);
  if (focus && !targets.some(({ hex }) => sameHex(hex, focus))) drawFocus(ctx, focus, (hex) => inGrid(state.map, hex), firm);
  if (path.length > 1) drawPath(ctx, path, time);
  for (const { hex, owner } of state.objectives) drawObjectiveFlag(ctx, at(hex), owner, time);
}

/** Wrecks, units, and everything that burns, flies and explodes */
function drawActors(ctx: CanvasRenderingContext2D, scene: BoardScene, time: number): void {
  const { stage, camera, pixelRatio, now, still, state, path, selectedId, targets, focus } = scene;
  const pixels = camera.scale * pixelRatio;
  const { actors, wrecks, effects } = stage;
  for (const { unit, at: spot, alpha } of actors) {
    ctx.globalAlpha = alpha;
    drawWorks(ctx, spot, unit.dug, facingOf(state, unit.side), unit.number * 7 + unit.type.length);
  }
  ctx.globalAlpha = 1;
  const draw = (...kinds: readonly Effect['kind'][]): void => {
    for (const effect of effects) if (kinds.includes(effect.kind)) drawEffect(ctx, effect, pixels);
  };

  for (const { at: { x, y }, type, nation, heading } of wrecks) {
    // Up in its hex, so that it can be seen behind whoever comes there next
    drawModel(ctx, { x, y: y - 6 }, type, nation, 'wreck', heading, pixels, BIG);
  }
  draw('dust');
  // Where the selected unit would stand
  const mover = selectedId === null ? undefined : state.units.find(({ id }) => id === selectedId);
  if (mover && path.length > 1) {
    const [from, to] = [at(path.at(-2)!), at(path.at(-1)!)];
    ctx.globalAlpha = 0.55;
    drawModel(ctx, { x: to.x, y: to.y + 4 }, mover.type, mover.nation ?? mover.side, 0, (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI, pixels, BIG);
    ctx.globalAlpha = 1;
  }
  for (const { hex } of targets) drawTarget(ctx, hex, focus !== null && sameHex(hex, focus), time);

  // Whoever is further down stands in front.
  for (const { unit, at: spot, heading, pose, shift, hp, alpha, glow } of actors.toSorted((a, b) => a.at.y - b.at.y)) {
    const health = hp / ruleset.unitTypes[unit.type as keyof typeof ruleset.unitTypes].hp;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(spot.x, spot.y);
    ctx.scale(BIG, BIG);
    drawPiece(ctx, { x: 0, y: -2 }, {
      side: unit.side, nation: unit.nation, model: unit.type, pose, heading, shift, glow,
      text: String(hp), health, selected: unit.id === selectedId, spent: !stage.acting && scene.spent.has(unit.id),
    }, pixels * BIG);
    ctx.restore();
    // Machines that are nearly done for smoke.
    if (health <= 0.4 && unit.type !== 'infantry' && !still) drawBurning(ctx, { x: spot.x - 3, y: spot.y - 6 }, 7.5, now, unit.number + unit.type.length, 0);
  }
  if (!still) {
    for (const { at: { x, y }, type, from } of wrecks) {
      const age = now - from;
      const foot = type === 'infantry';
      const seed = Math.floor(hash(Math.round(x), Math.round(y)) * 100);
      if (foot && age > FOOT_BURN_MS) continue;
      const flames = from === -Infinity ? 0 : Math.min(age / 500, 1) * Math.max(1 - age / (foot ? FOOT_BURN_MS : BURN_MS), 0);
      drawBurning(ctx, { x, y: y - 8 }, foot ? 7 : from === -Infinity || age > BURN_MS ? 9 : 14, now, seed, foot ? flames * 0.5 : flames);
    }
  }
  draw('smoke', 'flash', 'shell', 'blast');
  draw('flak', 'plane');
}

function drawWords(ctx: CanvasRenderingContext2D, { targets, focus, attacker, stage, still, state, cutOff, selectedId }: BoardScene): void {
  if (!stage.acting) for (const { id, hex } of state.units) if (cutOff.has(id)) drawCutOff(ctx, at(hex));
  const picked = targets.find(({ hex, forecast }) => forecast.flank !== 'none' && focus !== null && sameHex(hex, focus));
  if (picked) {
    const side = state.units.find(({ hex }) => sameHex(hex, picked.hex))!.side;
    for (const { id, hex, side: own, type } of state.units) {
      const pins = own !== side && id !== selectedId && hexDistance(hex, picked.hex) === 1 && ruleset.unitTypes[type as keyof typeof ruleset.unitTypes].range[0] === 1;
      if (pins) drawPin(ctx, at(hex), at(picked.hex));
    }
  }
  for (const { hex, forecast } of targets) {
    const target = state.units.find((unit) => sameHex(unit.hex, hex));
    if (target && attacker) drawForecast(ctx, hex, forecast, focus !== null && sameHex(hex, focus), attacker, target.nation ?? target.side);
  }
  for (const effect of stage.effects) {
    if (effect.kind === 'gone') drawGone(ctx, effect.at, t('fx.destroyed'), effect.own, effect.part);
    if (effect.kind === 'text') drawLoss(ctx, effect.at, effect.text, effect.weight, effect.own, effect.part, still);
  }
}

function drawEffect(ctx: CanvasRenderingContext2D, effect: Effect, pixels: number): void {
  const { at: { x, y }, part, seed } = effect;
  switch (effect.kind) {
    case 'flash': {
      const { type, nation, side } = effect.unit;
      const muzzles = muzzlesOf(type, nation ?? side, effect.heading);
      const muzzle = muzzles[seed % muzzles.length]!;
      return drawMuzzle(ctx, { x: x + muzzle.x * BIG, y: y + (muzzle.y - 2) * BIG }, effect.heading, type === 'infantry' ? 4 : type === 'tank' ? 10 : 12, part, seed);
    }
    case 'shell': return drawShell(ctx, { x, y: y - 6 }, effect.arc ? effect.to : { x: effect.to.x, y: effect.to.y - 4 }, part, effect.arc, effect.thin ?? false);
    case 'blast': return drawBlastOf(ctx, effect);
    case 'smoke': return drawPlume(ctx, { x, y: y - 3 }, effect.size, part, seed, true);
    case 'dust': return drawDust(ctx, { x, y }, effect.size, part, seed);
    case 'flak': return drawFlak(ctx, { x, y }, part, seed);
    case 'plane': return drawPlane(ctx, effect, pixels);
    default:
  }
}

/** A plane comes out of the haze, dives, drops its bombs and climbs away. */
function drawPlane(ctx: CanvasRenderingContext2D, { at: from, to, part, seed, nation, heading }: Extract<Effect, { kind: 'plane' }>, pixels: number): void {
  const spot = { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };
  const high = 26 + 40 * (2 * part - 1) ** 2;
  const seen = Math.min(1, 7 * part, 7 * (1 - part));
  // Bombs on their way down
  const fall = (part - 0.4) / 0.16;
  if (fall > 0 && fall < 1) {
    ctx.fillStyle = '#23251f';
    for (let i = 0; i < 2; i++) {
      const drop = { x: spot.x - (part - 0.4) * 60 + i * 6 - 3, y: spot.y - high + 14 + (high - 8) * fall * fall + i * 3 };
      ctx.beginPath();
      ctx.ellipse(drop.x, drop.y, 1.9, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = seen;
  drawModel(ctx, { x: spot.x, y: spot.y - high + 20 }, 'air', nation, (Math.floor(part * 40) + seed) % 3, heading, pixels, 1.3);
  ctx.globalAlpha = 1;
}
