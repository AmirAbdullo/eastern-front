import { isMet } from '../core/campaign/focus';
import { consequenceOf, decisionsOf, historyOf, isPossible, NO_STORY } from '../core/campaign/story';
import type { CampaignState, Consequence, FocusEffect, World } from '../core/campaign/types';
import { dayOf } from '../core/campaign/world';
import { t } from '../text';
import { longDate, shortDate } from './campaignText';
import { closeFromOutside } from './dialogs';
import { conditionText, effectText, shownCondition, shownEffects } from './focusText';
import { icon } from './icons';
import { element, flaggedLine, part } from './parts';

export interface DecisionBoard {
  /** Shows one of the decisions, or the one that is most pressing. */
  open(id?: string): void;
  update(world: World, state: CampaignState, player: string): void;
}

/** The text of a decision: its title, or something that belongs to it. */
export const decisionText = (world: World, side: string, id: string, ...more: (string | number)[]): string =>
  t(['decision', world.scenario.focuses?.[side]?.tree, id, ...more].join('.'));

/** What a decision does right away, in lines. */
const listOf = (effects: readonly FocusEffect[]): HTMLElement => {
  const list = element('ul', 'terms');
  list.append(...effects.map((effect) => flaggedLine('li', '', effectText(effect), 15)));
  return list;
};

/** Whether something can come of a decision in this campaign. */
const counts = (world: World, what: Consequence | null): what is Consequence => what !== null && shownEffects(world, what.effects).length > 0;

