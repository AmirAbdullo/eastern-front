import '@fontsource-variable/league-gothic/index.css';
import '@fontsource/libre-caslon-text/latin-400.css';
import '@fontsource/libre-caslon-text/latin-ext-400.css';
import '@fontsource/libre-caslon-text/latin-400-italic.css';
import '../styles/battle-scene.css';
import { riverCrossing } from '../../data/battles/riverCrossing';
import { ruleset } from '../../data/ruleset';
import { tacticalWeights } from '../../data/tacticalAi';
import { planNextStep } from '../ai/tactical';
import { applyAction, holdsAllObjectives } from '../core/actions';
import { createBattle, terrainAt, unitAt, unitById, unitTypeDef, wingById } from '../core/battle';
import { canAct, forecast, forecastStrike, strikeTargets, targetsOf } from '../core/combat';
import {
  fromOffset, hexKey, hexToPoint, inGrid, pointToHex, sameHex, toOffset, type Hex, type Point,
} from '../core/hex';
import { entryHexes, hasWayOut, pathTo, reachableHexes, type Reach } from '../core/movement';
import type { ActionResult, BattleAction, BattleEvent, BattleState, Unit, Waiting, Wing } from '../core/types';
import { createBoard, type Target } from '../render/battle/board';
import { createHud } from '../render/battle/hud';
import { cameraArea } from '../render/battle/layout';
import { sound } from '../render/battle/noise';
import { createRig } from '../render/battle/rig';
import { SUMMER, type Season } from '../render/battle/season';
import { createSummary } from '../render/battle/summary';
import { count as addUp, keepTally, keptTally, startTally, type Tally } from '../render/battle/tally';
import { HEX_SIZE, HEX_WIDTH } from '../render/camera';
import { listenForSteering, listenToMap } from '../render/input';
import { whenFlagLoads } from '../render/flags';
import { whenBaked } from '../render/models/sprites';
import { createPanel } from '../render/panel';
import { element, fullName, sideButton, unitName } from '../render/parts';
import { equipmentRow } from '../render/pictures';
import { createTip } from '../render/tip';
import { reducedMotion, whenMotionChanges } from '../render/motion';
import { createStage } from '../render/stage';
import { createViewport } from '../render/viewport';
import { tensionOf } from '../audio/tension';
import { setScene } from '../sound';
import { t } from '../text';
import { count } from '../analytics';
import { createPace } from './pace';
import { scrollsAtEdge } from './steering';
import { inLessons } from './teacher';

/** How long the player gets to take in what the computer did. */
const AFTER_MOVE_MS = 150;
const AFTER_ATTACK_MS = 450;
const ZOOM_STEP = 1.3;
/** Between the last blast and the report. */
const BEFORE_REPORT_MS = 900;
/** Water, flags and smoke move while nobody does anything, but need not do so 60 times a second. */
const IDLE_MS = 30;
/** How long the camera moves in at the start. */
const APPROACH_MS = 1100;

const screen = document.querySelector<HTMLElement>('#battle')!;

/** A battle of the campaign. The campaign keeps its state; this screen only plays it. */
export interface Match {
  readonly title: string;
  readonly player: string;
  readonly state: BattleState;
  /** For the title before the battle and the report after it. */
  readonly place: string;
  readonly date: string;
  /** What time of the year the ground shows. */
  readonly season: Season;
  /** The player wants to take the place, and does not hold it. */
  readonly attacks: boolean;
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
let practice: { battle: BattleState; player: string | null; report: string[]; tally: Tally } | null = null;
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
/** What the report after the battle is made of. */
let tally: Tally = startTally(battle);
/** The title waits for the screen to open. */
let opening: { again: boolean; then: () => void } | null = null;
/** The battle is over, but the player has not read the report yet. */
let unread = false;
let reportTimer = 0;
/** Shows moves and fire. What it plays may be a moment behind the battle. */
const stage = createStage(ruleset);
stage.reset(battle);
/** How long the last action takes to show, in milliseconds. */
let showing = 0;
/** Until then the last action still shows. */
let showsUntil = 0;
/** Where the mouse rests on the map, until it clicks. */
let mouse: Point | null = null;

const canvas = screen.querySelector<HTMLCanvasElement>('.map')!;
const toCampaign = screen.querySelector<HTMLElement>('[data-action=open-campaign]')!;
const pace = createPace();
const board = createBoard(redraw);
const rig = createRig();
const hud = createHud(screen, screen.querySelector('main')!);
const summary = createSummary(screen, ruleset);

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
  holdBack(id) {
    if (isPlayersTurn()) order({ type: 'holdBack', unitId: id });
  },
  endTurn,
  skip: pace.skip,
  newBattle,
  leaveMatch,
  openReport: () => showReport(false),
});

