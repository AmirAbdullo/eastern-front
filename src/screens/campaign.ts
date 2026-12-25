import { campaignRules } from '../../data/campaigns/campaignRules';
import settings from '../../data/settings.json';
import { loadMap } from '../../data/map';
import { locate } from '../../data/map/projection';
import { strategicWeights } from '../../data/strategicAi';
import { playTick } from '../ai/strategic';
import { count } from '../analytics';
import { attackersOf, forecast } from '../core/campaign/combat';
import { applyOrder, canFight, routeFor } from '../core/campaign/orders';
import type { SavedCampaign } from '../core/campaign/save';
import { canGuard, frontRegions } from '../core/campaign/groups';
import type { ArmyGroup, CampaignEvent, CampaignState, CampaignUnit, Order, World } from '../core/campaign/types';
import {
  areEnemies, areFriends, armyIn, createCampaign, dayOf, isThere, neighborsOf, onGround, regionDef, sharesVictory, suppliedRegions,
  ticksPerDay,
} from '../core/campaign/world';
import { liesInSnow } from '../render/battle/season';
import type { Point } from '../core/hex';
import {
  countDays, countUnits, createCampaignPanel, dateOf, groupName, leanPercent, meanOrg, regionName, shortDate, totalHp, type News, type NewsKind,
  type Tool,
} from '../render/campaignPanel';
import { listenToMap } from '../render/input';
import { useFlagsOf, whenFlagLoads } from '../render/flags';
import { whenBaked } from '../render/models/sprites';
import { named, plain } from '../render/named';
import { element, flaggedLine, nationChips } from '../render/parts';
import { equipmentRow } from '../render/pictures';
import { createTip } from '../render/tip';
import { createToasts } from '../render/toasts';
import { reducedMotion } from '../render/motion';
import { createMover } from '../render/mover';
import { DOT_REACH, isFar } from '../render/overview';
import { PIECE } from '../render/pieces';
import { badgeSpot } from '../render/plans';
import { createFocusBoard } from '../render/focusBoard';
import { createProductionBoard } from '../render/productionBoard';
import { ask } from '../render/question';
import { isInside, isWater, type WorldShapes } from '../render/regionShapes';
import { standsOf, type Stand } from '../render/stands';
import { createMapStage } from '../render/mapStage';
import { createViewport } from '../render/viewport';
import { battleSpot, pieceSize } from '../render/worldView';
import { play, setScene } from '../sound';
import { storage } from '../storage';
import { t } from '../text';
import { battleOpens, dropMatch, openMatch, pickedInBattle } from './battle';
import { createClock } from './clock';
import { store } from './saves';
import { loadBattlegrounds } from './battlegrounds';
import { opening } from './lessons';
import { beginLessons, inLessons, regionToMark, stopLessons, teach } from './teacher';
import { shapesOf, tutorialWorld, worldOf, worlds } from './worlds';

const ZOOM_STEP = 1.3;
/** Keeps what the camera shows this far from the rim, in map units. */
const RIM = 70;
/** While time runs, the panel and the save follow at most this often. The map follows every frame. */
const PANEL_MS = 220;
const SAVE_MS = 6000;
/** Battles that cost both sides less than this together are not worth a line in the report. */
const SKIRMISH = 5;
/** How far the front may be from the capital for the campaign to open there, in map units. */
const CLOSE = 700;
/** The report keeps this many lines. */
const MOST_NEWS = 40;

const screen = document.querySelector<HTMLElement>('#campaign')!;
const canvas = screen.querySelector<HTMLCanvasElement>('.map')!;
const bar = screen.querySelector<HTMLElement>('.topbar')!;
// The news hang below it on small screens.
new ResizeObserver(() => document.documentElement.style.setProperty('--bar', `${bar.offsetHeight}px`)).observe(bar);
const toBattle = screen.querySelector<HTMLElement>('[data-action=open-battle]')!;

/* ---------- State: the campaign itself, and what the player is looking at ---------- */

let world: World = worlds[0]!;
/** Its map, from when the first campaign opens. */
let shapes: WorldShapes;
let campaign: CampaignState = newState();
/** The side the person plays; the computer plays the others. Null until they choose. */
let player: string | null = null;
/** The region the player picked: with an army of theirs, a city that can train, or a battle. */
let selected: string | null = null;
/** The units that follow the next order. */
let chosenIds: ReadonlySet<string> = new Set();
/** The army the player picked, instead of a region or units. */
let groupId: string | null = null;
/** What the next stroke on the map is for, and the regions it has gone over. */
let tool: Tool | null = null;
let drawn: string[] = [];
let focus: string | null = null;
/** Where the arrow keys are. */
let cursor: string = campaign.units[0]!.region;
let report: readonly News[] = [];
/** How much of the next tick has passed, for smooth marches. */
let part = 0;
let panelAt = 0;
let savedAt = 0;
let saved: CampaignState | null = null;

function newState(): CampaignState {
  const [seed] = crypto.getRandomValues(new Uint32Array(1));
  return createCampaign(world, seed);
}

const clock = createClock(settings.ticksPerSecond, {
  canRun: () => player !== null && !campaign.winner && !isGone() && !campaign.hexBattle && !screen.hidden && !document.querySelector('dialog[open]'),
  tick,
  frame(next, ticked) {
    part = reducedMotion() ? 0 : next;
    const now = performance.now();
    if (ticked && now - panelAt > PANEL_MS) refresh();
    else redraw();
    if (now - savedAt > SAVE_MS) save();
  },
  changed() {
    if (clock.paused) save();
    refresh();
  },
});
// The clock stops with a dialog or another screen, and has to be started again after it.
setInterval(clock.wake, 300);

