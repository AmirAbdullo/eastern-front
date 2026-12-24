import { riverCrossing } from '../../data/battles/riverCrossing';
import { ruleset } from '../../data/ruleset';
import { tacticalWeights } from '../../data/tacticalAi';
import { planNextStep } from '../ai/tactical';
import { applyAction, holdsAllObjectives } from '../core/actions';
import { createBattle, terrainAt, unitAt, unitById, unitTypeDef, wingById } from '../core/battle';
import { canAct, strikeTargets, targetsOf } from '../core/combat';
import {
  fromOffset, hexKey, hexToPoint, inGrid, pointToHex, sameHex, toOffset, type Hex, type Point,
} from '../core/hex';
import { pathTo, reachableHexes, type Reach } from '../core/movement';
import type { ActionResult, BattleAction, BattleEvent, BattleState, Unit, Wing } from '../core/types';
import { HEX_SIZE, HEX_WIDTH, mapBounds } from '../render/camera';
import { listenToMap } from '../render/input';
import { drawMap, type FloatingText } from '../render/mapView';
import { createPanel } from '../render/panel';
import { fullName, unitName } from '../render/parts';
import { reducedMotion } from '../render/motion';
import { createViewport } from '../render/viewport';
import { play } from '../sound';
import { t } from '../text';
import { count } from '../analytics';
import { createPace } from './pace';

const SLIDE_MS_PER_HEX = 110;
const FLOAT_MS = 1300;
/** How long after a hit the hit back shows. */
const COUNTER_DELAY_MS = 350;
/** How long the player gets to take in what the computer did. */
const AFTER_MOVE_MS = 150;
const AFTER_ATTACK_MS = 1000;
const ZOOM_STEP = 1.3;

const screen = document.querySelector<HTMLElement>('#battle')!;

/** A battle of the campaign. The campaign keeps its state; this screen only plays it. */
export interface Match {
  readonly title: string;
  readonly player: string;
  readonly state: BattleState;
  play(action: BattleAction): ActionResult;
  /** The battle is over and the player has seen the result. */
  finish(): void;
}

/* ---------- State: the battle itself, and what the player is looking at ---------- */

let battle: BattleState = newBattleState();
/** The side the person plays; the computer plays the others. Null until they choose. */
let player: string | null = null;
let match: Match | null = null;
/** The practice battle, while a match has the screen. */
let practice: { battle: BattleState; player: string | null; report: string[] } | null = null;
/** The player lets the computer play their side of the match to the end. */
let autopilot = false;

/** A unit on the map, or an air wing. */
let selectedId: string | null = null;
let reach: Reach | null = null;
let focus: Hex | null = null;
/** Where the arrow keys are. Kept when the mouse takes over the focus. */
let cursor: Hex = battle.units[0]!.hex;
/** The last finger tap or mouse click decides how attacks are confirmed. */
let touch = false;
let report: string[] = [];
let floats: { text: string; at: Point; startedAt: number }[] = [];
let slide: { unitId: string; path: Point[]; startedAt: number } | null = null;

const canvas = screen.querySelector<HTMLCanvasElement>('.map')!;
const toCampaign = screen.querySelector<HTMLElement>('[data-action=open-campaign]')!;
const pace = createPace();

const panel = createPanel(screen, ruleset, {
  selectUnit(id) {
    const unit = unitById(battle, id);
    if (isPlayersTurn()) select(id);
    else if (unit) {
      focus = unit.hex;
      refresh();
    }
    if (unit) bringIntoView(unit.hex);
  },
  endTurn,
  skip: pace.skip,
  newBattle,
  leaveMatch,
});

/* ---------- Drawing ---------- */

let frame = 0;
const viewport = createViewport(canvas, () => mapBounds(battle.map), armyCenter, redraw);