/* ---------- Drawing ---------- */

let frame = 0;
let idle = 0;
/** Attacks that are possible, and units that are done. Worked out when something changes, and not for every frame. */
let aims: readonly Target[] = [];
let spent: ReadonlySet<string> = new Set();
let cutOff: ReadonlySet<string> = new Set();
const steering = listenForSteering({
  ready: () => !screen.hidden && !document.querySelector('dialog[open]') && !hud.opening,
  atEdge: scrollsAtEdge,
  wake: () => viewport.wake(),
});
const viewport = createViewport(canvas, () => cameraArea(battle.map), armyCenter, redraw, {
  steering,
  rested: () => pointer.again(),
});
whenBaked(redraw);
whenFlagLoads(redraw);
// At rest it draws nothing, so what may move again has to be started.
whenMotionChanges(redraw);

function redraw(): void {
  frame ||= requestAnimationFrame((now) => {
    frame = 0;
    clearTimeout(idle);
    // Nobody sees it while the other screen is open.
    if (!viewport.open || canvas.clientWidth === 0) return;
    const travels = viewport.step(now);
    const still = reducedMotion();
    if (opening) {
      const { again, then } = opening;
      opening = null;
      openTitle(again, still, then);
    }
    const seen = stage.frame(battle, now);
    for (const cue of seen.cues) {
      if (cue.kind === 'sound') sound(cue.moment);
      else if (cue.kind === 'hurt') hud.hurt(cue.damage, cue.gone, still);
      else if (!still) rig.kick(cue.size, now);
    }
    const { camera, moving } = rig.follow(viewport.camera, viewport.size, now);
    const target = focus && reach?.get(hexKey(focus));
    const actor = selectedUnit() ?? selectedWing();
    const painting = board.draw(viewport.ctx, {
      state: battle,
      season: seasonNow(),
      camera,
      view: viewport.size,
      pixelRatio: viewport.pixelRatio,
      now,
      selectedId,
      reach,
      path: reach && target?.canStop && !seen.acting ? pathTo(reach, target.hex) : [],
      focus,
      firm: document.activeElement === canvas && focus !== null && sameHex(focus, cursor),
      stage: seen,
      targets: seen.acting ? [] : aims,
      attacker: actor && (actor.nation ?? actor.side),
      spent,
      cutOff,
      still,
    });
    if (seen.busy || travels || moving || painting || hud.opening) redraw();
    else if (!still) idle = window.setTimeout(redraw, IDLE_MS);
  });
}

/** The state that `cutOff` was worked out for. The mouse asks for a refresh much more often than the battle changes. */
let cutOffIn: BattleState | null = null;

