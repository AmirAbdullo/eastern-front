import { sideLook } from '../../data/look';
import {
  armyHp, breakingPoint, terrainAt, terrainDef, unitAt, unitTypeDef,
} from '../core/battle';
import { holdProblem } from '../core/actions';
import { flankBonus, forecast, forecastStrike, type Forecast } from '../core/combat';
import { hexKey, sameHex, type Hex } from '../core/hex';
import type { Reach } from '../core/movement';
import type { BattleState, Ruleset, Unit, Waiting, Wing } from '../core/types';
import { t } from '../text';
import { fill, flagIcons } from './flags';
import { icon } from './icons';
import {
  counter, element, fact, fullName, gauge, part, setLabel, showReport, showSide, sideButton, symbolIcon, unitName,
} from './parts';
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
  /** The unit of the reserve that is picked. */
  readonly waiting: Waiting | null;
  /** Units with no way out. */
  readonly cutOff: ReadonlySet<string>;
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
  /** Takes the picked unit out of the line, into the reserve. */
  holdBack(id: string): void;
  endTurn(): void;
  /** During the computer's turn the same button skips its animations. */
  skip(): void;
  newBattle(player: string): void;
  /** Back to the campaign after its battle is over. */
  leaveMatch(): void;
  /** The report after the battle, once more. */
  openReport(): void;
}

type Listed = Unit | Wing | Waiting;
const isWing = (unit: Listed): unit is Wing => 'calls' in unit;
const isOnMap = (unit: Listed): unit is Unit => 'hex' in unit;

function span([low, high]: readonly [number, number]): string {
  return low === high ? String(low) : `${low}–${high}`;
}

function percent(share: number): string {
  if (share === 0) return '–';
  return `${share > 0 ? '+' : '−'}${Math.round(Math.abs(share) * 100)}%`;
}

