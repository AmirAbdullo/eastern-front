import type { Ideology } from '../src/core/campaign/types';

/**
 * The flags of the countries. Each is a drawing in `data/flags/<id>.svg`, and a row here.
 * docs/flags.md says which flag each one is, when it flew, and after which picture in the public domain it was drawn.
 * The drawings for governments that a country never had come from scripts/art/flags.mjs.
 *
 * The one with the plain name is the flag of the country in the years of the war. A kind of government with a flag of its own has
 * `<id>-<ideology>`, such as `germany-democratic`, and it shows as soon as that one comes to power.
 *
 * To add or change one: put the drawing in the folder, and its width and height in the table. When it has details
 * that nobody can see at 16 pixels, add `<id>.small.svg`, a bolder version for small sizes, and `small: true`.
 */

export interface Flag {
  /** Width and height, as the law of the country had them */
  readonly shape: readonly [number, number];
  /** Whether there is a version for small sizes. A number says up to which height, in pixels, where the details need more room than usual. */
  readonly small?: true | number;
  /** Whether the cloth ends in tails and does not fill its box. Then the edge around it follows the cloth. */
  readonly tails?: true;
}

export const flags: Readonly<Record<string, Flag>> = {
  germany: { shape: [5, 3], small: true },
  'germany-democratic': { shape: [3, 2] },
  'germany-neutral': { shape: [3, 2] },
  'germany-communist': { shape: [5, 3], small: 32 },
  ussr: { shape: [2, 1], small: 40 },
  'ussr-democratic': { shape: [3, 2] },
  'ussr-neutral': { shape: [3, 2] },
  uk: { shape: [2, 1], small: true },
  usa: { shape: [19, 10], small: true },
  france: { shape: [3, 2] },
  'france-communist': { shape: [3, 2] },
  'france-neutral': { shape: [3, 2], small: 48 },
  italy: { shape: [3, 2], small: true },
  'italy-democratic': { shape: [3, 2] },
  'italy-neutral': { shape: [3, 2], small: true },
  japan: { shape: [10, 7] },
  'japan-democratic': { shape: [3, 2] },
  'japan-neutral': { shape: [3, 2], small: true },
  china: { shape: [3, 2], small: true },
  'china-democratic': { shape: [8, 5] },
  'china-communist': { shape: [3, 2], small: true },
  poland: { shape: [8, 5] },
  'poland-democratic': { shape: [8, 5], small: true },
  'poland-communist': { shape: [8, 5], small: true },
  czechoslovakia: { shape: [3, 2] },
  austria: { shape: [3, 2] },
  'austria-democratic': { shape: [3, 2], small: true },
  hungary: { shape: [3, 2] },
  'hungary-neutral': { shape: [2, 1], small: true },
  'hungary-democratic': { shape: [2, 1], small: true },
  'hungary-communist': { shape: [2, 1], small: true },
  romania: { shape: [3, 2] },
  'romania-neutral': { shape: [3, 2], small: true },
  'romania-communist': { shape: [3, 2], small: true },
  bulgaria: { shape: [5, 3] },
  'bulgaria-communist': { shape: [5, 3], small: true },
  yugoslavia: { shape: [3, 2] },
  'yugoslavia-communist': { shape: [2, 1], small: true },
  greece: { shape: [3, 2], small: true },
  'greece-democratic': { shape: [3, 2] },
  'greece-communist': { shape: [3, 2], small: true },
  albania: { shape: [3, 2], small: true },
  'albania-democratic': { shape: [3, 2], small: true },
  'albania-communist': { shape: [7, 5], small: true },
  belgium: { shape: [15, 13] },
  netherlands: { shape: [3, 2] },
  luxembourg: { shape: [5, 3] },
  denmark: { shape: [37, 28] },
  'denmark-neutral': { shape: [107, 56], tails: true },
  norway: { shape: [11, 8], small: true },
  'norway-neutral': { shape: [27, 16], small: true, tails: true },
  sweden: { shape: [8, 5] },
  'sweden-neutral': { shape: [2, 1], tails: true },
  finland: { shape: [18, 11] },
  'finland-neutral': { shape: [18, 11], small: true },
  'finland-communist': { shape: [2, 1], small: 40 },
  estonia: { shape: [11, 7] },
  'estonia-communist': { shape: [2, 1], small: 40 },
  latvia: { shape: [2, 1] },
  'latvia-communist': { shape: [2, 1], small: 40 },
  lithuania: { shape: [3, 2] },
  'lithuania-communist': { shape: [2, 1], small: 40 },
  slovakia: { shape: [3, 2] },
  'slovakia-democratic': { shape: [3, 2], small: true },
  switzerland: { shape: [1, 1] },
  spain: { shape: [3, 2] },
  'spain-democratic': { shape: [5, 3] },
  'spain-fascist': { shape: [3, 2], small: 40 },
  portugal: { shape: [3, 2], small: true },
  turkey: { shape: [3, 2], small: true },
  persia: { shape: [3, 1], small: true },
  'persia-democratic': { shape: [3, 1], small: true },
  'persia-communist': { shape: [3, 2], small: 40 },
  ethiopia: { shape: [3, 2] },
  'ethiopia-democratic': { shape: [2, 1], small: 40 },
  'ethiopia-communist': { shape: [2, 1], small: 40 },
  siam: { shape: [3, 2] },
  mongolia: { shape: [9, 5], small: 40 },
  'mongolia-democratic': { shape: [2, 1], small: 40 },
  'mongolia-neutral': { shape: [5, 3], small: 40, tails: true },
  brazil: { shape: [10, 7], small: true },
  'brazil-neutral': { shape: [3, 2], small: 40 },
  mexico: { shape: [7, 4], small: true },
  'mexico-neutral': { shape: [7, 4], small: true },
  cuba: { shape: [2, 1] },
  canada: { shape: [2, 1], small: true },
  australia: { shape: [2, 1], small: true },
  newzealand: { shape: [2, 1], small: true },
  southafrica: { shape: [2, 1], small: true },
  india: { shape: [2, 1], small: true },
  // Made by scripts/art/flags.mjs, in the shape of the flag that they start from
  'uk-neutral': { shape: [2, 1], small: true },
  'uk-communist': { shape: [2, 1], small: true },
  'uk-fascist': { shape: [2, 1], small: true },
  'usa-neutral': { shape: [19, 10], small: true },
  'usa-communist': { shape: [19, 10], small: true },
  'usa-fascist': { shape: [19, 10], small: true },
  'ussr-fascist': { shape: [3, 2], small: true },
  'france-fascist': { shape: [3, 2], small: true },
  'italy-communist': { shape: [3, 2], small: true },
  'japan-communist': { shape: [10, 7], small: true },
  'poland-fascist': { shape: [8, 5], small: true },
  'czechoslovakia-neutral': { shape: [3, 2], small: true },
  'czechoslovakia-communist': { shape: [3, 2], small: true },
  'czechoslovakia-fascist': { shape: [3, 2], small: true },
  'austria-communist': { shape: [3, 2], small: true },
  'austria-fascist': { shape: [3, 2], small: true },
  'romania-fascist': { shape: [3, 2], small: true },
  'bulgaria-democratic': { shape: [5, 3], small: true },
  'bulgaria-fascist': { shape: [5, 3], small: true },
  'yugoslavia-democratic': { shape: [3, 2], small: true },
  'yugoslavia-fascist': { shape: [3, 2], small: true },
  'greece-fascist': { shape: [3, 2], small: true },
  'albania-fascist': { shape: [3, 2], small: true },
  'slovakia-neutral': { shape: [3, 2], small: true },
  'slovakia-communist': { shape: [3, 2], small: true },
  'belgium-neutral': { shape: [15, 13], small: true },
  'belgium-communist': { shape: [15, 13], small: true },
  'belgium-fascist': { shape: [15, 13], small: true },
  'netherlands-neutral': { shape: [3, 2], small: true },
  'netherlands-communist': { shape: [3, 2], small: true },
  'netherlands-fascist': { shape: [3, 2], small: true },
  'luxembourg-neutral': { shape: [5, 3], small: true },
  'luxembourg-communist': { shape: [5, 3], small: true },
  'luxembourg-fascist': { shape: [5, 3], small: true },
  'denmark-communist': { shape: [37, 28], small: true },
  'denmark-fascist': { shape: [37, 28], small: true },
  'norway-communist': { shape: [11, 8], small: true },
  'norway-fascist': { shape: [11, 8], small: true },
  'sweden-communist': { shape: [8, 5], small: true },
  'sweden-fascist': { shape: [8, 5], small: true },
  'finland-fascist': { shape: [18, 11], small: true },
  'estonia-democratic': { shape: [11, 7], small: true },
  'estonia-fascist': { shape: [11, 7], small: true },
  'latvia-democratic': { shape: [2, 1], small: true },
  'latvia-fascist': { shape: [2, 1], small: true },
  'lithuania-democratic': { shape: [3, 2], small: true },
  'lithuania-fascist': { shape: [3, 2], small: true },
  'switzerland-neutral': { shape: [1, 1], small: true },
  'switzerland-communist': { shape: [1, 1], small: true },
  'switzerland-fascist': { shape: [1, 1], small: true },
  'spain-communist': { shape: [5, 3], small: true },
  'portugal-democratic': { shape: [3, 2], small: true },
  'portugal-communist': { shape: [3, 2], small: true },
  'portugal-fascist': { shape: [3, 2], small: true },
  'turkey-democratic': { shape: [3, 2], small: true },
  'turkey-communist': { shape: [3, 2], small: true },
  'turkey-fascist': { shape: [3, 2], small: true },
  'persia-fascist': { shape: [3, 1], small: true },
  'ethiopia-fascist': { shape: [3, 2], small: true },
  'siam-democratic': { shape: [3, 2], small: true },
  'siam-communist': { shape: [3, 2], small: true },
  'siam-fascist': { shape: [3, 2], small: true },
  'mongolia-fascist': { shape: [2, 1], small: true },
  'china-fascist': { shape: [3, 2], small: true },
  'brazil-communist': { shape: [10, 7], small: true },
  'brazil-fascist': { shape: [10, 7], small: true },
  'mexico-communist': { shape: [7, 4], small: true },
  'mexico-fascist': { shape: [7, 4], small: true },
};

/** Countries and sides that do not simply fly the flags with their own name. */
const others: Readonly<Record<string, readonly string[]>> = {
  // An alliance shows who leads it.
  allies: ['uk', 'usa'],
  // The tricolor stayed the flag of the state in Vichy.
  vichy: ['france'],
};

/** Every country with a flag, also those that belonged to an empire and had no government of their own to change. */
export const countries: readonly string[] = Object.keys(flags).filter((id) => !id.includes('-'));

/**
 * The flags to show for a country or side: one, more for an alliance, or none when nobody has drawn it yet.
 * A country flies `<id>-<ideology>` when there is one for whoever governs it, and otherwise the one with its plain name.
 */
export function flagsOf(id: string, ruleOf: (id: string) => Ideology | undefined): readonly string[] {
  return (others[id] ?? [id]).flatMap((country) => {
    const variant = `${country}-${ruleOf(country)}`;
    if (variant in flags) return [variant];
    return country in flags ? [country] : [];
  });
}
