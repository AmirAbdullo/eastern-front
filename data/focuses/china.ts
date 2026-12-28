import type { FocusTree } from '../../src/core/campaign/types';
import { atWar, boost, equipment, factories, industry, military, political, resources, sway, units } from './effects';
import { atHome } from './home';

/** China starts with armies under many commands. Most of its focuses are about making one out of them. */
export const china: FocusTree = {
  'chi.warlords': political([0, 0], 70, [boost('attack', -25), boost('defense', -10), boost('organization', -10)]),
  'chi.unitedFront': political([0, 1], 70, [boost('defense', 10), units('infantry', 6), sway('neutral', 2), sway('communist', 3)], { needs: ['chi.warlords'] }),
  'chi.command': political([0, 2], 70, [boost('attack', 10), boost('organization', 10), sway('neutral', 2)], { needs: ['chi.unitedFront'] }),
  'chi.trade': political([1, 1], 70, [resources({ oil: 2, rubber: 2 })], { needs: ['chi.warlords'] }),
  'chi.mountainRoad': political([1, 2], 70, [resources({ oil: 2, rubber: 2 }), equipment({ guns: 30 })], { needs: ['chi.trade'], when: [atWar()] }),
  'chi.arsenals': industry([2, 0], 70, [factories(1, 'hankow'), boost('production', 10)]),
  'chi.inland': industry([2, 1], 70, [factories(2, 'chungking')], { needs: ['chi.arsenals'], when: [atWar()] }),
  'chi.mines': industry([3, 1], 70, [resources({ steel: 4 })], { needs: ['chi.arsenals'] }),
  'chi.kunming': industry([2, 2], 70, [factories(2, 'kunming')], { needs: ['chi.inland'] }),
  'chi.railways': industry([3, 2], 70, [boost('speed', 10), boost('wear', -10)], { needs: ['chi.mines'] }),
  'chi.academy': military([4, 0], 70, [boost('training', 20)]),
  'chi.guerrillas': military([4, 1], 70, [boost('defense', 12, 'infantry'), sway('communist', 2)], { needs: ['chi.academy'], when: [atWar()] }),
  'chi.guns': military([5, 1], 70, [equipment({ guns: 40, artillery: 15 })], { needs: ['chi.academy'] }),
  'chi.volunteers': military([5, 2], 70, [equipment({ planes: 15 }), units('air', 2, 'kunming')], { needs: ['chi.guns'], when: [atWar()] }),
  'chi.newArmy': military([4, 2], 70, [boost('attack', 15), units('infantry', 6, 'chungking')], { needs: ['chi.guerrillas'] }),
  ...atHome('china', 6),
};
