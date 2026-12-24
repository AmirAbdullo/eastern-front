import * as geography from '../../data/campaigns/geography';
import { BadSaveError, readSave, type SavedCampaign } from '../core/campaign/save';
import { createCampaign } from '../core/campaign/world';
import { dateOf, regionName } from '../render/campaignPanel';
import { part, sideButton } from '../render/parts';
import { ask } from '../render/question';
import { buildShapes } from '../render/regionShapes';
import { drawWorld } from '../render/worldView';
import { t } from '../text';
import { matchOpen } from './battle';
import { currentCampaign, loadCampaign, newCampaign } from './campaign';
import { download, saveUnreadable, savesWork, stored, world } from './saves';

const screen = document.querySelector<HTMLElement>('#title')!;
const canvas = part<HTMLCanvasElement>(screen, 'backdrop');
const go = part<HTMLButtonElement>(screen, 'continue');
const saveFile = part<HTMLButtonElement>(screen, 'save-file');
const picker = part<HTMLInputElement>(screen, 'file-picker');
const note = part(screen, 'note');
const question = part<HTMLDialogElement>(screen, 'question');
const { scenario } = world;

/** The campaign to go on with: the open one, or the one this browser has kept. */
let unfinished: SavedCampaign | null = null;

/* ---------- What the screen shows ---------- */

export function showTitle(): void {
  unfinished = currentCampaign() ?? stored();
  go.hidden = unfinished === null;
  // The hex map is taken while a battle of the campaign is open.
  part(screen, 'to-practice').hidden = matchOpen();
  saveFile.hidden = unfinished === null;
  if (unfinished) {
    go.textContent = t('title.continue', {
      side: t(`side.${unfinished.player}`), date: dateOf(unfinished.campaign, world),
    });
  }
  note.textContent = !savesWork() ? t('title.noStorage') : saveUnreadable() ? t('title.unreadable') : '';
  draw();
}

const intro = [
  t('title.intro'),
  ...scenario.sides.map((side) =>
    t('campaign.goalPair', { side: t(`side.${side}`), goal: regionName(scenario.goals[side]!) })),
  t('campaign.choice', { first: t(`side.${scenario.sides[0]}`) }),
];
if (scenario.surprised) {
  intro.push(t('campaign.surprised', { side: t(`side.${scenario.surprised.side}`) }));
}
part(screen, 'intro').textContent = intro.join(' ');
part(screen, 'sides').replaceChildren(...scenario.sides.map((side) => sideButton(side, (id) => void start(id))));

/* ---------- The map in the background: the campaign as it stands ---------- */

const shapes = buildShapes(geography);
const opening = createCampaign(world);

function draw(): void {
  const { clientWidth: width, clientHeight: height } = canvas;
  if (width === 0 || height === 0) return;
  canvas.width = Math.round(width * devicePixelRatio);
  canvas.height = Math.round(height * devicePixelRatio);
  // Fills the space, however it is shaped.
  const scale = Math.max(width / shapes.width, height / shapes.height);
  drawWorld(
    canvas.getContext('2d')!,
    {
      state: unfinished?.campaign ?? opening,
      world,
      shapes,
      camera: { scale, x: (width - shapes.width * scale) / 2, y: (height - shapes.height * scale) / 2 },
      view: { width, height },
      selected: null, reach: null, path: [], focus: null, targets: [],
      spent: new Set(), hungry: new Set(), sliding: null, floats: [],
    },
    canvas.width / width,
  );
}

new ResizeObserver(draw).observe(canvas);
void document.fonts.load('700 13px "Sofia Sans Condensed Variable"').then(draw);

/* ---------- What the player can do ---------- */

/** There is one place for a campaign, so an unfinished one is only replaced on purpose. */
async function mayReplace(): Promise<boolean> {
  if (!unfinished) return true;
  const answer = await ask(question, {
    title: t('replace.title'),
    lines: [t('replace.text', {
      side: t(`side.${unfinished.player}`), date: dateOf(unfinished.campaign, world),
    })],
    answers: [
      { id: 'keep', text: t('replace.keep') },
      { id: 'replace', text: t('replace.replace') },
    ],
    dismiss: 'keep',
  });
  return answer === 'replace';
}

async function start(side: string): Promise<void> {
  if (await mayReplace()) newCampaign(side);
}

go.addEventListener('click', () => {
  if (currentCampaign()) location.hash = currentCampaign()!.campaign.battle ? 'battle' : 'campaign';
  else if (unfinished) loadCampaign(unfinished);
});

saveFile.addEventListener('click', () => {
  if (!unfinished) return;
  const date = new Date(`${scenario.startDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + (unfinished.campaign.turn - 1) * scenario.daysPerTurn);
  download(unfinished, `eastern-front-${date.toISOString().slice(0, 10)}.json`);
  note.textContent = t('title.saved');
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
    save = readSave(await file.text(), world);
  } catch (error) {
    if (!(error instanceof BadSaveError || error instanceof DOMException)) throw error;
    note.textContent = t('title.badFile', { file: file.name });
    return;
  }
  if (save.campaign.winner) note.textContent = t('title.finishedFile', { file: file.name });
  else if (await mayReplace()) loadCampaign(save);
}
