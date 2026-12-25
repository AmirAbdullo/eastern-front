import { unitTypeDef } from '../../core/battle';
import type { BattleState, Ruleset } from '../../core/types';
import type { BattleReport, Tally } from './tally';

/** Awards of our own. None of them is or looks like a real decoration. */
export type Medal =
  | 'flawless' | 'outnumbered' | 'quick' | 'heldLine' | 'tankHunters' | 'allFlags' | 'fromAbove' | 'heavyGuns' | 'oneUnit' | 'service' | 'dearly';

/** The most that are given for one battle. */
const MOST = 3;

/** What the player gets for a battle, the rarest first. Whoever wins gets at least one. */
export function medalsFor(report: BattleReport, tally: Tally, end: BattleState, rules: Ruleset, player: string): Medal[] {
  const [own, enemy] = report.armies;
  const typeOf = new Map(tally.start.map(({ id, type, side }) => [id, { type, side }]));
  const mine = Object.entries(tally.dealt).filter(([id]) => typeOf.get(id)?.side === player);
  const total = mine.reduce((sum, [, dealt]) => sum + dealt, 0);
  const shareOf = (test: (type: string) => boolean): number =>
    total === 0 ? 0 : mine.reduce((sum, [id, dealt]) => (test(typeOf.get(id)!.type) ? sum + dealt : sum), 0) / total;
  const tanks = Object.entries(tally.kills).filter(([id]) => typeOf.get(id)?.side === player)
    .flatMap(([, ids]) => ids).filter((id) => typeOf.get(id)?.type === 'tank').length;
  const long = end.limits?.lastTurn ?? 10;

  const earned: [Medal, boolean][] = report.won
    ? [
      ['flawless', own.unitsLost === 0],
      ['outnumbered', own.hpBefore <= enemy.hpBefore * 0.85],
      ['quick', report.turns <= Math.ceil(long * 0.5) && end.victory?.by !== 'time'],
      ['heldLine', end.limits?.holder === player],
      ['tankHunters', tanks >= 2],
      ['allFlags', end.victory?.by === 'objectives'],
      ['oneUnit', (report.best?.kills ?? 0) >= 3],
      ['fromAbove', shareOf((type) => unitTypeDef(rules, type).air === true) >= 0.3],
      ['heavyGuns', shareOf((type) => unitTypeDef(rules, type).range[1] > 1) >= 0.4],
      ['service', true],
    ]
    : [
      ['tankHunters', tanks >= 3],
      ['dearly', enemy.hpLost > own.hpLost],
    ];
  const all = earned.filter(([, got]) => got).map(([medal]) => medal);
  // The plain one only comes alone.
  return (all.length > 1 ? all.filter((medal) => medal !== 'service') : all).slice(0, MOST);
}
