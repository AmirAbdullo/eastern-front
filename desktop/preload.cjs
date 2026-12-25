// The only connection between the game and the computer. The page sees these few functions and
// nothing of Electron. main.js checks every word it gets, because a page cannot be trusted to.
const { contextBridge, ipcRenderer } = require('electron');

/**
 * Asks and waits for the answer, like localStorage does: when this returns, the save is on the disk.
 * @param {string} what
 * @param {...unknown} details
 */
function ask(what, ...details) {
  const { value, error } = ipcRenderer.sendSync(`desktop:${what}`, ...details);
  if (error) throw new Error(error);
  return value;
}

contextBridge.exposeInMainWorld('desktop', {
  saves: {
    read: (/** @type {string} */ name) => ask('read-save', name),
    write: (/** @type {string} */ name, /** @type {string} */ text) => ask('write-save', name, text),
    remove: (/** @type {string} */ name) => ask('remove-save', name),
  },
  preferences: {
    read: (/** @type {string} */ key) => ask('read-preference', key),
    write: (/** @type {string} */ key, /** @type {string | null} */ value) => ask('write-preference', key, value),
  },
  isFullscreen: () => ask('is-fullscreen'),
  toggleFullscreen: () => ask('toggle-fullscreen'),
  onFullscreen: (/** @type {(on: boolean) => void} */ listener) => {
    ipcRenderer.on('desktop:fullscreen', (_, on) => listener(on === true));
  },
  quit: () => ask('quit'),
});
