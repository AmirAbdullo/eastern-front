import english from '../data/textEnglish.json';
import { desktop } from './desktop';

const texts: Readonly<Record<string, string>> = english;

export const hasText = (key: string): boolean => Object.hasOwn(texts, key);

/** Looks up a text and fills in its {placeholders}. Where the desktop app needs other words, they are under the same key with `.desktop`. */
export function t(key: string, vars: Readonly<Record<string, string | number>> = {}): string {
  const text = (desktop && texts[`${key}.desktop`]) ?? texts[key];
  if (text === undefined) throw new Error(`No text for "${key}"`);
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`));
}
