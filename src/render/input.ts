import type { Point } from '../core/hex';
import { desktop } from '../desktop';

export interface MapInput {
  /** `touch` is true for a finger, which had no way to hover first. With `more`, Shift or Ctrl was held down: it adds to what is picked. */
  tap(at: Point, touch: boolean, more: boolean): void;
  /** A right click, or a finger held still. */
  hold?(at: Point): void;
  /** While this says yes, one finger or the left button draws instead of moving the map. The middle button always moves it. */
  drawing?(): boolean;
  /** Somewhere along a stroke. It ends with null, or with 'drop' when it turned out to be a pinch. */
  stroke?(at: Point | null | 'drop'): void;
  /** The mouse is over the map, or null when it left. */
  hover(at: Point | null): void;
  /** `at` is where the mouse is after that, or the middle between two fingers. */
  pan(dx: number, dy: number, at: Point): void;
  /** `direct` when fingers pinch, so that the map stays under them. */
  zoom(factor: number, at: Point, direct?: boolean): void;
  /** The mouse or finger that moved the map is up. */
  release?(): void;
}

export interface MapPointer {
  /** The map moved under the mouse: says once more where it is, if it still rests on the map. */
  again(): void;
  /** Somebody goes on with the keyboard, so where the mouse lies counts no more until it moves. */
  forget(): void;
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
  return { factor: Math.exp(-pixels * (direct ? 0.01 : 0.0022)), direct };
}

const [LEFT, MIDDLE] = [0, 1];

