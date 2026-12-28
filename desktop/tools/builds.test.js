import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { folderFor, isWhole, leftovers, look } from './builds.js';

const ZIP = Buffer.concat([Buffer.from('PK\u0003\u0004 some files '), Buffer.from([0x50, 0x4b, 0x05, 0x06]), Buffer.alloc(18)]);
const EXE = Buffer.from('MZ and a program after it');
let dist = '';

beforeEach(() => {
  dist = mkdtempSync(path.join(tmpdir(), 'builds-'));
  mkdirSync(path.join(dist, 'one'));
});
afterEach(() => rmSync(dist, { recursive: true }));
const put = (/** @type {string} */ name, /** @type {Buffer} */ bytes) => writeFileSync(path.join(dist, 'one', name), bytes);

describe('a build of the app', () => {
  it('has a folder of its own, by version and time', () => {
    expect(folderFor('0.1.0', new Date('2026-12-27T21:05:09Z'))).toBe('0.1.0-20261227-210509');
    expect(folderFor('0.1.0', new Date('2026-12-27T21:05:10Z'))).not.toBe(folderFor('0.1.0', new Date('2026-12-27T21:05:09Z')));
  });

  it('is whole when the zip is, with or without an installer', () => {
    expect(look(dist, 'one', '0.1.0', 1)).toBeNull();
    put('Eastern-Front-0.1.0-windows.zip', ZIP);
    expect(look(dist, 'one', '0.1.0', 1)).toMatchObject({ zip: 'Eastern-Front-0.1.0-windows.zip', installer: null });
    put('Eastern-Front-Setup-0.1.0.exe', EXE);
    expect(look(dist, 'one', '0.1.0', 1)).toMatchObject({ installer: 'Eastern-Front-Setup-0.1.0.exe' });
  });

  it('does not take what was never finished for a file', () => {
    put('cut.zip', ZIP.subarray(0, 12));
    put('stub.exe', EXE);
    expect(isWhole(path.join(dist, 'one', 'cut.zip'), 1)).toBe(false);
    expect(isWhole(path.join(dist, 'one', 'stub.exe'))).toBe(false);
    expect(isWhole(path.join(dist, 'one', 'nothing.zip'), 1)).toBe(false);
  });

  it('only clears up after an installer that failed', () => {
    const names = ['Eastern-Front-0.1.0-windows.zip', 'win-unpacked', 'Eastern-Front-Setup-0.1.0.exe', 'eastern-front-desktop-0.1.0-x64.nsis.7z'];
    expect(leftovers(names, null)).toEqual(['Eastern-Front-Setup-0.1.0.exe', 'eastern-front-desktop-0.1.0-x64.nsis.7z']);
    expect(leftovers(names, 'Eastern-Front-Setup-0.1.0.exe')).toEqual([]);
  });
});
