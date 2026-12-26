import type { Camera, Rect, Size } from './camera';

/** Paints one part of the map in map units, as if there were no camera. Only what is in the area will show. */
export type Paint = (ctx: CanvasRenderingContext2D, pixelsPerUnit: number, area: Rect) => void;

export interface Layer {
  draw(
    ctx: CanvasRenderingContext2D,
    shown: { readonly camera: Camera; readonly view: Size },
    pixelRatio: number,
    bounds: Rect,
    /** What the picture is made from. When one of these is another object, it is painted again. */
    from: readonly unknown[],
    paint: Paint,
  ): void;
}

/** Most pixels a kept picture may have: a screen of 2560x1440 with half of it more on each side. */
const MOST_PIXELS = 16_000_000;
/** Zooming in this much makes the kept picture too blurry, and zooming out this much too big. */
const TOO_BLURRY = 1.25;
const TOO_SHARP = 0.6;

/**
 * Keeps a picture of the part of the map around the camera, because painting thousands of trees
 * for every frame of a drag is too slow. It paints more than what shows, so most frames only copy.
 */
export function createLayer(): Layer {
  let kept: { canvas: HTMLCanvasElement; from: readonly unknown[]; pixels: number; area: Rect } | null = null;
  return {
    draw(ctx, { camera, view }, pixelRatio, bounds, from, paint) {
      const pixels = camera.scale * pixelRatio;
      const seen = overlap(bounds, {
        x: -camera.x / camera.scale, y: -camera.y / camera.scale,
        width: view.width / camera.scale, height: view.height / camera.scale,
      });
      if (seen.width <= 0 || seen.height <= 0) return;
      const fits = kept !== null && from.every((part, i) => part === kept!.from[i]) &&
        pixels <= kept.pixels * TOO_BLURRY && pixels >= kept.pixels * TOO_SHARP && holds(kept.area, seen);
      if (!fits) {
        // As much around it as there is room for, but no more than half a screen on each side.
        const grow = Math.min(Math.sqrt(MOST_PIXELS / (seen.width * seen.height * pixels ** 2)), 2);
        const extra = Math.max(grow - 1, 0) / 2;
        const area = overlap(bounds, {
          x: seen.x - seen.width * extra, y: seen.y - seen.height * extra,
          width: seen.width * (1 + 2 * extra), height: seen.height * (1 + 2 * extra),
        });
        const canvas = kept?.canvas ?? document.createElement('canvas');
        canvas.width = Math.ceil(area.width * pixels);
        canvas.height = Math.ceil(area.height * pixels);
        const inside = canvas.getContext('2d')!;
        inside.setTransform(pixels, 0, 0, pixels, -area.x * pixels, -area.y * pixels);
        inside.lineCap = 'round';
        inside.lineJoin = 'round';
        paint(inside, pixels, area);
        kept = { canvas, from, pixels, area };
      }
      const { canvas, area, pixels: sharpness } = kept!;
      ctx.drawImage(canvas, area.x, area.y, canvas.width / sharpness, canvas.height / sharpness);
    },
  };
}

/** Whether two rectangles have anything in common. */
export function meet(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** How much of two rectangles is the same place. */
export function sharedArea(a: Rect, b: Rect): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

function overlap(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return {
    x, y,
    width: Math.min(a.x + a.width, b.x + b.width) - x,
    height: Math.min(a.y + a.height, b.y + b.height) - y,
  };
}

function holds(area: Rect, { x, y, width, height }: Rect): boolean {
  const near = 0.01;
  return x >= area.x - near && y >= area.y - near &&
    x + width <= area.x + area.width + near && y + height <= area.y + area.height + near;
}
