// Saves of a late war for the scripts beside this one, on the map of the Eastern Front (`east`) and on that of the whole world
// (`world`). Run by itself, it makes both anew: node scripts/look/save.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const from = (path) => fileURLToPath(new URL(path, import.meta.url));
/** Not in the repository. Everybody who compares pictures needs the same one, so keep it until all of them are made. */
const KEPT = from('../../node_modules/.cache/look/');
const source = async () => (await runnerImport(from('./late.ts'))).module;

async function make(war) {
  console.log(`Playing half a year of war (${war}), once...`);
  mkdirSync(KEPT, { recursive: true });
  const module = await source();
  writeFileSync(`${KEPT}${war}.json`, war === 'battle' ? module.midBattle() : war === 'pocket' ? module.withPocket() : war === 'decision' ? module.withDecision() : war === 'retreat' ? module.withRetreat() : war === 'peace' ? module.atPeace() : war === 'germany' ? module.atPeace('germany') : module.lateWar(war));
}

/** A save as text: the late war in the `east` or in the `world`, a `battle` on the hex map, a `pocket`, a `decision`, a `retreat`, the `peace` of 1936 for the USSR or for `germany`, or one from a file. */
export async function readSave(war) {
  if (!['east', 'world', 'battle', 'pocket', 'decision', 'retreat', 'peace', 'germany'].includes(war)) return readFileSync(war, 'utf8');
  if (!existsSync(`${KEPT}${war}.json`)) await make(war);
  return readFileSync(`${KEPT}${war}.json`, 'utf8');
}

const DAY = 86_400_000;

/**
 * The same armies on another day, as `month-day` of the year that the save is in, or `year-month-day`, at ten in the morning
 * or shortly before. Only good for looking at it.
 */
export async function onDay(save, date) {
  const all = JSON.parse(save);
  const { startDate, hoursPerTick } = (await source()).clockOf(all.campaign.scenarioId);
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const year = new Date(start + (all.campaign.tick * hoursPerTick * DAY) / 24).getUTCFullYear();
  const [day, ...earlier] = date.split('-').toReversed();
  const wanted = Date.parse(`${earlier[1] ?? year}-${earlier[0]}-${day}T10:00:00Z`);
  // Before the campaign began there is only the same day a year later.
  const at = new Date(wanted);
  while (at.getTime() < start) at.setUTCFullYear(at.getUTCFullYear() + 1);
  all.campaign.tick = Math.floor(((at.getTime() - start) / DAY) * (24 / hoursPerTick));
  return JSON.stringify(all);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) for (const war of ['east', 'world', 'battle']) await make(war);