/** The button for the end of a turn changes its meaning under the hand. The second click of a double click means the old one. */
const DOUBLE_CLICK_MS = 500;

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
  let changedAt = -Infinity;
  const rows = new Map<string, { button: HTMLButtonElement; status: HTMLElement; brief: HTMLElement; moves: HTMLElement }>();
  endTurn.addEventListener('click', () => {
    if (performance.now() - changedAt < DOUBLE_CLICK_MS) return;
    if (computerMoves) actions.skip();
    else actions.endTurn();
  });

  function rebuildList(units: readonly Listed[]): void {
    rows.clear();
    list.replaceChildren(
      ...units.map((unit) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'unit';
        button.dataset.action = 'select-unit';
        button.dataset.unit = unit.id;
        const status = element('span', 'for-readers');
        const [brief, moves] = [element('strong', 'unit-hp'), element('span', 'move-pips')];
        for (const node of [brief, moves]) node.setAttribute('aria-hidden', 'true');
        button.append(symbolIcon(unit.type), element('span', 'unit-name', unitName(unit)), moves, brief, element('i', 'bar'), status);
        button.addEventListener('click', () => actions.selectUnit(unit.id));
        rows.set(unit.id, { button, status, brief, moves });
        const item = document.createElement('li');
        item.append(button);
        return item;
      }),
    );
  }

  /* ---------- Details ---------- */

  function facts(...items: HTMLElement[]): HTMLElement {
    const row = element('ul', 'facts');
    row.append(...items);
    return row;
  }

  function describeUnit({ state, player, cutOff, computerMoves }: PanelView, unit: Unit, name: string): HTMLElement[] {
    const { control } = rules.combat;
    const more: HTMLElement[] = [];
    if (unit.fresh) more.push(element('p', 'order', t('unit.fresh', { percent: Math.round(control.fresh * 100) })));
    if (cutOff.has(unit.id)) more.push(element('p', 'order alarm', t('unit.cutOff')));
    if (unit.side === player && !computerMoves && holdProblem(state, rules, unit) === null && !state.victory) {
      const hold = document.createElement('button');
      hold.type = 'button';
      hold.className = 'hold-back';
      hold.dataset.action = 'hold-back';
      hold.dataset.tip = 'holdBack';
      setLabel(hold, t('unit.holdBack'), 'halt');
      hold.addEventListener('click', () => actions.holdBack(unit.id));
      more.push(hold);
    }
    const def = unitTypeDef(rules, unit.type);
    return [
      element('h2', '', name),
      equipmentRow([unit], 92),
      gauge(t('gauge.strength'), t('tip.unit', { hp: unit.hp, maxHp: def.hp }), unit.hp / def.hp, { icon: 'strength', tip: 'unitStrength' }),
      unit.side === player
        ? gauge(t('gauge.moves'), t('gauge.of', { left: unit.movesLeft, total: def.movement }), unit.movesLeft / def.movement, { icon: 'moves', tip: 'moves', level: false })
        : element('p', 'stats', t('unit.waitingMoves', { total: def.movement })),
      facts(
        fact('attack', t('unit.attack'), String(def.attack), 'attackValue'),
        fact('shield', t('unit.defense'), String(def.defense), 'defenseValue'),
        fact('focus', t('unit.range'), span(def.range), 'rangeValue'),
        ...(control.dugMost > 0 ? [fact('fortress', t('unit.dug'), `${unit.dug}/${control.dugMost}`, 'dugIn')] : []),
      ),
      element('p', 'stats', t('unit.where', { terrain: t(`terrain.${terrainAt(state, unit.hex)}`) })),
      ...more,
    ];
  }

  /** A unit that is held back, and when it can come. */
  function describeWaiting({ state, reach, focus }: PanelView, unit: Waiting): HTMLElement[] {
    const def = unitTypeDef(rules, unit.type);
    const ready = reach !== null && [...reach.values()].length > 0;
    const here = focus && reach?.get(hexKey(focus));
    const key = here ? 'reserve.here' : ready ? 'reserve.pickHex' : state.committed ? 'reserve.once' : state.turn < 2 ? 'reserve.early' : 'reserve.blocked';
    return [
      element('h2', '', unitName(unit)),
      equipmentRow([unit], 92),
      gauge(t('gauge.strength'), t('tip.unit', { hp: unit.hp, maxHp: def.hp }), unit.hp / def.hp, { icon: 'strength', tip: 'unitStrength' }),
      element('p', ready ? 'order' : 'stats', t(key)),
      element('p', 'stats', t('reserve.about', { percent: Math.round(rules.combat.control.fresh * 100) })),
    ];
  }

  /** What an attack on this enemy would do. */
  function describeAttack({ touch }: PanelView, other: Unit, expected: Forecast): HTMLElement[] {
    const { dealt, taken, destroys, retreats, routs, flank } = expected;
    const lines = [t('forecast.hit', { dealt: span(dealt), taken: span(taken) })];
    if (destroys !== 'no') lines.push(t(`forecast.destroys.${destroys}`));
    if (retreats !== 'no') lines.push(t(`forecast.retreats.${retreats}`));
    if (routs !== 'no') lines.push(t(`forecast.routs.${routs}`));
    if (touch) lines.push(t('info.tapAgain'));
    const [hit, ...rest] = lines;
    return [
      element('p', 'order strong', t('forecast.target', { unit: fullName(other), hp: other.hp })),
      element('p', 'order', [`${hit}.`, ...rest].join(' ')),
      ...(flank === 'none' ? [] : [element('p', 'order', t(`forecast.flank.${flank}`, { percent: Math.round(flankBonus(rules, flank) * 100) }))]),
      ...(other.dug > 0 ? [element('p', 'stats', t(flank === 'none' ? 'forecast.dug' : 'forecast.dugFlanked', { level: other.dug, percent: Math.round(rules.combat.control.digIn * other.dug * (flank === 'none' ? 100 : 50)) }))] : []),
    ];
  }

  function describeWing(view: PanelView, wing: Wing): HTMLElement[] {
    const { state, focus, targets } = view;
    const lines = [
      element('h2', '', unitName(wing)),
      equipmentRow([wing], 92),
      gauge(t('gauge.strength'), t('tip.unit', { hp: wing.hp, maxHp: unitTypeDef(rules, wing.type).hp }), wing.hp / unitTypeDef(rules, wing.type).hp, { icon: 'strength', tip: 'unitStrength' }),
    ];
    const target = focus && targets.find(({ hex }) => sameHex(hex, focus));
    if (target) lines.push(...describeAttack(view, target, forecastStrike(state, rules, wing, target)));
    else lines.push(element('p', 'stats', t(wing.calls === 0 ? 'wing.noCalls' : wing.struck ? 'wing.spent' : 'wing.hint')));
    lines.splice(3, 0, facts(fact('air', t('wing.calls'), String(wing.calls), 'calls')));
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
    const { state, selected, wing, waiting, focus } = view;
    if (waiting) return describeWaiting(view, waiting);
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
    const orders = element('div', 'note-paper');
    orders.append(element('p', 'kicker', t('campaign.orders')), element('p', '', task));
    return [element('h2', '', title), orders, element('p', 'stats', t('info.hint'))];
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

  /** What every side holds, and how close its army is to breaking. */
  function updateFlags(state: BattleState): void {
    const total = state.objectives.length;
    fill(flags, state.sides.map((id) => {
      const count = state.objectives.filter(({ owner }) => owner === id).length;
      const [hp, limit] = [armyHp(state.units, id), breakingPoint(state, id)];
      const item = element('li', '');
      item.dataset.tip = limit === null ? 'flags' : 'breaking';
      item.style.setProperty('--side', sideLook[id]!.color);
      const pair = element('span', 'flag-pair');
      pair.append(...flagIcons(id, 16));
      item.append(pair, element('strong', 'army-name', t(`side.${id}`)), element('span', 'for-readers', t(state.limits ? 'flags.strength' : 'flags.count', {
        side: '', count, total, hp, limit: limit ?? 0,
      })));
      const held = element('span', 'pennants');
      held.setAttribute('aria-hidden', 'true');
      held.append(...state.objectives.map((_, i) => icon('flag', i < count ? 'held' : '')));
      item.append(held);
      if (limit !== null) {
        const start = Math.max(state.limits!.startHp[id]!, 1);
        const bar = element('span', 'army-bar');
        bar.setAttribute('aria-hidden', 'true');
        bar.style.setProperty('--share', String(Math.min(hp / start, 1)));
        bar.style.setProperty('--breaks', String(limit / start));
        const number = element('span', 'army-hp', t('gauge.hp', { hp }));
        number.setAttribute('aria-hidden', 'true');
        item.append(number, bar);
      }
      return item;
    }));
  }

  return {
    update(view) {
      const { state, player, selected, spent } = view;
      // Wings come first, because the map does not show them.
      const own = [...state.wings, ...state.units, ...state.reserve].filter(({ side }) => side === (player ?? state.activeSide));
      const last = state.limits?.lastTurn;
      fill(turn, counter(last === undefined
        ? t('turn.number', { turn: state.turn })
        : t('turn.numberOf', { turn: Math.min(state.turn, last), last })));
      showSide(side, state.activeSide, 14);
      updateFlags(state);
      details.replaceChildren(...describe(view));
      showReport(report, view.report);

      if (own.length !== rows.size || own.some((unit) => !rows.has(unit.id))) rebuildList(own);
      for (const unit of own) {
        const { button, status, brief, moves } = rows.get(unit.id)!;
        const { hp, movement } = unitTypeDef(rules, unit.type);
        const [left, all] = isWing(unit) ? [unit.calls, rules.combat.control.calls] : isOnMap(unit) ? [unit.movesLeft, movement] : [0, 0];
        status.textContent = isWing(unit)
          ? t(unit.struck ? 'wing.rowSpent' : 'wing.row', { hp: unit.hp, calls: unit.calls })
          : isOnMap(unit) ? t('unit.row', { hp: unit.hp, left, total: all }) : t('reserve.row', { hp: unit.hp });
        button.classList.toggle('held', !isWing(unit) && !isOnMap(unit));
        button.classList.toggle('cut-off', view.cutOff.has(unit.id));
        brief.textContent = t('gauge.hp', { hp: unit.hp });
        if (moves.childElementCount !== all) moves.replaceChildren(...Array.from({ length: all }, () => element('i', '')));
        [...moves.children].forEach((pip, i) => pip.classList.toggle('on', i < left));
        button.style.setProperty('--share', String(unit.hp / hp));
        button.classList.toggle('whole', unit.hp === hp);
        button.dataset.level = unit.hp > hp * 0.6 ? 'good' : unit.hp > hp * 0.3 ? 'fair' : 'poor';
        button.classList.toggle('spent', spent.has(unit.id));
        button.setAttribute('aria-pressed', String(unit.id === (selected ?? view.wing ?? view.waiting)?.id));
      }

      endTurn.disabled = state.victory !== null || player === null;
      const before = computerMoves;
      computerMoves = !endTurn.disabled && view.computerMoves;
      if (computerMoves !== before) changedAt = performance.now();
      setLabel(endTurn, t(computerMoves ? 'turn.skip' : 'turn.end'), computerMoves ? 'skip' : 'check');
      endTurn.dataset.tip = computerMoves ? 'skipAhead' : 'endTurn';
      updateBanner(view);
    },
    announce(message) {
      live.textContent = message;
    },
  };
}
