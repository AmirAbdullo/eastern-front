import { factorySymbol, lineLook, sideLook, unitLook } from '../../data/look';
import { t } from '../text';
import { fill, flagged, flagIcons } from './flags';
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
export function showSide(badge: HTMLElement, side: string): void {
  fill(badge, [...flagIcons(side, 18), t(`side.${side}`)]);
  badge.style.setProperty('--side', sideLook[side]!.color);
}

/** The symbol of a unit type, or of what a production line makes. */
export function symbolIcon(id: string): SVGSVGElement {
  const symbol = unitLook[lineLook[id] ?? id]?.symbol ?? factorySymbol;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 32 20');
  svg.setAttribute('class', 'symbol');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', symbol);
  path.setAttribute('fill', 'currentColor');
  svg.append(path);
  return svg;
}

export function sideButton(side: string, choose: (side: string) => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.action = 'play-side';
  button.dataset.side = side;
  const flags = element('span', 'flag-pair');
  flags.append(...flagIcons(side, 30));
  button.append(flags, element('span', '', t('choice.play', { side: t(`side.${side}`) })));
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
