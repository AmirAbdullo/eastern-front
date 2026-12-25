import { Container, Sprite, type Texture } from 'pixi.js';

/** Sprites that are used again in every frame, in the order in which they are asked for. */
export interface Pool {
  readonly container: Container;
  begin(): void;
  take(texture: Texture, x: number, y: number, scale: number, alpha?: number): Sprite;
  end(): void;
}

export function createPool(): Pool {
  const container = new Container();
  const sprites: Sprite[] = [];
  let used = 0;
  return {
    container,
    begin() {
      used = 0;
    },
    take(texture, x, y, scale, alpha = 1) {
      let sprite = sprites[used];
      if (!sprite) {
        sprite = new Sprite();
        sprite.anchor.set(0.5);
        sprites.push(sprite);
        container.addChild(sprite);
      }
      used++;
      sprite.texture = texture;
      sprite.position.set(x, y);
      sprite.scale.set(scale);
      sprite.rotation = 0;
      sprite.alpha = alpha;
      sprite.visible = true;
      return sprite;
    },
    end() {
      for (let i = used; i < sprites.length; i++) sprites[i]!.visible = false;
    },
  };
}
