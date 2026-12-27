import { allHexes, fromOffset, hexDistance, hexKey, inGrid, neighbors, toOffset, type Hex } from '../hex';
import { nextRandom } from '../random';
import type { BattleScenario, UnitPlacement } from '../types';
import { FULL_ORG, type CampaignUnit, type World } from './types';
import { isWing, onGround, provinceDef } from './world';

type Spot = readonly [col: number, row: number];

/** Columns between an army's front line and its edge of the map. */
const FRONT = 4;
/** How much farther those have come who attack from another side. */
const AHEAD = 3;
const GUNS = 2;
/** How many hexes of detour a defender accepts for +100% defense. Attackers just come as they are. */
const DEFENDER_CARE = 4;
const ATTACKER_CARE = 0.5;
/** And the detour to stay out of ground that makes a unit easier to hit, like a river. */
const BAD_GROUND = 5;
const NO_FLAG = ['river', 'sea'];

/** How often a wing can be called in one battle: less often when it is worn out, but at least once. */
export function callsOf({ rules }: Pick<World, 'rules'>, wing: Pick<CampaignUnit, 'org'>): number {
  return Math.max(Math.ceil((rules.battle.combat.control.calls * wing.org) / FULL_ORG), 1);
}

/**
 * Turns a clash into a battle: the real ground if it is known, or else a map made up from the kind of ground that the province
 * has, with the real units on it. Air wings have no place on it, but come along. The same seed gives the same map. On real ground
 * the attackers stand where most of them come from, otherwise the side that comes first in the scenario stands on the left. Those
 * who come from other provinces are already farther ahead, along the upper and the lower edge, so that they can get at the flanks.
 */
