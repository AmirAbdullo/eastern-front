/* What happens when the graphics card goes away while the map is being made. This part has no PixiJS, because mapStage.ts needs it at once. */

/** The graphics card went away before the map was there. Unlike after any other error, it is worth it to ask again. */
export class CardGone extends Error {
  override name = 'CardGone';
  constructor(cause?: unknown) {
    super('The graphics card went away.', { cause });
  }
}

/** PixiJS tries a program with as many conditions as the card has places for textures, and then with half of them, down to none. That is 7 for 32 places. */
const MOST = 16;

/**
 * Does `work`, in which no more than so many programs may be compiled. PixiJS looks for the largest one that the card takes, and
 * when the card has gone away it takes none, so that would go on for ever, and the page would never answer again. To ask `isContextLost` is
 * not enough: after a crash the page only hears of it once it has a moment, and this loop leaves it none.
 */
export async function withFewCompiles<T>(gl: WebGL2RenderingContext, work: () => Promise<T>): Promise<T> {
  const { compileShader } = gl;
  let left = MOST;
  gl.compileShader = (shader) => {
    if (--left < 0) throw new CardGone();
    compileShader.call(gl, shader);
  };
  try {
    return await work();
  } finally {
    gl.compileShader = compileShader;
  }
}
