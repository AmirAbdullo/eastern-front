import { startIndustry } from './industry';
import { FULL_ORG, type World } from './types';
import { createCampaign, pairOf, ticksPerDay } from './world';

/** Something read from a file. Nothing about it is certain until it has been checked. */
type Unchecked = any;

/** How long a turn was in the campaigns of version 2, which had turns. */
const TURN_DAYS: Readonly<Record<string, number>> = { barbarossa: 30, overlord: 14, grandCampaign: 30 };
/** What was in training then would have been ready a turn later. Half a month is about fair. */
const READY_DAYS = 15;

/**
 * Brings the campaign of an older save up to date, one version at a time, and returns null when the version is
 * not known. The result still has to be checked like any other save.
 */
export function migrate(schema: unknown, campaign: Unchecked, worlds: readonly World[]): Unchecked | null {
  switch (schema) {
    case 7:
      return campaign;
    case 6:
      return withFallen(campaign, worlds);
    case 5: {
      const focused = withFocuses(campaign, worlds);
      return focused && migrate(6, focused, worlds);
    }
    case 4: {
      const equipped = withFactories(campaign, worlds);
      return equipped && migrate(5, equipped, worlds);
    }
    case 3:
      return migrate(4, withArmies(campaign), worlds);
    case 2: {
      const inTime = fromTurns(campaign, worlds);
      return inTime && migrate(3, inTime, worlds);
    }
    default:
      return null;
  }
}

/** Until then no country could give up, and only the scenario caught anybody off guard. */
function withFallen(old: Unchecked, worlds: readonly World[]): Unchecked | null {
  const world = worlds.find(({ scenario }) => scenario.id === old.scenarioId);
  return world ? { ...old, schema: 7, fallen: [], caught: createCampaign(world).caught } : null;
}

/** Focus trees start where they do in a new campaign, and every region belongs where the scenario says. */
function withFocuses(old: Unchecked, worlds: readonly World[]): Unchecked | null {
  const world = worlds.find(({ scenario }) => scenario.id === old.scenarioId);
  if (!world) return null;
  const { homes, focus, guarantees } = createCampaign(world);
  const industry = Object.fromEntries(Object.entries(old.industry as Record<string, Unchecked>).map(
    ([side, own]) => [side, { ...own, staff: { ...own.staff, focuses: false } }],
  ));
  return { ...old, schema: 6, homes, focus, guarantees, industry };
}

/** Points a city made could be spent on anything. They become equipment for infantry. */
function withFactories({ points, ...old }: Unchecked, worlds: readonly World[]): Unchecked | null {
  const world = worlds.find(({ scenario }) => scenario.id === old.scenarioId);
  if (!world) return null;
  const { factories, homes } = createCampaign(world);
  const industry = Object.fromEntries(world.scenario.sides.map((side) => {
    const start = startIndustry({ ...old, factories, homes }, world, side);
    const pool: Record<string, number> = { ...start.pool };
    const [kind] = Object.keys(pool);
    if (kind && points[side] > 0) pool[kind]! += Math.round(points[side] / world.rules.industry.equipment[kind]!.cost);
    return [side, { ...start, pool }];
  }));
  return { ...old, schema: 5, factories, industry };
}

/** Units had no armies to belong to. */
function withArmies(old: Unchecked): Unchecked {
  return { ...old, schema: 4, groups: [], units: old.units.map((unit: Unchecked) => ({ ...unit, group: null, byHand: false })) };
}

/** From turns to real time: the date and the map stay, everybody is rested, and a battle that was open is called off. */
function fromTurns(old: Unchecked, worlds: readonly World[]): Unchecked | null {
  const world = worlds.find(({ scenario }) => scenario.id === old.scenarioId);
  const days = TURN_DAYS[old.scenarioId];
  if (!world || !days || old.schema !== 2) return null;
  const { factions = {}, wars } = world.scenario;
  const tick = (old.turn - 1) * days * ticksPerDay(world);
  return {
    schema: 3,
    scenarioId: old.scenarioId,
    seed: old.seed,
    tick,
    owners: old.owners,
    factions,
    wars: wars.map(([a, b]) => pairOf(a, b)),
    units: old.units.map(({ movesLeft, ...unit }: Unchecked) => ({ ...unit, org: FULL_ORG, path: [], covered: 0, dug: 0 })),
    points: old.points,
    training: old.training.map((order: Unchecked) => ({ ...order, ready: tick + READY_DAYS * ticksPerDay(world) })),
    raised: old.raised,
    battles: {},
    hexBattle: null,
    winner: old.winner,
  };
}
