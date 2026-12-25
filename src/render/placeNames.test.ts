import { expect, test } from 'vitest';
import { provinceFacts } from '../../data/map/provinces';
import { placeList, placeName } from './placeNames';

const ids = Object.keys(provinceFacts);

test('no two provinces have the same name', () => {
  const names = ids.map(placeName);
  expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
});

test('the province with the city goes by the name of its state', () => {
  expect(placeName('berlin')).toBe('Berlin');
});

test('empty land goes by where it is, in words that fit into any sentence', () => {
  const empty = ids.filter((id) => id !== provinceFacts[id]!.region && provinceFacts[id]!.name === null);
  expect(empty.length).toBeGreaterThan(100);
  for (const id of empty) expect(placeName(id)).toMatch(/^\S.* (North|South|East|West|Northeast|Northwest|Southeast|Southwest)( \d+)?$/);
});

test('a long list names the first ones and counts the rest', () => {
  expect(placeList(['berlin', 'hamburg'])).toBe('Berlin and Hamburg');
  expect(placeList(['berlin', 'hamburg', 'munich'])).toBe('Berlin, Hamburg and Munich');
  expect(placeList(['berlin', 'hamburg', 'munich', 'leipzig', 'vienna'])).toBe('Berlin, Hamburg and 3 more');
});
