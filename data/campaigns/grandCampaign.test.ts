import { describe } from 'vitest';
import { testComputer, testRandomPlay } from './playTests';

describe('playing grandCampaign', () => {
  testRandomPlay('grandCampaign');
  testComputer('grandCampaign');
});
