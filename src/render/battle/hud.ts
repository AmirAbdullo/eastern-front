import type { BattleState } from '../../core/types';
import { sideLook } from '../../../data/look';
import { t } from '../../text';
import { flagIcons } from '../flags';
import { element } from '../parts';

/*
 * What lies over the board for a moment: the title of a battle when it opens, a ribbon that says whose turn it is, and red
 * light at the edge of the screen when the player loses something. Readers of the screen get all of it from the panel.
 */

export interface OpeningView {
  readonly state: BattleState;
  readonly player: string | null;
  readonly place: string;
  /** The date, or what kind of battle it is. */
  readonly date: string;
  /** The battle has been going on already. */
  readonly again: boolean;
  readonly still: boolean;
}

export interface OpeningSteps {
  /** Whether the ground is painted, so that the curtain may go up. */
  ready(): boolean;
  /** The curtain goes up. */
  lift(): void;
  /** It is over, or was skipped. */
  done(skipped: boolean): void;
}

export interface Hud {
  /** Darkness, until the title can come. */
  cover(): void;
  open(view: OpeningView, steps: OpeningSteps): void;
  readonly opening: boolean;
  skip(): void;
  ribbon(side: string, own: boolean, note: string, still: boolean): void;
  /** Something of the player's was hit. */
  hurt(damage: number, gone: boolean, still: boolean): void;
  clear(): void;
}

/** How long the title stands, and how long the curtain takes to go up. */
const TITLE_MS = 1200;
const AGAIN_MS = 620;
const LIFT_MS = 700;
/** On a slow device the title waits for the ground, but not for longer than this. */
const PATIENCE_MS = 6000;
const RIBBON_MS = 950;
/** Light that comes and goes faster than this can be bad for people with epilepsy. */
const PULSE_APART = 420;

/** `stage` is the part of the screen with the map. */
export function createHud(screen: HTMLElement, stage: HTMLElement): Hud {
  const title = element('div', 'opening');
  const ribbon = element('div', 'ribbon');
  const edge = element('div', 'edge');
  for (const layer of [title, ribbon, edge]) {
    layer.hidden = true;
    layer.setAttribute('aria-hidden', 'true');
  }
  // Right above the map, so that the buttons stay clear of it
  stage.querySelector('.map')!.after(edge);
  stage.append(ribbon);
  screen.append(title);

  let finish: ((skipped: boolean) => void) | null = null;
  let timer = 0;
  let ribbonTimer = 0;
  let edgeTimer = 0;
  let lastPulse = -Infinity;

  function end(skipped: boolean): void {
    clearTimeout(timer);
    const done = finish;
    finish = null;
    title.classList.add('leaving');
    window.setTimeout(() => {
      if (title.classList.contains('leaving')) title.hidden = true;
    }, 180);
    done?.(skipped);
  }
  // Any key and any tap, but only while the title shows
  addEventListener('keydown', (event) => {
    if (!finish || title.offsetParent === null || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    end(true);
  }, true);
  title.addEventListener('pointerdown', (event) => {
    event.stopPropagation();
    if (finish) end(true);
  });

  function sideBlock(state: BattleState, side: string): HTMLElement {
    const block = element('div', 'opening-side');
    block.style.setProperty('--side', sideLook[side]!.color);
    const flags = element('span', 'opening-flags');
    flags.append(...flagIcons(side, 54));
    const army = [...state.units, ...state.wings].filter((unit) => unit.side === side);
    const hp = army.reduce((sum, unit) => sum + unit.hp, 0);
    block.append(flags, element('strong', '', t(`side.${side}`)), element('span', 'opening-army', t('opening.army', { units: army.length, hp })));
    return block;
  }

  return {
    get opening() { return finish !== null; },
    cover() {
      clearTimeout(timer);
      finish = null;
      title.replaceChildren();
      title.className = 'opening';
      title.hidden = false;
    },
    open({ state, player, place, date, again, still }, steps) {
      clearTimeout(timer);
      finish = steps.done;
      const [first, second] = player && state.sides.includes(player) ? [player, state.sides.find((side) => side !== player)!] : state.sides;
      const middle = element('div', 'opening-words');
      const sides = element('div', 'opening-sides');
      sides.append(sideBlock(state, first!), element('span', 'opening-versus', t('opening.versus')), sideBlock(state, second!));
      middle.append(element('p', 'opening-date', date), element('p', 'opening-place', place), sides);
      title.replaceChildren(element('i', 'bar top'), element('i', 'bar bottom'), middle, element('p', 'opening-skip', t(matchMedia('(pointer: coarse)').matches ? 'opening.tap' : 'opening.skip')));
      title.className = `opening${again ? ' again' : ''}${still ? ' still' : ''}`;
      title.hidden = false;
      const until = performance.now() + PATIENCE_MS;
      const lift = (): void => {
        if (!steps.ready() && performance.now() < until) {
          timer = window.setTimeout(lift, 60);
          return;
        }
        steps.lift();
        title.classList.add('lifting');
        timer = window.setTimeout(() => end(false), still ? 0 : LIFT_MS);
      };
      timer = window.setTimeout(lift, again ? AGAIN_MS : TITLE_MS);
    },
    skip() {
      if (finish) end(true);
    },
    ribbon(side, own, note, still) {
      clearTimeout(ribbonTimer);
      const words = element('div', 'ribbon-words');
      words.append(...flagIcons(side, 34), element('strong', '', t(own ? 'ribbon.own' : 'ribbon.enemy')), element('span', '', note));
      ribbon.replaceChildren(words);
      ribbon.style.setProperty('--side', sideLook[side]!.color);
      ribbon.className = `ribbon${still ? ' still' : ''}`;
      ribbon.hidden = true;
      // Starts its animation again
      void ribbon.offsetWidth;
      ribbon.hidden = false;
      ribbonTimer = window.setTimeout(() => (ribbon.hidden = true), RIBBON_MS);
    },
    hurt(damage, gone, still) {
      const strength = gone ? 1 : Math.min(0.38 + damage * 0.07, 0.8);
      edge.hidden = false;
      clearTimeout(edgeTimer);
      if (still) {
        // A calm tint that stays for a moment
        edge.style.opacity = String(strength * 0.6);
        edgeTimer = window.setTimeout(() => (edge.hidden = true), 1100);
        return;
      }
      const now = performance.now();
      edgeTimer = window.setTimeout(() => (edge.hidden = true), 1000);
      const since = now - lastPulse;
      // A unit that dies right after the hit makes the same pulse brighter. That is no second flash.
      if (since < PULSE_APART && !(gone && since < 250)) return;
      if (since >= PULSE_APART) lastPulse = now;
      // From what shows now, so that it never jumps
      const from = Number(getComputedStyle(edge).opacity);
      edge.style.opacity = '0';
      for (const running of edge.getAnimations()) running.cancel();
      edge.animate([{ opacity: from }, { opacity: strength, offset: 0.16 }, { opacity: strength * 0.7, offset: 0.4 }, { opacity: 0 }], { duration: gone ? 950 : 650, easing: 'ease-out' });
    },
    clear() {
      clearTimeout(timer);
      clearTimeout(ribbonTimer);
      clearTimeout(edgeTimer);
      finish = null;
      title.hidden = ribbon.hidden = edge.hidden = true;
    },
  };
}
