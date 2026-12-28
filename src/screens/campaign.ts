import { campaignRules } from '../../data/campaigns/campaignRules';
import settings from '../../data/settings.json';
import { loadMap } from '../../data/map';
import { strategicWeights } from '../../data/strategicAi';
import { playTick } from '../ai/strategic';
import { count } from '../analytics';
import { attackersOf, forecast } from '../core/campaign/combat';
import { applyOrder, canFight } from '../core/campaign/orders';
import { BadSaveError, type SavedCampaign } from '../core/campaign/save';
import { canGuard, frontProvinces } from '../core/campaign/groups';
import { weigh } from '../core/campaign/deals';
import { coupReasons, overthrowProblem, priceOf, reformProblem, resistProblem } from '../core/campaign/ideology';
import { joinProblem } from '../core/campaign/politics';
import { captorAt, hopeOf, pocketAt } from '../core/campaign/prisoners';
import type { ArmyGroup, CampaignEvent, CampaignState, CampaignUnit, Ideology, Order, World } from '../core/campaign/types';
import {
  areEnemies, areFriends, armyIn, createCampaign, dayOf, isThere, neighborsOf, onGround, provinceDef, regionOf, ruleOf, sharesVictory, suppliedProvinces,
  ticksPerDay,
} from '../core/campaign/world';
import { forgetFlags } from '../render/battle/objective';
import { heightOf, placeOn, seasonOn } from '../render/battle/season';
import type { Point } from '../core/hex';
import { alarmsOf, isGrave, type Alarm, type AlarmId } from '../render/alarms';
import { createCampaignPanel, type News, type Tool } from '../render/campaignPanel';
import { choicesOf, type Choice } from '../render/choices';
import { countDays, countFront, countUnits, dateOf, groupName, leanPercent, meanOrg, shortDate, splitText, totalHp } from '../render/campaignText';
import { countMen, dealTitle, reasonList, regionsOf, termsOf } from '../render/dealText';
import { isSteeringKey, listenForSteering, listenToMap } from '../render/input';
import { useFlagsOf, whenFlagLoads } from '../render/flags';
import { whenBaked } from '../render/models/sprites';
import { named, plain } from '../render/named';
import { element, flaggedLine, nationChips } from '../render/parts';
import { equipmentRow } from '../render/pictures';
import { createDeck } from '../render/deck';
import { createLamps } from '../render/lamps';
import { createLedger, type LedgerAction } from '../render/ledger';
import { createTip } from '../render/tip';
import { createDecisionBoard, decisionText } from '../render/decisionBoard';
import { createPoliticsBoard } from '../render/politicsBoard';
import { changeOf, goodsText, ideologyName, lossOf } from '../render/politicsText';
import { createTalksBoard } from '../render/talksBoard';
import { createToasts } from '../render/toasts';
import { createTray, type Slip } from '../render/tray';
import { reducedMotion } from '../render/motion';
import { createMover } from '../render/mover';
import { firstClash, waysTo, type Way } from '../render/orderText';
import { cityAt, isFar } from '../render/overview';
import { placeList, placeName } from '../render/placeNames';
import { armyRoom, badgeSpot } from '../render/plans';
import { createFocusBoard } from '../render/focusBoard';
import { createProductionBoard } from '../render/productionBoard';
import { ask } from '../render/question';
import { provinceAtSpot } from '../render/provinceFinder';
import { seenFrom, type WorldShapes } from '../render/regionShapes';
import { standsOf, type Stand } from '../render/stands';
import { beside } from '../render/camera';
import { createMapStage, renewFlags } from '../render/mapStage';
import { keepMode, keptMode, nextMode, type MapMode } from '../render/mapMode';
import { createMinimap } from '../render/minimap';
import { createModeButtons } from '../render/modeButtons';
import { createViewport } from '../render/viewport';
import { whenOf } from '../render/when';
import { battleAt, counterAt } from '../render/worldView';
import { play, setScene } from '../sound';
import { t } from '../text';
import { goesFree } from './course';
import { pausesForBattles } from './pausing';
import { battleOpens, dropMatch, openMatch, pickedInBattle } from './battle';
import { createClock } from './clock';
import { createNewsroom, type Newsroom } from './news';
import { store } from './saves';
import { loadBattlegrounds } from './battlegrounds';
import { opening } from './lessons';
import { mergeArmies, reorganizeArmy, splitArmy } from './regroup';
import { beginLessons, inLessons, regionToMark, stopLessons, teach } from './teacher';
import { inSight } from './inSight';
import { shapesOf } from './shapes';
import { scrollsAtEdge } from './steering';
import { tutorialWorld, worldOf, worlds } from './worlds';

const ZOOM_STEP = 1.3;
/** The largest scale of the map: a small province fills a good part of the screen then. */
const CLOSEST = 5;
/** Keeps what the camera shows this far from the rim, in map units. */
const RIM = 70;
/** While time runs, the panel and the save follow at most this often. The map follows every frame. */
const PANEL_MS = 220;
const SAVE_MS = 6000;
/** How far the front may be from the capital for the campaign to open there, in map units. */
const CLOSE = 700;
/** The report keeps this many lines. */
const MOST_NEWS = 40;

const screen = document.querySelector<HTMLElement>('#campaign')!;
const canvas = screen.querySelector<HTMLCanvasElement>('.map')!;
const bar = screen.querySelector<HTMLElement>('.topbar')!;
// The news hang below it on small screens.
const ledgerRow = screen.querySelector<HTMLElement>('.ledger')!;
const barWatch = new ResizeObserver(() => document.documentElement.style.setProperty('--bar', `${bar.offsetHeight + ledgerRow.offsetHeight}px`));
barWatch.observe(bar);
barWatch.observe(ledgerRow);
const toBattle = screen.querySelector<HTMLElement>('[data-action=open-battle]')!;

/* ---------- State: the campaign itself, and what the player is looking at ---------- */

let world: World = worlds[0]!;
/** Its map, from when the first campaign opens. */
let shapes: WorldShapes;
let campaign: CampaignState = newState();
/** The side the person plays; the computer plays the others. Null until they choose. */
let player: string | null = null;
/** The province the player picked: with an army of theirs, in a state that can train, or with a battle. */
let selected: string | null = null;
/** The units that follow the next order. */
let chosenIds: ReadonlySet<string> = new Set();
/** The units picked first. The list stays with them, so that whoever was left behind can come along again. */
let offeredIds: ReadonlySet<string> = new Set();
/** The army the player picked, instead of a province or units. */
let groupId: string | null = null;
/** What the next stroke on the map is for, and the provinces it has gone over. */
let tool: Tool | null = null;
let drawn: string[] = [];
let focus: string | null = null;
/** Where the arrow keys are. */
let cursor: string = campaign.units[0]!.province;
let report: readonly News[] = [];
/** Decides what of all that happens the player hears about. Null until a campaign is played. */
let newsroom: Newsroom | null = null;
/** How much of the next tick has passed, for smooth marches. */
let part = 0;
let panelAt = 0;
let savedAt = 0;
let saved: CampaignState | null = null;

