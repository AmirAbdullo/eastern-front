import { hasText, t } from '../text';
import { icon, type IconName } from './icons';
import { element } from './parts';

export interface TipContent {
  readonly title: string;
  readonly text?: string;
  /** Numbers with their names, one line each. */
  readonly facts?: readonly (readonly [name: string, value: string])[];
  /** Why something cannot be done right now. */
  readonly warning?: string;
  /** A key that does the same. */
  readonly key?: string;
  readonly icon?: IconName;
}

const SHOW_MS = 350;
/** From one button to the next the card follows at once. */
const AGAIN_MS = 400;
const LONG_PRESS_MS = 480;
const GAP = 8;

const contents = new WeakMap<Element, () => TipContent | null>();

/** Explains a part of the page. For fixed texts `data-tip="id"` in index.html does the same. */
export function setTip(node: HTMLElement, content: () => TipContent | null, id = 'own'): void {
  contents.set(node, content);
  node.dataset.tip = id;
}

/** What `tooltip.<id>` in the texts says. */
export function tipText(id: string, more: Partial<TipContent> = {}): TipContent {
  const [text, key] = [`tooltip.${id}.text`, `tooltip.${id}.key`];
  return { title: t(`tooltip.${id}`), ...(hasText(text) ? { text: t(text) } : {}), ...(hasText(key) ? { key: t(key) } : {}), ...more };
}

const card = element('div', 'tooltip');
card.id = 'tooltip';
card.setAttribute('role', 'tooltip');
// In the top layer, because dialogs are there too.
card.popover = 'manual';

let target: HTMLElement | null = null;
let described: string | null = null;
let timer = 0;
let hiddenAt = -Infinity;
let mouse = { x: 0, y: 0 };
let watching = 0;

const tipped = (node: EventTarget | null): HTMLElement | null =>
  node instanceof Element ? node.closest<HTMLElement>('[data-tip]') : null;

function contentOf(node: HTMLElement): TipContent | null {
  const own = contents.get(node);
  if (own) return own();
  const id = node.dataset.tip!;
  return id === 'own' || id === '' ? null : tipText(id);
}

function fillCard({ title, text, facts = [], warning, key, icon: picture }: TipContent): void {
  const head = element('p', 'tooltip-title');
  if (picture) head.append(icon(picture));
  head.append(element('strong', '', title));
  if (key) head.append(element('kbd', '', key));
  const rows = facts.map(([name, value]) => {
    const row = element('p', 'tooltip-fact');
    row.append(element('span', '', name), ' ', element('strong', '', value));
    return row;
  });
  card.replaceChildren(
    head, ...rows, ...(text ? [element('p', 'tooltip-text', text)] : []), ...(warning ? [element('p', 'tooltip-warning', warning)] : []),
  );
}

/** Next to its target and never over it: on the first side with enough room. */
function place(node: HTMLElement): void {
  const box = node.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = card;
  const { clientWidth, clientHeight } = document.documentElement;
  const room = {
    bottom: clientHeight - box.bottom - GAP - height,
    top: box.top - GAP - height,
    left: box.left - GAP - width,
    right: clientWidth - box.right - GAP - width,
  };
  const wish = node.closest<HTMLElement>('[data-tip-side]')?.dataset.tipSide as keyof typeof room | undefined;
  const order = [...(wish ? [wish] : []), 'bottom', 'top', 'left', 'right'] as (keyof typeof room)[];
  const side = order.find((one) => room[one] >= 4) ?? 'bottom';
  const within = (value: number, size: number, most: number) => Math.min(Math.max(value, 6), Math.max(most - size - 6, 6));
  const across = side === 'top' || side === 'bottom';
  const x = across ? within(box.left + box.width / 2 - width / 2, width, clientWidth) : side === 'left' ? box.left - GAP - width : box.right + GAP;
  const y = across ? (side === 'top' ? box.top - GAP - height : box.bottom + GAP) : within(box.top + box.height / 2 - height / 2, height, clientHeight);
  card.dataset.side = side;
  card.style.setProperty('left', `${Math.round(x)}px`);
  card.style.setProperty('top', `${Math.round(y)}px`);
}

