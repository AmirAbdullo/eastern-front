import { describe, expect, it } from 'vitest';
import { regionFacts } from '../map/regions';
import { world1936, world1939, world1941 } from './worldWar';

/** Whose the countries and colonies of the historical maps are in the game, where that is not the country itself. */
const colonies: Readonly<Record<string, string>> = {
  ...Object.fromEntries(('gibraltar malta palestine iraq aden egypt sudan somaliland kenya tanganyika northrhodesia southrhodesia nigeria goldcoast ' +
    'sierraleone burma malaya sarawak ceylon solomons fiji jamaica trinidad bermuda').split(' ').map((id) => [id, 'uk'])),
  // Dominions and India have their own name, but are on Britain's side. New Guinea was Australia's to look after.
  newfoundland: 'canada', congo: 'belgium', angola: 'portugal', mozambique: 'portugal', timor: 'portugal', iceland: 'denmark',
  morocco: 'france', tunisia: 'france', syria: 'france', westafrica: 'france', equatorial: 'france', madagascar: 'france', indochina: 'france',
  newcaledonia: 'france', libya: 'italy', eritrea: 'italy', somalia: 'italy', eastafrica: 'italy', indies: 'netherlands',
  manchuria: 'japan', philippines: 'usa', panama: 'usa',
};

/** Where the game knowingly has it another way. */
const exceptions: Readonly<Record<string, string>> = {
  moresby: 'Its owner is Australia, and in the game it is a base of Britain itself.', rabaul: 'Like Port Moresby.',
  mogadishu: 'Occupied by Britain in 1941, and Italian in name.', tangier: 'An international city in Spanish land.',
  rangoon: 'Burma was a part of India until 1937.', mandalay: 'Like Rangoon.', tirana: 'In name Albania was still a country, under the king of Italy.',
  addisababa: 'Freed from Italy in the spring of 1941.', harar: 'Like Addis Ababa.',
};

describe.each([['1936', world1936, 0], ['1939', world1939, 2], ['1941', world1941, 3]] as const)('the borders of %s', (_, scenario, day) => {
  it('are those of the historical maps', () => {
    const wrong: string[] = [];
    for (const [id, { owners }] of Object.entries(regionFacts)) {
      const real = owners.split(' ')[day]!;
      const expected = colonies[real] ?? real;
      const { nation, home, holder } = scenario.regions[id]!;
      // Poland was divided, and in the game those who took its parts hold them as occupied land.
      if (![nation, home, holder, scenario.troops?.[id]].includes(expected) && !exceptions[id]) wrong.push(`${id}: ${nation} is not ${expected}`);
    }
    expect(wrong).toEqual([]);
  });
});
