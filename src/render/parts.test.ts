import { afterEach, expect, it, vi } from 'vitest';
import { moveWithFocus } from './parts';

vi.mock('./flags', () => ({}));
afterEach(() => vi.unstubAllGlobals());

/** A part of the page with a button in it. Whoever moves it takes the focus away, as browsers do. */
function page(active: 'button' | 'elsewhere') {
  const elsewhere = { focus: vi.fn() };
  const document: { activeElement: unknown } = { activeElement: elsewhere };
  const button = { focus: vi.fn(() => { document.activeElement = button; }) };
  if (active === 'button') document.activeElement = button;
  vi.stubGlobal('document', document);
  const node = { contains: (other: unknown) => other === button } as unknown as HTMLElement;
  const move = vi.fn(() => { if (active === 'button') document.activeElement = null; });
  return { document, button, elsewhere, node, move };
}

it('a part of the page that moves keeps the focus that is in it', () => {
  const { document, button, node, move } = page('button');
  moveWithFocus(node, move);
  expect(move).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(button);
  expect(button.focus).toHaveBeenCalledWith({ preventScroll: true });
});

it('and leaves it alone when it is elsewhere', () => {
  const { button, elsewhere, node, move } = page('elsewhere');
  moveWithFocus(node, move);
  expect(move).toHaveBeenCalledOnce();
  expect(button.focus).not.toHaveBeenCalled();
  expect(elsewhere.focus).not.toHaveBeenCalled();
});
