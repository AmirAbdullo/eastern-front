import type { BattleState } from '../../core/types';
import { fieldsOf, paintGround } from './ground';
import { layoutOf } from './layout';
import type { Season } from './season';

/* Paints the ground next to the page, so that the opening of a battle runs smoothly meanwhile. */

export interface GroundJob {
  readonly id: number;
  readonly state: Pick<BattleState, 'map' | 'objectives'>;
  readonly pixels: number;
  readonly season: Season;
}

const scope = self as unknown as { postMessage(message: unknown, transfer: Transferable[]): void };

addEventListener('message', ({ data: { id, state, pixels, season } }: MessageEvent<GroundJob>) => {
  const { seed, ...layout } = layoutOf(state);
  const fields = fieldsOf(state, { seed, ...layout });
  scope.postMessage({ id, fields }, []);
  for (const band of paintGround(fields, seed, pixels, season)) scope.postMessage({ id, band }, [band.data.buffer]);
  scope.postMessage({ id, done: true }, []);
});
