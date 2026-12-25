import type { SavedCampaign } from '../core/campaign/save';

/*
 * The campaign and the battle are most of the game, so they load after the start screen has shown. What the start screen
 * and the menu want from them goes through here. Until they are there, nothing can be under way.
 */

interface Game {
  readonly campaign: typeof import('./campaign');
  readonly battle: typeof import('./battle');
}

let game: Game | null = null;
let loading: Promise<Game> | null = null;

export function loadGame(): Promise<Game> {
  loading ??= Promise.all([import('./campaign'), import('./battle')]).then(
    ([campaign, battle]) => (game = { campaign, battle }),
    (error: unknown) => {
      // Without internet for a moment. The next click tries again.
      loading = null;
      throw error;
    },
  );
  return loading;
}

/** The two screens, if they have loaded. */
export const loadedGame = (): Game | null => game;

export const currentCampaign = (): SavedCampaign | null => game?.campaign.currentCampaign() ?? null;
export const onTheTable = (): boolean => game?.campaign.onTheTable() ?? false;
export const matchOpen = (): boolean => game?.battle.matchOpen() ?? false;

export const newCampaign = async (id: string, side: string): Promise<void> => (await loadGame()).campaign.newCampaign(id, side);
export const loadCampaign = async (save: SavedCampaign): Promise<void> => (await loadGame()).campaign.loadCampaign(save);
export const startTutorial = async (): Promise<void> => (await loadGame()).campaign.startTutorial();
