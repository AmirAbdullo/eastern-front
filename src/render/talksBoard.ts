import { dealsFor, mayAskFrom, offerId, tradeBetween } from '../core/campaign/deals';
import { doctrineOf, pledgeOf } from '../core/campaign/doctrine';
import { heldBy, sumOf } from '../core/campaign/prisoners';
import type { CampaignState, Deal, World } from '../core/campaign/types';
import { areEnemies, areFriends, dayOf, isThere, pairOf } from '../core/campaign/world';
import { t } from '../text';
import { countMen, dealTitle, isGift, listOf, reasonList, regionsOf, termsOf } from './dealText';
import { closeFromOutside } from './dialogs';
import { fill, flagged } from './flags';
import { named } from './named';
import { element, flaggedLine, part } from './parts';
import { shortDate } from './campaignText';

export interface TalksBoard {
  open(other: string): void;
  update(world: World, state: CampaignState, player: string): void;
}

/** The dialog in which the player talks to another country: what could be agreed on, and what the others would think of it. */
export function createTalksBoard(dialog: HTMLDialogElement, offer: (to: string, deal: Deal) => void): TalksBoard {
  const title = part(dialog, 'label');
  const summary = part(dialog, 'summary');
  const body = part(dialog, 'deals');
  let other: string | null = null;
  let latest: [World, CampaignState, string] | null = null;
  let shown = '';
  part(dialog, 'close').addEventListener('click', () => dialog.close());
  closeFromOutside(dialog);

  function card(state: CampaignState, world: World, player: string, to: string, { deal, own, theirs }: ReturnType<typeof dealsFor>[number], index: number): HTMLElement {
    const node = element('article', 'deal');
    const words = element('div', 'deal-words');
    const { gains, costs } = termsOf(world, deal, true, to, regionsOf(state, world, player, to, deal));
    const terms = element('ul', 'terms');
    terms.append(...gains.map((line) => flaggedLine('li', 'gain', line, 15)), ...costs.map((line) => flaggedLine('li', 'cost', line, 15)));
    words.append(element('h3', '', dealTitle(deal)), terms);
    // A present is not meant to pay off.
    if (sumOf(own) < 0 && !isGift(deal)) words.append(element('p', 'stats', t('talks.poor')));
    const id = offerId(player, to, deal);
    const waiting = state.offers.find((one) => one.id === id);
    const button = element('button', 'main-button', t(waiting ? 'talks.waiting' : 'talks.offer')) as HTMLButtonElement;
    button.type = 'button';
    button.dataset.action = 'make-offer';
    button.dataset.index = String(index);
    button.disabled = waiting !== undefined;
    if (waiting) button.title = t('talks.until', { date: shortDate(dayOf(world, waiting.until)) });
    words.append(button);
    const thoughts = element('div', 'deal-thoughts');
    thoughts.append(flaggedLine('h4', 'kicker', t('talks.thoughts', { side: named(to) }), 13), reasonList('reason.deal', theirs));
    node.append(words, thoughts);
    return node;
  }

  function update(world: World, state: CampaignState, player: string): void {
    latest = [world, state, player];
    if (!dialog.open || other === null) return;
    if (!isThere(state, world, other) || other === player) {
      dialog.close();
      return;
    }
    const to = other;
    fill(title, flagged(t('talks.title', { side: named(to) }), 24));
    const until = state.truces[pairOf(player, to)];
    const trade = tradeBetween(state, player, to);
    const [get, give] = trade ? (trade.a === player ? [trade.get, trade.give] : [trade.give, trade.get]) : [{}, {}];
    const relation = areEnemies(state, player, to) ? (until === undefined ? 'war' : 'truce') : areFriends(state, player, to) ? 'friend' : 'neutral';
    summary.textContent = t(`country.${relation}`);
    const [ours, theirs] = [heldBy(state, player, to), heldBy(state, to, player)];
    const options = dealsFor(state, world, player, to);
    const nodes = [
      ...(ours + theirs > 0 ? [element('p', 'prisoners-line', [
        ...(theirs > 0 ? [t('talks.lost', { men: countMen(theirs) })] : []), ...(ours > 0 ? [t('talks.held', { men: countMen(ours) })] : []),
      ].join(' '))] : []),
      ...(relation === 'truce' ? [element('p', 'note', t('talks.truce', { date: shortDate(dayOf(world, until!)) }))] : []),
      ...(trade ? [element('p', 'note', t('talks.trade', {
        date: shortDate(dayOf(world, trade.until)), get: listOf(get) || t('talks.trade.gift'), give: listOf(give) || t('talks.trade.gift'),
      }))] : []),
      ...state.pledges.filter(({ by, to: whom }) => (by === player && whom === to) || (by === to && whom === player)).map(({ by, what, until: end }) =>
        flaggedLine('p', 'note', t(`talks.promise.${what}.${by === player ? 'ours' : 'theirs'}`, { side: named(to), date: shortDate(dayOf(world, end)) }), 14)),
      ...(areEnemies(state, player, to) ? [] : doctrineOf(world, player)?.asks ?? []).flatMap((what) => {
        const again = mayAskFrom(state, world, player, to, what);
        // While it is being kept, the promise says enough.
        return again > state.tick && !pledgeOf(state, to, player, what)
          ? [flaggedLine('p', 'note', t('talks.askAgain', { side: named(to), deal: t(`talks.asked.${what}`), date: shortDate(dayOf(world, again)) }), 14)] : [];
      }),
      ...options.map((option, i) => card(state, world, player, to, option, i)),
      ...(options.length === 0 ? [element('p', 'note', t('talks.nothing'))] : []),
    ];
    // Only what looks different, so that a button does not go away under the mouse.
    const now = nodes.map((node) => node.outerHTML).join('');
    if (now === shown) return;
    shown = now;
    const focused = dialog.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.index : undefined;
    body.replaceChildren(...nodes);
    if (focused !== undefined) (body.querySelector<HTMLElement>(`[data-index="${focused}"]:not(:disabled)`) ?? part(dialog, 'close')).focus();
  }

  body.addEventListener('click', ({ target }) => {
    const button = target instanceof Element ? target.closest<HTMLElement>('[data-action=make-offer]') : null;
    if (!button || !latest || other === null) return;
    const [world, state, player] = latest;
    const option = dealsFor(state, world, player, other)[Number(button.dataset.index)];
    if (option) offer(other, option.deal);
  });

  return {
    open(side) {
      other = side;
      shown = '';
      if (!dialog.open) dialog.showModal();
      if (latest) update(...latest);
      body.scrollTop = 0;
    },
    update,
  };
}
