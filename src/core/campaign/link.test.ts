import { describe, expect, it } from 'vitest';
import { barbarossa } from '../../../data/campaigns/barbarossa';
import { campaignRules } from '../../../data/campaigns/campaignRules';
import { createBattle, terrainAt } from '../battle';
import { sameHex, toOffset } from '../hex';
import type { BattleState, Unit } from '../types';
import { applyCampaignAction } from './actions';
import { buildBattlefield } from './battlefield';
import type { CampaignAction, CampaignState, World } from './types';
import { armyIn, createCampaign, newUnit } from './world';

const world: World = { scenario: barbarossa, rules: campaignRules };
const { battle: rules } = campaignRules;
const start = createCampaign(world, 7);
const idsIn = (state: CampaignState, region: string) => armyIn(state, region).map(({ id }) => id);
const act = (state: CampaignState, action: CampaignAction) => applyCampaignAction(state, world, action);

const fight: CampaignAction = { type: 'fight', unitIds: idsIn(start, 'warsaw'), region: 'bialystok' };
const fighting = act(start, fight).state;

/** The campaign with its battle ended by hand: `hp` says what is left of each unit. */
function ended(state: CampaignState, winner: string, hp: (unit: Unit) => number): CampaignState {
  const battle = state.battle!;
  const units = battle.state.units.map((unit) => ({ ...unit, hp: hp(unit) })).filter((u) => u.hp > 0);
  const wings = battle.state.wings.map((wing) => ({ ...wing, hp: 4 }));
  const over: BattleState = { ...battle.state, units, wings, victory: { side: winner, by: 'rout' } };
  return { ...state, battle: { ...battle, state: over } };
}

describe('the battlefield', () => {
  it('works for every region and any two armies, and puts nobody in the river', () => {
    const types = Object.keys(rules.unitTypes).filter((type) => type !== 'air');
    const army = (side: string, count: number, shift: number) => {
      const raised = {};
      return Array.from({ length: count }, (_, i) =>
        newUnit(world, raised, side, side, types[(i + shift) % types.length]!, 'berlin'));
    };
    let seed = 1;
    for (const region of Object.keys(barbarossa.regions)) {
      for (const [a, d] of [[1, 1], [8, 8], [3, 8], [8, 2]] as const) {
        seed += 97;
        const [attacker, defender] = seed % 2 ? ['germany', 'ussr'] : ['ussr', 'germany'];
        const scenario = buildBattlefield(world, army(attacker!, a, seed % 3), army(defender!, d, seed % 2), region, seed);
        const battle = createBattle(scenario, rules, seed);
        expect(battle.units).toHaveLength(a + d);
        expect(battle.activeSide).toBe(attacker);
        for (const unit of battle.units) {
          expect(terrainAt(battle, unit.hex)).not.toBe('river');
          // The first side of the campaign stands on the left, whoever attacks.
          expect(toOffset(unit.hex).col < battle.map.cols / 2).toBe(unit.side === 'germany');
        }
        expect(battle.objectives.map(({ owner }) => owner)).toEqual([attacker, defender, defender]);
        const [, front] = battle.objectives;
        // Guns never stand in front, so an army of guns leaves the flag there empty.
        const manned = battle.units.some(({ side, type }) => side === defender && type !== 'artillery');
        expect(battle.units.some(({ hex }) => sameHex(hex, front!.hex))).toBe(manned);
      }
    }
  });

  it('is mostly made of the ground of its region', () => {
    const share = (region: string, terrain: string) => {
      let count = 0;
      let all = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const { map } = createBattle(
          buildBattlefield(world, armyIn(start, 'warsaw'), armyIn(start, 'bialystok'), region, seed), rules);
        count += map.terrain.filter((id) => id === terrain).length;
        all += map.terrain.length;
      }
      return count / all;
    };
    expect(share('bialystok', 'forest')).toBeGreaterThan(share('lvov', 'forest') + 0.15);
    expect(share('cracow', 'hills')).toBeGreaterThan(share('lvov', 'hills') + 0.15);
    expect(share('moscow', 'city')).toBeGreaterThan(share('lvov', 'city') + 0.05);
    expect(share('lvov', 'plains')).toBeGreaterThan(0.7);
  });
});

