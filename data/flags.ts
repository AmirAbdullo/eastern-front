import type { Ideology } from '../src/core/campaign/types';

/**
 * The flags of the countries. Each is a drawing of our own in `data/flags/<id>.svg`, and a row here.
 * docs/flags.md says which flag each one is, when it flew, and what it was drawn after.
 *
 * The one with the plain name flew over the government that the country had in history. A flag for another kind of government is
 * `<id>-<ideology>`, such as `germany-democratic`, and shows as soon as that one comes to power.
 *
 * To add or change one: put the drawing in the folder, and its width and height in the table. When it has details
 * that nobody can see at 16 pixels, add `<id>.small.svg`, a bolder version for small sizes, and `small: true`.
 */

export interface Flag {
  /** Width and height, as the law of the country had them */
  readonly shape: readonly [number, number];
  /** Whether there is a version for small sizes. */
  readonly small?: true;
}

export const flags: Readonly<Record<string, Flag>> = {
  germany: { shape: [5, 3] },
  ussr: { shape: [2, 1], small: true },
  uk: { shape: [2, 1], small: true },
  usa: { shape: [19, 10], small: true },
  france: { shape: [3, 2] },
  italy: { shape: [3, 2], small: true },
  japan: { shape: [10, 7] },
  china: { shape: [3, 2], small: true },
  poland: { shape: [8, 5] },
  czechoslovakia: { shape: [3, 2] },
  austria: { shape: [3, 2] },
  hungary: { shape: [3, 2] },
  romania: { shape: [3, 2] },
  bulgaria: { shape: [5, 3] },
  yugoslavia: { shape: [3, 2] },
  greece: { shape: [3, 2], small: true },
  albania: { shape: [3, 2], small: true },
  belgium: { shape: [15, 13] },
  netherlands: { shape: [3, 2] },
  luxembourg: { shape: [5, 3] },
  denmark: { shape: [37, 28] },
  norway: { shape: [11, 8], small: true },
  sweden: { shape: [8, 5] },
  finland: { shape: [18, 11] },
  estonia: { shape: [11, 7] },
  latvia: { shape: [2, 1] },
  lithuania: { shape: [3, 2] },
  slovakia: { shape: [3, 2] },
  switzerland: { shape: [1, 1] },
  spain: { shape: [3, 2] },
  'spain-democratic': { shape: [5, 3] },
  portugal: { shape: [3, 2], small: true },
  turkey: { shape: [3, 2], small: true },
  persia: { shape: [3, 1], small: true },
  ethiopia: { shape: [3, 2] },
  siam: { shape: [3, 2] },
  mongolia: { shape: [2, 1], small: true },
  brazil: { shape: [10, 7], small: true },
  mexico: { shape: [7, 4], small: true },
  cuba: { shape: [2, 1] },
  canada: { shape: [2, 1], small: true },
  australia: { shape: [2, 1], small: true },
  newzealand: { shape: [2, 1], small: true },
  southafrica: { shape: [2, 1], small: true },
  india: { shape: [2, 1], small: true },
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
