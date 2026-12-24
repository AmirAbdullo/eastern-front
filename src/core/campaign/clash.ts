import { flakSize, hitSize } from '../combat';
import { nextRandom } from '../random';
import type { CampaignRules } from './types';

/** What a clash needs to know about a unit. */
export interface Fighter {
  readonly id: string;
  readonly type: string;
  readonly hp: number;
}

export interface ClashOutcome<F extends Fighter = Fighter> {
  /** The attackers broke the defenders. */
  readonly won: boolean;
  /** Who is left, with the HP they have left. */
  readonly attackers: readonly F[];
  readonly defenders: readonly F[];
  readonly seed: number;
}

/** Enough for any two armies. Reaching it counts as a failed attack. */
const MAX_ROUNDS = 30;

/**
 * Two armies fight in rounds until one gives way. In a round every unit hits one enemy: guns
 * and air wings first, then the rest. Guns are only hit once nobody stands in front of them, except
 * by wings. Wings are never a target, but the ground shoots back at them. They do not count for who
 * gives way. Damage comes from the battle formula. The attackers stand in the open, the defenders often in the region's terrain.
 * `npm run simulate -- link` shows how close this comes to battles that are played.
 */
export function clash<F extends Fighter>(
  rules: CampaignRules,
  attackers: readonly F[],
  defenders: readonly F[],
  terrain: string,
  seed: number,
): ClashOutcome<F> {
  const random = (): number => {
    const roll = nextRandom(seed);
    seed = roll.seed;
    return roll.value;
  };
  const isGun = (unit: Fighter) => rules.battle.unitTypes[unit.type]!.range[0] > 1;
  const isAir = (unit: Fighter) => Boolean(rules.battle.unitTypes[unit.type]!.air);
  const strength = (units: readonly Fighter[]) => totalHp(units.filter((unit) => !isAir(unit)));
  const start = [strength(attackers), strength(defenders)] as const;
  let sides: [F[], F[]] = [[...attackers], [...defenders]];
  const share = (side: 0 | 1) => (start[side] === 0 ? 0 : strength(sides[side]) / start[side]);
  const misses = [random() * rules.clash.confusion, random() * rules.clash.confusion] as const;
  const holdsAbove = 1 - rules.clash.giveWay;

  for (let round = 0; round < MAX_ROUNDS; round++) {
    for (const guns of [true, false]) {
      // Both sides shoot at the same time, so losses only count after the volley.
      const losses = new Map<string, number>();
      const lose = (id: string, hp: number) => losses.set(id, (losses.get(id) ?? 0) + hp);
      for (const side of [0, 1] as const) {
        const enemies = sides[1 - side]!.filter((unit) => !isAir(unit));
        const front = enemies.filter((unit) => !isGun(unit));
        const exposed = front.length > 0 ? front : enemies;
        if (exposed.length === 0) continue;
        for (const unit of sides[side]) {
          const air = isAir(unit);
          if ((air || isGun(unit)) !== guns) continue;
          const within = air ? enemies : exposed;
          const target = within[Math.floor(random() * within.length)]!;
          const missed = random() < misses[side];
          const inCover = side === 0 && random() < rules.clash.inCover;
          const ground = inCover ? terrain : rules.clash.openGround;
          // The ground shoots at a wing whether it hits anything or not.
          if (air) lose(unit.id, Math.round(flakSize(rules.battle, ground, random()) * rules.clash.flak));
          if (!missed) lose(target.id, hitSize(rules.battle, unit, target.type, ground, random()));
        }
      }
      const survive = (units: F[]) =>
        units
          .map((unit) => ({ ...unit, hp: unit.hp - (losses.get(unit.id) ?? 0) }))
          .filter((unit) => unit.hp > 0);
      sides = [survive(sides[0]), survive(sides[1])];
    }
    const [own, enemy] = [share(0), share(1)];
    if (own > holdsAbove && enemy > holdsAbove) continue;
    // If both waver at once, the attackers have to be clearly better off.
    return { won: enemy < own, attackers: sides[0], defenders: sides[1], seed };
  }
  return { won: false, attackers: sides[0], defenders: sides[1], seed };
}

function totalHp(units: readonly Fighter[]): number {
  return units.reduce((sum, unit) => sum + unit.hp, 0);
}

export interface ClashForecast {
  /** Share of the tries the attackers won, from 0 to 1. */
  readonly win: number;
  /** HP lost on average. */
  readonly attackerLoss: number;
  readonly defenderLoss: number;
}

/**
 * What to expect from an attack: fights it a number of times with made-up luck. It never looks at
 * the campaign's seed, so neither the player nor the AI can learn how the real clash will go.
 */
export function forecastClash(
  rules: CampaignRules,
  attackers: readonly Fighter[],
  defenders: readonly Fighter[],
  terrain: string,
  tries = 40,
): ClashForecast {
  let won = 0;
  let own = 0;
  let enemy = 0;
  for (let i = 0; i < tries; i++) {
    const result = clash(rules, attackers, defenders, terrain, i * 7919 + 13);
    if (result.won) won++;
    own += totalHp(attackers) - totalHp(result.attackers);
    enemy += totalHp(defenders) - totalHp(result.defenders);
  }
  return { win: won / tries, attackerLoss: own / tries, defenderLoss: enemy / tries };
}
