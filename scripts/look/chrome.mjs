// Starts a Chrome without a window, with the real graphics card, and opens pages in it. For the scripts beside this one.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

function findChrome() {
  const { CHROME, PROGRAMFILES = '', LOCALAPPDATA = '' } = process.env;
  const found = [
    CHROME, join(PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'), join(LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
  ].find((path) => path && existsSync(path));
  if (!found) throw new Error('No Chrome found. Set CHROME to where it is.');
  return found;
}

/** Runs in every page before the game: remembers where the camera is, by what the game tells the graphics card. */
const watchCamera = `(() => {
  const proto = WebGL2RenderingContext.prototype;
  // Weak, or this script would keep everything of a lost graphics card in memory, and it would look like a leak of the game.
  const names = new WeakMap(), values = new WeakMap();
  let latest = null, composite = null;
  const { getUniformLocation } = proto;
  proto.getUniformLocation = function (program, name) {
    const spot = getUniformLocation.call(this, program, name);
    if (!spot) return spot;
    names.set(spot, { program, name });
    // PixiJS does not send what is 0 from the start, such as the origin of the whole world.
    if (!values.has(program)) values.set(program, {});
    if (name === 'uOrigin') values.get(program).uOrigin = [0, 0];
    return spot;
  };
  for (const kind of ['uniform1f', 'uniform2f', 'uniform1fv', 'uniform2fv', 'uniformMatrix3fv']) {
    const real = proto[kind];
    proto[kind] = function (spot, ...rest) {
      const known = names.get(spot);
      if (known) {
        const list = kind === 'uniformMatrix3fv' ? rest[1] : kind.endsWith('v') ? rest[0] : rest;
        const own = values.get(known.program);
        own[known.name] = [...list];
        if (own.uOrigin && own.uTransformMatrix) latest = own;
        // The one that puts the picture together, and bends it
        if (known.name === 'uSheet') composite = own;
      }
      return real.call(this, spot, ...rest);
    };
  }
  // Every program that draws in map units has the uniforms of shaders/common.ts: uOrigin and uPixel.
  window.lookCamera = () => {
    if (!latest?.uPixel) return null;
    const [t, w, scale] = [latest.uTransformMatrix, latest.uWorldTransformMatrix ?? [1, 0, 0, 0, 1, 0, 0, 0, 1], 1 / latest.uPixel[0]];
    const grown = (t[0] * w[0]) / scale;
    // While the world is bent, the picture that this program draws into is larger than the map on the screen, by as much on each side.
    const [across, down] = [0, 4].map((i) => 2 / Math.abs(latest.uProjectionMatrix[i]) / grown);
    const { width, height } = document.querySelector('#campaign .map').getBoundingClientRect();
    const [x, y] = [(t[6] * w[0] + w[6]) / grown - (across - width) / 2, (t[7] * w[4] + w[7]) / grown - (down - height) / 2];
    // As in render/camera.ts, without what is behind the horizon
    const bend = composite?.uBend?.[0] ?? 0;
    const toScreen = (point) => {
      const [dx, dy] = [(point.x - latest.uOrigin[0]) * scale + x - width / 2, (point.y - latest.uOrigin[1]) * scale + y - height / 2];
      const far = Math.hypot(dx, dy) * bend;
      const share = far > 0 ? Math.sin(Math.min(far, Math.PI / 2)) / far : 1;
      return { x: width / 2 + dx * share, y: height / 2 + dy * share };
    };
    return { scale, x, y, bend, toScreen, origin: latest.uOrigin };
  };
})();`;

/**
 * Calls `work(open)` and closes everything afterward. `open(url, options)` gives a page of the game that shows its title. Each
 * page has a storage of its own.
 */
export async function withChrome(work, seconds = 300) {
  const profile = mkdtempSync(join(tmpdir(), 'eastern-front-look-'));
  const chrome = spawn(findChrome(), [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio', '--enable-gpu', '--ignore-gpu-blocklist',
    ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []),
    // On a computer with two graphics cards, `LOOK_CARD=0,69000` takes the one with this number (LUID).
    ...(process.env.LOOK_CARD ? [`--use-adapter-luid=${process.env.LOOK_CARD}`] : []), 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  const address = await new Promise((done) => {
    let text = '';
    chrome.stderr.on('data', (part) => {
      text += part;
      const found = /ws:\/\/\S+/.exec(text);
      if (found) done(found[0]);
    });
  });
  const socket = new WebSocket(address);
  await new Promise((done) => { socket.onopen = done; });
  const [waiting, listeners] = [new Map(), new Map()];
  let count = 0;
  socket.onmessage = ({ data }) => {
    const { id, result, error, sessionId, method, params } = JSON.parse(data);
    if (!id) {
      listeners.get(sessionId)?.(method, params);
      return;
    }
    const asked = waiting.get(id);
    waiting.delete(id);
    if (error) asked?.fail(new Error(`${asked.method}: ${error.message}`));
    else asked?.done(result);
  };
  const send = (method, params = {}, sessionId = undefined) => new Promise((done, fail) => {
    waiting.set(++count, { done, fail, method });
    socket.send(JSON.stringify({ id: count, method, params, sessionId }));
  });

  /** `storage` is what the game finds from its last visit. `calm` is for people who want no motion: nothing moves by itself, so pictures can be compared. With `workers`, `fromWorkers` lists what they loaded. `inject` is a script that runs before those of the game. */
  async function open(url, { size: [width, height] = [1920, 1080], density = 1, calm = true, storage = {}, workers = false, inject = '' } = {}) {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId, newWindow: true });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const cmd = (method, params) => send(method, params, sessionId);
    const errors = [];
    const fromWorkers = [];
    /** The page does not know what its workers load, so they are asked. Each waits until somebody listens. */
    const listenTo = async (worker) => {
      const names = new Map();
      listeners.set(worker, (method, params) => {
        if (method === 'Network.requestWillBeSent') names.set(params.requestId, { name: params.request.url, at: Date.now() });
        if (method === 'Network.loadingFinished' && names.has(params.requestId)) fromWorkers.push({ ...names.get(params.requestId), bytes: params.encodedDataLength });
      });
      await send('Network.enable', {}, worker).catch(() => {});
      await send('Runtime.runIfWaitingForDebugger', {}, worker).catch(() => {});
    };
    listeners.set(sessionId, (method, params) => {
      if (method === 'Target.attachedToTarget') void listenTo(params.sessionId);
      if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
      if (method === 'Runtime.consoleAPICalled') errors.push(params.args.map(({ value, description }) => value ?? description).join(' ').slice(0, 600));
      if (method === 'Log.entryAdded') errors.push(`${params.entry.text} ${params.entry.url ?? ''}`);
    });
    for (const domain of ['Runtime', 'Log', 'Network', 'Page']) await cmd(`${domain}.enable`);
    if (workers) await cmd('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    await cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: density, mobile: false });
    await cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: calm ? 'reduce' : 'no-preference' }] });
    await cmd('Emulation.setFocusEmulationEnabled', { enabled: true });
    const kept = Object.entries({ 'eastern-front.hints': 'off', ...storage });
    await cmd('Page.addScriptToEvaluateOnNewDocument', {
      source: `${watchCamera} if (location.protocol.startsWith('http') && !sessionStorage.look) { sessionStorage.look = 1; for (const [key, value] of ${JSON.stringify(kept)}) localStorage.setItem(key, value); } ${inject}`,
    });
    const page = {
      errors,
      fromWorkers,
      cmd,
      async js(expression) {
        const { result, exceptionDetails } = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? 'a script failed');
        return result.value;
      },
      async until(expression, what = expression, ms = 30_000) {
        for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await page.js(expression).catch(() => false)) return;
        throw new Error(`waited too long for ${what}`);
      },
      press: (selector) => page.js(`(() => { const found = document.querySelector(${JSON.stringify(selector)}); if (!found) throw new Error('nothing at ' + ${JSON.stringify(selector)}); found.click(); })()`),
      /** The whole page as a PNG. */
      async shot(folder, name) {
        const { data } = await cmd('Page.captureScreenshot');
        mkdirSync(resolve(folder), { recursive: true });
        writeFileSync(join(resolve(folder), `${name}.png`), Buffer.from(data, 'base64'));
      },
      /**
       * Until the picture has stayed the same for three seconds: woods, houses and fine slopes are made or loaded only once the
       * map is close. A map that moves by itself never stays the same, so there it waits for all of `ms`.
       */
      async rest(ms = 15_000) {
        let [last, since] = ['', Date.now()];
        for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) {
          const { data } = await cmd('Page.captureScreenshot', { format: 'jpeg', quality: 40, clip: { x: 0, y: 0, width, height, scale: 0.5 } });
          if (data !== last) [last, since] = [data, Date.now()];
          else if (Date.now() - since >= 3000) return;
        }
      },
      /** Opens a new campaign from the title: its id and the side to play. */
      async start(campaign, side) {
        await page.press(`input[value=${campaign}]`);
        await sleep(300);
        await page.press(`[data-action=play-side][data-side=${side}]`);
        await sleep(500);
        // When another one is kept, the game asks first.
        await page.js("location.hash === '#campaign' || document.querySelector('[data-action=answer-replace]')?.click()");
        await page.ready();
      },
      /** Opens the campaign that is kept. */
      async goOn() {
        await page.press('.continue');
        await page.ready();
      },
      /** Until the map of the campaign shows, with the pictures of its pieces. */
      async ready() {
        await page.until("location.hash === '#campaign' && document.querySelector('#campaign .map.is-clear') !== null", 'the map');
        await sleep(2500);
      },
    };
    await cmd('Page.navigate', { url });
    await page.until("document.querySelector('#title [data-action=play-side]') !== null", 'the title');
    return page;
  }

  let timer = 0;
  try {
    await Promise.race([work(open), new Promise((_, fail) => { timer = setTimeout(() => fail(new Error(`not done after ${seconds} seconds`)), seconds * 1000); })]);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    clearTimeout(timer);
    await send('Browser.close').catch(() => {});
    await sleep(700);
    // Windows may hold on to some of its files for a while. The folder is one for temporary things.
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
    process.exit();
  }
}

/** `--name value` and `--name` from the command line, and what stands there without a name. */
export function readOptions(known) {
  const [plain, options] = [[], {}];
  const words = process.argv.slice(2);
  while (words.length > 0) {
    const word = words.shift();
    if (!word.startsWith('--')) {
      plain.push(word);
      continue;
    }
    const name = word.slice(2);
    if (!(name in known)) throw new Error(`There is no --${name}. There are: ${Object.keys(known).map((each) => `--${each}`).join(' ')}`);
    options[name] = known[name] === true ? true : words.shift();
  }
  return { plain, options };
}
