import { ruleset } from '../../data/ruleset';
import { strategicWeights } from '../../data/strategicAi';
import { tacticalWeights } from '../../data/tacticalAi';
import { playTick } from '../../src/ai/strategic';
import { planNextStep } from '../../src/ai/tactical';
import { hasWayOut } from '../../src/core/movement';
import { attackersOf } from '../../src/core/campaign/combat';
import { applyOrder, canFight } from '../../src/core/campaign/orders';
import type { CampaignState } from '../../src/core/campaign/types';
import { writeSave } from '../../src/core/campaign/save';
import { createCampaign, dayOf } from '../../src/core/campaign/world';
import { playCampaign, worldOf } from '../campaigns';

/** What a save needs to be moved to another day. */
export function clockOf(id: string): { startDate: string; hoursPerTick: number } {
  const { scenario: { startDate }, rules: { hoursPerTick } } = worldOf(id);
  return { startDate, hoursPerTick };
}

/** The invasion of the USSR on the map of the Eastern Front, and on that of the whole world. */
const campaigns = { east: 'grandCampaign', world: 'world1941' } as const;

/** Half a year of war, played by the computer on all sides, as a save for the USSR. It always comes out the same. */
export function lateWar(where: keyof typeof campaigns): string {
  const world = worldOf(campaigns[where]);
  let last: CampaignState | null = null;
  playCampaign(world, 4, { days: 175, watch: (state) => { if (!state.winner) last = state; } });
  const campaign = last as CampaignState | null;
  if (!campaign) throw new Error('The war was over at once');
  console.log(`${dayOf(world, campaign.tick)}: ${campaign.units.length} units, ${Object.keys(campaign.battles).length} battles, ${campaign.groups.length} armies`);
  return writeSave({ player: 'ussr', campaign });
}

/** The invasion in 1941 for the USSR, on a day on which several of its units are cut off, and each side holds men of the other. Only good for looking at it. */
export function withPocket(): string {
  const world = worldOf('world1941');
  let state = createCampaign(world, 4);
  while (!state.winner && state.tick < 900) {
    // The player's pockets wait for a word.
    state = playTick(state, world, strategicWeights, (side) => side !== 'ussr' || !state.pockets.some((pocket) => pocket.side === 'ussr')).state;
    const pocket = state.pockets.find(({ side, unitIds }) => side === 'ussr' && unitIds.length >= 2);
    if (!pocket || state.tick - pocket.since < 4) continue;
    // Some prisoners on both sides, for something to talk about.
    state = { ...state, prisoners: { ...state.prisoners, 'ussr|germany': 14, 'germany|ussr': Math.max(state.prisoners['germany|ussr'] ?? 0, 38) } };
    console.log(`${dayOf(world, state.tick)}: ${pocket.unitIds.length} units cut off at ${pocket.provinces[0]}, ${JSON.stringify(state.prisoners)}`);
    // Germany proposes to swap some of them.
    const give = 14;
    return writeSave({ player: 'ussr', campaign: applyOrder(state, world, 'germany', { type: 'offer', to: 'ussr', deal: { type: 'exchange', give, get: give } }).state });
  }
  throw new Error('No such pocket');
}

/** The Soviet Union in summer 1941, right after the question about Kiev has come up, with burned land behind the front. */
export function withRetreat(): string {
  const world = worldOf('world1941');
  for (let seed = 1; seed <= 6; seed++) {
    let state = createCampaign(world, seed);
    while (!state.winner && state.tick < 600) {
      state = playTick(state, world, strategicWeights).state;
      if (!state.story.ussr!.open.some(({ id }) => id === 'kiev')) continue;
      console.log(`${dayOf(world, state.tick)}: ${Object.keys(state.scorched).length} burned provinces, seed ${seed}`);
      return writeSave({ player: 'ussr', campaign: state });
    }
  }
  throw new Error('No such decision');
}

/** Germany in 1938, right after a decision has come up, with some made before it that left the path of history. */
export function withDecision(): string {
  const world = worldOf('world1936');
  let state = { ...createCampaign(world, 4), paths: { germany: 'west' } };
  const isDue = () => state.story.germany!.open.some(({ id }) => id === 'munich');
  while (state.tick < 4400 && !isDue()) {
    state = playTick(state, world, strategicWeights).state as typeof state;
    if (state.story.germany!.open.some(({ id }) => id === 'plan')) {
      state = applyOrder(state, world, 'germany', { type: 'decide', decision: 'plan', option: 'warEconomy' }).state as typeof state;
    }
  }
  if (!isDue()) throw new Error('No such decision');
  return writeSave({ player: 'germany', campaign: state });
}

/** The Soviet Union on the first day of 1936, with every way still open. */
export function atPeace(player = 'ussr'): string {
  return writeSave({ player, campaign: createCampaign(worldOf('world1936'), 1) });
}

/**
 * A big battle on the hex map in its third turn, in the hands of the attacker: with trenches, a reserve that waits, wings, and
 * somebody who is cut off. The computer has played both sides so far.
 */
export function midBattle(): string {
  const world = worldOf('grandCampaign');
  let state = createCampaign(world, 4);
  while (!state.winner && state.tick < 900) {
    state = playTick(state, world, strategicWeights).state;
    for (const [province, { attacker }] of Object.entries(state.battles)) {
      const attackers = attackersOf(state, world, province);
      if (attackers.length < 9 || new Set(attackers.map((unit) => unit.province)).size < 2 || !canFight(state, world, attacker, province)) continue;
      let now = applyOrder(state, world, attacker, { type: 'fight', province }).state;
      for (let steps = 0; steps < 200 && now.hexBattle && !now.hexBattle.state.victory; steps++) {
        const battle = now.hexBattle.state;
        const cut = battle.units.filter((unit) => !hasWayOut(battle, ruleset, unit)).length;
        if (battle.turn >= 3 && battle.activeSide === now.hexBattle.attacker && cut > 0 && battle.reserve.some(({ side }) => side === battle.activeSide)) {
          console.log(`${dayOf(world, now.tick)}, ${province}: turn ${battle.turn}, ${battle.units.length} units, ${cut} cut off, ${battle.wings.length} wings`);
          return writeSave({ player: battle.activeSide, campaign: now });
        }
        for (const action of planNextStep(battle, ruleset, tacticalWeights)) now = applyOrder(now, world, attacker, { type: 'battle', action }).state;
      }
    }
  }
  throw new Error('No such battle');
}
