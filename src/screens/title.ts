import { loadMap, map } from '../../data/map';
import { BadSaveError, readSave, type SavedCampaign } from '../core/campaign/save';
import type { World } from '../core/campaign/types';
import { createCampaign, dayOf } from '../core/campaign/world';
import { countriesOf, countryList, dateOf, longDate, regionList, taskText } from '../render/campaignPanel';
import { useFlagsOf, whenFlagLoads } from '../render/flags';
import { whenBaked } from '../render/models/sprites';
import { element, part, sideButton } from '../render/parts';
import { productPicture } from '../render/pictures';
import { ask } from '../render/question';
import { createMapStage } from '../render/mapStage';
import { t } from '../text';
import { standsOf, type Stand } from '../render/stands';
import type { CampaignState } from '../core/campaign/types';
import { matchOpen } from './battle';
import { currentCampaign, loadCampaign, newCampaign, onTheTable, startTutorial } from './campaign';
import { inLessons } from './teacher';
import { download, saveUnreadable, savesWork, stored } from './saves';
import { shapesOf, worldOf, worlds } from './worlds';

const screen = document.querySelector<HTMLElement>('#title')!;
const canvas = part<HTMLCanvasElement>(screen, 'backdrop');
const go = part<HTMLButtonElement>(screen, 'continue');
const saveFile = part<HTMLButtonElement>(screen, 'save-file');
const picker = part<HTMLInputElement>(screen, 'file-picker');
const note = part(screen, 'note');
const question = part<HTMLDialogElement>(screen, 'question');

/** Says it under the name of the game. What was pressed can be far below that. */
function tell(text: string): void {
  note.textContent = text;
  if (text) note.scrollIntoView({ block: 'nearest' });
}

/** The campaign to go on with: the open one, or the one this browser has kept. */
let unfinished: SavedCampaign | null = null;
/** The campaign the player is looking at. */
let picked = worlds[0]!;

/* ---------- What the screen shows ---------- */

export function showTitle(): void {
  unfinished = currentCampaign() ?? stored();
  if (unfinished) pick(unfinished.campaign.scenarioId);
  go.hidden = unfinished === null;
  // The hex map is taken while a battle of the campaign is open.
  part(screen, 'to-practice').hidden = matchOpen();
  saveFile.hidden = unfinished === null;
  // Somebody without a campaign is probably new here.
  part(screen, 'tutorial').classList.toggle('main-button', unfinished === null);
  if (unfinished) {
    part(go, 'unfinished').textContent = t('title.continue', aboutUnfinished(unfinished));
  }
  tell(!savesWork() ? t('title.noStorage') : saveUnreadable() ? t(`title.${saveUnreadable()!}`) : '');
  askForMap();
  draw();
}

function aboutUnfinished({ player, campaign }: SavedCampaign) {
  const { scenarioId, tick } = campaign;
  return {
    campaign: t(`campaign.${scenarioId}`), side: t(`side.${player}`), date: dateOf(tick, worldOf(scenarioId)),
  };
}

/* ---------- Picking a campaign ---------- */

/** What is clipped to the cover of each dossier. */
const covers: Readonly<Record<string, readonly [line: string, nation: string]>> = {
  world1936: ['building', 'uk'], world1939: ['planes', 'germany'], world1941: ['planes', 'japan'],
  grandCampaign: ['tanks', 'uk'], barbarossa: ['tanks', 'ussr'], overlord: ['tanks', 'usa'],
};

const choices = worlds.map(({ scenario: { id } }) => {
  const label = element('label', 'campaign-choice');
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'campaign';
  input.value = id;
  input.dataset.action = 'pick-campaign';
  input.addEventListener('change', () => {
    pick(id);
    draw();
  });
  const [line, nation] = covers[id] ?? ['guns', 'uk'];
  const words = element('span', 'dossier-words');
  words.append(
    element('span', 'dossier-year', t(`campaign.${id}.year`)), ' ', element('strong', 'dossier-name', t(`campaign.${id}.name`)), ' ',
    element('span', 'dossier-line', t(`campaign.${id}.line`)),
  );
  const photo = element('span', 'photo');
  photo.append(productPicture(line, nation, 300));
  label.append(input, words, photo);
  return { id, label, input };
});
part(screen, 'campaigns').append(...choices.map(({ label }) => label));
pick(picked.scenario.id);

