import { play, type SoundName } from '../../sound';

/** What there is to hear in a battle. */
export type Moment =
  | 'rifles' | 'cannon' | 'howitzer' | 'impact' | 'blast' | 'plane' | 'flak' | 'destroyed'
  | 'march' | 'tracks' | 'wheels'
  | 'opening' | 'turn' | 'enemyTurn' | 'flag' | 'won' | 'lost' | 'count' | 'medal';

/** The sound for each moment. */
const SOUNDS: Readonly<Record<Moment, SoundName>> = {
  rifles: 'rifle',
  cannon: 'tankGun',
  howitzer: 'howitzer',
  impact: 'impactGround',
  blast: 'explosion',
  plane: 'plane',
  flak: 'flak',
  destroyed: 'destroyed',
  march: 'boots',
  tracks: 'engine',
  wheels: 'wheels',
  opening: 'battleStarts',
  turn: 'turn',
  enemyTurn: 'turn',
  flag: 'regionTaken',
  won: 'battleWon',
  lost: 'battleLost',
  count: 'type',
  medal: 'medal',
};

/** The one place where the battle makes noise. */
export function sound(moment: Moment): void {
  play(SOUNDS[moment]);
}
