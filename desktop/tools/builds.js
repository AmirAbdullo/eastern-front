import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/*
 * Every build of the app has a folder of its own in dist/, so that one that fails can never harm one that is good. The file
 * latest.json says which was the last good one.
 */

/**
 * @typedef {object} Build
 * @property {string} folder Its name in dist/.
 * @property {string} version
 * @property {string} zip The app to unpack and start. A build without it is none.
 * @property {string | null} installer Null when Windows did not let the builder make one.
 */

/**
 * The name of a new folder: the version and the time, so that they sort by age.
 * @param {string} version
 * @param {Date} now
 */
export const folderFor = (version, now) => `${version}-${now.toISOString().slice(0, 19).replaceAll(/[-:]/g, '').replace('T', '-')}`;

/** Less than this is no game, only what is left of a file that was not finished. */
const LEAST = 50 * 1024 * 1024;

/**
 * Whether a file is finished: a zip ends with its table of contents, and a program for Windows starts with MZ.
 * @param {string} file
 */
export function isWhole(file, least = LEAST) {
  if (!(statSync(file, { throwIfNoEntry: false })?.isFile()) || statSync(file).size < least) return false;
  const bytes = readFileSync(file);
  if (file.endsWith('.zip')) return bytes.subarray(-65_557).includes(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  return bytes.subarray(0, 2).toString('latin1') === 'MZ';
}

/**
 * What a folder has, or null when there is no whole zip in it.
 * @param {string} dist
 * @param {string} folder
 * @param {string} version
 * @returns {Build | null}
 */
export function look(dist, folder, version, least = LEAST) {
  const names = readdirSync(path.join(dist, folder));
  const whole = (/** @type {string} */ name) => isWhole(path.join(dist, folder, name), least);
  const zip = names.find((name) => name.endsWith('.zip') && whole(name));
  const installer = names.find((name) => /-Setup-.*\.exe$/.test(name) && whole(name)) ?? null;
  return zip === undefined ? null : { folder, version, zip, installer };
}

/**
 * Files that are left of an installer that was not finished. The app and the zip are never among them.
 * @param {readonly string[]} names
 * @param {string | null} installer
 */
export const leftovers = (names, installer) => (installer === null ? names.filter((name) => /-Setup-.*\.exe$|\.nsis\.7z$|\.__uninstaller\.exe$/.test(name)) : []);
