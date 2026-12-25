import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import page from '../../index.html?raw';
import { fileFor, isGame, mayOpenOutside, typeOf } from './address.js';

const root = resolve('/games/eastern-front/deploy');

describe('addresses inside the app', () => {
  it('finds the files of the game', () => {
    expect(fileFor('app://game/', root)).toBe(join(root, 'index.html'));
    expect(fileFor('app://game/#campaign', root)).toBe(join(root, 'index.html'));
    expect(fileFor('app://game/assets/index-B_x1.js?v=2', root)).toBe(join(root, 'assets', 'index-B_x1.js'));
  });

  it('never leaves the folder of the game', () => {
    for (const path of [
      '../secret.json', '..%2fsecret.json', '%2e%2e/secret.json', '%2e%2e%2fsecret.json', '..%5csecret.json', 'assets/..%2f..%2fsecret.json',
      '..\\secret.json', '/C:/Windows/win.ini', 'C%3A/secret.json', '%2f%2fserver/share/file.js', '%00.js', 'index.html%00.png',
      'file.js::$DATA', '%E0%A4%A.js', '.env.json', 'assets/.hidden.js',
    ]) {
      const file = fileFor(`app://game/${path}`, root);
      expect(file === null || file.startsWith(join(root, '/')), `${path} -> ${file}`).toBe(true);
      expect(file?.includes('..') ?? false, path).toBe(false);
    }
    expect(fileFor('app://game/..%2fsecret.json', root)).toBeNull();
    expect(fileFor('app://game/..%5csecret.json', root)).toBeNull();
    expect(fileFor('app://game/assets/.hidden.js', root)).toBeNull();
  });

  it('answers only for the game, and only with kinds of files that it knows', () => {
    for (const address of ['app://other/index.html', 'file:///index.html', 'https://game/index.html', 'app://me@game/index.html', 'nonsense']) {
      expect(fileFor(address, root), address).toBeNull();
    }
    for (const path of ['assets', 'assets/', 'main.exe', 'notes.txt', 'assets/index.js.map']) {
      expect(fileFor(`app://game/${path}`, root), path).toBeNull();
    }
  });

  it('knows the types that modules, fonts and pictures need', () => {
    expect(typeOf('a.js')).toMatch(/^text\/javascript/);
    expect(typeOf('a.css')).toMatch(/^text\/css/);
    expect(typeOf('a.woff2')).toBe('font/woff2');
    expect(typeOf('a.SVG')).toBe('image/svg+xml');
    expect(typeOf('a.exe')).toBeUndefined();
  });

  it('tells its own pages from others that look like them', () => {
    expect(isGame('app://game/#title')).toBe(true);
    for (const address of ['app://game.example/', 'https://game/', 'app://game@example/', 'about:blank', 'javascript:alert(1)']) {
      expect(isGame(address), address).toBe(false);
    }
  });
});

describe('links out of the app', () => {
  it('opens every link that the game has', () => {
    const links = [...page.matchAll(/href="(https?:[^"]+)"/g)].map(([, link]) => link);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(mayOpenOutside(link), link).toBe(true);
    expect(mayOpenOutside('https://www.naturalearthdata.com/about/')).toBe(true);
    expect(mayOpenOutside('https://github.com/AmirAbdullo/eastern-front')).toBe(true);
  });

  it('opens nothing else', () => {
    for (const address of [
      'http://github.com/AmirAbdullo/eastern-front', 'https://github.com/someone/else', 'https://github.com/AmirAbdullo/eastern-front-evil',
      'https://github.com.example.com/AmirAbdullo/eastern-front', 'https://github.com@example.com/', 'https://me:pw@github.com/AmirAbdullo/eastern-front',
      'https://github.com:8443/AmirAbdullo/eastern-front', 'https://github.com/AmirAbdullo/eastern-front/../../other',
      'file:///C:/Windows/System32/calc.exe', 'ms-settings:', 'javascript:alert(1)', 'calc.exe', '',
    ]) expect(mayOpenOutside(address), address).toBe(false);
  });
});