function pick(id: string): void {
  picked = worldOf(id);
  useFlagsOf(picked.scenario.startDate);
  for (const choice of choices) choice.input.checked = choice.id === id;
  const { sides, playable = sides, factions = {}, surprised, aid = [] } = picked.scenario;
  part(screen, 'briefing-title').textContent = t(`campaign.${id}`);
  part(screen, 'intro').textContent = t(`campaign.${id}.intro`);
  const { victory, deadline } = picked.scenario;
  if (victory) {
    part(screen, 'tasks').replaceChildren(...Object.entries(victory).map(([faction, goal]) =>
      element('li', '', t('campaign.goalOf.take', { side: t(`faction.${faction}`), goal: regionList(goal) }))));
  } else part(screen, 'tasks').replaceChildren(
    ...sides.map((side) => {
      const { free, occupied } = countriesOf(picked, side);
      const item = element('li', '', taskText('campaign.goalOf', picked, side));
      const countries = [
        ...(free.size > 0 ? [t('title.with', { countries: countryList(free) })] : []),
        ...(occupied.size > 0 ? [t('title.occupied', { countries: countryList(occupied) })] : []),
      ];
      if (countries.length > 0) item.append(element('span', 'countries', countries.join(' ')));
      return item;
    }),
  );
  const lines: string[] = [];
  for (const faction of new Set(Object.values(factions))) {
    const friends = sides.filter((side) => factions[side] === faction).map((side) => t(`side.${side}`));
    if (friends.length > 1) lines.push(t('campaign.partners', { sides: new Intl.ListFormat('en-GB').format(friends) }));
  }
  if (surprised) lines.push(t('campaign.surprised', { side: t(`side.${surprised.side}`), date: longDate(surprised.until) }));
  if (victory && deadline) lines.push(t('campaign.byDeadline', { date: longDate(deadline.date) }));
  if (aid[0] && !victory) lines.push(t('campaign.aid', { side: t(`side.${aid[0].side}`), date: longDate(aid[0].from) }));
  lines.push(t('campaign.choice'));
  part(screen, 'rules').textContent = lines.join(' ');
  part(screen, 'sides').replaceChildren(...playable.map((side) => {
    const button = sideButton(side, (chosen) => void start(chosen), noteOn(picked, side));
    button.dataset.tip = 'nation';
    return button;
  }));
  part(screen, 'sides').classList.toggle('few', playable.length <= 4);
}

/** Whom a country stands with at the start, or how it is governed. */
function noteOn({ scenario: { factions = {}, ideologies } }: World, side: string): string {
  const faction = factions[side];
  if (!ideologies) return '';
  const alone = t(`ideology.${ideologies[side] ?? 'neutral'}`);
  return faction ? t(`faction.${faction}`) : alone[0]!.toUpperCase() + alone.slice(1);
}

/* ---------- The map in the background: the campaign as it stands ---------- */

let asked = false;

/** Fetches the map once the title is on the screen. If it fails, that shows when someone wants to play. */
function askForMap(): void {
  if (asked) return;
  asked = true;
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => loadMap().then(draw, () => {}))));
}

let frame = 0;
/** The title may still show the map behind it when another screen is open, so nothing is drawn then. */
function draw(): void {
  if (map) frame ||= requestAnimationFrame(drawNow);
}
const stage = createMapStage(canvas, draw);
/** The state behind the title. It only changes with the campaign that is picked. */
let shown: { world: World; own: CampaignState | null; state: CampaignState; stands: readonly Stand[] } | null = null;

