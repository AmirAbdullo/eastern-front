import { Container, Mesh, RenderTexture, Shader, Texture, UniformGroup, type Renderer, type TextureSource, type WebGLRenderer } from 'pixi.js';
import type { Camera, Size } from '../camera';
import { globe, graphics, type Quality } from '../graphics';
import type { WorldScene } from '../worldView';
import { quad } from './geometry';
import { createAir } from './post';
import type { Target } from './shaders/common';
import { compositeProgram } from './shaders/post';
import { createSky, type Sky } from './sky';
import { askForLess, createTarget, GLOW_SHARE, ranOut, shareOf } from './targets';
import { createTiming, type Pass, type Timing } from './timing';
import { f32, rgbOf, vec, WHOLE } from './view';

/*
 * One picture of the map from its layers. The ground, the drawing on it and the light of fires each go into a target of their
 * own. The composite puts these together on the canvas, with halos and the shadows of clouds from gl/post.ts. Then come the
 * flames, and what keeps its size is on top. (Package C.)
 */

/** What a layer may want to know about the frame that is being made. */
export interface FrameInfo {
  readonly renderer: Renderer;
  /** Milliseconds, as from `performance.now()`, and how many have passed since the last frame, 100 at most. */
  readonly now: number;
  readonly passed: number;
  /** Nothing may move by itself, because the person wants it that way. What would fade is there at once. */
  readonly still: boolean;
  /** Seconds for what flickers and runs, or null when `still`. */
  readonly time: number | null;
  readonly sky: Sky;
  /** What counts now. It stays the same object until a setting changes, so `!==` says whether one did. */
  readonly graphics: Quality;
  readonly timing: Timing;
  /** Pixels of the canvas for each CSS pixel. */
  readonly resolution: number;
  /** Map units under one CSS pixel: `uPixel`. */
  readonly pixel: number;
  /** Map units under one pixel of the target of `surface`, of `drawing` and of `glow`: `uTexel`. */
  readonly surfaceTexel: number;
  readonly drawingTexel: number;
  readonly glowTexel: number;
  /** The part of the map that the targets show, in map units like those of `WorldShapes`. Larger than the view while the world is bent. */
  readonly area: Area;
}

