import { extname, isAbsolute, relative, resolve } from 'node:path';

/** The game lives at an address of its own, so it gets the rights of a web page and not those of file://. */
export const SCHEME = 'app';
export const HOST = 'game';
export const ORIGIN = `${SCHEME}://${HOST}`;

/** Everything the built game consists of. Other files are not handed out, wherever they lie. */
const TYPES = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
}));

/** @param {string} path */
export const typeOf = (path) => TYPES.get(extname(path).toLowerCase());

/**
 * The file that an address of the game stands for, or null when it stands for none.
 * @param {string} address
 * @param {string} root the folder of the built game
 */
export function fileFor(address, root) {
  if (!isGame(address)) return null;
  let path;
  try {
    path = decodeURIComponent(new URL(address).pathname);
  } catch {
    return null;
  }
  // The build only has plain names. Anything else is an attempt to get out, or a mistake.
  if (!/^\/[\w./-]*$/.test(path) || path.split('/').some((name) => name.startsWith('.'))) return null;
  const file = resolve(root, `.${path === '/' ? '/index.html' : path}`);
  const inside = relative(root, file);
  if (inside === '' || inside.startsWith('..') || isAbsolute(inside)) return null;
  return typeOf(file) ? file : null;
}

/**
 * Whether an address belongs to the game itself.
 * @param {string} address
 */
export function isGame(address) {
  const url = URL.parse(address);
  return url !== null && url.protocol === `${SCHEME}:` && url.host === HOST && url.username === '' && url.password === '';
}

/** The pages that the game links to: host, and what the path has to start with. */
const OUTSIDE = [
  ['github.com', '/AmirAbdullo/eastern-front'],
  ['openfontlicense.org', '/'],
  ['www.naturalearthdata.com', '/'],
];

/**
 * Whether a link may open in the player's browser. Anything else could start other programs.
 * @param {string} address
 */
export function mayOpenOutside(address) {
  const url = URL.parse(address);
  if (url === null || url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '') return false;
  return OUTSIDE.some(([host, start]) =>
    url.hostname === host && (start.endsWith('/') || url.pathname === start ? url.pathname.startsWith(start) : url.pathname.startsWith(`${start}/`)));
}
