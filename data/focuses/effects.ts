import type { Amounts, Deal, FocusCondition, FocusDef, FocusEffect, FocusTree, Ideology, PeaceTerms, Request, Stat, WayOfChange } from '../../src/core/campaign/types';

/* Short words for what focuses do, so that a tree reads like a table. */

export const factories = (count: number, region?: string): FocusEffect => ({ type: 'factories', count, ...(region && { region }) });
export const boost = (stat: Stat, percent: number, ...units: string[]): FocusEffect =>
  ({ type: 'boost', stat, by: percent / 100, ...(units.length > 0 && { units }) });
export const resources = (amounts: Amounts): FocusEffect => ({ type: 'resources', amounts });
export const equipment = (amounts: Amounts): FocusEffect => ({ type: 'equipment', amounts });
export const units = (unitType: string, count: number, region?: string): FocusEffect =>
  ({ type: 'units', unitType, count, ...(region && { region }) });
export const send = (to: readonly string[], amounts: Amounts): FocusEffect => ({ type: 'send', to, equipment: amounts });
export const war = (on: string, surprise = 0): FocusEffect => ({ type: 'war', on, ...(surprise > 0 && { surprise }) });
export const annex = (side: string): FocusEffect => ({ type: 'annex', side });
export const take = (from: readonly string[], ...regions: string[]): FocusEffect => ({ type: 'take', from, regions });
/** Land that changes hands between others. */
export const give = (to: string, from: readonly string[], ...regions: string[]): FocusEffect => ({ type: 'take', from, regions, to });
export const invite = (side: string, faction: string, onPaper = false): FocusEffect => ({ type: 'invite', side, faction, onPaper });
export const join = (faction: string, onPaper = false): FocusEffect => ({ type: 'join', faction, onPaper });
export const enterWars = (side: string): FocusEffect => ({ type: 'enterWars', with: side });
export const guarantee = (side: string): FocusEffect => ({ type: 'guarantee', side });

export const ships: FocusEffect = { type: 'ships' };

export const trust = (side: string, by: number): FocusEffect => ({ type: 'trust', side, by });
export const aim = (...cities: string[]): FocusEffect => ({ type: 'aim', cities });
/** An offer to another country, which weighs it like any other. */
export const propose = (to: string, deal: Deal): FocusEffect => ({ type: 'propose', to, deal });
export const peace = (terms: PeaceTerms): Deal => ({ type: 'peace', terms });
export const request = (what: Request): Deal => ({ type: 'request', what });
/** Support for some ideas: at once, or a little more every month for good. */
export const sway = (ideology: Ideology, by: number): FocusEffect => ({ type: 'sway', ideology, by });
export const drift = (ideology: Ideology, by: number): FocusEffect => ({ type: 'drift', ideology, by });
export const regime = (ideology: Ideology, way: WayOfChange): FocusEffect => ({ type: 'regime', ideology, way });
export const alert: FocusEffect = { type: 'alert' };
/** Something that another country does. */
export const as = (side: string, effect: FocusEffect): FocusEffect => ({ type: 'as', side, effect });

export const atWar = (on?: string, who?: string): FocusCondition => ({ type: 'atWar', ...(on && { on }), ...(who && { who }) });
export const chose = (decision: string, option: string, side?: string): FocusCondition => ({ type: 'chose', decision, option, ...(side && { side }) });
export const trusts = (side: string, atLeast: number): FocusCondition => ({ type: 'trust', side, atLeast });
export const friends = (side: string): FocusCondition => ({ type: 'friends', side });
/** For a country whose own government is one of these. */
export const ruled = (...by: Ideology[]): FocusCondition => {
  const [one, ...more] = by.map((ideology): FocusCondition => ({ type: 'rule', ideology }));
  return more.length === 0 ? one! : { type: 'any', of: [one!, ...more] };
};
/** The same for another country. A focus waits for it, and is not closed to one's own government. */
export const ruledIn = (side: string, ...by: Ideology[]): FocusCondition => any(...by.map((ideology): FocusCondition => ({ type: 'rule', ideology, side })));

export const leans = (ideology: Ideology, atLeast: number, side?: string): FocusCondition => ({ type: 'support', ideology, atLeast, ...(side && { side }) });
export const holds = (region: string): FocusCondition => ({ type: 'holds', region });
export const not = (of: FocusCondition): FocusCondition => ({ type: 'not', of });
export const any = (...of: FocusCondition[]): FocusCondition => ({ type: 'any', of });
export const atPeace = (on?: string): FocusCondition => ({ type: 'atPeace', ...(on && { on }) });
export const fallen = (side: string): FocusCondition => ({ type: 'fallen', side });
export const from = (date: string): FocusCondition => ({ type: 'date', from: date });

type Rest = Partial<Pick<FocusDef, 'needs' | 'excludes' | 'when' | 'ai' | 'aiWhen'>>;
type Maker = (at: readonly [number, number], days: number, effects: readonly FocusEffect[], rest?: Rest) => FocusDef;

/** A part of the picture of a tree, with a heading of its own. */
export const inLane = (lane: string, defs: FocusTree): FocusTree => Object.fromEntries(Object.entries(defs).map(([id, def]) => [id, { ...def, lane }]));

const maker = (branch: FocusDef['branch']): Maker => (at, days, effects, rest = {}) => ({ branch, at, days, effects, ...rest });
export const political = maker('political');
export const industry = maker('industry');
export const military = maker('military');