const panel = createCampaignPanel(screen, campaignRules, {
  selectRegion(id) {
    select(id);
    viewport.show(centerOf(id), RIM);
  },
  selectBattle(id) {
    look(id);
    viewport.show(centerOf(id), RIM);
  },
  toggleUnit(id) {
    const next = new Set(chosenIds);
    if (!next.delete(id)) next.add(id);
    chosenIds = next;
    refresh();
  },
  selectGroup: pickGroup,
  organize() {
    order({ type: 'organize' });
    panel.announce(t('group.organized', { count: campaign.groups.length }));
  },
  assign(group) {
    const units = chosen();
    if (units.length === 0) return;
    order({ type: 'assign', unitIds: units.map(({ id }) => id), group });
    const joined = campaign.groups.find(({ id }) => id === chosen()[0]?.group);
    panel.announce(t(joined ? 'group.joined' : 'group.left', {
      units: countUnits(units.length), army: joined ? groupName(joined) : '',
    }));
  },
  useTool(next) {
    tool = tool === next ? null : next;
    drawn = [];
    refresh();
    if (tool) panel.announce(t(`group.how.${tool}`));
  },
  runPlan() {
    const group = pickedGroup();
    if (!group) return;
    if (!group.plan) {
      panel.announce(t('group.noPlan'));
      return;
    }
    tool = null;
    order({ type: 'manage', group: group.id, running: !group.running });
    play('march');
    panel.announce(`${groupName(group)}: ${t(group.running ? 'group.waiting' : 'group.running')}`);
  },
  setStance: (stance) => groupId && order({ type: 'manage', group: groupId, stance }),
  toggleRecruits() {
    const group = pickedGroup();
    if (group) order({ type: 'manage', group: group.id, recruits: !group.recruits });
  },
  disband() {
    if (groupId === null) return;
    order({ type: 'disband', group: groupId });
    select(null);
  },
  train(unitType) {
    if (selected === null) return;
    order({ type: 'train', region: selected, unitType });
    play('stamp');
    panel.announce(t('campaignReport.ordered', {
      region: regionName(selected), type: t(`unit.${unitType}`), days: countDays(world.rules.trainDays[unitType]!),
    }));
  },
  openProduction() {
    if (player === null) return;
    production.update(world, campaign, player);
    production.open();
  },
  openFocuses() {
    if (player === null) return;
    focuses.update(world, campaign, player);
    focuses.open();
  },
  halt: haltChosen,
  declareWar: (on) => void declareWar(on),
  joinFaction: (faction) => tell(order({ type: 'join', faction })),
  fight() {
    const { region } = screen.querySelector<HTMLElement>('.fight')!.dataset;
    if (region) fight(region);
  },
  togglePause: () => togglePause(),
  setSpeed: (speed) => clock.setSpeed(speed),
  newCampaign: (side) => void newCampaign(world.scenario.id, side),
});

const toasts = createToasts(screen.querySelector<HTMLElement>('.toasts')!, (region) => {
  look(region);
  viewport.show(centerOf(region), RIM);
});

const production = createProductionBoard(document.querySelector<HTMLDialogElement>('#production')!, {
  setLine(line, factories) {
    // Whoever changes a line wants it to stay that way.
    order({ type: 'staff', lines: false });
    order({ type: 'lines', factories: { [line]: factories } });
  },
  setStaff: (what, on) => order({ type: 'staff', [what]: on }),
});

const focuses = createFocusBoard(document.querySelector<HTMLDialogElement>('#focuses')!, {
  pick(focus) {
    order({ type: 'focus', focus });
    play('stamp');
  },
  setStaff: (on) => order({ type: 'staff', focuses: on }),
});

/* ---------- Time ---------- */

function tick(): void {
  const { owners } = campaign;
  const result = playTick(campaign, world, strategicWeights, (side) => side !== player);
  campaign = result.state;
  if (result.events.length > 0) tell(result.events, owners);
  if (campaign.winner || isGone()) finish();
}

function togglePause(paused = !clock.paused): void {
  if (player === null || campaign.winner || campaign.hexBattle) return;
  clock.setPaused(paused);
  panel.announce(t(paused ? 'clock.paused' : 'clock.running', { speed: clock.speed, date: dateOf(campaign.tick, world) }));
}

function finish(): void {
  const won = player !== null && sharesVictory(campaign, world, player);
  play(won ? 'victory' : 'defeat');
  if (player !== null) {
    const days = Math.round(campaign.tick / ticksPerDay(world));
    count('campaign_end', { campaign: world.scenario.id, side: player, won, days });
  }
  clock.setPaused(true);
}

function save(): void {
  savedAt = performance.now();
  // On the title, the campaign that this browser keeps is still waiting to go on.
  if (player === null || saved === campaign || world === tutorialWorld) return;
  saved = campaign;
  store(currentCampaign());
}
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => document.hidden && save());

/* ---------- Drawing ---------- */

let frame = 0;
const viewport = createViewport(
  canvas,
  () => ({ x: 0, y: 0, width: shapes.width, height: shapes.height, cover: true }),
  middleOfInterest,
  redraw,
);

const stage = createMapStage(canvas, redraw);

/** Moves the pieces to where they belong, and remembers where they are seen. */
const mover = createMover();
let seenStands: readonly Stand[] = [];
whenBaked(() => redraw());
whenFlagLoads(() => redraw());