function show(node: HTMLElement): void {
  clearTimeout(timer);
  const content = contentOf(node);
  if (!content || !node.isConnected) return;
  if (target && target !== node) release();
  if (!card.isConnected) document.body.append(card);
  target = node;
  described = node.getAttribute('aria-describedby');
  fillCard(content);
  node.setAttribute('aria-describedby', described ? `${described} tooltip` : 'tooltip');
  // Shown again, it comes out on top of a dialog that opened in the meantime.
  if (card.matches(':popover-open')) card.hidePopover();
  card.showPopover();
  place(node);
  watching ||= requestAnimationFrame(watch);
}

function release(): void {
  if (!target) return;
  if (described === null) target.removeAttribute('aria-describedby');
  else target.setAttribute('aria-describedby', described);
  target = null;
}

export function hideTip(): void {
  clearTimeout(timer);
  if (!target) return;
  release();
  if (card.matches(':popover-open')) card.hidePopover();
  hiddenAt = performance.now();
}

/** Panels are rebuilt while time runs. The card stays when the same thing is under the mouse again, and goes with its button. */
function watch(): void {
  watching = 0;
  if (!target) return;
  if (!target.isConnected || target.offsetParent === null) {
    const next = tipped(document.elementFromPoint(mouse.x, mouse.y));
    if (next && next.dataset.tip === target.dataset.tip) show(next);
    else hideTip();
  }
  if (target) watching ||= requestAnimationFrame(watch);
}

function soon(node: HTMLElement): void {
  clearTimeout(timer);
  const wait = target || performance.now() - hiddenAt < AGAIN_MS ? 60 : SHOW_MS;
  timer = window.setTimeout(() => show(node), wait);
}

export function listenForTips(): void {
  document.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'touch') return;
    mouse = { x: event.clientX, y: event.clientY };
    const node = tipped(event.target);
    if (node === target) {
      clearTimeout(timer);
      return;
    }
    if (node) soon(node);
    else hideTip();
  });
  document.addEventListener('pointermove', ({ clientX, clientY }) => (mouse = { x: clientX, y: clientY }), { passive: true });
  document.documentElement.addEventListener('pointerleave', hideTip);
  document.addEventListener('focusin', ({ target: node }) => {
    const found = tipped(node);
    // Only for the keyboard: after a click everybody knows what the button did.
    if (found && found === node && found.matches(':focus-visible') && !found.classList.contains('map')) soon(found);
    else if (target && !target.matches(':hover')) hideTip();
  });
  document.addEventListener('focusout', () => {
    if (!target) clearTimeout(timer);
    else if (!target.matches(':hover')) hideTip();
  });
  document.addEventListener('keydown', ({ key }) => {
    if (key === 'Escape' || key === 'Enter' || key === ' ') hideTip();
  }, { capture: true });
  addEventListener('scroll', hideTip, { capture: true, passive: true });

  // A finger cannot hover, so it holds the button. Letting go then does not press it.
  let held = false;
  document.addEventListener('pointerdown', (event) => {
    hideTip();
    held = false;
    const node = tipped(event.target);
    if (event.pointerType !== 'touch' || !node) return;
    timer = window.setTimeout(() => {
      held = true;
      show(node);
    }, LONG_PRESS_MS);
  }, { capture: true });
  for (const end of ['pointerup', 'pointercancel'] as const) {
    document.addEventListener(end, ({ pointerType }) => {
      if (pointerType !== 'touch') return;
      clearTimeout(timer);
      if (held) timer = window.setTimeout(hideTip, 2500);
    }, { capture: true });
  }
  document.addEventListener('click', (event) => {
    if (!held) return;
    held = false;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });
  document.addEventListener('contextmenu', (event) => {
    if (held) event.preventDefault();
  });
}