function refresh(): void {
  const unit = selectedUnit();
  const wing = selectedWing();
  aims = targets().map((target) => ({
    hex: target.hex,
    forecast: wing ? forecastStrike(battle, ruleset, wing, target) : forecast(battle, ruleset, unit!, target),
  }));
  spent = battle.victory ? new Set() : spentUnits();
  if (cutOffIn !== battle) {
    cutOffIn = battle;
    cutOff = new Set(battle.victory ? [] : battle.units.filter((one) => !hasWayOut(battle, ruleset, one)).map(({ id }) => id));
  }
  toCampaign.hidden = match === null;
  finishButton.hidden = match === null || autopilot || battle.victory !== null;
  panel.update({
    state: battle,
    title: match?.title ?? null,
    reading: unread || summary.open,
    computerMoves: !isPlayersTurn(),
    player,
    selected: unit,
    wing,
    waiting: selectedWaiting(),
    cutOff,
    reach,
    targets: targets(),
    spent,
    focus,
    report,
    touch,
  });
  if (!screen.hidden) hearBattle();
  updateTip();
  redraw();
}

/** The music of the battle, as tense as the battle is. */
export function hearBattle(): void {
  setScene('battle', tensionOf(battle, ruleset, player));
}

/* ---------- What the player can do ---------- */

function newBattleState(): BattleState {
  const [seed] = crypto.getRandomValues(new Uint32Array(1));
  return createBattle(riverCrossing, ruleset, seed);
}

/** The practice battle has no date, and is fought in summer. */
function seasonNow(): Season {
  return match?.season ?? SUMMER;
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

function selectedWaiting(): Waiting | null {
  return battle.reserve.find(({ id }) => id === selectedId) ?? null;
}

/** The hexes where a unit of the reserve can come in right now, in the form of a reach: it pays nothing for them. */
function entryReach(unit: Waiting): Reach {
  const open = isPlayersTurn() && !battle.committed && battle.turn > 1 ? entryHexes(battle, ruleset, unit.type, unit.side) : [];
  return new Map(open.map((hex) => [hexKey(hex), { hex, cost: 0, from: null, canStop: true }]));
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
    ...own(battle.reserve).filter((unit) => entryReach(unit).size > 0),
  ].map(({ id }) => id);
}

function spentUnits(): Set<string> {
  const ready = new Set(readyIds());
  const own = [...battle.units, ...battle.wings, ...battle.reserve].filter(({ side }) => side === battle.activeSide);
  return new Set(own.map(({ id }) => id).filter((id) => !ready.has(id)));
}

function select(id: string | null): void {
  selectedId = id;
  const unit = selectedUnit();
  const waiting = selectedWaiting();
  reach = unit ? reachableHexes(battle, ruleset, unit) : waiting && entryReach(waiting);
  if (waiting) {
    focus = null;
    panel.announce(t(reach!.size > 0 ? 'reserve.selected' : 'reserve.selectedLater', { unit: unitName(waiting), hp: waiting.hp }));
    const [entry] = reach!.values();
    if (entry) bringIntoView(entry.hex);
  }
  if (unit) {
    cursor = unit.hex;
    focus = unit.hex;
    panel.announce(t('unit.selected', unitVars(unit)));
  }
  const wing = selectedWing();
  if (wing) {
    focus = null;
    panel.announce(t(wing.calls === 0 ? 'wing.selectedDone' : wing.struck ? 'wing.selectedSpent' : 'wing.selected', { unit: unitName(wing), hp: wing.hp }));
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
  const waiting = selectedWaiting();
  if (waiting && reach?.has(hexKey(hex))) {
    order({ type: 'commit', unitId: waiting.id, to: hex });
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
  const how = pace.skipping ? 'skip' : reducedMotion() ? 'still' : 'play';
  showing = stage.show(before, battle, result.events, performance.now(), how, player);
  showsUntil = performance.now() + showing;
  tally = addUp(tally, result.events);
  // The tutorial is not saved, and the count of a saved battle must not be lost to it.
  if (match && !inLessons()) keepTally(tally, battle);
  if (battle.victory && player !== null) {
    unread = true;
    clearTimeout(reportTimer);
    reportTimer = window.setTimeout(() => {
      sound(battle.victory!.side === player ? 'won' : 'lost');
      showReport(true);
    }, showing + (pace.skipping ? 250 : BEFORE_REPORT_MS));
  }
  return tell(before, result.events);
}

/** The player moves or attacks with a unit, strikes with a wing, or calls on the reserve. */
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

/** Puts the events into words. Names come from the state before, since a unit may be gone now. */
function tell(before: BattleState, events: readonly BattleEvent[]): string {
  const name = (id: string) => fullName(unitById(before, id) ?? wingById(before, id) ?? before.reserve.find((unit) => unit.id === id)!);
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
      case 'routed':
        return [t('report.routed', { unit: name(event.unitId), damage: event.damage })];
      case 'heldBack':
        return [t('report.heldBack', { unit: name(event.unitId) })];
      case 'committed':
        return [t('report.committed', { unit: name(event.unitId) })];
      case 'moved':
        return [];
    }
  });
  return lines.join(' ');
}

