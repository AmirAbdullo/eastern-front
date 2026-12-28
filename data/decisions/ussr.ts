import type { Consequence, DecisionDef, PathDef } from '../../src/core/campaign/types';
import {
  alert, any, as, atPeace, atWar, boost, chose, equipment, factories, fallen, holds, not, peace, propose, request, resources, ruled, send, sway, trust, trusts,
  units, war,
} from '../focuses/effects';

const invaded = atWar('germany');
/** At least one of these is in the hands of the enemy. */
const lost = (...regions: string[]) => any(...regions.map((region) => not(holds(region))));
const soviet = ruled('communist');
/** The government of the time gets the credit when a city has held out. Another one has nothing to win back. */
const heldOut = (city: string, after: number): Consequence => ({ after, when: [soviet, holds(city)], effects: [sway('communist', 3)] });

/*
 * What the Soviet government had to decide from 1936 to 1945. The first option of each is what it did, with small effects at most,
 * because the rest of the game is already set up for that course. How the country fights and talks also hangs on some of them:
 * see data/doctrines.ts.
 *
 * What only this government would have done is closed to any other one. Each decision keeps a way for every kind of government.
 */
export const ussr: Readonly<Record<string, DecisionDef>> = {
  spain: {
    from: '1936-09-10', until: '1937-06-01', days: 21,
    options: {
      arms: { when: [soviet], effects: [trust('france', 5), trust('uk', -5), trust('spain', -20), as('spain', sway('communist', 3))] },
      stayOut: {
        effects: [equipment({ tanks: 20, planes: 15 }), trust('uk', 10)],
        later: [{ after: 900, effects: [boost('attack', -4, 'tank', 'air')] }],
      },
    },
  },
  plants: {
    from: '1938-01-10', until: '1939-06-01', days: 30,
    options: {
      west: {},
      east: {
        effects: [boost('building', -10), factories(1, 'sverdlovsk')],
        later: [
          { after: 540, effects: [factories(4, 'sverdlovsk'), resources({ steel: 2 })] },
          { after: 1200, effects: [factories(3, 'chelyabinsk')] },
        ],
      },
    },
  },
  munich: {
    from: '1938-08-25', until: '1939-03-01', when: [atPeace('czechoslovakia')], days: 18,
    options: {
      wait: {},
      arms: {
        effects: [equipment({ guns: -60, planes: -15 }), as('czechoslovakia', equipment({ guns: 60, planes: 15 })), trust('czechoslovakia', 25), trust('france', 5), trust('germany', -10)],
        later: [{ after: 420, effects: [units('infantry', 3, 'kiev')] }],
      },
    },
  },
  course: {
    from: '1939-03-10', until: '1940-01-01', when: [atPeace('germany')], days: 21,
    options: {
      time: { effects: [trust('germany', 10), trust('uk', -10), trust('france', -10)] },
      ready: {
        effects: [boost('production', -4), boost('training', 10), trust('germany', -10)],
        later: [
          { after: 500, effects: [units('infantry', 6, 'minsk'), boost('organization', 5)] },
          { after: 1000, effects: [boost('building', -10)] },
        ],
      },
      west: {
        effects: [trust('uk', 20), trust('france', 20), trust('germany', -20), sway('democratic', 2)],
        later: [{ after: 300, when: [atPeace('germany')], effects: [as('germany', units('infantry', 6, 'breslau'))] }],
      },
    },
  },
  farEast: {
    from: '1939-05-28', until: '1940-01-01', when: [atPeace('japan')], days: 21,
    options: {
      strike: { effects: [trust('japan', -10)] },
      settle: {
        effects: [trust('japan', 20), units('infantry', 3, 'minsk')],
        later: [{ after: 500, effects: [as('japan', units('infantry', 6, 'mukden'))] }],
      },
    },
  },
  pact: {
    from: '1939-06-12', until: '1940-06-01', when: [chose('pact', 'sign', 'germany'), atPeace('germany')], days: 14,
    options: {
      sign: { when: [not(ruled('democratic'))], effects: [sway('communist', -2)] },
      none: {
        effects: [trust('germany', -40), boost('building', 5)],
        later: [
          { after: 330, effects: [units('infantry', 8, 'minsk'), equipment({ tanks: 30 })] },
          { after: 480, when: [atPeace('germany')], effects: [as('germany', units('infantry', 8, 'konigsberg'))] },
        ],
      },
      west: {
        when: [trusts('uk', 15)],
        effects: [trust('uk', 20), trust('france', 20), trust('germany', -60), sway('democratic', 2)],
        later: [
          { after: 270, effects: [equipment({ planes: 20, tanks: 10 }), resources({ rubber: 1 })] },
          { after: 420, when: [atPeace('germany'), fallen('france')], effects: [trust('uk', -30), as('germany', units('infantry', 10, 'konigsberg'))] },
        ],
      },
    },
  },
  finland: {
    from: '1939-10-12', until: '1940-06-01', when: [atPeace('finland')], days: 21,
    options: {
      war: { when: [soviet] },
      settle: {
        effects: [trust('finland', 25), trust('uk', 10), trust('france', 5), as('finland', sway('democratic', 2))],
        later: [{ after: 600, effects: [units('infantry', 5, 'leningrad')] }],
      },
    },
  },
  corps: {
    from: '1939-11-21', until: '1940-08-01', days: 21,
    options: {
      divide: {},
      keep: {
        effects: [boost('attack', 5, 'tank'), equipment({ tanks: -30 })],
        later: [{ after: 420, effects: [units('tank', 4, 'kiev'), boost('wear', 6)] }],
      },
    },
  },
  spring: {
    from: '1940-05-12', until: '1940-06-25', when: [atPeace('germany'), atWar('france', 'germany'), not(fallen('france'))], days: 14,
    options: {
      watch: {},
      strike: {
        // The army that had fought in Finland was not ready for this one.
        effects: [war('germany', 12), boost('attack', -12), boost('organization', -10), trust('uk', 25), trust('france', 25), trust('usa', 5)],
        later: [
          { after: 45, when: [invaded], effects: [as('germany', units('infantry', 14, 'konigsberg')), as('germany', units('tank', 3, 'konigsberg'))] },
          { after: 240, when: [atWar('uk', 'germany')], effects: [as('uk', send(['ussr'], { guns: 4, planes: 3, tanks: 2 }))] },
        ],
      },
    },
  },
  line: {
    from: '1940-06-26', until: '1941-03-01', when: [atPeace('germany')], days: 21,
    options: {
      new: {},
      old: {
        effects: [boost('defense', 4, 'infantry', 'artillery'), equipment({ guns: -40 })],
        later: [
          { after: 330, effects: [units('infantry', 6, 'zhitomir')] },
          { after: 390, when: [invaded], effects: [equipment({ guns: -60, tanks: -20 })] },
        ],
      },
    },
  },
  offer: {
    from: '1940-11-12', until: '1941-03-01', when: [chose('pact', 'sign'), atPeace('germany'), atWar('uk', 'germany')], days: 18,
    options: {
      terms: {},
      accept: {
        when: [not(ruled('democratic'))],
        effects: [trust('germany', 25), trust('uk', -25), trust('usa', -10), resources({ steel: 1, rubber: 1 })],
        later: [{ after: 200, effects: [boost('organization', -6)] }],
      },
      stop: {
        effects: [resources({ oil: 2, steel: 2 }), as('germany', resources({ oil: -2, steel: -2 })), trust('germany', -25)],
        later: [{ after: 120, when: [atPeace('germany')], effects: [as('germany', units('infantry', 6, 'konigsberg'))] }],
      },
    },
  },
  warnings: {
    from: '1941-03-25', until: '1941-06-10', when: [atPeace('germany')], days: 21,
    options: {
      calm: {},
      alert: {
        effects: [alert, boost('production', -3), trust('germany', -10)],
        later: [
          { after: 60, effects: [units('infantry', 6, 'smolensk')] },
          { after: 420, effects: [boost('repair', -4)] },
        ],
      },
      mobilize: {
        effects: [alert, units('infantry', 10, 'minsk'), units('tank', 2, 'kiev'), boost('production', -6), trust('germany', -40)],
        later: [
          { after: 50, when: [atPeace('germany')], effects: [as('germany', units('infantry', 8, 'konigsberg')), as('germany', boost('attack', 3))] },
          { after: 420, effects: [boost('production', -4), boost('training', -5)] },
        ],
      },
    },
  },
  zhukov: {
    from: '1941-05-15', until: '1941-06-10', when: [atPeace('germany'), chose('warnings', 'mobilize')], days: 14,
    options: {
      refuse: {},
      strike: {
        effects: [war('germany', 14), trust('usa', -20), trust('uk', 10)],
        later: [{ after: 40, when: [invaded], effects: [as('germany', units('infantry', 10, 'breslau')), boost('organization', -4)] }],
      },
    },
  },
  evacuation: {
    from: '1941-06-24', until: '1942-01-01', when: [invaded, any(chose('pact', 'sign'), lost('minsk', 'kiev', 'pskov'))], days: 14,
    options: {
      east: {},
      all: {
        effects: [boost('production', -12), factories(2, 'sverdlovsk')],
        later: [{ after: 210, effects: [boost('production', 16), factories(3, 'sverdlovsk')] }],
      },
      stay: {
        effects: [boost('production', 6)],
        later: [{ after: 150, effects: [boost('production', -12), boost('repair', -4)] }],
      },
    },
  },
  scorched: {
    from: '1941-06-29', until: '1944-01-01', when: [invaded, any(chose('pact', 'sign'), lost('minsk', 'kiev', 'pskov'))], days: 7,
    options: {
      burn: {},
      spare: {
        effects: [boost('speed', 3)],
        later: [{ after: 800, effects: [factories(4, 'kiev'), boost('repair', 4)] }],
      },
    },
  },
  siberia: {
    from: '1941-07-20', until: '1941-12-01', when: [invaded, atPeace('japan'), lost('minsk', 'kiev', 'vilnius', 'pskov')], days: 21,
    options: {
      winter: { later: [{ after: 80, effects: [units('infantry', 3, 'moscow'), units('tank', 1, 'moscow')] }, heldOut('moscow', 150)] },
      now: {
        effects: [units('infantry', 6, 'smolensk')],
        later: [
          { after: 140, effects: [boost('repair', -5)] },
          { after: 200, when: [atPeace('japan')], effects: [as('japan', units('infantry', 4, 'mukden'))] },
          heldOut('moscow', 150),
        ],
      },
      hold: {
        effects: [boost('training', 8)],
        later: [
          { after: 290, effects: [units('infantry', 8, 'moscow'), units('tank', 3, 'moscow'), units('artillery', 2, 'moscow')] },
          heldOut('moscow', 150),
        ],
      },
    },
  },
  lendLease: {
    from: '1941-07-30', until: '1942-06-01', when: [invaded, atWar('uk', 'germany')], days: 21,
    options: {
      accept: { effects: [trust('usa', 5), trust('uk', 5)] },
      everything: {
        effects: [trust('usa', 15), trust('uk', 10), as('usa', send(['ussr'], { planes: 2, tanks: 2 })), sway('democratic', 3)],
        later: [{ after: 900, effects: [boost('organization', -4), trust('uk', -10)] }],
      },
      alone: {
        effects: [boost('production', 5), trust('usa', -25), trust('uk', -25), as('usa', send(['ussr'], { guns: -6, tanks: -4, planes: -4 })), sway('communist', 2)],
        later: [{ after: 330, effects: [boost('speed', -5), resources({ rubber: -2 })] }],
      },
    },
  },
  prisoners: {
    from: '1941-08-16', until: '1943-01-01', when: [invaded], days: 14,
    options: {
      order: { when: [soviet] },
      convention: {
        effects: [trust('usa', 10), trust('uk', 5), sway('democratic', 3)],
        later: [{ after: 200, effects: [boost('organization', 3), boost('repair', 3)] }],
      },
    },
  },
  kiev: {
    from: '1941-08-20', until: '1941-11-15', when: [invaded, holds('kiev'), lost('zhitomir', 'vinnitsa', 'gomel')], days: 10,
    options: {
      hold: { later: [{ after: 45, when: [soviet, not(holds('kiev'))], effects: [sway('communist', -2)] }] },
      withdraw: {
        effects: [units('infantry', 6, 'kharkov'), boost('speed', 3), boost('attack', -3)],
        later: [{ after: 90, effects: [resources({ steel: -2 }), as('germany', resources({ steel: 2 }))] }],
      },
    },
  },
  routes: {
    from: '1941-10-05', until: '1942-06-01', when: [invaded, atWar('uk', 'germany'), not(chose('lendLease', 'alone'))], days: 21,
    options: {
      arctic: {},
      persia: {
        effects: [resources({ rubber: 1 }), equipment({ planes: -10, tanks: -10 })],
        later: [{ after: 270, effects: [as('usa', send(['ussr'], { guns: 4, tanks: 3, planes: 2 }))] }],
      },
      pacific: {
        effects: [as('usa', send(['ussr'], { planes: 2 })), trust('japan', -10)],
        later: [{ after: 240, when: [atWar('usa', 'japan')], effects: [boost('speed', 3), trust('japan', -15)] }],
      },
    },
  },
  secondFront: {
    from: '1942-05-25', until: '1943-09-01', when: [invaded, atWar('uk', 'germany'), not(holds('paris'))], days: 21,
    options: {
      press: { effects: [propose('uk', request('front')), propose('usa', request('front'))] },
      supplies: {
        effects: [trust('uk', 10), trust('usa', 10), propose('usa', request('aid'))],
        later: [{ after: 200, effects: [boost('speed', 4)] }],
      },
      doubt: {
        effects: [trust('uk', -15), trust('usa', -15), propose('uk', request('front'))],
        later: [{ after: 180, effects: [as('uk', boost('landing', 8)), as('usa', boost('landing', 8))] }],
      },
    },
  },
  order227: {
    from: '1942-07-28', until: '1943-01-01', when: [invaded, lost('kharkov', 'stalino', 'smolensk')], days: 14,
    options: {
      order: { when: [soviet], effects: [sway('communist', -1)], later: [heldOut('stalingrad', 200)] },
      space: {
        effects: [boost('speed', 4), boost('defense', -2)],
        later: [{ after: 110, effects: [units('infantry', 6, 'stalingrad'), units('tank', 2, 'stalingrad')] }, heldOut('stalingrad', 200)],
      },
    },
  },
  kursk: {
    from: '1943-05-10', until: '1943-08-01', when: [invaded, lost('kiev', 'smolensk', 'kharkov')], days: 18,
    options: {
      wait: {},
      first: {
        effects: [boost('attack', 5), boost('defense', -5)],
        later: [{ after: 100, effects: [boost('wear', 8), equipment({ tanks: -30 })] }],
      },
    },
  },
  border: {
    from: '1944-03-20', until: '1945-03-01', when: [invaded, holds('kiev'), holds('smolensk')], days: 21,
    options: {
      berlin: {},
      stop: {
        effects: [propose('germany', peace('before')), trust('uk', -25), trust('usa', -25), sway('neutral', 3)],
        later: [{ after: 120, when: [invaded], effects: [boost('organization', -5)] }],
      },
    },
  },
  warsaw: {
    from: '1944-08-05', until: '1944-11-01', when: [invaded, holds('minsk'), not(holds('warsaw'))], days: 14,
    options: {
      halt: { when: [soviet], effects: [trust('uk', -10), trust('usa', -5)] },
      help: {
        effects: [equipment({ guns: -60, planes: -20 }), boost('defense', -2), trust('uk', 15), trust('usa', 10), trust('poland', 30), sway('democratic', 2)],
        later: [{ after: 180, effects: [units('infantry', 4, 'minsk')] }],
      },
    },
  },
  japan: {
    from: '1945-02-11', when: [invaded, atWar('usa', 'japan'), atPeace('japan')], days: 21,
    options: {
      promise: {
        effects: [trust('usa', 10)],
        later: [{ after: 178, when: [atPeace('germany'), atWar('usa', 'japan'), atPeace('japan')], effects: [war('japan', 20)] }],
      },
      stayOut: {
        effects: [trust('japan', 20), trust('usa', -15)],
        later: [{ after: 240, effects: [boost('repair', 8), boost('building', 10)] }],
      },
    },
  },
};

/** Ways through these decisions that make sense from start to end. `alert` and `depth` are also open to games that begin later. */
export const sovietPaths: Readonly<Record<string, PathDef>> = {
  history: { weight: 5, choices: {} },
  early: {
    weight: 2,
    choices: {
      plants: 'east', course: 'ready', pact: 'sign', corps: 'keep', line: 'old', warnings: 'mobilize', evacuation: 'all', siberia: 'now', kiev: 'withdraw',
    },
  },
  west: {
    weight: 3,
    choices: {
      munich: 'arms', course: 'west', pact: 'west', finland: 'settle', corps: 'keep', spring: 'strike', lendLease: 'everything', prisoners: 'convention',
      secondFront: 'supplies', warsaw: 'help', japan: 'stayOut',
    },
  },
  alert: {
    weight: 2,
    choices: { corps: 'keep', line: 'old', warnings: 'alert', evacuation: 'all', siberia: 'hold', lendLease: 'everything', secondFront: 'doubt' },
  },
  depth: {
    weight: 2,
    choices: { evacuation: 'all', siberia: 'hold', kiev: 'withdraw', routes: 'persia', secondFront: 'supplies', order227: 'space' },
  },
};
