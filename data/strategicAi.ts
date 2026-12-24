import type { StrategicWeights } from '../src/ai/strategic';

/**
 * What the computer cares about on the campaign map, on the scale of unit cost: 3 is an infantry
 * unit. Check changes with `npm run simulate -- campaign`.
 */
export const strategicWeights: StrategicWeights = {
  mix: { infantry: 5, tank: 3, artillery: 1.5, air: 1.5 },
  land: 1,
  output: 2,
  goal: 60,
  advance: 3,
  kill: 1,
  loss: 0.7,
  cutOff: 0.5,
  danger: 0.4,
  farThreat: 0.3,
  guard: 2,
  mass: 0.8,
  nearness: 0.85,
  worthIt: 0.3,
};