export function buildBattlefield(
  { scenario, rules, battleground }: World,
  attackers: readonly CampaignUnit[],
  defenders: readonly CampaignUnit[],
  province: string,
  seed: number,
  /** Units of both sides that wait behind the lines. */
  reserve: readonly CampaignUnit[] = [],
): BattleScenario {
  const { battlefield, combat, battle } = rules;
  const world = { scenario, rules };
  const armies = [onGround(world, attackers), onGround(world, defenders)] as const;
  const { terrain } = provinceDef(world, province);
  const { like } = rules.ground[terrain]!;
  const sources = new Map<string, number>();
  for (const unit of armies[0]) sources.set(unit.province, (sources.get(unit.province) ?? 0) + 1);
  const [main, ...others] = [...sources].toSorted((a, b) => b[1] - a[1]).map(([id]) => id);
  const real = battleground?.(province, main ?? attackers[0]!.province) ?? null;
  const random = (below: number): number => {
    const roll = nextRandom(seed);
    seed = roll.seed;
    return Math.floor(roll.value * below);
  };

  // A few units would only look for each other on a big map.
  const crowd = Math.max(armies[0].length, armies[1].length) / battlefield.units;
  const [cols, rows] = ([0, 1] as const).map((i) =>
    Math.round(battlefield.smallest[i] + (battlefield.largest[i] - battlefield.smallest[i]) * crowd),
  ) as [number, number];
  const grid = { cols, rows };

  // Everything below has the attackers on the left. The last step mirrors it if they come from the right.
  const defenderZone = Math.ceil(cols / 2);
  const middle = (rows - 1) >> 1;
  const quarter = rows >> 2;
  // Real maps have the town of the province in the middle, and a small one is cut out so that it stays there.
  const cut = [battlefield.largest[0] - cols, 2 * Math.round((battlefield.largest[1] - rows) / 4)] as const;
  const frontFlag: Spot = [cols - 1 - FRONT - 1, real ? ((battlefield.largest[1] - 1) >> 1) - cut[1] : quarter + random(rows - 2 * quarter)];

  const attacker = attackers[0]!.side;
  const defender = defenders[0]!.side;
  const mirrored = real ? !real.attackersLeft : scenario.sides.indexOf(attacker) > scenario.sides.indexOf(defender);
  const turn = ([col, row]: Spot): Spot => (mirrored ? [cols - 1 - col, row] : [col, row]);

  const flagRow = real ? frontFlag[1] : middle;
  const attackerFlag: Spot = [1, flagRow];
  const rearFlag: Spot = [cols - 2, flagRow];

  /* ---------- Ground ---------- */

  const keyOf = ([col, row]: Spot) => hexKey(fromOffset(col, row));
  const ground = new Map(allHexes(grid).map((hex) => {
    const { col, row } = toOffset(hex);
    const [x, y] = turn([col, row]);
    return [hexKey(hex), real ? real.rows[y + cut[1]]![x + (mirrored ? 0 : cut[0])]! : combat.openGround];
  }));
  for (const { terrain: id, share, size, line, near } of real ? [] : battlefield.ground[terrain] ?? []) {
    const patches = Math.round((share * cols * rows) / size);
    for (let i = 0; i < patches; i++) {
      const from = near === 'defender' ? defenderZone : 0;
      const patch = [fromOffset(from + random(cols - from), random(rows))];
      const heading = random(6);
      while (patch.length < size) {
        // A line goes on from its end in roughly one direction, anything else grows all around.
        const base = line ? patch.at(-1)! : patch[random(patch.length)]!;
        const next = neighbors(base)[line ? (heading + random(2)) % 6 : random(6)]!;
        if (!inGrid(grid, next)) {
          if (line) break;
          continue;
        }
        if (line || !patch.some((hex) => hexKey(hex) === hexKey(next))) patch.push(next);
      }
      for (const hex of patch) ground.set(hexKey(hex), id);
    }
  }
  ground.set(keyOf(attackerFlag), battlefield.flagGround);
  ground.set(keyOf(rearFlag), battlefield.flagGround);
  // The flag in front stands on the province's own ground, so that is what the fight is about. Nobody can hold it in a river.
  if (!real) ground.set(keyOf(frontFlag), like);
  else if (NO_FLAG.includes(ground.get(keyOf(frontFlag))!)) ground.set(keyOf(frontFlag), battlefield.flagGround);

  /* ---------- Units ---------- */

  const taken = new Set<string>();
  const rollCall = ({ id, side, nation, type, number, hp }: CampaignUnit) => ({ id, side, nation, type, number, hp });
  const place = (units: readonly CampaignUnit[], defending: boolean): UnitPlacement[] => {
    const isGun = (unit: CampaignUnit) => battle.unitTypes[unit.type]!.range[0] > 1;
    /** 0 for those in the main line, or on which edge they come, from 1 up. */
    const wingOf = (unit: CampaignUnit) => (defending || isGun(unit) ? 0 : others.indexOf(unit.province) + 1);
    const lines = [units.filter((unit) => !isGun(unit) && wingOf(unit) === 0), units.filter(isGun), units.filter((unit) => wingOf(unit) > 0)] as const;
    return lines.flatMap((line, place) =>
      line.map((unit, i): UnitPlacement => {
        const [back, around] = [place === 1, place === 2];
        const depth = back ? GUNS : around ? FRONT + AHEAD - 1 : FRONT;
        const row = around ? (wingOf(unit) % 2 === 1 ? 0 : rows - 1) : Math.round(((i + 1) * rows) / (line.length + 1) - 0.5);
        const guard = defending && place === 0 && i === line.length >> 1;
        const wanted: Hex = guard
          ? fromOffset(...frontFlag)
          : fromOffset(defending ? cols - 1 - depth : depth, row);
        const { moveClass } = battle.unitTypes[unit.type]!;
        const care = guard ? 0 : defending ? DEFENDER_CARE : ATTACKER_CARE;
        let best: { hex: Hex; score: number } | null = null;
        for (const hex of allHexes(grid)) {
          const { col } = toOffset(hex);
          if (taken.has(hexKey(hex)) || (defending ? col < defenderZone : col > Math.min(around ? FRONT + AHEAD : FRONT, defenderZone - 2))) continue;
          const def = battle.terrain[ground.get(hexKey(hex))!]!;
          if (def.moveCost[moveClass] === undefined) continue;
          const cover = def.cover[moveClass] ?? 0;
          const score = (cover < 0 ? -BAD_GROUND : care * cover) - hexDistance(hex, wanted);
          if (!best || score > best.score) best = { hex, score };
        }
        if (!best) throw new Error(`No place for ${unit.id} on the battlefield of ${province}`);
        taken.add(hexKey(best.hex));
        const { col, row: at } = toOffset(best.hex);
        // Only a province that is held has trenches. The army that comes has left its own behind.
        const dug = defending ? Math.round((battle.combat.control.dugMost * unit.dug) / combat.digDays) : 0;
        return { ...rollCall(unit), dug, at: [col, at] };
      }),
    );
  };
  const units = [...place(armies[0], false), ...place(armies[1], true)];
  const wings = [...attackers, ...defenders].filter((unit) => isWing(world, unit));

  /* ---------- The scenario ---------- */

  const ids = Object.keys(battle.terrain);
  const letter = (i: number) => String.fromCharCode(97 + i);
  return {
    id: province,
    sides: [attacker, defender],
    legend: Object.fromEntries(ids.map((id, i) => [letter(i), id])),
    map: Array.from({ length: rows }, (_, row) =>
      Array.from({ length: cols }, (_, col) =>
        letter(ids.indexOf(ground.get(keyOf(turn([col, row])))!)),
      ).join(''),
    ),
    objectives: [
      { at: turn(attackerFlag), owner: attacker },
      { at: turn(frontFlag), owner: defender },
      { at: turn(rearFlag), owner: defender },
    ],
    units: units.map((unit) => ({ ...unit, at: turn(unit.at) })),
    wings: wings.map((wing) => ({ ...rollCall(wing), calls: callsOf(world, wing) })),
    reserve: reserve.map(rollCall),
    home: { [attacker]: mirrored ? 'right' : 'left', [defender]: mirrored ? 'left' : 'right' },
    limits: { lastTurn: battlefield.turns, holder: defender, giveWay: battlefield.giveWay },
  };
}
