import type { Ideology, Support, Upheaval } from '../../src/core/campaign/types';

/*
 * How the people and the powers of each country leaned, in percent: democratic, fascist, communist, and non-aligned, which is everybody
 * who stood for a throne, an army, a church or nothing at all. They are estimates that start from the last free elections, not vote
 * shares: IDEOLOGY.md says how they were made and how far they can be off.
 */

type Shares = readonly [democratic: number, fascist: number, communist: number, neutral: number];

const table = (rows: Readonly<Record<string, Shares>>): Readonly<Record<string, Support>> =>
  Object.fromEntries(Object.entries(rows).map(([id, [democratic, fascist, communist, neutral]]) => [id, { democratic, fascist, communist, neutral }]));

/** January 1936. In a campaign that begins later, this is still what most countries are used to. */
export const support1936 = table({
  germany: [26, 49, 8, 17], uk: [93, 2, 1, 4], usa: [92, 3, 1, 4], ussr: [14, 2, 60, 24], france: [72, 8, 13, 7], italy: [18, 52, 6, 24],
  // The officers who ran Japan count as fascist in this game, and with them half of those who stood for throne and army.
  japan: [30, 40, 3, 27],
  china: [10, 8, 9, 73], spain: [57, 4, 6, 33], poland: [40, 10, 5, 45], czechoslovakia: [60, 18, 10, 12], austria: [31, 27, 5, 37],
  hungary: [32, 9, 3, 56], romania: [60, 17, 3, 20], bulgaria: [38, 8, 11, 43], yugoslavia: [42, 5, 5, 48], greece: [57, 3, 6, 34],
  albania: [18, 5, 2, 75], slovakia: [30, 36, 9, 25], estonia: [37, 15, 4, 44], latvia: [42, 6, 6, 46], lithuania: [43, 8, 5, 44],
  finland: [79, 8, 8, 5], turkey: [24, 3, 2, 71], sweden: [84, 2, 7, 7], norway: [87, 3, 2, 8], denmark: [86, 3, 2, 9],
  netherlands: [80, 8, 4, 8], belgium: [77, 10, 5, 8], luxembourg: [79, 3, 5, 13], switzerland: [85, 4, 2, 9], portugal: [25, 9, 6, 60],
  persia: [9, 3, 3, 85], ethiopia: [2, 1, 1, 96], siam: [22, 6, 2, 70], mongolia: [2, 2, 50, 46], brazil: [44, 12, 7, 37], mexico: [50, 6, 6, 38],
});

export const support1939 = table({
  germany: [19, 58, 6, 17], uk: [93, 2, 1, 4], usa: [90, 5, 1, 4], ussr: [12, 2, 58, 28], france: [68, 9, 13, 10], italy: [22, 45, 7, 26],
  japan: [24, 47, 2, 27], china: [11, 6, 15, 68], spain: [33, 17, 8, 42], poland: [37, 11, 2, 50], hungary: [22, 25, 2, 51],
  romania: [34, 20, 2, 44], bulgaria: [33, 9, 10, 48], yugoslavia: [44, 6, 5, 45], greece: [43, 6, 5, 46], slovakia: [23, 40, 7, 30],
  estonia: [37, 7, 4, 52], latvia: [38, 5, 6, 51], lithuania: [44, 7, 4, 45], finland: [82, 6, 6, 6], turkey: [25, 3, 2, 70],
  sweden: [86, 2, 5, 7], norway: [90, 1, 2, 7], denmark: [85, 4, 3, 8], netherlands: [86, 4, 3, 7], belgium: [78, 11, 5, 6],
  luxembourg: [82, 3, 4, 11], switzerland: [90, 2, 2, 6], portugal: [20, 11, 5, 64], persia: [9, 5, 3, 83], siam: [17, 18, 2, 63],
  mongolia: [1, 1, 50, 48], brazil: [27, 10, 5, 58], mexico: [48, 9, 7, 36],
});

export const support1941 = table({
  germany: [15, 64, 5, 16], uk: [95, 1, 1, 3], usa: [92, 3, 1, 4], ussr: [14, 5, 53, 28], france: [62, 10, 12, 16], italy: [26, 40, 8, 26],
  japan: [15, 54, 1, 30], china: [12, 5, 20, 63], spain: [32, 18, 7, 43], hungary: [21, 23, 3, 53], romania: [22, 28, 2, 48],
  bulgaria: [27, 14, 11, 48], slovakia: [22, 41, 8, 29], finland: [79, 8, 6, 7], turkey: [25, 4, 2, 69], sweden: [86, 2, 3, 9],
  denmark: [83, 4, 3, 10], switzerland: [87, 3, 1, 9], portugal: [21, 11, 5, 63], persia: [10, 6, 4, 80], ethiopia: [3, 1, 1, 95],
  siam: [14, 26, 2, 58], mongolia: [1, 1, 52, 46], brazil: [27, 8, 5, 60], mexico: [50, 9, 5, 36],
});

/** Countries with another government in 1939 than in 1936. Their people have got used to it. */
export const changedBy1939: Readonly<Record<string, Ideology>> = { spain: 'neutral', greece: 'neutral', romania: 'neutral', brazil: 'neutral' };

/** What the people are used to when a campaign begins later: as in 1936, unless they have been through a change since then. */
export const rootsLater = (support: Readonly<Record<string, Support>>): Readonly<Record<string, Support>> =>
  ({ ...support1936, ...Object.fromEntries(Object.keys(changedBy1939).flatMap((id) => [[id, support[id] ?? support1939[id]!]])) });

/** Changes of government in history that had little to do with votes. Each can be averted: by a government with enough people behind it. */
export const upheavals: readonly Upheaval[] = [
  { side: 'spain', on: '1936-07-17', to: 'neutral', until: '1939-04-01', mood: 15, below: 72 },
  { side: 'greece', on: '1936-08-04', to: 'neutral', mood: 18, below: 66 },
  { side: 'brazil', on: '1937-11-10', to: 'neutral', mood: 18, below: 60 },
  { side: 'romania', on: '1938-02-10', to: 'neutral', mood: 25, below: 75 },
];

/** Up to here the great powers courted small countries, and did not throw out their governments. In a campaign that does not follow history, nobody waits. */
export const coupsFrom = '1942-01-01';

/**
 * Whom each government courted, and from about when: with trade, money, newspapers and advisers. Countries that it is going to take by
 * force are not on the list, but for Yugoslavia: Italy signed a pact of friendship with it, and attacked it four years later. In a campaign that does not follow history, nobody waits for these days.
 */
export const interests: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  germany: { hungary: '1938-11-01', romania: '1939-03-23', bulgaria: '1939-06-01' }, italy: { yugoslavia: '1937-03-25', hungary: '1939-01-01' }, japan: { siam: '1939-06-01' },
  ussr: { bulgaria: '1940-11-01', persia: '1941-09-01' }, uk: { greece: '1939-04-13', turkey: '1943-01-30' }, france: { yugoslavia: '1939-10-01' },
  usa: { brazil: '1940-01-01', mexico: '1940-01-01' },
};
