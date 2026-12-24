import { describe, expect, it } from 'vitest';
import { sounds } from '../data/sounds';
import type { Sound } from './sound';

const all: [string, Sound][] = Object.entries(sounds);

describe('sound recipes', () => {
  it.each(all)('%s can be played: pitches above zero, sane volumes, not too long', (_, tones) => {
    for (const { from, to = from, at = 0, length, volume } of tones) {
      // The synthesizer slides pitches and volumes exponentially, which cannot start or end at 0.
      expect(Math.min(from, to)).toBeGreaterThan(20);
      expect(Math.max(from, to)).toBeLessThan(12_000);
      expect(volume).toBeGreaterThan(0);
      expect(volume).toBeLessThanOrEqual(1);
      expect(length).toBeGreaterThan(0);
      expect(at + length).toBeLessThan(2.5);
    }
  });

  it('are over before the next thing happens: clicks, moves and shots are short', () => {
    const seconds = (name: keyof typeof sounds) => Math.max(...(sounds[name] as Sound).map(({ at = 0, length }) => at + length));
    expect(seconds('click')).toBeLessThan(0.1);
    expect(seconds('move')).toBeLessThan(0.4);
    expect(seconds('battle')).toBeLessThan(1.3);
    expect(seconds('shot')).toBeLessThan(1);
  });
});
