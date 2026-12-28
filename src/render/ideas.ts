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

/** The names with their shares, for below the bar. All are rounded down, as everywhere else, so that nobody seems to have reached a limit too early. */
export function ideaNames(support: Support): HTMLElement {
  const names = element('ul', 'chips ideas-names');
  names.append(...ideologies.map((id) => {
    const item = element('li', '');
    item.append(ideaMark(id), `${ideologyName(id)} ${whole(support[id])}%`);
    return item;
  }));
  return names;
}
