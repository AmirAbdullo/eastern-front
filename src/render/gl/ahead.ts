import type { GlProgram } from 'pixi.js';
import type { Step } from './steps';

/** From KHR_parallel_shader_compile, which TypeScript does not know. */
interface Parallel {
  readonly COMPLETION_STATUS_KHR: number;
}

/** Longer than this nobody waits: then PixiJS asks for the programs, and the page stands still for the rest. */
const PATIENCE = 4000;

/**
 * Has the graphics card learn programs beside other work. PixiJS makes a program when it is first drawn with and waits for it
 * at once, up to 60 ms for each. These here are made from the same texts, and all of them at the same time. The browser keeps
 * what comes out, so when PixiJS asks for the same again, it is there.
 */
export function* learn(gl: WebGL2RenderingContext, programs: readonly GlProgram[]): Generator<Step> {
  // Without it nobody can ask whether they are done without waiting for them.
  const parallel = gl.getExtension('KHR_parallel_shader_compile') as Parallel | null;
  if (!parallel) return;
  const made: { readonly program: WebGLProgram; readonly shaders: readonly WebGLShader[] }[] = [];
  try {
    for (const { vertex, fragment } of new Set(programs)) {
      const program = gl.createProgram();
      const shaders = ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const).map(([kind, text]) => {
        const shader = gl.createShader(kind)!;
        gl.shaderSource(shader, text!);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
        return shader;
      });
      gl.linkProgram(program);
      made.push({ program, shaders });
      yield;
    }
    gl.flush();
    const end = performance.now() + PATIENCE;
    while (!gl.isContextLost() && performance.now() < end && made.some(({ program }) => !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))) yield 'wait';
  } finally {
    for (const { program, shaders } of made) {
      for (const shader of shaders) gl.deleteShader(shader);
      gl.deleteProgram(program);
    }
  }
}
