// Moves the map of a page to a place, with the mouse and the wheel like a player: the game has no other way in.
import { project } from '../../data/map/projection.ts';
import { sleep } from './chrome.mjs';

/** Runs in the page. Drags and pinches are synthetic, so the mouse is never over a province afterward. */
const move = `async (kind, amount, amountY) => {
  const canvas = document.querySelector('#campaign .map');
  const { left, top, width, height } = canvas.getBoundingClientRect();
  const at = { clientX: left + width / 2, clientY: top + height / 2 };
  const frames = async () => { for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); };
  if (kind === 'zoom') {
    // Small steps with Ctrl are those of a touchpad, which the map follows at once: each is a factor of exp(-deltaY / 100).
    const steps = Math.ceil(Math.abs(amount) / 0.4);
    for (let i = 0; i < steps; i++) canvas.dispatchEvent(new WheelEvent('wheel', { ...at, deltaY: (-amount / steps) * 100, deltaMode: 0, ctrlKey: true, bubbles: true, cancelable: true }));
    return frames();
  }
  canvas.setPointerCapture = () => {};
  const send = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'mouse', button: 0, clientX: at.clientX + x, clientY: at.clientY + y, bubbles: true }));
  send('pointerdown', 0, 0);
  // Far enough for it to be no click
  send('pointermove', 40, 40);
  send('pointermove', amount, amountY);
  await frames();
  // Let go of a map that rests, or it runs on.
  await new Promise((done) => setTimeout(done, 130));
  send('pointerup', amount, amountY);
  send('pointerleave', amount, amountY);
  return frames();
}`;

/** Where the map is now: `scale` in CSS pixels for each map unit, and the coordinates in the middle of the canvas. */
async function look(page, x, y) {
  const seen = await page.js(`(() => { const { width, height } = document.querySelector('#campaign .map').getBoundingClientRect(); return { ...lookCamera(), width, height }; })()`);
  if (!seen.scale) throw new Error('The camera cannot be read: is this the map on the graphics card?');
  const middle = { x: (seen.width / 2 - seen.x) / seen.scale + seen.origin[0], y: (seen.height / 2 - seen.y) / seen.scale + seen.origin[1] };
  return { scale: seen.scale, dx: (middle.x - x) * seen.scale, dy: (middle.y - y) * seen.scale };
}

/**
 * Brings a place to the middle of the map. Looks after each step where the map really is, so it does not matter how the camera
 * works. Returns the scale, and how many pixels the place is off: the map ends somewhere, and so does the zoom.
 */
export async function goTo(page, [lon, lat], scale) {
  const [x, y] = project([lon, lat]);
  let now = await look(page, x, y);
  for (let turn = 0; turn < 8; turn++) {
    const zoom = scale === undefined ? 0 : Math.log(scale / now.scale);
    if (Math.abs(zoom) > 0.0005) await page.js(`(${move})('zoom', ${zoom})`);
    now = await look(page, x, y);
    if (Math.hypot(now.dx, now.dy) > 0.6) await page.js(`(${move})('drag', ${now.dx}, ${now.dy})`);
    const next = await look(page, x, y);
    const rests = Math.abs(next.dx - now.dx) + Math.abs(next.dy - now.dy) < 0.1;
    now = next;
    if (rests || (Math.hypot(now.dx, now.dy) < 0.6 && (scale === undefined || Math.abs(now.scale / scale - 1) < 0.001))) break;
  }
  await sleep(1500);
  return { scale: now.scale, off: Math.round(Math.hypot(now.dx, now.dy)) };
}
