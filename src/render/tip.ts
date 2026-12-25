import type { Point } from '../core/hex';
import { element } from './parts';

/** A card next to the mouse. It only repeats what the panel says, so readers of the screen do not hear it. */
export interface Tip {
  show(at: Point, key: string, content: () => HTMLElement[]): void;
  hide(): void;
}

export function createTip(canvas: HTMLCanvasElement): Tip {
  const card = element('div', 'tip tooltip');
  card.hidden = true;
  card.setAttribute('aria-hidden', 'true');
  canvas.after(card);
  let shown = '';
  return {
    show(at, key, content) {
      if (key !== shown) card.replaceChildren(...content());
      shown = key;
      card.hidden = false;
      const [width, height] = [card.offsetWidth, card.offsetHeight];
      const x = at.x + 22 + width > canvas.clientWidth ? at.x - 18 - width : at.x + 22;
      const y = Math.min(Math.max(at.y - height / 2, 6), canvas.clientHeight - height - 6);
      card.style.setProperty('translate', `${Math.round(Math.max(x, 6) + canvas.offsetLeft)}px ${Math.round(y + canvas.offsetTop)}px`);
    },
    hide() {
      card.hidden = true;
      shown = '';
    },
  };
}
