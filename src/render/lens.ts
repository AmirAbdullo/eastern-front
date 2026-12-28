import { airSteps, laneLook, lensLook, minimapLook, outsideLook, type LensLook } from '../../data/lensLook';
import { bytesOf, mapColorOf } from '../../data/mapLook';
import { scorchedAt } from '../core/campaign/doctrine';
import type { CampaignState, CampaignUnit, World } from '../core/campaign/types';
import { areEnemies, areFriends, isWing, provincesWithin, suppliedProvinces } from '../core/campaign/world';
import type { MapMode } from './mapMode';

/*
 * What a map mode says about each province, in one place for the small map and the large one. Everything here is what the rules
 * count with: the chain of supply, the reach of air wings, and the neighbors across the sea.
 */

/** How one province looks. */
export interface Paint extends LensLook {
  /** What the color stands for. In the political mode that is the side that holds it. */
  readonly kind: string;
}

/** It stays the same object until something about it changes. */
export interface Lens {
  readonly mode: MapMode;
  readonly paints: ReadonlyMap<string, Paint>;
  /** Land that is not in the war. */
  readonly outside: Paint;
}

type Looked = Pick<CampaignState, 'holders' | 'homes' | 'factories' | 'factions' | 'wars' | 'units' | 'scorched' | 'tick'>;

/** A color between two others. */
export function blend(from: string, to: string, share: number): string {
  const [a, b] = [bytesOf(from), bytesOf(to)];
  return `#${a.map((part, i) => Math.round(part + (b[i]! - part) * share).toString(16).padStart(2, '0')).join('')}`;
}

const OUTSIDE: Paint = { kind: 'outside', ...outsideLook };
/** In the modes that say nothing about it, it stays as it is. */
const UNTOUCHED: Paint = { ...OUTSIDE, share: 0 };

const paintsOf = (looks: Readonly<Record<string, LensLook>>): Readonly<Record<string, Paint>> =>
  Object.fromEntries(Object.entries(looks).map(([kind, look]) => [kind, { kind, ...look }]));
const paints = {
  terrain: paintsOf(lensLook.terrain), supply: paintsOf(lensLook.supply), naval: paintsOf(lensLook.naval),
};

/** The colors of the reach of wings, the palest first. */
export const airColors = (kind: 'own' | 'enemy' | 'both'): string[] =>
  airSteps.map(([, share]) => blend(lensLook.air.rest!.color, lensLook.air[kind]!.color, share));
const airPaints = Object.fromEntries((['own', 'enemy', 'both'] as const).map((kind) => (
  [kind, airColors(kind).map((color): Paint => ({ kind, color, share: lensLook.air[kind]!.share }))])));
const outOfReach: Paint = { kind: 'rest', ...lensLook.air.rest! };

const politicians = new Map<string, Paint>();
function politicalPaint(side: string): Paint {
  let paint = politicians.get(side);
  if (!paint) politicians.set(side, (paint = { kind: side, color: mapColorOf(side), share: minimapLook.politics }));
  return paint;
}

/** Without a player there is no side to take: whoever holds a province has supply there, or not. */
function supplyKind(state: Looked, world: World, player: string | null, id: string): string {
  const holder = state.holders[id]!;
  const isFed = () => suppliedProvinces(state, world, holder).has(id);
  // Whoever is cut off has bigger worries.
  if (scorchedAt(state, world, id) && isFed()) return 'burned';
  if (player === null || areFriends(state, player, holder)) return isFed() ? 'supplied' : 'cutOff';
  return areEnemies(state, player, holder) && !isFed() ? 'pocket' : 'rest';
}

/** Whose a coast is, for the player. Only provinces with a lane count: from others nobody goes to sea. */
function navalKind(state: Looked, world: World, player: string | null, id: string): string {
  if (!world.scenario.provinces[id]!.sea?.length) return 'inland';
  const holder = state.holders[id]!;
  if (player === null) return 'neutral';
  return areFriends(state, player, holder) ? 'own' : areEnemies(state, player, holder) ? 'enemy' : 'neutral';
}

