import english from '../data/textEnglish.json';

const texts: Readonly<Record<string, string>> = english;

export const hasText = (key: string): boolean => Object.hasOwn(texts, key);

/** Looks up a text and fills in its {placeholders}. */
export function t(key: string, vars: Readonly<Record<string, string | number>> = {}): string {
  const text = texts[key];
  if (text === undefined) throw new Error(`No text for "${key}"`);
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`));
}