function redraw(): void {
  frame ||= requestAnimationFrame((now) => {
    frame = 0;
    if (!viewport.open) return;
    if (reducedMotion()) mover.reset();
    const { stands, settled } = mover.update(standsNow(), shapes, now);
    seenStands = stands;
    const path = pathNow();
    const more = stage.draw(
      {
        state: campaign,
        world,
        shapes,
        camera: viewport.camera,
        view: viewport.size,
        stands,
        player,
        selected,
        chosen: groupId === null ? chosenIds : groupUnits(),
        group: groupId,
        drawn,
        path: path && path.length > 0 ? [chosen()[0]!.region, ...path] : [],
        focus,
        hungry: new Set(stands.filter(({ units }) => hungryUnits().has(units[0]!.id)).map(({ key }) => key)),
        balances: balances(),
        fire: clock.paused || reducedMotion() ? null : now,
      },
      now,
    );
    placeMark();
    if (!settled || more) redraw();
  });
}

/** A ring on the region that a lesson is about. */
const mark = element('div', 'region-mark');
mark.hidden = true;
canvas.after(mark);

function placeMark(): void {
  const id = regionToMark();
  mark.hidden = id === null;
  if (id === null) return;
  const { scale, x, y } = viewport.camera;
  const { center } = shapes.regions.get(id)!;
  mark.style.setProperty('transform', `translate(${center.x * scale + x}px, ${center.y * scale + y}px)`);
}

/* ---------- Lessons and hints ---------- */

/** The player has moved the map. */
let looked = false;
let marked: string | null = null;

// Often enough for a lesson to follow what the player does, and rare enough to cost nothing.
setInterval(() => {
  const inBattle = location.hash === '#battle' && campaign.hexBattle !== null;
  // The title of a battle has the screen for itself.
  const playing = player !== null && (inBattle ? !battleOpens() : !screen.hidden) && (inLessons() || currentCampaign() !== null);
  teach(!playing ? null : {
    world, campaign, player: player!, screen: inBattle ? 'battle' : 'campaign', selected, chosen: chosenIds.size, looked,
    paused: clock.paused,
    board: document.querySelector('#production[open]') ? 'production' : document.querySelector('#focuses[open]') ? 'focuses' : null,
    pickedInBattle: inBattle ? pickedInBattle() : null,
    hungry: campaign.units.filter(({ id, side }) => side === player && hungryUnits().has(id)).length,
  });
  if (marked !== regionToMark()) {
    marked = regionToMark();
    redraw();
  }
}, 250);

/** The campaign with the lessons. It takes the place of no save, and is not saved itself. */
export async function startTutorial(): Promise<void> {
  save();
  await loadMap();
  world = tutorialWorld;
  open({ player: world.scenario.playable![0]!, campaign: newState() });
  order(opening);
  looked = false;
  beginLessons({
    pause: () => clock.paused || clock.setPaused(true),
    clear: () => select(null),
    reveal,
    leave(finished) {
      count('tutorial_end', { finished });
      closeCampaign();
      location.hash = 'title';
    },
  });
  count('tutorial_start', {});
  location.hash = 'campaign';
}

/** Room for a piece and its name around the middle of a region, in pixels. */
const PIECE_ROOM = 60;

function reveal(region: string, card: DOMRect): void {
  const { scale, x, y } = viewport.camera;
  const { width, height } = viewport.size;
  const box = canvas.getBoundingClientRect();
  const { x: mapX, y: mapY } = centerOf(region);
  const at = { x: mapX * scale + x, y: mapY * scale + y };
  const rim = RIM * scale;
  const seen = at.x > rim && at.x < width - rim && at.y > rim && at.y < height - rim;
  // Where it should be: where it is, or in the middle, but in both cases not under the card.
  const to = seen ? { ...at } : { x: width / 2, y: height / 2 };
  const [right, top, bottom] = [card.right - box.x, card.top - box.y, card.bottom - box.y];
  if (to.x < right + PIECE_ROOM && to.y < bottom + PIECE_ROOM && to.y > top - PIECE_ROOM) {
    // On a phone the card is as wide as the map, so there is only room below it.
    if (card.width > width / 2) to.y = (bottom + height) / 2;
    else to.x = right + PIECE_ROOM;
  }
  if (to.x !== at.x || to.y !== at.y) viewport.center({ x: mapX + (width / 2 - to.x) / scale, y: mapY + (height / 2 - to.y) / scale });
}

/** Takes the campaign off the table. The one that this browser keeps stays where it is. */
function closeCampaign(): void {
  for (const dialog of document.querySelectorAll('dialog[open]')) (dialog as HTMLDialogElement).close();
  world = worlds[0]!;
  open({ player: null, campaign: newState() });
}

function refresh(): void {
  panelAt = performance.now();
  // Units can be lost or move on while they are picked.
  if (chosenIds.size > 0) {
    const units = chosen();
    if (units.length < chosenIds.size) chosenIds = new Set(units.map(({ id }) => id));
    selected = units[0]?.region ?? null;
  }
  const group = pickedGroup();
  if (!group) [groupId, tool] = [null, null];
  panel.update({
    world,
    state: campaign,
    player,
    selected,
    chosen: chosen(),
    group,
    tool,
    path: pathNow(),
    hungry: hungryUnits(),
    focus,
    report,
    paused: clock.paused,
    speed: clock.speed,
    speeds: clock.speeds,
  });
  if (player !== null) {
    production.update(world, campaign, player);
    focuses.update(world, campaign, player);
  }
  toBattle.hidden = campaign.hexBattle === null;
  if (!screen.hidden) hearCampaign();
  updateTip();
  redraw();
}

/** The music of the map. It darkens with the first war of the player. */
export function hearCampaign(): void {
  setScene(atWar() ? 'war' : 'campaign');
}

const tip = createTip(canvas);
/** Where the mouse rests on the map. */
let mouse: Point | null = null;

