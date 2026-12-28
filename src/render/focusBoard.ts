import { daysLeft, focusStatus, isHeldUp, isMet, stillPossible, treeOf, type FocusStatus } from '../core/campaign/focus';
import { decisionsOf } from '../core/campaign/story';
import type { CampaignState, World } from '../core/campaign/types';
import { t } from '../text';
import { conditionText, effectsText, shownCondition } from './focusText';
import { closeFromOutside } from './dialogs';
import { icon, setIcon, type IconName } from './icons';
import { element, flaggedLine, part, setLabel } from './parts';

export interface FocusActions {
  showDecisions(): void;
  pick(focus: string | null): void;
  setStaff(on: boolean): void;
}

export interface FocusBoard {
  open(): void;
  update(world: World, state: CampaignState, player: string): void;
}

/** The size of a field in the picture of the tree, and of the card in it. In sixteenths of the page's text size, so it grows with it. */
const FIELD = { width: 150, height: 104 };
const CARD = { width: 138, height: 74 };
/** Room above the first row, for the headings of the parts. */
const HEAD = 26;
const rem = (value: number) => `${value / 16}rem`;

const branchIcons: Readonly<Record<string, IconName>> = { political: 'flag', industry: 'factory', military: 'infantry' };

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
  const roads: { readonly path: SVGPathElement; readonly from: string }[] = [];
  part(dialog, 'close').addEventListener('click', () => dialog.close());
  closeFromOutside(dialog);
  const decisions = part(dialog, 'show-decisions');
  decisions.addEventListener('click', () => {
    dialog.close();
    actions.showDecisions();
  });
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
    const possible = stillPossible(world, player);
    const defs = Object.entries(tree).filter(([id]) => possible.has(id));
    const head = defs.some(([, { lane }]) => lane) ? HEAD : 0;
    // Columns and rows that nothing stands in are left out. A single empty row between two parts stays, for the heading.
    const used = (axis: 0 | 1) => [...new Set(defs.map(([, { at }]) => at[axis]))].sort((a, b) => a - b);
    const [acrossAll, downAll] = [used(0), used(1)];
    const down = new Map<number, number>();
    downAll.forEach((row, i) => down.set(row, i === 0 ? 0 : down.get(downAll[i - 1]!)! + (row - downAll[i - 1]! > 1 ? 1 + head / FIELD.height : 1)));
    const columns = acrossAll.length;
    const rows = Math.max(0, ...down.values()) + 1;
    const height = rows * FIELD.height + head;
    picture.style.width = rem(columns * FIELD.width);
    picture.style.height = rem(height);
    const ns = 'http://www.w3.org/2000/svg';
    const lines = document.createElementNS(ns, 'svg');
    lines.setAttribute('aria-hidden', 'true');
    lines.setAttribute('viewBox', `0 0 ${columns * FIELD.width} ${height}`);
    roads.length = 0;
    const middle = (column: number) => (acrossAll.indexOf(column) + 0.5) * FIELD.width;
    const top = (row: number) => head + down.get(row)! * FIELD.height + (FIELD.height - CARD.height) / 2;
    for (const [, { at, needs = [] }] of defs) {
      for (const need of needs) {
        if (!possible.has(need)) continue;
        const from = tree[need]!.at;
        const path = document.createElementNS(ns, 'path');
        const [x1, y1, x2, y2] = [middle(from[0]), top(from[1]) + CARD.height, middle(at[0]), top(at[1])];
        path.setAttribute('d', `M${x1} ${y1}V${y2 - 14}H${x2}V${y2}`);
        lines.append(path);
        roads.push({ path, from: need });
      }
    }
    cards.clear();
    // Row by row, which is also the order for the Tab key.
    for (const [id, { at, branch }] of defs.toSorted(([, a], [, b]) => a.at[1] - b.at[1] || a.at[0] - b.at[0])) {
      const card = element('button', `focus-card ${branch}`) as HTMLButtonElement;
      card.type = 'button';
      card.dataset.action = 'look-focus';
      card.dataset.focus = id;
      card.style.left = rem(middle(at[0]) - CARD.width / 2);
      card.style.top = rem(top(at[1]));
      card.append(icon(branchIcons[branch] ?? 'focus', 'branch'), element('span', 'focus-name', t(`focus.${id}`)), element('span', 'focus-state'));
      card.addEventListener('click', () => look(id));
      cards.set(id, card);
    }
    const lanes = Map.groupBy(defs.filter(([, { lane }]) => lane), ([, { lane }]) => lane!);
    const headings = [...lanes].map(([lane, own]) => {
      const heading = element('h3', 'lane', t(`focusLane.${lane}`));
      const across = own.map(([, { at }]) => acrossAll.indexOf(at[0]));
      heading.style.left = rem(Math.min(...across) * FIELD.width + (FIELD.width - CARD.width) / 2);
      heading.style.width = rem((Math.max(...across) - Math.min(...across) + 1) * FIELD.width - (FIELD.width - CARD.width));
      heading.style.top = rem(top(Math.min(...own.map(([, { at }]) => at[1]))) - HEAD - 4);
      return heading;
    });
    picture.replaceChildren(lines, ...headings, ...cards.values());
  }

  function shortState(status: FocusStatus, days: number, left: number, held: boolean): string {
    if (status === 'current') return held ? t('focus.onHold') : t('focus.daysLeft', { days: Math.max(Math.ceil(left), 1) });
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
    const held = isHeldUp(state, world, player);
    const said = current === null ? t('focus.none')
      : t(held ? 'focus.held' : 'focus.now', { focus: t(`focus.${current}`), days: Math.max(Math.ceil(left), 1) });
    if (summary.textContent !== said) summary.textContent = said;
    summary.classList.toggle('short', current === null);
    decisions.hidden = Object.keys(decisionsOf(world, player)).length === 0;
    const does = state.industry[player]!.staff.focuses;
    staff.setAttribute('aria-checked', String(does));
    part(staff, 'state').textContent = t(does ? 'menu.on' : 'menu.off');
    for (const [id, card] of cards) {
      const status = focusStatus(state, world, player, id);
      card.dataset.status = status;
      card.setAttribute('aria-pressed', String(id === looking));
      const line = card.querySelector('.focus-state')!;
      const text = shortState(status, tree[id]!.days, left, held);
      if (line.textContent !== text) line.textContent = text;
      if (status === 'done') setIcon(line, 'check');
      if (status === 'current') card.style.setProperty('--share', String(1 - left / tree[id]!.days));
    }
    for (const { path, from } of roads) path.classList.toggle('done', focusStatus(state, world, player, from) === 'done');
    if (looking === null) return;
    const def = tree[looking]!;
    const status = focusStatus(state, world, player, looking);
    const results = effectsText(world, def);
    const lines = [element('h3', '', t(`focus.${looking}`)), ...(results ? [flaggedLine('p', 'effects', results, 15)] : [])];
    const open = (def.needs ?? []).filter((id) => !['done', 'pointless', 'ruledOut', 'barred'].includes(focusStatus(state, world, player, id)));
    const unmet = (def.when ?? []).filter((condition) => !isMet(state, world, player, condition));
    const names = (ids: readonly string[]) => new Intl.ListFormat('en-GB').format(ids.map((id) => t(`focus.${id}`)));
    if (!['done', 'pointless', 'ruledOut', 'barred'].includes(status)) {
      const conditions = [
        ...(open.length > 0 ? [t('focus.needs', { focuses: names(open) })] : []),
        ...unmet.map((condition) => t('focus.when', { condition: conditionText(shownCondition(world, condition), player) })),
        ...(def.excludes ? [t('focus.excludes', { focuses: names(def.excludes) })] : []),
      ];
      if (conditions.length > 0) lines.push(flaggedLine('p', 'conditions', conditions.join(' ')));
    } else {
      lines.push(element('p', 'conditions', t(`focusAbout.${status}`)));
      // Which government would want it
      if (status === 'barred') lines.push(flaggedLine('p', 'conditions', unmet.map((condition) => t('focus.when', { condition: conditionText(shownCondition(world, condition), player) })).join(' ')));
    }
    // An open one is asked about as if work on it had begun.
    if (['open', 'current'].includes(status) && isHeldUp({ ...state, focus: { ...state.focus, [player]: { ...state.focus[player]!, current: looking } } }, world, player)) {
      lines.push(element('p', 'conditions', t('focus.disorder')));
    }
    about.replaceChildren(...lines);
    setLabel(start, status === 'current' ? t('focus.stop') : t('focus.start', { days: def.days }), status === 'current' ? 'halt' : 'focus');
    start.setAttribute('aria-disabled', String(status !== 'open' && status !== 'current'));
  }

  return {
    open() {
      if (dialog.open) return;
      looking = null;
      if (latest) update(...latest);
      dialog.showModal();
      const card = looking === null ? undefined : cards.get(looking);
      if (!card) return;
      frame.scrollLeft = card.offsetLeft - (frame.clientWidth - card.offsetWidth) / 2;
      frame.scrollTop = card.offsetTop - (frame.clientHeight - card.offsetHeight) / 2;
    },
    update(...now) {
      if (dialog.open) update(...now);
      else latest = now;
    },
  };
}