function redraw(): void {
  frame ||= requestAnimationFrame((now) => {
    frame = 0;
    if (!viewport.open) return;
    const at = slidePosition(now);
    const target = focus && reach?.get(hexKey(focus));
    drawMap(
      viewport.ctx,
      {
        state: battle,
        camera: viewport.camera,
        view: viewport.size,
        selectedId,
        reach,
        path: reach && target?.canStop ? pathTo(reach, target.hex) : [],
        focus,
        sliding: slide && at ? { unitId: slide.unitId, at } : null,
        targets: targets().map((unit) => unit.hex),
        spent: spentUnits(),
        floats: floatsAt(now),
      },
      viewport.pixelRatio,
    );
    if (slide || floats.length > 0) redraw();
  });
}

function slidePosition(now: number): Point | null {
  if (!slide) return null;
  const progress = Math.max(now - slide.startedAt, 0) / SLIDE_MS_PER_HEX;
  const step = Math.floor(progress);
  const from = slide.path[step];
  const to = slide.path[step + 1];
  if (!from || !to) {
    slide = null;
    return null;
  }
  const part = progress - step;
  return { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };
}

/** Damage numbers rise and fade. With reduced motion they only show for a while. */
function floatsAt(now: number): FloatingText[] {
  floats = floats.filter((float) => now - float.startedAt < FLOAT_MS);
  return floats
    .filter((float) => now >= float.startedAt)
    .map(({ text, at, startedAt }) => {
      const age = (now - startedAt) / FLOAT_MS;
      // Above the unit, so its new HP stays readable.
      const y = at.y - 34;
      if (reducedMotion()) return { text, at: { x: at.x, y }, alpha: 1 };
      return { text, at: { x: at.x, y: y - 22 * age }, alpha: Math.min(1, 3 * (1 - age)) };
    });
}

function refresh(): void {
  toCampaign.hidden = match === null;
  finishButton.hidden = match === null || autopilot || battle.victory !== null;
  panel.update({
    state: battle,
    title: match?.title ?? null,
    computerMoves: !isPlayersTurn(),
    player,
    selected: selectedUnit(),
    wing: selectedWing(),
    reach,
    targets: targets(),
    spent: spentUnits(),
    focus,
    report,
    touch,
  });
  redraw();
}

/* ---------- What the player can do ---------- */

function newBattleState(): BattleState {
  const [seed] = crypto.getRandomValues(new Uint32Array(1));
  return createBattle(riverCrossing, ruleset, seed);
}

function isPlayersTurn(): boolean {
  return battle.activeSide === player && !battle.victory && !autopilot;
}

function selectedUnit(): Unit | null {
  return selectedId === null ? null : (unitById(battle, selectedId) ?? null);
}

function selectedWing(): Wing | null {
  return selectedId === null ? null : (wingById(battle, selectedId) ?? null);
}

function targets(): Unit[] {
  const wing = selectedWing();
  if (wing) return strikeTargets(battle, wing);
  const unit = selectedUnit();
  return unit ? targetsOf(battle, ruleset, unit) : [];
}

/** Units and wings of the side to move that can still do something. */
function readyIds(): string[] {
  const own = <T extends { readonly side: string }>(list: readonly T[]) =>
    list.filter(({ side }) => side === battle.activeSide);
  return [
    ...own(battle.units).filter((unit) => canAct(battle, ruleset, unit)),
    ...own(battle.wings).filter((wing) => strikeTargets(battle, wing).length > 0),
  ].map(({ id }) => id);
}

function spentUnits(): Set<string> {
  const ready = new Set(readyIds());
  const own = [...battle.units, ...battle.wings].filter(({ side }) => side === battle.activeSide);
  return new Set(own.map(({ id }) => id).filter((id) => !ready.has(id)));
}

function select(id: string | null): void {
  selectedId = id;
  const unit = selectedUnit();
  reach = unit && reachableHexes(battle, ruleset, unit);
  if (unit) {
    cursor = unit.hex;
    focus = unit.hex;
    panel.announce(t('unit.selected', unitVars(unit)));
  }
  const wing = selectedWing();
  if (wing) {
    focus = null;
    panel.announce(t(wing.struck ? 'wing.selectedSpent' : 'wing.selected', { unit: unitName(wing), hp: wing.hp }));
  }
  refresh();
}

