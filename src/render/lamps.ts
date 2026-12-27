import type { Alarm, AlarmId } from './alarms';
import { alarmIds, isGrave } from './alarms';
import { t } from '../text';
import { icon, type IconName } from './icons';
import { element } from './parts';
import { setTip, type TipContent } from './tooltip';

const pictures: Readonly<Record<AlarmId, IconName>> = {
  supply: 'supply', battles: 'retreating', worn: 'organization', gaps: 'front', units: 'units', factories: 'idle', resources: 'steel', stores: 'aid',
};

/** The lamp for resources shows the one that is short. */
const pictureOf = (id: AlarmId, alarm?: Alarm): IconName => (id === 'resources' && alarm?.goods?.[0] ? (alarm.goods[0] as IconName) : pictures[id]);

export interface Lamps {
  /** Returns the lamps that have just come on. */
  update(alarms: readonly Alarm[], names: (alarm: Alarm) => readonly string[]): AlarmId[];
  /** Another campaign: what is lit there is not new. */
  reset(): void;
}

/** A row of small lamps, always in the same places. Dark when all is well, so that a light means something. */
export function createLamps(host: HTMLElement, go: (alarm: Alarm) => void): Lamps {
  let lit: ReadonlySet<AlarmId> | null = null;
  let now = new Map<AlarmId, Alarm>();
  let nameOf: (alarm: Alarm) => readonly string[] = () => [];

  function explain(id: AlarmId): TipContent {
    const alarm = now.get(id);
    const title = t(`alarm.${id}`);
    if (!alarm || alarm.count === 0) return { title, icon: pictures[id], text: t(`alarm.${id}.dark`) };
    return { title: `${title}: ${alarm.count}`, icon: pictureOf(id, alarm), text: t(`alarm.${id}.text`), facts: nameOf(alarm).map((name) => [name, ''] as const), warning: t('alarm.click') };
  }

  const buttons = new Map(alarmIds.map((id) => {
    const node = element('button', `lamp ${isGrave(id) ? 'grave' : ''}`.trim()) as HTMLButtonElement;
    node.type = 'button';
    node.dataset.action = 'alarm';
    node.dataset.alarm = id;
    const count = element('span', 'lamp-count');
    node.append(icon(pictures[id]), count);
    node.addEventListener('click', () => {
      const alarm = now.get(id);
      if (alarm && alarm.count > 0) go(alarm);
    });
    setTip(node, () => explain(id), `alarm-${id}`);
    return [id, { node, count }] as const;
  }));
  host.append(...[...buttons.values()].map(({ node }) => node));

  return {
    update(alarms, names) {
      now = new Map(alarms.map((alarm) => [alarm.id, alarm]));
      nameOf = names;
      const next = new Set<AlarmId>();
      for (const alarm of alarms) {
        const { id, count } = alarm;
        const { node, count: number } = buttons.get(id)!;
        if (count > 0) next.add(id);
        const text = count > 99 ? '99+' : String(count);
        const picture = pictureOf(id, alarm);
        if (node.dataset.picture !== picture) {
          node.dataset.picture = picture;
          node.querySelector('.icon')!.replaceWith(icon(picture));
        }
        if (node.dataset.count === text) continue;
        node.dataset.count = text;
        number.textContent = count > 0 ? text : '';
        node.classList.toggle('lit', count > 0);
        node.setAttribute('aria-disabled', String(count === 0));
        node.setAttribute('aria-label', count > 0 ? `${t(`alarm.${id}`)}: ${count}` : `${t(`alarm.${id}`)}: ${t('alarm.dark')}`);
      }
      const fresh = lit === null ? [] : [...next].filter((id) => !lit!.has(id));
      lit = next;
      return fresh;
    },
    reset() {
      lit = null;
    },
  };
}