function newState(): CampaignState {
  const [seed] = crypto.getRandomValues(new Uint32Array(1));
  return createCampaign(world, seed, goesFree());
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
  selectProvince(id) {
    select(id);
    viewport.show(centerOf(id), RIM);
  },
  selectBattle(id) {
    look(id);
    viewport.show(centerOf(id), RIM);
  },
  toggleUnits(ids) {
    const next = new Set(chosenIds);
    const leaving = ids.every((id) => next.has(id));
    for (const id of ids) {
      if (leaving) next.delete(id);
      else next.add(id);
    }
    chosenIds = next;
    refresh();
  },
  selectGroup: pickGroup,
  organize: setUpArmies,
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
    const region = regionOf(world, selected);
    order({ type: 'train', region, unitType });
    play('stamp');
    panel.announce(t('campaignReport.ordered', {
      region: placeName(region), type: t(`unit.${unitType}`), days: countDays(world.rules.trainDays[unitType]!),
    }));
  },
  openFocuses,
  halt: haltChosen,
  declareWar: (on) => void declareWar(on),
  joinFaction: (faction) => void joinFaction(faction),
  talk: openTalks,
  openPolitics,
  decidePocket: (province) => void decidePocket(province),
  fight() {
    const { province } = screen.querySelector<HTMLElement>('.fight')!.dataset;
    if (province) fight(province);
  },
  togglePause: () => togglePause(),
  setSpeed: (speed) => clock.setSpeed(speed),
  newCampaign: (side) => void newCampaign(world.scenario.id, side),
});

const toasts = createToasts(screen.querySelector<HTMLElement>('.toasts')!, (province) => {
  look(province);
  viewport.show(centerOf(province), RIM);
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
  showDecisions: () => openDecisions(),
});

const decisions = createDecisionBoard(document.querySelector<HTMLDialogElement>('#decisions')!, (decision, option) => {
  tell(order({ type: 'decide', decision, option }));
  play('stamp');
  refresh();
});

const talks = createTalksBoard(document.querySelector<HTMLDialogElement>('#talks')!, (to, deal) => {
  order({ type: 'offer', to, deal });
  play('stamp');
});

const politics = createPoliticsBoard(document.querySelector<HTMLDialogElement>('#politics')!, {
  give(next) {
    const before = campaign;
    tell(order(next));
    // Not every order has news, but one that went through has changed something.
    if (campaign !== before) play('stamp');
    refresh();
  },
  reform: (to) => void reformTo(to),
  resist: () => void resist(),
  overthrow: (on) => void backCoup(on),
});

/** The staff shares out everybody along the front. */
function setUpArmies(): void {
  order({ type: 'organize' });
  const armies = campaign.groups.filter(({ side }) => side === player).length;
  panel.announce(t(armies === 1 ? 'group.organized.one' : 'group.organized.other', { count: armies }));
}

function openProduction(): void {
  if (player === null) return;
  production.update(world, campaign, player);
  production.open();
}

function openFocuses(): void {
  if (player === null) return;
  focuses.update(world, campaign, player);
  focuses.open();
}

function openDecisions(id?: string): void {
  if (player === null) return;
  decisions.update(world, campaign, player);
  decisions.open(id);
}

/** The government of a country, or that of the player. */
function openPolitics(side = player): void {
  if (player === null || side === null || !campaign.politics[player]) return;
  politics.update(world, campaign, player);
  politics.open(side);
}

function openTalks(to: string): void {
  if (player === null) return;
  talks.update(world, campaign, player);
  talks.open(to);
}

/* ---------- The cockpit: what the country has, what is wrong, and what waits for a word ---------- */

const ledger = createLedger(ledgerRow, (action: LedgerAction) => {
  switch (action) {
    case 'production':
      openProduction();
      break;
    case 'focuses':
      openFocuses();
      break;
    case 'politics':
      openPolitics();
      break;
    case 'men':
      selectNextGroup();
      break;
    case 'supply':
      // The map of supply shows it all. Units that are cut off come into view as well.
      setMode('supply');
      followAlarm(alarmsNow().find(({ id }) => id === 'supply')!);
  }
});

/** Which of its places each lamp has shown last. */
const followed = new Map<AlarmId, number>();

/** Goes to the next place that a lamp is about. */
function followAlarm({ id, spots }: Alarm): void {
  if (spots.length === 0) return;
  const next = ((followed.get(id) ?? -1) + 1) % spots.length;
  followed.set(id, next);
  const spot = spots[next]!;
  if (spot === 'production') openProduction();
  else if ('group' in spot) pickGroup(spot.group);
  else {
    // Where units are the matter, they are picked at once.
    if (id === 'supply' || id === 'units') select(spot.province);
    else look(spot.province);
    viewport.show(centerOf(spot.province), RIM);
  }
}

/** Most names that a lamp gives. */
const MOST_NAMES = 5;

function namesOf({ id, spots, goods }: Alarm): string[] {
  if (goods) return goods.map((one) => t(`${id === 'resources' ? 'resource' : 'line'}.${one}`));
  return spots.slice(0, MOST_NAMES).flatMap((spot) => {
    if (spot === 'production') return [];
    if ('province' in spot) return [placeName(spot.province)];
    const group = campaign.groups.find((one) => one.id === spot.group);
    return group ? [groupName(group)] : [];
  });
}

const lamps = createLamps(screen.querySelector<HTMLElement>('.alerts')!, followAlarm);

const tray = createTray(
  screen.querySelector<HTMLElement>('.tray')!, screen.querySelector<HTMLButtonElement>('.tray-button')!, slipFor, decide,
);

function slipFor(choice: Choice): Slip {
  const slip = (title: string, text: string): Slip => ({ title, text, answer: t(`tray.${choice.kind}.answer`) });
  switch (choice.kind) {
    case 'decision':
      return slip(
        t('tray.decision', { decision: decisionText(world, player!, choice.decision) }),
        t('tray.decision.text', { date: shortDate(dayOf(world, choice.until)) }),
      );
    case 'crisis':
      return slip(t('tray.crisis'), t('tray.crisis.text', {
        ideology: ideologyName(choice.to), days: countDays(Math.max(Math.ceil((choice.until - campaign.tick) / ticksPerDay(world)), 1)),
      }));
    case 'adviser':
      return slip(t('tray.adviser'), t('tray.adviser.text', { percent: choice.percent }));
    case 'offer': {
      const { from, deal } = campaign.offers.find(({ id }) => id === choice.offer)!;
      return slip(t('tray.offer', { side: named(from) }), t('tray.offer.text', { deal: t(`deal.${deal.type}`) }));
    }
    case 'pocket':
      return slip(t('tray.pocket', { place: placeName(choice.province) }), t(choice.hope ? 'tray.pocket.text' : 'tray.pocket.lost', { units: countUnits(choice.units) }));
    case 'focus':
      return slip(t('tray.focus'), choice.done === null ? t('tray.focus.first', { count: choice.open })
        : t('tray.focus.done', { focus: t(`focus.${choice.done}`), count: choice.open }));
    case 'join':
      return slip(t('tray.join', { faction: t(`faction.${choice.faction}`) }), t('tray.join.text'));
    case 'battle':
      return slip(t('tray.battle', { place: placeName(choice.province) }), t('tray.battle.text', { units: countUnits(choice.units), percent: choice.lean }));
    case 'plan':
      return slip(t('tray.plan', { army: groupName(campaign.groups.find(({ id }) => id === choice.group)!) }), t('tray.plan.text'));
    case 'factories':
    case 'units': {
      const one = slip(t(`tray.${choice.kind}.${choice.count === 1 ? 'one' : 'other'}`, { count: choice.count }), t(`tray.${choice.kind}.text`));
      return choice.kind === 'units' && !choice.led ? { ...one, text: t('tray.units.unled'), answer: t('tray.units.setUp') } : one;
    }
  }
}

