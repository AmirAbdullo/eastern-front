import type { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { drawTrail, nearHead, trailOf } from './arrows';

const line = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }];
interface Stroke { color: string; alpha: number }

/** Every stroke that a march is drawn with */
function strokesOf(picked: boolean, snow: number): Stroke[] {
  const strokes: Stroke[] = [];
  drawTrail({ moveTo() {}, lineTo() {}, stroke: (one: Stroke) => strokes.push(one) } as unknown as Graphics, line, 10, picked, () => snow);
  return strokes;
}
const most = (strokes: readonly Stroke[], color: string): number => Math.max(...strokes.filter((one) => one.color === color).map(({ alpha }) => alpha));
const [DARK, PALE] = ['#0c0d08', '#f6ecd2'];

describe('the line of a march', () => {
  it('is only strong toward its head, so that long ones do not pull the eye away from the front', () => {
    expect(nearHead(0)).toBeLessThan(0.35);
    expect(nearHead(1)).toBe(1);
    const pale = strokesOf(false, 0).filter(({ color }) => color === PALE).map(({ alpha }) => alpha);
    expect(pale).toEqual(pale.toSorted((a, b) => a - b));
    expect(pale[0]).toBeLessThan(pale.at(-1)! * 0.4);
  });

  it('is strong all along when somebody has picked it', () => {
    expect(strokesOf(true, 0)).toHaveLength(2);
    expect(most(strokesOf(true, 0), PALE!)).toBeGreaterThan(most(strokesOf(false, 0), PALE!));
    const alphas = [...trailOf(line, 10).wedges(0.5, true, true)].map(({ alpha }) => alpha);
    // Wedges come up at the tail and go where the head is.
    expect(Math.min(...alphas.slice(1, -2))).toBe(1);
  });

  it('is dark on snow, where cream would be nothing', () => {
    expect(most(strokesOf(false, 1), DARK!)).toBeGreaterThan(2 * most(strokesOf(false, 0), DARK!));
    expect(most(strokesOf(false, 1), PALE!)).toBeLessThan(most(strokesOf(false, 0), PALE!));
  });
});
