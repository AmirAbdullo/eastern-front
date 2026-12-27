import { sumOf } from '../core/campaign/prisoners';
import type { Deal, Reason } from '../core/campaign/types';
import { t } from '../text';
import { icon } from './icons';
import { named } from './named';
import { element } from './parts';

const THOUSANDS = new Intl.NumberFormat('en-GB');
const SIGNED = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1, minimumFractionDigits: 1, signDisplay: 'exceptZero' });

/** Strength of units as people: one HP is a thousand men, and nobody counts them one by one. */
export function countMen(hp: number): string {
  const men = Math.max(Math.round(hp * 1000), 0);
  return t('men', { count: THOUSANDS.format(men < 10_000 ? Math.round(men / 100) * 100 : Math.round(men / 1000) * 1000) });
}

/** What a deal means for one of the two: what they get, and what it costs them. */
export function termsOf(deal: Deal, isFrom: boolean, other: string): { gains: string[]; costs: string[] } {
  const terms = { gains: [] as string[], costs: [] as string[] };
  switch (deal.type) {
    case 'exchange': {
      const [home, away] = isFrom ? [deal.get, deal.give] : [deal.give, deal.get];
      if (home > 0) terms.gains.push(t('deal.exchange.home', { men: countMen(home) }));
      if (away > 0) terms.costs.push(t('deal.exchange.away', { men: countMen(away), side: named(other) }));
    }
  }
  return terms;
}

/** Reasons for something above those against it, with how much each one weighs, and what comes out of it. */
export function reasonList(topic: 'pocket' | 'deal', reasons: readonly Reason[]): HTMLElement {
  const box = element('div', 'reasons');
  const list = element('ul', '');
  for (const { id, weight } of reasons.filter((reason) => Math.abs(reason.weight) >= 0.05).toSorted((a, b) => b.weight - a.weight)) {
    const line = element('li', weight > 0 ? 'for' : 'against', t(`reason.${topic}.${id}`));
    line.append(element('strong', '', SIGNED.format(weight)));
    list.append(line);
  }
  const sum = sumOf(reasons);
  const result = element('p', `reasons-sum ${sum >= 0 ? 'for' : 'against'}`, t(`reason.${topic}.${sum >= 0 ? 'yes' : 'no'}`));
  result.prepend(icon(sum >= 0 ? 'check' : 'close'));
  box.append(list, result);
  return box;
}
