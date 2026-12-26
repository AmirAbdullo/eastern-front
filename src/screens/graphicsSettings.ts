import {
  found, foundCard, graphics, inUse, isEased, isLowered, picked, plainName, setPart, setPreset, setSharpness, sharpness, whenGraphicsChange, type Preset, type Quality,
} from '../render/graphics';
import { part, showSwitch } from '../render/parts';
import { t } from '../text';

/* The part of the settings about the graphics. It loads when the settings open for the first time, see settings.ts. */

const section = part(document.querySelector<HTMLElement>('#settings')!, 'graphics-settings');
const cardFound = part(section, 'card-found');
const withCard = part(section, 'with-card');
const about = section.querySelector<HTMLElement>('.preset-about p')!;
const undo = part<HTMLButtonElement>(section, 'undo-graphics');
const presets = [...section.querySelectorAll<HTMLInputElement>('[data-action=set-preset]')];
const limits = [...section.querySelectorAll<HTMLInputElement>('[data-action=set-fps]')];
const levers = [...section.querySelectorAll<HTMLButtonElement>('[data-action=set-graphics]')];
const slider = section.querySelector<HTMLInputElement>('[data-action=set-sharpness]')!;

type Lever = 'shadows' | 'water' | 'clouds' | 'post';
const partOf = (node: HTMLElement) => node.dataset.part as Lever;

/** Whether the map can use the graphics card here. The map knows as well, but only once it has loaded. */
let works = true;

/** Asks for the card in the same way as gl/worldMap.ts. */
function lookForCard(): void {
  if (found().card !== '') return;
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  works = gl !== null;
  if (!gl) return;
  const more = gl.getExtension('WEBGL_debug_renderer_info');
  foundCard(String(gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ''), screen.width * screen.height * devicePixelRatio ** 2);
  // A page can only have a few of these.
  gl.getExtension('WEBGL_lose_context')?.loseContext();
}

const windowPixels = (): number => innerWidth * innerHeight * devicePixelRatio ** 2;
const nameOf = (preset: 'auto' | Preset): string => t(`graphics.preset.${preset}`);

function showLevel(): void {
  slider.style.setProperty('--share', String((Number(slider.value) - Number(slider.min)) / (Number(slider.max) - Number(slider.min))));
  slider.setAttribute('aria-valuetext', t('settings.percent', { percent: slider.value }));
  slider.closest('label')!.querySelector('output')!.textContent = slider.value;
}

function show(): void {
  const now = graphics();
  const { preset, own } = picked();
  const name = plainName(found().card);
  cardFound.textContent = !works ? t('graphics.none') : name ? t('graphics.card', { card: name }) : t('graphics.noName');
  withCard.hidden = !works;
  for (const input of presets) input.checked = input.value === preset;
  for (const input of limits) input.checked = Number(input.value) === now.fps;
  for (const lever of levers) showSwitch(lever, now[partOf(lever)]);
  slider.value = String(Math.round(sharpness(windowPixels()) * 100));
  showLevel();
  // The limit of frames has nothing to do with the preset, so there is nothing to undo about it.
  const changed = Object.keys(own).some((key) => key !== 'fps');
  const text = [
    isLowered() ? t('graphics.lowered', { preset: nameOf(inUse()) }) : isEased() ? t('graphics.eased', { preset: nameOf(inUse()) }) : t(`graphics.about.${preset}`, { preset: nameOf(found().preset) }),
    ...(changed ? [t('graphics.changed')] : []),
  ].join(' ');
  // The same words again would be read out again.
  if (about.textContent !== text) about.textContent = text;
  undo.hidden = !changed;
}

for (const input of presets) input.addEventListener('change', () => setPreset(input.value as 'auto' | Preset));
for (const input of limits) input.addEventListener('change', () => setPart('fps', Number(input.value) as Quality['fps']));
for (const lever of levers) {
  lever.addEventListener('click', () => {
    setPart(partOf(lever), !graphics()[partOf(lever)]);
    show();
  });
}
// The number follows the knob, but the map waits until it is let go: every size needs new pictures.
slider.addEventListener('input', showLevel);
slider.addEventListener('change', () => setSharpness(Number(slider.value) / 100));
undo.addEventListener('click', () => {
  setPreset(picked().preset);
  show();
  // The button is gone now, and the focus would go with it.
  presets.find(({ checked }) => checked)!.focus();
});
// Only after a change: at the click that leads to it, the browser has not made up its mind about the others in the row.
section.addEventListener('change', show);
// The map found the card meanwhile, or lost it.
whenGraphicsChange(show);

/** Shows how everything is set now. */
export function showGraphics(): void {
  lookForCard();
  show();
  section.hidden = false;
}
