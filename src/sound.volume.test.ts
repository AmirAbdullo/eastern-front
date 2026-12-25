import { afterEach, expect, it, vi } from 'vitest';

const levels: Record<string, number> = {};
vi.mock('./audio/mixer', () => ({
  createMixer: () => ({ setVolume: (channel: string, value: number) => { levels[channel] = value; }, setHall() {} }),
}));
vi.mock('./audio/bank', () => ({ createBank: () => ({ effect: () => null, has: () => false, hurry() {} }) }));

afterEach(() => vi.unstubAllGlobals());

it('brings the music back after its slider was at 0, when the audio slept', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } });
  vi.stubGlobal('AudioContext', class {
    state = 'running';
    currentTime = 0;
    async suspend() { this.state = 'suspended'; }
    async resume() { this.state = 'running'; }
  });
  const { play, setVolume } = await import('./sound');
  play('click');
  setVolume('music', 0);
  // Long enough for the audio to fall asleep.
  await vi.advanceTimersByTimeAsync(20_000);
  expect(levels['master']).toBe(0);
  setVolume('music', 1);
  expect(levels['music']).toBe(1);
  expect(levels['master']).toBeGreaterThan(0);
  setVolume('music', 0);
  vi.useRealTimers();
});
