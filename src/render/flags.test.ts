import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ideology } from '../core/campaign/types';

/** The browser, as far as a flag needs it: pictures that are still on their way, and frames that come when the test says so. */
let frames: (() => void)[] = [];
const nextFrame = (): void => frames.splice(0).forEach((frame) => frame());
beforeEach(() => {
  frames = [];
  vi.resetModules();
  vi.stubGlobal('requestAnimationFrame', (frame: () => void) => frames.push(frame));
  vi.stubGlobal('Image', class {
    complete = false;
    addEventListener(): void {}
  });
});
afterEach(() => vi.unstubAllGlobals());

const under = (rule: Ideology) => (id: string): Ideology | undefined => (id === 'spain' ? rule : undefined);

describe('another campaign', () => {
  /** A map that has drawn the flag of Spain under a democracy. */
  async function map() {
    const { drawFlag, useFlagsOf, whenFlagLoads } = await import('./flags');
    const heard = vi.fn();
    whenFlagLoads(heard);
    useFlagsOf(under('democratic'));
    drawFlag({} as CanvasRenderingContext2D, 'spain', 0, 0, 24, 16);
    nextFrame();
    heard.mockClear();
    return { useFlagsOf, heard };
  }

  it('has kept pictures made again when a flag on them is another one now', async () => {
    const { useFlagsOf, heard } = await map();
    useFlagsOf(under('neutral'));
    nextFrame();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('leaves them as they are when no flag has changed', async () => {
    const { useFlagsOf, heard } = await map();
    useFlagsOf(under('democratic'));
    nextFrame();
    expect(heard).not.toHaveBeenCalled();
  });

  it('is told apart by what was drawn, not by what the campaign before would say now', async () => {
    const { useFlagsOf, heard } = await map();
    // The campaign changes first, and is asked for its flags afterward.
    let rule: Ideology = 'democratic';
    useFlagsOf((id) => under(rule)(id));
    rule = 'neutral';
    useFlagsOf((id) => under(rule)(id));
    nextFrame();
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
