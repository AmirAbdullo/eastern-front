import { createCoach, type Advice } from '../render/coach';
import { storage } from '../storage';
import { t } from '../text';
import { cardOf, hintNow, hints, lessonNow, lessons, markOf, type Desk } from './lessons';

/* ---------- Whether hints are wanted, and which ones the player has seen ---------- */

const HINTS_KEY = 'eastern-front.hints';
const SEEN_KEY = 'eastern-front.hints-seen';

let wanted = true;
let seen = new Set<string>();
try {
  wanted = storage.getItem(HINTS_KEY) !== 'off';
  seen = new Set((storage.getItem(SEEN_KEY) ?? '').split(',').filter((id) => hints.some((hint) => hint.id === id)));
} catch {
  // Without storage they are on, and start again with every visit.
}

function keep(key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    // Then it holds until the page closes.
  }
}

export const hintsOn = (): boolean => wanted;

/** Whoever turns them on again gets to see all of them again. */
export function switchHints(on: boolean): void {
  wanted = on;
  keep(HINTS_KEY, on ? 'on' : 'off');
  if (on) seen = new Set();
  keep(SEEN_KEY, [...seen].join(','));
  if (!on && hint !== null) hint = null;
}

/* ---------- The class ---------- */

/** What the teacher can do to the game. */
export interface Class {
  pause(): void;
  /** Lets go of whatever is picked. */
  clear(): void;
  /** Moves the map so that a province can be seen next to the card. */
  reveal(province: string, card: DOMRect): void;
  /** The tutorial is over, or the player has had enough. */
  leave(finished: boolean): void;
}

let room: Class | null = null;
/** The lesson that is on, or null while no tutorial runs. */
let at: number | null = null;
let hint: string | null = null;

const coach = createCoach((id) => {
  if (id === 'next' && at !== null) at += 1;
  else if (id === 'done') end(true);
  else if (id === 'leave') end(false);
  else if (id === 'off') switchHints(false);
  hint = null;
  if (last) teach(last);
});
let shown: string | null = null;
let last: Desk | null = null;
/** What the map has been moved for: the province, and what was picked then. */
let revealed: string | null = null;

export function beginLessons(next: Class): void {
  room = next;
  at = 0;
  shown = hint = null;
}

function end(finished: boolean): void {
  at = null;
  const { leave } = room!;
  room = null;
  last = null;
  coach.show(null);
  leave(finished);
}

/** Another campaign opens, so the lessons no longer fit. */
export function stopLessons(): void {
  at = room = last = shown = hint = null;
  coach.show(null);
}

export const inLessons = (): boolean => at !== null;

/** The province the lesson is about, for the map to mark. */
export function regionToMark(): string | null {
  return at === null || last === null ? null : markOf(last, at);
}

function lessonCard(index: number, card: string): Advice {
  const away = card !== lessons[index]!.id;
  const { show, read } = away ? { show: '[data-action=open-battle]', read: false } : lessons[index]!;
  const over = index === lessons.length - 1;
  const leave = { id: 'leave', text: t('coach.leave') };
  return {
    title: t(`lesson.${card}`), text: t(`lesson.${card}.text`),
    step: { at: index + 1, count: lessons.length },
    ...(show ? { show } : {}),
    answers: over ? [{ id: 'done', text: t('coach.done'), main: true }]
      : away ? [leave]
      : [{ id: 'next', text: t(read ? 'coach.next' : 'coach.skip'), ...(read ? { main: true } : {}) }, leave],
  };
}

/** Looks at the game a few times a second, and says what there is to say. Null: nothing is being played right now. */
export function teach(desk: Desk | null): void {
  last = desk;
  if (!desk) {
    coach.show(null);
    shown = null;
    return;
  }
  // Nothing outside of an open board can be used, so the card moves in with it.
  coach.sit(document.querySelector<HTMLElement>('#production[open] .board-body, #focuses[open] .board-body') ?? document.body, desk.screen);
  if (at !== null) {
    at = lessonNow(desk, at);
    const card = cardOf(desk, at);
    if (shown !== card) {
      const { holds, clears } = lessons[at]!;
      if (card !== null && holds) room?.pause();
      if (card !== null && clears) room?.clear();
      coach.show(card === null ? null : lessonCard(at, card));
      shown = card;
      revealed = null;
    }
    const [province, place] = [regionToMark(), coach.place()];
    // On a phone the card covers much of the map, also what was just picked. Without a pause the player is left to look around.
    // Whoever picks an army sees its front, and the goal can go out of sight or under the buttons with that.
    const view = `${province} ${lessons[at]!.holds ? desk.selected : ''} ${desk.group} ${desk.tool}`;
    if (province !== null && view !== revealed && place && desk.screen === 'campaign') {
      revealed = view;
      room?.reveal(province, place);
    }
  } else {
    const now = hints.find(({ id }) => id === hint);
    if (!wanted || now?.screen !== desk.screen || now.over?.(desk)) hint = null;
    if (hint === null && wanted) {
      const next = hintNow(desk, seen);
      if (next) {
        hint = next.id;
        seen.add(next.id);
        keep(SEEN_KEY, [...seen].join(','));
      }
    }
    if (shown !== hint) {
      const found = hints.find(({ id }) => id === hint);
      coach.show(found ? {
        title: t(`hint.${found.id}`), text: t(`hint.${found.id}.text`), ...(found.show ? { show: found.show } : {}),
        answers: [{ id: 'gotIt', text: t('coach.gotIt'), main: true }, { id: 'off', text: t('coach.off') }],
      } : null);
      shown = hint;
    }
  }
  coach.follow();
}
