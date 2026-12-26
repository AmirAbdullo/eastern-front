import type { BattleState } from '../../core/types';
import type { Mark } from '../stage';
import { fieldsOf, paintGround, pictureSize, sample, type Band, type Fields } from './ground';
import type { GroundJob } from './groundWorker';
import { groundArea, layoutOf, RIVER, trayArea, type Layout } from './layout';
import { hash } from './random';
import { paintScenery } from './scenery';
import type { Season } from './season';
import { sprites } from './sprites';
import { drawFrame } from './tray';

/*
 * The finished ground of one battle: a large picture that is painted once. The pixels come from a worker, and what stands on
 * them is drawn here, a little for every frame, so that the opening of the battle runs smoothly meanwhile.
 */

/** Pixels for each map unit. Enough for the closest view on an ordinary screen. */
const PIXELS = 2;

export interface Diorama {
  readonly map: BattleState['map'];
  readonly season: Season;
  readonly layout: Layout;
  /** Null until they are worked out. */
  readonly fields: Fields | null;
  readonly ready: boolean;
  /** Goes on painting for some milliseconds. Returns whether there is more to do. */
  work(ms: number): boolean;
  draw(ctx: CanvasRenderingContext2D): void;
  /** Presses craters and tracks into the ground. Those that are there already are left alone. */
  scar(marks: readonly Mark[]): void;
}

let worker: Worker | null = null;
let failed = false;
let serial = 0;
type News = { readonly id: number; readonly fields?: Fields; readonly band?: Band; readonly done?: true };
const waiting = new Map<number, (message: News | null) => void>();

