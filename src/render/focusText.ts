import type { FocusCondition, FocusDef, FocusEffect } from '../core/campaign/types';
import { t } from '../text';
import { longDate } from './campaignPanel';
import { named } from './named';

const list = (items: readonly string[]): string => new Intl.ListFormat('en-GB').format(items);

const amounts = (prefix: string, table: Readonly<Record<string, number>>): string =>
  list(Object.keys(table).map((id) => `${table[id]} ${t(`${prefix}.${id}`).toLowerCase()}`));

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
      return t('effect.equipment', { amounts: amounts('line', effect.amounts) });
    case 'units':
      return t('effect.units', { count: effect.count, type: t(`unit.${effect.unitType}`).toLowerCase() });
    case 'send':
      return t('effect.send', { amounts: amounts('line', effect.equipment), sides: list(effect.to.map((id) => named(id))) });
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
    case 'guarantee':
      return t('effect.guarantee', { side: named(effect.side) });
  }
}

export function conditionText(condition: FocusCondition): string {
  switch (condition.type) {
    case 'date':
      return t('when.date', { date: longDate(condition.from) });
    case 'atWar':
      return condition.on ? t('when.atWarWith', { side: named(condition.on) }) : t('when.atWar');
    case 'atPeace':
      return condition.on ? t('when.atPeaceWith', { side: named(condition.on) }) : t('when.atPeace');
    case 'fallen':
      return t('when.fallen', { side: named(condition.side) });
    case 'holds':
      return t('when.holds', { region: t(`region.${condition.region}`) });
  }
}

export const effectsText = (def: FocusDef): string => def.effects.map((effect) => `${effectText(effect)}.`).join(' ');