/** What the army under the mouse is made of. */
function updateTip(): void {
  // Whoever gives orders wants to see the map.
  const piece = mouse && player !== null && chosenIds.size === 0 && tool === null && pieceUnder(mouse);
  if (!piece || 'battle' in piece) {
    tip.hide();
    return;
  }
  const { side, units } = piece.stand;
  const health = Math.round((100 * totalHp(units)) / units.reduce((sum, { type }) => sum + campaignRules.battle.unitTypes[type]!.hp, 0));
  const org = meanOrg(units);
  tip.show(mouse!, `${side} ${units.map(({ id }) => id).join()} ${health} ${org}`, () => [
    flaggedLine('strong', '', t('tip.army', { side: named(side), units: countUnits(units.length) }), 16),
    ...nationChips(side, units),
    equipmentRow(units, 64),
    element('p', '', t('tip.strength', { health, org })),
  ]);
}

/* ---------- What the player can do ---------- */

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

const standsNow = (): Stand[] => standsOf(campaign, world, shapes, part);

const hungryUnits = memo((state) => new Set(
  state.units.filter((unit) => !suppliedRegions(state, world, unit.side).has(unit.region)).map(({ id }) => id),
));

const atWar = memo((state) => player !== null && world.scenario.sides.some((side) => areEnemies(state, player!, side)));

/** How every battle leans, for the attackers. */
const balances = memo((state) => new Map(Object.keys(state.battles).flatMap((region) => {
  const attackers = attackersOf(state, world, region);
  const defenders = onGround(world, armyIn(state, region));
  if (attackers.length === 0 || defenders.length === 0) return [];
  return [[region, forecast(state, world, attackers, defenders, region).balance] as const];
})));

function pickedGroup(): ArmyGroup | null {
  return campaign.groups.find(({ id }) => id === groupId) ?? null;
}

function groupUnits(): ReadonlySet<string> {
  return new Set(campaign.units.filter(({ group }) => group === groupId).map(({ id }) => id));
}

function chosen(): CampaignUnit[] {
  return chosenIds.size === 0 ? [] : campaign.units.filter((unit) => chosenIds.has(unit.id));
}

let planned: { state: CampaignState; ids: ReadonlySet<string>; to: string; path: string[] | null } | null = null;
/** The way the picked units would take to the region in focus. */
function pathNow(): string[] | null {
  if (focus === null || chosenIds.size === 0) return null;
  if (planned?.state !== campaign || planned.ids !== chosenIds || planned.to !== focus) {
    const units = chosen();
    const walkers = onGround(world, units);
    const path = focus === units[0]?.region ? null : routeFor(campaign, world, walkers.length > 0 ? walkers : units, focus);
    planned = { state: campaign, ids: chosenIds, to: focus, path };
  }
  return planned.path;
}

/** Picks units of the player: all of a piece on the map, or everybody in a region who is not on the way. */
function choose(units: readonly CampaignUnit[]): void {
  dropGroup();
  chosenIds = new Set(units.map(({ id }) => id));
  selected = units[0]?.region ?? selected;
  if (selected !== null) focus = cursor = selected;
  refresh();
  panel.announce(t('army.selected', {
    region: regionName(selected!), units: countUnits(chosenIds.size), hp: totalHp(chosen()),
  }));
}

function dropGroup(): void {
  groupId = tool = null;
  drawn = [];
}

function select(id: string | null): void {
  dropGroup();
  chosenIds = new Set();
  selected = id;
  if (id !== null) {
    focus = cursor = id;
    const own = armyIn(campaign, id).filter((unit) => unit.side === player);
    const idle = own.filter((unit) => unit.path.length === 0);
    if (own.length > 0) {
      choose(idle.length > 0 ? idle : own);
      return;
    }
  }
  refresh();
}

/** Shows a region or its battle, without picking an army. */
function look(id: string): void {
  dropGroup();
  chosenIds = new Set();
  selected = focus = cursor = id;
  refresh();
}

function pickGroup(id: string): void {
  dropGroup();
  chosenIds = new Set();
  selected = null;
  groupId = id;
  refresh();
  const group = pickedGroup();
  if (!group) return;
  const spot = badgeSpot(campaign, shapes, group);
  if (spot) viewport.show(spot, RIM);
  panel.announce(`${groupName(group)}: ${countUnits(groupUnits().size)}`);
}

/* ---------- Drawing fronts and plans ---------- */

/** What a stroke over some regions means. One region is a tap, which adds to what is there. */
function finishStroke(regions: readonly string[]): void {
  const group = pickedGroup();
  if (!group || !tool || regions.length === 0) return;
  const tap = regions.length === 1;
  const [first] = regions as [string];
  const ours = (id: string) => areFriends(campaign, group.side, campaign.owners[id]!);
  switch (tool) {
    case 'units': {
      const units = campaign.units.filter((unit) => unit.side === player && regions.includes(unit.region));
      const leaving = tap && units.every((unit) => unit.group === group.id);
      if (units.length > 0) order({ type: 'assign', unitIds: units.map(({ id }) => id), group: leaving ? null : group.id });
      panel.announce(`${groupName(group)}: ${countUnits(groupUnits().size)}`);
      return;
    }
    case 'front': {
      const front = new Set(Object.keys(world.scenario.regions).filter((id) => canGuard(campaign, world, group.side, id)));
      // Drawing along the enemy's side of the border means ours just as well.
      const meant = regions.flatMap((id) => (ours(id) ? [id] : neighborsOf(world, id))).filter((id) => front.has(id));
      const next = !tap ? meant
        : group.front.includes(first) ? group.front.filter((id) => id !== first) : [...group.front, ...meant];
      if (next.length === 0) break;
      order({ type: 'front', group: group.id, regions: next });
      if (!tap) tool = null;
      refresh();
      panel.announce(t('group.frontSet', { army: groupName(group), front: pickedGroup()!.front.length }));
      return;
    }
    case 'line':
    case 'arrow': {
      const enemy = regions.filter((id) => areEnemies(campaign, group.side, campaign.owners[id]!));
      const old = tool === 'line' && tap && group.plan?.type === 'line' ? group.plan.regions : [];
      const next = old.includes(first) ? old.filter((id) => id !== first) : [...old, ...enemy];
      if (enemy.length === 0 && old.length === 0) break;
      try {
        campaign = applyOrder(campaign, world, group.side, {
          type: 'plan', group: group.id, plan: next.length > 0 ? { type: tool, regions: next } : null,
        }).state;
      } catch (error) {
        if ((error as Error).name !== 'IllegalActionError') throw error;
        break;
      }
      play('order');
      if (!tap || tool === 'arrow') tool = null;
      refresh();
      panel.announce(t('group.planned', { army: groupName(group) }));
      return;
    }
  }
  refresh();
  panel.announce(t(tool === 'front' ? 'group.noFront' : 'group.noTarget'));
}

