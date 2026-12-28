import { describe, expect, it } from 'vitest';
import { lensLook, laneLook } from '../../data/lensLook';
import { oklab } from '../../data/mapLook';
import { hasText } from '../text';
import { createCampaign } from '../core/campaign/world';
import { holding, stateWorld, testWorld } from '../core/campaign/testWorld';
import { worldOf } from '../screens/worlds';
import { airColors, laneKind, lensFor, lensOf, type Lens } from './lens';
import { mapModes } from './mapMode';

const kinds = ({ paints }: Lens) => Object.fromEntries([...paints].map(([id, { kind }]) => [id, kind]));

describe('supply', () => {
  const world = testWorld({});
  const start = createCampaign(world, 1);

  it('shows own land with supply, and nothing special about the enemy', () => {
    expect(kinds(lensOf('supply', start, world, 'red'))).toEqual({
      redCity: 'supplied', redField: 'supplied', redWood: 'supplied', middle: 'rest', blueField: 'rest', blueWood: 'rest', blueCity: 'rest',
    });
  });

  it('shows what is cut off, on both sides', () => {
    // Red stands behind the blue lines, and blue in the middle of red land.
    const state = holding(world, start, 'red', 'blueWood');
    expect(kinds(lensOf('supply', state, world, 'red'))).toMatchObject({ redCity: 'supplied', blueWood: 'cutOff', middle: 'rest' });
    expect(kinds(lensOf('supply', state, world, 'blue'))).toMatchObject({ redCity: 'rest', blueWood: 'pocket', middle: 'supplied' });
  });

  it('shows what was burned on a retreat, as long as it is felt', () => {
    const burning = { ...world, rules: { ...world.rules, doctrines: { blue: { scorched: { days: 9, rest: 0.5, speed: 0.5 } } } }, scenario: { ...world.scenario, focuses: { blue: { tree: 'blue' } } } };
    const state = { ...holding(world, start, 'red', 'middle'), scorched: { middle: 40 } };
    expect(kinds(lensOf('supply', state, burning, 'red')).middle).toBe('burned');
    expect(kinds(lensOf('supply', state, burning, 'blue')).middle).toBe('burned');
    expect(kinds(lensOf('supply', { ...state, scorched: {} }, burning, 'red')).middle).toBe('supplied');
  });

  it('says it of every holder when nobody plays', () => {
    const state = holding(world, start, 'red', 'blueWood');
    expect(kinds(lensOf('supply', state, world, null))).toMatchObject({ redCity: 'supplied', blueCity: 'supplied', blueWood: 'cutOff' });
  });
});

describe('air', () => {
  const world = testWorld({ redCity: { wing: 1 }, middle: { wing: 4 }, blueCity: { foot: 1 } });
  const state = createCampaign(world, 1);

  it('shows whose wings can help where', () => {

    expect(kinds(lensOf('air', state, world, 'red'))).toEqual({
      redCity: 'own', redField: 'both', redWood: 'enemy', middle: 'enemy', blueField: 'enemy', blueWood: 'enemy', blueCity: 'rest',
    });
    expect(kinds(lensOf('air', state, world, 'blue'))).toMatchObject({ redCity: 'enemy', redField: 'both', middle: 'own' });
  });

  it('is deeper where more of them reach', () => {
    const { paints } = lensOf('air', state, world, 'red');
    expect(paints.get('redCity')!.color).toBe(airColors('own')[0]);
    expect(paints.get('middle')!.color).toBe(airColors('enemy').at(-1));
  });

  it('stays the same while no wing moves', () => {
    const before = lensOf('air', state, world, 'red');
    expect(lensOf('air', { ...state, units: state.units.map((unit) => ({ ...unit })) }, world, 'red')).toBe(before);
    const moved = { ...state, units: state.units.map((unit) => (unit.side === 'red' ? { ...unit, province: 'redField' } : unit)) };
    expect(lensOf('air', moved, world, 'red')).not.toBe(before);
  });
});

describe('naval', () => {
  const plain = stateWorld({});
  const { provinces } = plain.scenario;
  const lane = (from: string, ...sea: string[]) => ({ [from]: { ...provinces[from]!, sea } });
  const world = stateWorld({}, {}, { provinces: {
    ...provinces, ...lane('redCity', 'redCity-1'), ...lane('redCity-1', 'redCity', 'town-1'),
    ...lane('town-1', 'redCity-1'), ...lane('town', 'blueCity-1'), ...lane('blueCity-1', 'town'),
  } });
  const state = createCampaign(world, 1);

  it('shows whose the coasts and the lanes are', () => {
    const lens = lensOf('naval', state, world, 'red');
    expect(kinds(lens)).toMatchObject({ 'redCity': 'own', 'redCity-2': 'inland', 'town': 'enemy', 'blueCity': 'inland' });
    expect(laneKind(lens, 'redCity', 'redCity-1')).toBe('own');
    expect(laneKind(lens, 'town', 'blueCity-1')).toBe('enemy');
    expect(laneKind(lens, 'redCity-1', 'town-1')).toBe('others');
  });

  it('takes no side when nobody plays', () => {
    const lens = lensOf('naval', state, world, null);
    expect(kinds(lens)).toMatchObject({ redCity: 'neutral', town: 'neutral' });
    expect(laneKind(lens, 'redCity', 'redCity-1')).toBe('others');
  });
});

describe('every mode', () => {
  const world = worldOf('world1939');
  const state = createCampaign(world, 1);

  it('has a color for each province of the world, and words for each kind', () => {
    for (const mode of mapModes) {
      const { paints } = lensOf(mode, state, world, 'germany');
      expect([...paints.keys()].toSorted(), mode).toEqual(Object.keys(world.scenario.provinces).toSorted());
      for (const [id, { color, kind }] of paints) {
        expect(color, `${mode} ${id}`).toMatch(/^#[0-9a-f]{6}$/);
        if (mode === 'political') expect(kind).toBe(state.holders[id]);
        else expect(hasText(mode === 'terrain' ? `terrain.${kind}` : `legend.${mode}.${kind}`), `${mode} ${kind}`).toBe(true);
      }
    }
  });

  it('is the same object until something about it changes', () => {
    for (const mode of mapModes) expect(lensOf(mode, { ...state }, world, 'germany')).toBe(lensOf(mode, state, world, 'germany'));
  });

  it('leaves the large map alone in the political one', () => {
    expect(lensFor({ state, world, player: 'germany' })).toBeNull();
    expect(lensFor({ mode: 'political', state, world, player: 'germany' })).toBeNull();
    expect(lensFor({ mode: 'supply', state, world, player: 'germany' })?.mode).toBe('supply');
  });
});

describe('the colors', () => {
  const light = (color: string) => oklab(color)[0];
  /** The smallest difference in light between two of them. */
  const closest = (colors: string[]) => {
    const steps = colors.map(light).toSorted((a, b) => a - b);
    return Math.min(...steps.slice(1).map((step, i) => step - steps[i]!));
  };
  const colorsOf = (looks: Readonly<Record<string, { color: string }>>) => Object.values(looks).map(({ color }) => color);

  it('differ in light as well, for those who see no red and green', () => {
    for (const mode of ['supply', 'air', 'naval'] as const) expect(closest(colorsOf(lensLook[mode])), mode).toBeGreaterThan(0.05);
    expect(closest(Object.values(laneLook))).toBeGreaterThan(0.05);
  });

  it('get deeper with more wings', () => {
    for (const kind of ['own', 'enemy', 'both'] as const) {
      const steps = airColors(kind).map(light);
      expect(steps).toEqual(steps.toSorted((a, b) => b - a));
    }
  });
});