function unitVars(unit: Unit) {
  return {
    unit: unitName(unit),
    hp: unit.hp,
    left: unit.movesLeft,
    total: unitTypeDef(ruleset, unit.type).movement,
    terrain: t(`terrain.${terrainAt(battle, unit.hex)}`),
    targets: targetsOf(battle, ruleset, unit).length,
  };
}

/** A tap, a click, or Enter on a hex: attack or move there, pick the unit on it, or look at it. */
function activate(hex: Hex): void {
  const wasFocused = focus !== null && sameHex(focus, hex);
  focus = hex;
  cursor = hex;
  const unit = selectedUnit();
  const wing = selectedWing();
  const here = unitAt(battle, hex);
  if ((unit || wing) && here && targets().some((target) => target.id === here.id)) {
    // A finger cannot hover, so its first tap shows the forecast and the second one attacks.
    if (touch && !wasFocused) refresh();
    else if (wing) order({ type: 'strike', wingId: wing.id, targetId: here.id });
    else order({ type: 'attack', unitId: unit!.id, targetId: here.id });
    return;
  }
  if (unit && !sameHex(unit.hex, hex) && reach?.get(hexKey(hex))?.canStop) {
    order({ type: 'move', unitId: unit.id, to: hex });
    return;
  }
  const own = isPlayersTurn() && here?.side === player ? here.id : null;
  select(own === selectedId ? null : own);
}

/** Runs an action through the rules, then shows it. Returns what came of it in words. */
function perform(action: BattleAction): string {
  const before = battle;
  const result = match ? match.play(action) : applyAction(battle, ruleset, action);
  battle = result.state;
  if (!pace.skipping) {
    animate(result.events);
    playSounds(action, result.events);
  }
  if (battle.victory && player !== null) play(battle.victory.side === player ? 'won' : 'lost');
  return tell(before, result.events);
}

/** The player moves or attacks with a unit, or strikes with a wing. */
function order(action: Exclude<BattleAction, { type: 'endTurn' }>): void {
  const news = perform(action);
  report = news ? [news] : [];
  if (action.type === 'strike') {
    select(null);
    panel.announce(news);
    return;
  }
  // Keep the unit in hand only while it has something left to do.
  const actor = unitById(battle, action.unitId);
  select(actor && canAct(battle, ruleset, actor) ? actor.id : null);
  const moved = actor && action.type === 'move' ? t('unit.moved', unitVars(actor)) : '';
  panel.announce([moved, news].filter(Boolean).join(' '));
}

function playSounds(action: BattleAction, events: readonly BattleEvent[]): void {
  if (events.some(({ type }) => type === 'hit')) play(action.type === 'strike' ? 'strike' : 'shot');
  else if (events.some(({ type }) => type === 'moved')) play('move');
}

function animate(events: readonly BattleEvent[]): void {
  const now = performance.now();
  const point = (hex: Hex) => hexToPoint(hex, HEX_SIZE);
  slide = null;
  for (const event of events) {
    if (event.type === 'hit') {
      const startedAt = now + (event.counter ? COUNTER_DELAY_MS : 0);
      floats.push({ text: `−${event.damage}`, at: point(event.hex), startedAt });
    } else if (event.type === 'trapped') {
      floats.push({
        text: `−${event.damage}`, at: point(event.hex), startedAt: now + COUNTER_DELAY_MS / 2,
      });
    } else if (event.type === 'moved' && !reducedMotion()) {
      slide = { unitId: event.unitId, path: event.path.map(point), startedAt: now };
    } else if (event.type === 'retreated' && !reducedMotion()) {
      slide = { unitId: event.unitId, path: [event.from, event.to].map(point), startedAt: now };
    }
  }
}

