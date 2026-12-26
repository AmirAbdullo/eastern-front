import { afterEach, describe, expect, it, vi } from 'vitest';
import data from '../../data/graphics.json';
import { ease, found, foundCard, graphics, hasLower, inUse, isEased, isLowered, picked, plainName, presetFor, setPart, setPreset, setSharpness, sharpness, stepDown, whenGraphicsChange } from './graphics';

const { globe: _, ...presets } = data;

afterEach(() => {
  setPart('fps', 0);
  foundCard('', 0);
  setPreset('auto');
});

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

  it('keep the limit of frames with every preset, because that is not about how the map looks', () => {
    setPart('fps', 60);
    setPart('clouds', false);
    setPreset('high');
    expect(picked()).toEqual({ preset: 'high', own: { fps: 60 } });
    // "Undo my changes" picks the same preset again.
    setPart('clouds', false);
    setPreset('high');
    expect(graphics()).toEqual({ ...presets.high, fps: 60 });
    setPart('fps', 0);
    expect(picked().own).toEqual({});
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

  it('go down in small steps first when the card is too slow: sharpness, smooth edges, then a preset', () => {
    setPreset('high');
    const { scale, mostPixels } = presets.high;
    // Both of them, or nothing would happen on a large screen.
    const sharp = (share: number) => ({ scale: scale * share, mostPixels: mostPixels * share ** 2 });
    expect([ease(), graphics()]).toEqual([true, { ...presets.high, ...sharp(0.85) }]);
    expect(sharpness(3840 * 2160)).toBeCloseTo(0.85 * Math.sqrt(mostPixels / (3840 * 2160)), 5);
    expect([ease(), graphics()]).toEqual([true, { ...presets.high, ...sharp(0.75) }]);
    expect([isEased(), isLowered(), inUse()]).toEqual([true, false, 'high']);
    expect([ease(), graphics().msaa]).toEqual([true, 0]);
    // The lower preset keeps what was taken away, or it could ask for more than before.
    expect([ease(), inUse(), isLowered()]).toEqual([true, 'medium', true]);
    expect(graphics().mostPixels).toBeCloseTo(presets.medium.mostPixels * 0.75 ** 2, 5);
    expect([ease(), inUse(), hasLower()]).toEqual([true, 'low', false]);
    const last = graphics();
    expect([ease(), graphics()]).toEqual([false, last]);
    // What the player picks counts anew, and nothing of this was kept.
    setPreset('high');
    expect([graphics(), isEased(), isLowered()]).toEqual([presets.high, false, false]);
  });

  it('leave out small steps that would change nothing, and never touch a resolution that the player set', () => {
    setPreset('medium');
    ease();
    ease();
    // "Medium" has no smooth edges to lose.
    expect([ease(), inUse()]).toEqual([true, 'low']);
    setPreset('high');
    setSharpness(1);
    expect([ease(), graphics()]).toEqual([true, { ...presets.high, mostPixels: presets.ultra.mostPixels, msaa: 0 }]);
  });

  it('come back at the next visit, without what makes no sense', async () => {
    const read = async (text: string) => {
      vi.resetModules();
      vi.stubGlobal('localStorage', { getItem: () => text, setItem: () => {} });
      return (await import('./graphics')).graphics();
    };
    expect(await read('{"v":1,"preset":"low","own":{"clouds":true,"fps":60,"msaa":"many","magic":1}}')).toEqual({ ...presets.low, clouds: true, fps: 60 });
    // Before the graphics card is known, "automatic" is the one in the middle.
    expect(await read('{"v":1,"preset":"best","own":null}')).toEqual(presets.medium);
    for (const broken of ['not JSON', '', 'null', '7', '[]', '{"v":2,"preset":"low"}', '{"v":1,"preset":["low"],"own":"clouds"}']) {
      expect(await read(broken)).toEqual(presets.medium);
    }
    // Numbers that would ask for more than any card has, or for nothing at all
    const wild = '"scale":40,"mostPixels":1e12,"bakery":-1,"idle":0,"fps":59,"trees":9,"shadows":"no","toString":true';
    expect(await read(`{"v":1,"preset":"ultra","own":{${wild},"scale":0.65}}`)).toEqual({ ...presets.ultra, scale: 0.65 });
    expect(await read(`{"v":1,"preset":"ultra","own":{${wild}}}`)).toEqual(presets.ultra);
    vi.unstubAllGlobals();
  });

  it('work without any storage, until the page closes', async () => {
    const blocked = () => { throw new Error('blocked'); };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    vi.resetModules();
    const fresh = await import('./graphics');
    fresh.setPreset('low');
    fresh.setPart('fps', 60);
    expect(fresh.graphics()).toEqual({ ...presets.low, fps: 60 });
    vi.unstubAllGlobals();
  });

  it('forget a change that leads back to the preset', () => {
    setPreset('high');
    setPart('water', false);
    expect(picked()).toEqual({ preset: 'high', own: { water: false } });
    setPart('water', true);
    expect(picked()).toEqual({ preset: 'high', own: {} });
  });

  it('say how sharp the ground really is, and make it as sharp as the player wants', () => {
    const large = 2560 * 1440;
    setPreset('medium');
    expect(sharpness(1920 * 1080)).toBe(1);
    expect(sharpness(large)).toBeCloseTo(0.755, 2);
    setSharpness(1);
    expect(sharpness(large)).toBe(1);
    setSharpness(0.6);
    expect(sharpness(large)).toBe(0.6);
  });

  it('follow the graphics card while they are automatic, and go down from there', () => {
    const heard = vi.fn();
    const stop = whenGraphicsChange(heard);
    foundCard('NVIDIA GeForce RTX 4070', 2_100_000);
    expect(graphics()).toEqual(presets.ultra);
    expect(heard).toHaveBeenCalledTimes(1);
    expect([stepDown(), inUse(), isLowered(), found().preset]).toEqual([true, 'high', true, 'ultra']);
    setPreset('auto');
    expect([inUse(), isLowered()]).toEqual(['ultra', false]);
    stop();
  });
});

