import { bake, type Picture } from './bake';
import { modelOf, productMesh } from './index';

/** One picture to bake. */
export interface Job {
  /** A type of unit, or what a production line makes. */
  readonly what: string;
  readonly nation: string;
  /** A step of its movement, its wreck, or the product as it leaves the factory. */
  readonly pose: number | 'wreck' | 'product';
  readonly heading: number;
  readonly scale: number;
}

export function bakeJob({ what, nation, pose, heading, scale }: Job): Picture {
  const model = pose === 'product' ? null : modelOf(what, nation);
  const mesh = model ? (pose === 'wreck' ? model.wreck : model.poses[(pose as number) % model.poses.length]!) : productMesh(what, nation);
  // Ships throw no shadow on the water, and large pictures need fewer points for each pixel.
  return bake(mesh, { heading, scale, shadow: what !== 'ship', fine: scale > 26 ? 2 : 3, ink: Math.min(Math.max(scale * 0.09, 0.7), 1.8) });
}