describe('fighting an attack as a battle', () => {
  it('brings the real units, with their names and wounds', () => {
    const hurt = { ...start, units: start.units.map((unit, i) => ({ ...unit, hp: 3 + (i % 7) })) };
    const { battle } = act(hurt, fight).state;
    const inBattle = [...battle!.state.units, ...battle!.state.wings].map(({ id, type, number, hp }) => ({ id, type, number, hp }));
    const onMap = [...armyIn(hurt, 'warsaw'), ...armyIn(hurt, 'bialystok')]
      .map(({ id, type, number, hp }) => ({ id, type, number, hp }));
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
    expect(inBattle.toSorted(byId)).toEqual(onMap.toSorted(byId));
  });

  it('is repeatable, plain JSON, and gives other maps on other days', () => {
    expect(act(start, fight).state).toEqual(fighting);
    expect(JSON.parse(JSON.stringify(fighting))).toEqual(fighting);
    const other = act({ ...start, seed: 8 }, fight).state;
    expect(other.battle!.state.map).not.toEqual(fighting.battle!.state.map);
  });

  it('follows the same rules as an attack', () => {
    expect(() => act(start, { ...fight, region: 'moscow' })).toThrow(/cannot attack/);
    expect(() => act(start, { ...fight, unitIds: idsIn(start, 'minsk') })).toThrow(/not their turn/);
  });

  it('stops everything else until it is settled', () => {
    expect(() => act(fighting, { type: 'endTurn' })).toThrow(/being fought/);
    expect(() => act(fighting, { type: 'train', region: 'berlin', unitType: 'tank' })).toThrow(/being fought/);
    expect(() => act(fighting, { type: 'settle' })).toThrow(/no finished battle/);
    expect(() => act(start, { type: 'battle', action: { type: 'endTurn' } })).toThrow(/no battle/);
  });

  it('is played with the normal battle actions', () => {
    const { state, events } = act(fighting, { type: 'battle', action: { type: 'endTurn' } });
    expect(state.battle!.state.activeSide).toBe('ussr');
    expect(events).toEqual([{ type: 'battle', events: [{ type: 'turnStarted', side: 'ussr' }] }]);
    // Nothing on the campaign map has changed yet.
    expect(state.units).toEqual(start.units);
  });
});

describe('settling a battle', () => {
  it('moves the winners in with the HP they have left, and the beaten fall back', () => {
    const { state, events } = act(ended(fighting, 'germany', () => 4), { type: 'settle' });
    expect(state.battle).toBeNull();
    expect(state.owners.bialystok).toBe('germany');
    const units = armyIn(state, 'bialystok');
    expect(units.map(({ id }) => id).sort()).toEqual(idsIn(start, 'warsaw').sort());
    expect(units.every(({ hp }) => hp === 4)).toBe(true);
    const beaten = state.units.filter(({ id }) => idsIn(start, 'bialystok').includes(id));
    expect(beaten).toHaveLength(6);
    expect(beaten.every(({ hp, region }) => hp === 4 && state.owners[region] === 'ussr')).toBe(true);
    expect(events[0]).toMatchObject({
      type: 'clashed', won: true, attacker: { hp: 60, destroyed: 0 }, defender: { hp: 30, destroyed: 0 },
    });
  });

  it('brings the wings home with what the ground left of them', () => {
    expect(fighting.battle!.state.wings.map(({ side }) => side)).toEqual(['germany', 'germany']);
    const [shotDown] = fighting.battle!.state.wings;
    const over = ended(fighting, 'germany', () => 4);
    const { battle } = over;
    const wings = battle!.state.wings.filter(({ id }) => id !== shotDown!.id);
    const { state } = act({ ...over, battle: { ...battle!, state: { ...battle!.state, wings } } }, { type: 'settle' });
    const left = armyIn(state, 'bialystok').filter(({ type }) => type === 'air');
    expect(left.map(({ id, hp }) => [id, hp])).toEqual([[wings[0]!.id, 4]]);
    expect(state.units.some(({ id }) => id === shotDown!.id)).toBe(false);
  });

  it('leaves beaten attackers where they came from, without the units they lost', () => {
    const lost = idsIn(start, 'warsaw').slice(0, 3);
    const over = ended(fighting, 'ussr', (unit) => (lost.includes(unit.id) ? 0 : unit.hp));
    const { state } = act(over, { type: 'settle' });
    expect(state.owners.bialystok).toBe('ussr');
    expect(idsIn(state, 'warsaw')).toEqual(idsIn(start, 'warsaw').slice(3));
    expect(idsIn(state, 'bialystok')).toEqual(idsIn(start, 'bialystok'));
  });

  it('costs the attackers the same march points as an attack', () => {
    const tank = (state: CampaignState) => state.units.find(({ id }) => id === 'germany-tank-3')!;
    const after = act(ended(fighting, 'germany', () => 4), { type: 'settle' }).state;
    expect(tank(start).region).toBe('warsaw');
    expect(tank(after).movesLeft).toBe(tank(start).movesLeft - campaignRules.enterEnemy);
  });

  it('wins the campaign when the battle was for the goal', () => {
    const units = start.units.map((unit) => (unit.region === 'warsaw' ? { ...unit, region: 'tula' } : unit));
    const near = { ...start, units, owners: { ...start.owners, tula: 'germany' } };
    const battle = act(near, { type: 'fight', unitIds: idsIn(near, 'tula').filter((id) => id.startsWith('germany')), region: 'moscow' }).state;
    expect(act(ended(battle, 'germany', () => 5), { type: 'settle' }).state.winner).toBe('germany');
  });
});
