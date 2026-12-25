import type { CampaignState, Order, World } from '../core/campaign/types';
import { frontProvinces } from '../core/campaign/groups';
import { armyIn, isAtWar } from '../core/campaign/world';

/** What a teacher sees of a game: the state, and where the player is looking. */
export interface Desk {
  readonly world: World;
  readonly campaign: CampaignState;
  readonly player: string;
  readonly screen: 'campaign' | 'battle';
  readonly selected: string | null;
  /** How many units wait for an order. */
  readonly chosen: number;
  /** The player has moved or zoomed the map themself. */
  readonly looked: boolean;
  readonly paused: boolean;
  /** The board that is open on top of the map. */
  readonly board: 'production' | 'focuses' | null;
  /** The unit picked on the battle map. */
  readonly pickedInBattle: string | null;
  /** Units without supply. */
  readonly hungry: number;
}

export interface Lesson {
  /** Its texts are `lesson.<id>` and `lesson.<id>.text`. */
  readonly id: string;
  /** What the lesson is about, as a selector: it gets a brass ring. */
  readonly show?: string;
  /** The same for a region on the map. */
  readonly region?: string;
  /** The region to go on with, once that one is picked. */
  readonly then?: string;
  /** Time stops when the lesson begins. The player can start it again. */
  readonly holds?: boolean;
  /** Nothing is picked when the lesson begins: its button is in the panel for the whole front, or a click would send whoever is picked. */
  readonly clears?: boolean;
  /** Only reading: a button leads on. */
  readonly read?: boolean;
  /** The player has done what it asks for, or it no longer matters. */
  done?(desk: Desk): boolean;
}

/** Before the first lesson: the player trains the first unit, not the staff. */
export const opening: Order = { type: 'staff', training: false };

const mine = ({ campaign, player }: Desk, region: string) => armyIn(campaign, region).filter(({ side }) => side === player);
const marching = (desk: Desk, from: string, to: string) => mine(desk, from).some(({ path }) => path.includes(to));
const holds = ({ campaign, player }: Desk, region: string) => campaign.holders[region] === player;
/** The first battle for the city is on or behind them, or the city has fallen without one. */
const fought = (desk: Desk) => desk.campaign.hexBattle !== null || holds(desk, 'rostov');
/** The attack on the city is on, or over. Time that passes without it teaches nothing. */
const underWay = (desk: Desk) => desk.campaign.battles.rostov !== undefined || fought(desk);
const inBattle = ({ campaign }: Desk) => campaign.hexBattle?.state;

/**
 * The guided first quarter of an hour, in the campaign of data/campaigns/rostov.ts. Every lesson asks for one thing and
 * goes on by itself as soon as it is done. Nothing is locked: whoever runs ahead passes the lessons they no longer need.
 */
export const lessons: readonly Lesson[] = [
  { id: 'welcome', read: true, holds: true },
  { id: 'look', holds: true, done: (desk) => desk.looked || underWay(desk) },
  {
    id: 'pick', region: 'krasnodar', holds: true,
    done: (desk) => (desk.selected === 'krasnodar' && desk.chosen > 0) || sent(desk, 'krasnodar'),
  },
  { id: 'attack', region: 'krasnodar', then: 'rostov', holds: true, done: (desk) => sent(desk, 'krasnodar') },
  { id: 'pincer', region: 'stavropol', then: 'rostov', holds: true, done: (desk) => sent(desk, 'stavropol') },
  {
    // With an attack ordered, the next lesson needs the battle that comes of it.
    id: 'time', show: '[data-action=toggle-pause]',
    done: (desk) => underWay(desk) || (!desk.paused && !desk.campaign.units.some(({ side, path }) => side === desk.player && path.includes('rostov'))),
  },
  {
    // Without a battle there is nothing to zoom in on: it was won while time ran, or nobody was sent.
    id: 'zoomIn', region: 'rostov', holds: true, show: '[data-action=fight-battle]',
    done: (desk) => fought(desk) || !desk.campaign.battles.rostov,
  },
  { id: 'battle.pick', done: (desk) => !inBattle(desk) || desk.pickedInBattle !== null || acted(desk) },
  { id: 'battle.act', done: (desk) => !inBattle(desk) || acted(desk) },
  { id: 'battle.end', show: '[data-action=end-turn]', done: (desk) => !inBattle(desk) || endedTurn(desk) },
  { id: 'battle.win', done: (desk) => !inBattle(desk) },
  { id: 'production', show: '[data-action=open-production]', holds: true, done: (desk) => desk.board === 'production' },
  { id: 'lines', holds: true, done: (desk) => desk.board !== 'production' },
  { id: 'train', region: 'stalingrad', holds: true, clears: true, show: '[data-action=train]', done: ({ campaign, player }) => campaign.training.some(({ side }) => side === player) },
  { id: 'take', region: 'rostov', done: (desk) => holds(desk, 'rostov') },
  { id: 'plan', show: '[data-action=organize]', holds: true, clears: true, done: ({ campaign, player }) => campaign.groups.some(({ side }) => side === player) },
  { id: 'finish', region: 'stalino', done: ({ campaign }) => campaign.winner !== null },
  { id: 'over', read: true },
];

