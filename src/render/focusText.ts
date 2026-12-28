import { isOpinion } from '../core/campaign/focus';
import type { FocusCondition, FocusDef, FocusEffect, World } from '../core/campaign/types';
import { t } from '../text';
import { longDate } from './campaignText';
import { dealTitle } from './dealText';
import { named } from './named';

const list = (items: readonly string[]): string => new Intl.ListFormat('en-GB').format(items);

const amounts = (prefix: string, table: Readonly<Record<string, number>>): string =>
  list(Object.keys(table).map((id) => `${minus(table[id]!)} ${t(`${prefix}.${id}`).toLowerCase()}`));

const minus = (count: number): string => String(count).replace('-', '−');

const signed = (by: number): string => `${by > 0 ? '+' : '−'}${Math.abs(by)}`;

/** The countries whose decisions other countries ask for have a tree of their own name. */
const decisionOf = (side: string, ...parts: string[]): string => t(['decision', side, ...parts].join('.'));

/** What an effect does, in a few words. The countries in it can show with their flags. */
export function effectText(effect: FocusEffect): string {
  switch (effect.type) {
    case 'boost': {
      const { stat, by, units } = effect;
      const percent = `${by > 0 ? '+' : '−'}${Math.round(Math.abs(by) * 100)}%`;
      if (!units) return t(`boost.${stat}`, { percent });
      return t('boost.for', { boost: t(`boost.${stat}`, { percent }), units: list(units.map((id) => t(`unit.${id}`).toLowerCase())) });
    }
    case 'factories':
      return t(effect.count === 1 ? 'effect.factory' : 'effect.factories', { count: effect.count });
    case 'resources':
      return t('effect.resources', { amounts: amounts('resource', effect.amounts) });
    case 'equipment':
{
      const signs = [1, -1].map((sign) => Object.fromEntries(Object.entries(effect.amounts).flatMap(([id, count]) => (count * sign > 0 ? [[id, count * sign]] : []))));
      const [more, less] = [amounts('line', signs[0]!), amounts('line', signs[1]!)];
      return [...(more ? [t('effect.equipment', { amounts: more })] : []), ...(less ? [t('effect.equipmentLost', { amounts: less })] : [])].join('. ');
    }
    case 'units':
      return t('effect.units', { count: effect.count, type: t(`unit.${effect.unitType}`).toLowerCase() });
    case 'send': {
      const less = Object.values(effect.equipment).every((count) => count < 0);
      const goods = less ? Object.fromEntries(Object.entries(effect.equipment).map(([id, count]) => [id, -count])) : effect.equipment;
      return t(less ? 'effect.sendLess' : 'effect.send', { amounts: amounts('line', goods), sides: list(effect.to.map((id) => named(id))) });
    }
    case 'war':
      return t('effect.war', { side: named(effect.on) });
    case 'annex':
      return t('effect.annex', { side: named(effect.side) });
    case 'take':
    {
      const regions = list(effect.regions.map((id) => t(`region.${id}`)));
      return effect.to ? t('effect.give', { regions, side: named(effect.to) }) : t('effect.take', { regions });
    }
    case 'invite':
      return t('effect.invite', { side: named(effect.side), faction: t(`faction.${effect.faction}`) });
    case 'join':
      return t('effect.join', { faction: t(`faction.${effect.faction}`) });
    case 'enterWars':
      return t('effect.enterWars', { side: named(effect.with) });
    case 'ships':
      return t('effect.ships');
    case 'alert':
      return t('effect.alert');
    case 'trust':
      return t('effect.trust', { side: named(effect.side), by: signed(effect.by) });
    case 'sway':
    case 'drift':
      return t(`effect.${effect.type}`, { ideology: t(`ideology.${effect.ideology}`), by: signed(effect.by) });
    case 'regime':
      return t('effect.regime', { ideology: t(`ideology.${effect.ideology}`), way: t(`way.${effect.way}`) });
    case 'aim':
      return t('effect.aim', { regions: list(effect.cities.map((id) => t(`region.${id}`))) });
    case 'propose':
      return t('effect.propose', { side: named(effect.to), deal: dealTitle(effect.deal) });
    case 'finish':
      return t('effect.finish', { focus: t(`focus.${effect.focus}`) });
    case 'as':
      return t('effect.as', { side: named(effect.side), effect: effectText(effect.effect) });
    case 'guarantee':
      return t('effect.guarantee', { side: named(effect.side) });
  }
}

/** What has to be so for `own`, a side. */
export function conditionText(condition: FocusCondition, own: string): string {
  switch (condition.type) {
    case 'chose': {
      const { side = own, decision, option } = condition;
      return t('when.chose', { decision: decisionOf(side, decision), option: decisionOf(side, decision, option) });
    }
    case 'trust':
      return t('when.trust', { side: named(condition.side), least: minus(condition.atLeast) });
    case 'friends':
      return t('when.friends', { side: named(condition.side) });
    case 'not': {
      const { of } = condition;
      if (of.type !== 'chose') return t('when.not', { condition: conditionText(of, own) });
      const { side = own, decision, option } = of;
      return t('when.notChose', { decision: decisionOf(side, decision), option: decisionOf(side, decision, option) });
    }
    case 'any':
      return new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(condition.of.map((one) => conditionText(one, own)));
    case 'date':
      return t('when.date', { date: longDate(condition.from) });
    case 'atWar':
      if (condition.who) return t('when.atWarOther', { who: named(condition.who), side: condition.on ? named(condition.on) : '' });
      return condition.on ? t('when.atWarWith', { side: named(condition.on) }) : t('when.atWar');
    case 'atPeace':
      return condition.on ? t('when.atPeaceWith', { side: named(condition.on) }) : t('when.atPeace');
    case 'fallen':
      return t('when.fallen', { side: named(condition.side) });
    case 'rule':
      return t(condition.side ? 'when.ruleOther' : 'when.rule', { side: named(condition.side ?? own), ideology: t(`ideology.${condition.ideology}`) });
    case 'support':
      return t(condition.side ? 'when.supportOther' : 'when.support', {
        side: named(condition.side ?? own), ideology: t(`ideology.${condition.ideology}`), percent: condition.atLeast,
      });
    case 'holds':
      return t('when.holds', { region: t(`region.${condition.region}`) });
  }
}

const isAboutIdeas = (condition: FocusCondition): boolean => (condition.type === 'not' ? isAboutIdeas(condition.of)
  : condition.type === 'any' ? condition.of.every(isAboutIdeas) : condition.type === 'rule' || condition.type === 'support');

/** What of a condition is worth showing. Where no government can change, there is no word about what another one could do. */
export function shownCondition({ scenario }: World, condition: FocusCondition): FocusCondition {
  if (scenario.ideologies || condition.type !== 'any' || isAboutIdeas(condition)) return condition;
  return { ...condition, of: condition.of.filter((one) => !isAboutIdeas(one)) };
}

/** The effects worth showing. Campaigns that are only about the war count no opinions and change no governments. */
export function shownEffects({ scenario }: World, effects: readonly FocusEffect[]): readonly FocusEffect[] {
  if (scenario.ideologies) return effects;
  return effects.filter((effect) => !isOpinion(effect) && (effect.type === 'as' ? effect.effect : effect).type !== 'regime');
}

export const effectsText = (world: World, def: FocusDef): string => shownEffects(world, def.effects).map((effect) => `${effectText(effect)}.`).join(' ');
