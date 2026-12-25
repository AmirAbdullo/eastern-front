/*
 * How long the graphics card takes for each part of a frame. (Package C. Later with EXT_disjoint_timer_query_webgl2, one part
 * per frame in turn, because only one question can be open at a time. So far it only draws.)
 */

export type Pass = 'field' | 'surface' | 'glow' | 'drawing' | 'composite' | 'screen';

export interface Timing {
  /** Runs what draws a part of the frame, and may ask the card how long that took. */
  measure(pass: Pass, draw: () => void): void;
  /** Milliseconds for each part, as means over the last answers. Empty when the card does not say. */
  read(): ReadonlyMap<Pass, number>;
  destroy(): void;
}

export function createTiming(_gl: WebGL2RenderingContext): Timing {
  return {
    measure: (_, draw) => draw(),
    read: () => new Map(),
    destroy() {},
  };
}
