import type { BattleAction, BattleEvent, BattleState, Ruleset } from '../types';

/*
 * Campaign data: what the content files provide. As in battles, every id is a plain string.
 */

export interface RegionDef {
  /** The side its people are on. That side can train units here, others cannot. */
  readonly home: string;
  /** The side that holds it at the start, when that is not its home side: an occupied country. */
  readonly holder?: string;
  /** The country whose units are raised here. Without one, units go by the name of their side. */
  readonly nation?: string;
  /** Terrain id from the ruleset: the ground a clash here is fought on. */
  readonly terrain: string;
  /** The only unit types its city can train. Without this, all of them. */
  readonly trains?: readonly string[];
  /** Production points a turn. A region with output has a city, which is also a source of supply. */
  readonly output?: number;
  readonly neighbors: readonly string[];
  /** Those of its neighbors that are across the water. */
  readonly sea?: readonly string[];
}

export interface CampaignScenario {
  readonly id: string;
  /** Sides in the order they take their turns. */
  readonly sides: readonly string[];
  /** Sides that fight together. They win together, but each keeps to its own regions. */
  readonly partners?: readonly string[];
  /** First day, as year-month-day, and how far each turn moves the calendar. */
  readonly startDate: string;
  readonly daysPerTurn: number;
  /** Sides with the ships to land on an enemy coast. Without this, everybody can. */
  readonly landings?: readonly string[];
  /** A side wins as soon as it holds all of these, or its partners hold what it does not. */
  readonly goals: Readonly<Record<string, readonly string[]>>;
  /** If nobody has won when this turn is over, this side has. It can do without goals. */
  readonly deadline?: { readonly turn: number; readonly winner: string };
  /** Points a side gets every turn from a date on, whatever it holds. More than one adds up. */
  readonly aid?: readonly { readonly side: string; readonly from: string; readonly points: number }[];
  readonly regions: Readonly<Record<string, RegionDef>>;
  /** Units at the start: how many of each type stand in a region, for the side that holds it. */
  readonly armies: Readonly<Record<string, Readonly<Record<string, number>>>>;
  /** Whose units they are, where it is not the region's own country that defends it. */
  readonly troops?: Readonly<Record<string, string>>;
  /** A side that is caught off guard: its first units are not at full strength and slow to react. */
  readonly surprised?: {
    readonly side: string;
    /** HP of its units at the start. */
    readonly hp: number;
    /** Most march points its units have in its first turns, and how many turns that lasts. */
    readonly movement: number;
    readonly turns: number;
  };
}

export interface CampaignRules {
  /** Unit types, terrain and the damage formula are the same as in battles. */
  readonly battle: Ruleset;
  /** March points a turn, per unit type. */
  readonly movement: Readonly<Record<string, number>>;
  /** March points to enter a region that is already ours, and one that is not. */
  readonly enterOwn: number;
  readonly enterEnemy: number;
  /** The same for any region across the water. */
  readonly enterSea: number;
  /** Most units one region can hold on the ground, and most air wings on top of those. */
  readonly stackLimit: number;
  readonly wingLimit: number;
  /** Most units a city can train at a time. */
  readonly trainLimit: number;
  /** Share of its output a city gives to a side it does not belong to. */
  readonly capturedOutput: number;
  /** HP a supplied unit wins back in a turn without marching or attacking. */
  readonly restHp: number;
  /** HP a unit without supply loses each turn. */
  readonly hungerHp: number;
  readonly clash: {
    /** An army gives way once it has lost this share of its HP. */
    readonly giveWay: number;
    /** Chance that a hit finds the defenders in the region's terrain. Otherwise they stand in the open. */
    readonly inCover: number;
    /** Up to this share of an army's shots go wide. How many is drawn per clash, so upsets happen. */
    readonly confusion: number;
    /**
     * How much harder the ground hits wings than in one strike. A battle that is played takes more
     * turns than a clash has rounds, and wings are shot at in every one.
     */
    readonly flak: number;
    /** Terrain the attackers stand on, and whatever a battle map has nothing else for. */
    readonly openGround: string;
  };
  readonly battlefield: BattlefieldRules;
}

/** How a region turns into a battle map. */
export interface BattlefieldRules {
  /** Columns and rows for the smallest armies, and for full ones. */
  readonly smallest: readonly [cols: number, rows: number];
  readonly largest: readonly [cols: number, rows: number];
  /** The attackers have this many turns. */
  readonly turns: number;
  /** Like `clash.giveWay`, for battles that are played. */
  readonly giveWay: number;
  /** Terrain under the flags at the back of each army. */
  readonly flagGround: string;
  /** What lies on the open ground, per terrain of the region. Later patches cover earlier ones. */
  readonly ground: Readonly<Record<string, readonly GroundPatch[]>>;
}

