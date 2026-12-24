import { sideLook } from '../../data/look';
import {
  armyHp, breakingPoint, terrainAt, terrainDef, unitAt, unitTypeDef,
} from '../core/battle';
import { forecast } from '../core/combat';
import { hexKey, sameHex, type Hex } from '../core/hex';
import type { Reach } from '../core/movement';
import type { BattleState, Ruleset, Unit } from '../core/types';
import { t } from '../text';
import { element, part, showReport, sideButton, symbolIcon } from './parts';

export interface PanelView {
  readonly state: BattleState;
  /** The side the person plays, or null while they still have to choose. */
  readonly player: string | null;
  /** Name of the battle when it belongs to the campaign, null for the practice battle. */
  readonly title: string | null;
  readonly computerMoves: boolean;
  readonly selected: Unit | null;
  readonly reach: Reach | null;
  /** Enemies the selected unit can attack. */
  readonly targets: readonly Unit[];
  /** Units of the player with nothing left to do this turn. */
  readonly spent: ReadonlySet<string>;
  /** The hex the details describe: under the mouse, under the cursor, or last tapped. */
  readonly focus: Hex | null;
  /** What just happened, in words, one line per action. */
  readonly report: readonly string[];
  /** The player uses a finger, so an attack takes a second tap. */
  readonly touch: boolean;
}

export interface Panel {
  update(view: PanelView): void;
  /** Read out by screen readers. */
  announce(message: string): void;
}

export interface PanelActions {
  selectUnit(id: string): void;
  endTurn(): void;
  /** During the computer's turn the same button skips its animations. */
  skip(): void;
  newBattle(player: string): void;
  /** Back to the campaign after its battle is over. */
  leaveMatch(): void;
}

export function unitName(unit: Unit): string {
  return t('unit.label', { type: t(`unit.${unit.type}`), number: unit.number });
}

/** The name with its side, for texts that can be about either one. */
export function fullName(unit: Unit): string {
  return t('unit.full', { side: t(`sideUnit.${unit.side}`), unit: unitName(unit) });
}

function span([low, high]: readonly [number, number]): string {
  return low === high ? String(low) : `${low}–${high}`;
}

function percent(share: number): string {
  if (share === 0) return '–';
  return `${share > 0 ? '+' : '−'}${Math.round(Math.abs(share) * 100)}%`;
}

