import { armyHp } from '../../core/battle';
import type { BattleState, Ruleset } from '../../core/types';
import { sideLook } from '../../../data/look';
import { t } from '../../text';
import { flagIcons } from '../flags';
import { element, fullName, symbolIcon } from '../parts';
import { equipmentRow } from '../pictures';
import { medalPicture } from './medalArt';
import { medalsFor, type Medal } from './medals';
import { sound } from './noise';
import { reportOf, type ArmyReport, type Tally } from './tally';

/* The report after a battle: a typed sheet of paper on the table, with what it cost, who did best, and what it means. */

export interface SummaryView {
  readonly state: BattleState;
  readonly tally: Tally;
  readonly player: string;
  readonly place: string;
  readonly date: string;
  /** What the battle was for in the campaign. Null for the practice battle. */
  readonly stakes: { readonly region: string; readonly attacks: boolean } | null;
  readonly still: boolean;
  /** Numbers count up and medals come one by one. Not when the report is only opened again. */
  readonly fresh: boolean;
}

export interface SummaryActions {
  /** Back to the campaign, or null for the practice battle. */
  leave: (() => void) | null;
  /** The buttons to play the practice battle again. */
  again(): HTMLElement[];
  look(): void;
}

export interface Summary {
  readonly open: boolean;
  show(view: SummaryView, actions: SummaryActions): void;
  close(): void;
}

const COUNT_MS = 900;
const MEDAL_MS = 260;