function endTurn(): void {
  if (hud.opening) hud.skip();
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
  announceTurn();
  const side = t(`side.${battle.activeSide}`);
  const started = t('turn.started', { turn: battle.turn, side });
  panel.announce([`${started}.`, ...report].join(' '));
}

/** A ribbon across the map says whose turn it is. */
function announceTurn(): void {
  const own = battle.activeSide === player;
  sound(own ? 'turn' : 'enemyTurn');
  const last = battle.limits?.lastTurn;
  const note = last === undefined ? t('turn.number', { turn: battle.turn }) : t('turn.numberOf', { turn: Math.min(battle.turn, last), last });
  hud.ribbon(battle.activeSide, own, note, reducedMotion());
}

function newBattle(side: string): void {
  count('practice_start', { side });
  pace.cancel();
  battle = newBattleState();
  player = side;
  report = [];
  tally = startTally(battle);
  clearView();
  canvas.focus();
  begin(false);
}

/** Shows the title of the battle, and then lets it start. */
function begin(again: boolean): void {
  board.prepare(battle, seasonNow());
  hud.cover();
  opening = {
    again,
    then() {
      if (isPlayersTurn()) startTurn();
      else if (!battle.victory) void playComputer();
    },
  };
  redraw();
}

function openTitle(again: boolean, still: boolean, then: () => void): void {
  const side = player ?? battle.sides[0]!;
  const enemy = battle.sides.find((other) => other !== side)!;
  const place = match?.place ?? t('opening.practice');
  const date = match?.date ?? t('opening.practiceDay');
  panel.announce(`${place}. ${date}. ${t(`side.${side}`)} ${t('opening.versus')} ${t(`side.${enemy}`)}.`);
  sound('opening');
  hud.open({ state: battle, player, place, date, again, still }, {
    ready: () => board.ready,
    lift() {
      if (still) return;
      if (!again) stage.enter(battle, performance.now() + 120);
      rig.approach(performance.now(), again ? APPROACH_MS / 2 : APPROACH_MS);
      redraw();
    },
    done(skipped) {
      // Whoever does not want to wait finds everyone in place.
      if (skipped) stage.reset(battle);
      then();
      redraw();
    },
  });
}

/* ---------- The report after a battle ---------- */

function showReport(fresh: boolean): void {
  if (!battle.victory || player === null) return;
  unread = false;
  summary.show({
    state: battle, tally, player, fresh, still: reducedMotion(),
    place: match?.place ?? t('opening.practice'),
    date: match?.date ?? t('opening.practiceDay'),
    stakes: match && { region: match.place, attacks: match.attacks },
  }, {
    leave: match && leaveMatch,
    again: () => battle.sides.map((side) => sideButton(side, newBattle)),
    look() {
      summary.close();
      refresh();
    },
  });
  refresh();
}

/** Forgets what was picked, looked at and animated in the battle before. */
function clearView(): void {
  clearTimeout(reportTimer);
  unread = false;
  opening = null;
  summary.close();
  hud.clear();
  stage.reset(battle);
  focus = null;
  cursor = battle.units[0]!.hex;
  select(null);
}

/* ---------- Battles of the campaign ---------- */