export function createPanel(screen: HTMLElement, rules: Ruleset, actions: PanelActions): Panel {
  const turn = part(screen, 'turn');
  const side = part(screen, 'side');
  const flags = part(screen, 'flags');
  const details = part(screen, 'details');
  const report = part(screen, 'report');
  const list = part(screen, 'units');
  const live = part(screen, 'live');
  const endTurn = part<HTMLButtonElement>(screen, 'end-turn');
  const banner = part(screen, 'banner');
  const bannerTitle = part(screen, 'banner-title');
  let computerMoves = false;
  const rows = new Map<string, { button: HTMLButtonElement; status: HTMLElement }>();
  endTurn.addEventListener('click', () => (computerMoves ? actions.skip() : actions.endTurn()));

  function rebuildList(units: readonly Unit[]): void {
    rows.clear();
    list.replaceChildren(
      ...units.map((unit) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'unit';
        button.dataset.action = 'select-unit';
        button.dataset.unit = unit.id;
        const status = element('span', 'unit-status');
        button.append(symbolIcon(unit.type), element('span', 'unit-name', unitName(unit)), status);
        button.addEventListener('click', () => actions.selectUnit(unit.id));
        rows.set(unit.id, { button, status });
        const item = document.createElement('li');
        item.append(button);
        return item;
      }),
    );
  }

  /* ---------- Details ---------- */

  function describeUnit({ state, player }: PanelView, unit: Unit, name: string): HTMLElement[] {
    const def = unitTypeDef(rules, unit.type);
    return [
      element('h2', '', name),
      element('p', '', t(unit.side === player ? 'unit.status' : 'unit.waiting', {
        hp: unit.hp,
        maxHp: def.hp,
        left: unit.movesLeft,
        total: def.movement,
        terrain: t(`terrain.${terrainAt(state, unit.hex)}`),
      })),
      element('p', 'stats', t('unit.stats', {
        attack: def.attack, defense: def.defense, range: span(def.range),
      })),
    ];
  }

  /** What picking the focused hex would do for the selected unit. */
  function describeOrder(view: PanelView, selected: Unit, focus: Hex): HTMLElement[] {
    const { state, reach, targets, touch } = view;
    const other = unitAt(state, focus);
    if (other && targets.some((target) => target.id === other.id)) {
      const { dealt, taken, destroys, retreats } = forecast(state, rules, selected, other);
      const lines = [t('forecast.hit', { dealt: span(dealt), taken: span(taken) })];
      if (destroys !== 'no') lines.push(t(`forecast.destroys.${destroys}`));
      if (retreats !== 'no') lines.push(t(`forecast.retreats.${retreats}`));
      if (touch) lines.push(t('info.tapAgain'));
      const [hit, ...rest] = lines;
      return [
        element('p', 'order strong', t('forecast.target', { unit: fullName(other), hp: other.hp })),
        element('p', 'order', [`${hit}.`, ...rest].join(' ')),
      ];
    }
    const terrain = t(`terrain.${terrainAt(state, focus)}`);
    const step = reach?.get(hexKey(focus));
    let line = t('info.outOfReach', { terrain });
    if (other) {
      const key = other.side === selected.side ? 'info.occupied' : 'info.notInRange';
      line = t(key, { unit: fullName(other) });
    } else if (step) {
      line = t('info.moveHere', { terrain, cost: step.cost, left: selected.movesLeft });
    }
    return [element('p', 'order', line)];
  }

  function describeTerrain(state: BattleState, hex: Hex): HTMLElement[] {
    const id = terrainAt(state, hex)!;
    const def = terrainDef(rules, id);
    const table = document.createElement('table');
    const head = document.createElement('tr');
    head.append(document.createElement('td'));
    for (const column of ['moves', 'cover', 'assault']) {
      const cell = element('th', '', t(`terrainTable.${column}`));
      cell.setAttribute('scope', 'col');
      head.append(cell);
    }
    table.append(head);
    for (const [type, { moveClass }] of Object.entries(rules.unitTypes)) {
      const row = document.createElement('tr');
      const name = element('th', '', t(`unit.${type}`));
      name.setAttribute('scope', 'row');
      row.append(
        name,
        element('td', '', String(def.moveCost[moveClass] ?? '–')),
        element('td', '', percent(def.cover[moveClass] ?? 0)),
        element('td', '', percent(def.assault[moveClass] ?? 0)),
      );
      table.append(row);
    }
    return [element('h2', '', t(`terrain.${id}`)), table];
  }

  function describe(view: PanelView): HTMLElement[] {
    const { state, selected, focus } = view;
    if (selected) {
      const lines = describeUnit(view, selected, unitName(selected));
      if (focus && !sameHex(focus, selected.hex)) lines.push(...describeOrder(view, selected, focus));
      return lines;
    }
    if (!focus) return describeTask(view);

    const unit = unitAt(state, focus);
    const lines = unit
      ? describeUnit(view, unit, fullName(unit))
      : describeTerrain(state, focus);
    const flag = state.objectives.find((objective) => sameHex(objective.hex, focus));
    if (flag) {
      const text = flag.owner === null
        ? t('info.flagFree')
        : t('info.flagOwned', { side: t(`side.${flag.owner}`) });
      lines.splice(1, 0, element('p', '', text));
    }
    return lines;
  }

  function describeTask({ state, player, title }: PanelView): HTMLElement[] {
    const flags = state.objectives.length;
    if (title === null || !state.limits) {
      return [element('p', '', `${t('info.hint')} ${t('info.goal', { flags })}`)];
    }
    const { holder, lastTurn } = state.limits;
    const task = t(player === holder ? 'info.defend' : 'info.attack', { turns: lastTurn, flags });
    return [element('h2', '', title), element('p', '', task), element('p', 'stats', t('info.hint'))];
  }

  /** Asks for a side before the first battle, and again with the result after each one. */
  let shown = '';
  function updateBanner({ state, player, title }: PanelView): void {
    const show = player === null || state.victory !== null;
    const now = show ? `${title} ${state.victory?.by}` : '';
    banner.hidden = !show;
    if (now === shown) return;
    shown = now;
    if (!show) return;

    if (state.victory) {
      const { side, by } = state.victory;
      bannerTitle.textContent = t(side === player ? 'victory.won' : 'victory.lost');
      part(screen, 'banner-text').textContent =
        [t(`victory.${by}`, { side: t(`side.${side}`) }), ...(title === null ? [t('victory.again')] : [])].join(' ');
    } else {
      bannerTitle.textContent = t('choice.title');
      part(screen, 'banner-text').textContent = t('choice.text', {
        first: t(`side.${state.sides[0]}`),
        flags: state.objectives.length,
      });
    }
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'main-button';
    back.dataset.action = 'leave-match';
    back.textContent = t('victory.back');
    back.addEventListener('click', actions.leaveMatch);
    part(screen, 'sides').replaceChildren(
      ...(title === null ? state.sides.map((id) => sideButton(id, actions.newBattle)) : [back]),
    );
    // The title, not a button, so that a stray Enter or Space cannot start a battle.
    bannerTitle.focus();
  }

  function describeFlags(state: BattleState): HTMLElement[] {
    const total = state.objectives.length;
    return state.sides.map((id) => {
      const count = state.objectives.filter(({ owner }) => owner === id).length;
      const text = t(state.limits ? 'flags.strength' : 'flags.count', {
        side: t(`side.${id}`), count, total, hp: armyHp(state.units, id), limit: breakingPoint(state, id) ?? 0,
      });
      const item = element('li', '', text);
      item.style.setProperty('--side', sideLook[id]!.color);
      return item;
    });
  }

  return {
    update(view) {
      const { state, player, selected, spent } = view;
      const own = state.units.filter((unit) => unit.side === (player ?? state.activeSide));
      const last = state.limits?.lastTurn;
      turn.textContent = last === undefined
        ? t('turn.number', { turn: state.turn })
        : t('turn.numberOf', { turn: Math.min(state.turn, last), last });
      side.textContent = t(`side.${state.activeSide}`);
      side.style.setProperty('--side', sideLook[state.activeSide]!.color);
      flags.replaceChildren(...describeFlags(state));
      details.replaceChildren(...describe(view));
      showReport(report, view.report);

      if (own.length !== rows.size || own.some((unit) => !rows.has(unit.id))) rebuildList(own);
      for (const unit of own) {
        const { button, status } = rows.get(unit.id)!;
        status.textContent = t('unit.row', {
          hp: unit.hp,
          left: unit.movesLeft,
          total: unitTypeDef(rules, unit.type).movement,
        });
        button.classList.toggle('spent', spent.has(unit.id));
        button.setAttribute('aria-pressed', String(unit.id === selected?.id));
      }

      endTurn.disabled = state.victory !== null || player === null;
      computerMoves = !endTurn.disabled && view.computerMoves;
      endTurn.textContent = t(computerMoves ? 'turn.skip' : 'turn.end');
      updateBanner(view);
    },
    announce(message) {
      live.textContent = message;
    },
  };
}
