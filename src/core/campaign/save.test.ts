import { describe, expect, it } from 'vitest';
import { barbarossa } from '../../../data/campaigns/barbarossa';
import { campaignRules } from '../../../data/campaigns/campaignRules';
import { give, idsIn, pass } from './testWorld';
import { BadSaveError, readSave, writeSave } from './save';
import type { CampaignState, World } from './types';
import { createCampaign, dayOf } from './world';

const world: World = { scenario: barbarossa, rules: campaignRules };
/** The map is the same, but this one is not in the save. */
const other: World = { ...world, scenario: { ...barbarossa, id: 'other', regions: {} } };
const worlds = [other, world];
const start = createCampaign(world, 5);
const attacking = give(
  world, start, 'germany',
  { type: 'train', region: 'breslau', unitType: 'infantry' },
  { type: 'move', unitIds: idsIn(start, 'warsaw'), to: 'bialystok' },
);
const days = pass(world, attacking, 3).state;
const fighting = give(
  world, days, 'germany', { type: 'fight', region: 'bialystok' }, { type: 'battle', action: { type: 'endTurn' } },
);

describe('saves', () => {
  it('bring back exactly the same campaign, also in the middle of a battle', () => {
    for (const campaign of [start, days, fighting]) {
      const saved = { player: 'ussr', campaign };
      expect(readSave(writeSave(saved), worlds)).toEqual(saved);
    }
  });

  it('go on just as the campaign would have', () => {
    const { campaign } = readSave(writeSave({ player: 'germany', campaign: days }), worlds);
    expect(pass(world, campaign, 20)).toEqual(pass(world, days, 20));
  });

  it('are refused when they are something else', () => {
    for (const text of ['', 'hello', 'null', '3', '[]', '{}', '{"game":"eastern-front","schema":3}']) {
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
    ['schema', 99],
    ['campaign.schema', 1],
    ['campaign.units.0.nation', 'atlantis'],
    ['player', 'france'],
    ['campaign.scenarioId', 'other'],
    ['campaign.scenarioId', 'nowhere'],
    ['campaign.tick', -1],
    ['campaign.seed', 'x'],
    ['campaign.owners.moscow', undefined],
    ['campaign.owners.moscow', 'france'],
    ['campaign.owners.atlantis', 'ussr'],
    ['campaign.factions', { atlantis: 'x' }],
    ['campaign.wars', ['ussr|germany']],
    ['campaign.industry.germany.pool.guns', -5],
    ['campaign.industry.germany.pool.guns', null],
    ['campaign.industry.germany.lines.tanks.factories', 1.5],
    ['campaign.industry.germany.lines.tanks', null],
    ['campaign.industry.ussr.staff.lines', 'yes'],
    ['campaign.factories.moscow', -1],
    ['campaign.units', null],
    ['campaign.units.0.hp', 11],
    ['campaign.units.0.hp', 0],
    ['campaign.units.0.org', 101],
    ['campaign.units.0.type', 'toString'],
    ['campaign.units.0.region', 'moscow'],
    ['campaign.units.0.path', ['moscow']],
    ['campaign.units.0.covered', -1],
    ['campaign.units.0.id', 'germany-infantry-2'],
    ['campaign.raised.germany infantry', 1],
    ['campaign.training.0.unitType', 'ship'],
    ['campaign.training.0.ready', 1.5],
    ['campaign.battles.bialystok.attacker', 'nobody'],
    ['campaign.hexBattle.region', 'warsaw'],
    ['campaign.hexBattle.attackerIds', []],
    ['campaign.hexBattle.state.map.cols', 5],
    ['campaign.hexBattle.state.map.terrain.0', 'lava'],
    ['campaign.hexBattle.state.units.0.hex', { q: 500, r: 0 }],
    ['campaign.hexBattle.state.units.0.hp', 11],
    ['campaign.hexBattle.state.units', []],
    ['campaign.hexBattle.state.wings', null],
    ['campaign.hexBattle.state.wings.0.id', 'germany-infantry-1'],
    ['campaign.hexBattle.state.wings.0.hp', 0],
    ['campaign.hexBattle.state.wings.0.struck', 'yes'],
    ['campaign.hexBattle.state.limits', null],
    ['campaign.hexBattle.state.victory', { side: 'ussr', by: 'magic' }],
    ['campaign.hexBattle', undefined],
  ])('are refused when %s is %j', (path, value) => {
    expect(() => readSave(broken(fighting, path, value), worlds)).toThrow(BadSaveError);
  });
});

describe('saves from the version with turns', () => {
  // Turn 4 of the first campaign, as that version wrote it, with two of its units
  const old = {
    game: 'eastern-front', schema: 2, player: 'germany',
    campaign: {
      schema: 2, scenarioId: 'barbarossa', seed: 77, turn: 4, sides: ['germany', 'ussr'], activeSide: 'germany',
      owners: { ...start.owners, kaunas: 'germany' },
      units: [
        { id: 'germany-tank-1', side: 'germany', nation: 'germany', type: 'tank', number: 1, region: 'kaunas', hp: 7, movesLeft: 3 },
        { id: 'ussr-infantry-4', side: 'ussr', nation: 'ussr', type: 'infantry', number: 4, region: 'riga', hp: 9, movesLeft: 0 },
      ],
      points: { germany: 4, ussr: 11 },
      training: [{ side: 'ussr', region: 'moscow', unitType: 'infantry' }],
      raised: { 'germany tank': 1, 'ussr infantry': 6 },
      battle: null, winner: null,
    },
  };

  it('go on in real time, on the same day and with the same armies', () => {
    const { player, campaign } = readSave(JSON.stringify(old), worlds);
    expect(player).toBe('germany');
    expect(dayOf(world, campaign.tick)).toBe('1941-09-20');
    expect(campaign.owners.kaunas).toBe('germany');
    expect(campaign.units[0]).toEqual({
      id: 'germany-tank-1', side: 'germany', nation: 'germany', type: 'tank', number: 1, region: 'kaunas', hp: 7,
      org: 100, path: [], covered: 0, dug: 0, group: null, byHand: false,
    });
    expect(campaign.industry.germany!.pool.guns).toBeGreaterThan(10);
    expect(pass(world, campaign, 20).state.units.map(({ id }) => id)).toContain('ussr-infantry-7');
  });

  it('are still checked', () => {
    const bad = { ...old, campaign: { ...old.campaign, seed: 'none' } };
    expect(() => readSave(JSON.stringify(bad), worlds)).toThrow(BadSaveError);
  });
});

describe('saves from before countries could give up', () => {
  it('get what they lack, and keep the rest', () => {
    const { fallen: _, caught: __, ...before } = start;
    const old = { game: 'eastern-front', schema: 6, player: 'germany', campaign: { ...before, schema: 6, tick: 40 } };
    const { campaign } = readSave(JSON.stringify(old), worlds);
    expect(campaign).toEqual({ ...start, tick: 40 });
    expect(campaign.fallen).toEqual([]);
  });
});
