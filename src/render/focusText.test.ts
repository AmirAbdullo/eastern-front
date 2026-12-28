import { describe, expect, it } from 'vitest';
import { stillPossible, treeOf } from '../core/campaign/focus';
import { decisionsOf } from '../core/campaign/story';
import type { FocusEffect } from '../core/campaign/types';
import { worldOf } from '../screens/worlds';
import { conditionText, effectsText, effectText, shownCondition, shownEffects } from './focusText';

const ABOUT_IDEAS = /ideas|government, by/;

describe('campaigns that are only about the war', () => {
  it('show no opinions and no other governments, whoever they are about', () => {
    const effects: FocusEffect[] = [
      { type: 'sway', ideology: 'communist', by: 3 }, { type: 'drift', ideology: 'fascist', by: 0.2 }, { type: 'regime', ideology: 'neutral', way: 'coup' },
      { type: 'as', side: 'ussr', effect: { type: 'sway', ideology: 'communist', by: 3 } }, { type: 'trust', side: 'ussr', by: 5 },
    ];
    expect(shownEffects(worldOf('barbarossa'), effects)).toEqual([{ type: 'trust', side: 'ussr', by: 5 }]);
    expect(shownEffects(worldOf('world1941'), effects)).toEqual(effects);
  });

  it('have none in what their focuses and decisions say', () => {
    for (const id of ['barbarossa', 'overlord', 'grandCampaign']) {
      const world = worldOf(id);
      for (const side of world.scenario.sides) {
        for (const focus of stillPossible(world, side)) expect(effectsText(world, treeOf(world, side)[focus]!), focus).not.toMatch(ABOUT_IDEAS);
        for (const { options } of Object.values(decisionsOf(world, side))) {
          for (const { effects = [], later = [] } of Object.values(options)) {
            const said = [effects, ...later.map((one) => one.effects)].flatMap((all) => shownEffects(world, all).map(effectText)).join(' ');
            expect(said).not.toMatch(ABOUT_IDEAS);
          }
        }
      }
    }
  });

  it('do not say what another government could do', () => {
    const said = (id: string): string[] => treeOf(worldOf(id), 'germany')['ger.shortFront']!.when!.map((one) => conditionText(shownCondition(worldOf(id), one), 'germany'));
    expect(said('barbarossa').join(' ')).not.toMatch(/government/);
    expect(said('barbarossa')).not.toContain('');
    expect(said('world1941').join(' ')).toMatch(/fascist government/);
  });

  it('have no headings over focuses about another government', () => {
    for (const id of ['barbarossa', 'overlord', 'grandCampaign']) {
      const world = worldOf(id);
      for (const side of world.scenario.sides) {
        const lanes = [...stillPossible(world, side)].map((focus) => treeOf(world, side)[focus]!.lane ?? '');
        expect(lanes.filter((lane) => lane.endsWith('.change'))).toEqual([]);
      }
    }
  });
});
