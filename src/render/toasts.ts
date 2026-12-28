import { t } from '../text';
import type { News, NewsKind } from './campaignPanel';
import { icon, type IconName } from './icons';
import { element, flaggedLine } from './parts';

/** The picture of each kind of news, here and in the list of dispatches. */
export const newsIcons: Readonly<Record<NewsKind, IconName>> = {
  war: 'war', peace: 'peace', battle: 'battle', battleWon: 'battleWon', battleLost: 'battleLost', regionTaken: 'regionTaken',
  regionLost: 'regionLost', region: 'flag', advance: 'moves', retreat: 'retreat', focus: 'focus', unit: 'training', faction: 'faction', capitulation: 'whiteFlag', prisoners: 'whiteFlag', talks: 'peace',
  decision: 'flag', supply: 'supply', factory: 'factory', aid: 'aid', plan: 'check', regime: 'government', info: 'info',
};

/** How long one stays, in milliseconds: the more others wait, the shorter. */
const STAY_MS = 5500;
const HURRY: readonly (readonly [waiting: number, stay: number])[] = [[7, 2000], [3, 3200], [1, 4400]];
const MOST = 3;
/** More than this never wait. The dispatches have all of them. */
const MOST_WAITING = 12;
const LEAVE_MS = 180;
/** What goes to the front of the queue. */
const URGENT: ReadonlySet<NewsKind> = new Set(['war', 'regime', 'capitulation', 'regionLost', 'battleLost']);

/** How long a slip may stay while so many others wait. */
export const stayFor = (waiting: number): number => HURRY.find(([many]) => waiting >= many)?.[1] ?? STAY_MS;

/** The queue with some more news in it: the urgent before the others, and each kind in the order it came. */
export function lineUpNews(waiting: readonly News[], more: readonly News[]): News[] {
  const all = [...waiting, ...more];
  const isUrgent = ({ kind }: News): boolean => URGENT.has(kind);
  const [urgent, others] = [all.filter(isUrgent), all.filter((one) => !isUrgent(one))];
  // The oldest give way, and the urgent only when there is nobody else.
  const room = Math.max(MOST_WAITING - urgent.length, 0);
  return [...urgent.slice(-MOST_WAITING), ...(room > 0 ? others.slice(-room) : [])];
}

export interface Toasts {
  show(news: readonly News[]): void;
  clear(): void;
}

/**
 * Short news at the top right of the map. The screen already reads the same words out, so these are not a live region,
 * and the list in the panel keeps them.
 */
export function createToasts(host: HTMLElement, go: (province: string) => void): Toasts {
  /** What is on the screen, the oldest first, with the time each has left. */
  const shown: { readonly node: HTMLElement; left: number }[] = [];
  let waiting: readonly News[] = [];
  /** Says below the slips how many more there are. */
  const more = element('p', 'toast-more');
  let paused = false;
  let last = 0;
  let timer = 0;

  function drop(node: HTMLElement): void {
    const index = shown.findIndex((toast) => toast.node === node);
    if (index < 0) return;
    shown.splice(index, 1);
    node.classList.add('leaving');
    setTimeout(() => node.remove(), LEAVE_MS);
    fill();
  }

  /** Lets the next ones in, as far as there is room. */
  function fill(): void {
    while (shown.length < MOST && waiting.length > 0) {
      const [next, ...others] = waiting as [News, ...News[]];
      waiting = others;
      add(next);
    }
    for (const toast of shown) toast.left = Math.min(toast.left, stayFor(waiting.length));
    if (waiting.length > 0) {
      more.textContent = t(waiting.length === 1 ? 'toast.more.one' : 'toast.more.other', { count: waiting.length });
      host.append(more);
    } else more.remove();
  }

  function run(): void {
    timer = 0;
    const now = performance.now();
    if (!paused && !document.hidden) {
      for (const toast of [...shown]) {
        toast.left -= now - last;
        if (toast.left <= 0) drop(toast.node);
      }
    }
    last = now;
    if (shown.length > 0) timer = window.setTimeout(run, 200);
  }

  function add({ text, province, kind }: News): void {
    const node = element('div', `toast ${kind}`);
    const body = flaggedLine(province === null ? 'p' : 'button', 'toast-text', text, 15);
    if (province !== null) {
      (body as HTMLButtonElement).type = 'button';
      body.dataset.action = 'show-toast';
      body.addEventListener('click', () => {
        go(province);
        drop(node);
      });
    }
    const close = element('button', 'toast-close') as HTMLButtonElement;
    close.type = 'button';
    close.dataset.action = 'close-toast';
    close.setAttribute('aria-label', t('toast.close'));
    close.append(icon('close'));
    close.addEventListener('click', () => drop(node));
    const mark = element('span', 'toast-icon');
    mark.append(icon(newsIcons[kind]));
    node.append(mark, body, close);
    host.insertBefore(node, more.isConnected ? more : null);
    shown.push({ node, left: STAY_MS });
  }

  const stop = (): void => void (paused = true);
  const go_on = (): void => void (paused = host.matches(':hover') || host.contains(document.activeElement));
  host.addEventListener('pointerenter', stop);
  host.addEventListener('focusin', stop);
  host.addEventListener('pointerleave', () => (paused = false));
  host.addEventListener('focusout', () => setTimeout(go_on));

  return {
    show(news) {
      waiting = lineUpNews(waiting, news);
      if (shown.length === 0) last = performance.now();
      fill();
      timer ||= window.setTimeout(run, 200);
    },
    clear() {
      waiting = [];
      more.remove();
      for (const { node } of shown.splice(0)) node.remove();
    },
  };
}
