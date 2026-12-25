import { t } from '../text';
import { element } from './parts';

/** One card of advice. */
export interface Advice {
  readonly title: string;
  readonly text: string;
  /** Where it stands in the tutorial. Without it, the card is a hint. */
  readonly step?: { readonly at: number; readonly count: number };
  /** What it is about, as a selector. */
  readonly show?: string;
  /** Its buttons. The first one is the main one, when `main` says so. */
  readonly answers: readonly { readonly id: string; readonly text: string; readonly main?: boolean }[];
}

export interface Coach {
  /** Shows a card, or takes it away. The same card again changes nothing. */
  show(advice: Advice | null): void;
  /** Moves it to another place in the page: into a dialog that is open, because nothing outside of that can be used. */
  sit(host: HTMLElement, screen: string): void;
  /** Where the card is on the page, or null while there is none. */
  place(): DOMRect | null;
  /** Buttons come and go while time runs, so the ring has to look for its own again. */
  follow(): void;
}

/**
 * The card that teaches: a slip of paper on top of the map. It never takes the focus or covers a question; a screen
 * reader hears it when it changes.
 */
export function createCoach(answer: (id: string) => void): Coach {
  const card = element('aside', 'coach');
  card.id = 'coach';
  card.hidden = true;
  card.setAttribute('aria-label', t('coach.label'));
  const words = element('div', 'coach-words');
  words.setAttribute('role', 'status');
  const buttons = element('div', 'coach-answers');
  card.append(words, buttons);
  document.body.append(card);

  let now: Advice | null = null;
  let ringed: Element | null = null;

  function ring(): void {
    const found = now?.show ? [...document.querySelectorAll<HTMLElement>(now.show)].find((node) => node.offsetParent !== null) ?? null : null;
    if (found === ringed) return;
    ringed?.classList.remove('coached');
    found?.classList.add('coached');
    ringed = found;
  }

  return {
    show(advice) {
      if (advice?.title === now?.title && advice?.text === now?.text) return;
      now = advice;
      ring();
      card.hidden = advice === null;
      if (!advice) return;
      const { title, text, step, answers } = advice;
      const kicker = element('p', 'kicker', step ? t('coach.step', { step: step.at, count: step.count }) : t('coach.hint'));
      const parts: HTMLElement[] = [kicker, element('h2', '', title), element('p', 'coach-text', text)];
      if (step) {
        const bar = element('div', 'coach-progress');
        bar.setAttribute('aria-hidden', 'true');
        bar.append(...Array.from({ length: step.count }, (_, i) => element('i', i < step.at ? 'done' : '')));
        parts.push(bar);
      }
      words.replaceChildren(...parts);
      buttons.replaceChildren(...answers.map(({ id, text: label, main }) => {
        const button = element('button', main ? 'main-button' : 'plain-button', label) as HTMLButtonElement;
        button.type = 'button';
        button.dataset.action = `coach-${id}`;
        button.addEventListener('click', () => answer(id));
        return button;
      }));
      // Starts the entrance again.
      card.classList.remove('arrives');
      void card.offsetWidth;
      card.classList.add('arrives');
    },
    sit(host, screen) {
      card.dataset.screen = screen;
      if (card.parentElement !== host) host.prepend(card);
    },
    place: () => (card.hidden ? null : card.getBoundingClientRect()),
    follow: ring,
  };
}