/** The dialog with everything a government has to decide, has decided, and what came of it. */
export function createDecisionBoard(dialog: HTMLDialogElement, decide: (decision: string, option: string) => void): DecisionBoard {
  const list = part(dialog, 'decision-list');
  const about = part(dialog, 'about-decision');
  let looking: string | null = null;
  let latest: [World, CampaignState, string] | null = null;
  let shown = '';
  part(dialog, 'close').addEventListener('click', () => dialog.close());
  closeFromOutside(dialog);

  function entry(world: World, player: string, id: string, isOpen: boolean): HTMLElement {
    const item = element('li', '');
    const button = element('button', `decision-entry${isOpen ? ' due' : ''}`) as HTMLButtonElement;
    button.type = 'button';
    button.dataset.action = 'look-decision';
    button.dataset.decision = id;
    button.setAttribute('aria-pressed', String(id === looking));
    button.append(icon(isOpen ? 'warning' : 'check'), element('span', '', decisionText(world, player, id)));
    item.append(button);
    return item;
  }

  function choice(world: World, state: CampaignState, player: string, id: string, option: string): HTMLElement {
    const def = decisionsOf(world, player)[id]!;
    const chosen = def.options[option]!;
    const node = element('article', 'option');
    const head = element('h4', '', decisionText(world, player, id, option));
    if (option === historyOf(def)) head.append(element('span', 'tag', t('decisions.history')));
    node.append(head, element('p', '', decisionText(world, player, id, option, 'text')));
    const effects = shownEffects(world, chosen.effects ?? []);
    if (effects.length > 0) node.append(element('p', 'kicker', t('decisions.atOnce')), listOf(effects));
    else node.append(element('p', 'stats', t('decisions.nothing')));
    if (chosen.later?.some((one) => counts(world, one))) node.append(element('p', 'stats later', t('decisions.more')));
    const button = element('button', 'main-button', t('decisions.choose')) as HTMLButtonElement;
    button.type = 'button';
    button.dataset.action = 'choose-option';
    button.dataset.option = option;
    button.setAttribute('aria-label', `${t('decisions.choose')}: ${decisionText(world, player, id, option)}`);
    button.disabled = !isPossible(state, world, player, chosen);
    if (button.disabled) {
      const unmet = (chosen.when ?? []).filter((condition) => !isMet(state, world, player, condition));
      node.append(...unmet.map((condition) => flaggedLine('p', 'conditions', t('decisions.not', { condition: conditionText(shownCondition(world, condition), player) }), 13)));
    }
    node.append(button);
    return node;
  }

  function describe(world: World, state: CampaignState, player: string, id: string): HTMLElement[] {
    const def = decisionsOf(world, player)[id]!;
    const story = state.story[player] ?? NO_STORY;
    const open = story.open.find((one) => one.id === id);
    const words = [element('h3', '', decisionText(world, player, id)), element('p', 'situation', decisionText(world, player, id, 'text'))];
    if (open) {
      const options = element('div', 'options');
      options.append(...Object.keys(def.options).map((option) => choice(world, state, player, id, option)));
      return [...words, element('p', 'deadline', t('decisions.until', { date: longDate(dayOf(world, open.until)) })), options];
    }
    const option = story.taken[id]!;
    words.push(element('p', 'taken', t('decisions.takenOn', { option: decisionText(world, player, id, option) })));
    if (def.from < world.scenario.startDate) words.push(element('p', 'stats', t('decisions.before')));
    // Older saves of a campaign without governments may hold some that were only about them.
    const came = story.came.flatMap((one) => {
      const what = one.decision === id ? consequenceOf(world, player, one) : null;
      return counts(world, what) ? [{ ...one, effects: shownEffects(world, what.effects) }] : [];
    });
    if (came.length > 0) {
      words.push(element('p', 'kicker', t('decisions.came')));
      for (const one of came) {
        words.push(element('p', 'came', `${shortDate(one.on)}: ${decisionText(world, player, id, option, one.index)}`), listOf(one.effects));
      }
    }
    if (story.pending.some((one) => one.decision === id && counts(world, consequenceOf(world, player, one)))) words.push(element('p', 'stats', t('decisions.waiting')));
    const fact = element('section', 'true-story');
    fact.append(element('h4', 'kicker', t('decisions.fact')), element('p', '', decisionText(world, player, id, 'fact')));
    return [...words, fact];
  }

  function update(world: World, state: CampaignState, player: string): void {
    latest = [world, state, player];
    if (!dialog.open) return;
    const { open, taken } = state.story[player] ?? NO_STORY;
    const due = open.map(({ id }) => id);
    const past = Object.keys(decisionsOf(world, player)).filter((id) => taken[id] !== undefined).toReversed();
    if (looking === null || ![...due, ...past].includes(looking)) looking = due[0] ?? past[0] ?? null;
    const entries = [
      ...(due.length > 0 ? [element('li', 'kicker', t('decisions.open')), ...due.map((id) => entry(world, player, id, true))] : []),
      ...(past.length > 0 ? [element('li', 'kicker', t('decisions.taken')), ...past.map((id) => entry(world, player, id, false))] : []),
    ];
    const details = looking === null ? [element('p', 'note', t('decisions.none'))] : describe(world, state, player, looking);
    // Only what looks different, so that a button does not go away under the mouse.
    const now = [...entries, ...details].map((node) => node.outerHTML).join('');
    if (now === shown) return;
    shown = now;
    const { decision, option } = dialog.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset : {};
    list.replaceChildren(...entries);
    about.replaceChildren(...details);
    if (decision !== undefined) list.querySelector<HTMLElement>(`[data-decision="${decision}"]`)?.focus();
    // The choice is made, so there is nothing left to press where the focus was.
    if (option !== undefined) (about.querySelector<HTMLElement>(`[data-option="${option}"]:not(:disabled)`) ?? part(dialog, 'close')).focus();
  }

  list.addEventListener('click', ({ target }) => {
    const button = target instanceof Element ? target.closest<HTMLElement>('[data-decision]') : null;
    if (!button || !latest) return;
    looking = button.dataset.decision!;
    update(...latest);
    about.scrollTop = 0;
  });
  about.addEventListener('click', ({ target }) => {
    const button = target instanceof Element ? target.closest<HTMLElement>('[data-option]') : null;
    if (button && looking !== null) decide(looking, button.dataset.option!);
  });

  return {
    open(id) {
      looking = id ?? null;
      shown = '';
      if (!dialog.open) dialog.showModal();
      if (latest) update(...latest);
      about.scrollTop = 0;
    },
    update,
  };
}
