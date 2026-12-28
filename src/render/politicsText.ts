import {
  campsOf, causesOf, changeRule, endOfCrisis, exhaustionOf, isNextTo, leverageOf, resistProblem, rivalOf, wayOf, type Cause,
} from '../core/campaign/ideology';
import { enemiesOf } from '../core/campaign/politics';
import { sumOf } from '../core/campaign/prisoners';
import type { AdviserDef, Amounts, CampaignEvent, CampaignState, Ideology, World } from '../core/campaign/types';
import { areFriends, dayOf, isThere, pairOf, ruleOf, ticksPerDay } from '../core/campaign/world';
import { t } from '../text';
import { countDays, shortDate } from './campaignText';
import { named } from './named';

/*
 * The words and numbers of the ideology system, for every place that shows them: the board of the government, the panel, the ledger
 * and the questions before a big step. All numbers come from the rules, and what a step leads to is found out by trying it.
 */

const SIGNED = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1, minimumFractionDigits: 1, signDisplay: 'exceptZero' });
const EXACT = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
/** Less than this a month is nothing that a player could see. */
const STILL = 0.05;

export const list = (items: readonly string[]): string => new Intl.ListFormat('en-GB').format(items);
export const signed = (by: number): string => SIGNED.format(by).replace('-', '−');
/** With a decimal place, because 49.6% is no majority. */
export const exact = (share: number): string => EXACT.format(share);
export const isStill = (by: number): boolean => Math.abs(by) < STILL;
export const monthText = (by: number): string => (isStill(by) ? t('politics.steady') : t('politics.month', { by: signed(by) }));
export const ideologyName = (id: Ideology): string => t(`ideology.${id}`);
/** At the start of a line. */
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
export const dateOn = (world: World, tick: number): string => shortDate(dayOf(world, Math.ceil(tick)));
export const goodsText = (goods: Amounts): string => list(Object.entries(goods).map(([kind, count]) => `${count} ${t(`line.${kind}`).toLowerCase()}`));

/** For places with little room. Always rounded down, so that nobody reads 50% where there is no majority yet. */
export const whole = (share: number): number => Math.floor(share);

/* ---------- How it stands ---------- */

export type Hold = 'fallen' | 'war' | 'crisis' | 'unrest' | 'shaky' | 'held' | 'firm';

/** How well a government sits. */
export function holdOf(state: CampaignState, world: World, side: string): Hold {
  const own = state.politics[side]!;
  if (state.fallen.includes(side)) return 'fallen';
  if (own.war) return 'war';
  if (own.crisis) return 'crisis';
  if (own.unrest > state.tick) return 'unrest';
  if (own.support[rivalOf(own)] >= world.rules.politics.push) return 'shaky';
  return own.support[own.rule] >= world.rules.politics.majority ? 'firm' : 'held';
}

/** Whether a government will fight the majority. One of the computer does so if it can, and the player only when they say so. */
export const willFight = (state: CampaignState, world: World, side: string, player: string | null): boolean =>
  side !== player && resistProblem(state, world, side) === null && state.politics[side]!.support[ruleOf(state, side)] >= world.rules.politics.stand;

/** How the crisis of a country will end as things are, in a sentence. */
export function crisisText(state: CampaignState, world: World, side: string, player: string): string {
  const { rule, support, crisis } = state.politics[side]!;
  const { to, until } = crisis!;
  const ideology = ideologyName(to);
  if (willFight(state, world, side, player)) return t('politics.crisis.fights', { ideology, have: exact(support[rule]) });
  return t('politics.crisis.text', {
    date: dateOn(world, until), days: countDays((until - state.tick) / ticksPerDay(world)), ideology, way: t(`way.${endOfCrisis(state, world, side, to)}`),
  });
}

export function causeText({ id, about = '' }: Pick<Cause, 'id' | 'about'>): string {
  return t(`cause.${id}`, id === 'adviser' ? { adviser: t(`adviser.${about}`) } : { side: about && named(about) });
}

/** What moves the support in a country, the strongest first. What nobody would notice is left out. */
export const reasonsFor = (state: CampaignState, world: World, side: string): Cause[] =>
  causesOf(state, world, side).filter(({ by }) => !isStill(by)).toSorted((a, b) => Math.abs(b.by) - Math.abs(a.by));

/** How far a country is on the way to asking for peace at any price: 1 is there. */
export const tiredOf = (state: CampaignState, world: World, side: string): number => exhaustionOf(state, world, side) / world.rules.politics.exhaustion.broken;

/** What an adviser does, in numbers. */
export function adviserFacts({ drift = {}, production, trust, shield, calm, reach }: AdviserDef): string[] {
  const percent = (share: number) => `${share > 0 ? '+' : '−'}${Math.round(Math.abs(share) * 100)}%`;
  return [
    ...Object.entries(drift).map(([id, by]) => capital(t('adviserFact.drift', { ideology: ideologyName(id as Ideology), by: signed(by) }))),
    ...(shield ? [t('adviserFact.shield', { by: percent(-shield) })] : []),
    ...(calm ? [t('adviserFact.calm', { by: percent(-calm) })] : []),
    ...(reach ? [t('adviserFact.reach', { by: percent(reach) })] : []),
    ...(production ? [t('adviserFact.production', { by: percent(production) })] : []),
    ...(trust ? [t('adviserFact.trust', { by: String(trust).replace('-', '−') })] : []),
  ];
}

