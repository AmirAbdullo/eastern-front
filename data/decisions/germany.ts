import type { DecisionDef, PathDef } from '../../src/core/campaign/types';
import {
  aim, annex, any, as, atPeace, atWar, boost, chose, equipment, factories, fallen, friends, holds, invite, join, not, peace, propose, resources, ruled, ruledIn, send, ships, sway, trust, trusts,
  units, war,
} from '../focuses/effects';

/*
 * What the German government had to decide from 1936 to 1945. The first option of each is what it did. Its effects are small,
 * because the rest of the game is already set up for that course. The others lead away from it, some of them only years later.
 * What only the government of 1936 would have done is closed to every other one, and each decision keeps an option for all of them.
 */

const fascist = ruled('fascist');

export const germany: Readonly<Record<string, DecisionDef>> = {
  rhineland: {
    from: '1936-01-02', until: '1937-01-01', days: 21,
    options: {
      march: { effects: [trust('france', -10), trust('uk', -5), sway('fascist', 2)] },
      wait: {
        effects: [factories(2), sway('fascist', -2)],
        later: [{ after: 365, effects: [units('infantry', 4, 'cologne'), as('france', boost('defense', 5, 'infantry'))] }],
      },
      treaty: {
        effects: [trust('france', 20), trust('uk', 20), sway('democratic', 1)],
        later: [
          { after: 300, effects: [resources({ steel: 2 })] },
          { after: 1000, effects: [as('france', boost('production', -8)), as('uk', boost('production', -4))] },
        ],
      },
    },
  },
  spain: {
    from: '1936-07-25', until: '1937-06-01', days: 21,
    options: {
      legion: { when: [fascist], effects: [trust('spain', 25), trust('italy', 10), trust('uk', -5), trust('france', -5), as('spain', sway('neutral', 3))] },
      stayOut: {
        effects: [trust('uk', 5), trust('france', 10), trust('italy', -10), equipment({ planes: 15, guns: 20 })],
        later: [{ after: 1000, effects: [boost('attack', -5, 'air')] }],
      },
    },
  },
  plan: {
    from: '1936-08-26', until: '1937-08-01', days: 21,
    options: {
      autarky: {},
      trade: {
        effects: [resources({ steel: 3, oil: 2 }), boost('production', -5), trust('uk', 10), trust('usa', 10), sway('fascist', -1)],
        later: [{ after: 1150, when: [atWar('uk')], effects: [resources({ steel: -5, oil: -4 })] }],
      },
      warEconomy: {
        when: [fascist],
        effects: [boost('production', 12), trust('uk', -10), trust('france', -10), sway('fascist', -2)],
        later: [
          { after: 500, effects: [as('uk', factories(2)), as('france', factories(2))] },
          { after: 1100, effects: [boost('building', -20), boost('production', -10)] },
        ],
      },
    },
  },
  strategy: {
    from: '1937-11-05', until: '1938-06-01', when: [fascist], days: 30,
    options: {
      steps: {},
      west: {
        effects: [aim('paris', 'london', 'suez')],
        later: [
          { after: 400, when: [fascist], effects: [boost('attack', 5, 'air'), equipment({ planes: 40, tanks: -20 }), trust('uk', -10), as('uk', factories(4)), as('uk', units('air', 3, 'southampton'))] },
          { after: 900, when: [fascist], effects: [boost('landing', 5), as('uk', boost('defense', 50)), as('uk', units('infantry', 12, 'london'))] },
          { after: 1250, when: [fascist, atWar('uk'), atPeace('usa')], effects: [as('usa', send(['uk'], { guns: 20, tanks: 8, planes: 8, artillery: 4 })), as('uk', units('infantry', 6, 'alexandria'))] },
        ],
      },
      east: {
        effects: [aim('moscow', 'leningrad', 'kiev', 'baku'), trust('ussr', -20)],
        later: [
          { after: 400, when: [fascist], effects: [boost('speed', 5), equipment({ tanks: 30, planes: -20 })] },
          { after: 700, when: [fascist], effects: [as('ussr', units('infantry', 14, 'minsk')), as('ussr', units('tank', 4, 'kiev')), as('ussr', factories(6)), as('ussr', boost('defense', 40)), as('ussr', boost('attack', 25))] },
        ],
      },
    },
  },
  austria: {
    from: '1937-12-12', until: '1938-12-01', when: [atPeace('austria')], days: 18,
    options: {
      march: { when: [fascist], effects: [trust('uk', -10), trust('france', -10), sway('fascist', 3)] },
      union: {
        when: [fascist],
        effects: [trust('italy', 5), resources({ steel: 1 })],
        later: [{ after: 430, when: [not(friends('austria'))], effects: [annex('austria')] }],
      },
      independent: {
        effects: [trust('italy', 20), trust('uk', 15), trust('france', 15), as('austria', sway('neutral', 5))],
        later: [
          { after: 500, when: [fascist], effects: [invite('austria', 'axis', true)] },
          { after: 500, when: [not(fascist)], effects: [trust('austria', 25), resources({ steel: 1 })] },
        ],
      },
    },
  },
  asia: {
    from: '1938-02-20', until: '1939-01-01', days: 21,
    options: {
      japan: { when: [fascist], effects: [trust('japan', 25), trust('china', -30)] },
      china: {
        effects: [trust('china', 30), trust('japan', -30), resources({ steel: 3 }), as('china', equipment({ guns: 80, artillery: 15 }))],
        later: [{ after: 700, effects: [as('china', units('infantry', 6, 'chungking'))] }],
      },
    },
  },
  munich: {
    from: '1938-07-05', until: '1939-03-01', when: [atPeace('czechoslovakia')], days: 16,
    options: {
      conference: { when: [fascist], effects: [trust('uk', -5), trust('france', -10), sway('fascist', 3)] },
      war: {
        when: [fascist],
        effects: [war('czechoslovakia', 10), trust('uk', -40), trust('france', -40), trust('ussr', -20), sway('fascist', -4)],
        later: [{ after: 12, effects: [as('france', join('allies')), as('uk', war('germany')), as('france', war('germany'))] }],
      },
      settle: {
        effects: [trust('uk', 25), trust('france', 20), trust('italy', 5), sway('democratic', 3)],
        later: [{ after: 365, effects: [resources({ steel: 3, rubber: 1 })] }],
      },
    },
  },
  prague: {
    from: '1939-01-18', until: '1939-09-01', when: [chose('munich', 'conference'), atPeace('czechoslovakia')], days: 18,
    options: {
      occupy: { when: [fascist], effects: [trust('uk', -30), trust('france', -30), trust('poland', -20)] },
      keep: {
        effects: [trust('uk', 20), trust('france', 15), trust('poland', 15), sway('democratic', 2)],
        later: [{ after: 240, effects: [resources({ steel: 2, oil: 1 })] }],
      },
    },
  },
  steelPact: {
    from: '1939-04-05', until: '1940-05-01', when: [friends('italy')], days: 21,
    options: {
      sign: { when: [fascist], effects: [trust('italy', 15)] },
      loose: {
        effects: [resources({ oil: 2, rubber: 2 }), trust('italy', -5), as('uk', aim('berlin', 'tokyo')), as('ussr', aim('berlin', 'tokyo'))],
        later: [{ after: 700, when: [atWar('uk')], effects: [as('uk', units('infantry', 6, 'southampton'))] }],
      },
    },
  },
  pact: {
    from: '1939-06-08', until: '1940-06-01', when: [atPeace('ussr'), atPeace('poland')], days: 20,
    options: {
      sign: {
        when: [ruled('fascist', 'communist')],
        effects: [trust('ussr', 20)],
        // Whoever kept the peace of Munich had no promise to Poland against him, but only so much patience.
        later: [{ after: 95, when: [atWar('poland'), atPeace('uk')], effects: [as('uk', war('germany')), as('france', war('germany'))] }],
      },
      none: {
        effects: [trust('ussr', -20), trust('japan', 15)],
        later: [
          { after: 95, when: [atWar('poland'), atPeace('uk')], effects: [as('uk', war('germany')), as('france', war('germany'))] },
          { after: 420, effects: [as('ussr', factories(4)), as('ussr', units('infantry', 8, 'minsk'))] },
          { after: 700, when: [atWar('uk'), atPeace('ussr'), not(ruled('communist'))], effects: [as('ussr', war('germany'))] },
        ],
      },
      poland: {
        when: [fascist, any(chose('prague', 'keep'), chose('munich', 'settle'))],
        effects: [invite('poland', 'axis', true), trust('poland', 30), trust('ussr', -40), trust('uk', 5)],
        later: [
          { after: 600, when: [atPeace('ussr')], effects: [as('ussr', units('infantry', 14, 'kiev')), as('ussr', equipment({ tanks: 40 })), as('ussr', boost('organization', 15))] },
          { after: 760, when: [atWar('ussr')], effects: [as('poland', { type: 'enterWars', with: 'germany' })] },
          { after: 990, when: [atWar('ussr'), holds('kiev'), not(trusts('uk', 45))], effects: [as('uk', war('germany')), as('france', war('germany'))] },
        ],
      },
    },
  },
  economy: {
    from: '1939-09-20', until: '1941-12-01', when: [atWar()], days: 30,
    options: {
      gradual: {},
      total: {
        effects: [boost('production', 12), boost('training', -10), sway('fascist', -2)],
        later: [{ after: 600, effects: [boost('organization', -8), boost('building', -25)] }],
      },
    },
  },
  october: {
    from: '1939-10-01', until: '1940-03-01', when: [atWar('uk'), fallen('poland'), not(fallen('france'))], days: 14,
    options: {
      speech: { when: [fascist] },
      restore: {
        effects: [propose('uk', peace('before')), trust('uk', 5), trust('usa', 5), sway('democratic', 2)],
        later: [
          { after: 120, when: [atWar('uk')], effects: [boost('organization', -4)] },
          { after: 150, when: [atPeace('uk')], effects: [resources({ steel: 3, oil: 2, rubber: 1 })] },
        ],
      },
    },
  },
  north: {
    from: '1940-02-10', until: '1941-04-01', when: [atWar('uk'), atPeace('norway')], days: 18,
    options: {
      invade: { when: [fascist], effects: [trust('usa', -5)] },
      ore: {
        effects: [units('infantry', 6, 'hamburg')],
        later: [{ after: 330, when: [atWar('uk')], effects: [resources({ steel: -4 }), as('norway', join('allies'))] }],
      },
    },
  },
  dunkirk: {
    from: '1940-05-12', until: '1941-05-01', when: [atWar('uk'), holds('calais')], days: 7,
    options: {
      halt: {},
      press: {
        effects: [equipment({ tanks: -40 }), as('uk', equipment({ guns: -120, tanks: -30, artillery: -30 })), as('uk', boost('training', -10))],
        later: [{ after: 270, effects: [as('usa', send(['uk'], { guns: 6, tanks: 3 })), trust('usa', -10)] }],
      },
    },
  },
  france: {
    from: '1940-05-20', until: '1942-01-01', when: [fallen('france'), any(holds('paris'), holds('lyon'))], days: 14,
    options: {
      // The mood at home was never better than after this victory.
      armistice: { when: [fascist], effects: [trust('france', -10), sway('fascist', 4)] },
      harsh: {
        when: [fascist],
        effects: [factories(3), resources({ steel: 3 }), trust('france', -30), trust('usa', -10), sway('fascist', 4)],
        later: [{ after: 540, effects: [boost('repair', -12), boost('wear', 10)] }],
      },
      mild: {
        effects: [boost('production', -4), trust('france', 25), trust('usa', 10), trust('uk', 10)],
        later: [{ after: 420, effects: [boost('repair', 8), resources({ rubber: 2, oil: 1 })] }],
      },
    },
  },
  britain: {
    from: '1940-07-02', until: '1941-05-01', when: [atWar('uk'), fallen('france')], days: 21,
    options: {
      air: { when: [fascist], effects: [trust('uk', -10)] },
      sea: {
        when: [fascist],
        effects: [equipment({ planes: -30, tanks: -20 }), boost('building', -10)],
        later: [{ after: 200, effects: [ships, boost('landing', 5), as('uk', units('infantry', 14, 'southampton')), as('uk', units('artillery', 3, 'london'))] }],
      },
      south: {
        when: [fascist],
        effects: [as('italy', units('tank', 3, 'tripoli')), as('italy', units('infantry', 4, 'tripoli')), equipment({ tanks: -20 })],
        later: [{ after: 200, when: [trusts('spain', 20), ruledIn('spain', 'neutral', 'fascist')], effects: [as('spain', join('axis'))] }],
      },
      talks: {
        effects: [propose('uk', peace('lines')), trust('uk', 5)],
        later: [{ after: 150, when: [atWar('uk')], effects: [as('uk', units('air', 4, 'southampton')), as('uk', factories(2))] }],
      },
    },
  },
  barbarossa: {
    from: '1940-12-05', until: '1941-12-01', when: [atPeace('ussr'), any(fallen('france'), friends('poland'))], days: 21,
    options: {
      prepare: { when: [fascist], effects: [trust('ussr', -30), sway('fascist', -2)] },
      postpone: {
        effects: [factories(3), boost('building', 10)],
        later: [
          { after: 400, effects: [as('ussr', units('infantry', 10, 'minsk')), as('ussr', units('tank', 6, 'kiev')), as('ussr', boost('organization', 10))] },
          { after: 850, when: [atPeace('ussr'), atWar('uk'), not(ruled('communist')), not(trusts('ussr', 30))], effects: [as('ussr', war('germany'))] },
        ],
      },
      align: {
        when: [not(ruled('democratic'))],
        effects: [
          resources({ oil: 5, steel: 4, rubber: 2 }), trust('ussr', 30), trust('japan', 5), trust('finland', -10), trust('romania', -10), sway('communist', 3),
        ],
        later: [
          { after: 300, effects: [as('ussr', factories(5))] },
          // The clock of the way west: whoever has not finished there by the summer of 1942 gets a second front.
          { after: 510, when: [atPeace('ussr'), atWar('uk'), not(ruled('communist')), not(trusts('ussr', 75))], effects: [
            as('ussr', units('infantry', 10, 'minsk')), as('ussr', units('tank', 6, 'kiev')), as('ussr', boost('attack', 25)), as('ussr', war('germany', 30)),
          ] },
        ],
      },
    },
  },
  balkans: {
    from: '1941-02-24', until: '1941-12-01', when: [atPeace('yugoslavia'), not(friends('yugoslavia'))], days: 13,
    options: {
      attack: { when: [fascist] },
      treaty: {
        effects: [resources({ steel: 2 }), trust('yugoslavia', 20)],
        later: [{ after: 300, when: [atWar('uk')], effects: [as('uk', units('infantry', 6, 'alexandria')), as('uk', units('tank', 2, 'alexandria'))] }],
      },
    },
  },
  winter: {
    from: '1941-10-08', until: '1942-02-01', when: [atWar('ussr')], days: 14,
    options: {
      push: { when: [fascist], effects: [sway('fascist', -2)] },
      dig: {
        effects: [boost('defense', 5, 'infantry'), boost('repair', 8)],
        later: [{ after: 200, effects: [as('ussr', units('infantry', 10, 'moscow')), as('ussr', factories(3))] }],
      },
    },
  },
  america: {
    from: '1941-12-01', until: '1944-01-01', when: [atWar('usa', 'japan'), atPeace('usa')], days: 7,
    options: {
      declare: { when: [fascist], effects: [war('usa'), sway('fascist', -2)] },
      silent: {
        effects: [trust('usa', 10), trust('japan', -20)],
        later: [{ after: 120, when: [atWar('uk'), atPeace('usa')], effects: [as('usa', join('allies')), as('usa', war('germany'))] }],
      },
    },
  },
  caucasus: {
    from: '1942-05-25', until: '1943-01-01', when: [atWar('ussr')], days: 21,
    options: {
      both: { when: [fascist] },
      oil: {
        when: [fascist],
        effects: [boost('speed', 5), boost('defense', -3)],
        later: [{ after: 200, when: [holds('rostov')], effects: [resources({ oil: 6 })] }],
      },
      moscow: {
        when: [fascist],
        effects: [boost('attack', 4, 'tank', 'artillery'), as('ussr', boost('defense', 3, 'infantry'))],
        later: [{ after: 240, when: [holds('moscow')], effects: [as('ussr', boost('organization', -15))] }],
      },
      stay: {
        effects: [boost('defense', 4, 'infantry', 'artillery'), boost('attack', -4)],
        later: [{ after: 240, effects: [as('ussr', units('infantry', 10, 'moscow')), as('ussr', factories(3))] }],
      },
    },
  },
  retreat: {
    from: '1943-02-03', until: '1944-01-01', when: [atWar('ussr'), not(holds('moscow'))], days: 21,
    options: {
      hold: { when: [fascist], effects: [sway('fascist', -2)] },
      shorten: {
        effects: [boost('defense', 6, 'infantry'), boost('attack', -6), units('infantry', 6)],
        later: [{ after: 330, effects: [resources({ steel: -2 }), boost('repair', 6)] }],
      },
      talks: {
        effects: [propose('ussr', peace('before')), trust('ussr', 10), sway('neutral', 3)],
        later: [{ after: 150, when: [atWar('ussr')], effects: [as('usa', send(['ussr'], { guns: 8, tanks: 4 }))] }],
      },
    },
  },
  italy: {
    from: '1943-07-10', until: '1945-01-01', when: [atWar('uk'), any(fallen('italy'), not(holds('naples')))], days: 14,
    options: {
      occupy: { when: [fascist] },
      leave: {
        effects: [units('infantry', 6, 'munich'), boost('defense', 2)],
        later: [{ after: 200, effects: [as('uk', units('infantry', 4, 'southampton')), as('usa', units('infantry', 4))] }],
      },
    },
  },
  reserve: {
    from: '1944-10-01', until: '1945-04-01', when: [atWar('usa'), atWar('ussr'), holds('berlin')], days: 21,
    options: {
      west: { when: [fascist] },
      east: {
        effects: [boost('defense', 5, 'infantry', 'tank'), boost('attack', -5)],
        later: [{ after: 90, effects: [as('usa', boost('speed', 8))] }],
      },
    },
  },
  end: {
    from: '1945-02-01', when: [atWar('usa'), atWar('ussr'), holds('berlin')], days: 21,
    options: {
      fightOn: { when: [fascist], effects: [sway('fascist', -4)] },
      west: {
        effects: [propose('usa', peace('before')), propose('uk', peace('before')), trust('ussr', -20), sway('neutral', 5)],
        later: [{ after: 30, when: [atWar('ussr')], effects: [as('ussr', units('infantry', 8, 'moscow')), as('ussr', boost('attack', 5))] }],
      },
      all: {
        effects: [
          propose('usa', { type: 'armistice', men: 0 }), propose('uk', { type: 'armistice', men: 0 }), propose('ussr', { type: 'armistice', men: 0 }), sway('democratic', 8),
        ],
        later: [{ after: 30, effects: [boost('organization', -10)] }],
      },
    },
  },
};

/** Ways through these decisions that make sense from start to end. */
export const germanPaths: Readonly<Record<string, PathDef>> = {
  history: { weight: 5, choices: {} },
  west: {
    weight: 3,
    choices: {
      spain: 'legion', strategy: 'west', austria: 'march', prague: 'occupy', pact: 'sign', economy: 'total', north: 'invade', france: 'mild',
      britain: 'sea', barbarossa: 'align', balkans: 'treaty', america: 'silent',
    },
  },
  east: {
    weight: 3,
    choices: {
      rhineland: 'march', strategy: 'east', munich: 'conference', prague: 'keep', steelPact: 'loose', pact: 'poland', barbarossa: 'prepare',
      balkans: 'treaty', winter: 'push', america: 'silent',
    },
  },
};