/** Turns mouse, pen and touch events on the canvas into taps, drags and zooms. */
export function listenToMap(canvas: HTMLCanvasElement, input: MapInput): MapPointer {
  const down = new Map<number, Point>();
  let pressedAt: Point = { x: 0, y: 0 };
  let dragging = false;
  let holding = 0;
  let stroking = false;
  /** Where the mouse rests on the map. */
  let resting: Point | null = null;
  /** The map has moved under it, but a button is still down. */
  let missed = false;
  const hover = (at: Point | null): void => input.hover((resting = at));

  const position = (event: MouseEvent): Point => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== LEFT && event.button !== MIDDLE) return;
    canvas.setPointerCapture(event.pointerId);
    const at = position(event);
    down.set(event.pointerId, at);
    if (down.size === 1) {
      pressedAt = at;
      dragging = false;
      if (event.button === MIDDLE) dragging = true; // It only moves the map, so letting go is not a tap.
      else if (input.drawing?.()) {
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

  // Otherwise Chrome begins to scroll by itself. That also keeps the focus from going to the map.
  canvas.addEventListener('mousedown', (event) => {
    if (event.button !== MIDDLE) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
  });

  canvas.addEventListener('pointermove', (event) => {
    const at = position(event);
    const last = down.get(event.pointerId);
    if (!last) {
      if (event.pointerType === 'mouse') hover(at);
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

    missed = false;
    const other = [...down].find(([id]) => id !== event.pointerId)?.[1];
    down.set(event.pointerId, at);
    if (!other) {
      input.pan(at.x - last.x, at.y - last.y, at);
      return;
    }
    const spread = (point: Point) => Math.max(Math.hypot(point.x - other.x, point.y - other.y), 1);
    const middle = { x: (at.x + other.x) / 2, y: (at.y + other.y) / 2 };
    input.pan((at.x - last.x) / 2, (at.y - last.y) / 2, middle);
    input.zoom(spread(at) / spread(last), middle, true);
  });

  canvas.addEventListener('pointerup', (event) => {
    clearTimeout(holding);
    const wasDown = down.delete(event.pointerId);
    if (stroking) {
      stroking = false;
      input.stroke!(null);
      return;
    }
    if (wasDown && dragging && down.size === 0) {
      input.release?.();
      if (event.pointerType === 'mouse') resting = position(event);
      if (missed && resting) hover(resting);
      missed = false;
    }
    if (!wasDown || dragging) return;
    input.tap(position(event), event.pointerType === 'touch', event.shiftKey || event.ctrlKey || event.metaKey);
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
    if (event.pointerType === 'mouse') hover(null);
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

  return {
    again() {
      if (down.size > 0) missed = true;
      else if (resting) input.hover(resting);
    },
    forget() {
      resting = null;
    },
  };
}

/** Where the keys lie that steer the camera, whatever letters are on them. */
const STEER_KEYS: Readonly<Record<string, Point>> = {
  KeyW: { x: 0, y: -1 },
  KeyA: { x: -1, y: 0 },
  KeyS: { x: 0, y: 1 },
  KeyD: { x: 1, y: 0 },
};

/** Whether a key lies where one steers. Whatever letter is on it there, it is no shortcut as well. */
export const isSteeringKey = ({ code }: Pick<KeyboardEvent, 'code'>): boolean => Object.hasOwn(STEER_KEYS, code);

/** Which way the mouse pushes at the edge of a window of this size: -1, 0 or 1 to the right and down. */
export function edgePush({ x, y }: Point, width: number, height: number): Point {
  const push = (at: number, length: number): number => (at <= 1 ? -1 : at >= length - 2 ? 1 : 0);
  return { x: push(x, width), y: push(y, height) };
}

let desktopIsFull = desktop?.isFullscreen() ?? false;
desktop?.onFullscreen((on) => { desktopIsFull = on; });
/** Only then does the edge of the window stop the mouse, so that nobody goes there by accident. */
const isFullScreen = (): boolean => desktopIsFull || document.fullscreenElement !== null || matchMedia('(display-mode: fullscreen)').matches;

export interface SteeringWork {
  /** Whether the map listens at all: its screen is open, and nothing lies over it. */
  ready(): boolean;
  /** Whether the mouse steers as well, at the edge of a full screen. */
  atEdge(): boolean;
  /** Something may have changed, so the next frame has to ask again. */
  wake(): void;
}

/** Listens for whoever steers the camera with W, A, S and D or at the edge of the screen. Returns where to, for each frame. */
export function listenForSteering({ ready, atEdge, wake }: SteeringWork): () => Point {
  const held = new Set<string>();
  let push: Point = { x: 0, y: 0 };
  const setPush = (next: Point): void => {
    if (next.x === push.x && next.y === push.y) return;
    push = next;
    wake();
  };

  document.addEventListener('keydown', (event) => {
    const { code, target, repeat, ctrlKey, metaKey, altKey } = event;
    if (!isSteeringKey(event) || repeat || ctrlKey || metaKey || altKey || !ready()) return;
    // There, letters are letters.
    if (target instanceof Element && target.closest('input, select, textarea')) return;
    held.add(code);
    wake();
  });
  document.addEventListener('keyup', ({ code }) => held.delete(code));
  // Whoever goes to another window lets go of the keys there.
  addEventListener('blur', () => {
    held.clear();
    setPush({ x: 0, y: 0 });
  });
  document.addEventListener('pointermove', ({ pointerType, buttons, clientX, clientY }) => {
    // Whoever holds a button moves the map, or draws on it.
    setPush(pointerType === 'mouse' && buttons === 0 ? edgePush({ x: clientX, y: clientY }, innerWidth, innerHeight) : { x: 0, y: 0 });
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => setPush({ x: 0, y: 0 }));

  return () => {
    let [x, y] = [0, 0];
    if (held.size === 0 && push.x === 0 && push.y === 0) return { x, y };
    if (!ready()) {
      // A key that is let go while something else is open may never be heard.
      held.clear();
      return { x, y };
    }
    for (const code of held) [x, y] = [x + STEER_KEYS[code]!.x, y + STEER_KEYS[code]!.y];
    if ((push.x !== 0 || push.y !== 0) && atEdge() && isFullScreen()) [x, y] = [x + push.x, y + push.y];
    return { x: Math.sign(x), y: Math.sign(y) };
  };
}