/** Puts the events into words. Names come from the state before, since a unit may be gone now. */
function tell(before: BattleState, events: readonly BattleEvent[]): string {
  const name = (id: string) => fullName(unitById(before, id) ?? wingById(before, id)!);
  const lines = events.flatMap((event): string[] => {
    switch (event.type) {
      case 'hit': {
        const strike = wingById(before, event.byId) !== undefined;
        const key = strike ? 'report.strike' : event.counter ? 'report.counter' : 'report.hit';
        return [t(key, { by: name(event.byId), unit: name(event.unitId), damage: event.damage })];
      }
      case 'shotAt':
        return [t('report.shotAt', { damage: event.damage })];
      case 'trapped':
        return [t('report.trapped', { damage: event.damage })];
      case 'retreated':
        return [t('report.retreated', { unit: name(event.unitId) })];
      case 'destroyed':
        return [t('report.destroyed', { unit: name(event.unitId) })];
      case 'captured':
        return [t('report.captured', { side: t(`side.${event.side}`) })];
      case 'turnStarted': {
        const holder = battle.sides.find((side) => holdsAllObjectives(battle, side));
        const warn = holder !== undefined && holder !== event.side;
        return warn ? [t('report.lastChance', { side: t(`side.${holder}`) })] : [];
      }
      case 'won':
        return [t('report.won', { side: t(`side.${event.victory.side}`) })];
      case 'moved':
        return [];
    }
  });
  return lines.join(' ');
}

function endTurn(): void {
  if (!isPlayersTurn()) return;
  const news = perform({ type: 'endTurn' });
  report = news ? [news] : [];
  select(null);
  void playComputer();
}

/** Shows the player their army at the start of their turn. */
function startTurn(): void {
  focus = null;
  viewport.center(armyCenter());
  refresh();
  const side = t(`side.${battle.activeSide}`);
  const started = t('turn.started', { turn: battle.turn, side });
  panel.announce([`${started}.`, ...report].join(' '));
}

function newBattle(side: string): void {
  count('practice_start', { side });
  pace.cancel();
  battle = newBattleState();
  player = side;
  report = [];
  clearView();
  canvas.focus();
  if (isPlayersTurn()) startTurn();
  else void playComputer();
}

/** Forgets what was picked, looked at and animated in the battle before. */
function clearView(): void {
  floats = [];
  slide = null;
  focus = null;
  cursor = battle.units[0]!.hex;
  select(null);
}

/* ---------- Battles of the campaign ---------- */

/** Puts a battle of the campaign on this screen. The practice battle waits until it is over. */
export function openMatch(next: Match): void {
  pace.cancel();
  practice = { battle, player, report };
  match = next;
  battle = next.state;
  player = next.player;
  report = [];
  clearView();
  viewport.reset();
  if (isPlayersTurn()) startTurn();
  else void playComputer();
}

export function matchOpen(): boolean {
  return match !== null;
}

function leaveMatch(): void {
  const { finish } = match!;
  dropMatch();
  finish();
}

/** Takes the match off the screen and brings back the practice battle. */
export function dropMatch(): void {
  if (!match) return;
  pace.cancel();
  match = null;
  autopilot = false;
  ({ battle, player, report } = practice!);
  practice = null;
  clearView();
  viewport.reset();
  if (player !== null && !battle.victory && !isPlayersTurn()) void playComputer();
}

const finishButton = screen.querySelector<HTMLButtonElement>('.finish')!;
finishButton.addEventListener('click', () => {
  if (!match || battle.victory || autopilot) return;
  const playersTurn = isPlayersTurn();
  autopilot = true;
  select(null);
  // During the computer's turn it is already playing, and simply does not stop.
  if (playersTurn) void playComputer();
  pace.skip();
});

/* ---------- The computer's turn ---------- */

