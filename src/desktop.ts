/** What the desktop app (desktop/preload.cjs) offers the game. Every call answers at once, and throws when it fails. */
export interface Desktop {
  /** One JSON file for each name, in the folder for user data. */
  readonly saves: {
    read(name: string): string | null;
    write(name: string, text: string): void;
    remove(name: string): void;
  };
  /** Short texts, all in one file. Null forgets one. */
  readonly preferences: {
    read(key: string): string | null;
    write(key: string, value: string | null): void;
  };
  isFullscreen(): boolean;
  /** Returns whether the window goes to full screen now. */
  toggleFullscreen(): boolean;
  /** Calls back whenever that changes, also with F11. */
  onFullscreen(listener: (on: boolean) => void): void;
  /** Closes the game. The page is told as when a tab closes, so the campaign is saved. */
  quit(): void;
}

/** The desktop app around the game, or null in a browser. */
export const desktop: Desktop | null = (globalThis as { desktop?: Desktop }).desktop ?? null;

/**
 * Shows what belongs here: `data-only="desktop"` marks what only makes sense in the app, and
 * `data-only="browser"` what only does on the website.
 */
export function settleIn(): void {
  for (const node of document.querySelectorAll<HTMLElement>('[data-only]')) {
    node.hidden = (node.dataset.only === 'desktop') !== (desktop !== null);
  }
  for (const button of document.querySelectorAll('[data-action=quit]')) {
    button.addEventListener('click', () => desktop?.quit());
  }
}
