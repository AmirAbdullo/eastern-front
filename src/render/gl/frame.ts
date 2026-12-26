import { Container, Mesh, RenderTexture, Shader, Texture, UniformGroup, type Renderer, type WebGLRenderer } from 'pixi.js';
import type { Camera, Size } from '../camera';
import { graphics, type Quality } from '../graphics';
import type { WorldScene } from '../worldView';
import { quad } from './geometry';
import type { Target } from './shaders/common';
import { compositeProgram } from './shaders/post';
import { createSky, type Sky } from './sky';
import { askForLess, createTarget, GLOW_SHARE, ranOut } from './targets';
import { createTiming, type Pass, type Timing } from './timing';
import { f32, rgbOf, vec, WHOLE } from './view';

/*
 * One picture of the map from its layers. The ground, the drawing on it and the fires each go into a target of their own. The
 * composite puts these together on the canvas, and what keeps its size comes on top. (Package C.)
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
  /** Only fire. It is added to the picture, and nothing else may shine. */
  readonly glow?: Container;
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
  readonly screen: Container;
  /** What layers need to prepare themselves. Changes nothing, so another map may show meanwhile. */
  look(scene: WorldScene, now: number, still: boolean): FrameInfo;
  /** Other settings. What depends on them is made anew by the next `fit`, and layers find them in `FrameInfo`. */
  setQuality(next: Quality): void;
  /** Makes the targets as large as the view. If the graphics card has no room for them, the settings go down until it has. */
  fit(view: Size): void;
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
  readonly targets: Readonly<Record<Target, Size>>;
}

const shareOf = ({ width, height }: Size, share: number): Size => ({ width: Math.max(Math.round(width * share), 1), height: Math.max(Math.round(height * share), 1) });

function sizesFor(view: Size, { scale, mostPixels }: Quality): Sizes {
  const resolution = Math.min(devicePixelRatio, SHARPEST);
  const canvas = shareOf(view, resolution);
  const share = Math.min(scale, Math.sqrt(mostPixels / (canvas.width * canvas.height)));
  return { resolution, canvas, targets: { surface: shareOf(canvas, share), drawing: canvas, glow: shareOf(canvas, GLOW_SHARE) } };
}

const isSame = (a: Size, b: Size): boolean => a.width === b.width && a.height === b.height;

/** Which part of the world shows from left to right: where it begins and how wide it is, as shares of its width. */
const partOf = ({ shapes: { origin } }: WorldScene, { area }: FrameInfo): [left: number, width: number] => [(origin.x + area.left) / WHOLE.width, area.width / WHOLE.width];

