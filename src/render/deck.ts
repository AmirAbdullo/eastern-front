import { officerOf } from '../../data/officers';
import type { ArmyGroup, CampaignState, CampaignUnit, World } from '../core/campaign/types';
import { t } from '../text';
import { countFront, countUnits, groupName, meanOrg, totalHp } from './campaignText';
import { doingOf, handOf, rackOf, type Card, type CardKind } from './cards';
import { icon, type IconName } from './icons';
import { element, symbolIcon } from './parts';
import { colorOf } from './plans';
import { officerPicture } from './portraits';
import { setTip, type TipContent } from './tooltip';

/** More cards than this in the hand would be a heap. */
const MOST_IN_HAND = 6;

const pictures: Readonly<Record<Exclude<CardKind, 'army'>, IconName>> = { sea: 'ship', air: 'air', loose: 'units' };

/** How wide a small card is at least and at most, in rem, and from where on it also says what the army is made of. */
const [NARROW, WIDE, ROOMY] = [9.4, 16, 14.5];

export interface DeckActions {
  /** Picks what is on a card. With `more`, it joins what is picked already, or leaves it. */
  pick(card: Card, more: boolean): void;
  reorganize(group: string): void;
  split(group: string): void;
  merge(groups: readonly string[]): void;
}

export interface DeckView {
  readonly world: World;
  readonly state: CampaignState;
  readonly player: string | null;
  readonly group: ArmyGroup | null;
  readonly chosen: readonly CampaignUnit[];
}

export interface Deck {
  update(view: DeckView): void;
}

/** A card on the table, and how it follows what happens to its army. */
interface CardNode {
  readonly node: HTMLButtonElement;
  show(card: Card, view: DeckView): void;
}

const titleOf = ({ kind, group }: Card): string => (group ? groupName(group) : t(`card.${kind}`));

function statusOf({ kind, group, units }: Card, state: CampaignState): { text: string; mood: 'fight' | 'move' | 'calm' } {
  const { battles, marching } = doingOf(state, units);
  if (battles > 0) return { text: t(battles === 1 ? 'card.fighting.one' : 'card.fighting.other', { count: battles }), mood: 'fight' };
  if (group?.plan) return { text: t(group.running ? 'card.advancing' : 'card.planned'), mood: group.running ? 'move' : 'calm' };
  if (kind === 'sea') return { text: t('card.sailing'), mood: 'move' };
  if (marching > units.length / 2) return { text: t('card.marching'), mood: 'move' };
  return { text: group && group.front.length > 0 ? t('card.holding', { front: countFront(group.front.length) }) : t('card.waiting'), mood: 'calm' };
}

