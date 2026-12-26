import type { CampaignState, World } from '../core/campaign/types';
import { createCampaign } from '../core/campaign/world';
import { FLAT } from '../render/camera';
import { whenDensityChanges } from '../render/density';
import { whenFlagLoads } from '../render/flags';
import { createMapStage, fetchMap } from '../render/mapStage';
import { whenBaked } from '../render/models/sprites';
import { part } from '../render/parts';
import { standsOf, type Stand } from '../render/stands';
import { whenOf } from '../render/when';
import { prepareShapes as drawUp, shapesOf } from './shapes';

/* The live map behind the start screen. Small screens show a picture instead, and never load this. */

/** Draws up the map of a campaign, and meanwhile fetches what will show it. */
export function prepareShapes(id: string): Promise<void> {
  fetchMap();
  return drawUp(id);
}

const canvas = part<HTMLCanvasElement>(document.querySelector<HTMLElement>('#title')!, 'backdrop');
const stage = createMapStage(canvas, draw);

/** The light behind the title is always that of a late afternoon. */
const HOUR = 16.5;

/** The state behind the title. It only changes with the campaign that is picked. */
let shown: { world: World; own: CampaignState | null; state: CampaignState; stands: readonly Stand[] } | null = null;
let frame = 0;

/** `own` is the player's campaign, if it is this one. */
export function showBackdrop(world: World, own: CampaignState | null): void {
  if (!shown || shown.world !== world || shown.own !== own) {
    const state = own ?? createCampaign(world);
    shown = { world, own, state, stands: standsOf(state, world, shapesOf(world.scenario.id)) };
  }
  draw();
}

/** Empties it, so that nothing of the live map lies over the picture. */
export function clearBackdrop(): void {
  if (!shown) return;
  shown = null;
  canvas.width = 0;
}

function draw(): void {
  if (shown) frame ||= requestAnimationFrame(drawNow);
}

function drawNow(now: number): void {
  frame = 0;
  // The title is there when another screen is open, too, but without a size.
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!shown || width === 0 || height === 0) return;
  const { world, state, stands } = shown;
  const shapes = shapesOf(world.scenario.id);
  const [wide, high] = [Math.round(width * devicePixelRatio), Math.round(height * devicePixelRatio)];
  if (canvas.width !== wide || canvas.height !== high) [canvas.width, canvas.height] = [wide, high];
  // Fills the space, however it is shaped.
  const scale = Math.max(width / shapes.width, height / shapes.height);
  const more = stage.draw(
    {
      state,
      world,
      shapes,
      camera: { ...FLAT, scale, x: (width - shapes.width * scale) / 2, y: (height - shapes.height * scale) / 2 },
      view: { width, height },
      when: { ...whenOf(world, state.tick), hour: HOUR },
      stands,
      player: null, selected: null, chosen: new Set(), group: null, drawn: [], path: [], focus: null, hungry: new Set(), balances: new Map(),
    },
    now,
  );
  if (more) draw();
}

new ResizeObserver(draw).observe(canvas);
whenDensityChanges(draw);
whenBaked(draw);
whenFlagLoads(draw);
void document.fonts.load('700 13px "Sofia Sans Condensed Variable"').then(draw);
