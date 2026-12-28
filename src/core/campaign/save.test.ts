import { describe, expect, it } from 'vitest';
import { campaigns } from '../../../data/campaigns';
import { barbarossa } from '../../../data/campaigns/barbarossa';
import { campaignRules } from '../../../data/campaigns/campaignRules';
import { carryOut, treeOf } from './focus';
import { trimLines } from './industry';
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
  // The first army is after Lvov.
  { type: 'organize' },
  { type: 'plan', group: 'germany-1', plan: { type: 'arrow', provinces: ['lvov'] } },
  { type: 'manage', group: 'germany-1', running: true },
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
    expect(fighting.groups[0]).toMatchObject({ running: true, plan: { type: 'arrow' } });
    for (const campaign of [start, days, fighting]) {
      const saved = { player: 'ussr', campaign };
      expect(readSave(writeSave(saved), worlds)).toEqual(saved);
    }
  });

  it('go on just as the campaign would have', () => {
    const { campaign } = readSave(writeSave({ player: 'germany', campaign: days }), worlds);
    expect(pass(world, campaign, 20)).toEqual(pass(world, days, 20));
  });

  it('from before there were trenches and reserves still open in the middle of a battle', () => {
    const save = JSON.parse(writeSave({ player: 'germany', campaign: fighting }));
    const { state } = save.campaign.hexBattle;
    state.schema = 2;
    for (const key of ['reserve', 'committed', 'home', 'captured']) delete state[key];
    for (const unit of state.units) {
      delete unit.dug;
      delete unit.fresh;
    }
    for (const wing of state.wings) delete wing.calls;
    const { campaign } = readSave(JSON.stringify(save), worlds);
    const { state: read } = campaign.hexBattle!;
    expect(read).toMatchObject({ schema: 3, reserve: [], committed: false, captured: {}, home: fighting.hexBattle!.state.home });
    expect(read.units.every(({ dug, fresh }) => dug === 0 && !fresh)).toBe(true);
    // And it can be played on.
    expect(() => give(world, campaign, read.activeSide, { type: 'battle', action: { type: 'endTurn' } })).not.toThrow();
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
    ['campaign.tick', 'x'],
    ['campaign.tick', 1e18],
    ['campaign.industry.germany.pool.guns', null],
    ['campaign.industry.germany.lines.tanks.factories', 1.5],
    ['campaign.industry.germany.lines.tanks', null],
    ['campaign.industry.ussr.staff.lines', 'yes'],
    ['campaign.factories.moscow', -1],
    ['campaign.factories.moscow', undefined],
    ['campaign.factories.atlantis', 1],
    ['campaign.units.0.group', 'germany-99'],
    ['campaign.groups.0.side', 'france'],
    ['campaign.groups.0.front', null],
    ['campaign.groups.0.front.0', 'atlantis'],
    ['campaign.groups.0.loan', 'atlantis'],
    ['campaign.groups.0.loan', 'moscow'],
    ['campaign.groups.0.loan', null],
    ['campaign.groups.0.plan.provinces.0', 'atlantis'],
    ['campaign.groups.0.plan.provinces', []],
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
    ['campaign.scorched', null],
    ['campaign.scorched', { atlantis: 9 }],
    ['campaign.scorched', { minsk: -1 }],
    ['campaign.pledges', {}],
    ['campaign.pledges', [{ by: 'ussr', to: 'ussr', what: 'aid', until: 9 }]],
    ['campaign.pledges', [{ by: 'germany', to: 'ussr', what: 'money', until: 9 }]],
    ['campaign.battles.bialystok-1.attacker', 'nobody'],
    ['campaign.battles.atlantis', fighting.battles['bialystok-1']],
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

  it.each(['factions', 'battles', 'caught', 'factories'])('are refused when there is no table of %s', (field) => {
    expect(readSave(broken(start, `campaign.${field}`, start[field as 'battles']), worlds).campaign).toEqual(start);
    for (const value of [false, true, 0, 1, '', 'x', [], null, undefined]) {
      expect(() => readSave(broken(start, `campaign.${field}`, value), worlds), `${JSON.stringify(value)}`).toThrow(BadSaveError);
    }
  });

  it('keep what an army has on loan, and check since when', () => {
    const [army, ...rest] = attacking.groups;
    const lent = (loanSince: unknown) => ({ ...attacking, groups: [{ ...army!, loan: army!.front[0]!, loanSince }, ...rest] }) as CampaignState;
    const read = (campaign: CampaignState) => readSave(writeSave({ player: 'germany', campaign }), worlds).campaign;
    for (const since of [undefined, 0, 7]) expect(read(lent(since))).toEqual(lent(since));
    for (const since of [-1, 1.5, 'x', null]) expect(() => read(lent(since)), `${since}`).toThrow(BadSaveError);
    const { loan: _, ...without } = lent(3).groups[0]!;
    expect(() => read({ ...attacking, groups: [without, ...rest] })).toThrow(BadSaveError);
  });

  it('can be read again after every focus of every country, whatever it builds and wherever', () => {
    for (const { scenario } of campaigns) {
      const w: World = { scenario, rules: campaignRules };
      const fresh = createCampaign(w, 5);
      for (const side of scenario.sides) {
        const tree = Object.values(treeOf(w, side)).filter(({ effects }) => effects.some(({ type }) => type === 'factories' || type === 'units'));
        if (tree.length === 0) continue;
        const done = tree.reduce((state, def) => carryOut(state, w, side, def, []), fresh);
        const industry = Object.fromEntries(scenario.sides.map((id) => [id, trimLines(done, w, id)]));
        const text = writeSave({ player: side, campaign: { ...done, industry } });
        expect(() => readSave(text, [w]), `${scenario.id}: ${side}`).not.toThrow();
      }
    }
  });

  it('can be read again after China has built factories in Kunming, which had none', () => {
    const { scenario } = campaigns.find(({ scenario: { id } }) => id === 'world1936')!;
    const w: World = { scenario, rules: campaignRules };
    const fresh = createCampaign(w, 5);
    const campaign = carryOut(fresh, w, 'china', treeOf(w, 'china')['chi.kunming']!, []);
    expect([fresh.factories.kunming, campaign.factories.kunming]).toEqual([undefined, 2]);
    expect(readSave(writeSave({ player: 'uk', campaign }), [w]).campaign).toEqual(campaign);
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
