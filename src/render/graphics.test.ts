import { afterEach, describe, expect, it, vi } from 'vitest';
import presets from '../../data/graphics.json';
import { foundCard, graphics, picked, setPart, setPreset, stepDown, whenGraphicsChange } from './graphics';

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
    const stop = whenGraphicsChange(heard);
    setPreset('ultra');
    setPart('clouds', false);
    expect(graphics()).toEqual({ ...presets.ultra, clouds: false });
    setPreset('low');
    expect(graphics()).toEqual(presets.low);
    expect(heard).toHaveBeenCalledTimes(3);
    stop();
    setPreset('high');
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it('are the same object until something is different', () => {
    const heard = vi.fn();
    const stop = whenGraphicsChange(heard);
    const before = graphics();
    setPart('clouds', before.clouds);
    foundCard('Some card', 2_000_000);
    expect(graphics()).toBe(before);
    expect(heard).not.toHaveBeenCalled();
    setPart('clouds', !before.clouds);
    expect(graphics()).not.toBe(before);
    expect(heard).toHaveBeenCalledWith(graphics());
    stop();
  });

  it('go down one preset at a time, and leave what was picked alone', () => {
    setPreset('medium');
    expect(stepDown()).toBe(true);
    expect(graphics()).toEqual(presets.low);
    expect(picked().preset).toBe('medium');
    expect(stepDown()).toBe(false);
    setPreset('medium');
    expect(graphics()).toEqual(presets.medium);
  });

  it('come back at the next visit, without what makes no sense', async () => {
    const read = async (text: string) => {
      vi.resetModules();
      vi.stubGlobal('localStorage', { getItem: () => text, setItem: () => {} });
      return (await import('./graphics')).graphics();
    };
    expect(await read('{"v":1,"preset":"low","own":{"clouds":true,"fps":60,"msaa":"many","magic":1}}')).toEqual({ ...presets.low, clouds: true, fps: 60 });
    expect(await read('{"v":1,"preset":"best","own":null}')).toEqual(presets.high);
    expect(await read('not JSON')).toEqual(presets.high);
    vi.unstubAllGlobals();
  });
});
