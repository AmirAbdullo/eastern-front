import { sideLook } from '../../data/look';
import { t } from '../text';
import { fill, flagged, flagIcons } from './flags';
import { icon, kindIcon, setIcon, type IconName } from './icons';
import { named } from './named';

/** What to call a unit: "Infantry 3", with its country in front when it is not its side's own. */
export function unitName({ side, nation = side, type, number }: Named): string {
  const name = t('unit.label', { type: t(`unit.${type}`), number });
  return nation === side ? name : t('unit.full', { side: t(`nationUnit.${nation}`), unit: name });
}

/** The name with its country or side, for texts that can be about either army. */
export function fullName({ side, nation = side, type, number }: Named): string {
  return t('unit.full', { side: t(`nationUnit.${nation}`), unit: unitName({ side, type, number }) });
}

interface Named {
  readonly side: string;
  readonly nation?: string;
  readonly type: string;
  readonly number: number;
}

/** Finds a part of a screen by its class, and complains early when index.html lacks it. */
export function part<T extends HTMLElement>(screen: HTMLElement, name: string): T {
  const found = screen.querySelector<T>(`.${name}`);
  if (!found) throw new Error(`index.html has no .${name} in #${screen.id}`);
  return found;
}

/** Puts a part of the page elsewhere. The browser forgets that something in it had the focus, so it gets that back. */
export function moveWithFocus(node: HTMLElement, move: () => void): void {
  const active = document.activeElement;
  const had = active !== null && node.contains(active);
  move();
  if (had) (active as HTMLElement).focus({ preventScroll: true });
}

export function element(tag: string, className: string, text = ''): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

/** A line of text with flags in front of the names that `named()` made */
export function flaggedLine(tag: string, className: string, text: string, height?: number): HTMLElement {
  const node = element(tag, className);
  node.append(...flagged(text, height));
  return node;
}

/** The countries that the units of an army come from, when they are not all from the one it fights for */
export function nationChips(side: string, units: readonly { readonly nation: string }[]): HTMLElement[] {
  const counts = new Map<string, number>();
  for (const { nation } of units) counts.set(nation, (counts.get(nation) ?? 0) + 1);
  if (counts.size === 1 && counts.has(side)) return [];
  const row = element('ul', 'chips');
  row.append(...[...counts].toSorted((a, b) => b[1] - a[1]).map(([nation, count]) =>
    flaggedLine('li', '', t('army.nation', { nation: named(nation, 'nation'), count }), 16)));
  return [row];
}

/** Shows whose turn or country it is: the name with its flag, on the color of the side. */
export function showSide(badge: HTMLElement, side: string, height = 18): void {
  fill(badge, [...flagIcons(side, height), t(`side.${side}`)]);
  badge.style.setProperty('--side', sideLook[side]!.color);
}

/** The symbol of a unit type, or of what a production line makes. */
export function symbolIcon(id: string): SVGSVGElement {
  return icon(kindIcon(id), 'symbol');
}

/** Changes what a button says without losing the picture in front of it. */
export function setLabel(button: HTMLElement, text: string, picture?: IconName): void {
  const label = button.querySelector('.label') ?? button.appendChild(element('span', 'label'));
  if (label.textContent !== text) label.textContent = text;
  if (picture) setIcon(button, picture);
}

/** A lever with two positions, and the word for the one it is in. */
export function showSwitch(button: HTMLElement, on: boolean): void {
  button.setAttribute('aria-checked', String(on));
  button.querySelector('.state')!.textContent = t(on ? 'menu.on' : 'menu.off');
}

export interface GaugeLook {
  readonly icon?: IconName;
  /** The text in the tooltips that explains it. */
  readonly tip?: string;
  /** Good things turn red when they run out. The others keep one color. */
  readonly level?: boolean;
}

/** A small instrument: what it measures, the number, and a bar for a share from 0 to 1. */
export function gauge(name: string, value: string, share: number, { icon: picture, tip, level = true }: GaugeLook = {}): HTMLElement {
  const node = element('p', 'gauge');
  if (level) node.classList.add(share > 0.6 ? 'good' : share > 0.3 ? 'fair' : 'poor');
  if (picture) node.append(icon(picture));
  const bar = element('i', 'bar');
  bar.style.setProperty('--share', String(Math.min(Math.max(share, 0), 1)));
  node.append(element('span', 'gauge-name', name), ' ', element('strong', '', value), bar);
  if (tip) node.dataset.tip = tip;
  return node;
}

/** A number with its picture, for rows of facts. */
export function fact(picture: IconName, name: string, value: string, tip?: string): HTMLElement {
  const node = element('li', 'fact');
  node.append(icon(picture), element('strong', '', value), ' ', element('span', '', name));
  if (tip) node.dataset.tip = tip;
  return node;
}

/** Text with its numbers in the little windows of a counter. */
export function counter(text: string): (HTMLElement | string)[] {
  return text.split(/(\d+)/).filter(Boolean).map((part) =>
    (/\d/.test(part) ? element('span', 'window', part) : part));
}

/** A plate with the flag of a country. A click starts the game with it. */
export function sideButton(side: string, choose: (side: string) => void, note = ''): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.action = 'play-side';
  button.dataset.side = side;
  button.className = 'nation-plate';
  const flags = element('span', 'flag-pair');
  flags.append(...flagIcons(side, 34));
  button.setAttribute('aria-label', t('choice.play', { side: t(`side.${side}`) }));
  button.append(flags, element('span', 'nation-name', t(`side.${side}`)), ...(note ? [element('small', '', note)] : []));
  button.style.setProperty('--side', sideLook[side]!.color);
  button.addEventListener('click', () => choose(side));
  return button;
}

/** Shows the latest news, one line each, scrolled to the end. */
export function showReport(report: HTMLElement, lines: readonly string[]): void {
  const news = lines.join('\n');
  if (news === report.dataset.news) return;
  report.dataset.news = news;
  report.replaceChildren(...lines.map((line) => element('p', '', line)));
  report.scrollTop = report.scrollHeight;
}
