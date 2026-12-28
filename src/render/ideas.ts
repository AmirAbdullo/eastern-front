import { ideologies } from '../core/campaign/ideology';
import type { Ideology, Support } from '../core/campaign/types';
import { ideologyName, whole } from './politicsText';
import { element } from './parts';

/* The four kinds of ideas as colors with a weave of their own, so that nobody has to tell colors apart. The names always stand next to them. */

/** A little square in the color and the weave of some ideas, for the front of a line. */
export function ideaMark(id: Ideology): HTMLElement {
  const mark = element('i', 'idea-mark');
  mark.dataset.idea = id;
  mark.setAttribute('aria-hidden', 'true');
  return mark;
}

/** Everybody in a country on one bar. Those who read with their ears have the list below it. */
export function ideaBar(support: Support): HTMLElement {
  const bar = element('div', 'ideas-bar');
  bar.setAttribute('aria-hidden', 'true');
  bar.append(...ideologies.map((id) => {
    const piece = element('i', '');
    piece.dataset.idea = id;
    // A whole number, or the panel would be drawn anew every day.
    piece.style.setProperty('--share', String(whole(support[id])));
    return piece;
  }));
  return bar;
}

/**
 * Whole shares that add up to 100: those with the largest rest are rounded up. Nobody is shown at a majority who has none.
 * In the rare case that two are just short of one, 1 is missing.
 */
export function wholeShares(support: Support, majority: number): Support {
  const shares = Object.fromEntries(ideologies.map((id) => [id, whole(support[id])])) as Record<Ideology, number>;
  const rest = (id: Ideology) => support[id] - shares[id];
  const missing = 100 - ideologies.reduce((sum, id) => sum + shares[id], 0);
  const next = ideologies.filter((id) => rest(id) > 0 && shares[id] !== majority - 1).toSorted((a, b) => rest(b) - rest(a));
  for (const id of next.slice(0, Math.max(missing, 0))) shares[id]++;
  return shares;
}

/** The names with their shares, for below the bar. */
export function ideaNames(support: Support, majority: number): HTMLElement {
  const shares = wholeShares(support, majority);
  const names = element('ul', 'chips ideas-names');
  names.append(...ideologies.map((id) => {
    const item = element('li', '');
    item.append(ideaMark(id), `${ideologyName(id)} ${shares[id]}%`);
    return item;
  }));
  return names;
}