function stroke(at: Point | null | 'drop'): void {
  if (at === 'drop') drawn = [];
  else if (at === null) {
    const regions = drawn;
    drawn = [];
    finishStroke(regions);
  } else {
    const id = regionAt(at);
    if (id !== null && !drawn.includes(id)) {
      drawn = [...drawn, id];
      focus = cursor = id;
    }
  }
  redraw();
}

/** A tap, a click or Enter on a region: pick the army there, or send the picked one. */
function activate(id: string): void {
  focus = cursor = id;
  const own = armyIn(campaign, id).some((unit) => unit.side === player);
  if (chosenIds.size > 0 && !own) sendTo(id);
  else if (id === selected && (chosenIds.size > 0 || !own)) select(null);
  else select(id);
}

/** Sends the picked units to a region, also when an army of ours is there already. */
function sendTo(id: string): void {
  const units = chosen();
  if (units.length === 0 || campaign.winner) return;
  focus = cursor = id;
  if (!pathNow()?.length) {
    refresh();
    panel.announce(t('march.noWay', { region: regionName(id) }));
    return;
  }
  order({ type: 'move', unitIds: units.map((unit) => unit.id), to: id });
  play('order');
  play('march', { delay: 0.16 });
  const attack = areEnemies(campaign, player!, campaign.owners[id]!) && onGround(world, armyIn(campaign, id)).length > 0;
  panel.announce(t(attack ? 'army.sentToAttack' : 'army.sent', { units: countUnits(units.length), region: regionName(id) }));
}

function haltChosen(): void {
  const units = chosen();
  if (units.length === 0) return;
  order({ type: 'halt', unitIds: units.map(({ id }) => id) });
  play('order');
  panel.announce(t('army.halted', { units: countUnits(units.length) }));
}

/** Gives an order. The rules have the last word, since the situation can change under the player's finger. */
function order(next: Order): readonly CampaignEvent[] {
  if (player === null) return [];
  try {
    const result = applyOrder(campaign, world, player, next);
    campaign = result.state;
    refresh();
    return result.events;
  } catch (error) {
    if ((error as Error).name !== 'IllegalActionError') throw error;
    refresh();
    return [];
  }
}

/** Whether the player's country is off the map. */
const isGone = (): boolean => player !== null && !isThere(campaign, world, player);

/** The title may have shown the flags of another year. */
export function showCampaign(): void {
  useFlagsOf(world.scenario.startDate);
}

/** The campaign being played, or null before the first one and after the end. */
export function currentCampaign(): SavedCampaign | null {
  return player === null || campaign.winner || isGone() || world === tutorialWorld ? null : { player, campaign };
}

/** War cannot be taken back, so the player first sees with whom it would be. */
async function declareWar(on: string): Promise<void> {
  if (player === null) return;
  const { events } = applyOrder(campaign, world, player, { type: 'declare', on });
  const foes = events.flatMap((event) => (event.type === 'war' && event.side === player ? [named(event.on)] : []));
  const answer = await ask(document.querySelector<HTMLDialogElement>('#campaign-question')!, {
    title: t('declare.title', { side: named(on) }),
    lines: [t('declare.text', { sides: new Intl.ListFormat('en-GB').format(foes) })],
    answers: [{ id: 'peace', text: t('declare.no') }, { id: 'war', text: t('declare.yes') }],
    dismiss: 'peace',
    grave: 'war',
  });
  if (answer !== 'war') return;
  tell(order({ type: 'declare', on }));
  // The news should not wait until time runs again.
  refresh();
}

/* ---------- Battles on the hex map ---------- */

/** Time stands still while the player fights a battle by hand. */
function fight(region: string): void {
  if (player === null || !canFight(campaign, world, player, region)) return;
  count('battle_fought', { campaign: world.scenario.id });
  clock.setPaused(true);
  order({ type: 'fight', region });
  playMatch();
}

function playMatch(): void {
  const { region, attacker, defender } = campaign.hexBattle!;
  const side = areFriends(campaign, player!, attacker) ? attacker : defender;
  select(null);
  save();
  openMatch({
    title: t('battle.title', { region: regionName(region) }),
    place: regionName(region),
    date: dateOf(campaign.tick, world),
    snow: liesInSnow(dayOf(world, campaign.tick), locate(centerOf(region).x, centerOf(region).y)),
    attacks: side === attacker,
    player: side,
    state: campaign.hexBattle!.state,
    play(action) {
      const events = order({ type: 'battle', action });
      save();
      return {
        state: campaign.hexBattle!.state,
        events: events.flatMap((event) => (event.type === 'hexBattle' ? event.events : [])),
      };
    },
    finish() {
      location.hash = 'campaign';
      tell(order({ type: 'settle' }));
      look(region);
      save();
    },
  });
  location.hash = 'battle';
}

