import type { CampaignRules } from '../../src/core/campaign/types';
import { ruleset } from '../ruleset';

export const campaignRules: CampaignRules = {
  battle: ruleset,
  // Two regions of our own or one of the enemy's. Tanks can come up from behind and still strike.
  movement: { infantry: 2, tank: 3, artillery: 2, air: 3 },
  enterOwn: 1,
  enterEnemy: 2,
  enterSea: 2,
  stackLimit: 8,
  wingLimit: 2,
  trainLimit: 2,
  capturedOutput: 0.5,
  restHp: 2,
  hungerHp: 3,
  clash: { giveWay: 0.35, inCover: 0.4, confusion: 0.5, flak: 3, openGround: 'plains' },
  battlefield: {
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
