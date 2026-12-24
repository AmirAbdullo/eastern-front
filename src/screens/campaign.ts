import { campaignRules } from '../../data/campaigns/campaignRules';
import { strategicWeights } from '../../data/strategicAi';
import { planCampaignStep } from '../ai/strategic';
import { applyCampaignAction } from '../core/campaign/actions';
import { attackTargets, canOrder, marchReach, type MarchTarget } from '../core/campaign/march';
import type {
  CampaignAction, CampaignEvent, CampaignState, CampaignUnit, ClashLosses, World,
} from '../core/campaign/types';
import { forecastClash } from '../core/campaign/clash';
import { areEnemies, armyIn, createCampaign, regionDef, sharesVictory, suppliedRegions } from '../core/campaign/world';
import type { Point } from '../core/hex';
import {
  countUnits, createCampaignPanel, dateOf, regionName, totalHp, winPercent,
} from '../render/campaignPanel';
import { listenToMap } from '../render/input';
import { ask } from '../render/question';
import type { FloatingText } from '../render/mapView';
import { reducedMotion } from '../render/motion';
import { isInside, isWater } from '../render/regionShapes';
import { createViewport } from '../render/viewport';
import { drawWorld } from '../render/worldView';
import { play } from '../sound';
import { t } from '../text';
import type { SavedCampaign } from '../core/campaign/save';
import { dropMatch, openMatch } from './battle';
import { count } from '../analytics';
import { createPace } from './pace';
import { store } from './saves';
import { shapesOf, worldOf, worlds } from './worlds';

const SLIDE_MS_PER_REGION = 220;
const FLOAT_MS = 1500;
/** How long the player gets to take in what the computer did. */
const AFTER_MARCH_MS = 60;
const AFTER_ATTACK_MS = 1300;
const ZOOM_STEP = 1.3;
/** Keeps what the camera shows this far from the rim, in map units. */
const RIM = 70;

const screen = document.querySelector<HTMLElement>('#campaign')!;
const canvas = screen.querySelector<HTMLCanvasElement>('.map')!;
const pace = createPace();
const dialog = screen.querySelector<HTMLDialogElement>('.question')!;
const toBattle = screen.querySelector<HTMLElement>('[data-action=open-battle]')!;

/* ---------- State: the campaign itself, and what the player is looking at ---------- */

let world: World = worlds[0]!;
let shapes = shapesOf(world.scenario.id);
let campaign: CampaignState = newState();
/** The side the person plays; the computer plays the others. Null until they choose. */
let player: string | null = null;
/** The region the player picked: one with an army of theirs, or a city that can train. */
let selected: string | null = null;
/** The units of the army there that will go. */
let chosenIds: ReadonlySet<string> = new Set();
let reach: ReadonlyMap<string, MarchTarget> | null = null;
let focus: string | null = null;
/** Where the arrow keys are. */
let cursor: string = campaign.units[0]!.region;
/** The player leaves the enemy's other attacks of this turn to auto-resolve. */
let autoThisTurn = false;
/** Fires when another campaign takes over: whatever still waits for an answer or a battle is off. */
let over = new AbortController();
let report: string[] = [];
let floats: { hp: number; at: Point; startedAt: number }[] = [];
let slide: { unitIds: readonly string[]; path: readonly Point[]; startedAt: number } | null = null;

function newState(): CampaignState {
  const [seed] = crypto.getRandomValues(new Uint32Array(1));
  return createCampaign(world, seed);
}

const panel = createCampaignPanel(screen, campaignRules, {
  selectRegion(id) {
    if (isPlayersTurn()) select(id);
    else {
      focus = id;
      refresh();
    }
    viewport.show(centerOf(id), RIM);
  },
  toggleUnit(id) {
    if (!isPlayersTurn() || !campaign.units.find((unit) => unit.id === id)?.movesLeft) return;
    const next = new Set(chosenIds);
    if (!next.delete(id)) next.add(id);
    choose(next);
    refresh();
  },
  train(unitType) {
    if (!isPlayersTurn() || selected === null) return;
    const news = perform({ type: 'train', region: selected, unitType });
    report = news;
    panel.announce(news.join(' '));
    refresh();
  },
  endTurn,
  skip: pace.skip,
  newCampaign: (side) => newCampaign(world.scenario.id, side),
});

