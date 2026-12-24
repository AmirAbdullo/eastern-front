import { describe } from 'vitest';
import { testComputer, testRandomPlay } from './playTests';

describe('playing overlord', () => {
  testRandomPlay('overlord');
  testComputer('overlord');
});