function drawNow(now: number): void {
  frame = 0;
  const { id } = picked.scenario;
  const shapes = shapesOf(id);
  const { clientWidth: width, clientHeight: height } = canvas;
  if (width === 0 || height === 0) return;
  const [wide, high] = [Math.round(width * devicePixelRatio), Math.round(height * devicePixelRatio)];
  if (canvas.width !== wide || canvas.height !== high) [canvas.width, canvas.height] = [wide, high];
  // Fills the space, however it is shaped.
  const scale = Math.max(width / shapes.width, height / shapes.height);
  const own = unfinished?.campaign.scenarioId === id ? unfinished.campaign : null;
  if (!shown || shown.world !== picked || shown.own !== own) {
    const state = own ?? createCampaign(picked);
    shown = { world: picked, own, state, stands: standsOf(state, picked, shapes) };
  }
  const more = stage.draw(
    {
      state: shown.state,
      world: picked,
      shapes,
      camera: { scale, x: (width - shapes.width * scale) / 2, y: (height - shapes.height * scale) / 2 },
      view: { width, height },
      stands: shown.stands,
      player: null, selected: null, chosen: new Set(), group: null, drawn: [], path: [], focus: null, hungry: new Set(), balances: new Map(),
    },
    now,
  );
  if (more) draw();
}

new ResizeObserver(draw).observe(canvas);
whenBaked(draw);
whenFlagLoads(draw);
void document.fonts.load('700 13px "Sofia Sans Condensed Variable"').then(draw);

/* ---------- What the player can do ---------- */

/** There is one place for a campaign, so an unfinished one is only replaced on purpose. */
async function mayReplace(): Promise<boolean> {
  if (!unfinished) return true;
  const answer = await ask(question, {
    title: t('replace.title'),
    lines: [t('replace.text', aboutUnfinished(unfinished))],
    answers: [
      { id: 'keep', text: t('replace.keep') },
      { id: 'replace', text: t('replace.replace') },
    ],
    dismiss: 'keep',
  });
  return answer === 'replace';
}

/** The first campaign waits for the map, which may not arrive. */
async function opened(campaign: Promise<void>): Promise<void> {
  try {
    await campaign;
  } catch (error) {
    tell(t('title.noMap'));
    throw error;
  }
}

async function start(side: string): Promise<void> {
  const { id } = picked.scenario;
  if (await mayReplace()) await opened(newCampaign(id, side));
}

go.addEventListener('click', () => {
  if (currentCampaign()) location.hash = currentCampaign()!.campaign.hexBattle ? 'battle' : 'campaign';
  else if (unfinished) void opened(loadCampaign(unfinished));
});

part(screen, 'tutorial').addEventListener('click', async () => {
  // Whoever only had a look at the start screen goes on with the lesson they were in.
  if (inLessons() && onTheTable()) location.hash = matchOpen() ? 'battle' : 'campaign';
  // The campaign is safe in the browser, unless the browser keeps nothing.
  else if (savesWork() || (await mayReplace())) await opened(startTutorial());
});

saveFile.addEventListener('click', () => {
  if (!unfinished) return;
  const { scenarioId, tick } = unfinished.campaign;
  download(unfinished, `eastern-front-${dayOf(worldOf(scenarioId), tick)}.json`);
  tell(t('title.saved'));
});

part(screen, 'load-file').addEventListener('click', () => picker.click());
picker.addEventListener('change', () => void openFile());

async function openFile(): Promise<void> {
  const [file] = picker.files ?? [];
  // So that picking the same file again counts as a change.
  picker.value = '';
  if (!file) return;
  let save: SavedCampaign;
  try {
    save = readSave(await file.text(), worlds);
  } catch (error) {
    if (!(error instanceof BadSaveError || error instanceof DOMException)) throw error;
    tell(t(error instanceof BadSaveError && error.outdated ? 'title.oldFile' : 'title.badFile', { file: file.name }));
    return;
  }
  if (save.campaign.winner) tell(t('title.finishedFile', { file: file.name }));
  else if (await mayReplace()) await opened(loadCampaign(save));
}
