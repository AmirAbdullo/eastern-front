import type { CampaignRules } from '../../src/core/campaign/types';
import { ruleset } from '../ruleset';

export const campaignRules: CampaignRules = {
  battle: ruleset,
  hoursPerTick: 6,
  // An army with its supplies, not a column on an empty road: ten days or so for a region.
  speed: { infantry: 26, tank: 45, artillery: 26, air: 300 },
  enemyGround: 0.45,
  seaSpeed: 60,
  trainDays: { infantry: 30, tank: 50, artillery: 40, air: 50 },
  trainLimit: 2,
  capturedOutput: 0.5,
  upkeep: 0.045,
  farFromHome: 0.6,
  restHp: 0.12,
  restOrg: 7,
  marchOrg: 2,
  hungerHp: 0.25,
  hungerOrg: 6,
  combat: {
    pace: 3.6,
    bite: 0.028,
    width: 5,
    flank: 2,
    guns: 3,
    breakOff: 12,
    landing: 0.75,
    hungry: 0.5,
    surprised: 0.7,
    digIn: 0.5,
    digDays: 10,
    flak: 0.04,
    openGround: 'plains',
  },
  battlefield: {
    units: 8,
    wings: 2,
    smallest: [13, 9],
    largest: [19, 13],
    turns: 10,
    giveWay: 0.5,
    flagGround: 'city',
    ground: {
      plains: [
        { terrain: 'river', share: 0.03, size: 7, line: true },
        { terrain: 'forest', share: 0.08, size: 4 },
        { terrain: 'hills', share: 0.05, size: 4 },
      ],
      forest: [
        { terrain: 'river', share: 0.03, size: 6, line: true },
        { terrain: 'hills', share: 0.04, size: 3 },
        { terrain: 'forest', share: 0.4, size: 8 },
      ],
      hills: [
        { terrain: 'forest', share: 0.08, size: 4 },
        { terrain: 'hills', share: 0.4, size: 8 },
      ],
      city: [
        { terrain: 'forest', share: 0.06, size: 4 },
        { terrain: 'hills', share: 0.04, size: 3 },
        { terrain: 'city', share: 0.16, size: 6, near: 'defender' },
      ],
    },
  },
};
