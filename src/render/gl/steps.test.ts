import { describe, expect, it } from 'vitest';
import { arrival, finish, lazily, oneByOne, together, type Step } from './steps';

/** Says what it does into `diary`, and returns its name. */
function* worker(name: string, diary: string[], says: readonly Step[]): Generator<Step, string> {
  for (const [i, step] of says.entries()) {
    diary.push(`${name}${i}`);
    yield step;
  }
  return name;
}

describe('works in steps', () => {
  it('goes on with one while the other waits, and keeps the results in order', () => {
    const diary: string[] = [];
    let isThere = false;
    function* late(): Generator<Step, number> {
      while (!isThere) yield 'wait';
      return 7;
    }
    const both = together(late(), worker('b', diary, [undefined, undefined]));
    expect(both.next().value).toBeUndefined();
    expect(both.next().value).toBeUndefined();
    expect(both.next().value).toBeUndefined();
    expect(diary).toEqual(['b0', 'b1']);
    // Now there is nothing left but to wait.
    expect(both.next().value).toBe('wait');
    isThere = true;
    expect(finish(both)).toEqual([7, 'b']);
  });

  it('lets the one that has done enough rest until the others are through', () => {
    const diary: string[] = [];
    const says: Step[] = [];
    for (const step of together(worker('a', diary, ['enough', 'enough']), worker('b', diary, [undefined, undefined]))) says.push(step);
    expect(diary).toEqual(['a0', 'b0', 'b1', 'a1']);
    expect(says).toContain('enough');
  });

  it('lets everybody clean up when somebody gives up halfway', () => {
    let isClean = false;
    function* tidy(): Generator<Step> {
      try {
        for (;;) yield 'wait';
      } finally {
        isClean = true;
      }
    }
    const work = together(tidy());
    work.next();
    work.return([undefined]);
    expect(isClean).toBe(true);
  });

  it('waits for a promise, and fails with it', async () => {
    const [good, bad] = [arrival(Promise.resolve(3)), arrival(Promise.reject(new Error('gone')))];
    expect([good.next().value, bad.next().value]).toEqual(['wait', 'wait']);
    await Promise.resolve();
    expect(good.next()).toEqual({ done: true, value: 3 });
    expect(() => bad.next()).toThrow('gone');
  });

  it('gives a step that takes long a turn of its own', () => {
    function* slow(): Generator<Step> {
      yield;
      for (const end = performance.now() + 3; performance.now() < end;);
      yield;
    }
    expect([...oneByOne(slow())].at(-1)).toBe('enough');
  });

  it('makes each thing only when it is asked for', () => {
    const made: number[] = [];
    const all = lazily([1, 2, 3], (n) => { made.push(n); return n * 2; });
    expect(all.next().value).toBe(2);
    expect(made).toEqual([1]);
    expect([...all]).toEqual([4, 6]);
  });
});
