import { createCoach, type Advice } from '../render/coach';
import { storage } from '../storage';
import { t } from '../text';
import { hintNow, hints, lessonNow, lessons, type Desk } from './lessons';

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
  /** Moves the map so that a region can be seen next to the card. */
  reveal(region: string, card: DOMRect): void;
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
  shown = null;
  if (last) teach(last);
});
let shown: string | null = null;
let last: Desk | null = null;
/** The region that the map has been moved for. */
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

/** The region the lesson is about, for the map to mark. */
export function regionToMark(): string | null {
  if (at === null) return null;
  const { region, then } = lessons[at]!;
  return (then && last?.selected === region ? then : region) ?? null;
}

function lessonCard(index: number): Advice {
  const { id, show, read } = lessons[index]!;
  const over = index === lessons.length - 1;
  return {
    title: t(`lesson.${id}`), text: t(`lesson.${id}.text`),
    step: { at: index + 1, count: lessons.length },
    ...(show ? { show } : {}),
    answers: over ? [{ id: 'done', text: t('coach.done'), main: true }]
      : [{ id: 'next', text: t(read ? 'coach.next' : 'coach.skip'), ...(read ? { main: true } : {}) }, { id: 'leave', text: t('coach.leave') }],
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
    const { id, holds, clears } = lessons[at]!;
    if (shown !== id) {
      if (holds) room?.pause();
      if (clears) room?.clear();
      coach.show(lessonCard(at));
      shown = id;
      revealed = null;
    }
    const [region, card] = [regionToMark(), coach.place()];
    if (region !== null && region !== revealed && card && desk.screen === 'campaign') {
      revealed = region;
      room?.reveal(region, card);
    }
  } else {
    if (!wanted) hint = null;
    else if (hint !== null && hints.find(({ id }) => id === hint)?.screen !== desk.screen) hint = null;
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