/* ---------- Whether time stops when a battle of the player's starts ---------- */

const PAUSE_KEY = 'eastern-front.pause-for-battles';
let pausing = false;
try {
  pausing = storage.getItem(PAUSE_KEY) === 'yes';
} catch {
  // Without storage it starts switched off.
}

export const pausesForBattles = (): boolean => pausing;

export function switchPause(on: boolean): void {
  pausing = on;
  try {
    storage.setItem(PAUSE_KEY, on ? 'yes' : 'no');
  } catch {
    // Then the choice holds until the page closes.
  }
}

/* ---------- News ---------- */

/** `before` says who held what until now. */
function tell(events: readonly CampaignEvent[], before = campaign.owners): void {
  const news = [...describeWars(events), ...events.flatMap((event) => describeEvent(event, before))];
  if (news.length > 0) {
    // Without the year, which the calendar shows.
    const day = shortDate(dayOf(world, campaign.tick)).replace(/ \d+$/, '');
    report = [...report, ...news.map((one) => ({ ...one, day }))].slice(-MOST_NEWS);
    toasts.show(news);
    panel.announce(plain(news.map(({ text }) => text).join(' ')));
  }
  for (const event of events) playEvent(event);
  const mine = events.some((event) => event.type === 'battleStarted' && isOurs(event.attacker, event.defender));
  if (!mine) return;
  if (pausesForBattles() && !clock.paused) togglePause(true);
}

/** What the player hears of their own war. Each sound waits a while before it comes again, however fast time runs. */
function playEvent(event: CampaignEvent): void {
  if (event.type === 'war' && isOurs(event.side, event.on)) play('warDeclared');
  else if (event.type === 'battleStarted' && isOurs(event.attacker, event.defender)) play('battleStarts');
  else if (event.type === 'captured' && isOurs(event.side)) play('regionTaken');
  else if (event.type === 'captured' && isOurs(event.from)) play('regionLost');
  else if (event.type === 'built' && isOurs(event.side)) play('factoryDone');
  else if (event.type === 'focusDone' && isOurs(event.side)) play('focusDone');
}

/** On the map of the world, only capitals matter to those who have nothing to do with it. */
const isMinor = (region: string, ...sides: readonly string[]): boolean =>
  world.scenario.majors !== undefined && !isOurs(...sides) && !Object.values(world.scenario.capitals ?? {}).includes(region);

const isOurs = (...sides: readonly string[]): boolean => player !== null && sides.includes(player);

/** A few names, and how many more there are. */
function names(sides: readonly string[]): string {
  const most = 4;
  const all = sides.map((id) => named(id));
  const list = all.length > most ? [...all.slice(0, most - 1), t('campaignReport.others', { count: all.length - most + 1 })] : all;
  return new Intl.ListFormat('en-GB').format(list);
}

/** Alliances go to war together, so everybody who attacks the same countries on the same day shares a line. */
function describeWars(events: readonly CampaignEvent[]): News[] {
  const foes = new Map<string, string[]>();
  for (const event of events) if (event.type === 'war') foes.set(event.side, [...(foes.get(event.side) ?? []), event.on]);
  const wars = new Map<string, { sides: string[]; on: string[] }>();
  for (const [side, on] of foes) {
    const war = wars.get(on[0]!);
    if (war) war.sides.push(side);
    else wars.set(on[0]!, { sides: [side], on });
  }
  return [...wars.values()].map(({ sides, on }) => ({
    kind: 'war',
    text: sides.length === 1 && on.length === 1
      ? t('campaignReport.war', { side: names(sides), enemy: names(on) }) : t('campaignReport.wars', { sides: names(sides), enemies: names(on) }),
    region: null,
  }));
}

/** What the player hears about: their own war, and cities that change hands anywhere. */
function describeEvent(event: CampaignEvent, before: CampaignState['owners']): News[] {
  const side = (id: string) => named(id);
  const ours = (id: string) => player !== null && areFriends(campaign, player, id);
  const line = (kind: NewsKind, key: string, region: string | null, vars: Record<string, string | number> = {}): News[] => [
    { kind, text: t(`campaignReport.${key}`, { ...vars, region: region === null ? '' : regionName(region) }), region },
  ];
  switch (event.type) {
    case 'battleStarted':
      // The map shows it. Only somebody who stops for battles needs to hear which one it is.
      if (!isOurs(event.attacker, event.defender) || !pausesForBattles()) return [];
      return line('battle', 'started', event.region, { side: side(event.attacker), enemy: side(event.defender) });
    case 'battleEnded':
      if (!isOurs(event.attacker, event.defender) || event.attackerLoss + event.defenderLoss < SKIRMISH) return [];
      return line(event.won === ours(event.attacker) ? 'battleWon' : 'battleLost', event.won ? 'won' : 'lost', event.region, {
        side: side(event.attacker), enemy: side(event.defender),
        hp: Math.round(event.attackerLoss), enemyHp: Math.round(event.defenderLoss),
      });
    case 'captured': {
      const { home } = regionDef(world, event.region);
      if (!campaign.factories[event.region] && !isOurs(event.side, home)) return [];
      if (isMinor(event.region, event.side, home)) return [];
      return line(ours(event.side) ? 'regionTaken' : ours(before[event.region] ?? home) ? 'regionLost' : 'region', 'captured', event.region, { side: side(event.side) });
    }
    case 'planDone': {
      const group = campaign.groups.find(({ id }) => id === event.group);
      return group && isOurs(event.side) ? line('plan', 'planDone', event.region, { army: groupName(group) }) : [];
    }
    case 'trapped':
      if (world.scenario.majors && !isOurs(event.side)) return [];
      return line('supply', 'trapped', event.region, { side: side(event.side), units: countUnits(event.units) });
    case 'aid':
      if (world.scenario.majors && !isOurs(event.side)) return [];
      return line('aid', 'aid', null, { side: side(event.side) });
    case 'built':
      return isOurs(event.side) ? line('factory', 'built', event.region) : [];
    case 'arrived':
      // What the others train shows on the map. In the report it would only be noise.
      if (!isOurs(event.side)) return [];
      return line('unit', 'arrived', event.region, { type: t(`unit.${event.unitType}`) });
    case 'focusDone':
      return isOurs(event.side) ? line('focus', 'focusDone', null, { focus: t(`focus.${event.focus}`) }) : [];
    case 'joined':
      return line('faction', 'joined', null, { side: side(event.side), faction: t(`faction.${event.faction}`) });
    case 'guaranteed':
      if (world.scenario.majors && !isOurs(event.side, event.other)) return [];
      return line('faction', 'guaranteed', null, { side: side(event.side), other: side(event.other) });
    case 'annexed':
      return line('capitulation', 'annexed', null, { side: side(event.side), other: side(event.other) });
    case 'capitulated':
      return line('capitulation', 'capitulated', null, { side: side(event.side) });
    case 'handedOver':
      if (isMinor(event.region, event.side, regionDef(world, event.region).home)) return [];
      return line(ours(event.side) ? 'regionTaken' : 'region', 'handedOver', event.region, { side: side(event.side) });
    case 'war':
    case 'hexBattle':
    case 'won':
      return [];
  }
}

