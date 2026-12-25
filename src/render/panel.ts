import { sideLook } from '../../data/look';
import {
  armyHp, breakingPoint, terrainAt, terrainDef, unitAt, unitTypeDef,
} from '../core/battle';
import { forecast, forecastStrike, type Forecast } from '../core/combat';
import { hexKey, sameHex, type Hex } from '../core/hex';
import type { Reach } from '../core/movement';
import type { BattleState, Ruleset, Unit, Wing } from '../core/types';
import { t } from '../text';
import { named } from './named';
import { element, flaggedLine, fullName, part, showReport, showSide, sideButton, symbolIcon, unitName } from './parts';
import { equipmentRow } from './pictures';

export interface PanelView {
  readonly state: BattleState;
  /** The side the person plays, or null while they still have to choose. */
  readonly player: string | null;
  /** Name of the battle when it belongs to the campaign, null for the practice battle. */
  readonly title: string | null;
  readonly computerMoves: boolean;
  /** The report after the battle is open, or about to be. */
  readonly reading: boolean;
  readonly selected: Unit | null;
  /** The air wing that is picked, instead of a unit. */
  readonly wing: Wing | null;
  readonly reach: Reach | null;
  /** Enemies the selected unit or wing can attack. */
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
  /** The report after the battle, once more. */
  openReport(): void;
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

  function rebuildList(units: readonly (Unit | Wing)[]): void {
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
      equipmentRow([unit]),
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

  /** What an attack on this enemy would do. */
  function describeAttack({ touch }: PanelView, other: Unit, expected: Forecast): HTMLElement[] {
    const { dealt, taken, destroys, retreats } = expected;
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

  function describeWing(view: PanelView, wing: Wing): HTMLElement[] {
    const { state, focus, targets } = view;
    const lines = [
      element('h2', '', unitName(wing)),
      equipmentRow([wing]),
      element('p', '', t('wing.status', { hp: wing.hp, maxHp: unitTypeDef(rules, wing.type).hp })),
    ];
    const target = focus && targets.find(({ hex }) => sameHex(hex, focus));
    if (target) lines.push(...describeAttack(view, target, forecastStrike(state, rules, wing, target)));
    else lines.push(element('p', 'stats', t(wing.struck ? 'wing.spent' : 'wing.hint')));
    return lines;
  }

  /** What picking the focused hex would do for the selected unit. */
  function describeOrder(view: PanelView, selected: Unit, focus: Hex): HTMLElement[] {
    const { state, reach, targets } = view;
    const other = unitAt(state, focus);
    if (other && targets.some((target) => target.id === other.id)) {
      return describeAttack(view, other, forecast(state, rules, selected, other));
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
    for (const [type, { moveClass, air }] of Object.entries(rules.unitTypes)) {
      if (air) continue;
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
    const guns = def.antiAir === undefined ? [] : [element('p', 'stats', t('info.antiAir', { damage: def.antiAir }))];
    return [element('h2', '', t(`terrain.${id}`)), table, ...guns];
  }

  function describe(view: PanelView): HTMLElement[] {
    const { state, selected, wing, focus } = view;
    if (wing) return describeWing(view, wing);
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
  function updateBanner({ state, player, title, reading }: PanelView): void {
    const show = player === null || (state.victory !== null && !reading);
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
    const again = document.createElement('button');
    again.type = 'button';
    again.dataset.action = 'open-report';
    again.textContent = t('after.open');
    again.addEventListener('click', actions.openReport);
    part(screen, 'sides').replaceChildren(
      ...(title === null ? state.sides.map((id) => sideButton(id, actions.newBattle)) : [back]),
      ...(state.victory ? [again] : []),
    );
    // The title, not a button, so that a stray Enter or Space cannot start a battle.
    bannerTitle.focus();
  }

  function describeFlags(state: BattleState): HTMLElement[] {
    const total = state.objectives.length;
    return state.sides.map((id) => {
      const count = state.objectives.filter(({ owner }) => owner === id).length;
      const text = t(state.limits ? 'flags.strength' : 'flags.count', {
        side: named(id), count, total, hp: armyHp(state.units, id), limit: breakingPoint(state, id) ?? 0,
      });
      const item = flaggedLine('li', '', text);
      item.style.setProperty('--side', sideLook[id]!.color);
      return item;
    });
  }

  return {
    update(view) {
      const { state, player, selected, spent } = view;
      // Wings come first, because the map does not show them.
      const own = [...state.wings, ...state.units].filter(({ side }) => side === (player ?? state.activeSide));
      const last = state.limits?.lastTurn;
      turn.textContent = last === undefined
        ? t('turn.number', { turn: state.turn })
        : t('turn.numberOf', { turn: Math.min(state.turn, last), last });
      showSide(side, state.activeSide);
      flags.replaceChildren(...describeFlags(state));
      details.replaceChildren(...describe(view));
      showReport(report, view.report);

      if (own.length !== rows.size || own.some((unit) => !rows.has(unit.id))) rebuildList(own);
      for (const unit of own) {
        const { button, status } = rows.get(unit.id)!;
        status.textContent = 'struck' in unit
          ? t(unit.struck ? 'wing.rowSpent' : 'wing.row', { hp: unit.hp })
          : t('unit.row', { hp: unit.hp, left: unit.movesLeft, total: unitTypeDef(rules, unit.type).movement });
        button.classList.toggle('spent', spent.has(unit.id));
        button.setAttribute('aria-pressed', String(unit.id === (selected ?? view.wing)?.id));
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
