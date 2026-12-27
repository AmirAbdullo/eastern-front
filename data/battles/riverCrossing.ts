import type { BattleScenario } from '../../src/core/types';

/**
 * The practice battle: Soviet infantry holds both bridges of a river and Germany has to force a
 * crossing. A town lies behind each army. Not a historical place.
 */
export const riverCrossing: BattleScenario = {
  id: 'riverCrossing',
  sides: ['germany', 'ussr'],
  legend: { '.': 'plains', f: 'forest', h: 'hills', c: 'city', '~': 'river' },
  map: [
    '....ff....~..fff....',
    '...fff....~...ff....',
    '....f..h..~....f..h.',
    '.......hh~......hh..',
    '..f......c......h...',
    '.ff......~..f.......',
    '.f........~..ff.c...',
    '..c....ff.~...f.c...',
    '.......ff.~.........',
    '...h....f~....h.....',
    '..hh.....c....hh...f',
    '..h.....~......h..ff',
    '.....ff..~..f....fff',
    '....fff..~.fff....f.',
    '.....f....~.ff......',
  ],
  objectives: [
    { at: [2, 7], owner: 'germany' },
    { at: [9, 4] },
    { at: [9, 10] },
    { at: [16, 6], owner: 'ussr' },
  ],
  units: [
    { side: 'germany', type: 'infantry', at: [3, 3] },
    { side: 'germany', type: 'infantry', at: [3, 6] },
    { side: 'germany', type: 'infantry', at: [3, 8] },
    { side: 'germany', type: 'infantry', at: [3, 11] },
    { side: 'germany', type: 'tank', at: [4, 4] },
    { side: 'germany', type: 'tank', at: [4, 7] },
    { side: 'germany', type: 'tank', at: [4, 9] },
    { side: 'germany', type: 'artillery', at: [2, 7] },
    { side: 'germany', type: 'artillery', at: [1, 9] },
    { side: 'ussr', type: 'infantry', at: [14, 2] },
    { side: 'ussr', type: 'infantry', at: [9, 4] },
    { side: 'ussr', type: 'infantry', at: [12, 7] },
    { side: 'ussr', type: 'infantry', at: [9, 10] },
    { side: 'ussr', type: 'tank', at: [14, 12] },
    { side: 'ussr', type: 'tank', at: [17, 5] },
    { side: 'ussr', type: 'tank', at: [16, 9] },
    { side: 'ussr', type: 'artillery', at: [16, 6] },
    { side: 'ussr', type: 'artillery', at: [16, 10] },
  ],
  home: { germany: 'left', ussr: 'right' },
  reserve: [
    { side: 'germany', type: 'tank' },
    { side: 'ussr', type: 'infantry' },
  ],
  wings: [
    { side: 'germany', type: 'air' },
    { side: 'ussr', type: 'air' },
  ],
};
