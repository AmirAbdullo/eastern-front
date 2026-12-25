import { describe, expect, it } from 'vitest';
import { decodeArcs, decodeLine, decodeSteps, encodeArcs, encodeLine, encodeSteps, ringsOf, type Arc, type Pair } from './lines';

const points = (...line: Pair[]) => line.map(([x, y]) => ({ x, y }));

describe('the map as text', () => {
  it('gives lines and steps back to half a map unit', () => {
    expect(decodeLine(encodeLine([[8254.1, 1765.8], [8250, 1700.5], [-3, 0]]))).toEqual(points([8254, 1766], [8250, 1700.5], [-3, 0]));
    expect(decodeSteps(encodeSteps([[2.5, -1], [0, 400]]))).toEqual(points([2.5, -1], [0, 400]));
  });

  /** Two squares next to each other, the second with a square hole in it. */
  const arcs = [
    { left: 0, right: 1, dry: false, line: [[10, 0], [0, 0], [0, 10], [10, 10]] },
    { left: 5, right: 9, dry: true, line: [[13, 3], [16, 3], [16, 6], [13, 6], [13, 3]] },
    { left: 1, right: 5, dry: true, line: [[10, 0], [10, 10]] },
    { left: 5, right: 0, dry: false, line: [[10, 0], [20, 0], [20, 10], [10, 10]] },
  ] as const;

  it('keeps every border with what is on its sides, whichever way it runs', () => {
    /** The same border the other way around, if the smaller number would be on its right. */
    const upright = ({ left, right, dry, line }: Arc<{ x: number; y: number }>) =>
      (left < right ? { left, right, dry, line } : { left: right, right: left, dry, line: line.toReversed() });
    const before = arcs.map((arc) => upright({ ...arc, line: points(...arc.line) }));
    const after = decodeArcs(encodeArcs(arcs)).map(upright);
    expect(after).toHaveLength(before.length);
    for (const arc of before) expect(after).toContainEqual(arc);
  });

  it('closes the outlines of provinces and of regions', () => {
    const back = decodeArcs(encodeArcs(arcs));
    expect(ringsOf(back).get(1)!.map((ring) => ring.length)).toEqual([2]);
    expect(ringsOf(back).get(5)!.map((ring) => ring.length).toSorted()).toEqual([1, 2]);
    // Both squares as one: the border between them is gone.
    const whole = ringsOf(back, (number) => (number === 5 ? 1 : number)).get(1)!;
    expect(whole.flat().map((arc) => back[arc < 0 ? -1 - arc : arc]!).some(({ left, right }) => left + right === 6)).toBe(false);
  });
});
