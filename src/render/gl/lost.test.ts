import { checkMaxIfStatementsInShader } from 'pixi.js';
import { expect, it, vi } from 'vitest';
import { CardGone, withFewCompiles } from './lost';

/** A card that takes programs with at most so many conditions, or none at all when it is `gone`. It never says that it is gone, as after a crash. */
function card(most: number | 'gone') {
  let source = '';
  const compileShader = vi.fn();
  const gl = {
    createShader: () => ({}), deleteShader: () => {}, compileShader, isContextLost: () => false,
    shaderSource: (_: unknown, text: string) => { source = text; },
    getShaderParameter: () => most !== 'gone' && source.split('if(').length - 1 <= most,
  };
  return { gl: gl as unknown as WebGL2RenderingContext, compileShader };
}

it('ends the search of PixiJS on a card that has gone away', async () => {
  const { gl, compileShader } = card('gone');
  await expect(withFewCompiles(gl, async () => checkMaxIfStatementsInShader(32, gl))).rejects.toThrow(CardGone);
  expect(compileShader.mock.calls.length).toBeLessThan(20);
  expect(gl.compileShader).toBe(compileShader);
});

it('leaves the search alone on a card that works, however little that takes', async () => {
  for (const [most, found] of [[100, 32], [10, 8], [0, 1]] as const) {
    const { gl, compileShader } = card(most);
    expect(await withFewCompiles(gl, async () => checkMaxIfStatementsInShader(32, gl))).toBe(found);
    expect(gl.compileShader).toBe(compileShader);
  }
});
