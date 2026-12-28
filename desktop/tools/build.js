import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { folderFor, leftovers, look } from './builds.js';

/*
 * Packs the app: node tools/build.js. On Windows the zip comes first and the installer after it, out of the same finished app.
 * Smart App Control can block the installer while it is made, because nobody has signed it. Then the zip is the build.
 */

const desktop = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(desktop, 'dist');
/** @type {{ version: string }} */
const { version } = JSON.parse(readFileSync(path.join(desktop, 'package.json'), 'utf8'));
const folder = folderFor(version, new Date());
const out = path.join(dist, folder);
if (existsSync(out)) throw new Error(`${out} is there already. Nothing was changed.`);
mkdirSync(out, { recursive: true });

/** @param {readonly string[]} more */
function pack(...more) {
  const cli = path.join(desktop, 'node_modules', 'electron-builder', 'cli.js');
  const result = spawnSync(process.execPath, [cli, ...more, '--publish', 'never', `-c.directories.output=dist/${folder}`], { cwd: desktop, stdio: 'inherit' });
  return result.status === 0;
}

if (process.platform !== 'win32') {
  if (!pack()) process.exit(1);
  console.log(`\nDone: ${out}`);
  process.exit(0);
}

const packed = pack('--win', 'zip');
if (!packed || look(dist, folder, version) === null) {
  console.error(`\nThis build failed. Earlier ones are still in ${dist}, and latest.json still names the last good one.`);
  process.exit(1);
}
pack('--win', 'nsis', '--prepackaged', path.join(out, 'win-unpacked'));
const build = look(dist, folder, version);
if (build === null) throw new Error('The zip is damaged');
for (const name of leftovers(readdirSync(out), build.installer)) rmSync(path.join(out, name));
writeFileSync(path.join(dist, 'latest.json'), `${JSON.stringify(build, null, 2)}\n`);

console.log(`\nDone: ${out}\n  ${build.zip}\n  ${build.installer ?? 'No installer: Windows did not let the builder finish it. The zip is the build. BUILD_DESKTOP.md says why.'}`);
