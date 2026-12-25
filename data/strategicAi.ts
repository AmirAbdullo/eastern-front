import type { StrategicWeights } from '../src/ai/strategic';

/** What the computer cares about on the campaign map. Check changes with `npm run simulate -- campaign`. */
export const strategicWeights: StrategicWeights = {
  every: 8,
  mix: { infantry: 5, tank: 3, artillery: 1.5, air: 1.5 },
  land: 1,
  industry: 1.5,
  building: 0.08,
  goal: 60,
  advance: 3,
  cutOff: 0.5,
  attackAt: 0.55,
  stopAt: 0.4,
  rested: 65,
  exposed: 1,
  line: 3,
  threat: 0.8,
  vital: 25,
  mass: 14,
  wary: 0.15,
  coast: 12,
  far: 0.12,
  bully: { odds: 3, from: '1939-10-01' },
  stances: {
    careful: { attackAt: 0.65, stopAt: 0.5, rested: 80 },
    balanced: { attackAt: 0.55, stopAt: 0.4, rested: 65 },
    bold: { attackAt: 0.42, stopAt: 0.28, rested: 45 },
  },
};