/** Puts a battle of the campaign on this screen. The practice battle waits until it is over. */
export function openMatch(next: Match): void {
  pace.cancel();
  practice = { battle, player, report, tally };
  match = next;
  battle = next.state;
  player = next.player;
  report = [];
  const fresh = battle.turn === 1 && battle.activeSide === battle.sides[0] && battle.units.every((unit) => canStillDoAll(unit));
  tally = (fresh ? null : keptTally(battle)) ?? startTally(battle);
  clearView();
  viewport.reset();
  if (battle.victory) showReport(false);
  else begin(!fresh);
}

/** The unit has not moved or fired this turn. */
function canStillDoAll(unit: Unit): boolean {
  return !unit.attacked && unit.movesLeft >= unitTypeDef(ruleset, unit.type).movement;
}

/** The unit in the player's hand. */
export const pickedInBattle = (): string | null => selectedId;

/** The title of the battle is still up, or about to come. */
export const battleOpens = (): boolean => opening !== null || hud.opening;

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
  ({ battle, player, report, tally } = practice!);
  practice = null;
  clearView();
  viewport.reset();
  // Behind the campaign, so nobody has to hear whose turn it is there.
  if (player !== null && !battle.victory && !isPlayersTurn()) void playComputer(true);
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
async function playComputer(quietly = false): Promise<void> {
  const wait = pace.begin();
  if (!pace.skipping && !quietly) announceTurn();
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
      const fought = action.type === 'attack' || action.type === 'strike';
      if (!(await wait(showing + (fought ? AFTER_ATTACK_MS : AFTER_MOVE_MS)))) return;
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
  pointer.forget();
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

const tip = createTip(canvas);

/** What the unit under the mouse fights with. */
function updateTip(): void {
  const hex = mouse && hexUnder(mouse);
  const unit = hex && unitAt(battle, hex);
  // For an enemy that can be attacked the forecast says it all, and the card would cover it, or the shot.
  if (!unit || performance.now() < showsUntil || targets().some(({ id }) => id === unit.id)) {
    tip.hide();
    return;
  }
  tip.show(mouse!, `${unit.id} ${unit.hp}`, () => [
    element('strong', '', fullName(unit)),
    equipmentRow([unit], 96),
    element('p', '', t('tip.unit', { hp: unit.hp, maxHp: unitTypeDef(ruleset, unit.type).hp })),
  ]);
}

const pointer = listenToMap(canvas, {
  tap(at, byFinger) {
    touch = byFinger;
    // Whoever gives an order wants to see what comes of it.
    mouse = null;
    tip.hide();
    const hex = hexUnder(at);
    if (hex) activate(hex);
    else select(null);
  },
  hover(at) {
    mouse = at;
    updateTip();
    const hex = at && hexUnder(at);
    if (hex === focus || (hex && focus && sameHex(hex, focus))) return;
    focus = hex;
    refresh();
  },
  pan(dx, dy) {
    mouse = null;
    tip.hide();
    viewport.pan(dx, dy);
  },
  zoom: viewport.zoom,
  release: viewport.release,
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
    pointer.forget();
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
  // The panel already has the forecast in words.
  if (unit && targets().some(({ id }) => id === unit.id)) {
    return [what, ...[...screen.querySelectorAll('.details .order')].map((line) => line.textContent)].join('. ');
  }
  const target = reach?.get(hexKey(cursor));
  return target?.canStop ? `${what}, ${t('cursor.reach', { cost: target.cost })}` : what;
}

screen.querySelector('[data-action=zoom-in]')!.addEventListener('click', () => viewport.zoom(ZOOM_STEP));
screen.querySelector('[data-action=zoom-out]')!.addEventListener('click', () => viewport.zoom(1 / ZOOM_STEP));

// Numbers are drawn into the frame of the map once, so the letters have to be there first.
void Promise.all(['700 13px "Sofia Sans Condensed Variable"', '400 13px "League Gothic Variable"'].map((font) => document.fonts.load(font)))
  .then(() => board.prepare(battle, seasonNow()), () => {}).then(redraw);
refresh();
