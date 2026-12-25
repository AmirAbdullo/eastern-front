import { daysLeft, focusStatus, isMet, treeOf, type FocusStatus } from '../core/campaign/focus';
import type { CampaignState, World } from '../core/campaign/types';
import { t } from '../text';
import { conditionText, effectsText } from './focusText';
import { element, flaggedLine, part } from './parts';

export interface FocusActions {
  pick(focus: string | null): void;
  setStaff(on: boolean): void;
}

export interface FocusBoard {
  open(): void;
  update(world: World, state: CampaignState, player: string): void;
}

/** The size of a field in the picture of the tree, and of the card in it. In pixels. */
const FIELD = { width: 143, height: 104 };
const CARD = { width: 133, height: 76 };

/** The dialog with a side's focus tree. A card shows what it does below the tree, where it can be started. */
export function createFocusBoard(dialog: HTMLDialogElement, actions: FocusActions): FocusBoard {
  const summary = part(dialog, 'summary');
  const frame = part(dialog, 'tree-frame');
  const picture = part(dialog, 'tree');
  const about = part(dialog, 'about-focus');
  const start = part<HTMLButtonElement>(dialog, 'start-focus');
  const staff = part<HTMLButtonElement>(dialog, 'staff-focuses');
  let drawnFor = '';
  let looking: string | null = null;
  let latest: [World, CampaignState, string] | null = null;
  const cards = new Map<string, HTMLButtonElement>();
  part(dialog, 'close').addEventListener('click', () => dialog.close());
  staff.addEventListener('click', () => actions.setStaff(staff.getAttribute('aria-checked') !== 'true'));
  start.addEventListener('click', () => {
    if (start.getAttribute('aria-disabled') === 'true' || !latest || looking === null) return;
    const [, state, player] = latest;
    actions.pick(state.focus[player]!.current === looking ? null : looking);
  });

  function look(id: string): void {
    looking = id;
    if (latest) update(...latest);
  }

  function build(world: World, player: string): void {
    const tree = treeOf(world, player);
    const defs = Object.entries(tree);
    const columns = Math.max(0, ...defs.map(([, { at }]) => at[0])) + 1;
    const rows = Math.max(0, ...defs.map(([, { at }]) => at[1])) + 1;
    picture.style.width = `${columns * FIELD.width}px`;
    picture.style.height = `${rows * FIELD.height}px`;
    const ns = 'http://www.w3.org/2000/svg';
    const lines = document.createElementNS(ns, 'svg');
    lines.setAttribute('aria-hidden', 'true');
    const middle = (column: number) => (column + 0.5) * FIELD.width;
    const top = (row: number) => row * FIELD.height + (FIELD.height - CARD.height) / 2;
    for (const [, { at, needs = [] }] of defs) {
      for (const need of needs) {
        const from = tree[need]!.at;
        const path = document.createElementNS(ns, 'path');
        const [x1, y1, x2, y2] = [middle(from[0]), top(from[1]) + CARD.height, middle(at[0]), top(at[1])];
        path.setAttribute('d', `M${x1} ${y1}V${y2 - 14}H${x2}V${y2}`);
        lines.append(path);
      }
    }
    cards.clear();
    // Row by row, which is also the order for the Tab key.
    for (const [id, { at, branch }] of defs.toSorted(([, a], [, b]) => a.at[1] - b.at[1] || a.at[0] - b.at[0])) {
      const card = element('button', `focus-card ${branch}`) as HTMLButtonElement;
      card.type = 'button';
      card.dataset.action = 'look-focus';
      card.dataset.focus = id;
      card.style.left = `${middle(at[0]) - CARD.width / 2}px`;
      card.style.top = `${top(at[1])}px`;
      card.append(element('span', 'focus-name', t(`focus.${id}`)), element('span', 'focus-state'));
      card.addEventListener('click', () => look(id));
      cards.set(id, card);
    }
    picture.replaceChildren(lines, ...cards.values());
  }

  function shortState(status: FocusStatus, days: number, left: number): string {
    if (status === 'current') return t('focus.daysLeft', { days: Math.max(Math.ceil(left), 1) });
    if (status === 'open') return t('focus.days', { days });
    return t(`focusStatus.${status}`);
  }

  function update(world: World, state: CampaignState, player: string): void {
    latest = [world, state, player];
    const tree = treeOf(world, player);
    const { current } = state.focus[player]!;
    if (drawnFor !== `${world.scenario.id} ${player}`) {
      drawnFor = `${world.scenario.id} ${player}`;
      looking = null;
      build(world, player);
    }
    if (looking === null || !tree[looking]) {
      looking = current ?? Object.keys(tree).find((id) => focusStatus(state, world, player, id) === 'open') ?? Object.keys(tree)[0] ?? null;
    }
    const left = daysLeft(state, world, player);
    summary.textContent = current === null ? t('focus.none')
      : t('focus.now', { focus: t(`focus.${current}`), days: Math.max(Math.ceil(left), 1) });
    const does = state.industry[player]!.staff.focuses;
    staff.setAttribute('aria-checked', String(does));
    part(staff, 'state').textContent = t(does ? 'menu.on' : 'menu.off');
    for (const [id, card] of cards) {
      const status = focusStatus(state, world, player, id);
      card.dataset.status = status;
      card.setAttribute('aria-pressed', String(id === looking));
      card.querySelector('.focus-state')!.textContent = shortState(status, tree[id]!.days, left);
    }
    if (looking === null) return;
    const def = tree[looking]!;
    const status = focusStatus(state, world, player, looking);
    const lines = [element('h3', '', t(`focus.${looking}`)), flaggedLine('p', '', effectsText(def))];
    const open = (def.needs ?? []).filter((id) => !['done', 'pointless'].includes(focusStatus(state, world, player, id)));
    const unmet = (def.when ?? []).filter((condition) => !isMet(state, world, player, condition));
    const names = (ids: readonly string[]) => new Intl.ListFormat('en-GB').format(ids.map((id) => t(`focus.${id}`)));
    if (status !== 'done' && status !== 'pointless') {
      const conditions = [
        ...(open.length > 0 ? [t('focus.needs', { focuses: names(open) })] : []),
        ...unmet.map((condition) => t('focus.when', { condition: conditionText(condition) })),
        ...(def.excludes ? [t('focus.excludes', { focuses: names(def.excludes) })] : []),
      ];
      if (conditions.length > 0) lines.push(flaggedLine('p', 'conditions', conditions.join(' ')));
    } else lines.push(element('p', 'conditions', t(`focusAbout.${status}`)));
    about.replaceChildren(...lines);
    start.textContent = status === 'current' ? t('focus.stop') : t('focus.start', { days: def.days });
    start.setAttribute('aria-disabled', String(status !== 'open' && status !== 'current'));
  }

  return {
    open() {
      if (dialog.open) return;
      looking = null;
      if (latest) update(...latest);
      dialog.showModal();
      const card = looking === null ? undefined : cards.get(looking);
      if (card) frame.scrollLeft = card.offsetLeft - (frame.clientWidth - card.offsetWidth) / 2;
    },
    update(...now) {
      if (dialog.open) update(...now);
      else latest = now;
    },
  };
}
