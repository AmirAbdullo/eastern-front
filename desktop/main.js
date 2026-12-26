import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, protocol, screen, session, shell } from 'electron';
import { fileFor, isGame, mayOpenOutside, ORIGIN, SCHEME, typeOf } from './lib/address.js';
import { preferencesIn, savesIn, writeSafely } from './lib/files.js';
import { fit, fullscreenIn, readPlace } from './lib/place.js';

/** The game itself: packed next to this file, or in the folder above while working on it. */
const HOME = app.isPackaged ? app.getAppPath() : join(app.getAppPath(), '..');
const GAME = join(HOME, 'deploy');
/** The night outside the lamp. The window has this color until the game has drawn itself. */
const DARK = '#0f1211';

/** @type {BrowserWindow | null} */
let window = null;
/** Where the window goes when full screen ends. While it lasts, Windows no longer knows. */
let below = readPlace(null);

// A standard address with a secure origin gives the game workers, fetch and storage, as on the website.
protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);
// A dark title bar and dark dialogs, whatever the computer is set to.
nativeTheme.themeSource = 'dark';
app.setAppUserModelId('com.amirabdullo.easternfront');
// The game decides when sound may start. It has no reason to wait for a click here.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// A laptop with two graphics cards would otherwise draw the map with the one that saves power. The underscores are right: that is
// how the documentation of Electron 45 writes it. The engine also has a switch with hyphens, which is another one.
app.commandLine.appendSwitch('force_high_performance_gpu');
// After two crashes of the graphics card, the engine would refuse it to the page for two minutes. That is meant for websites
// that crash it on purpose, and here there is only the game. It has to be said before the app is ready.
app.disableDomainBlockingFor3DAPIs();
// What the browser engine keeps goes one folder down, so that the saves are easy to find.
app.setPath('sessionData', join(app.getPath('userData'), 'engine'));

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('web-contents-created', (_, contents) => guard(contents));
  void app.whenReady().then(start);
} else {
  // The saves have one owner. The running game comes to the front instead.
  app.quit();
}

function start() {
  if (!existsSync(join(GAME, 'index.html'))) {
    dialog.showErrorBox(app.getName(), `There is no built game in ${GAME}. Run "npm run build" in the project folder first.`);
    app.exit(1);
    return;
  }
  serveGame();
  answerGame();
  setMenu();
  open();
}

/* ---------- The files of the game ---------- */

function serveGame() {
  // The same rules as on the website, from the same file.
  const { hosting } = JSON.parse(readFileSync(join(HOME, 'firebase.json'), 'utf8'));
  /** @type {{ key: string, value: string }[]} */
  const rules = hosting[0].headers.find((/** @type {{ source: string }} */ { source }) => source === '**').headers;
  const headers = rules.map(({ key, value }) => /** @type {[string, string]} */ ([key, value]));

  protocol.handle(SCHEME, async ({ method, url }) => {
    const file = method === 'GET' ? fileFor(url, GAME) : null;
    if (file === null) return new Response(null, { status: 404 });
    try {
      return new Response(await readFile(file), { headers: [...headers, ['Content-Type', /** @type {string} */ (typeOf(file))]] });
    } catch {
      return new Response(null, { status: 404 });
    }
  });

  const { defaultSession } = session;
  // Nothing in the game comes from the internet, so nothing gets there, whatever the page asks for.
  defaultSession.webRequest.onBeforeRequest(({ url }, answer) => {
    answer({ cancel: !(isGame(url) || url.startsWith(`blob:${ORIGIN}/`) || url.startsWith('data:') || url.startsWith('devtools:')) });
  });
  defaultSession.setPermissionRequestHandler((_, __, answer) => answer(false));
  defaultSession.setPermissionCheckHandler(() => false);
  defaultSession.setDevicePermissionHandler(() => false);
  // "Save to a file" is the only download. Windows asks where to.
  defaultSession.on('will-download', (event, item) => {
    if (!item.getURL().startsWith(`blob:${ORIGIN}/`) || !/^[\w.-]+\.json$/.test(item.getFilename())) {
      event.preventDefault();
      return;
    }
    item.setSaveDialogOptions({
      title: app.getName(),
      defaultPath: join(app.getPath('documents'), item.getFilename()),
      filters: [{ name: app.getName(), extensions: ['json'] }],
    });
  });
}

/**
 * No page leaves the game, and no page opens another.
 * @param {Electron.WebContents} contents
 */
