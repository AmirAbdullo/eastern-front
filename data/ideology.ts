import type { AdviserDef, Ideology, PoliticsRules } from '../src/core/campaign/types';

/*
 * What the ideology system counts with. IDEOLOGY.md explains the math and what happens when one of these changes.
 */

const kinds: readonly Ideology[] = ['democratic', 'fascist', 'communist', 'neutral'];

/** Every kind of ideas has a quiet organizer and a loud speaker. The others work for whoever governs. */
const advisers: Readonly<Record<string, AdviserDef>> = {
  ...Object.fromEntries(kinds.flatMap((id): (readonly [string, AdviserDef])[] => [
    [`organizer.${id}`, { drift: { [id]: 0.5 } }],
    [`speaker.${id}`, { drift: { [id]: 0.8 }, production: -0.06, trust: -5 }],
  ])),
  press: { shield: 0.5 },
  mediator: { calm: 0.5 },
  envoy: { reach: 0.5 },
};

export const politics: PoliticsRules = {
  advisers,
  seats: [2, 1],
  settleDays: 14,
  stayDays: 90,
  roots: 0.02,
  incumbent: 0.3,
  mostDrift: 1,
  history: {
    germany: 'fascist', italy: 'fascist', japan: 'fascist', ussr: 'communist', uk: 'democratic', usa: 'democratic', france: 'democratic', allies: 'democratic',
  },
  exhaustion: { months: 48, time: 0.5, attacked: 0.3, land: 6, capital: 0.3, most: 2, cost: 2, broken: 1 },
  neighbor: { push: 0.4, most: 0.5 },
  resist: 0.35,
  campaign: { push: 1.4, far: 0.8, most: [3, 1], cost: 0.02 },
  majority: 50,
  push: 45,
  crisisDays: 30,
  stand: 40,
  lastStand: 20,
  civilWar: {
    days: 240, output: 0.5, rest: 0.5, loss: 0.2,
    army: { democratic: 0, communist: 0, fascist: 5, neutral: 10 },
    arms: { guns: 30 }, help: [10, 5], again: 60, most: 25, trust: -10,
  },
  overthrow: { from: 40, days: 90, arms: { guns: 30 }, perMan: 1, pause: 365, trust: 10, leverage: 12, guard: 10, worn: 10 },
  unrest: { referendum: 0, coup: 90, civilWar: 120, output: 0.8, rest: 0.8 },
  honeymoon: 10,
  settled: 0.75,
  thanks: [25, 10],
  kin: { 'democratic|neutral': 0.5, 'fascist|neutral': 0.5, 'communist|democratic': 0.25 },
  bond: { same: 0.5, opposed: 0.25, most: 30 },
  joinAt: 20,
};
