import { t } from '../text';
import type { News, NewsKind } from './campaignPanel';
import { icon, type IconName } from './icons';
import { element, flaggedLine } from './parts';

/** The picture of each kind of news, here and in the list of dispatches. */
export const newsIcons: Readonly<Record<NewsKind, IconName>> = {
  war: 'war', peace: 'peace', battle: 'battle', battleWon: 'battleWon', battleLost: 'battleLost', regionTaken: 'regionTaken',
  regionLost: 'regionLost', region: 'flag', advance: 'moves', retreat: 'retreat', focus: 'focus', unit: 'training', faction: 'faction', capitulation: 'whiteFlag',
  supply: 'supply', factory: 'factory', aid: 'aid', plan: 'check', info: 'info',
};

/** How long one stays, in milliseconds. */
const STAY_MS = 5500;
const MOST = 4;
const LEAVE_MS = 180;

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
  let paused = false;
  let last = 0;
  let timer = 0;

  function drop(node: HTMLElement): void {
    const index = shown.findIndex((toast) => toast.node === node);
    if (index < 0) return;
    shown.splice(index, 1);
    node.classList.add('leaving');
    setTimeout(() => node.remove(), LEAVE_MS);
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
    host.append(node);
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
      for (const one of news.slice(-MOST)) add(one);
      while (shown.length > MOST) drop(shown[0]!.node);
      last = performance.now();
      timer ||= window.setTimeout(run, 200);
    },
    clear() {
      for (const { node } of shown.splice(0)) node.remove();
    },
  };
}