function guard(contents) {
  contents.on('will-navigate', (event) => {
    if (!isGame(event.url)) event.preventDefault();
  });
  contents.on('will-redirect', (event) => event.preventDefault());
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    if (mayOpenOutside(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
}

/* ---------- What the game may ask for ---------- */

function answerGame() {
  const data = app.getPath('userData');
  const saves = savesIn(join(data, 'saves'));
  const preferences = preferencesIn(join(data, 'preferences.json'));

  /**
   * @param {string} what
   * @param {(...details: unknown[]) => unknown} work
   */
  const answer = (what, work) => {
    ipcMain.on(`desktop:${what}`, (event, ...details) => {
      const { senderFrame } = event;
      if (!senderFrame || senderFrame !== window?.webContents.mainFrame || senderFrame.origin !== ORIGIN) {
        event.returnValue = { error: 'Not allowed' };
        return;
      }
      try {
        event.returnValue = { value: work(...details) };
      } catch (error) {
        event.returnValue = { error: error instanceof Error ? error.message : String(error) };
      }
    });
  };
  answer('read-save', (name) => saves.read(name));
  answer('write-save', (name, text) => saves.write(name, text));
  answer('remove-save', (name) => saves.remove(name));
  answer('read-preference', (key) => preferences.read(key));
  answer('write-preference', (key, value) => preferences.write(key, value));
  answer('is-fullscreen', () => window?.isFullScreen() ?? false);
  answer('toggle-fullscreen', () => toggleFullscreen());
  // After the answer, because closing the window takes the page with it.
  answer('quit', () => void setImmediate(() => app.quit()));
}

/* ---------- The window ---------- */

const placeFile = () => join(app.getPath('userData'), 'window.json');

function open() {
  let kept = null;
  try {
    kept = JSON.parse(readFileSync(placeFile(), 'utf8'));
  } catch {
    // The first start, or a damaged file: the usual place will do.
  }
  const place = readPlace(kept);
  const main = screen.getPrimaryDisplay();
  const screens = [main, ...screen.getAllDisplays().filter(({ id }) => id !== main.id)].map(({ workArea }) => workArea);
  const { box, smallest } = fit(place.box, screens);
  below = { ...place, box };
  const fullscreen = fullscreenIn(process.argv) ?? place.fullscreen;

  window = new BrowserWindow({
    ...box,
    minWidth: smallest.width,
    minHeight: smallest.height,
    title: app.getName(),
    // The packed app has its icon in the program file.
    ...(app.isPackaged ? {} : { icon: join(import.meta.dirname, 'build', 'icon.png') }),
    backgroundColor: DARK,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });
  // Between monitors with different scaling, the size given above comes out wrong the first time.
  window.setBounds(box);

  const opened = window;
  const show = () => {
    if (opened.isDestroyed() || opened.isVisible()) return;
    if (place.maximized) opened.maximize();
    else opened.show();
    if (fullscreen) opened.setFullScreen(true);
  };
  opened.once('ready-to-show', show);
  // Should the game never get as far as its first picture, a window at least says that it runs.
  setTimeout(show, 8000);

  for (const change of /** @type {const} */ (['enter-full-screen', 'leave-full-screen'])) {
    opened.on(/** @type {any} */ (change), () => opened.webContents.send('desktop:fullscreen', opened.isFullScreen()));
  }
  opened.webContents.on('before-input-event', (event, { type, key, alt, control, meta, shift, isAutoRepeat }) => {
    if (type !== 'keyDown' || isAutoRepeat || control || meta || shift) return;
    if ((key === 'F11' && !alt) || (key === 'Enter' && alt)) {
      event.preventDefault();
      toggleFullscreen();
    }
  });
  opened.webContents.on('render-process-gone', (_, { reason }) => {
    if (reason !== 'clean-exit') void recover(opened);
  });
  opened.on('close', () => keepPlace(opened));
  opened.on('closed', () => {
    window = null;
  });
  void opened.loadURL(`${ORIGIN}/`);
}

function toggleFullscreen() {
  if (!window) return false;
  const next = !window.isFullScreen();
  if (next) below = placeOf(window);
  window.setFullScreen(next);
  return next;
}

/** @param {BrowserWindow} from */
const placeOf = (from) => ({ box: from.getNormalBounds(), maximized: from.isMaximized(), fullscreen: false });

/** @param {BrowserWindow} from */
function keepPlace(from) {
  const place = from.isFullScreen() ? { ...below, fullscreen: true } : placeOf(from);
  try {
    writeSafely(placeFile(), `${JSON.stringify(place)}\n`);
  } catch {
    // Then the window opens where it did last time.
  }
}

/**
 * The page crashed, which takes no save with it: those are on the disk.
 * @param {BrowserWindow} from
 */
async function recover(from) {
  const texts = JSON.parse(readFileSync(join(HOME, 'data', 'textEnglish.json'), 'utf8'));
  const { response } = await dialog.showMessageBox(from, {
    type: 'error',
    title: app.getName(),
    message: texts['desktop.crashed'],
    detail: texts['desktop.crashedDetail'],
    buttons: [texts['desktop.restart'], texts['menu.quit']],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (from.isDestroyed()) return;
  if (response === 0) from.webContents.reload();
  else app.quit();
}

/** No menu bar on Windows and Linux. A Mac has one in any case, and needs it for quitting and copying. */
function setMenu() {
  Menu.setApplicationMenu(process.platform === 'darwin'
    ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
    : null);
}