/* ---------- Starting and loading ---------- */

/** Whether there is anything to go back to on the campaign screen: also the tutorial, which is no save. */
export const onTheTable = (): boolean => currentCampaign() !== null || (player !== null && inLessons());

export async function newCampaign(id: string, side: string): Promise<void> {
  if (id === tutorialWorld.scenario.id) return startTutorial();
  await loadMap();
  world = worldOf(id);
  open({ player: side, campaign: newState() });
  // In peace the armies stay where they are until the player lines them up.
  if (frontRegions(campaign, world, side).length > 0) order({ type: 'organize' });
  count('campaign_start', { campaign: id, side });
  location.hash = 'campaign';
  panel.announce(t('campaign.started', { date: dateOf(campaign.tick, world), side: t(`side.${side}`) }));
}

/** Goes on with a campaign exactly where it was left, but paused, or in the battle that was being fought. */
export async function loadCampaign(save: SavedCampaign): Promise<void> {
  await loadMap();
  open(save);
  location.hash = 'campaign';
  if (campaign.hexBattle) playMatch();
}

/** Puts a campaign on the map in place of the one before. */
function open(next: Pick<SavedCampaign, 'campaign'> & { readonly player: string | null }): void {
  dropMatch();
  stopLessons();
  ({ campaign, player } = next);
  world = worldOf(campaign.scenarioId);
  useFlagsOf(world.scenario.startDate);
  shapes = shapesOf(campaign.scenarioId);
  report = [];
  toasts.clear();
  part = 0;
  mover.reset();
  focus = null;
  planned = null;
  const capital = world.scenario.capitals?.[player ?? ''];
  cursor = capital ?? campaign.units.find((unit) => unit.side === player)?.region ?? Object.keys(campaign.owners)[0]!;
  select(null);
  clock.setPaused(true);
  viewport.reset();
  // Without it, for example on a bad connection, battles are fought on made-up ground.
  loadBattlegrounds().catch(() => {});
}

/** Picks the player's next army that stands idle. */
function selectNext(): void {
  const idle = [...new Set(
    campaign.units.filter((unit) => unit.side === player && unit.path.length === 0 && unit.group === null).map((unit) => unit.region),
  )];
  const next = idle[(idle.indexOf(selected ?? '') + 1) % idle.length];
  if (next === undefined) return;
  select(next);
  viewport.show(centerOf(next), RIM);
}

function selectNextGroup(): void {
  const own = campaign.groups.filter(({ side }) => side === player);
  const next = own[(own.findIndex(({ id }) => id === groupId) + 1) % own.length];
  if (next) pickGroup(next.id);
}

function centerOf(id: string): Point {
  return shapes.regions.get(id)!.center;
}

/** What a small screen shows first: the middle of the player's armies that face the enemy. */
function middleOfInterest(): Point {
  const side = player ?? world.scenario.sides[0]!;
  const front = campaign.units.filter((unit) =>
    unit.side === side && neighborsOf(world, unit.region).some((id) => areEnemies(campaign, side, campaign.owners[id]!)));
  const capital = world.scenario.majors && world.scenario.capitals?.[side];
  // On the map of the world that could be anywhere, so only what is not too far from home counts.
  const home = capital ? centerOf(capital) : null;
  const points = front.map((unit) => centerOf(unit.region)).filter((at) => !home || near(at, home, CLOSE));
  if (points.length === 0 && home) return home;
  if (points.length === 0) return { x: shapes.width / 2, y: shapes.height / 2 };
  const sum = points.reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y }), { x: 0, y: 0 });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

/* ---------- Input ---------- */

/** A tap this close to a small island counts, in map units. */
const ISLAND = 30;

const near = (a: Point, b: Point, reach: number) => Math.abs(a.x - b.x) <= reach && Math.abs(a.y - b.y) <= reach;

