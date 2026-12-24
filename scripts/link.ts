import { ruleset } from '../data/ruleset';
import { tacticalWeights } from '../data/tacticalAi';
import { planNextStep } from '../src/ai/tactical';
import { applyCampaignAction } from '../src/core/campaign/actions';
import { forecastClash } from '../src/core/campaign/clash';
import type { CampaignAction, CampaignState, World } from '../src/core/campaign/types';
import { armyIn, createCampaign, regionDef } from '../src/core/campaign/world';
import { computer, worlds } from './campaigns';

type Attack = Extract<CampaignAction, { type: 'attack' }>;

/** One attack from a campaign, settled both ways. */
export interface Comparison {
  readonly terrain: string;
  readonly attackers: number;
  readonly defenders: number;
  /** Chance to win and average HP losses when resolved automatically. */
  readonly odds: { readonly win: number; readonly own: number; readonly enemy: number };
  /** The same attack played as a battle, the AI on both sides. */
  readonly battle: { readonly won: boolean; readonly own: number; readonly enemy: number };
  readonly by: string;
  readonly turns: number;
  readonly ms: number;
}

/** Fights an attack as a battle, the AI on both sides, up to the moment it can be settled. */
export function playAttack(state: CampaignState, world: World, { unitIds, region }: Attack): CampaignState {
  let now = applyCampaignAction(state, world, { type: 'fight', unitIds, region }).state;
  while (!now.battle!.state.victory) {
    for (const action of planNextStep(now.battle!.state, ruleset, tacticalWeights)) {
      now = applyCampaignAction(now, world, { type: 'battle', action }).state;
    }
  }
  return now;
}

const TARGETS = [0.1, 0.3, 0.5, 0.7, 0.9];

function partNear(target: number, state: CampaignState, world: World, { unitIds, region }: Attack): string[] {
  const { terrain } = regionDef(world, region);
  const miss = unitIds.map((_, i) => {
    const units = state.units.filter((unit) => unitIds.slice(0, i + 1).includes(unit.id));
    return Math.abs(forecastClash(world.rules, units, armyIn(state, region), terrain).win - target);
  });
  return unitIds.slice(0, miss.indexOf(Math.min(...miss)) + 1);
}

export function compare(state: CampaignState, world: World, attack: Attack): Comparison {
  const start = performance.now();
  const attackers = state.units.filter((unit) => attack.unitIds.includes(unit.id));
  const defenders = armyIn(state, attack.region);
  const { terrain } = regionDef(world, attack.region);
  const odds = forecastClash(world.rules, attackers, defenders, terrain);
  const played = playAttack(state, world, attack).battle!.state;
  const lost = (units: typeof attackers) => {
    const left = new Map(played.units.map((unit) => [unit.id, unit.hp]));
    return units.reduce((sum, unit) => sum + unit.hp - (left.get(unit.id) ?? 0), 0);
  };
  return {
    terrain,
    attackers: attackers.length,
    defenders: defenders.length,
    odds: { win: odds.win, own: odds.attackerLoss, enemy: odds.defenderLoss },
    battle: { won: played.victory!.side === state.activeSide, own: lost(attackers), enemy: lost(defenders) },
    by: played.victory!.by,
    turns: played.turn,
    ms: performance.now() - start,
  };
}

/**
 * Attacks from campaigns the AI plays against itself, number `first` up to `last`. The AI hardly
 * ever attacks at bad odds, so part of the army stays behind until the odds are near a target.
 */
export function simulate(first: number, last: number): Comparison[] {
  const found: Comparison[] = [];
  for (let seed = first * 7919 + 1, game = first; found.length < last - first; seed += 104_729, game++) {
    const world = worlds[game % worlds.length]!;
    let state = createCampaign(world, seed);
    let attacks = 0;
    while (!state.winner && state.turn < 20 && found.length < last - first) {
      const action = computer(state, world);
      if (action.type === 'attack' && ++attacks % 7 === 0) {
        const target = TARGETS[found.length % TARGETS.length]!;
        found.push(compare(state, world, { ...action, unitIds: partNear(target, state, world, action) }));
      }
      state = applyCampaignAction(state, world, action).state;
    }
  }
  return found;
}