/* ---------- Drawing ---------- */

let frame = 0;
const viewport = createViewport(
  canvas,
  () => ({ x: 0, y: 0, width: shapes.width, height: shapes.height }),
  middleOfInterest,
  redraw,
);

function redraw(): void {
  frame ||= requestAnimationFrame((now) => {
    frame = 0;
    if (!viewport.open) return;
    const at = slidePosition(now);
    const target = focus === null ? undefined : reach?.get(focus);
    drawWorld(
      viewport.ctx,
      {
        state: campaign,
        world,
        shapes,
        camera: viewport.camera,
        view: viewport.size,
        selected,
        reach,
        path: target?.canStop ? target.path : [],
        focus,
        targets: targets(),
        spent: spentRegions(),
        hungry: hungryRegions(),
        sliding: slide && at ? { unitIds: slide.unitIds, at } : null,
        floats: floatsAt(now),
      },
      viewport.pixelRatio,
    );
    if (slide || floats.length > 0) redraw();
  });
}

function slidePosition(now: number): Point | null {
  if (!slide) return null;
  const progress = Math.max(now - slide.startedAt, 0) / SLIDE_MS_PER_REGION;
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

/** HP losses rise and fade. With reduced motion they only show for a while. */
function floatsAt(now: number): FloatingText[] {
  floats = floats.filter((float) => float.hp > 0 && now - float.startedAt < FLOAT_MS);
  return floats.map(({ hp, at, startedAt }) => {
    const age = Math.max(now - startedAt, 0) / FLOAT_MS;
    const still = reducedMotion();
    return {
      text: `−${hp}`,
      at: { x: at.x, y: at.y - 48 - (still ? 0 : 20 * age) },
      alpha: still ? 1 : Math.min(1, 3 * (1 - age)),
    };
  });
}

function refresh(): void {
  panel.update({
    world,
    state: campaign,
    player,
    selected,
    chosen: chosen(),
    reach,
    targets: targets(),
    spent: spentRegions(),
    hungry: hungryRegions(),
    focus,
    report,
  });
  toBattle.hidden = campaign.battle === null;
  redraw();
}

/* ---------- What the player can do ---------- */

function isPlayersTurn(): boolean {
  return campaign.activeSide === player && !campaign.winner && !campaign.battle;
}

function chosen(): CampaignUnit[] {
  return campaign.units.filter((unit) => chosenIds.has(unit.id));
}

function targets(): string[] {
  return campaign.battle ? [] : attackTargets(campaign, world, chosen());
}

function memo<T>(work: (state: CampaignState) => T): () => T {
  let of: CampaignState | null = null;
  let result: T;
  return () => {
    if (of !== campaign) {
      of = campaign;
      result = work(campaign);
    }
    return result;
  };
}

/** Regions of the active side whose army can do nothing more this turn. */
const spentRegions = memo((state) => {
  const own = state.units.filter((unit) => unit.side === state.activeSide);
  const ready = new Set(
    own.filter((unit) => canOrder(state, world, unit)).map((unit) => unit.region),
  );
  return new Set(own.map((unit) => unit.region).filter((id) => !ready.has(id)));
});

const hungryRegions = memo((state) => {
  const supplied = new Map(state.sides.map((side) => [side, suppliedRegions(state.owners, world, side)]));
  return new Set(
    state.units.filter((unit) => !supplied.get(unit.side)!.has(unit.region)).map((unit) => unit.region),
  );
});

function choose(ids: Iterable<string>): void {
  chosenIds = new Set(ids);
  const units = chosen();
  reach = units.length > 0 ? marchReach(campaign, world, units) : null;
}

/** Picks a region with everyone in it who can still go, or nothing. */
function select(id: string | null): void {
  selected = id;
  const army = id === null ? [] : armyIn(campaign, id).filter((unit) => unit.movesLeft > 0);
  choose(army.map((unit) => unit.id));
  if (id !== null) {
    cursor = id;
    focus = id;
    announceSelection();
  }
  refresh();
}

function announceSelection(): void {
  const units = chosen();
  panel.announce(t('army.selected', {
    region: regionName(selected!),
    units: countUnits(units.length),
    hp: totalHp(units),
    targets: targets().length,
  }));
}

/** A tap, a click or Enter on a region: attack or march there, pick it, or look at it. */
function activate(id: string): void {
  focus = id;
  cursor = id;
  if (targets().includes(id)) {
    void attack({ type: 'attack', unitIds: [...chosenIds], region: id });
    return;
  }
  const target = reach?.get(id);
  if (target?.canStop && target.cost > 0) {
    order({ type: 'march', unitIds: [...chosenIds], to: id });
    return;
  }
  const own = isPlayersTurn() && campaign.owners[id] === player;
  const { home, output = 0 } = regionDef(world, id);
  const useful = own && (armyIn(campaign, id).length > 0 || (home === player && output > 0));
  select(useful && id !== selected ? id : null);
}

/** Runs an action through the rules and saves what comes of it. */
function apply(action: CampaignAction): readonly CampaignEvent[] {
  const result = applyCampaignAction(campaign, world, action);
  campaign = result.state;
  store(currentCampaign());
  if (campaign.winner && player !== null) {
    const won = sharesVictory(campaign, world, player);
    count('campaign_end', { campaign: world.scenario.id, side: player, won, turn: campaign.turn });
  }
  return result.events;
}

/** The campaign being played, or null before the first one and after the end. */
export function currentCampaign(): SavedCampaign | null {
  return player === null || campaign.winner ? null : { player, campaign };
}

/** Carries out an action and shows it. Returns what came of it in words. */
function perform(action: CampaignAction): string[] {
  const events = apply(action);
  if (!pace.skipping) {
    animate(events);
    // A battle that was played has already been heard.
    if (action.type === 'attack') play('battle');
    else if (action.type === 'march') play('move');
  }
  if (campaign.winner && player !== null) play(sharesVictory(campaign, world, player) ? 'won' : 'lost');
  return tell(events);
}

/* ---------- Attacks: fight them, or let them resolve themselves ---------- */

type Attack = Extract<CampaignAction, { type: 'attack' }>;

/** The player attacks, once they have said how. */
async function attack(action: Attack): Promise<void> {
  refresh();
  const choice = await askHow(action);
  count('attack_choice', { choice });
  if (choice === 'cancel') refresh();
  else if (choice === 'auto') order(action);
  else {
    report = [];
    const news = await fight(action);
    afterOrder(news);
  }
}

function askHow({ unitIds, region }: Attack): Promise<'fight' | 'auto' | 'autoTurn' | 'cancel'> {
  const attackers = campaign.units.filter((unit) => unitIds.includes(unit.id));
  const defenders = armyIn(campaign, region);
  const { terrain } = regionDef(world, region);
  const odds = forecastClash(world.rules, attackers, defenders, terrain);
  const attacking = campaign.activeSide === player;
  const [own, enemy] = attacking ? [attackers, defenders] : [defenders, attackers];
  const win = attacking ? odds.win : 1 - odds.win;
  const [ownLoss, enemyLoss] = attacking
    ? [odds.attackerLoss, odds.defenderLoss]
    : [odds.defenderLoss, odds.attackerLoss];
  const vars = {
    region: regionName(region),
    from: regionName(attackers[0]!.region),
    enemy: t(`side.${enemy[0]!.side}`),
    terrain: t(`terrain.${terrain}`),
  };
  const size = (units: readonly CampaignUnit[]) => ({ units: countUnits(units.length), hp: totalHp(units) });
  return ask(dialog, {
    title: t(attacking ? 'question.attack' : 'question.defend', vars),
    lines: [
      t('question.armies', {
        ...vars, ownUnits: size(own).units, ownHp: size(own).hp, units: size(enemy).units, hp: size(enemy).hp,
      }),
      t('question.odds', {
        win: winPercent(win), own: Math.round(ownLoss), enemy: Math.round(enemyLoss),
      }),
    ],
    answers: [
      { id: 'fight', text: t('question.fight') },
      { id: 'auto', text: t('question.auto') },
      attacking
        ? { id: 'cancel', text: t('question.cancel') }
        : { id: 'autoTurn', text: t('question.autoTurn') },
    ],
    ...(attacking && { dismiss: 'cancel' }),
  }, over.signal);
}

/** Plays an attack as a battle on the other screen. Returns the result in words once it is over. */
function fight({ unitIds, region }: Attack): Promise<string[]> {
  perform({ type: 'fight', unitIds, region });
  return playMatch();
}

/** Opens the battle that is part of the campaign now, and settles it once it is over. */
function playMatch(): Promise<string[]> {
  const { region } = campaign.battle!;
  selected = null;
  reach = null;
  focus = null;
  refresh();
  return new Promise((resolve) => {
    openMatch({
      title: t('battle.title', { region: regionName(region) }),
      player: player!,
      state: campaign.battle!.state,
      play(action) {
        const events = apply({ type: 'battle', action });
        return {
          state: campaign.battle!.state,
          events: events.flatMap((event) => (event.type === 'battle' ? event.events : [])),
        };
      },
      finish() {
        location.hash = 'campaign';
        resolve(perform({ type: 'settle' }));
      },
    });
    location.hash = 'battle';
  });
}

/** The player marches or attacks with the chosen units. */
function order(action: Extract<CampaignAction, { type: 'march' | 'attack' }>): void {
  const news = perform(action);
  afterOrder(action.type === 'march'
    ? [t('campaignReport.marched', { units: countUnits(action.unitIds.length), region: regionName(action.to) }), ...news]
    : news, news);
}

/** Shows the result of an order. `spoken` can say more than what goes into the report. */
function afterOrder(spoken: readonly string[], news = spoken): void {
  report = [...news];
  // Keep the units in hand only while they have something left to do.
  const able = chosen().filter((unit) => canOrder(campaign, world, unit));
  selected = able[0]?.region ?? null;
  choose(able.map((unit) => unit.id));
  if (selected !== null) cursor = selected;
  refresh();
  panel.announce(spoken.join(' '));
}

function centerOf(id: string): Point {
  return shapes.regions.get(id)!.center;
}

function animate(events: readonly CampaignEvent[]): void {
  const now = performance.now();
  slide = null;
  for (const event of events) {
    if (event.type === 'marched' && !reducedMotion()) {
      slide = { unitIds: event.unitIds, path: event.path.map(centerOf), startedAt: now };
    } else if (event.type === 'clashed') {
      floats.push({ hp: event.attacker.hp, at: centerOf(event.from), startedAt: now });
      floats.push({ hp: event.defender.hp, at: centerOf(event.region), startedAt: now });
    } else if (event.type === 'starved') {
      floats.push({ hp: event.hp, at: centerOf(event.region), startedAt: now });
    }
  }
}

function tell(events: readonly CampaignEvent[]): string[] {
  const side = (id: string) => t(`side.${id}`);
  const loss = ({ hp }: ClashLosses) => hp;
  const stormed = new Set(events.flatMap((e) => (e.type === 'clashed' && e.won ? [e.region] : [])));
  return events.flatMap((event): string[] => {
    switch (event.type) {
      case 'clashed': {
        const lines = [t(event.won ? 'campaignReport.won' : 'campaignReport.lost', {
          side: side(event.attacker.side),
          enemy: side(event.defender.side),
          region: regionName(event.region),
          from: regionName(event.from),
          hp: loss(event.attacker),
          enemyHp: loss(event.defender),
        })];
        if (event.retreatedTo.length > 0) {
          const regions = event.retreatedTo.map(regionName).join(', ');
          lines.push(t('campaignReport.fellBack', { side: side(event.defender.side), regions }));
        }
        if (event.trapped > 0) {
          lines.push(t('campaignReport.trapped', { units: countUnits(event.trapped) }));
        }
        return [lines.join(' ')];
      }
      case 'captured':
        if (stormed.has(event.region)) return [];
        return [t('campaignReport.captured', { side: side(event.side), region: regionName(event.region) })];
      case 'aid':
        return [t('campaignReport.aid', { side: side(event.side), points: event.points })];
      case 'starved':
        return [t('campaignReport.starved', {
          region: regionName(event.region), side: side(event.side), hp: event.hp,
        })];
      case 'arrived':
        // What the enemy trains shows on the map. In the report it would only be noise.
        if (event.side !== player) return [];
        return [t('campaignReport.arrived', { region: regionName(event.region), type: t(`unit.${event.unitType}`) })];
      case 'ordered':
        if (campaign.activeSide !== player) return [];
        return [t('campaignReport.ordered', { region: regionName(event.region), type: t(`unit.${event.unitType}`) })];
      case 'battle':
      case 'marched':
      case 'turnStarted':
      case 'won':
        return [];
    }
  });
}

/* ---------- Turns ---------- */

function endTurn(): void {
  if (!isPlayersTurn()) return;
  report = perform({ type: 'endTurn' });
  focus = null;
  select(null);
  void playComputer();
}

function startTurn(): void {
  focus = null;
  refresh();
  const started = t('campaign.turnStarted', {
    turn: campaign.turn, date: dateOf(campaign.turn, world), side: t(`side.${campaign.activeSide}`),
  });
  panel.announce([started, ...report].join(' '));
}

export function newCampaign(id: string, side: string): void {
  world = worldOf(id);
  open({ player: side, campaign: newState() });
  count('campaign_start', { campaign: id, side });
  location.hash = 'campaign';
  if (isPlayersTurn()) startTurn();
  else void playComputer();
}

/** Goes on with a campaign exactly where it was left: in a battle, or in anybody's turn. */
export function loadCampaign(save: SavedCampaign): void {
  open(save);
  location.hash = 'campaign';
  if (campaign.battle) void finishBattle();
  else if (isPlayersTurn()) startTurn();
  else void playComputer();
}

async function finishBattle(): Promise<void> {
  const own = campaign.activeSide === player;
  chosenIds = new Set(own ? campaign.battle!.attackerIds : []);
  const news = await playMatch();
  if (own) afterOrder(news);
  else {
    report = news;
    void playComputer();
  }
}

/** Puts a campaign on the map in place of the one before. */
function open(save: SavedCampaign): void {
  over.abort();
  over = new AbortController();
  pace.cancel();
  dropMatch();
  ({ campaign, player } = save);
  world = worldOf(campaign.scenarioId);
  shapes = shapesOf(campaign.scenarioId);
  store(save);
  autoThisTurn = false;
  report = [];
  floats = [];
  slide = null;
  focus = null;
  cursor = campaign.units.find((unit) => unit.side === player)?.region ?? Object.keys(campaign.owners)[0]!;
  select(null);
  viewport.reset();
}

/** Plays every side that is not the player's, one order at a time, slowly enough to follow. */
async function playComputer(): Promise<void> {
  const wait = pace.begin();
  panel.announce([...report, t('report.computer', { side: t(`side.${campaign.activeSide}`) })].join(' '));
  if (!(await wait(300))) return;
  while (!campaign.winner && campaign.activeSide !== player) {
    const action = planCampaignStep(campaign, world, strategicWeights);
    let news: string[] | null = null;
    if (action.type === 'attack' && campaign.owners[action.region] === player && !autoThisTurn) {
      focus = action.region;
      viewport.show(centerOf(action.region), RIM);
      refresh();
      const choice = await askHow(action);
      count('attack_choice', { choice });
      autoThisTurn = choice === 'autoTurn';
      focus = null;
      if (choice === 'fight') news = await fight(action);
    }
    news ??= perform(action);
    if (news.length > 0) {
      report = [...report, ...news];
      panel.announce(news.join(' '));
    }
    if (!pace.skipping && (action.type === 'attack' || (action.type === 'march' && news.length > 0))) {
      viewport.show(centerOf(action.type === 'attack' ? action.region : action.to), RIM);
    }
    if (action.type === 'train') continue;
    refresh();
    const moving = slide ? (slide.path.length - 1) * SLIDE_MS_PER_REGION : 0;
    if (!(await wait(action.type === 'attack' ? AFTER_ATTACK_MS : moving + AFTER_MARCH_MS))) return;
  }
  pace.finish();
  autoThisTurn = false;
  if (isPlayersTurn()) startTurn();
  else refresh();
}

/** Picks the player's next army that can still do something. */
function selectNext(): void {
  if (!isPlayersTurn()) return;
  const spent = spentRegions();
  const ready = [
    ...new Set(campaign.units.filter((unit) => unit.side === player).map((unit) => unit.region)),
  ].filter((id) => !spent.has(id));
  const next = ready[(ready.indexOf(selected ?? '') + 1) % ready.length];
  if (next === undefined) return;
  select(next);
  viewport.show(centerOf(next), RIM);
}

/** What a small screen shows first: the middle of the player's armies that face the enemy. */
function middleOfInterest(): Point {
  const side = player ?? campaign.activeSide;
  const front = campaign.units.filter(
    (unit) =>
      unit.side === side &&
      regionDef(world, unit.region).neighbors.some((id) => areEnemies(world, side, campaign.owners[id]!)),
  );
  const points = front.map((unit) => centerOf(unit.region));
  if (points.length === 0) return { x: shapes.width / 2, y: shapes.height / 2 };
  const sum = points.reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y }), { x: 0, y: 0 });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

