import { factorySymbol, lineLook, sideLook, unitLook } from '../../data/look';
import { t } from '../text';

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
  button.textContent = t('choice.play', { side: t(`side.${side}`) });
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