const direct = (vendor: string, name: string) => `ANGLE (${vendor}, ${name} Direct3D11 vs_5_0 ps_5_0, D3D11)`;

/** As browsers really say them: Chrome and Edge on Windows, Mac and Linux, Firefox, and Safari, which says nothing. */
const cards: readonly (readonly [name: string, plain: string, preset: string])[] = [
  [direct('Intel', 'Intel(R) UHD Graphics 630 (0x00003E92)'), 'Intel UHD Graphics 630', 'low'],
  [direct('Intel', 'Intel(R) HD Graphics 620 (0x00005916)'), 'Intel HD Graphics 620', 'low'],
  ['ANGLE (Intel, Mesa Intel(R) UHD Graphics 620 (KBL GT2), OpenGL 4.6)', 'Mesa Intel UHD Graphics 620 (KBL GT2)', 'low'],
  [direct('AMD', 'AMD Radeon(TM) Graphics (0x0000164E)'), 'AMD Radeon Graphics', 'low'],
  [direct('AMD', 'AMD Radeon(TM) Vega 8 Graphics (0x000015D8)'), 'AMD Radeon Vega 8 Graphics', 'low'],
  [direct('AMD', 'AMD Radeon(TM) RX Vega 11 Graphics (0x000015DD)'), 'AMD Radeon RX Vega 11 Graphics', 'low'],
  [direct('NVIDIA', 'NVIDIA GeForce MX450 (0x00001F97)'), 'NVIDIA GeForce MX450', 'low'],
  ['ANGLE (Qualcomm, Adreno (TM) 690 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Adreno 690', 'low'],
  ['Mali-G78', 'Mali-G78', 'low'],
  [direct('NVIDIA', 'NVIDIA GeForce GTX 970 (0x000013C2)'), 'NVIDIA GeForce GTX 970', 'high'],
  [direct('NVIDIA', 'NVIDIA GeForce GTX 1060 6GB (0x00001C03)'), 'NVIDIA GeForce GTX 1060 6GB', 'high'],
  [direct('NVIDIA', 'NVIDIA GeForce GTX 1660 SUPER (0x000021C4)'), 'NVIDIA GeForce GTX 1660 SUPER', 'high'],
  ['ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar', 'NVIDIA GeForce GTX 980', 'high'],
  [direct('AMD', 'Radeon RX 580 Series (0x000067DF)'), 'Radeon RX 580 Series', 'high'],
  [direct('AMD', 'Radeon RX550/550 Series (0x0000699F)'), 'Radeon RX550/550 Series', 'high'],
  [direct('AMD', 'AMD Radeon RX 5600 XT (0x0000731F)'), 'AMD Radeon RX 5600 XT', 'high'],
  [direct('AMD', 'Radeon RX Vega (0x0000687F)'), 'Radeon RX Vega', 'high'],
  [direct('Intel', 'Intel(R) Iris(R) Xe Graphics (0x00009A49)'), 'Intel Iris Xe Graphics', 'medium'],
  [direct('Intel', 'Intel(R) Arc(TM) A770 Graphics (0x000056A0)'), 'Intel Arc A770 Graphics', 'high'],
  ['ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)', 'Apple M1 Pro', 'high'],
  [direct('NVIDIA', 'NVIDIA GeForce RTX 3060 (0x00002504)'), 'NVIDIA GeForce RTX 3060', 'ultra'],
  ['ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 4070/PCIe/SSE2, OpenGL 4.5.0)', 'NVIDIA GeForce RTX 4070', 'ultra'],
  [direct('NVIDIA', 'NVIDIA RTX A2000 (0x00002531)'), 'NVIDIA RTX A2000', 'ultra'],
  [direct('AMD', 'AMD Radeon RX 5700 XT (0x0000731F)'), 'AMD Radeon RX 5700 XT', 'ultra'],
  [direct('AMD', 'AMD Radeon RX 6600M (0x000073FF)'), 'AMD Radeon RX 6600M', 'ultra'],
  [direct('AMD', 'AMD Radeon RX 9070 GRE (0x00007550)'), 'AMD Radeon RX 9070 GRE', 'ultra'],
  [direct('Intel', 'Intel(R) Arc(TM) B580 Graphics (0x0000E20B)'), 'Intel Arc B580 Graphics', 'ultra'],
  [direct('AMD', 'AMD Radeon 780M Graphics (0x000015BF)'), 'AMD Radeon 780M Graphics', 'medium'],
  [direct('AMD', 'AMD Radeon(TM) 890M Graphics (0x0000150E)'), 'AMD Radeon 890M Graphics', 'medium'],
  [direct('Intel', 'Intel(R) Arc(TM) 140V GPU (16GB) (0x000064A0)'), 'Intel Arc 140V GPU (16GB)', 'medium'],
  [direct('Intel', 'Intel(R) Arc(TM) Graphics (0x00007D55)'), 'Intel Arc Graphics', 'medium'],
  // Not in the list: old, new, or kept to itself
  [direct('NVIDIA', 'NVIDIA GeForce GTX 750 Ti (0x00001380)'), 'NVIDIA GeForce GTX 750 Ti', 'medium'],
  ['Apple GPU', 'Apple GPU', 'medium'],
  ['', '', 'medium'],
];

describe('the preset for a graphics card', () => {
  it.each(cards)('%s', (name, plain, preset) => {
    expect(plainName(name)).toBe(plain);
    expect(presetFor(name, 2560 * 1440)).toBe(preset);
    // The best ones have four times as much to do in 4K.
    expect(presetFor(name, 3840 * 2160)).toBe(preset === 'ultra' ? 'high' : preset);
  });
});