/* ---------- Input ---------- */

function regionUnder(at: Point): string | null {
  const point = viewport.toMap(at);
  for (const [id, { center, outline }] of shapes.regions) {
    // A counter on the coast can stick out over the water.
    const onCounter = Math.abs(point.x - center.x) < 20 && Math.abs(point.y - center.y) < 20;
    if (onCounter || (isInside(outline, point) && !isWater(shapes, point))) return id;
  }
  return null;
}

listenToMap(canvas, {
  tap(at) {
    const id = regionUnder(at);
    if (id !== null) activate(id);
    else {
      focus = null;
      select(null);
    }
  },
  hover(at) {
    const id = at && regionUnder(at);
    if (id === focus) return;
    focus = id;
    refresh();
  },
  pan: viewport.pan,
  zoom: viewport.zoom,
});

const ARROWS: Readonly<Record<string, Point>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** The closest region in a direction, seen from another one. */
function regionToward(from: string, direction: Point): string {
  const start = centerOf(from);
  let best = { id: from, score: Infinity };
  for (const [id, { center }] of shapes.regions) {
    const dx = center.x - start.x;
    const dy = center.y - start.y;
    const ahead = dx * direction.x + dy * direction.y;
    const aside = Math.abs(dx * direction.y - dy * direction.x);
    if (ahead <= 0 || aside > ahead) continue;
    const score = ahead + 1.5 * aside;
    if (score < best.score) best = { id, score };
  }
  return best.id;
}

