/*
 * Work that is done in small steps, so that the page answers in between. Each step is a turn of a generator, and whoever runs
 * it decides how many of them fit into one go.
 */

/**
 * What a step may say. `wait`: there is nothing to do before something else has arrived. `enough`: no more in this go, because
 * the browser still has to do a part of the work that no clock here can see.
 */
export type Step = void | 'wait' | 'enough';

/** The results of some works, in their order. */
type Results<Works extends readonly Generator<Step, unknown>[]> = { -readonly [i in keyof Works]: Works[i] extends Generator<Step, infer Result> ? Result : never };

/**
 * Does several works side by side, in turn: while one waits, the others go on. Whoever has done `enough` comes again once the
 * others can do no more, which is a good time for it.
 */
export function* together<const Works extends readonly Generator<Step, unknown>[]>(...works: Works): Generator<Step, Results<Works>> {
  const results: unknown[] = works.map(() => undefined);
  const left = new Set(works.keys());
  const resting = new Set<number>();
  try {
    while (left.size > 0) {
      let isWaiting = true;
      for (const i of left) {
        if (resting.has(i)) continue;
        const { done, value } = works[i]!.next();
        if (done) {
          left.delete(i);
          results[i] = value;
        } else if (value === 'enough') resting.add(i);
        else if (value === 'wait') continue;
        isWaiting = false;
        yield;
      }
      if (!isWaiting) continue;
      yield resting.size > 0 ? 'enough' : 'wait';
      resting.clear();
    }
  } finally {
    // Whoever gives up halfway gives up all of them, so that they can clean up.
    for (const i of left) works[i]!.return(undefined);
  }
  return results as Results<Works>;
}

/** Waits for a promise. If it fails, so does this. */
export function* arrival<T>(promise: Promise<T>): Generator<Step, T> {
  let state: { readonly value: T } | { readonly error: unknown } | null = null;
  promise.then((value) => { state = { value }; }, (error: unknown) => { state = { error }; });
  // TypeScript does not see that the lines above change it later.
  const now = (): typeof state => state;
  for (let found = now(); ; found = now()) {
    if (found && 'error' in found) throw found.error;
    if (found) return found.value;
    yield 'wait';
  }
}

/** All steps of something at once. */
export function finish<T>(steps: Generator<Step, T>): T {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/** A step below this many milliseconds found everything there already. */
const NOTHING = 0.5;

/** Each step that does something in a go of its own, because the browser does most of its work only after it. */
export function* oneByOne(steps: Generator<Step>): Generator<Step> {
  for (;;) {
    const from = performance.now();
    const { done, value } = steps.next();
    if (done) return;
    yield value ?? (performance.now() - from > NOTHING ? 'enough' : undefined);
  }
}

/** Makes each of many only when it is its turn. */
export function* lazily<From, To>(items: Iterable<From>, make: (item: From) => To): Generator<To> {
  for (const item of items) yield make(item);
}
