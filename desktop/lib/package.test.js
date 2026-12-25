import { expect, it } from 'vitest';
import game from '../../package.json';
import app from '../package.json';

it('has the version of the game, which the About page shows', () => {
  expect(app.version).toBe(game.version);
});

it('names exact versions', () => {
  for (const version of Object.values(app.devDependencies)) expect(version).toMatch(/^\d+\.\d+\.\d+$/);
});
