import type { Point } from '../core/hex';

export interface MapInput {
  /** `touch` is true for a finger, which had no way to hover first. */
  tap(at: Point, touch: boolean): void;
  /** A right click, or a finger held still. */
  hold?(at: Point): void;
  /** While this says yes, one finger or the mouse draws instead of moving the map. */
  drawing?(): boolean;
  /** Somewhere along a stroke. It ends with null, or with 'drop' when it turned out to be a pinch. */
  stroke?(at: Point | null | 'drop'): void;
  /** The mouse is over the map, or null when it left. */
  hover(at: Point | null): void;
  pan(dx: number, dy: number): void;
  /** `direct` when fingers pinch, so that the map stays under them. */
  zoom(factor: number, at: Point, direct?: boolean): void;
  /** The mouse or finger that moved the map is up. */
  release?(): void;
}

/** A press that travels further than this is a drag, not a tap. */
const DRAG_START = 7;
/** A finger that rests this long, in milliseconds, means the same as a right click. */
const HOLD_MS = 450;

/** Fingers on a touchpad come as a wheel with Ctrl held down, in steps smaller than those of a real wheel. */
const PINCH_STEP = 50;

/** What a turn of the wheel means for the zoom. The map follows fingers one to one, and glides after a wheel. */
export function wheelZoom({ deltaY, deltaMode, ctrlKey }: Pick<WheelEvent, 'deltaY' | 'deltaMode' | 'ctrlKey'>): { factor: number; direct: boolean } {
  // Firefox reports lines instead of pixels, and 1 stands for them.
  const pixels = deltaY * (deltaMode === 1 ? 30 : 1);
  const direct = ctrlKey && deltaMode === 0 && Math.abs(pixels) < PINCH_STEP;
  return { factor: Math.exp(-pixels * (direct ? 0.01 : 0.0015)), direct };
}

/** Turns mouse, pen and touch events on the canvas into taps, drags and zooms. */
export function listenToMap(canvas: HTMLCanvasElement, input: MapInput): void {
  const down = new Map<number, Point>();
  let pressedAt: Point = { x: 0, y: 0 };
  let dragging = false;
  let holding = 0;
  let stroking = false;

  const position = (event: MouseEvent): Point => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    const at = position(event);
    down.set(event.pointerId, at);
    if (down.size === 1) {
      pressedAt = at;
      dragging = false;
      if (input.drawing?.()) {
        stroking = true;
        input.stroke!(at);
      } else if (input.hold && event.pointerType === 'touch') {
        holding = window.setTimeout(() => {
          // Lifting the finger is not a tap any more.
          dragging = true;
          input.hold!(at);
        }, HOLD_MS);
      }
    } else {
      clearTimeout(holding);
      if (stroking) input.stroke!('drop');
      stroking = false;
      dragging = true; // A second finger means pinch, so lifting either one is not a tap.
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    const at = position(event);
    const last = down.get(event.pointerId);
    if (!last) {
      if (event.pointerType === 'mouse') input.hover(at);
      return;
    }
    if (stroking) {
      down.set(event.pointerId, at);
      input.stroke!(at);
      return;
    }
    if (!dragging && Math.hypot(at.x - pressedAt.x, at.y - pressedAt.y) < DRAG_START) return;
    clearTimeout(holding);
    dragging = true;

    const other = [...down].find(([id]) => id !== event.pointerId)?.[1];
    down.set(event.pointerId, at);
    if (!other) {
      input.pan(at.x - last.x, at.y - last.y);
      return;
    }
    const spread = (point: Point) => Math.max(Math.hypot(point.x - other.x, point.y - other.y), 1);
    input.pan((at.x - last.x) / 2, (at.y - last.y) / 2);
    input.zoom(spread(at) / spread(last), { x: (at.x + other.x) / 2, y: (at.y + other.y) / 2 }, true);
  });

  canvas.addEventListener('pointerup', (event) => {
    clearTimeout(holding);
    const wasDown = down.delete(event.pointerId);
    if (stroking) {
      stroking = false;
      input.stroke!(null);
      return;
    }
    if (wasDown && dragging && down.size === 0) input.release?.();
    if (!wasDown || dragging) return;
    input.tap(position(event), event.pointerType === 'touch');
  });
  canvas.addEventListener('pointercancel', (event) => {
    clearTimeout(holding);
    if (stroking) input.stroke!('drop');
    stroking = false;
    down.delete(event.pointerId);
  });
  canvas.addEventListener('contextmenu', (event) => {
    if (!input.hold) return;
    event.preventDefault();
    // A finger that is held down has already been noticed.
    if (down.size === 0) input.hold(position(event));
  });
  canvas.addEventListener('pointerleave', (event) => {
    // A lifted finger "leaves" too, right after its tap. Only a mouse can stop hovering.
    if (event.pointerType === 'mouse') input.hover(null);
  });

  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      const { factor, direct } = wheelZoom(event);
      input.zoom(factor, position(event), direct);
    },
    { passive: false },
  );
}
