import { barbarossa } from '../../data/campaigns/barbarossa';
import { campaignRules } from '../../data/campaigns/campaignRules';
import { BadSaveError, readSave, writeSave, type SavedCampaign } from '../core/campaign/save';
import type { World } from '../core/campaign/types';

export const world: World = { scenario: barbarossa, rules: campaignRules };

const KEY = 'eastern-front.campaign';

/** Whether the browser agreed to keep the last thing it was given: storage can be blocked or full. */
let working = canStore();
export const savesWork = (): boolean => working;

/** Tried at the start, so the player hears about it before they have something to lose. */
function canStore(): boolean {
  try {
    localStorage.setItem(`${KEY}.test`, '1');
    localStorage.removeItem(`${KEY}.test`);
    return true;
  } catch {
    return false;
  }
}

/** True when the browser has a campaign that this version of the game cannot use. */
let unreadable = false;
export const saveUnreadable = (): boolean => unreadable;

/** Keeps the campaign in this browser. Without one, it forgets the last. */
export function store(save: SavedCampaign | null): void {
  try {
    if (save) localStorage.setItem(KEY, writeSave(save));
    else localStorage.removeItem(KEY);
    working = true;
    unreadable = false;
  } catch {
    working = false;
  }
}

/** The campaign this browser has kept, or null when there is none that can be used. */
export function stored(): SavedCampaign | null {
  try {
    const text = localStorage.getItem(KEY);
    return text === null ? null : readSave(text, world);
  } catch (error) {
    unreadable = error instanceof BadSaveError;
    return null;
  }
}

/** Hands the campaign to the player as a file. */
export function download(save: SavedCampaign, name: string): void {
  const url = URL.createObjectURL(new Blob([writeSave(save)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