export function createFrame(renderer: WebGLRenderer, quality: Quality): Frame {
  const { gl } = renderer;
  const sky = createSky();
  const timing = createTiming(gl);
  // Without this one there are no targets with room above white. Every computer that runs the game has it, but nobody promises it.
  const hasFloats = gl.getExtension('EXT_color_buffer_float') !== null;
  const usable = (next: Quality): Quality => (hasFloats ? next : { ...next, format: 'rgba8unorm-srgb' });

  // Nothing on it can be clicked: the canvas of the screen listens. Without this, PixiJS looks for it at every move of the mouse.
  const [surface, drawing, glow, screen] = Array.from({ length: 4 }, () => new Container({ eventMode: 'none' })) as [Container, Container, Container, Container];
  const roots = { surface, drawing, glow } as const;

  const look = new UniformGroup({ uSharpen: f32(0), uPost: f32(1), uAcross: vec(0, 1) });
  const EMPTY = Texture.EMPTY.source;
  const composite = new Mesh({ geometry: quad(0, 0, 1, 1), shader: new Shader({ glProgram: compositeProgram(), resources: { look, sky: sky.group, uSurface: EMPTY, uDrawing: EMPTY, uGlow: EMPTY } }) });
  composite.eventMode = 'none';
  const nameOf = { surface: 'uSurface', drawing: 'uDrawing', glow: 'uGlow' } as const;

  let targets: Record<Target, RenderTexture> | null = null;
  /** What the targets were made for. */
  let [made, madeFor]: [Sizes, Quality] = [sizesFor({ width: 8, height: 8 }, quality), usable(quality)];
  let last = 0;
  /** Where the camera was when `drawing` was painted, or null when it has to be painted again in any case. */
  let kept: Camera | null = null;

  function makeTargets(sizes: Sizes): void {
    const now = usable(quality);
    const before = targets;
    const make = (target: Target): RenderTexture => {
      const old = before?.[target];
      const asBefore = old !== undefined && isSame(made.targets[target], sizes.targets[target]) && (target === 'drawing' || (now.format === madeFor.format && now.msaa === madeFor.msaa));
      if (asBefore) return old;
      if (target === 'drawing') kept = null;
      const next = createTarget(target, sizes.targets[target], now);
      composite.shader!.resources[nameOf[target]] = next.source;
      // The new one takes no memory of the graphics card before something is drawn into it, so there are never two of them.
      old?.destroy(true);
      return next;
    };
    targets = { surface: make('surface'), drawing: make('drawing'), glow: make('glow') };
    look.uniforms.uSharpen = isSame(sizes.targets.surface, sizes.canvas) ? 0 : SHARPEN;
    [made, madeFor] = [sizes, now];
  }

  /** Makes the graphics card take the memory for all of them now, and returns whether it could. */
  function fill(): boolean {
    let isWhole = true;
    for (const target of ['surface', 'drawing', 'glow'] as const) {
      renderer.renderTarget.bind({ target: targets![target], clear: true, clearColor: [0, 0, 0, 0] });
      // The masks of the land need it, and it is as large as the rest.
      if (target !== 'glow') renderer.renderTarget.ensureDepthStencil();
      isWhole &&= gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    }
    kept = null;
    return !ranOut(gl) && isWhole;
  }

  function dropTargets(): void {
    for (const target of ['surface', 'drawing', 'glow'] as const) composite.shader!.resources[nameOf[target]] = EMPTY;
    for (const target of Object.values(targets ?? {})) target.destroy(true);
    targets = null;
  }

  /** Lays the map on its targets, whose pixels are not always those of the screen. */
  function place({ scale, x, y }: Camera): void {
    for (const target of ['surface', 'drawing', 'glow'] as const) {
      const [across, down] = [made.targets[target].width / made.canvas.width, made.targets[target].height / made.canvas.height].map((share) => share * made.resolution) as [number, number];
      roots[target].scale.set(scale * across, scale * down);
      roots[target].position.set(x * across, y * down);
    }
  }

  /** What each pass draws. */
  const draws: Readonly<Record<Exclude<Pass, 'field'>, () => void>> = {
    surface: () => renderer.render({ container: surface, target: targets!.surface, clear: true, clearColor: [...BEYOND] }),
    glow: () => renderer.render({ container: glow, target: targets!.glow, clear: true, clearColor: [0, 0, 0, 0] }),
    drawing: () => renderer.render({ container: drawing, target: targets!.drawing, clear: true, clearColor: [0, 0, 0, 0] }),
    composite: () => renderer.render({ container: composite, clear: false }),
    screen: () => renderer.render({ container: screen, clear: false }),
  };
  const paint = (pass: keyof typeof draws): void => timing.measure(pass, draws[pass]);

  const frame: Frame = {
    surface,
    drawing,
    glow,
    screen,
    setQuality(next) {
      quality = next;
    },
    look({ camera: { scale, x, y }, view }, now, still) {
      const { resolution, canvas, targets: { surface: ground, glow: fire } } = sizesFor(view, quality);
      const pixel = 1 / scale;
      const texel = pixel / resolution;
      return {
        renderer, now, passed: Math.min(Math.max(now - last, 0), 100), still, time: still ? null : (now / 1000) % 3600,
        sky, graphics: quality, timing, resolution, pixel,
        surfaceTexel: (texel * canvas.width) / ground.width, drawingTexel: texel, glowTexel: (texel * canvas.width) / fire.width,
        area: { left: -x / scale, top: -y / scale, width: view.width / scale, height: view.height / scale },
      };
    },
    fit(view) {
      const sizes = sizesFor(view, quality);
      const now = usable(quality);
      if (!targets || !isSame(sizes.canvas, made.canvas) || sizes.resolution !== made.resolution) {
        renderer.resize(view.width, view.height, sizes.resolution);
        composite.scale.set(view.width, view.height);
      } else if (now.format === madeFor.format && now.msaa === madeFor.msaa && isSame(sizes.targets.surface, made.targets.surface)) return;
      // A picture that came before these found no room, so there is even less for them.
      if (ranOut(gl) && askForLess(gl)) quality = graphics();
      makeTargets(sizesFor(view, quality));
      while (!fill() && !gl.isContextLost() && askForLess(gl)) {
        dropTargets();
        quality = graphics();
        makeTargets(sizesFor(view, quality));
      }
    },
    begin(scene, now, still) {
      timing.begin();
      frame.fit(scene.view);
      const info = frame.look(scene, now, still);
      last = now;
      const [left, width] = partOf(scene, info);
      sky.update(scene.when, info, left + width / 2);
      return info;
    },
    end(scene, info, changed) {
      const { camera } = scene;
      const { post } = info.graphics;
      place(camera);
      look.uniforms.uPost = Number(post);
      (look.uniforms.uAcross as Float32Array).set(partOf(scene, info));
      paint('surface');
      if (post) paint('glow');
      if (changed.drawing || !kept || camera.scale !== kept.scale || camera.x !== kept.x || camera.y !== kept.y) paint('drawing');
      kept = camera;
      paint('composite');
      paint('screen');
      timing.end();
    },
    * warmUp() {
      const partsOf = (spot: Container): Container[] => spot.children.flatMap((layer) => layer.children);
      // Each part into the target that it belongs to: a program is only finished once the card knows what it draws into.
      const all: [keyof typeof draws, Container[]][] = [
        ['surface', partsOf(surface)], ['glow', partsOf(glow)], ['drawing', partsOf(drawing)], ['composite', [composite]], ['screen', partsOf(screen)],
      ];
      for (const [pass, parts] of all) {
        for (const part of parts) {
          const others = parts.filter((other) => other !== part && other !== part.mask && other.visible);
          for (const other of others) other.visible = false;
          try {
            draws[pass]();
          } finally {
            for (const other of others) other.visible = true;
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
      for (const target of Object.values(targets ?? {})) target.destroy(true);
      targets = null;
      timing.destroy();
    },
  };
  return frame;
}