/** How many wings of each side stand where, as text, so that two lists can be compared. */
const bases = new WeakMap<readonly CampaignUnit[], string>();
function basesOf({ units }: Looked, world: World): string {
  let text = bases.get(units);
  if (text === undefined) {
    text = units.filter((unit) => isWing(world, unit)).map(({ side, province }) => `${side} ${province}`).toSorted().join();
    bases.set(units, text);
  }
  return text;
}

function airPaintsOf(state: Looked, world: World, player: string | null): Map<string, Paint> {
  const [own, enemy] = [new Map<string, number>(), new Map<string, number>()];
  for (const base of basesOf(state, world).split(',')) {
    if (base === '') continue;
    const [side, province] = base.split(' ') as [string, string];
    // Without a player, all wings count the same.
    const count = player === null || areFriends(state, player, side) ? own : areEnemies(state, player, side) ? enemy : null;
    if (count) for (const id of provincesWithin(world, province, world.rules.combat.airRange)) count.set(id, (count.get(id) ?? 0) + 1);
  }
  return new Map(Object.keys(state.holders).map((id) => {
    const [ours, theirs] = [own.get(id) ?? 0, enemy.get(id) ?? 0];
    if (ours + theirs === 0) return [id, outOfReach];
    const kind = theirs === 0 ? 'own' : ours === 0 ? 'enemy' : 'both';
    return [id, airPaints[kind]![airSteps.findLastIndex(([wings]) => ours + theirs >= wings)]!];
  }));
}

/** What a mode depends on. As long as all of it is the same, so is the lens. */
function sourcesOf(mode: MapMode, state: Looked, world: World, player: string | null): readonly unknown[] {
  const { holders, homes, factories, factions, wars, scorched } = state;
  switch (mode) {
    case 'political': return [holders];
    case 'terrain': return [];
    case 'supply': return [holders, homes, factories, factions, wars, scorched, player];
    case 'air': return [factions, wars, player, basesOf(state, world)];
    case 'naval': return [holders, factions, wars, player];
  }
}

function makeLens(mode: MapMode, state: Looked, world: World, player: string | null): Lens {
  const each = (paint: (id: string) => Paint) => new Map(Object.keys(world.scenario.provinces).map((id) => [id, paint(id)]));
  switch (mode) {
    case 'political': return { mode, outside: UNTOUCHED, paints: each((id) => politicalPaint(state.holders[id]!)) };
    case 'terrain': return { mode, outside: UNTOUCHED, paints: each((id) => paints.terrain[world.scenario.provinces[id]!.terrain] ?? UNTOUCHED) };
    case 'supply': return { mode, outside: OUTSIDE, paints: each((id) => paints.supply[supplyKind(state, world, player, id)]!) };
    case 'air': return { mode, outside: OUTSIDE, paints: airPaintsOf(state, world, player) };
    case 'naval': return { mode, outside: OUTSIDE, paints: each((id) => paints.naval[navalKind(state, world, player, id)]!) };
  }
}

/** The last one of each mode. */
const known = new Map<MapMode, { readonly from: readonly unknown[]; readonly lens: Lens }>();

/** What each province looks like in a mode. */
export function lensOf(mode: MapMode, state: Looked, world: World, player: string | null): Lens {
  const from = [world.scenario, world.rules, ...sourcesOf(mode, state, world, player)];
  const last = known.get(mode);
  if (last && from.every((part, i) => part === last.from[i])) return last.lens;
  const lens = makeLens(mode, state, world, player);
  known.set(mode, { from, lens });
  return lens;
}

/** The one that a scene is seen through, or null when it shows who holds what, as the large map does by itself. */
export function lensFor({ mode, state, world, player }: {
  readonly mode?: MapMode; readonly state: Looked; readonly world: World; readonly player: string | null;
}): Lens | null {
  return mode === undefined || mode === 'political' ? null : lensOf(mode, state, world, player);
}

export type LaneKind = keyof typeof laneLook;

/** Whose a sea lane is: that of whoever holds both ends. */
export function laneKind({ paints: ends }: Lens, a: string, b: string): LaneKind {
  const [one, other] = [ends.get(a)?.kind, ends.get(b)?.kind];
  return one === other && (one === 'own' || one === 'enemy') ? one : 'others';
}
