import { BadSaveError, readSave, writeSave, type SavedCampaign } from '../core/campaign/save';
import { storage } from '../storage';
import { worlds } from './worlds';

const KEY = 'eastern-front.campaign';

/** Whether the browser, or the computer in the desktop app, agreed to keep the last thing it was given: storage can be blocked or full. */
let working = canStore();
export const savesWork = (): boolean => working;

/** Tried at the start, so the player hears about it before they have something to lose. */
function canStore(): boolean {
  try {
    storage.setItem(`${KEY}-test`, '1');
    storage.removeItem(`${KEY}-test`);
    return true;
  } catch {
    return false;
  }
}

/** Why this version of the game cannot use the campaign that the browser has: it is damaged, or from before the map was redrawn. */
let unreadable: 'damaged' | 'outdated' | null = null;
export const saveUnreadable = (): typeof unreadable => unreadable;

/** Keeps the campaign in this browser or on this computer. Without one, it forgets the last. */
export function store(save: SavedCampaign | null): void {
  try {
    if (save) storage.setItem(KEY, writeSave(save));
    else storage.removeItem(KEY);
    working = true;
    unreadable = null;
  } catch {
    working = false;
  }
}

/** The campaign this browser has kept, or null when there is none that can be used. */
export function stored(): SavedCampaign | null {
  try {
    const text = storage.getItem(KEY);
    return text === null ? null : readSave(text, worlds);
  } catch (error) {
    unreadable = error instanceof BadSaveError ? (error.outdated ? 'outdated' : 'damaged') : null;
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
