import { t } from '../text';

/*
 * A name that remembers whose it is: two characters that no font shows hold the id in front of it. So it can go
 * through any text and list like other names, and the flag still finds its place. Texts with such names go to
 * `flagged()` in flags.ts, or through `plain()`.
 */
const MARK = /\uE000([\w-]+)\uE001/;

/** The name of a side or a country, for texts that show flags */
export const named = (id: string, kind: 'side' | 'nation' = 'side'): string => `\uE000${id}\uE001${t(`${kind}.${id}`)}`;

/** The text for places without flags, such as what is read aloud. */
export const plain = (text: string): string => text.replaceAll(new RegExp(MARK, 'g'), '');

export interface Piece {
  readonly text: string;
  /** The country whose flag stands in front. Only the first time that it is named. */
  readonly id?: string;
}

/** Cuts a text where flags belong. */
export function pieces(text: string): Piece[] {
  const [start, ...rest] = text.split(MARK) as [string, ...string[]];
  const found: Piece[] = [{ text: start }];
  const seen = new Set<string>();
  for (let i = 0; i < rest.length; i += 2) {
    const id = rest[i]!;
    found.push(seen.has(id) ? { text: rest[i + 1]! } : { id, text: rest[i + 1]! });
    seen.add(id);
  }
  return found.filter((piece) => piece.text !== '');
}