/** The player takes up a slip from the tray. */
function decide(choice: Choice): void {
  switch (choice.kind) {
    case 'decision':
      openDecisions(choice.decision);
      break;
    case 'crisis':
    case 'adviser':
      openPolitics();
      break;
    case 'offer':
      void answerOffer(choice.offer);
      break;
    case 'pocket':
      look(choice.province);
      viewport.show(centerOf(choice.province), RIM);
      void decidePocket(choice.province);
      break;
    case 'focus':
      openFocuses();
      break;
    case 'join':
      void joinFaction(choice.faction);
      break;
    case 'battle':
      look(choice.province);
      viewport.show(centerOf(choice.province), RIM);
      break;
    case 'plan':
      order({ type: 'manage', group: choice.group, running: true });
      play('march');
      break;
    case 'factories':
      openProduction();
      break;
    case 'units':
      if (!choice.led) {
        setUpArmies();
        break;
      }
      followAlarm(alarmsNow().find(({ id }) => id === 'units')!);
  }
}

const deck = createDeck(screen.querySelector<HTMLElement>('.cards')!, {
  pick(card, more) {
    if (more) addUnits(card.units);
    else if (card.group) {
      // The card of what is picked already puts it down again, or shows where it is while there are others beside it.
      if (groupId === card.group.id) select(null);
      else pickGroup(card.group.id);
    } else if (card.units.every(({ id }) => chosenIds.has(id)) && chosenIds.size === card.units.length) select(null);
    else {
      choose(card.units);
      viewport.show(centerOf(card.units[0]!.province), RIM);
    }
  },
  reorganize(id) {
    const group = campaign.groups.find((one) => one.id === id);
    if (!group) return;
    const done = reorganizeArmy(campaign, world, group);
    if (done) putDown(done.state, id);
    say(done ? t('card.reorganized', { army: groupName(group), joined: countUnits(done.joined), left: done.left }) : t('card.tidy', { army: groupName(group) }));
  },
  split(id) {
    const group = campaign.groups.find((one) => one.id === id);
    const next = group && splitArmy(campaign, world, group);
    if (!next) return;
    const known = new Set(campaign.groups.map((one) => one.id));
    putDown(next, id);
    say(t('card.divided', { army: groupName(group), other: groupName(next.groups.find((one) => !known.has(one.id))!) }));
  },
  merge(ids) {
    const done = player === null ? null : mergeArmies(campaign, world, player, ids);
    if (!done) return;
    putDown(done.state, done.into);
    say(t('card.merged', { army: groupName(pickedGroup()!) }));
  },
});

/** The armies have been changed by several orders at once, and one of them is picked now. */
function putDown(next: CampaignState, id: string): void {
  campaign = next;
  dropPicked();
  selected = null;
  groupId = id;
  play('order');
  refresh();
  panel.scrollUp();
}

/** What a button has done, for the eyes as well when it is not to be seen elsewhere. */
function say(text: string): void {
  toasts.show([{ kind: 'info', text, province: null }]);
  panel.announce(text);
}

/** Adds units to those that are picked, or leaves them out when all of them are. */
function addUnits(units: readonly CampaignUnit[]): void {
  play('pick');
  const next = new Set(groupId === null ? chosenIds : groupUnits());
  const leaving = units.every(({ id }) => next.has(id));
  for (const { id } of units) {
    if (leaving) next.delete(id);
    else next.add(id);
  }
  dropPicked();
  // One whole army and nobody else is that army.
  const [first] = next;
  const army = campaign.units.find(({ id }) => id === first)?.group ?? null;
  if (army !== null && campaign.units.every(({ id, group }) => next.has(id) === (group === army))) {
    groupId = army;
    selected = null;
  } else {
    chosenIds = offeredIds = next;
    if (next.size === 0) selected = null;
  }
  refresh();
  panel.scrollUp();
  panel.announce(t('card.added', { units: countUnits(next.size) }));
}

/** The campaign that the cockpit shows. The mouse on the map asks for a new picture all the time, and changes nothing here. */
let cockpitOf: CampaignState | null = null;
/** Which campaign this is, counted since the page was loaded. A question that was asked in an earlier one has no answer in this one. */
let opened = 0;

function refreshCockpit(): void {
  if (cockpitOf === campaign) return;
  // What was already so when the campaign opened is no news.
  const opens = cockpitOf === null;
  cockpitOf = campaign;
  ledger.update(world, campaign, player);
  const lit = lamps.update(alarmsNow(), namesOf);
  // A lesson is about one thing at a time.
  const asked = tray.update(player === null || inLessons() ? [] : choicesOf(campaign, world, player));
  if (opens) return;
  if (lit.length > 0) play(lit.some(isGrave) ? 'alarmGrave' : 'alarm');
  if (asked > 0) play('slip', { delay: lit.length > 0 ? 0.7 : 0 });
}

/* ---------- Time ---------- */