export function createSummary(screen: HTMLElement, ruleset: Ruleset): Summary {
  const dialog = document.createElement('dialog');
  dialog.className = 'after-action';
  dialog.setAttribute('aria-labelledby', 'after-title');
  screen.append(dialog);
  let open = false;
  let timers: number[] = [];
  let onEscape = (): void => {};
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    onEscape();
  });
  /** An open dialog blocks the whole page, even when its screen is closed. */
  const settle = (): void => {
    if (!open || screen.hidden) {
      if (dialog.open) dialog.close();
    } else if (!dialog.open) dialog.showModal();
  };
  dialog.addEventListener('close', settle);
  // After the screens have changed over
  addEventListener('hashchange', () => setTimeout(settle));

  /** Numbers that run up to where they belong, all at the same time */
  function countUp(numbers: readonly { node: HTMLElement; to: number; text: (now: number) => string }[]): void {
    const start = performance.now();
    const step = (now: number): void => {
      const part = Math.min((now - start) / COUNT_MS, 1);
      for (const { node, to, text } of numbers) node.textContent = text(Math.round(to * (1 - (1 - part) ** 3)));
      if (part < 1 && open) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function armyBlock(army: ArmyReport, numbers: { node: HTMLElement; to: number; text: (now: number) => string }[]): HTMLElement {
    const block = element('section', 'after-army');
    block.style.setProperty('--side', sideLook[army.side]!.color);
    const head = element('h3', '');
    head.append(...flagIcons(army.side, 26), element('span', '', t(`side.${army.side}`)));
    const bar = element('div', 'after-bar');
    const lost = element('i', '');
    lost.style.setProperty('--lost', String(army.hpBefore > 0 ? army.hpLost / army.hpBefore : 0));
    bar.append(lost);
    const hp = element('p', 'after-hp', t('after.hpLost', { lost: army.hpLost, total: army.hpBefore }));
    numbers.push({ node: hp, to: army.hpLost, text: (now) => t('after.hpLost', { lost: now, total: army.hpBefore }) });
    const row = element('ul', 'after-units');
    row.setAttribute('aria-hidden', 'true');
    for (const { type, count, lost: gone } of army.types) {
      for (let i = 0; i < count; i++) {
        const item = element('li', i >= count - gone ? 'gone' : '');
        item.append(symbolIcon(type));
        row.append(item);
      }
    }
    const units = element('p', 'after-lost', t(army.units === 1 ? 'after.unitsLost.one' : 'after.unitsLost.other', { lost: army.unitsLost, count: army.units }));
    block.append(head, bar, hp, row, units);
    return block;
  }

  const why = (medal: Medal, vars: Readonly<Record<string, number>>): string => t(`medal.${medal}.why`, vars);

  function fill({ state, tally, player, place, date, stakes, still, fresh }: SummaryView, actions: SummaryActions): void {
    const report = reportOf(tally, state, player);
    const [own, enemy] = report.armies;
    const medals = medalsFor(report, tally, state, ruleset, player);
    const moving = fresh && !still;
    const numbers: { node: HTMLElement; to: number; text: (now: number) => string }[] = [];

    const sheet = element('div', 'after-sheet');
    const head = element('header', 'after-head');
    const title = element('h2', '', place);
    title.id = 'after-title';
    title.tabIndex = -1;
    title.autofocus = true;
    const stamp = element('strong', `after-stamp ${report.won ? 'won' : 'lost'}`, t(report.won ? 'after.won' : 'after.lost'));
    head.append(element('p', 'after-label', [t('after.label'), date].filter(Boolean).join(' · ')), title, stamp);

    const how = element('p', 'after-how', t(`victory.${state.victory!.by}`, { side: t(`side.${state.victory!.side}`) }));
    const armies = element('div', 'after-armies');
    armies.append(armyBlock(own, numbers), armyBlock(enemy, numbers));

    const facts = element('dl', 'after-facts');
    const flags = state.objectives.filter(({ owner }) => owner === player).length;
    for (const [name, value] of [
      ['after.turns', report.turns], ['after.kills', enemy.unitsLost], ['after.flags', t('after.flagsOf', { count: flags, total: state.objectives.length })],
    ] as const) {
      const pair = element('div', '');
      const shown = element('dd', '', String(value));
      if (typeof value === 'number') numbers.push({ node: shown, to: value, text: String });
      pair.append(element('dt', '', t(name)), shown);
      facts.append(pair);
    }

    const best = element('section', 'after-best');
    best.append(element('h3', '', t('after.best')));
    if (report.best) {
      const { dealt, kills } = report.best;
      const words = element('div', '');
      words.append(element('strong', '', fullName(report.best)), element('p', '', t(kills > 0 ? 'after.bestKills' : 'after.bestDeed', { dealt, kills })));
      best.append(equipmentRow([report.best], 104, true), words);
    } else best.append(element('p', '', t('after.noBest')));

    const awards = element('section', 'after-medals');
    awards.append(element('h3', '', t('after.medals')));
    if (medals.length === 0) awards.append(element('p', '', t('after.noMedals')));
    else {
      const list = element('ul', '');
      const tanks = Object.entries(tally.kills).filter(([id]) => tally.start.find((unit) => unit.id === id)?.side === player)
        .flatMap(([, ids]) => ids).filter((id) => tally.start.find((unit) => unit.id === id)?.type === 'tank').length;
      medals.forEach((medal, i) => {
        const item = element('li', '');
        const words = element('div', '');
        words.append(element('strong', '', t(`medal.${medal}`)), element('p', '', why(medal, { turns: report.turns, tanks, kills: report.best?.kills ?? 0 })));
        item.append(medalPicture(medal), words);
        if (moving) {
          item.classList.add('waits');
          timers.push(window.setTimeout(() => {
            item.classList.remove('waits');
            sound('medal');
          }, COUNT_MS * 0.8 + i * MEDAL_MS));
        }
        list.append(item);
      });
      awards.append(list);
    }

    const fate = stakes
      ? t(report.won ? (stakes.attacks ? 'after.taken' : 'after.held') : stakes.attacks ? 'after.failed' : 'after.lostRegion', { region: stakes.region })
      : t(report.won ? 'after.practiceWon' : 'after.practiceLost');

    const buttons = element('div', 'after-buttons');
    if (actions.leave) {
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'main-button';
      back.dataset.action = 'leave-match';
      back.textContent = t('victory.back');
      back.addEventListener('click', actions.leave);
      buttons.append(back);
    } else buttons.append(element('span', 'after-again', t('victory.again')), ...actions.again());
    const look = document.createElement('button');
    look.type = 'button';
    look.className = 'after-look';
    look.dataset.action = 'look-at-map';
    look.textContent = t('after.look');
    look.addEventListener('click', actions.look);
    buttons.append(look);

    const lower = element('div', 'after-lower');
    lower.append(best, awards);
    sheet.append(head, how, armies, facts, lower, element('p', 'after-fate', fate), buttons);
    dialog.replaceChildren(sheet);
    dialog.classList.toggle('moving', moving);
    if (moving) countUp(numbers);
  }

  return {
    get open() { return open; },
    show(view, actions) {
      timers.forEach(clearTimeout);
      timers = [];
      open = true;
      onEscape = actions.look;
      fill(view, actions);
      settle();
      dialog.scrollTop = 0;
      dialog.querySelector<HTMLElement>('h2')!.focus();
    },
    close() {
      timers.forEach(clearTimeout);
      timers = [];
      open = false;
      settle();
    },
  };
}

/** Units and HP of a side, for the opening. */
export const strengthOf = (state: BattleState, side: string): { units: number; hp: number } =>
  ({ units: state.units.filter((unit) => unit.side === side).length, hp: armyHp(state.units, side) });
