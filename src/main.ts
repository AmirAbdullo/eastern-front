import '@fontsource-variable/league-gothic/wdth.css';
import '@fontsource-variable/sofia-sans-condensed/wght.css';
import '@fontsource/libre-caslon-text/latin-400.css';
import '@fontsource/libre-caslon-text/latin-400-italic.css';
import '@fontsource/libre-caslon-text/latin-ext-400.css';
import '@fontsource/libre-caslon-text/latin-ext-400-italic.css';
// Right away: Chrome makes its offer to install once, often before the screens have loaded.
import './pwa';
import './styles/index.css';
import { settleIn } from './desktop';
import { placeIcons } from './render/icons';
import { listenForTips } from './render/tooltip';
import { t } from './text';

for (const node of document.querySelectorAll<HTMLElement>('[data-text]')) {
  node.textContent = t(node.dataset.text!);
}
for (const node of document.querySelectorAll<HTMLElement>('[data-label]')) {
  node.setAttribute('aria-label', t(node.dataset.label!));
}
placeIcons(document);
listenForTips();

settleIn();

// After the texts are in place, because the screens fill in the rest right away.
// All at once: one after the other, each would cost a slow phone a round trip.
const [
  { loadCampaign, loadedGame, loadGame, matchOpen, onTheTable }, { stored }, { countScreen }, { showStatistics }, { showPlace }, { showTitle, tell, whyNot }, { setScene },
] = await Promise.all([
  import('./screens/game'), import('./screens/saves'), import('./analytics'), import('./screens/about'), import('./screens/menu'),
  import('./screens/title'), import('./sound'),
]);

/** When the rest of the game is fetched, in milliseconds */
const REST_AFTER = 1500;

/* ---------- The address says which screen is open ---------- */

/** Address to screen. The hex map serves both the battles of the campaign and the practice battle. */
const SCREENS: Readonly<Record<string, string>> = {
  title: 'title', about: 'about', campaign: 'campaign', battle: 'battle', practice: 'battle',
};
const screens = [...document.querySelectorAll<HTMLElement>('.screen')];

/** Where an address really leads: there is no map without a campaign, and no battle without a match. */
function destination(): string {
  const wanted = location.hash.slice(1);
  if (!Object.hasOwn(SCREENS, wanted)) return 'title';
  if (wanted === 'practice') return matchOpen() ? 'battle' : 'practice';
  if (wanted === 'title' || wanted === 'about') return wanted;
  if (!onTheTable()) return wanted === 'campaign' && campaignShown() ? 'campaign' : 'title';
  return wanted === 'battle' && !matchOpen() ? 'campaign' : wanted;
}

/** A campaign that has just been won or lost stays open, so its result can be seen. */
function campaignShown(): boolean {
  return !document.querySelector<HTMLElement>('#campaign .banner')!.hidden;
}

function route(): void {
  const address = destination();
  if (location.hash !== `#${address}`) history.replaceState(null, '', `#${address}`);
  for (const screen of screens) screen.hidden = screen.id !== SCREENS[address];
  if (address === 'title') showTitle();
  const game = loadedGame();
  if (address === 'campaign' || address === 'battle') game?.campaign.showCampaign();
  if (SCREENS[address] === 'battle') game?.battle.hearBattle();
  else if (address === 'campaign') game?.campaign.hearCampaign();
  else setScene('title');
  showStatistics();
  showPlace(address);
  countScreen(address);
}

/** Waits for the campaign and the battle, if the address asks for one of them. */
async function needed(): Promise<void> {
  if (loadedGame() || !['#campaign', '#battle', '#practice'].includes(location.hash)) return;
  // Without internet the start screen is all there is.
  await loadGame().catch(() => history.replaceState(null, '', '#title'));
}

function focusScreen(): void {
  screens.find((screen) => !screen.hidden)!.querySelector<HTMLElement>('.map, .title-box, .about-box')!.focus();
}

// Reloading the page in the middle of a campaign goes right on with it.
const kept = ['#campaign', '#battle'].includes(location.hash) ? stored() : null;
/** Why that did not work, for the title to say. */
let problem = '';
if (kept) {
  await loadCampaign(kept).catch((error: unknown) => {
    problem = whyNot(error);
    history.replaceState(null, '', '#title');
  });
}
await needed();
route();
if (problem) tell(problem);
addEventListener('hashchange', async () => {
  await needed();
  route();
  focusScreen();
});
/** The other screens come once this one had time to show. They are there sooner if somebody clicks, see title.ts. */
setTimeout(() => void loadGame().catch(() => {}), REST_AFTER);
document.querySelector('.skip')!.addEventListener('click', (event) => {
  event.preventDefault();
  focusScreen();
});
