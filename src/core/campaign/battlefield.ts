import { allHexes, fromOffset, hexDistance, hexKey, inGrid, neighbors, toOffset, type Hex } from '../hex';
import { nextRandom } from '../random';
import type { BattleScenario, UnitPlacement } from '../types';
import type { CampaignUnit, World } from './types';
import { isWing, onGround, regionDef } from './world';

type Spot = readonly [col: number, row: number];

/** Columns between an army's front line and its edge of the map. */
const FRONT = 4;
const GUNS = 2;
/** How many hexes of detour a defender accepts for +100% defense. Attackers just come as they are. */
const DEFENDER_CARE = 4;
const ATTACKER_CARE = 0.5;
/** And the detour to stay out of ground that makes a unit easier to hit, like a river. */
const BAD_GROUND = 5;

/**
 * Turns a clash into a battle: a map made from the region's ground, with the real units on it.
 * Air wings have no place on it, but come along. The same seed gives the same map. The side that comes first in the scenario stands on the left.
 */
export function buildBattlefield(
  { scenario, rules }: World,
  attackers: readonly CampaignUnit[],
  defenders: readonly CampaignUnit[],
  region: string,
  seed: number,
): BattleScenario {
  const { battlefield, clash, battle, stackLimit } = rules;
  const world = { scenario, rules };
  const armies = [onGround(world, attackers), onGround(world, defenders)] as const;
  const { terrain } = regionDef(world, region);
  const random = (below: number): number => {
    const roll = nextRandom(seed);
    seed = roll.seed;
    return Math.floor(roll.value * below);
  };

  // A few units would only look for each other on a big map.
  const crowd = Math.max(armies[0].length, armies[1].length) / stackLimit;
  const [cols, rows] = ([0, 1] as const).map((i) =>
    Math.round(battlefield.smallest[i] + (battlefield.largest[i] - battlefield.smallest[i]) * crowd),
  ) as [number, number];
  const grid = { cols, rows };

  // Everything below has the attackers on the left. The last step mirrors it if they come from the right.
  const defenderZone = Math.ceil(cols / 2);
  const middle = (rows - 1) >> 1;
  const attackerFlag: Spot = [1, middle];
  const rearFlag: Spot = [cols - 2, middle];
  const quarter = rows >> 2;
  const frontFlag: Spot = [cols - 1 - FRONT - 1, quarter + random(rows - 2 * quarter)];

  /* ---------- Ground ---------- */

  const ground = new Map(allHexes(grid).map((hex) => [hexKey(hex), clash.openGround]));
  for (const { terrain: id, share, size, line, near } of battlefield.ground[terrain] ?? []) {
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
  const keyOf = ([col, row]: Spot) => hexKey(fromOffset(col, row));
  ground.set(keyOf(attackerFlag), battlefield.flagGround);
  ground.set(keyOf(rearFlag), battlefield.flagGround);
  // The flag in front stands on the region's own ground, so that is what the fight is about.
  ground.set(keyOf(frontFlag), terrain);

  /* ---------- Units ---------- */

  const taken = new Set<string>();
  const place = (units: readonly CampaignUnit[], defending: boolean): UnitPlacement[] => {
    const isGun = (unit: CampaignUnit) => battle.unitTypes[unit.type]!.range[0] > 1;
    const lines = [units.filter((unit) => !isGun(unit)), units.filter(isGun)] as const;
    return lines.flatMap((line, back) =>
      line.map((unit, i): UnitPlacement => {
        const depth = back ? GUNS : FRONT;
        const row = Math.round(((i + 1) * rows) / (line.length + 1) - 0.5);
        const guard = defending && !back && i === line.length >> 1;
        const wanted: Hex = guard
          ? fromOffset(...frontFlag)
          : fromOffset(defending ? cols - 1 - depth : depth, row);
        const { moveClass } = battle.unitTypes[unit.type]!;
        const care = guard ? 0 : defending ? DEFENDER_CARE : ATTACKER_CARE;
        let best: { hex: Hex; score: number } | null = null;
        for (const hex of allHexes(grid)) {
          const { col } = toOffset(hex);
          if (taken.has(hexKey(hex)) || (defending ? col < defenderZone : col > FRONT)) continue;
          const def = battle.terrain[ground.get(hexKey(hex))!]!;
          if (def.moveCost[moveClass] === undefined) continue;
          const cover = def.cover[moveClass] ?? 0;
          const score = (cover < 0 ? -BAD_GROUND : care * cover) - hexDistance(hex, wanted);
          if (!best || score > best.score) best = { hex, score };
        }
        if (!best) throw new Error(`No place for ${unit.id} on the battlefield of ${region}`);
        taken.add(hexKey(best.hex));
        const { col, row: at } = toOffset(best.hex);
        const { id, side, nation, type, number, hp } = unit;
        return { id, side, nation, type, number, hp, at: [col, at] };
      }),
    );
  };
  const units = [...place(armies[0], false), ...place(armies[1], true)];
  const wings = [...attackers, ...defenders].filter((unit) => isWing(world, unit));

  /* ---------- The scenario ---------- */

  const attacker = attackers[0]!.side;
  const defender = defenders[0]!.side;
  const mirrored = scenario.sides.indexOf(attacker) > scenario.sides.indexOf(defender);
  const turn = ([col, row]: Spot): Spot => (mirrored ? [cols - 1 - col, row] : [col, row]);
  const ids = Object.keys(battle.terrain);
  const letter = (i: number) => String.fromCharCode(97 + i);
  return {
    id: region,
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
    wings: wings.map(({ id, side, nation, type, number, hp }) => ({ id, side, nation, type, number, hp })),
    limits: { lastTurn: battlefield.turns, holder: defender, giveWay: battlefield.giveWay },
  };
}