/** The army there marches on Rostov or has left, or the attack is on without it. */
function sent(desk: Desk, from: string): boolean {
  return marching(desk, from, 'rostov') || mine(desk, from).length === 0 || underWay(desk);
}

/** In a battle of the campaign, whether the player's first turn is over. The one who attacks moves first. */
function endedTurn(desk: Desk): boolean {
  const state = inBattle(desk);
  return !!state && (state.turn > 1 || (state.sides[0] === desk.player && state.activeSide !== desk.player));
}

/** In a battle of the campaign, whether the player has moved or attacked. */
function acted(desk: Desk): boolean {
  const state = inBattle(desk);
  if (!state) return false;
  const { unitTypes } = desk.world.rules.battle;
  return endedTurn(desk) || state.victory !== null || state.units.some(({ side, attacked, movesLeft, type }) =>
    side === desk.player && (attacked || movesLeft < unitTypes[type]!.movement));
}

/**
 * Where the class stands: `from` is the first lesson that may still be open. Lessons only ever go forward. When the campaign
 * is over, nothing else can be done in it, so only the last one is left.
 */
export function lessonNow(desk: Desk, from: number): number {
  let at = from;
  while (at < lessons.length - 1 && (desk.campaign.winner !== null || lessons[at]!.done?.(desk))) at++;
  return at;
}

/**
 * Which card a lesson shows, by the name of its texts. Whoever leaves a battle for the map is told the way back, and whoever
 * leads another battle later is left alone until it is over.
 */
export function cardOf({ screen }: Desk, index: number): string | null {
  const { id } = lessons[index]!;
  const ofBattle = id.startsWith('battle.');
  if (screen === 'battle') return ofBattle ? id : null;
  return ofBattle ? 'away' : id;
}

/** The region to mark: the second one only while the army in the first one is in the player's hand. */
export function regionOf({ selected, chosen }: Pick<Desk, 'selected' | 'chosen'>, index: number): string | null {
  const { region, then } = lessons[index]!;
  return (then && selected === region && chosen > 0 ? then : region) ?? null;
}

/* ---------- Hints: short advice when something comes up for the first time in any campaign ---------- */

export interface Hint {
  /** Its texts are `hint.<id>` and `hint.<id>.text`. */
  readonly id: string;
  readonly show?: string;
  /** The screen it is for. */
  readonly screen: Desk['screen'];
  when(desk: Desk): boolean;
  /** What it says is no longer true, so it makes room for the next one. */
  over?(desk: Desk): boolean;
}

/** The first one that fits is shown. Each of them once, ever. */
export const hints: readonly Hint[] = [
  { id: 'hexBattle', screen: 'battle', when: ({ campaign }) => campaign.hexBattle !== null },
  {
    id: 'begin', screen: 'campaign', show: '[data-action=toggle-pause]',
    when: ({ campaign, paused }) => campaign.tick === 0 && paused, over: ({ paused }) => !paused,
  },
  {
    id: 'fight', screen: 'campaign',
    when: ({ campaign, player }) => Object.values(campaign.battles).some(({ attacker, defender }) => attacker === player || defender === player),
  },
  { id: 'units', screen: 'campaign', when: ({ chosen, campaign }) => chosen > 0 && campaign.tick > 0 },
  { id: 'supply', screen: 'campaign', when: ({ hungry }) => hungry > 0 },
  {
    id: 'focus', screen: 'campaign', show: '[data-action=open-focuses]',
    when: ({ campaign, player, world }) => campaign.tick > 8 && !!world.scenario.focuses?.[player] &&
      campaign.focus[player]?.current === null && !campaign.industry[player]?.staff.focuses,
    over: ({ campaign, player }) => campaign.focus[player]?.current !== null,
  },
  {
    id: 'armies', screen: 'campaign',
    when: ({ campaign, player, world }) => campaign.tick > 40 && isAtWar(campaign, world, player) &&
      campaign.groups.some(({ side, plan }) => side === player && plan === null) && frontProvinces(campaign, world, player).length > 0,
  },
  { id: 'production', screen: 'campaign', show: '[data-action=open-production]', when: ({ campaign }) => campaign.tick > 120 },
];

export function hintNow(desk: Desk, seen: ReadonlySet<string>): Hint | null {
  return hints.find(({ id, screen, when }) => screen === desk.screen && !seen.has(id) && when(desk)) ?? null;
}
