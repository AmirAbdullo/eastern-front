import { kindOf, TRADE_DAYS, TRUCE_DAYS } from '../core/campaign/deals';
import { partiesOf, settlement } from '../core/campaign/peace';
import { sumOf } from '../core/campaign/prisoners';
import type { Amounts, CampaignState, Deal, Reason, World } from '../core/campaign/types';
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

/** What kind of a deal it is. */
export const dealTitle = (deal: Deal): string => t(isGift(deal) ? 'deal.gift' : `deal.${kindOf(deal)}`);

const amounts = (goods: Amounts): string => new Intl.ListFormat('en-GB').format(Object.entries(goods).map(([kind, count]) => `${count} ${t(`line.${kind}`).toLowerCase()}`));

/** Goods for nothing, to win a friend. */
export const isGift = (deal: Deal): boolean => deal.type === 'trade' && Object.keys(deal.get).length === 0;

export const listOf = (goods: Amounts): string => Object.entries(goods).map(([kind, count]) => t('deal.trade.load', { count, resource: t(`resource.${kind}`) })).join(', ');

/** What a deal means for one of the two: what they get, and what it costs them. */
export function termsOf({ rules: { requests } }: World, deal: Deal, isFrom: boolean, other: string, regions?: Regions): { gains: string[]; costs: string[] } {
  const terms = { gains: [] as string[], costs: [] as string[] };
  switch (deal.type) {
    case 'exchange': {
      const [home, away] = isFrom ? [deal.get, deal.give] : [deal.give, deal.get];
      if (home > 0) terms.gains.push(t('deal.exchange.home', { men: countMen(home) }));
      if (away > 0) terms.costs.push(t('deal.exchange.away', { men: countMen(away), side: named(other) }));
      break;
    }
    case 'trade': {
      const [home, away] = isFrom ? [deal.get, deal.give] : [deal.give, deal.get];
      if (Object.keys(home).length > 0) terms.gains.push(t('deal.trade.in', { goods: listOf(home), days: TRADE_DAYS }));
      terms.gains.push(t('deal.trade.trust'));
      if (Object.keys(away).length > 0) terms.costs.push(t('deal.trade.out', { goods: listOf(away), days: TRADE_DAYS }));
      break;
    }
    case 'armistice': {
      terms.gains.push(t('deal.armistice.quiet', { days: TRUCE_DAYS }));
      if (deal.men > 0) (isFrom ? terms.costs : terms.gains).push(t(isFrom ? 'deal.exchange.away' : 'deal.exchange.home', { men: countMen(deal.men) }));
      break;
    }
    case 'peace': {
      terms.gains.push(t('deal.peace.over', { side: named(other) }));
      if (regions && regions.gains.length > 0) terms.gains.push(t(`deal.peace.gains.${deal.terms}`, { regions: someOf(regions.gains) }));
      if (regions && regions.losses.length > 0) terms.costs.push(t(`deal.peace.losses.${deal.terms}`, { regions: someOf(regions.losses) }));
      terms.gains.push(t('deal.peace.home'));
      break;
    }
    case 'request': {
      const { days, aid, landing, kept, broken } = requests;
      const vars = { days: days[deal.what], goods: amounts(aid), percent: Math.round(landing * 100), side: named(other), kept, broken };
      if (isFrom) terms.gains.push(t(`deal.request-${deal.what}.get`, vars));
      else {
        (deal.what === 'aid' ? terms.costs : terms.gains).push(t(`deal.request-${deal.what}.give`, vars));
        terms.gains.push(t('deal.request.kept', vars));
        if (deal.what === 'front') terms.costs.push(t('deal.request.broken', vars));
      }
    }
  }
  return terms;
}

/** Land that a peace is about, for one of the two: what it gets or may keep, and what it gives up. */
export interface Regions {
  readonly gains: readonly string[];
  readonly losses: readonly string[];
}

export function regionsOf(state: CampaignState, world: World, side: string, other: string, deal: Deal): Regions | undefined {
  if (deal.type !== 'peace') return undefined;
  const ours = new Set(partiesOf(state, world, side, other));
  const after = settlement(state, world, side, other, deal.terms);
  const [gains, losses] = [[] as string[], [] as string[]];
  for (const region in after) (ours.has(after[region]!) ? gains : losses).push(region);
  const worth = (region: string) => state.factories[region] ?? 0;
  const sorted = (list: string[]) => list.toSorted((a, b) => worth(b) - worth(a));
  return { gains: sorted(gains), losses: sorted(losses) };
}

const FEW = 6;

/** The most important ones by name, and how many more there are. */
function someOf(regions: readonly string[]): string {
  const names = regions.slice(0, FEW).map((id) => t(`region.${id}`));
  return regions.length > FEW ? t('deal.peace.more', { regions: names.join(', '), count: regions.length - FEW }) : names.join(', ');
}

/** Reasons for something above those against it, with how much each one weighs, and what comes out of it. */
export function reasonList(topic: 'reason.pocket' | 'reason.deal' | 'reason.offer' | 'coup' | 'camp', reasons: readonly Reason[]): HTMLElement {
  const box = element('div', 'reasons');
  const list = element('ul', '');
  for (const { id, weight } of reasons.filter((reason) => Math.abs(reason.weight) >= 0.05).toSorted((a, b) => b.weight - a.weight)) {
    const line = element('li', weight > 0 ? 'for' : 'against', t(`${topic}.${id}`));
    line.append(element('strong', '', SIGNED.format(weight)));
    list.append(line);
  }
  const sum = sumOf(reasons);
  const result = element('p', `reasons-sum ${sum >= 0 ? 'for' : 'against'}`, t(`${topic}.${sum >= 0 ? 'yes' : 'no'}`));
  result.prepend(icon(sum >= 0 ? 'check' : 'close'));
  box.append(list, result);
  return box;
}
