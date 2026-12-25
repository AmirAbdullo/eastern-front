import { describe, expect, it } from 'vitest';
import { createCampaign } from '../src/core/campaign/world';
import { campaigns } from './campaigns';
import { campaignRules } from './campaigns/campaignRules';
import { flags, flagsOf } from './flags';
import texts from './textEnglish.json' with { type: 'json' };

const drawings = import.meta.glob<string>('./flags/*.svg', { eager: true, query: '?raw', import: 'default' });
const fileNames = Object.keys(drawings).map((path) => path.replace('./flags/', ''));

describe('flags', () => {
  it('are there for every country and side of every campaign', () => {
    for (const { scenario } of campaigns) {
      const { units } = createCampaign({ scenario, rules: campaignRules });
      const seen = new Set([
        ...scenario.sides, ...units.map(({ nation }) => nation),
        ...Object.values(scenario.regions).flatMap(({ home, nation = home }) => [home, nation]),
      ]);
      for (const id of seen) expect(flagsOf(id, scenario.startDate), id).not.toEqual([]);
    }
  });

  it('are there for every country that has a name', () => {
    const named = Object.keys(texts).flatMap((key) => /^(?:nation|side)\.(\w+)$/.exec(key)?.[1] ?? []);
    for (const id of named) for (const flag of flagsOf(id, '1941-06-22')) expect(flags).toHaveProperty([flag]);
    expect(named.filter((id) => flagsOf(id, '1941-06-22').length === 0)).toEqual([]);
  });

  it('have the drawings that the table promises, and no others', () => {
    const wanted = Object.entries(flags).flatMap(([id, { small }]) => [`${id}.svg`, ...(small ? [`${id}.small.svg`] : [])]);
    expect(fileNames.toSorted()).toEqual(wanted.toSorted());
  });

  it('are drawn in the shape of the table', () => {
    for (const [id, { shape: [wide, high], small }] of Object.entries(flags)) {
      for (const name of [`${id}.svg`, ...(small ? [`${id}.small.svg`] : [])]) {
        const [, width, height] = /^<svg [^>]*viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(drawings[`./flags/${name}`]!) ?? [];
        expect(Number(width) / Number(height), name).toBeCloseTo(wide / high, 3);
        // Firefox cannot put a drawing without a size on the map.
        expect(drawings[`./flags/${name}`], name).toContain(` width="${width}" height="${height}"`);
      }
    }
  });

  it('are plain shapes, small enough to load by the dozen', () => {
    for (const [path, svg] of Object.entries(drawings)) {
      expect(svg, path).not.toMatch(/<(?:script|style|text|image|foreignObject|filter)|\sstyle=|\son\w+=|https?:\/\/(?!www\.w3\.org\/)/i);
      expect(svg.length, path).toBeLessThan(path.includes('.small') ? 4000 : 9000);
    }
  });

  it('follow the start of the campaign', () => {
    expect(flagsOf('spain', '1936-01-01')).toEqual(['spain-republic']);
    expect(flagsOf('spain', '1939-09-01')).toEqual(['spain']);
    expect(flagsOf('allies', '1944-06-06')).toEqual(['uk', 'usa']);
    expect(flagsOf('nowhere', '1941-06-22')).toEqual([]);
  });
});
