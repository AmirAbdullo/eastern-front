import type { GridSize, Hex } from './hex';

/*
 * Rules data: what the content files provide. Every id is a plain string, so a new nation,
 * unit or terrain is a new entry in data/ and never a change in core/.
 */

export interface TerrainDef {
  /** Movement points to enter, per movement class. A class that is missing cannot enter. */
  readonly moveCost: Readonly<Record<string, number>>;
  /** Added to the defense of a unit standing here, per movement class: 0.5 is +50%. Missing is 0. */
  readonly cover: Readonly<Record<string, number>>;
  /** Added to the attack of a unit attacking into this terrain: -0.4 is -40%. Missing is 0. */
  readonly assault: Readonly<Record<string, number>>;
  /** HP an air wing loses, on average, when it strikes a unit standing here. Without it, only ground fire. */
  readonly antiAir?: number;
}

export interface UnitTypeDef {
  readonly moveClass: string;
  /** What the unit is worth. The AI weighs trades with it. */
  readonly cost: number;
  /** Movement points per turn. */
  readonly movement: number;
  readonly hp: number;
  readonly attack: number;
  readonly defense: number;
  /** Nearest and farthest distance it can attack, and hit back, at. */
  readonly range: readonly [min: number, max: number];
  /**
   * An air wing. It has no place on the battle map: once a turn it strikes any one enemy unit. It
   * cannot be attacked, but the ground shoots back.
   */
  readonly air?: boolean;
}

export interface CombatRules {
  /** HP lost when attack equals defense, at full strength and with average luck. */
  readonly baseDamage: number;
  /** 0.2 means luck moves the damage by up to 20% either way. */
  readonly luck: number;
  /** Share of its attack that a nearly destroyed unit still has. At full HP it has all of it. */
  readonly weakest: number;
  /** A unit that loses at least this share of its HP in one attack falls back. */
  readonly breakAt: number;
  /** Extra HP lost by a unit that has to fall back but cannot. */
  readonly trappedLoss: number;
  /** HP an air wing loses with every strike, where there are no anti-air guns. */
  readonly groundFire: number;
}

export interface Ruleset {
  readonly terrain: Readonly<Record<string, TerrainDef>>;
  readonly unitTypes: Readonly<Record<string, UnitTypeDef>>;
  readonly combat: CombatRules;
}

export interface BattleScenario {
  readonly id: string;
  /** Sides in the order they take their turns. */
  readonly sides: readonly string[];
  /** Which terrain each map character stands for. */
  readonly legend: Readonly<Record<string, string>>;
  /** One string per row, one character per hex. Odd rows sit half a hex to the right. */
  readonly map: readonly string[];
  /** Hexes to hold. Without an owner a hex belongs to nobody until a unit stops on it. */
  readonly objectives: readonly {
    readonly at: readonly [col: number, row: number];
    readonly owner?: string;
  }[];
  readonly units: readonly UnitPlacement[];
  readonly wings?: readonly WingPlacement[];
  /** Without these a battle only ends by flags or destruction. They need exactly two sides. */
  readonly limits?: BattleLimits;
}

export interface BattleLimits {
  /** Once this turn is over, `holder` wins: the attackers have run out of time. */
  readonly lastTurn: number;
  readonly holder: string;
  /** An army that has lost this share of its HP gives way and loses the battle. */
  readonly giveWay: number;
}

export interface UnitPlacement extends WingPlacement {
  /** [column, row], both counted from 0. */
  readonly at: readonly [col: number, row: number];
}

export interface WingPlacement {
  readonly side: string;
  readonly type: string;
  /** For a unit that exists already. Without them it gets the next number and full HP. */
  readonly id?: string;
  /** The country it comes from. Only its name depends on it. */
  readonly nation?: string;
  readonly number?: number;
  readonly hp?: number;
}

/*
 * Game state: plain JSON values only, so it can be saved, loaded and replayed as is.
 */

export interface BattleMap extends GridSize {
  /** Terrain ids, row by row. */
  readonly terrain: readonly string[];
}

export interface Unit {
  readonly id: string;
  readonly side: string;
  readonly nation?: string;
  readonly type: string;
  /** 1, 2, 3... among this side's units of the same type. */
  readonly number: number;
  readonly hex: Hex;
  readonly hp: number;
  readonly movesLeft: number;
  /** True once it has attacked this turn. */
  readonly attacked: boolean;
}

/** An air wing in a battle. */
export interface Wing {
  readonly id: string;
  readonly side: string;
  readonly nation?: string;
  readonly type: string;
  readonly number: number;
  readonly hp: number;
  /** True once it has struck this turn. */
  readonly struck: boolean;
}

export interface Objective {
  readonly hex: Hex;
  /** The side whose unit stopped here last. Passing through does not count. */
  readonly owner: string | null;
}

export interface Victory {
  readonly side: string;
  readonly by: 'objectives' | 'destruction' | 'rout' | 'time';
}

export interface BattleState {
  readonly schema: 2;
  readonly scenarioId: string;
  /** Where the next random number comes from. */
  readonly seed: number;
  /** Goes up by one after every side has moved. */
  readonly turn: number;
  readonly sides: readonly string[];
  readonly activeSide: string;
  readonly map: BattleMap;
  readonly objectives: readonly Objective[];
  readonly units: readonly Unit[];
  readonly wings: readonly Wing[];
  readonly limits:
    | (BattleLimits & {
        /** HP of each army before the first shot. */
        readonly startHp: Readonly<Record<string, number>>;
      })
    | null;
  /** Set when the battle is over. No action is legal after that. */
  readonly victory: Victory | null;
}

export type BattleAction =
  | { readonly type: 'move'; readonly unitId: string; readonly to: Hex }
  | { readonly type: 'attack'; readonly unitId: string; readonly targetId: string }
  | { readonly type: 'strike'; readonly wingId: string; readonly targetId: string }
  | { readonly type: 'endTurn' };

/** What an action caused, in order. The screen shows these; the rules never read them back. */
export type BattleEvent =
  | { readonly type: 'moved'; readonly unitId: string; readonly path: readonly Hex[] }
  | {
      readonly type: 'hit';
      readonly unitId: string;
      readonly byId: string;
      readonly hex: Hex;
      readonly damage: number;
      /** True when this is the target hitting back. */
      readonly counter: boolean;
    }
  /** What the ground did to a wing that struck a unit on this hex. */
  | { readonly type: 'shotAt'; readonly wingId: string; readonly hex: Hex; readonly damage: number }
  | { readonly type: 'trapped'; readonly unitId: string; readonly hex: Hex; readonly damage: number }
  | { readonly type: 'destroyed'; readonly unitId: string }
  | { readonly type: 'retreated'; readonly unitId: string; readonly from: Hex; readonly to: Hex }
  | { readonly type: 'captured'; readonly hex: Hex; readonly side: string }
  | { readonly type: 'turnStarted'; readonly side: string }
  | { readonly type: 'won'; readonly victory: Victory };

export interface ActionResult {
  readonly state: BattleState;
  readonly events: readonly BattleEvent[];
}
