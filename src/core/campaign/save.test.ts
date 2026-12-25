import { describe, expect, it } from 'vitest';
import { barbarossa } from '../../../data/campaigns/barbarossa';
import { campaignRules } from '../../../data/campaigns/campaignRules';
import { give, idsIn, pass } from './testWorld';
import { BadSaveError, readSave, writeSave } from './save';
import type { CampaignState, World } from './types';
import { createCampaign } from './world';

const world: World = { scenario: barbarossa, rules: campaignRules };
/** The map is the same, but this one is not in the save. */
const other: World = { ...world, scenario: { ...barbarossa, id: 'other', regions: {}, provinces: {} } };
const worlds = [other, world];
const start = createCampaign(world, 5);
const attacking = give(
  world, start, 'germany',
  { type: 'train', region: 'breslau', unitType: 'infantry' },
  { type: 'move', unitIds: idsIn(start, 'warsaw-2'), to: 'bialystok-1' },
);
// One tick: against a surprised enemy, the battle is over the next day.
const days = pass(world, attacking, 0.25).state;
const fighting = give(
  world, days, 'germany', { type: 'fight', province: 'bialystok-1' }, { type: 'battle', action: { type: 'endTurn' } },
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
    ['campaign.holders.moscow', undefined],
    ['campaign.holders.moscow', 'france'],
    ['campaign.holders.atlantis', 'ussr'],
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
    ['campaign.units.0.province', 'moscow'],
    ['campaign.units.0.path', ['moscow']],
    ['campaign.units.0.covered', -1],
    ['campaign.units.0.id', 'germany-infantry-2'],
    ['campaign.raised.germany infantry', 1],
    ['campaign.training.0.unitType', 'ship'],
    ['campaign.training.0.ready', 1.5],
    ['campaign.battles.bialystok-1.attacker', 'nobody'],
    ['campaign.hexBattle.province', 'warsaw'],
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

describe('saves from before there were provinces', () => {
  it('are refused, and it says why', () => {
    // Armies stood in regions then, and nobody held provinces.
    const { holders: _, units, ...rest } = start;
    const campaign = { ...rest, schema: 7, units: units.map(({ province, ...unit }) => ({ ...unit, region: province })) };
    const old = { game: 'eastern-front', schema: 7, player: 'germany', campaign };
    const read = (save: unknown) => {
      try {
        readSave(JSON.stringify(save), worlds);
      } catch (error) {
        return error;
      }
      return null;
    };
    expect(read(old)).toMatchObject({ name: 'BadSaveError', outdated: true });
    for (let schema = 1; schema <= 8; schema++) expect(read({ game: 'eastern-front', schema }), `${schema}`).toMatchObject({ outdated: true });
    expect(read({ ...old, schema: 99 })).toMatchObject({ name: 'BadSaveError', outdated: false });
  });
});
