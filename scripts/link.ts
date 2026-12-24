import { ruleset } from '../data/ruleset';
import { strategicWeights } from '../data/strategicAi';
import { tacticalWeights } from '../data/tacticalAi';
import { planNextStep } from '../src/ai/tactical';
import { playTick } from '../src/ai/strategic';
import { advance } from '../src/core/campaign/advance';
import { attackersOf, forecast } from '../src/core/campaign/combat';
import { applyOrder, canFight } from '../src/core/campaign/orders';
import type { CampaignState, World } from '../src/core/campaign/types';
import { armyIn, createCampaign, onGround, regionDef } from '../src/core/campaign/world';
import { worlds } from './campaigns';

/** One battle from a campaign, fought out both ways. */
export interface Comparison {
  readonly terrain: string;
  readonly attackers: number;
  readonly defenders: number;
  /** How it leaned at the start, and how it ended when left to the clock. */
  readonly balance: number;
  readonly auto: { readonly won: boolean; readonly own: number; readonly enemy: number };
  /** The same battle on the hex map, the AI on both sides. */
  readonly battle: { readonly won: boolean; readonly own: number; readonly enemy: number };
  readonly by: string;
  readonly turns: number;
  readonly ms: number;
}

/** Plays a battle on the hex map, the AI on both sides, up to the moment it can be settled. */
export function playOnHexes(state: CampaignState, world: World, region: string): CampaignState {
  const { attacker } = state.battles[region]!;
  let now = applyOrder(state, world, attacker, { type: 'fight', region }).state;
  while (!now.hexBattle!.state.victory) {
    for (const action of planNextStep(now.hexBattle!.state, ruleset, tacticalWeights)) {
      now = applyOrder(now, world, attacker, { type: 'battle', action }).state;
    }
  }
  return now;
}

export function compare(state: CampaignState, world: World, region: string): Comparison {
  const start = performance.now();
  const attackers = attackersOf(state, world, region);
  const defenders = onGround(world, armyIn(state, region));
  const { attacker } = state.battles[region]!;
  const played = playOnHexes(state, world, region).hexBattle!.state;
  const settled = applyOrder(playOnHexes(state, world, region), world, attacker, { type: 'settle' });
  const result = settled.events.find((event) => event.type === 'battleEnded')!;
  // Only this battle goes on, so nobody joins it or leaves.
  let left: CampaignState = {
    ...state,
    units: [...attackers, ...defenders].map((unit) => (unit.path[0] === region ? unit : { ...unit, path: [] })),
  };
  let auto = null;
  for (let i = 0; i < 400 && !auto; i++) {
    const next = advance(left, world);
    left = next.state;
    auto = next.events.find((event) => event.type === 'battleEnded' && event.region === region) ?? null;
  }
  const end = auto?.type === 'battleEnded' ? auto : { won: false, attackerLoss: 0, defenderLoss: 0 };
  return {
    terrain: regionDef(world, region).terrain,
    attackers: attackers.length,
    defenders: defenders.length,
    balance: forecast(state, world, attackers, defenders, region).balance,
    auto: { won: end.won, own: end.attackerLoss, enemy: end.defenderLoss },
    battle: { won: result.won, own: result.attackerLoss, enemy: result.defenderLoss },
    by: played.victory!.by,
    turns: played.turn,
    ms: performance.now() - start,
  };
}

/** Battles from campaigns the AI plays against itself, number `first` up to `last`. */
export function simulate(first: number, last: number): Comparison[] {
  const found: Comparison[] = [];
  for (let seed = first * 7919 + 1, game = first; found.length < last - first; seed += 104_729, game++) {
    const world = worlds[game % worlds.length]!;
    let state = createCampaign(world, seed);
    let battles = 0;
    while (!state.winner && state.tick < 1200 && found.length < last - first) {
      const result = playTick(state, world, strategicWeights);
      state = result.state;
      for (const event of result.events) {
        if (event.type !== 'battleStarted' || ++battles % 6 !== 0 || found.length === last - first) continue;
        if (canFight(state, world, event.attacker, event.region)) found.push(compare(state, world, event.region));
      }
    }
  }
  return found;
}