export interface GroundPatch {
  readonly terrain: string;
  /** About how much of the map it covers, and how many hexes one patch has. */
  readonly share: number;
  readonly size: number;
  /** A long thin patch, like a stream. */
  readonly line?: boolean;
  /** Only where the defenders stand. */
  readonly near?: 'defender';
}

/** Everything about a campaign that never changes while it is played. */
export interface World {
  readonly scenario: CampaignScenario;
  readonly rules: CampaignRules;
}

/*
 * Campaign state: plain JSON values only.
 */

/**
 * Units of one side in the same region are an army. There is no separate army object. Air wings
 * belong to it like the rest, but cannot take or hold a region without units on the ground.
 */
export interface CampaignUnit {
  readonly id: string;
  readonly side: string;
  readonly nation: string;
  readonly type: string;
  /** 1, 2, 3... among its country's units of the same type. */
  readonly number: number;
  readonly region: string;
  readonly hp: number;
  readonly movesLeft: number;
}

export interface TrainingOrder {
  readonly side: string;
  readonly region: string;
  readonly unitType: string;
}

export interface CampaignState {
  readonly schema: 2;
  readonly scenarioId: string;
  readonly seed: number;
  readonly turn: number;
  readonly sides: readonly string[];
  readonly activeSide: string;
  /** Who holds each region. */
  readonly owners: Readonly<Record<string, string>>;
  readonly units: readonly CampaignUnit[];
  /** Unspent production points per side. */
  readonly points: Readonly<Record<string, number>>;
  /** Units in training. They arrive at the start of their side's next turn. */
  readonly training: readonly TrainingOrder[];
  /** How many units of each type a country has had, for their numbers. Keys are "nation type". */
  readonly raised: Readonly<Record<string, number>>;
  /** The battle being played right now. Until it is settled, nothing else can happen. */
  readonly battle: CampaignBattle | null;
  /** The side that took the last goal, or that held out. No action is legal after that. */
  readonly winner: string | null;
}

export interface CampaignBattle {
  readonly region: string;
  readonly attackerIds: readonly string[];
  readonly state: BattleState;
}

export type CampaignAction =
  /** Units of one army march to a region that no enemy stands in. Wings on their own only move between own regions. */
  | { readonly type: 'march'; readonly unitIds: readonly string[]; readonly to: string }
  /** Units of one army attack a neighboring region, and move in if they win. */
  | { readonly type: 'attack'; readonly unitIds: readonly string[]; readonly region: string }
  /** The same attack, but played as a battle: `fight` sets it up, and `settle` carries over the result. */
  | { readonly type: 'fight'; readonly unitIds: readonly string[]; readonly region: string }
  | { readonly type: 'battle'; readonly action: BattleAction }
  | { readonly type: 'settle' }
  | { readonly type: 'train'; readonly region: string; readonly unitType: string }
  | { readonly type: 'endTurn' };

export type CampaignEvent =
  | { readonly type: 'battle'; readonly events: readonly BattleEvent[] }
  | {
      readonly type: 'marched';
      readonly side: string;
      readonly unitIds: readonly string[];
      readonly path: readonly string[];
    }
  | { readonly type: 'captured'; readonly side: string; readonly region: string }
  | {
      readonly type: 'clashed';
      readonly from: string;
      readonly region: string;
      readonly attacker: ClashLosses;
      readonly defender: ClashLosses;
      readonly won: boolean;
      /** Where the beaten defenders went. Those without a place to go are gone. */
      readonly retreatedTo: readonly string[];
      readonly trapped: number;
    }
  | {
      readonly type: 'starved';
      readonly side: string;
      readonly region: string;
      readonly hp: number;
      readonly destroyed: number;
    }
  | { readonly type: 'ordered'; readonly region: string; readonly unitType: string }
  | {
      readonly type: 'arrived';
      readonly side: string;
      readonly region: string;
      readonly unitType: string;
    }
  /** A side starts to get aid, or gets more than before: this much every turn. */
  | { readonly type: 'aid'; readonly side: string; readonly points: number }
  | { readonly type: 'turnStarted'; readonly side: string; readonly income: number }
  | { readonly type: 'won'; readonly side: string };

export interface ClashLosses {
  readonly side: string;
  readonly units: number;
  /** HP lost in the fight, and units that were destroyed in it. */
  readonly hp: number;
  readonly destroyed: number;
}

export interface CampaignResult {
  readonly state: CampaignState;
  readonly events: readonly CampaignEvent[];
}