canvas.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const arrow = ARROWS[event.key];
  if (arrow) {
    cursor = regionToward(cursor, arrow);
    focus = cursor;
    viewport.show(centerOf(cursor), RIM);
    refresh();
    panel.announce(describeCursor());
  } else if (event.key === 'Enter' || event.key === ' ') {
    activate(cursor);
  } else if (event.key === 'Escape') select(null);
  else if (event.key === 'n' || event.key === 'N') selectNext();
  else if (event.key === '+' || event.key === '=') viewport.zoom(ZOOM_STEP);
  else if (event.key === '-') viewport.zoom(1 / ZOOM_STEP);
  else return;
  event.preventDefault();
});

/** The panel already puts the cursor's region and what Enter would do there into words. */
function describeCursor(): string {
  const { terrain } = regionDef(world, cursor);
  const where = t('cursor.region', {
    region: regionName(cursor),
    terrain: t(`terrain.${terrain}`),
    side: t(`side.${campaign.owners[cursor]}`),
  });
  const army = armyIn(campaign, cursor);
  const orders = [...screen.querySelectorAll('.details .order')].map((line) => line.textContent);
  const who = army.length > 0 ? [`${countUnits(army.length)}, ${totalHp(army)} HP`] : [];
  return [where, ...who, ...orders].join('. ');
}

screen.querySelector('[data-action=zoom-in]')!.addEventListener('click', () => viewport.zoom(ZOOM_STEP));
screen.querySelector('[data-action=zoom-out]')!.addEventListener('click', () => viewport.zoom(1 / ZOOM_STEP));

void document.fonts.load('700 13px "Sofia Sans Condensed Variable"').then(redraw);
refresh();
