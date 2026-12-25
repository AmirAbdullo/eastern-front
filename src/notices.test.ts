import { expect, it } from 'vitest';
import lock from '../package-lock.json';
import notices from '../public/THIRD_PARTY_NOTICES.txt?raw';

it('carries the licenses of the versions that ship', () => {
  const named = [...notices.matchAll(/^(\S+) (\d+\.\d+\.\d+) \([^)]+\)$/gm)];
  expect(named.length).toBeGreaterThan(15);
  const packages = lock.packages as Readonly<Record<string, { version?: string }>>;
  // If this fails, run: node scripts/notices.mjs
  for (const [, name, version] of named) expect(packages[`node_modules/${name}`]?.version, name).toBe(version);
});