function hire(): Worker | null {
  if (worker || failed) return worker;
  try {
    worker = new Worker(new URL('./groundWorker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener('message', ({ data }: MessageEvent<News>) => waiting.get(data.id)?.(data));
    worker.addEventListener('error', () => {
      // Then it is painted here, a little at a time.
      worker = null;
      failed = true;
      for (const tell of waiting.values()) tell(null);
    });
  } catch {
    failed = true;
  }
  return worker;
}

/** `changed` is called when more of it can be drawn. */
export function createDiorama(state: BattleState, season: Season, changed: () => void): Diorama {
  const { map, objectives } = state;
  const ground = { map, objectives };
  const layout = layoutOf(ground);
  const [inner, outer] = [groundArea(map), trayArea(map)];
  const [width, height] = pictureSize(inner, PIXELS);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = pictureSize(outer, PIXELS);
  const ctx = canvas.getContext('2d')!;
  const [left, top] = [Math.round((inner.x - outer.x) * PIXELS), Math.round((inner.y - outer.y) * PIXELS)];

  let fields: Fields | null = null;
  let bands: Band[] = [];
  let arrived = false;
  let ready = false;
  const scars = new Set<number>();

  const id = ++serial;
  const job: GroundJob = { id, state: ground, pixels: PIXELS, season };
  /** Without a worker, the same bands come from here. */
  let own: Generator<Band> | null = null;
  const byHand = (): void => {
    waiting.delete(id);
    bands = [];
    fields = fieldsOf(ground, layout);
    own = paintGround(fields, layout.seed, PIXELS, season);
    changed();
  };
  const helper = hire();
  if (helper) {
    waiting.set(id, (message) => {
      if (!message) {
        byHand();
        return;
      }
      if (message.fields) fields = message.fields;
      if (message.band) bands.push(message.band);
      if (message.done) {
        arrived = true;
        waiting.delete(id);
      }
      changed();
    });
    helper.postMessage(job);
  } else byHand();

  const inUnits = (): void => ctx.setTransform(PIXELS, 0, 0, PIXELS, -outer.x * PIXELS, -outer.y * PIXELS);
  function* paint(): Generator<void> {
    for (let done = 0; done < height;) {
      const band = own ? own.next().value as Band | undefined : bands.shift();
      if (!band) {
        if (own || arrived) break;
        yield;
        continue;
      }
      ctx.resetTransform();
      ctx.putImageData(new ImageData(band.data, width, band.height), left, top + band.top);
      done = band.top + band.height;
      yield;
    }
    // Smoke and fire are needed soon, and take a moment to make.
    sprites();
    yield;
    inUnits();
    ctx.save();
    ctx.beginPath();
    ctx.rect(inner.x, inner.y, inner.width, inner.height);
    ctx.clip();
    yield* paintScenery(ctx, ground, fields!, layout, season);
    ctx.restore();
    drawFrame(ctx, map);
    ready = true;
    changed();
  }
  const painting = paint();
  let over = false;

  return {
    map, season, layout,
    get fields() { return fields; },
    get ready() { return ready; },
    work(ms) {
      const until = performance.now() + ms;
      while (!over && performance.now() < until) {
        // Nothing has come from the worker yet. It calls when it has.
        if (!ready && !own && !arrived && bands.length === 0) return false;
        over = painting.next().done === true;
      }
      return !over;
    },
    draw(target) {
      target.drawImage(canvas, outer.x, outer.y, outer.width, outer.height);
    },
    scar(marks) {
      if (!ready) return;
      for (const mark of marks) {
        if (scars.has(mark.seed)) continue;
        scars.add(mark.seed);
        ctx.save();
        inUnits();
        ctx.beginPath();
        ctx.rect(inner.x, inner.y, inner.width, inner.height);
        ctx.clip();
        drawMark(ctx, mark, fields!);
        ctx.restore();
      }
    },
  };
}

function drawMark(ctx: CanvasRenderingContext2D, { kind, at, to, size, seed }: Mark, fields: Fields): void {
  if (kind === 'tracks') {
    const long = Math.hypot(to.x - at.x, to.y - at.y);
    const angle = Math.atan2(to.y - at.y, to.x - at.x);
    ctx.setLineDash([1.1, 1]);
    ctx.strokeStyle = `rgba(62, 46, 26, ${0.34 * size})`;
    ctx.lineWidth = 2.5 * size;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    for (const side of [-1, 1]) {
      const [dx, dy] = [-Math.sin(angle) * side * 5.6, Math.cos(angle) * side * 4.4 + 6];
      const steps = Math.ceil(long / 6);
      for (let i = 0; i <= steps; i++) {
        const [x, y] = [at.x + ((to.x - at.x) * i) / steps + dx, at.y + ((to.y - at.y) * i) / steps + dy + (hash(seed, i, side) - 0.5) * 0.7];
        const wet = sample(fields, fields.river, { x, y }) < RIVER + 1;
        if (i === 0 || wet) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
    return;
  }
  // Nothing stays on the water.
  if (sample(fields, fields.river, at) < RIVER + 2 || sample(fields, fields.sea, at) > 0.45) return;
  const { x, y } = at;
  const r = size * (kind === 'scorch' ? 0.95 : 0.46);
  const burnt = ctx.createRadialGradient(x, y, 0, x, y, r * 2);
  burnt.addColorStop(0, `rgba(22, 17, 12, ${kind === 'scorch' ? 0.72 : 0.6})`);
  burnt.addColorStop(0.55, `rgba(34, 27, 18, ${kind === 'scorch' ? 0.42 : 0.34})`);
  burnt.addColorStop(1, 'rgba(40, 32, 20, 0)');
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, 0.62);
  ctx.translate(-x, -y);
  ctx.fillStyle = burnt;
  ctx.fillRect(x - 2 * r, y - 2 * r, 4 * r, 4 * r);
  // Earth that was thrown out
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2 + hash(seed, i, 1) * 0.5;
    const [near, far] = [r * 0.8, r * (1.3 + 1.3 * hash(seed, i, 2))];
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(angle - 0.09) * near, y + Math.sin(angle - 0.09) * near);
    ctx.lineTo(x + Math.cos(angle) * far, y + Math.sin(angle) * far);
    ctx.lineTo(x + Math.cos(angle + 0.09) * near, y + Math.sin(angle + 0.09) * near);
    ctx.fillStyle = `rgba(48, 36, 22, ${0.24 + 0.22 * hash(seed, i, 3)})`;
    ctx.fill();
  }
  if (kind === 'crater') {
    ctx.beginPath();
    ctx.arc(x, y, r * 0.82, 0, Math.PI * 2);
    ctx.fillStyle = '#6e5a3c';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + r * 0.05, y + r * 0.05, r * 0.66, 0, Math.PI * 2);
    ctx.fillStyle = '#2a2117';
    ctx.fill();
    // The far wall of the hole is in the sun.
    ctx.beginPath();
    ctx.arc(x + r * 0.05, y + r * 0.05, r * 0.6, 0, Math.PI * 0.75);
    ctx.strokeStyle = 'rgba(176, 148, 102, 0.75)';
    ctx.lineWidth = r * 0.16;
    ctx.stroke();
  }
  ctx.restore();
}
