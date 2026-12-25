import { expect, test } from 'vitest';
import page from '../../index.html?raw';
import texts from '../../data/textEnglish.json';
import { iconNames } from '../render/icons';

const sources = Object.entries(import.meta.glob<string>('../**/*.ts', { query: '?raw', import: 'default', eager: true }))
  .filter(([file]) => !file.endsWith('.test.ts'));
const known = new Set(Object.keys(texts));

/** Every value of an attribute in the page, and in what scripts set. */
const valuesOf = (attribute: string): string[] => [...page.matchAll(new RegExp(`${attribute}="([^"]+)"`, 'g'))].map((match) => match[1]!);

test('every text the page asks for exists', () => {
  const asked = ['data-text', 'data-label', 'data-placeholder'].flatMap(valuesOf);
  expect(asked.length).toBeGreaterThan(20);
  expect(asked.filter((key) => !known.has(key))).toEqual([]);
});

test('every text the scripts ask for exists', () => {
  const missing = sources.flatMap(([file, code]) => [...code.matchAll(/\bt\('([^']+)'/g)]
    .map((match) => match[1]!).filter((key) => !known.has(key)).map((key) => `${file}: ${key}`));
  expect(missing).toEqual([]);
});

test('every explanation has a title', () => {
  const asked = [...valuesOf('data-tip'), ...sources.flatMap(([, code]) => [...code.matchAll(/tipText\('([^']+)'/g)].map((match) => match[1]!))];
  expect(asked.filter((id) => !known.has(`tooltip.${id}`))).toEqual([]);
});

test('every icon in the page is drawn', () => {
  expect(valuesOf('data-icon').filter((name) => !(iconNames as readonly string[]).includes(name))).toEqual([]);
});

test('everything that can be pressed says what it does', () => {
  const buttons = [...page.matchAll(/<button\b[^>]*>/g)].map((match) => match[0]);
  expect(buttons.filter((tag) => !tag.includes('data-action='))).toEqual([]);
});
