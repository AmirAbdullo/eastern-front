/*
 * How long the graphics card takes for each part of a frame. It answers some frames later, and only one question can be open
 * at a time. So every frame asks about one part, in turn. (Package C.)
 */

export type Pass = 'field' | 'surface' | 'glow' | 'drawing' | 'composite' | 'screen';

export interface Timing {
  /**
   * Runs what draws a part of the frame, and may ask the card how long that took. The same part may come more than once in a
   * frame (`field` does, for its two pictures): their times are added up. Outside of a frame, as while a map is prepared, it
   * only draws.
   */
  measure(pass: Pass, draw: () => void): void;
  /**
   * Milliseconds for each part, as means over the last answers. Frames that left a part out do not count for it: together they
   * are what a frame takes in which all of it is drawn. Empty when the card does not say.
   */
  read(): ReadonlyMap<Pass, number>;
  destroy(): void;
}

/** What only gl/frame.ts gets to see. */
export interface FrameTiming extends Timing {
  begin(): void;
  end(): void;
}

const PASSES: readonly Pass[] = ['field', 'surface', 'glow', 'drawing', 'composite', 'screen'];
/** A mean is taken over so many answers. */
const ANSWERS = 8;
/** A card that is this many answers behind has enough to do. */
const MOST_OPEN = 4;

/** From EXT_disjoint_timer_query_webgl2, which TypeScript does not know. */
interface Timer {
  readonly TIME_ELAPSED_EXT: number;
  readonly GPU_DISJOINT_EXT: number;
}

export function createTiming(gl: WebGL2RenderingContext): FrameTiming {
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as Timer | null;
  const answers = new Map<Pass, number[]>();
  /** Questions without an answer, and those that can be asked again. */
  let open: { readonly pass: Pass; readonly queries: WebGLQuery[] }[] = [];
  const free: WebGLQuery[] = [];
  let asking: (typeof open)[number] | null = null;
  let turn = 0;

  function collect({ GPU_DISJOINT_EXT }: Timer): void {
    const isDone = () => open[0]?.queries.every((query) => gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE) as boolean) ?? false;
    if (!isDone()) return;
    // The card changed its clock or did something else in between: all of these times mean nothing.
    if (gl.getParameter(GPU_DISJOINT_EXT)) {
      free.push(...open.flatMap(({ queries }) => queries));
      open = [];
    }
    while (isDone()) {
      const { pass, queries } = open.shift()!;
      const times = answers.get(pass) ?? [];
      times.push(queries.reduce<number>((sum, query) => sum + (gl.getQueryParameter(query, gl.QUERY_RESULT) as number), 0) / 1e6);
      answers.set(pass, times.slice(-ANSWERS));
      free.push(...queries);
    }
  }

  return {
    begin() {
      if (!timer) return;
      collect(timer);
      asking = open.length < MOST_OPEN ? { pass: PASSES[turn++ % PASSES.length]!, queries: [] } : null;
    },
    measure(pass, draw) {
      // Scripts that measure whole frames ask from outside, and two questions at once are an error.
      if (!timer || asking?.pass !== pass || gl.getQuery(timer.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) {
        draw();
        return;
      }
      const query = free.pop() ?? gl.createQuery();
      gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
      try {
        draw();
      } finally {
        gl.endQuery(timer.TIME_ELAPSED_EXT);
      }
      asking.queries.push(query);
    },
    end() {
      if (asking && asking.queries.length > 0) open.push(asking);
      asking = null;
    },
    read: () => new Map([...answers].map(([pass, times]) => [pass, times.reduce((sum, time) => sum + time, 0) / times.length])),
    destroy() {
      for (const query of [...free, ...open.flatMap(({ queries }) => queries)]) gl.deleteQuery(query);
      [open, asking] = [[], null];
      free.length = 0;
      answers.clear();
    },
  };
}
