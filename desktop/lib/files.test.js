import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isPreferenceKey, isSaveName, preferencesIn, savesIn } from './files.js';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'eastern-front-'));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const inFolder = () => readdirSync(folder).sort();

describe('names of saves', () => {
  it('takes plain ones', () => {
    for (const name of ['campaign', 'campaign-2', 'a', 'x'.repeat(64)]) expect(isSaveName(name), name).toBe(true);
  });

  it('refuses everything that could be another file', () => {
    for (const name of [
      '', '.', '..', '../campaign', 'a/b', 'a\\b', 'C:', 'campaign.json', 'Campaign', 'a b', '-a', 'a-', 'con', 'nul', 'com1', 'lpt9',
      'x'.repeat(65), 'a\0', 'a\n', 'é', null, undefined, 7, {}, ['campaign'],
    ]) expect(isSaveName(name), String(name)).toBe(false);
  });
});

describe('saves as files', () => {
  it('gives back what it was given, and keeps the version before', () => {
    const saves = savesIn(folder);
    expect(saves.read('campaign')).toBeNull();
    saves.write('campaign', '{"turn":1}');
    saves.write('campaign', '{"turn":2}');
    expect(saves.read('campaign')).toBe('{"turn":2}');
    expect(inFolder()).toEqual(['campaign.backup.json', 'campaign.json']);
    expect(readFileSync(join(folder, 'campaign.backup.json'), 'utf8')).toBe('{"turn":1}');
  });

  it('makes the folder when it is not there yet', () => {
    const saves = savesIn(join(folder, 'new', 'saves'));
    saves.write('campaign', '{}');
    expect(saves.read('campaign')).toBe('{}');
  });

  it('falls back to the version before when the last one is lost or cut off', () => {
    const saves = savesIn(folder);
    saves.write('campaign', '{"turn":1}');
    saves.write('campaign', '{"turn":2}');
    writeFileSync(join(folder, 'campaign.json'), '{"tur');
    expect(saves.read('campaign')).toBe('{"turn":1}');
    rmSync(join(folder, 'campaign.json'));
    expect(saves.read('campaign')).toBe('{"turn":1}');
  });

  it('lets the game judge a damaged file when there is nothing better', () => {
    writeFileSync(join(folder, 'campaign.json'), 'nonsense');
    expect(savesIn(folder).read('campaign')).toBe('nonsense');
  });

  it('forgets a save together with its backup', () => {
    const saves = savesIn(folder);
    saves.write('campaign', '1');
    saves.write('campaign', '2');
    saves.remove('campaign');
    saves.remove('campaign');
    expect(saves.read('campaign')).toBeNull();
    expect(inFolder()).toEqual([]);
  });

  it('says so when it cannot write, and refuses what is not a save', () => {
    mkdirSync(join(folder, 'campaign.json.new'));
    expect(() => savesIn(folder).write('campaign', '1')).toThrow();
    for (const [name, text] of [['../x', '1'], ['x', 1], ['x', null], ['x', 'a'.repeat(33 * 1024 * 1024)]]) {
      expect(() => savesIn(folder).write(name, text)).toThrow();
    }
    expect(() => savesIn(folder).read('../x')).toThrow();
    expect(() => savesIn(folder).remove('..')).toThrow();
  });
});

describe('preferences', () => {
  it('lasts until the next start', () => {
    const path = join(folder, 'preferences.json');
    const first = preferencesIn(path);
    first.write('sound', 'off');
    first.write('pause-for-battles', 'yes');
    first.write('pause-for-battles', null);
    const next = preferencesIn(path);
    expect(next.read('sound')).toBe('off');
    expect(next.read('pause-for-battles')).toBeNull();
  });

  it('starts over when the file is damaged', () => {
    const path = join(folder, 'preferences.json');
    for (const text of ['{"sound"', 'null', '[1]', '{"sound":5,"../x":"y"}']) {
      writeFileSync(path, text);
      const kept = preferencesIn(path);
      expect(kept.read('sound'), text).toBeNull();
    }
  });

  it('refuses strange keys, values and amounts', () => {
    for (const key of ['', '__proto__', 'a/b', 'A', '.x', 'x'.repeat(65), null, 5]) expect(isPreferenceKey(key), String(key)).toBe(false);
    const kept = preferencesIn(join(folder, 'preferences.json'));
    expect(() => kept.write('__proto__', 'x')).toThrow();
    expect(() => kept.write('sound', 5)).toThrow();
    expect(() => kept.write('sound', 'x'.repeat(100_000))).toThrow();
    expect(() => {
      for (let i = 0; i < 300; i++) kept.write(`key${i}`, 'x');
    }).toThrow('Too many');
  });
});
