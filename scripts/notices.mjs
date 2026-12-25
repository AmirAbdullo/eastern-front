// Collects the licenses of everything that ships with the game: node scripts/notices.mjs
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

/** What the build contains, besides our own work. What these bring along is found by itself. */
const SHIPPED = [
  'pixi.js', 'workbox-core', 'workbox-precaching', 'workbox-routing', 'workbox-strategies', 'workbox-window', 'vite-plugin-pwa',
  '@fontsource-variable/league-gothic', '@fontsource-variable/sofia-sans-condensed', '@fontsource/libre-caslon-text',
];
/** Only used while building. */
const NOT_SHIPPED = /^(@types\/|@webgpu\/types$)/;
const LEAVES = new Set(['vite-plugin-pwa']);

const parts = new Map();
function collect(name) {
  if (parts.has(name) || NOT_SHIPPED.test(name)) return;
  const folder = new URL(`../node_modules/${name}/`, import.meta.url);
  if (!existsSync(folder)) throw new Error(`${name} is not in node_modules. Run npm ci first.`);
  const { version, license, dependencies = {} } = JSON.parse(readFileSync(new URL('package.json', folder), 'utf8'));
  const file = readdirSync(folder).find((each) => /^licen[cs]e/i.test(each));
  if (!file) throw new Error(`${name} has no license file. Look it up by hand.`);
  parts.set(name, `${name} ${version} (${license})\n\n${readFileSync(new URL(file, folder), 'utf8').trim()}\n`);
  if (!LEAVES.has(name)) for (const each of Object.keys(dependencies)) collect(each);
}
for (const name of SHIPPED) collect(name);

const line = `\n${'='.repeat(100)}\n\n`;
writeFileSync(new URL('../public/THIRD_PARTY_NOTICES.txt', import.meta.url), `Eastern Front contains the following work of others, under these licenses.
The sources of the map are listed in docs/map.md and on the About page.
${line}${[...parts.values()].join(line)}`.replaceAll('\r\n', '\n'));
console.log(`${parts.size} licenses written`);