/** The mark of a battle, or a piece on the map. The one drawn last lies on top. */
function pieceUnder(at: Point): { battle: string } | { stand: Stand } | null {
  const point = viewport.toMap(at);
  const stands = seenStands;
  if (isFar(viewport.camera)) {
    const reach = DOT_REACH / viewport.camera.scale;
    const away = (piece: Stand) => Math.hypot(piece.at.x - point.x, piece.at.y - point.y);
    // Close together as the dots are, the player's own come first.
    const [closest] = stands.filter((piece) => away(piece) < reach)
      .toSorted((a, b) => Number(b.side === player) - Number(a.side === player) || away(a) - away(b));
    return closest ? { stand: closest } : null;
  }
  const battle = Object.keys(campaign.battles).find((id) => near(point, battleSpot({ stands, shapes }, id), 14));
  if (battle !== undefined) return { battle };
  const stand = stands.findLast((piece) => near(point, piece.at, (PIECE / 2 + 2) * pieceSize(viewport.camera.scale)));
  return stand ? { stand } : null;
}

function regionUnder(at: Point): string | null {
  const piece = pieceUnder(at);
  if (piece) return 'battle' in piece ? piece.battle : piece.stand.region;
  return regionAt(at);
}

/** The region of a spot on the map, whatever stands there. */
function regionAt(at: Point): string | null {
  const point = viewport.toMap(at);
  for (const [id, { outline }] of shapes.regions) {
    if (isInside(outline, point) && !isWater(shapes, point)) return id;
  }
  // Small islands are hard to hit, so next to one is close enough.
  const reach = Math.max(ISLAND, 12 / viewport.camera.scale);
  for (const [id, shape] of shapes.regions) {
    if (near(point, shape.center, reach) && isIsland(id)) return id;
  }
  return null;
}

/** Whether no other region is next to one over land. */
const isIsland = (id: string): boolean => {
  const { neighbors, sea = [] } = regionDef(world, id);
  return Object.keys(neighbors).length === sea.length;
};

/** The army whose number on the map is under the finger. */
function groupUnder(at: Point): string | null {
  const point = viewport.toMap(at);
  const found = campaign.groups.find((group) => {
    const spot = group.side === player && badgeSpot(campaign, shapes, group);
    return spot && near(point, spot, isFar(viewport.camera) ? 8 / viewport.camera.scale : 15);
  });
  return found?.id ?? null;
}

function zoom(...how: Parameters<typeof viewport.zoom>): void {
  looked = true;
  viewport.zoom(...how);
}

function overview(): void {
  looked = true;
  viewport.overview(centerOf(cursor));
}

listenToMap(canvas, {
  drawing: () => tool !== null,
  stroke,
  tap(at) {
    const group = groupUnder(at);
    if (group !== null) {
      if (group === groupId) select(null);
      else pickGroup(group);
      return;
    }
    const piece = pieceUnder(at);
    if (piece && 'battle' in piece) {
      look(piece.battle);
      return;
    }
    if (piece && piece.stand.side === player) {
      const all = piece.stand.units.every(({ id }) => chosenIds.has(id));
      if (all) select(null);
      else choose(piece.stand.units);
      return;
    }
    const id = regionUnder(at);
    if (id !== null) activate(id);
    else {
      focus = null;
      select(null);
    }
  },
  hold(at) {
    const id = regionUnder(at);
    if (id === null) return;
    if (chosenIds.size > 0) sendTo(id);
    else activate(id);
  },
  hover(at) {
    mouse = at;
    updateTip();
    const id = at && regionUnder(at);
    if (id === focus) return;
    focus = id;
    refresh();
  },
  pan(dx, dy) {
    mouse = null;
    looked = true;
    tip.hide();
    viewport.pan(dx, dy);
  },
  zoom,
  release: viewport.release,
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
    focus = cursor = regionToward(cursor, arrow);
    viewport.show(centerOf(cursor), RIM);
    refresh();
    panel.announce(describeCursor());
  } else if (event.key === 'Enter') {
    if (tool) finishStroke([cursor]);
    else activate(cursor);
  } else if (event.key === 'Escape') {
    if (tool) {
      tool = null;
      refresh();
    } else select(null);
  }
  else if (event.key === '+' || event.key === '=') zoom(ZOOM_STEP);
  else if (event.key === '-') zoom(1 / ZOOM_STEP);
  else if (event.key.toLowerCase() === 'o') overview();
  else if (event.key.toLowerCase() === 'n') selectNext();
  else if (event.key.toLowerCase() === 'a') selectNextGroup();
  else if (event.key.toLowerCase() === 'm') sendTo(cursor);
  else if (event.key.toLowerCase() === 'f') screen.querySelector<HTMLElement>('.focus-button')!.click();
  else if (event.key.toLowerCase() === 'p') screen.querySelector<HTMLElement>('.purse')!.click();
  else if (event.key.toLowerCase() === 'h') haltChosen();
  else return;
  event.preventDefault();
});

// The clock listens everywhere on this screen, but a button that has the focus keeps its Space.
document.addEventListener('keydown', (event) => {
  if (screen.hidden || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (document.querySelector('dialog[open]')) return;
  const { target } = event;
  if (event.key === ' ' && !(target instanceof Element && target.closest('button, a, input'))) togglePause();
  else if (/^[1-9]$/.test(event.key) && Number(event.key) <= clock.speeds) clock.setSpeed(Number(event.key));
  else return;
  event.preventDefault();
});

/** The panel already puts the cursor's region and what an order there would do into words. */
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
  const lean = balances().get(cursor);
  const battle = lean === undefined ? [] : [t('cursor.battle', { percent: leanPercent(lean) })];
  return [where, ...who, ...battle, ...orders].join('. ');
}

screen.querySelector('[data-action=overview]')!.addEventListener('click', overview);
screen.querySelector('[data-action=zoom-in]')!.addEventListener('click', () => zoom(ZOOM_STEP));
screen.querySelector('[data-action=zoom-out]')!.addEventListener('click', () => zoom(1 / ZOOM_STEP));

void document.fonts.load('700 13px "Sofia Sans Condensed Variable"').then(redraw);
refresh();
