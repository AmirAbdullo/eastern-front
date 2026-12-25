import type { Point } from '../core/hex';
import type { Rect, Size } from '../render/camera';

/** Room for a piece and its name around the middle of a province, in pixels. */
const PIECE_ROOM = 60;
/** That much of it has to be clear of the buttons, for a finger to hit it. */
const TAP_ROOM = 30;

/**
 * Where a spot of the map should be for the player to see and reach it: where it is, or in the middle when that is too close to
 * the rim, but in both cases neither under the teacher's card nor under the buttons at the left. All in pixels of the map.
 */
export function inSight(at: Point, { width, height }: Size, rim: number, card: Rect, buttons: Rect): Point {
  const seen = at.x > rim && at.x < width - rim && at.y > rim && at.y < height - rim;
  const to = seen ? { ...at } : { x: width / 2, y: height / 2 };
  const [right, bottom] = [card.x + card.width, card.y + card.height];
  if (to.x < right + PIECE_ROOM && to.y < bottom + PIECE_ROOM && to.y > card.y - PIECE_ROOM) {
    // On a phone the card is as wide as the map, so there is only room below it.
    if (card.width > width / 2) to.y = (bottom + height) / 2;
    else to.x = right + PIECE_ROOM;
  }
  const edge = buttons.x + buttons.width + TAP_ROOM;
  if (to.x < edge && to.y > buttons.y - TAP_ROOM && to.y < buttons.y + buttons.height + TAP_ROOM) to.x = edge;
  return to;
}
