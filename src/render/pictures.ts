import { kitOf } from '../../data/equipment';
import { lineLook } from '../../data/look';
import { t } from '../text';
import { AT_EASE } from './pieces';
import { spriteOf, whenBaked } from './models/sprites';
import { element } from './parts';

/** Pixels for each meter that make a product about a hundred pixels wide. */
const SCALE: Readonly<Record<string, number>> = { guns: 23, artillery: 15, tanks: 14.5, planes: 10, building: 10.5 };

interface Waiting {
  readonly canvas: HTMLCanvasElement;
  readonly line: string;
  readonly nation: string;
}
/** Pictures that still show a stand-in, or nothing at all. */
let waiting: Waiting[] = [];

/** Draws what there is, and says whether that was the right picture. */
function paint({ canvas, line, nation }: Waiting): boolean {
  const pixels = SCALE[line]! * (canvas.width / 104);
  const sprite = spriteOf(line, nation, 'product', AT_EASE, pixels);
  if (!sprite) return false;
  // In main memory, or it would be empty after a crash of the graphics driver.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const { image } = sprite;
  const size = Math.min(canvas.width / image.width, canvas.height / image.height, (1.2 * pixels) / sprite.scale);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, (canvas.width - image.width * size) / 2, (canvas.height - image.height * size) / 2, image.width * size, image.height * size);
  return Math.abs(Math.log(sprite.scale / pixels)) < 0.12;
}

whenBaked(() => {
  waiting = waiting.filter((picture) => picture.canvas.isConnected && !paint(picture));
});

/** What a production line of a country makes, as a picture. The name has to stand next to it. */
export function productPicture(line: string, nation: string, width = 104): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const height = Math.round(width * 0.62);
  canvas.width = Math.round(width * devicePixelRatio);
  canvas.height = Math.round(height * devicePixelRatio);
  canvas.className = 'picture';
  canvas.style.setProperty('--width', `${width}px`);
  canvas.setAttribute('aria-hidden', 'true');
  const picture = { canvas, line, nation };
  if (!paint(picture)) waiting.push(picture);
  return canvas;
}

/** The line that equips a type of unit. */
export const lineOf = (unitType: string): string => Object.keys(lineLook).find((line) => lineLook[line] === unitType)!;

/** The name of what a line of a country makes, such as "Panzer IV". */
export function equipmentName(line: string, nation: string): string {
  const { rifle, gun, tank, plane } = kitOf(nation);
  const id = { guns: rifle, artillery: gun, tanks: tank, planes: plane }[line];
  return id === undefined ? '' : t(`equipment.${id}`);
}

interface Equipped {
  readonly side: string;
  readonly nation?: string;
  readonly type: string;
}

/** What some units fight with: a picture for every kind, with its name and how many units have it. `brief` leaves the names to readers of the screen. */
export function equipmentRow(units: readonly Equipped[], width = 64, brief = false): HTMLElement {
  const kinds = new Map<string, { type: string; nation: string; count: number }>();
  for (const { type, side, nation = side } of units) {
    const key = `${type} ${equipmentName(lineOf(type), nation)}`;
    const known = kinds.get(key);
    if (known) known.count++;
    else kinds.set(key, { type, nation, count: 1 });
  }
  const row = element('ul', 'equipment');
  row.setAttribute('aria-label', t('equipment.label'));
  row.append(...[...kinds.values()].toSorted((a, b) => b.count - a.count).slice(0, 6).map(({ type, nation, count }) => {
    const line = lineOf(type);
    const item = element('li', '');
    const name = equipmentName(line, nation);
    item.append(productPicture(line, nation, width));
    if (brief) item.append(element('span', '', String(count)), element('span', 'for-readers', name));
    else item.append(element('span', '', units.length === 1 ? name : t('equipment.count', { count, name })));
    return item;
  }));
  return row;
}