function tick(): void {
  const result = playTick(campaign, world, strategicWeights, (side) => side !== player);
  campaign = result.state;
  tell(result.events);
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

/** A campaign from a file has to open first, before it may take the place of the one that is kept. */
let onTrial = false;

function save(): void {
  if (onTrial) return;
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
/** What the panel was last told about the zoom. */
let far = false;
/** The camera has just come to rest, so another thing may lie under the mouse. */
let cameraRests = false;
const steering = listenForSteering({
  ready: () => !screen.hidden && player !== null && !document.querySelector('dialog[open]'),
  atEdge: scrollsAtEdge,
  wake: () => viewport.wake(),
});
// Before the camera, which asks it whether the world is a globe.
const stage = createMapStage(canvas, redraw, (waiting) => {
  screen.querySelector('.map-wait')!.textContent = waiting ? t('map.drawing') : '';
}, () => {
  const text = t('graphics.slow');
  toasts.show([{ kind: 'info', text, province: null }]);
  panel.announce(text);
});
const viewport = createViewport(
  canvas,
  () => ({ x: 0, y: 0, width: shapes.width, height: shapes.height, cover: true, most: CLOSEST, globe: shapes.isWhole ? stage.globe() : undefined }),
  middleOfInterest,
  redraw,
  {
    steering() {
      const toward = steering();
      if (toward.x !== 0 || toward.y !== 0) moveByHand();
      return toward;
    },
    rested() {
      // From far away the panel is about states, and close up about provinces.
      if (far !== isFar(viewport.camera)) refresh();
      cameraRests = true;
    },
  },
);

/** What the colors of the land say, on the large map and on the small one. */
let mode: MapMode = keptMode();
const showMode = createModeButtons(screen, setMode);
showMode(mode);

export function setMode(next: MapMode): void {
  if (next === mode) return;
  mode = next;
  keepMode(mode);
  showMode(mode);
  panel.announce(t('mapMode.now', { mode: t(`mapMode.${mode}`), text: t(`tooltip.mapMode.${mode}.text`) }));
  redraw();
}

const minimap = createMinimap(screen, {
  lookAt(point, atOnce) {
    moveByHand();
    if (atOnce) viewport.jump(point);
    else viewport.center(point);
  },
  redraw,
});

/** Moves the pieces to where they belong, and remembers where they are seen. */
const mover = createMover();
let seenStands: readonly Stand[] = [];
whenBaked(() => redraw());
whenFlagLoads(() => redraw());

function redraw(): void {
  frame ||= requestAnimationFrame((now) => {
    frame = 0;
    if (!viewport.open) return;
    // First of all, so that this very frame shows where the camera is by now.
    const moving = viewport.step(now);
    // Land that the camera carries under a resting pen belongs to the stroke, too.
    if (pen && tool) drawTo(pen);
    if (reducedMotion()) mover.reset();
    const { stands, settled } = mover.update(standsNow(), shapes, now);
    seenStands = stands;
    // Over the picked units themselves, nobody is asking for a way.
    const [way] = chosen().some(({ province }) => province === focus) ? [] : (waysNow() ?? []);
    const more = stage.draw(
      {
        state: campaign,
        world,
        shapes,
        camera: viewport.camera,
        view: viewport.size,
        when: whenOf(world, campaign.tick, part, !clock.paused),
        stands,
        player,
        selected,
        chosen: groupId === null ? chosenIds : groupUnits(),
        group: groupId,
        drawn,
        path: way ? [way.from, ...way.steps] : [],
        focus,
        hungry: new Set(stands.filter(({ units }) => hungryUnits().has(units[0]!.id)).map(({ key }) => key)),
        balances: balances(),
        fire: clock.paused || reducedMotion() ? null : now,
        mode,
      },
      now,
    );
    minimap.update({ state: campaign, world, shapes, player, mode, seen: viewport });
    placeMark();
    // Only now: pieces are found where the last picture shows them.
    if (cameraRests) {
      cameraRests = false;
      pointer.again();
    }
    if (moving || !settled || more) redraw();
  });
}

/** A ring on the province that a lesson is about. */
const mark = element('div', 'region-mark');
mark.hidden = true;
canvas.after(mark);

function placeMark(): void {
  const id = regionToMark();
  mark.hidden = id === null;
  if (id === null) return;
  const { x, y } = viewport.toScreen(centerOf(id));
  mark.style.setProperty('transform', `translate(${x}px, ${y}px)`);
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
    world, campaign, player: player!, screen: inBattle ? 'battle' : 'campaign', selected, chosen: chosenIds.size, group: groupId, tool, looked,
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
  // The in-tray was filled before the first lesson, and stays empty from now on.
  cockpitOf = null;
  refresh();
  count('tutorial_start', {});
  location.hash = 'campaign';
}

function reveal(region: string, card: DOMRect): void {
  const box = canvas.getBoundingClientRect();
  const at = viewport.toScreen(centerOf(region));
  const onMap = ({ x: left, y: top, width: wide, height: high }: DOMRect) => ({ x: left - box.x, y: top - box.y, width: wide, height: high });
  const to = inSight(at, viewport.size, RIM * viewport.camera.scale, onMap(card), onMap(screen.querySelector('.zoom')!.getBoundingClientRect()));
  if (to.x !== at.x || to.y !== at.y) viewport.center(centerOf(region), to);
}

/** Takes the campaign off the table. The one that this browser keeps stays where it is. */
function closeCampaign(): void {
  for (const dialog of document.querySelectorAll('dialog[open]')) (dialog as HTMLDialogElement).close();
  world = worlds[0]!;
  open({ player: null, campaign: newState() });
}

function refresh(): void {
  panelAt = performance.now();
  far = isFar(viewport.camera);
  // Units can be lost or move on while they are picked.
  if (chosenIds.size > 0) {
    const units = chosen();
    if (units.length < chosenIds.size) chosenIds = new Set(units.map(({ id }) => id));
    selected = units[0]?.province ?? null;
  }
  const group = pickedGroup();
  if (!group) [groupId, tool] = [null, null];
  panel.update({
    world,
    state: campaign,
    player,
    selected,
    chosen: chosen(),
    places: placesNow(),
    group,
    tool,
    ways: waysNow(),
    hungry: hungryUnits(),
    focus,
    far,
    report,
    paused: clock.paused,
    speed: clock.speed,
    speeds: clock.speeds,
  });
  refreshCockpit();
  deck.update({ world, state: campaign, player, group, chosen: chosen() });
  if (player !== null) {
    production.update(world, campaign, player);
    focuses.update(world, campaign, player);
    decisions.update(world, campaign, player);
    talks.update(world, campaign, player);
    politics.update(world, campaign, player);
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
  state.units.filter((unit) => !suppliedProvinces(state, world, unit.side).has(unit.province)).map(({ id }) => id),
));

const alarmsNow = memo((state): readonly Alarm[] => (player === null ? [] : alarmsOf(state, world, player)));

const atWar = memo((state) => player !== null && world.scenario.sides.some((side) => areEnemies(state, player!, side)));

/** How every battle leans, for the attackers. */
const balances = memo((state) => new Map(Object.keys(state.battles).flatMap((province) => {
  const attackers = attackersOf(state, world, province);
  const defenders = onGround(world, armyIn(state, province));
  if (attackers.length === 0 || defenders.length === 0) return [];
  return [[province, forecast(state, world, attackers, defenders, province).balance] as const];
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

let planned: { state: CampaignState; ids: ReadonlySet<string>; to: string; ways: Way[] | null } | null = null;
/** The ways the picked units would take to the province in focus. */
function waysNow(): Way[] | null {
  if (focus === null || chosenIds.size === 0) return null;
  if (planned?.state !== campaign || planned.ids !== chosenIds || planned.to !== focus) {
    planned = { state: campaign, ids: chosenIds, to: focus, ways: waysTo(campaign, world, chosen(), focus) };
  }
  return planned.ways;
}

/** Where the units stand that the list is about. */
function placesNow(): string[] {
  const picked = campaign.units.filter(({ id }) => offeredIds.has(id) || chosenIds.has(id)).map(({ province }) => province);
  return [...new Set(picked.length > 0 ? picked : selected === null ? [] : [selected])];
}

/** Picks units of the player: all of a piece on the map, or everybody in a province who is not on the way. */
function choose(units: readonly CampaignUnit[]): void {
  dropPicked();
  chosenIds = offeredIds = new Set(units.map(({ id }) => id));
  selected = units[0]?.province ?? selected;
  if (selected !== null) focus = cursor = selected;
  refresh();
  panel.scrollUp();
  panel.announce(t('army.selected', {
    region: placeList([...new Set(chosen().map(({ province }) => province))]), units: countUnits(chosenIds.size), hp: totalHp(chosen()),
  }));
}

/** Lets go of whatever is picked, before something else is. */
function dropPicked(): void {
  groupId = tool = null;
  drawn = [];
  chosenIds = offeredIds = new Set();
}

function select(id: string | null): void {
  dropPicked();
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
  panel.scrollUp();
}

/** Shows a province or its battle, without picking an army. */
function look(id: string): void {
  dropPicked();
  selected = focus = cursor = id;
  refresh();
  panel.scrollUp();
}

function pickGroup(id: string): void {
  dropPicked();
  selected = null;
  groupId = id;
  refresh();
  panel.scrollUp();
  const group = pickedGroup();
  if (!group) return;
  const spot = badgeSpot(campaign, shapes, group);
  if (spot) viewport.show(spot, RIM);
  panel.announce(`${groupName(group)}: ${countUnits(groupUnits().size)}`);
}

/* ---------- Drawing fronts and plans ---------- */

/** What a stroke over some provinces means. One province is a tap, which adds to what is there. */
function finishStroke(provinces: readonly string[]): void {
  const group = pickedGroup();
  if (!group || !tool || provinces.length === 0) return;
  const tap = provinces.length === 1;
  const [first] = provinces as [string];
  const ours = (id: string) => areFriends(campaign, group.side, campaign.holders[id]!);
  switch (tool) {
    case 'units': {
      const units = campaign.units.filter((unit) => unit.side === player && provinces.includes(unit.province));
      const leaving = tap && units.every((unit) => unit.group === group.id);
      if (units.length > 0) order({ type: 'assign', unitIds: units.map(({ id }) => id), group: leaving ? null : group.id });
      panel.announce(`${groupName(group)}: ${countUnits(groupUnits().size)}`);
      return;
    }
    case 'front': {
      const front = new Set(Object.keys(world.scenario.provinces).filter((id) => canGuard(campaign, world, group.side, id)));
      // Drawing along the enemy's side of the border means ours just as well.
      const meant = provinces.flatMap((id) => (ours(id) ? [id] : neighborsOf(world, id))).filter((id) => front.has(id));
      const next = !tap ? meant
        : group.front.includes(first) ? group.front.filter((id) => id !== first) : [...group.front, ...meant];
      if (next.length === 0) break;
      order({ type: 'front', group: group.id, provinces: next });
      if (!tap) tool = null;
      refresh();
      panel.announce(t('group.frontSet', { army: groupName(group), front: countFront(pickedGroup()!.front.length) }));
      return;
    }
    case 'line':
    case 'arrow': {
      const enemy = provinces.filter((id) => areEnemies(campaign, group.side, campaign.holders[id]!));
      const old = tool === 'line' && tap && group.plan?.type === 'line' ? group.plan.provinces : [];
      const next = old.includes(first) ? old.filter((id) => id !== first) : [...old, ...enemy];
      if (enemy.length === 0 && old.length === 0) break;
      try {
        campaign = applyOrder(campaign, world, group.side, {
          type: 'plan', group: group.id, plan: next.length > 0 ? { type: tool, provinces: next } : null,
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

/** Where the pen is on the screen while a stroke is being drawn. */
let pen: Point | null = null;
/** How far the stroke has come on the map. */
let penAt: Point | null = null;
/** Where and when the pen came down. */
let penDown = { x: 0, y: 0, time: 0 };
/** So far apart, in pixels, a stroke looks for provinces. */
const STROKE_STEP = 3;
/** A pen that is up again after so many milliseconds, where it came down, has tapped one province, even if the map moved meanwhile. */
const TAP_MS = 250;

/** Goes on with the stroke to the land that is now under a spot of the screen. That also changes when only the camera moves. */
function drawTo(at: Point): void {
  const to = viewport.toMap(at);
  const from = penAt ?? to;
  // A quick hand skips places, so everything on the way since the last step counts.
  const steps = Math.ceil((Math.hypot(to.x - from.x, to.y - from.y) * viewport.camera.scale) / STROKE_STEP);
  const over = new Set(drawn);
  for (let i = penAt ? 1 : 0; i <= steps; i++) {
    const share = steps === 0 ? 1 : i / steps;
    const id = provinceOn({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share });
    if (id !== null) over.add(id);
  }
  penAt = to;
  if (over.size === drawn.length) return;
  drawn = [...over];
  focus = cursor = drawn.at(-1)!;
}

function stroke(at: Point | null | 'drop'): void {
  // The tool can be gone before the pen is up, as after Escape.
  if (at === 'drop' || !tool) [drawn, pen, penAt] = [[], null, null];
  else if (at === null) {
    // The camera may have moved since the last frame.
    if (pen) drawTo(pen);
    const isTap = pen !== null && performance.now() - penDown.time < TAP_MS && near(pen, penDown, STROKE_STEP);
    const provinces = isTap ? drawn.slice(0, 1) : drawn;
    [drawn, pen, penAt] = [[], null, null];
    finishStroke(provinces);
  } else {
    if (!pen) penDown = { ...at, time: performance.now() };
    pen = at;
    drawTo(at);
  }
  redraw();
}

/** A tap, a click or Enter on a province: pick the army there, or send the picked one. */
function activate(id: string): void {
  focus = cursor = id;
  const own = armyIn(campaign, id).some((unit) => unit.side === player);
  if (chosenIds.size > 0 && !own) sendTo(id);
  else if (id === selected && (chosenIds.size > 0 || !own)) select(null);
  else select(id);
}

/** Sends the picked units to a province, also when an army of ours is there already. */
function sendTo(id: string): void {
  const units = chosen();
  if (units.length === 0 || campaign.winner) return;
  focus = cursor = id;
  const ways = waysNow();
  if (!ways?.length) {
    refresh();
    panel.announce(t('march.noWay', { region: placeName(id) }));
    return;
  }
  const clash = firstClash(campaign, world, units, ways);
  order({ type: 'move', unitIds: units.map((unit) => unit.id), to: id });
  play('order');
  play('march', { delay: 0.16 });
  panel.announce(t(!clash ? 'army.sent' : clash.province === id ? 'army.sentToAttack' : 'army.sentThrough', {
    units: countUnits(units.length), region: placeName(id), place: clash ? placeName(clash.province) : '',
  }));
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
  useFlagsOf((id) => campaign.politics[id]?.rule);
}

/** The campaign being played, or null before the first one and after the end. */
export function currentCampaign(): SavedCampaign | null {
  return player === null || campaign.winner || isGone() || world === tutorialWorld ? null : { player, campaign };
}

/** The countries that an order would bring the player into war with. */
function foesAfter(next: Order): string[] {
  const { events } = applyOrder(campaign, world, player!, next);
  return events.flatMap((event) => (event.type === 'war' && event.side === player ? [named(event.on)] : []));
}

/** War cannot be taken back, so the player first sees with whom it would be. */
async function declareWar(on: string): Promise<void> {
  if (player === null || campaign.winner !== null || campaign.hexBattle !== null) return;
  const from = opened;
  const foes = foesAfter({ type: 'declare', on });
  const answer = await ask(document.querySelector<HTMLDialogElement>('#campaign-question')!, {
    title: t('declare.title', { side: named(on) }),
    lines: [t('declare.text', { sides: new Intl.ListFormat('en-GB').format(foes) })],
    answers: [{ id: 'peace', text: t('declare.no') }, { id: 'war', text: t('declare.yes') }],
    dismiss: 'peace',
    grave: 'war',
  });
  if (answer !== 'war' || opened !== from) return;
  tell(order({ type: 'declare', on }));
  // The news should not wait until time runs again.
  refresh();
}

/** The wars of a faction come with it. */
async function joinFaction(faction: string): Promise<void> {
  if (player === null || campaign.winner !== null || campaign.hexBattle !== null || joinProblem(campaign, world, player, faction) !== null) return;
  const from = opened;
  const foes = foesAfter({ type: 'join', faction });
  if (foes.length > 0) {
    const answer = await ask(document.querySelector<HTMLDialogElement>('#campaign-question')!, {
      title: t('join.title', { faction: t(`faction.${faction}`) }),
      lines: [t('join.text', { sides: new Intl.ListFormat('en-GB').format(foes) })],
      answers: [{ id: 'out', text: t('join.no') }, { id: 'in', text: t('join.yes') }],
      dismiss: 'out',
      grave: 'in',
    });
    if (answer !== 'in' || opened !== from) return;
  }
  tell(order({ type: 'join', faction }));
  // The news should not wait until time runs again.
  refresh();
}

const canDecide = (): boolean => player !== null && campaign.winner === null && campaign.hexBattle === null;

/** Another government changes almost everything, so the player first sees what follows. */
async function reformTo(to: Ideology): Promise<void> {
  if (!canDecide() || reformProblem(campaign, world, player!, to) !== null) return;
  const from = opened;
  const { lines, isWar, follows } = changeOf(campaign, world, player!, to);
  const more = element('div', 'follows');
  const list = element('ul', 'terms');
  list.append(...follows.map((text) => flaggedLine('li', '', text, 14)));
  more.append(element('p', 'kicker', t(isWar ? 'reform.followsWar' : 'reform.follows')), list);
  const answer = await ask(document.querySelector<HTMLDialogElement>('#campaign-question')!, {
    title: t('reform.title', { ideology: ideologyName(to) }),
    lines,
    ...(follows.length > 0 ? { more } : {}),
    answers: [{ id: 'stay', text: t('reform.no') }, { id: 'change', text: t('reform.yes') }],
    dismiss: 'stay',
    grave: 'change',
  });
  if (answer !== 'change' || opened !== from) return;
  tell(order({ type: 'reform', to }));
  refresh();
}

/** The government fights the majority. */
async function resist(): Promise<void> {
  if (!canDecide() || resistProblem(campaign, world, player!)) return;
  const from = opened;
  const { days, output, loss } = world.rules.politics.civilWar;
  const answer = await ask(document.querySelector<HTMLDialogElement>('#campaign-question')!, {
    title: t('resist.title'),
    lines: [t('resist.text', {
      days: countDays(days), ideology: ideologyName(campaign.politics[player!]!.crisis!.to), output: lossOf(output), loss: Math.round(100 * loss),
    })],
    answers: [{ id: 'yield', text: t('resist.no') }, { id: 'fight', text: t('resist.yes') }],
    dismiss: 'yield',
    grave: 'fight',
  });
  if (answer !== 'fight' || opened !== from) return;
  tell(order({ type: 'resist' }));
  refresh();
}

async function backCoup(on: string): Promise<void> {
  if (!canDecide() || overthrowProblem(campaign, world, player!, on) !== null) return;
  const from = opened;
  const answer = await ask(document.querySelector<HTMLDialogElement>('#campaign-question')!, {
    title: t('backCoup.title', { side: named(on) }),
    lines: [t('backCoup.text', {
      from: ideologyName(ruleOf(campaign, on)), to: ideologyName(ruleOf(campaign, player!)), days: countDays(world.rules.politics.unrest.coup),
      price: goodsText(priceOf(world, on)),
    })],
    more: reasonList('coup', coupReasons(campaign, world, player!, on)),
    answers: [{ id: 'leave', text: t('backCoup.no') }, { id: 'back', text: t('backCoup.yes') }],
    dismiss: 'leave',
    grave: 'back',
  });
  if (answer !== 'back' || opened !== from) return;
  tell(order({ type: 'overthrow', on }));
  refresh();
}

/** Troops that are cut off fight on, or lay down their arms. */
async function decidePocket(province: string): Promise<void> {
  const pocket = player === null || campaign.winner !== null || campaign.hexBattle !== null ? null : pocketAt(campaign, player, province);
  if (!pocket) return;
  const from = opened;
  const inside = campaign.units.filter(({ id }) => pocket.unitIds.includes(id));
  const men = countMen(inside.reduce((sum, { hp }) => sum + hp, 0));
  const answer = await ask(document.querySelector<HTMLDialogElement>('#campaign-question')!, {
    title: t('pocket.question', { place: placeName(province) }),
    lines: [t('pocket.text', { units: countUnits(inside.length), men, side: named(captorAt(campaign, world, pocket.side, pocket.provinces) ?? '') })],
    more: reasonList('reason.pocket', hopeOf(campaign, world, pocket)),
    answers: [{ id: 'fight', text: t('pocket.fight') }, { id: 'yield', text: t('pocket.yield') }],
    dismiss: 'fight',
    grave: 'yield',
  });
  if (answer !== 'yield' || opened !== from) return;
  tell(order({ type: 'surrender', province }));
  refresh();
}

/** Another country has made an offer. The reasons are those that the computer would go by in the player's place. */
async function answerOffer(id: string): Promise<void> {
  const offer = campaign.offers.find((one) => one.id === id);
  if (!offer || player === null || campaign.winner !== null || campaign.hexBattle !== null) return;
  const from = opened;
  const { gains, costs } = termsOf(world, offer.deal, false, offer.from, regionsOf(campaign, world, player, offer.from, offer.deal));
  const answer = await ask(document.querySelector<HTMLDialogElement>('#campaign-question')!, {
    title: t('offer.title', { side: named(offer.from), deal: dealTitle(offer.deal) }),
    lines: [...gains, ...costs],
    more: reasonList('reason.offer', weigh(campaign, world, player, offer)),
    answers: [{ id: 'yes', text: t('offer.yes') }, { id: 'no', text: t('offer.no') }, { id: 'later', text: t('offer.later') }],
    dismiss: 'later',
  });
  if (answer === 'later' || opened !== from) return;
  tell(order({ type: 'answer', offer: id, yes: answer === 'yes' }));
  refresh();
}

/* ---------- Battles on the hex map ---------- */

/** Time stands still while the player fights a battle by hand. */
function fight(province: string): void {
  if (player === null || !canFight(campaign, world, player, province)) return;
  count('battle_fought', { campaign: world.scenario.id });
  clock.setPaused(true);
  order({ type: 'fight', province });
  prepareMatch();
  location.hash = 'battle';
}

function prepareMatch(): void {
  const { province, attacker, defender } = campaign.hexBattle!;
  const side = areFriends(campaign, player!, attacker) ? attacker : defender;
  select(null);
  save();
  openMatch({
    title: t('battle.title', { region: placeName(province) }),
    place: placeName(province),
    date: dateOf(campaign.tick, world),
    season: seasonOn(dayOf(world, campaign.tick), placeOn(shapes.origin, centerOf(province)), heightOf(provinceDef(world, province).terrain)),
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
      look(province);
      save();
    },
  });
}

/* ---------- News ---------- */

function tell(events: readonly CampaignEvent[]): void {
  // A decision is no slip among others: it opens by itself, and time stands still for it.
  const due = events.find((event) => event.type === 'decision' && event.side === player);
  if (due?.type === 'decision' && !screen.hidden && !document.querySelector('dialog[open]')) openDecisions(due.decision);
  // Another government flies another flag, everywhere and at once.
  if (events.some(({ type }) => type === 'regime')) {
    renewFlags();
    forgetFlags();
    refresh();
  }
  const news = newsroom?.follow(events, campaign) ?? [];
  if (news.length === 0) return;
  // Without the year, which the calendar shows.
  const day = shortDate(dayOf(world, campaign.tick)).replace(/ \d+$/, '');
  report = [...report, ...news.map((one) => ({ ...one, day }))].slice(-MOST_NEWS);
  // Whoever stops for battles needs to hear which one it is.
  const stops = pausesForBattles() && news.some(({ kind }) => kind === 'battle');
  const loud = news.filter(({ quiet, kind }) => !quiet || (stops && kind === 'battle'));
  if (loud.length > 0) {
    toasts.show(loud);
    panel.announce(plain(loud.map(({ text }) => text).join(' ')));
  }
  // Each sound waits a while before it comes again, however fast time runs.
  for (const { sound } of news) if (sound) play(sound);
  if (stops && !clock.paused) togglePause(true);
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
  if (frontProvinces(campaign, world, side).length > 0) order({ type: 'organize' });
  count('campaign_start', { campaign: id, side });
  location.hash = 'campaign';
  panel.announce(t('campaign.started', { date: dateOf(campaign.tick, world), side: t(`side.${side}`) }));
}

/**
 * Goes on with a campaign exactly where it was left, but paused, or in the battle that was being fought. One that does not
 * open throws a BadSaveError, and what was on the table before is there again.
 */
export async function loadCampaign(next: SavedCampaign): Promise<void> {
  await loadMap();
  const before = { player, campaign };
  onTrial = true;
  const show = (one: typeof before): void => {
    open(one);
    if (campaign.hexBattle) prepareMatch();
  };
  try {
    show(next);
  } catch (error) {
    console.warn('This campaign does not open.', error);
    show(before);
    throw new BadSaveError('The campaign does not open');
  } finally {
    onTrial = false;
  }
  save();
  location.hash = 'campaign';
  if (campaign.hexBattle) location.hash = 'battle';
}

/** Puts a campaign on the map in place of the one before. */
function open(next: Pick<SavedCampaign, 'campaign'> & { readonly player: string | null }): void {
  dropMatch();
  stopLessons();
  opened++;
  ({ campaign, player } = next);
  world = worldOf(campaign.scenarioId);
  useFlagsOf((id) => campaign.politics[id]?.rule);
  shapes = shapesOf(campaign.scenarioId);
  report = [];
  newsroom = player === null ? null : createNewsroom(world, player, campaign);
  toasts.clear();
  cockpitOf = null;
  followed.clear();
  lamps.reset();
  tray.reset();
  part = 0;
  mover.reset();
  focus = null;
  planned = null;
  const capital = world.scenario.capitals?.[player ?? ''];
  cursor = capital ?? campaign.units.find((unit) => unit.side === player)?.province ?? Object.keys(campaign.holders)[0]!;
  select(null);
  clock.setPaused(true);
  viewport.reset();
  // Without it, for example on a bad connection, battles are fought on made-up ground.
  loadBattlegrounds().catch(() => {});
}

/** Picks the player's next army that stands idle. */
function selectNext(): void {
  const idle = [...new Set(
    campaign.units.filter((unit) => unit.side === player && unit.path.length === 0 && unit.group === null).map((unit) => unit.province),
  )];
  const next = idle[(idle.indexOf(selected ?? '') + 1) % idle.length];
  if (next === undefined) return;
  pointer.forget();
  select(next);
  viewport.show(centerOf(next), RIM);
}

function selectNextGroup(): void {
  const own = campaign.groups.filter(({ side }) => side === player);
  const next = own[(own.findIndex(({ id }) => id === groupId) + 1) % own.length];
  if (next) pickGroup(next.id);
}

function centerOf(id: string): Point {
  return shapes.provinces.get(id)!.center;
}

/** What the map opens with: the middle of the player's armies that face the enemy. */
function middleOfInterest(): Point {
  const side = player ?? world.scenario.sides[0]!;
  const front = campaign.units.filter((unit) =>
    unit.side === side && neighborsOf(world, unit.province).some((id) => areEnemies(campaign, side, campaign.holders[id]!)));
  const capital = world.scenario.majors && world.scenario.capitals?.[side];
  // On the map of the world that could be anywhere, so only what is not too far from home counts.
  const home = capital ? centerOf(capital) : null;
  const points = front.map((unit) => centerOf(unit.province)).filter((at) => !home || near(at, home, CLOSE));
  if (points.length === 0 && home) return home;
  if (points.length === 0) return { x: shapes.width / 2, y: shapes.height / 2 };
  const sum = points.reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y }), { x: 0, y: 0 });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

/* ---------- Input ---------- */

/** A tap this close to a small island counts, in map units. */
const ISLAND = 30;

const near = (a: Point, b: Point, reach: number) => Math.abs(a.x - b.x) <= reach && Math.abs(a.y - b.y) <= reach;

/** The mark of a battle, or a counter on the map with all the armies that are gathered in it. */
function pieceUnder(at: Point): { battle: string } | { stand: Stand } | null {
  const point = viewport.toMap(at);
  // Only where a mark shows: a battle that has none yet would be a surprise.
  const battle = isFar(viewport.camera) ? null : battleAt({ state: campaign, stands: seenStands, shapes, balances: balances(), selected, player, camera: viewport.camera }, point);
  if (battle !== null) return { battle };
  const stand = counterAt(seenStands, point, viewport.camera, player);
  return stand ? { stand } : null;
}

function provinceUnder(at: Point): string | null {
  const piece = pieceUnder(at);
  if (piece && 'battle' in piece) return piece.battle;
  // The name of a city covers the dots of the others, but never hides the player's own units.
  if (piece && piece.stand.side === player) return piece.stand.province;
  return cityUnder(at) ?? piece?.stand.province ?? provinceOn(viewport.toMap(at));
}

/** From far away the names of the cities that decide the war are bigger than their provinces, so they count as well, where they are seen. */
const cityUnder = (at: Point): string | null => (isFar(viewport.camera) ? cityAt(shapes, viewport.camera, at) : null);

/** The province of a point of the map, whatever stands there. */
const provinceOn = (point: Point): string | null => provinceAtSpot(shapes, point, Math.max(ISLAND, 12 / viewport.camera.scale));

/** The army whose number or banner on the map is under the finger. */
function groupUnder(at: Point): string | null {
  const point = viewport.toMap(at);
  const found = campaign.groups.find((group) => {
    const spot = group.side === player && badgeSpot(campaign, shapes, group);
    if (!spot) return false;
    const [{ x, y }, room] = [beside(viewport.camera, point, spot), armyRoom(shapes, group, spot, viewport.camera.scale)];
    return Math.abs(x - spot.x) <= room.width / 2 && Math.abs(y - spot.y) <= room.height / 2;
  });
  return found?.id ?? null;
}

/** The player moves the map, so the card about an army makes way until the mouse rests again. */
function moveByHand(): void {
  mouse = null;
  looked = true;
  tip.hide();
}

function zoom(...how: Parameters<typeof viewport.zoom>): void {
  looked = true;
  viewport.zoom(...how);
}

function overview(): void {
  looked = true;
  viewport.overview(centerOf(cursor));
}

const pointer = listenToMap(canvas, {
  drawing: () => tool !== null,
  stroke,
  tap(at, _, more) {
    const group = groupUnder(at);
    if (more) {
      const piece = pieceUnder(at);
      const added = group !== null ? campaign.units.filter((unit) => unit.group === group)
        : piece && 'stand' in piece && piece.stand.side === player ? piece.stand.units : [];
      if (added.length > 0) {
        addUnits(added);
        return;
      }
    }
    if (group !== null) {
      play('pick');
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
      play('pick');
      const all = piece.stand.units.every(({ id }) => chosenIds.has(id));
      if (all) select(null);
      else choose(piece.stand.units);
      return;
    }
    const id = provinceUnder(at);
    if (id !== null) activate(id);
    else {
      focus = null;
      select(null);
    }
  },
  hold(at) {
    const id = provinceUnder(at);
    if (id === null) return;
    if (chosenIds.size > 0) sendTo(id);
    else activate(id);
  },
  hover(at) {
    mouse = at;
    updateTip();
    const id = at && provinceUnder(at);
    if (id === focus) return;
    focus = id;
    refresh();
  },
  pan(dx, dy, at) {
    moveByHand();
    viewport.pan(dx, dy, at);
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

/** The neighbor of a province in a direction. Where there is only sea, whatever comes next on the other side. */
function provinceToward(from: string, direction: Point): string {
  const start = centerOf(from);
  const { sea = [] } = provinceDef(world, from);
  const closest = (ids: Iterable<string>): string | null => {
    let best: { id: string | null; score: number } = { id: null, score: Infinity };
    for (const id of ids) {
      const { x, y } = seenFrom(shapes, start, centerOf(id));
      const [dx, dy] = [x - start.x, y - start.y];
      const ahead = dx * direction.x + dy * direction.y;
      const aside = Math.abs(dx * direction.y - dy * direction.x);
      if (ahead <= 0 || aside > ahead) continue;
      const score = ahead + 1.5 * aside;
      if (score < best.score) best = { id, score };
    }
    return best.id;
  };
  return closest(neighborsOf(world, from).filter((id) => !sea.includes(id))) ?? closest(shapes.provinces.keys()) ?? from;
}

canvas.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const arrow = ARROWS[event.key];
  if (arrow) {
    pointer.forget();
    focus = cursor = provinceToward(cursor, arrow);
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
  // On some keyboards one of these letters is on a key that steers. And a key that is held down is one press, not many.
  else if (isSteeringKey(event) || event.repeat) return;
  else if (event.key.toLowerCase() === 'o') overview();
  else if (event.key.toLowerCase() === 'n') selectNext();
  else if (event.key.toLowerCase() === 'g') selectNextGroup();
  else if (event.key.toLowerCase() === 'm') sendTo(cursor);
  else if (event.key.toLowerCase() === 'f') screen.querySelector<HTMLElement>('.focus-button')!.click();
  else if (event.key.toLowerCase() === 'p') openProduction();
  else if (event.key.toLowerCase() === 'r') openPolitics();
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
  // Also with the focus on the map, which has no other use for this key.
  else if (event.key.toLowerCase() === 'v' && !isSteeringKey(event) && !(target instanceof Element && target.closest('input, select, textarea'))) {
    setMode(nextMode(mode, event.shiftKey ? -1 : 1));
    play('lens');
  }
  else if (/^[1-9]$/.test(event.key) && Number(event.key) <= clock.speeds) clock.setSpeed(Number(event.key));
  else return;
  event.preventDefault();
});

/** The panel already puts the cursor's province and what an order there would do into words. */
function describeCursor(): string {
  const { terrain } = provinceDef(world, cursor);
  const where = t('cursor.region', {
    region: placeName(cursor),
    terrain: t(`terrain.${terrain}`),
    side: t(`side.${campaign.holders[cursor]}`),
  });
  const region = regionOf(world, cursor);
  const state = [...(region === cursor ? [] : [t('cursor.state', { state: placeName(region) })]), ...splitText(campaign, world, cursor)];
  const army = armyIn(campaign, cursor);
  const orders = [...screen.querySelectorAll('.details .order')].map((line) => line.textContent);
  const who = army.length > 0 ? [`${countUnits(army.length)}, ${totalHp(army)} HP`] : [];
  const lean = balances().get(cursor);
  const battle = lean === undefined ? [] : [t('cursor.battle', { percent: leanPercent(lean) })];
  return [where, ...state, ...who, ...battle, ...orders].map((line) => line!.replace(/\.$/, '')).join('. ');
}

screen.querySelector('[data-action=overview]')!.addEventListener('click', overview);
screen.querySelector('[data-action=zoom-in]')!.addEventListener('click', () => zoom(ZOOM_STEP));
screen.querySelector('[data-action=zoom-out]')!.addEventListener('click', () => zoom(1 / ZOOM_STEP));

void document.fonts.load('700 13px "Sofia Sans Condensed Variable"').then(redraw);
refresh();