/** Plays every side that is not the player's, one step at a time, slowly enough to follow. */
async function playComputer(): Promise<void> {
  const wait = pace.begin();
  panel.announce([...report, t('report.computer', { side: t(`side.${battle.activeSide}`) })].join(' '));
  if (!(await wait(AFTER_MOVE_MS * 2))) return;
  while (!battle.victory && !isPlayersTurn()) {
    for (const action of planNextStep(battle, ruleset, tacticalWeights)) {
      const news = perform(action);
      if (news) {
        report = [...report, news];
        panel.announce(news);
      }
      if (action.type !== 'endTurn') {
        const actor = unitById(battle, action.type === 'strike' ? action.targetId : action.unitId);
        if (actor && !pace.skipping) bringIntoView(actor.hex);
      }
      refresh();
      const moving = slide ? (slide.path.length - 1) * SLIDE_MS_PER_HEX : 0;
      const fought = action.type === 'attack' || action.type === 'strike';
      if (!(await wait(fought ? AFTER_ATTACK_MS : moving + AFTER_MOVE_MS))) return;
    }
  }
  pace.finish();
  if (isPlayersTurn()) startTurn();
}

function selectNext(): void {
  if (!isPlayersTurn()) return;
  const ready = readyIds();
  const next = ready[(ready.indexOf(selectedId ?? '') + 1) % ready.length];
  if (next === undefined) return;
  select(next);
  const unit = selectedUnit();
  if (unit) bringIntoView(unit.hex);
}

/* ---------- Camera ---------- */

function bringIntoView(hex: Hex): void {
  viewport.show(hexToPoint(hex, HEX_SIZE), HEX_WIDTH);
}

/** Middle of the player's army: what a small screen shows at the start of a turn. */
function armyCenter(): Point {
  const own = battle.units.filter((unit) => unit.side === (player ?? battle.activeSide));
  const points = (own.length > 0 ? own : battle.units)
    .map((unit) => hexToPoint(unit.hex, HEX_SIZE));
  const sum = points.reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y }), { x: 0, y: 0 });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

/* ---------- Input ---------- */

function hexUnder(at: Point): Hex | null {
  const hex = pointToHex(viewport.toMap(at), HEX_SIZE);
  return inGrid(battle.map, hex) ? hex : null;
}

listenToMap(canvas, {
  tap(at, byFinger) {
    touch = byFinger;
    const hex = hexUnder(at);
    if (hex) activate(hex);
    else select(null);
  },
  hover(at) {
    const hex = at && hexUnder(at);
    if (hex === focus || (hex && focus && sameHex(hex, focus))) return;
    focus = hex;
    refresh();
  },
  pan: viewport.pan,
  zoom: viewport.zoom,
});

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

canvas.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const arrow = ARROWS[event.key];
  if (arrow) {
    const { col, row } = toOffset(cursor);
    const next = fromOffset(col + arrow[0], row + arrow[1]);
    if (inGrid(battle.map, next)) cursor = next;
    focus = cursor;
    bringIntoView(cursor);
    refresh();
    panel.announce(describeCursor());
  } else if (event.key === 'Enter' || event.key === ' ') {
    touch = false;
    activate(cursor);
  }
  else if (event.key === 'Escape') select(null);
  else if (event.key === 'n' || event.key === 'N') selectNext();
  else if (event.key === '+' || event.key === '=') viewport.zoom(ZOOM_STEP);
  else if (event.key === '-') viewport.zoom(1 / ZOOM_STEP);
  else return;
  event.preventDefault();
});

function describeCursor(): string {
  const { col, row } = toOffset(cursor);
  const unit = unitAt(battle, cursor);
  const where = { terrain: t(`terrain.${terrainAt(battle, cursor)}`), col: col + 1, row: row + 1 };
  const what = unit
    ? t('cursor.unit', { ...where, unit: fullName(unit), hp: unit.hp })
    : t('cursor.empty', where);
  const target = reach?.get(hexKey(cursor));
  return target?.canStop ? `${what}, ${t('cursor.reach', { cost: target.cost })}` : what;
}

screen.querySelector('[data-action=zoom-in]')!.addEventListener('click', () => viewport.zoom(ZOOM_STEP));
screen.querySelector('[data-action=zoom-out]')!.addEventListener('click', () => viewport.zoom(1 / ZOOM_STEP));

void document.fonts.load('700 13px "Sofia Sans Condensed Variable"').then(redraw);
refresh();
