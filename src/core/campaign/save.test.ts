import { describe, expect, it } from 'vitest';
import { barbarossa } from '../../../data/campaigns/barbarossa';
import { campaignRules } from '../../../data/campaigns/campaignRules';
import { applyCampaignAction } from './actions';
import { BadSaveError, readSave, writeSave } from './save';
import type { CampaignAction, CampaignState, World } from './types';
import { armyIn, createCampaign } from './world';

const world: World = { scenario: barbarossa, rules: campaignRules };
/** The map is the same, but this one is not in the save. */
const other: World = { ...world, scenario: { ...barbarossa, id: 'other', regions: {} } };
const worlds = [other, world];
const start = createCampaign(world, 5);
const act = (state: CampaignState, ...actions: CampaignAction[]) =>
  actions.reduce((now, action) => applyCampaignAction(now, world, action).state, state);
const attack = { unitIds: armyIn(start, 'warsaw').map(({ id }) => id), region: 'bialystok' };
const fighting = act(
  start,
  { type: 'train', region: 'breslau', unitType: 'infantry' },
  { type: 'fight', ...attack },
  { type: 'battle', action: { type: 'endTurn' } },
);

describe('saves', () => {
  it('bring back exactly the same campaign, also in the middle of a battle', () => {
    for (const campaign of [start, fighting, act(start, { type: 'attack', ...attack }, { type: 'endTurn' })]) {
      const saved = { player: 'ussr', campaign };
      expect(readSave(writeSave(saved), worlds)).toEqual(saved);
    }
  });

  it('go on just as the campaign would have', () => {
    const { campaign } = readSave(writeSave({ player: 'germany', campaign: start }), worlds);
    expect(act(campaign, { type: 'attack', ...attack })).toEqual(act(start, { type: 'attack', ...attack }));
  });

  it('are refused when they are something else', () => {
    for (const text of ['', 'hello', 'null', '3', '[]', '{}', '{"game":"eastern-front","schema":2}']) {
      expect(() => readSave(text, worlds), text).toThrow(BadSaveError);
    }
  });

  /** Changes one thing in a good save, given by its path. */
  function broken(campaign: CampaignState, path: string, value: unknown): string {
    const save = JSON.parse(writeSave({ player: 'germany', campaign }));
    const keys = path.split('.');
    const last = keys.pop()!;
    const parent = keys.reduce((node, key) => node[key], save);
    if (value === undefined) delete parent[last];
    else parent[last] = value;
    return JSON.stringify(save);
  }

  it.each<[string, unknown]>([
    ['schema', 1],
    ['schema', 3],
    ['campaign.schema', 1],
    ['campaign.units.0.nation', 'atlantis'],
    ['player', 'france'],
    ['campaign.scenarioId', 'other'],
    ['campaign.scenarioId', 'nowhere'],
    ['campaign.activeSide', 'nobody'],
    ['campaign.turn', 0],
    ['campaign.seed', 'x'],
    ['campaign.owners.moscow', undefined],
    ['campaign.owners.moscow', 'france'],
    ['campaign.owners.atlantis', 'ussr'],
    ['campaign.points.germany', -5],
    ['campaign.units', null],
    ['campaign.units.0.hp', 11],
    ['campaign.units.0.hp', 0],
    ['campaign.units.0.type', 'toString'],
    ['campaign.units.0.region', 'moscow'],
    ['campaign.units.0.movesLeft', 9],
    ['campaign.units.0.id', 'germany-infantry-2'],
    ['campaign.raised.germany infantry', 1],
    ['campaign.training.0.unitType', 'ship'],
    ['campaign.battle.region', 'warsaw'],
    ['campaign.battle.attackerIds', []],
    ['campaign.battle.state.map.cols', 5],
    ['campaign.battle.state.map.terrain.0', 'lava'],
    ['campaign.battle.state.units.0.hex', { q: 500, r: 0 }],
    ['campaign.battle.state.units.0.hp', 11],
    ['campaign.battle.state.units', []],
    ['campaign.battle.state.wings', null],
    ['campaign.battle.state.wings.0.id', 'germany-infantry-1'],
    ['campaign.battle.state.wings.0.hp', 0],
    ['campaign.battle.state.wings.0.struck', 'yes'],
    ['campaign.battle.state.limits', null],
    ['campaign.battle.state.victory', { side: 'ussr', by: 'magic' }],
    ['campaign.battle', undefined],
  ])('are refused when %s is %j', (path, value) => {
    expect(() => readSave(broken(fighting, path, value), worlds)).toThrow(BadSaveError);
  });
});

describe('the surprised side', () => {
  it('starts weakened, cannot attack in its first turn, and is itself again after that', () => {
    const { side, hp, movement } = barbarossa.surprised!;
    const own = (state: CampaignState) => state.units.filter((unit) => unit.side === side);
    expect(own(start).every((unit) => unit.hp === hp)).toBe(true);
    const first = act(start, { type: 'endTurn' });
    expect(first.activeSide).toBe(side);
    expect(own(first).every(({ movesLeft }) => movesLeft === movement)).toBe(true);
    expect(movement).toBeLessThan(campaignRules.enterEnemy);
    const second = act(first, { type: 'endTurn' }, { type: 'endTurn' });
    expect(own(second).every(({ type, movesLeft }) => movesLeft === campaignRules.movement[type])).toBe(true);
    // A turn without orders counts as rest, also while they are slow.
    expect(own(second).every((unit) => unit.hp === 10)).toBe(true);
  });
});
