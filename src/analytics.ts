import settings from '../data/settings.json';
import { desktop } from './desktop';
import { storage } from './storage';

/** What gets counted besides screens. Never names, files or anything the player types. */
type GameEvent =
  | ['campaign_start', { campaign: string; side: string }]
  | ['campaign_end', { campaign: string; side: string; won: boolean; days: number }]
  | ['battle_fought', { campaign: string }]
  | ['practice_start', { side: string }]
  | ['tutorial_start', Record<string, never>]
  | ['tutorial_end', { finished: boolean }]
  | ['app_install', Record<string, never>];

declare global {
  interface Window { dataLayer?: unknown[] }
}

const KEY = 'eastern-front.statistics';
const id = settings.analyticsId;

/** Switched on in data/settings.json, with a real ID, and never while developing or in the desktop app. */
export const canCount: boolean =
  import.meta.env.PROD && desktop === null && settings.enableAnalytics && /^G-[A-Z0-9]+$/.test(id);

let choice: boolean | null = readChoice();
let loaded = false;
let shown = '';

function readChoice(): boolean | null {
  try {
    const kept = storage.getItem(KEY);
    return kept === null ? null : kept === 'yes';
  } catch {
    return null;
  }
}

/** What the player said about statistics, or null while they have not. Nothing loads before a yes. */
export const countingAllowed = (): boolean | null => choice;

export function allowCounting(allowed: boolean): void {
  choice = allowed;
  try {
    storage.setItem(KEY, allowed ? 'yes' : 'no');
  } catch {
    // Then the choice holds until the page closes.
  }
  // Google's own switch, for when its script is already here.
  Object.assign(window, { [`ga-disable-${id}`]: !allowed });
  if (allowed) sendScreen();
  else forget();
}

function forget(): void {
  for (const cookie of document.cookie.split('; ')) {
    const [name = ''] = cookie.split('=');
    if (name.startsWith('_ga')) document.cookie = `${name}=; Max-Age=0; Path=/`;
  }
}

/** Google's script reads the arguments object itself, so an array would not do. */
function gtag(..._: unknown[]): void {
  (window.dataLayer ??= []).push(arguments);
}

function send(name: string, details: object): void {
  if (!canCount || choice !== true) return;
  if (!loaded) {
    loaded = true;
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
    document.head.append(script);
    gtag('js', new Date());
    // The cookie stays with this very address, where forget() can remove it.
    gtag('config', id, { send_page_view: false, cookie_domain: 'none', allow_google_signals: false });
  }
  gtag('event', name, details);
}

export function countScreen(address: string): void {
  if (address === shown) return;
  shown = address;
  sendScreen();
}

/** The part after # never reaches Google by itself, so each screen is sent as a page of its own. */
function sendScreen(): void {
  if (shown === '') return;
  send('page_view', { page_title: shown, page_location: new URL(shown, location.origin).href });
}

export function count(...[name, details]: GameEvent): void {
  send(name, details);
}
