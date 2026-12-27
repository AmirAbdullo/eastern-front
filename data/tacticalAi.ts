import type { TacticalWeights } from '../src/ai/tactical';

/**
 * What the computer cares about in a battle. Everything is on one scale: 3 is an infantry unit,
 * 6 is a tank (their cost in the ruleset). Check changes with `npm run simulate`.
 */
export const tacticalWeights: TacticalWeights = {
  damage: 1,
  kill: 0.6,
  weakened: 0.8,
  driveOff: 0.6,
  driveOffFlag: 2.5,
  noReply: 0.5,
  capture: 5,
  lastFlag: 12,
  rescue: 40,
  hold: 5,
  approach: 2.2,
  danger: 0.7,
  patience: 0.04,
  exposedGuns: 2,
  screen: 1.2,
  company: 0.25,
  call: 2.5,
  commitAt: 0.6,
  commitTurn: 4,
  whim: 0.5,
};
