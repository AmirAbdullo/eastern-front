import type { Choice } from './choices';
import { t } from '../text';
import { icon, type IconName } from './icons';
import { element, flaggedLine } from './parts';

/** Most slips that lie open. The rest is a number at the foot of the stack. */
const MOST = 3;
/** Most battles that ask at once. */
const MOST_BATTLES = 2;

const pictures: Readonly<Record<Choice['kind'], IconName>> = {
  decision: 'flag', crisis: 'government', adviser: 'government', offer: 'peace', pocket: 'supply', focus: 'focus', join: 'faction', battle: 'battle', plan: 'arrow', factories: 'idle', units: 'units',
};

export interface Slip {
  readonly title: string;
  readonly text: string;
  /** What its button does. */
  readonly answer: string;
}

export interface Tray {
  update(choices: readonly Choice[]): number;
  /** Nothing has been put away yet. */
  reset(): void;
}

/** The slips of paper with what waits for the player, at the foot of the panel, and the button in the bar that folds them away. */
export function createTray(
  host: HTMLElement, button: HTMLButtonElement, say: (choice: Choice) => Slip, act: (choice: Choice) => void,
): Tray {
  const badge = button.querySelector<HTMLElement>('.badge')!;
  /** Keys of the slips that were put away. */
  let away = new Set<string>();
  /** Keys of all that have asked before. */
  let asked = new Set<string>();
  let folded = false;
  let last: readonly Choice[] = [];

  /** What asks now: not what was put away, and only the biggest battles of those that are left. */
  function openNow(): Choice[] {
    let battles = 0;
    return last.filter(({ key, kind }) => !away.has(key) && (kind !== 'battle' || ++battles <= MOST_BATTLES));
  }

  function draw(): void {
    const open = openNow();
    badge.hidden = open.length === 0;
    badge.textContent = String(open.length);
    button.classList.toggle('lit', open.length > 0);
    button.setAttribute('aria-expanded', String(!folded));
    button.setAttribute('aria-label', t(open.length === 1 ? 'tray.count.one' : 'tray.count.other', { count: open.length }));
    const active = document.activeElement instanceof HTMLElement && host.contains(document.activeElement) ? document.activeElement : null;
    host.hidden = folded || open.length === 0;
    if (host.hidden) {
      if (active) button.focus({ preventScroll: true });
      return;
    }
    const [key, action] = [active?.closest<HTMLElement>('.slip')?.dataset.key, active?.dataset.action];
    const slips = open.slice(0, MOST).map(slipOf);
    const more = open.length - MOST;
    const nodes = [...slips, ...(more > 0 ? [element('p', 'tray-more', t('tray.more', { count: more }))] : [])];
    // Only what has changed, so that nothing moves away under the mouse.
    nodes.forEach((node, i) => {
      const old = host.children[i];
      if (!old) host.append(node);
      else if (!old.isEqualNode(node)) old.replaceWith(node);
    });
    while (host.childElementCount > nodes.length) host.lastElementChild!.remove();
    if (!active || host.contains(document.activeElement)) return;
    const slip = [...host.querySelectorAll<HTMLElement>('.slip')].find((one) => one.dataset.key === key) ?? host.querySelector<HTMLElement>('.slip');
    slip?.querySelector<HTMLElement>(`[data-action=${action}]`)?.focus({ preventScroll: true });
  }

  function slipOf(choice: Choice): HTMLElement {
    const { title, text, answer } = say(choice);
    const node = element('article', `slip for-${choice.kind}`);
    node.dataset.key = choice.key;
    const words = element('div', 'slip-words');
    words.append(flaggedLine('h3', '', title, 15), flaggedLine('p', '', text, 13));
    const yes = element('button', 'slip-answer', answer) as HTMLButtonElement;
    yes.type = 'button';
    yes.dataset.action = 'answer-choice';
    const no = element('button', 'slip-away') as HTMLButtonElement;
    no.type = 'button';
    no.dataset.action = 'put-away';
    no.dataset.tip = 'putAway';
    no.setAttribute('aria-label', t('tray.away'));
    no.append(icon('close'));
    node.append(icon(pictures[choice.kind]), words, yes, no);
    return node;
  }

  // One listener for all of them, because the slips are made anew all the time.
  host.addEventListener('click', ({ target }) => {
    const pressed = target instanceof Element ? target.closest<HTMLElement>('[data-action]') : null;
    const key = pressed?.closest<HTMLElement>('.slip')?.dataset.key;
    const choice = last.find((one) => one.key === key);
    if (!choice) return;
    if (pressed!.dataset.action === 'put-away') {
      away.add(choice.key);
      draw();
    } else act(choice);
  });
  button.addEventListener('click', () => {
    folded = !folded;
    draw();
  });

  return {
    update(choices) {
      last = choices;
      // Whatever is settled may ask again another time. A battle asks once, however often it turns: its key says when it began.
      const keys = new Set(choices.map(({ key }) => key));
      const lasts = (key: string): boolean => keys.has(key) || key.startsWith('battle ');
      [away, asked] = [new Set([...away].filter(lasts)), new Set([...asked].filter(lasts))];
      const fresh = openNow().filter(({ key }) => !asked.has(key));
      for (const { key } of fresh) asked.add(key);
      draw();
      return fresh.length;
    },
    reset() {
      away = new Set();
      asked = new Set();
      last = [];
    },
  };
}