export interface Area {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** What a layer says after its update. That the camera moved is known without it. */
export interface Change {
  /** Something is still on its way, so there has to be another frame soon. */
  readonly more: boolean;
  /** Something in `drawing` looks different now. When in doubt, say yes: it only costs time. */
  readonly drawing: boolean;
}

/**
 * A part of the map. It fills some of these containers, and the map puts them where they belong. The first three are in map
 * units and move with the camera, the last two in CSS pixels.
 */
export interface MapLayer {
  /** Ground that light and weather fall on: sea, land, rivers, trees. */
  readonly surface?: Container;
  /** What is drawn onto the map and stays as bright at night: borders, fronts, arrows, names of countries. */
  readonly drawing?: Container;
  /**
   * The light of fires, soft and wide: halos are made from it, and nothing else may shine. A layer without any in the view hides
   * it, and then nothing has to be blurred.
   */
  readonly glow?: Container;
  /** Fires and lights with sharp edges, over ground and drawing, and under all counters and names. Drawn in every frame. */
  readonly flames?: Container;
  /** What keeps its size and is always sharp: counters and names of places. */
  readonly screen?: Container;
  /** The same, but above all names: how battles go, and the numbers of armies. */
  readonly top?: Container;
  update(scene: WorldScene, frame: FrameInfo): Change;
  destroy(): void;
}

export interface Frame {
  /** The layers go in here, from the bottom up. */
  readonly surface: Container;
  readonly drawing: Container;
  readonly glow: Container;
  readonly flames: Container;
  readonly screen: Container;
  /** What the clouds are made of. Without it the sky is clear. */
  useClouds(noise: TextureSource): void;
  /** What layers need to prepare themselves. Changes nothing, so another map may show meanwhile. */
  look(scene: WorldScene, now: number, still: boolean): FrameInfo;
  /** Other settings. What depends on them is made anew by the next `fit`, and layers find them in `FrameInfo`. */
  setQuality(next: Quality): void;
  /** Makes the targets as large as the view. If the graphics card has no room for them, the settings go down until it has. */
  fit(view: Size, isBent?: boolean): void;
  /** Starts a frame that will show: size, time and light. Then the layers get their update. */
  begin(scene: WorldScene, now: number, still: boolean): FrameInfo;
  /** Draws it. `changed` is what the layers said, all together. */
  end(scene: WorldScene, frame: FrameInfo, changed: Change): void;
  /** Draws everything once, part by part, so that the graphics card learns its programs before anybody looks. */
  warmUp(): Generator<void>;
  /** Milliseconds of the graphics card for each part, as in `Timing`. */
  times(): ReadonlyMap<Pass, number>;
  destroy(): void;
}

/** Sharper than this costs a lot and nobody sees it. */
const SHARPEST = 2;

/** How much of its sharpness a ground gets back that has fewer pixels than the canvas. */
const SHARPEN = 0.2;

/** What shows beyond the edge of the map, as linear light. */
const BEYOND = [...rgbOf('#1c3440').map((part) => ((part + 0.055) / 1.055) ** 2.4), 1] as const;

/** Real pixels of everything that is drawn into. */
interface Sizes {
  /** Pixels of the canvas for each CSS pixel. */
  readonly resolution: number;
  readonly canvas: Size;
  /** How much farther the targets reach than the canvas, to each side. */
  readonly more: Size;
  /** The canvas with that around it: what all targets show. */
  readonly sheet: Size;
  readonly targets: Readonly<Record<Target, Size>>;
}

/** Bent as much as it can be, the corners of the view show land that would be this much farther out on a flat map. */
const WIDER = globe.bend > 0 ? globe.radius * Math.asin(1 / globe.radius) - 1 : 0;
const NONE: Size = { width: 0, height: 0 };

function sizesFor(view: Size, { scale, mostPixels }: Quality, isBent: boolean): Sizes {
  const resolution = Math.min(devicePixelRatio, SHARPEST);
  const canvas = shareOf(view, resolution);
  // Whole pixels, so that a flat map looks the same with it. And a few for the softest looks at the targets.
  const more = isBent && WIDER > 0 ? { width: Math.ceil((canvas.width * WIDER) / 2) + 4, height: Math.ceil((canvas.height * WIDER) / 2) + 4 } : NONE;
  const sheet = { width: canvas.width + 2 * more.width, height: canvas.height + 2 * more.height };
  const share = Math.min(scale, Math.sqrt(mostPixels / (canvas.width * canvas.height)));
  return { resolution, canvas, more, sheet, targets: { surface: shareOf(sheet, share), drawing: sheet, glow: shareOf(sheet, GLOW_SHARE) } };
}

/** Larger targets are given back only when the map has been flat and at rest for so many milliseconds, and not in the middle of a zoom. */
const FLAT_FOR = 1000;

const isSame = (a: Size, b: Size): boolean => a.width === b.width && a.height === b.height;

export function createFrame(renderer: WebGLRenderer, quality: Quality): Frame {
  const { gl } = renderer;
  const sky = createSky();
  const timing = createTiming(gl);
  // Without this one there are no targets with room above white. Every computer that runs the game has it, but nobody promises it.
  const hasFloats = gl.getExtension('EXT_color_buffer_float') !== null;
  const usable = (next: Quality): Quality => (hasFloats ? next : { ...next, format: 'rgba8unorm-srgb' });

  // Nothing on it can be clicked: the canvas of the screen listens. Without this, PixiJS looks for it at every move of the mouse.
  const [surface, drawing, glow, flames, screen] = Array.from({ length: 5 }, () => new Container({ eventMode: 'none' })) as [Container, Container, Container, Container, Container];
  const roots = { surface, drawing, glow } as const;

  const look = new UniformGroup({ uSharpen: f32(0), uPost: f32(1), uAir: f32(0), uArea: vec(0, 0, 1, 1), uView: vec(8, 8), uSheet: vec(8, 8), uWorld: vec(1, 1), uBend: f32(0), uRim: f32(0) });
  const { uArea, uView, uSheet, uWorld } = look.uniforms as unknown as Readonly<Record<'uArea' | 'uView' | 'uSheet' | 'uWorld', Float32Array>>;
  const EMPTY = Texture.EMPTY.source;
  const composite = new Mesh({ geometry: quad(0, 0, 1, 1), shader: new Shader({ glProgram: compositeProgram(), resources: { look, sky: sky.group, uSurface: EMPTY, uDrawing: EMPTY, uHaze: EMPTY } }) });
  composite.eventMode = 'none';
  const air = createAir(renderer, sky);

  let targets: Record<Target, RenderTexture> | null = null;
  /** What the targets were made for. */
  let [made, madeFor]: [Sizes, Quality] = [sizesFor({ width: 8, height: 8 }, quality, false), usable(quality)];
  let last = 0;
  /** Where the camera was when `drawing` was painted, or null when it has to be painted again in any case. */
  let kept: Camera | null = null;
  /** The targets have room for the bend. */
  let isWide = false;
  /** Since when the map is flat, and at which scale. */
  let [flatSince, flatAt] = [0, 0];

  /** Whether the targets have to be larger than the view. While they need not, but are, they stay so for a moment. */
  function needsMore({ bend, scale }: Camera, now: number): boolean {
    if (bend > 0 || scale !== flatAt) [flatSince, flatAt] = [now, scale];
    return bend > 0 || (isWide && now - flatSince < FLAT_FOR);
  }

  function makeTargets(sizes: Sizes): void {
    const now = usable(quality);
    const before = targets;
    const make = (target: Target): RenderTexture => {
      const old = before?.[target];
      const asBefore = old !== undefined && isSame(made.targets[target], sizes.targets[target]) && (target === 'drawing' || (now.format === madeFor.format && now.msaa === madeFor.msaa));
      if (asBefore) return old;
      if (target === 'drawing') kept = null;
      const next = createTarget(target, sizes.targets[target], now);
      const { resources } = composite.shader!;
      if (target === 'glow') {
        const forget = air.fit(next, sizes.sheet, now);
        resources.uHaze = air.source;
        forget();
      } else resources[target === 'surface' ? 'uSurface' : 'uDrawing'] = next.source;
      // The new one takes no memory of the graphics card before something is drawn into it, so there are never two of them.
      old?.destroy(true);
      return next;
    };
    targets = { surface: make('surface'), drawing: make('drawing'), glow: make('glow') };
    look.uniforms.uSharpen = isSame(sizes.targets.surface, sizes.sheet) ? 0 : SHARPEN;
    [made, madeFor] = [sizes, now];
  }

  /** Makes the graphics card take the memory for all of them now, and returns whether it could. */
  function fill(): boolean {
    let isWhole = true;
    const { surface: ground, drawing: lines, glow: fire } = targets!;
    for (const target of [ground, lines, fire, ...air.targets]) {
      renderer.renderTarget.bind({ target, clear: true, clearColor: [0, 0, 0, 0] });
      // The masks of the land need it, and it is as large as the rest.
      if (target === ground || target === lines) renderer.renderTarget.ensureDepthStencil();
      isWhole &&= gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    }
    kept = null;
    return !ranOut(gl) && isWhole;
  }

  function dropTargets(): void {
    for (const name of ['uSurface', 'uDrawing', 'uHaze']) composite.shader!.resources[name] = EMPTY;
    air.drop();
    for (const target of Object.values(targets ?? {})) target.destroy(true);
    targets = null;
  }

  /** Lays the map on its targets, whose pixels are not always those of the screen. */
  function place({ scale, x, y }: Camera): void {
    const { sheet, more, resolution } = made;
    for (const target of ['surface', 'drawing', 'glow'] as const) {
      const [across, down] = [made.targets[target].width / sheet.width, made.targets[target].height / sheet.height].map((share) => share * resolution) as [number, number];
      roots[target].scale.set(scale * across, scale * down);
      roots[target].position.set((x + more.width / resolution) * across, (y + more.height / resolution) * down);
    }
    // On the canvas PixiJS counts in CSS pixels.
    flames.scale.set(scale);
    flames.position.set(x, y);
  }

  /** What each pass draws. */
  const draws: Readonly<Record<Exclude<Pass, 'field'> | 'flames' | 'air', () => void>> = {
    surface: () => renderer.render({ container: surface, target: targets!.surface, clear: true, clearColor: [...BEYOND] }),
    glow: () => renderer.render({ container: glow, target: targets!.glow, clear: true, clearColor: [0, 0, 0, 0] }),
    drawing: () => renderer.render({ container: drawing, target: targets!.drawing, clear: true, clearColor: [0, 0, 0, 0] }),
    air: air.learn,
    flames: () => renderer.render({ container: flames, clear: false }),
    composite: () => renderer.render({ container: composite, clear: false }),
    screen: () => renderer.render({ container: screen, clear: false }),
  };
  const paint = (pass: keyof typeof draws): void => timing.measure(pass === 'flames' || pass === 'air' ? 'glow' : pass, draws[pass]);
  /** Whether a layer has something to show in there. */
  const isUsed = (spot: Container): boolean => spot.children.some(({ visible, children }) => visible && children.some((part) => part.visible));

  const frame: Frame = {
    surface,
    drawing,
    glow,
    flames,
    screen,
    useClouds(noise) {
      air.clouds = noise;
    },
    setQuality(next) {
      quality = next;
    },
    look({ camera: { scale, x, y, bend }, view }, now, still) {
      const { resolution, more, sheet, targets: { surface: ground, glow: fire } } = sizesFor(view, quality, bend > 0 || isWide);
      const pixel = 1 / scale;
      const [right, down] = [more.width / resolution, more.height / resolution];
      const texel = pixel / resolution;
      return {
        renderer, now, passed: Math.min(Math.max(now - last, 0), 100), still, time: still ? null : (now / 1000) % 3600,
        sky, graphics: quality, timing, resolution, pixel,
        surfaceTexel: (texel * sheet.width) / ground.width, drawingTexel: texel, glowTexel: (texel * sheet.width) / fire.width,
        area: { left: -(x + right) / scale, top: -(y + down) / scale, width: (view.width + 2 * right) / scale, height: (view.height + 2 * down) / scale },
      };
    },
    fit(view, isBent = false) {
      isWide = isBent;
      const sizes = sizesFor(view, quality, isBent);
      const now = usable(quality);
      if (!targets || !isSame(sizes.canvas, made.canvas) || sizes.resolution !== made.resolution) {
        renderer.resize(view.width, view.height, sizes.resolution);
        composite.scale.set(view.width, view.height);
      } else if (now.format === madeFor.format && now.msaa === madeFor.msaa && isSame(sizes.targets.surface, made.targets.surface)) return;
      // A picture that came before these found no room, so there is even less for them.
      if (ranOut(gl) && askForLess(gl)) quality = graphics();
      makeTargets(sizesFor(view, quality, isBent));
      while (!fill() && !gl.isContextLost() && askForLess(gl)) {
        dropTargets();
        quality = graphics();
        makeTargets(sizesFor(view, quality, isBent));
      }
    },
    begin(scene, now, still) {
      timing.begin();
      frame.fit(scene.view, needsMore(scene.camera, now));
      const info = frame.look(scene, now, still);
      last = now;
      const { origin } = scene.shapes;
      const { left, top, width, height } = info.area;
      uArea.set([(origin.x + left) / WHOLE.width, (origin.y + top) / WHOLE.height, width / WHOLE.width, height / WHOLE.height]);
      sky.update(scene.when, info, uArea[0]! + uArea[2]! / 2);
      return info;
    },
    end(scene, info, changed) {
      const { camera } = scene;
      const { post } = info.graphics;
      place(camera);
      look.uniforms.uPost = Number(post);
      [look.uniforms.uBend, look.uniforms.uRim] = [camera.bend, camera.rim];
      const { sheet, canvas, resolution } = made;
      uView.set([canvas.width / resolution, canvas.height / resolution]);
      uSheet.set([sheet.width / resolution, sheet.height / resolution]);
      uWorld.set([WHOLE.width * camera.scale, WHOLE.height * camera.scale]);
      paint('surface');
      const burns = post && isUsed(glow);
      if (burns) paint('glow');
      const { left, top, width, height } = info.area;
      const { origin } = scene.shapes;
      timing.measure('glow', () => { look.uniforms.uAir = Number(air.draw(burns, camera.scale, { left: left + origin.x, top: top + origin.y, width, height })); });
      if (changed.drawing || !kept || camera.scale !== kept.scale || camera.x !== kept.x || camera.y !== kept.y) paint('drawing');
      kept = camera;
      paint('composite');
      if (post && isUsed(flames)) paint('flames');
      paint('screen');
      timing.end();
    },
    * warmUp() {
      const partsOf = (spot: Container): Container[] => spot.children.flatMap((layer) => layer.children);
      // Each part into the target that it belongs to: a program is only finished once the card knows what it draws into.
      const all: [keyof typeof draws, Container[]][] = [
        ['surface', partsOf(surface)], ['glow', partsOf(glow)], ['drawing', partsOf(drawing)], ['air', [composite]], ['composite', [composite]], ['flames', partsOf(flames)], ['screen', partsOf(screen)],
      ];
      for (const [pass, parts] of all) {
        for (const part of parts) {
          const others = parts.filter((other) => other !== part && other !== part.mask && other.visible);
          for (const other of others) other.visible = false;
          // Fires hide what is not in the view, and there may be no war yet.
          const unseen = pass === 'glow' || pass === 'flames' ? [part, part.parent!].filter(({ visible }) => !visible) : [];
          for (const one of unseen) one.visible = true;
          try {
            draws[pass]();
          } finally {
            for (const other of others) other.visible = true;
            for (const one of unseen) one.visible = false;
          }
          // There is only a part of it now, and somebody may look at another map meanwhile.
          kept = null;
          yield;
        }
      }
    },
    times: timing.read,
    destroy() {
      const { geometry, shader } = composite;
      composite.destroy();
      shader!.destroy();
      geometry.destroy(true);
      // Only now, when no shader looks at what it made.
      air.destroy();
      for (const target of Object.values(targets ?? {})) target.destroy(true);
      targets = null;
      timing.destroy();
    },
  };
  return frame;
}
