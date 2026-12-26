import type { Texture } from 'pixi.js';
import { borrowedSprites, keepSprites } from '../models/sprites';
import { textureOf } from './labels';

/** Pictures of pieces and signs, painted once with the canvas and then only moved by the graphics card. */
export interface Bakery {
  /**
   * The picture for a key. `width` and `height` are in pixels, and `paint` draws around the middle. When too much is
   * asked for at once, whoever has a name for itself (`who`) gets its last picture until there is time for the new one.
   */
  get(key: string, width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void, who?: string): Texture;
  /** What pictures are made from has changed: all of them for flags, or only those that waited for a model. */
  renew(all: boolean): void;
  /** The most pixels to keep, as the settings say. */
  setMost(pixels: number): void;
  /** Once a frame: throws away what nobody has asked for in a while. Returns whether something is still to be painted. */
  sweep(): boolean;
}

const MOST = 900;
/** 80 MB of pictures, and as much again on the graphics card. Close up on a sharp screen, one piece alone has 0.6 MB. */
const MOST_PIXELS = 20_000_000;
/** How many pictures are painted in one frame, so that the map does not stall. */
const AT_ONCE = 14;

interface Kept {
  readonly texture: Texture;
  readonly canvas: HTMLCanvasElement;
  used: number;
  /** Painted with a model that is still being made. */
  borrowed: boolean;
  stale: boolean;
}

export function createBakery(most = MOST_PIXELS): Bakery {
  const kept = new Map<string, Kept>();
  const last = new Map<string, Kept>();
  let [frame, painted, behind, pixels] = [0, 0, false, 0];
  // The models have pictures of their own, from which these are painted.
  keepSprites(most);
  return {
    get(key, width, height, paint, who) {
      let entry = kept.get(key);
      const isNew = entry === undefined;
      if (isNew || entry!.stale) {
        const before = who === undefined ? undefined : last.get(who);
        if (painted >= AT_ONCE && (entry || (before && !before.texture.destroyed))) {
          behind = true;
          entry ??= before!;
          entry.used = frame;
          return entry.texture;
        }
        if (!entry) {
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(width);
          canvas.height = Math.ceil(height);
          entry = { texture: textureOf(canvas), canvas, used: frame, borrowed: false, stale: false };
          kept.set(key, entry);
          pixels += canvas.width * canvas.height;
        }
        const { canvas } = entry;
        const ctx = canvas.getContext('2d')!;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const loans = borrowedSprites();
        ctx.save();
        paint(ctx);
        ctx.restore();
        entry.borrowed = borrowedSprites() > loans;
        entry.stale = false;
        painted++;
        if (!isNew) entry.texture.source.update();
      }
      if (who !== undefined) last.set(who, entry!);
      entry!.used = frame;
      return entry!.texture;
    },
    renew(all) {
      for (const entry of kept.values()) if (all || entry.borrowed) entry.stale = true;
    },
    setMost(next) {
      most = next;
      keepSprites(next);
    },
    sweep() {
      const wasBehind = behind;
      frame++;
      [painted, behind] = [0, false];
      if ((kept.size > MOST || pixels > most) && frame % 60 === 0) {
        for (const [key, { texture, canvas, used }] of kept) {
          if (used > frame - 240) continue;
          texture.destroy(true);
          kept.delete(key);
          pixels -= canvas.width * canvas.height;
        }
        for (const [who, { texture }] of last) if (texture.destroyed) last.delete(who);
      }
      return wasBehind;
    },
  };
}