export function createDeck(host: HTMLElement, actions: DeckActions): Deck {
  const hand = element('div', 'hand');
  const cards = element('div', 'hand-cards');
  const orders = element('div', 'hand-orders');
  const rack = element('div', 'rack');
  hand.append(cards, orders);
  host.append(hand, rack);
  hand.hidden = true;
  let now: DeckView | null = null;

  /** Only whole cards show, as wide as the room allows. */
  function fit(): void {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const { gridTemplateRows, columnGap } = getComputedStyle(rack);
    const gap = parseFloat(columnGap) || 0;
    const columns = Math.ceil(rack.childElementCount / Math.max(gridTemplateRows.split(' ').length, 1));
    const room = rack.clientWidth;
    if (columns === 0 || room === 0) return;
    const seen = Math.min(columns, Math.max(Math.floor((room + gap) / (NARROW * rem + gap)), 1));
    const share = (room - gap * (seen - 1)) / seen;
    // Where more cards follow, no part of the next one may peek in.
    const wide = columns > seen ? share : Math.min(share, WIDE * rem);
    rack.style.setProperty('--wide', `${Math.floor(wide)}px`);
    rack.classList.toggle('roomy', wide >= ROOMY * rem);
  }
  new ResizeObserver(fit).observe(rack);

  const levelOf = (share: number): string => (share > 0.6 ? 'good' : share > 0.3 ? 'fair' : 'poor');

  function createCard(first: Card, isLarge: boolean): CardNode {
    let card = first;
    const node = element('button', `card for-${first.kind} ${isLarge ? 'large' : 'small'}`) as HTMLButtonElement;
    node.type = 'button';
    node.dataset.action = isLarge ? 'hold-card' : 'pick-card';
    node.dataset.card = first.key;
    const frame = element('span', 'card-picture');
    const { group } = first;
    if (group) {
      node.style.setProperty('--army', colorOf(group));
      frame.append(officerPicture(group.side, group.number), element('b', 'card-number', String(group.number)));
    } else frame.append(icon(pictures[first.kind as Exclude<CardKind, 'army'>]));
    const [title, officer, count, status, kinds] = ['card-title', 'card-officer', 'card-count', 'card-status', 'card-kinds'].map((name) => element('span', name));
    title!.textContent = titleOf(first);
    if (group) officer!.textContent = t('card.officer', { name: officerOf(group.side, group.number).name });
    const bars = element('span', 'card-bars');
    const [strength, org] = ['strength', 'org'].map((name) => element('i', `card-bar ${name}`));
    const [strengthText, orgText] = ['', ''].map(() => element('b', ''));
    if (isLarge) bars.append(icon('strength'), strength!, strengthText!, icon('organization'), org!, orgText!);
    else bars.append(strength!, org!);
    const words = element('span', 'card-words');
    words.append(title!, ...(isLarge && group ? [officer!] : []), count!, ...(isLarge ? [status!] : []), kinds!, bars);
    node.append(frame, words);
    node.addEventListener('click', ({ shiftKey, ctrlKey, metaKey }) => actions.pick(card, shiftKey || ctrlKey || metaKey));
    setTip(node, () => (now ? tipOf(card, now, isLarge) : null), `card-${first.key}`);

    let shown = '';
    return {
      node,
      show(next, view) {
        card = next;
        const { units, all } = next;
        const { unitTypes } = view.world.rules.battle;
        const health = units.length > 0 ? totalHp(units) / units.reduce((sum, { type }) => sum + unitTypes[type]!.hp, 0) : 0;
        const order = units.length > 0 ? meanOrg(units) / 100 : 0;
        const { text, mood } = statusOf(next, view.state);
        const number = units.length === all ? countUnits(all) : t('card.some', { units: units.length, all });
        const byType = Object.keys(unitTypes).map((type) => [type, units.filter((unit) => unit.type === type).length] as const).filter(([, many]) => many > 0);
        const percent = (share: number): string => `${Math.round(share * 100)}%`;
        const key = [number, percent(health), percent(order), text, byType.join()].join('|');
        if (key === shown) return;
        shown = key;
        count!.textContent = isLarge ? number : String(units.length);
        status!.textContent = text;
        node.dataset.mood = mood;
        for (const [bar, share] of [[strength!, health], [org!, order]] as const) {
          bar.style.setProperty('--share', String(share));
          bar.dataset.level = levelOf(share);
        }
        [strengthText!.textContent, orgText!.textContent] = [percent(health), percent(order)];
        kinds!.replaceChildren(...byType.map(([type, many]) => {
          const one = element('span', '');
          one.append(symbolIcon(type), String(many));
          return one;
        }));
        node.setAttribute('aria-label', t('card.about', {
          title: titleOf(next), units: number, strength: percent(health), org: percent(order), status: text,
        }));
      },
    };
  }

  function tipOf(card: Card, { state, world }: DeckView, isLarge: boolean): TipContent {
    const { unitTypes } = world.rules.battle;
    const { group, units, kind } = card;
    return {
      title: titleOf(card), ...(group ? {} : { icon: pictures[kind as Exclude<CardKind, 'army'>] }),
      text: t(isLarge ? 'card.tip.large' : 'card.tip'),
      facts: [
        ...(group ? [[t('card.led'), officerOf(group.side, group.number).name] as const] : []),
        ...Object.keys(unitTypes).flatMap((type) => {
          const many = units.filter((unit) => unit.type === type).length;
          return many > 0 ? [[t(`unit.${type}`), String(many)] as const] : [];
        }),
        [t('gauge.organization'), `${units.length > 0 ? meanOrg(units) : 0}%`],
        [t('card.status'), statusOf(card, state).text],
      ],
    };
  }

  /** Puts the right cards into a row, and keeps those that were there. */
  function deal(row: HTMLElement, known: Map<string, CardNode>, list: readonly Card[], isLarge: boolean, view: DeckView): void {
    const active = row.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.card : undefined;
    const keys = new Set(list.map(({ key }) => key));
    for (const [key, { node }] of known) {
      if (keys.has(key)) continue;
      node.remove();
      known.delete(key);
    }
    list.forEach((card, i) => {
      let one = known.get(card.key);
      if (!one) known.set(card.key, (one = createCard(card, isLarge)));
      one.show(card, view);
      if (row.children[i] !== one.node) row.insertBefore(one.node, row.children[i] ?? null);
    });
    if (active !== undefined && !row.contains(document.activeElement)) (known.get(active)?.node ?? row.querySelector<HTMLElement>('.card'))?.focus({ preventScroll: true });
  }

  function orderButton(id: 'reorganize' | 'split' | 'merge', click: () => void): HTMLButtonElement {
    const button = element('button', '') as HTMLButtonElement;
    button.type = 'button';
    button.dataset.action = `${id}-army`;
    button.dataset.tip = `card.${id}`;
    button.append(icon(id), element('span', '', t(`card.${id}`)));
    button.addEventListener('click', click);
    return button;
  }
  let armies: readonly string[] = [];
  const reorganize = orderButton('reorganize', () => armies[0] !== undefined && actions.reorganize(armies[0]));
  const split = orderButton('split', () => armies[0] !== undefined && actions.split(armies[0]));
  const merge = orderButton('merge', () => actions.merge(armies));
  orders.append(reorganize, split, merge);

  const [held, racked] = [new Map<string, CardNode>(), new Map<string, CardNode>()];
  /** The state that the rack shows. What is picked changes more often than the armies do. */
  let rackState: CampaignState | null = null;

  return {
    update(view) {
      now = view;
      const { world, state, player, group, chosen } = view;
      const active = hand.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
      if (rackState !== state) {
        rackState = state;
        const before = rack.childElementCount;
        deal(rack, racked, player === null ? [] : rackOf(state, world, player), false, view);
        if (rack.childElementCount !== before) fit();
      }
      const picked = handOf(state, world, group, chosen);
      // The biggest one lies on top, at the right end, where all of it shows.
      const shown = picked.slice(0, MOST_IN_HAND).toReversed();
      hand.hidden = shown.length === 0;
      hand.style.setProperty('--cards', String(shown.length));
      deal(cards, held, shown, true, view);
      armies = picked.flatMap((card) => (card.group ? [card.group.id] : []));
      const [first] = picked;
      reorganize.hidden = split.hidden = armies.length !== 1;
      // Below two units there is nothing to cut.
      split.disabled = (first?.all ?? 0) < 2;
      merge.hidden = armies.length < 2;
      // No orders while a battle is fought by hand, or after the end
      orders.hidden = armies.length === 0 || state.hexBattle !== null || state.winner !== null;
      // What had the keyboard may be gone now.
      if (active && active.closest('[hidden]')) {
        const next = hand.hidden ? (racked.get(active.dataset.card ?? '')?.node ?? rack.querySelector<HTMLElement>('.card')) : orders.hidden || split.hidden ? cards.querySelector<HTMLElement>('.card') : split;
        next?.focus({ preventScroll: true });
      }
      const lit = new Set(picked.map(({ key }) => key));
      for (const [key, { node }] of racked) node.setAttribute('aria-pressed', String(lit.has(key)));
    },
  };
}
