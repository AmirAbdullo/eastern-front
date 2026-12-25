import { afterEach, describe, expect, it, vi } from 'vitest';
import presets from '../../data/graphics.json';
import { graphics, setPart, setPreset, whenGraphicsChange } from './graphics';

afterEach(() => setPreset('auto'));

describe('the settings of the graphics', () => {
  it('have presets that all say the same things, with values that exist', () => {
    for (const preset of Object.values(presets)) {
      expect(Object.keys(preset)).toEqual(Object.keys(presets.high));
      expect(preset.scale).toBeGreaterThan(0);
      expect(preset.scale).toBeLessThanOrEqual(1);
      expect([0, 4]).toContain(preset.msaa);
      expect([0, 2, 3]).toContain(preset.detail);
      expect(['half', 'full']).toContain(preset.pictures);
      expect(['rgba16float', 'rgba8unorm-srgb']).toContain(preset.format);
      expect([0, 0.5, 1, 1.5]).toContain(preset.trees);
      expect([0, 30, 60, 120]).toContain(preset.fps);
    }
  });

  it('keep what the player changed until another preset is picked, and tell whoever listens', () => {
    const heard = vi.fn();
    whenGraphicsChange(heard);
    setPreset('ultra');
    setPart('clouds', false);
    expect(graphics()).toEqual({ ...presets.ultra, clouds: false });
    setPreset('low');
    expect(graphics()).toEqual(presets.low);
    expect(heard).toHaveBeenCalledTimes(3);
  });
});
