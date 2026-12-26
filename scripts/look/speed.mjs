// How long a frame takes in the late war: node scripts/look/speed.mjs <url> [--size 2560x1440] [--preset high] [--at 32,54.8] [--scale 0.8]
// Moves the map for some seconds at three zooms, or at the one that is asked for, and then lets the clock run. `gpu` and `cpu` are
// milliseconds for all of a frame. An idle graphics card clocks down, so its times only count while the map moves. Other
// programs on the computer count, too, also the other scripts here: take two builds in turn, three times each, and compare the medians.
import { goTo } from './camera.mjs';
import { readOptions, sleep, withChrome } from './chrome.mjs';
import { readSave } from './save.mjs';

const { plain: [url], options } = readOptions({ size: '', preset: '', at: '', scale: '', save: '' });
if (!url) throw new Error('node scripts/look/speed.mjs <url> [options], see the top of the file');

/** Runs in the page. */
const measure = `async (ms, moves) => {
  const canvas = document.querySelector('#campaign .map');
  const gl = document.querySelector('canvas.gl-map').getContext('webgl2');
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const raf = window.requestAnimationFrame;
  const [cpu, gpu, gaps, open] = [[], [], [], []];
  window.requestAnimationFrame = (draw) => raf((now) => {
    const query = timer && open.length < 8 ? gl.createQuery() : null;
    if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
    const start = performance.now();
    draw(now);
    cpu.push(performance.now() - start);
    if (!query) return;
    gl.endQuery(timer.TIME_ELAPSED_EXT);
    open.push(query);
  });
  canvas.setPointerCapture = () => {};
  const send = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: y, bubbles: true }));
  const end = performance.now() + ms;
  let [last, turn] = [0, 0];
  if (moves) send('pointerdown', 900, 600);
  while (performance.now() < end) {
    await new Promise((done) => raf(done));
    const now = performance.now();
    if (last) gaps.push(now - last);
    last = now;
    turn++;
    if (moves) send('pointermove', 900 + Math.sin(turn / 25) * 400, 600 + Math.cos(turn / 31) * 250);
    while (open.length > 0 && gl.getQueryParameter(open[0], gl.QUERY_RESULT_AVAILABLE)) {
      const query = open.shift();
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(query);
    }
  }
  if (moves) send('pointerup', 900, 600);
  window.requestAnimationFrame = raf;
  // Frames in which the map was not drawn do not count.
  const at = (times, share, least = 0) => { const sorted = times.filter((time) => time > least).sort((a, b) => a - b); return Number((sorted[Math.floor(sorted.length * share)] ?? 0).toFixed(2)); };
  return { fps: Math.round((gaps.length / ms) * 1000), 'longest gap 95%': at(gaps, 0.95), cpu: at(cpu, 0.5, 0.3), 'cpu 95%': at(cpu, 0.95, 0.3), gpu: at(gpu, 0.5, 0.05), 'gpu 95%': at(gpu, 0.95, 0.05) };
}`;

const save = await readSave(options.save ?? 'world');
await withChrome(async (open) => {
  const page = await open(url, {
    size: (options.size ?? '1920x1080').split('x').map(Number), calm: false,
    storage: { 'eastern-front.campaign': save, ...(options.preset ? { 'eastern-front.graphics': JSON.stringify({ v: 1, preset: options.preset, own: {} }) } : {}) },
  });
  await page.goOn();
  const results = {};
  const place = (options.at ?? '32,54.8').split(',').map(Number);
  for (const scale of options.scale ? [Number(options.scale)] : [0.2, 0.8, 2.4]) {
    await goTo(page, place, scale);
    results[`moving at ${scale}`] = await page.js(`(${measure})(3000, true)`);
  }
  // Whoever compares two cards wants to know which one it was.
  console.log(await page.js(`(() => { const gl = document.querySelector('canvas.gl-map').getContext('webgl2'); return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER); })()`));
  await page.press('#campaign .pause');
  await sleep(500);
  results['clock running'] = await page.js(`(${measure})(3000, false)`);
  console.table(results);
  if (page.errors.length > 0) console.log(page.errors);
});
