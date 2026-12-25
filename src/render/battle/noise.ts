import { play, type SoundName } from '../../sound';

/** What there is to hear in a battle. */
export type Moment =
  | 'rifles' | 'cannon' | 'howitzer' | 'impact' | 'blast' | 'plane' | 'flak' | 'destroyed'
  | 'march' | 'tracks' | 'wheels'
  | 'opening' | 'turn' | 'enemyTurn' | 'flag' | 'won' | 'lost' | 'count' | 'medal';

/** The sound for each moment. Null stays silent. */
const SOUNDS: Readonly<Record<Moment, SoundName | null>> = {
  rifles: 'shot',
  cannon: 'shot',
  howitzer: 'shot',
  impact: null,
  blast: null,
  plane: 'strike',
  flak: null,
  destroyed: 'battle',
  march: 'move',
  tracks: 'move',
  wheels: 'move',
  opening: 'battle',
  turn: 'click',
  enemyTurn: null,
  flag: 'click',
  won: 'won',
  lost: 'lost',
  count: null,
  medal: 'click',
};

/** The one place where the battle makes noise. */
export function sound(moment: Moment): void {
  const name = SOUNDS[moment];
  if (name) play(name);
}
