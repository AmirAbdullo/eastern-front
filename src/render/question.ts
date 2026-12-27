import { t } from '../text';
import { icon } from './icons';
import { element, flaggedLine } from './parts';

export interface Answer<T extends string> {
  readonly id: T;
  readonly text: string;
}

export interface Question<T extends string> {
  readonly title: string;
  readonly lines: readonly string[];
  /** What else there is to see before deciding, below the lines. */
  readonly more?: HTMLElement;
  /** The first one is the main one. */
  readonly answers: readonly Answer<T>[];
  /** What Escape and a click next to the box mean. Without it the question has to be answered. */
  readonly dismiss?: T;
  /** The answer that cannot be taken back. */
  readonly grave?: T;
}

/**
 * Shows a question in the screen's <dialog> and waits for the answer. While another screen is open
 * it waits out of sight. When `gone` fires the question is dropped, and never gets an answer.
 */
export function ask<T extends string>(
  dialog: HTMLDialogElement,
  question: Question<T>,
  gone?: AbortSignal,
): Promise<T> {
  return new Promise((resolve) => {
    const done = new AbortController();
    const answer = (id: T): void => {
      done.abort();
      dialog.close();
      resolve(id);
    };
    const title = flaggedLine('h2', '', question.title, 20);
    title.id = `${dialog.id}-title`;
    title.tabIndex = -1;
    // The title, not a button, so that a stray Enter or Space cannot decide anything.
    title.autofocus = true;
    const buttons = element('div', 'answers');
    buttons.append(
      ...question.answers.map(({ id, text }) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.action = `answer-${id}`;
        button.textContent = text;
        if (id === question.answers[0]!.id) button.className = 'main-button';
        if (id === question.grave) button.className = 'grave-button';
        button.addEventListener('click', () => answer(id));
        return button;
      }),
    );
    dialog.setAttribute('aria-labelledby', title.id);
    const head = element('p', 'kicker', t('question.head'));
    head.prepend(icon('report'));
    dialog.replaceChildren(head, title, ...question.lines.map((line) => flaggedLine('p', '', line, 16)),
      ...(question.more ? [question.more] : []), buttons);

    const { dismiss } = question;
    const { signal } = done;
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      if (dismiss !== undefined) answer(dismiss);
    }, { signal });
    const screen = dialog.closest<HTMLElement>('.screen')!;
    const show = (): void => {
      // An open dialog blocks the whole page, even when nobody can see it.
      if (screen.hidden) dialog.close();
      else if (!dialog.open) dialog.showModal();
    };
    // Browsers let a second Escape through, whatever the page says.
    dialog.addEventListener('close', show, { signal });
    addEventListener('hashchange', show, { signal });
    gone?.addEventListener('abort', () => {
      done.abort();
      dialog.close();
    }, { signal });
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog || dismiss === undefined) return;
      const box = dialog.getBoundingClientRect();
      const inside = event.clientX >= box.left && event.clientX <= box.right &&
        event.clientY >= box.top && event.clientY <= box.bottom;
      if (!inside) answer(dismiss);
    }, { signal });
    show();
  });
}