/* ---------- Influence abroad ---------- */

export interface LeveragePart {
  readonly id: 'size' | 'far' | 'trust' | 'envoy' | 'shield' | 'great';
  /** A share for the first, and for the others what it is multiplied by. */
  readonly by: number;
}

/** What the influence of one country in another one is made of. Each part is found by asking the rules again without it. */
export function leverageParts(state: CampaignState, world: World, by: string, on: string): LeveragePart[] {
  const without = (more: Partial<CampaignState>): number => leverageOf({ ...state, ...more }, world, by, on);
  const nobody = (side: string) => ({ politics: { ...state.politics, [side]: { ...state.politics[side]!, advisers: [] } } });
  const now = leverageOf(state, world, by, on);
  const part = (rest: number): number => (rest === 0 ? 1 : now / rest);
  const { campaign, resist } = world.rules.politics;
  const factors: LeveragePart[] = [
    { id: 'far', by: areFriends(state, by, on) || isNextTo(state, world, by, on) ? 1 : campaign.far },
    { id: 'trust', by: part(without({ trust: { ...state.trust, [pairOf(by, on)]: 0 } })) },
    { id: 'envoy', by: part(without(nobody(by))) },
    { id: 'shield', by: part(without(nobody(on))) },
    { id: 'great', by: world.scenario.majors?.includes(on) ? resist : 1 },
  ];
  const size = now / factors.reduce((all, factor) => all * factor.by, 1);
  return [{ id: 'size', by: size }, ...factors.filter((factor) => Math.abs(factor.by - 1) >= 0.005)];
}

/* ---------- What a change of government leads to ---------- */

export interface Change {
  /** How it comes about, in full sentences. */
  readonly lines: readonly string[];
  /** Whether what follows only comes when a civil war is won. */
  readonly isWar: boolean;
  readonly follows: readonly string[];
}

/** What the player should know before another government comes in. The rules are asked what they would do, and nothing is changed. */
export function changeOf(state: CampaignState, world: World, side: string, to: Ideology): Change {
  const { civilWar, unrest } = world.rules.politics;
  const own = state.politics[side]!;
  const way = wayOf(state, world, side, to);
  const events: CampaignEvent[] = [];
  const after = changeRule(state, world, side, to, way, events);
  const lines = [t(`reform.way.${way}`, { days: countDays(civilWar.days), output: lossOf(civilWar.output), loss: Math.round(civilWar.loss * 100) })];
  if (way === 'civilWar') {
    const war = { to, since: state.tick, until: state.tick, help: {} };
    const camps = campsOf({ ...state, politics: { ...state.politics, [side]: { ...own, war } } }, world, side);
    lines.push(t(sumOf(camps) >= 0 ? 'reform.odds.yes' : 'reform.odds.no'));
  }
  return { lines, isWar: way === 'civilWar', follows: [...(unrest[way] > 0 ? [t('reform.unrest', { days: countDays(unrest[way]) })] : []), ...changes(state, after, world, side, events)] };
}

function changes(before: CampaignState, after: CampaignState, world: World, side: string, events: readonly CampaignEvent[]): string[] {
  const faction = before.factions[side];
  const peace = events.flatMap((event) => (event.type !== 'peace' ? [] : event.side === side ? [[event.with, event.terms] as const] : event.with === side ? [[event.side, event.terms] as const] : []));
  const enemies = enemiesOf(after, side).filter((id) => isThere(after, world, id));
  const [plan, then] = [before.focus[side]?.current, after.focus[side]?.current];
  const pending = (state: CampaignState): number => (state.story[side]?.pending.length ?? 0) + (state.story[side]?.open.length ?? 0);
  const promises = (state: CampaignState): number => state.guarantees.filter((one) => one.startsWith(`${side}|`)).length;
  const gone = before.politics[side]!.advisers.filter(({ id }) => !after.politics[side]!.advisers.some((one) => one.id === id));
  const fought = (world.scenario.majors ?? []).filter((id) => id !== side && isThere(after, world, id) && after.attackers[pairOf(id, side)] !== undefined);
  const names = (sides: readonly string[]): string => list(sides.map((id) => named(id)));
  return [
    ...(faction === undefined ? [] : [t(after.factions[side] === faction ? 'reform.stays' : 'reform.left', { faction: t(`faction.${faction}`) })]),
    ...(['lines', 'before'] as const).flatMap((terms) => {
      const sides = peace.filter(([, how]) => how === terms).map(([other]) => other);
      return sides.length > 0 ? [t(`reform.peace.${terms}`, { sides: names(sides) })] : [];
    }),
    ...(enemies.length > 0 ? [t('reform.wars', { sides: names(enemies) })] : []),
    ...(plan && !then ? [t('reform.focus', { focus: t(`focus.${plan}`) })] : []),
    ...(pending(after) < pending(before) ? [t('reform.plans')] : []),
    ...(promises(after) < promises(before) ? [t('reform.guarantees')] : []),
    ...(before.influence.some(({ by }) => by === side) ? [t('reform.campaigns')] : []),
    ...(gone.length > 0 ? [t('reform.advisers', { advisers: list(gone.map(({ id }) => t(`adviser.${id}`))) })] : []),
    ...(fought.length > 0 ? [t('reform.victory', { sides: names(fought) })] : []),
  ];
}

/** What is missing from a share, in percent. */
export const lossOf = (share: number): number => Math.round((1 - share) * 100);
