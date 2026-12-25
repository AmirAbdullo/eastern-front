import { Container, Mesh, Shader, type Renderer, type WebGLRenderer } from 'pixi.js';
import type { Size } from '../camera';
import type { Quality } from '../graphics';
import type { WorldScene } from '../worldView';
import { quad } from './geometry';
import { lampProgram } from './shaders/post';
import { createSky, type Sky } from './sky';
import { createTiming, type Timing } from './timing';

/*
 * One picture of the map from its layers. (Package C. So far all of it goes straight into the canvas, one after the other.
 * Later `surface`, `drawing` and `glow` each get a picture of their own, and a last step puts them together.)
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
  /** Makes the targets as large as the view. */
  fit(view: Size): void;
  /** Starts a frame that will show: size, time and light. Then the layers get their update. */
  begin(scene: WorldScene, now: number, still: boolean): FrameInfo;
  /** Draws it. `changed` is what the layers said, all together. */
  end(scene: WorldScene, frame: FrameInfo, changed: Change): void;
  /** Draws everything once, part by part, so that the graphics card learns its programs before anybody looks. */
  warmUp(): Generator<void>;
  destroy(): void;
}

/** Sharper than this costs a lot and nobody sees it. */
const SHARPEST = 2;

export function createFrame(renderer: WebGLRenderer, quality: Quality): Frame {
  const sky = createSky();
  const timing = createTiming(renderer.gl);
  // Nothing on it can be clicked: the canvas of the screen listens. Without this, PixiJS looks for it at every move of the mouse.
  const stage = new Container({ eventMode: 'none' });
  const world = new Container();
  const [surface, drawing, glow, screen] = [new Container(), new Container(), new Container(), new Container()];
  world.addChild(surface, drawing, glow);
  const lamp = new Mesh({ geometry: quad(0, 0, 1, 1), shader: new Shader({ glProgram: lampProgram(), resources: {} }) });
  stage.addChild(world, screen, lamp);
  let size: Size & { resolution: number } = { width: 0, height: 0, resolution: 1 };
  let last = 0;

  const paint = (): void => renderer.render({ container: stage, clear: true });

  const frame: Frame = {
    surface,
    drawing,
    glow,
    screen,
    setQuality(next) {
      quality = next;
    },
    look({ camera: { scale, x, y }, view: { width, height } }, now, still) {
      const resolution = Math.min(devicePixelRatio, SHARPEST);
      const pixel = 1 / scale;
      return {
        renderer, now, passed: Math.min(Math.max(now - last, 0), 100), still, time: still ? null : (now / 1000) % 3600,
        sky, graphics: quality, timing, resolution, pixel,
        surfaceTexel: pixel / resolution, drawingTexel: pixel / resolution, glowTexel: pixel / resolution,
        area: { left: -x / scale, top: -y / scale, width: width / scale, height: height / scale },
      };
    },
    fit({ width, height }) {
      const resolution = Math.min(devicePixelRatio, SHARPEST);
      if (width === size.width && height === size.height && resolution === size.resolution) return;
      size = { width, height, resolution };
      renderer.resize(width, height, resolution);
      lamp.scale.set(width, height);
    },
    begin(scene, now, still) {
      frame.fit(scene.view);
      const info = frame.look(scene, now, still);
      last = now;
      sky.update(scene.when, info);
      return info;
    },
    end({ camera: { scale, x, y } }) {
      world.scale.set(scale);
      world.position.set(x, y);
      timing.measure('screen', paint);
    },
    * warmUp() {
      const parts = [...[surface, drawing, glow, screen].flatMap((spot) => spot.children.flatMap((layer) => layer.children)), lamp];
      for (const part of parts) {
        const others = parts.filter((other) => other !== part && other !== part.mask && other.visible);
        for (const other of others) other.visible = false;
        try {
          paint();
        } finally {
          for (const other of others) other.visible = true;
        }
        yield;
      }
    },
    destroy() {
      const { geometry, shader } = lamp;
      lamp.destroy();
      shader!.destroy();
      geometry.destroy(true);
      timing.destroy();
    },
  };
  return frame;
}
