import { describe, expect, it } from 'vitest';
import { kitOf, modelTypes } from '../../../data/equipment';
import { flags } from '../../../data/flags';
import { lineLook } from '../../../data/look';
import { ruleset } from '../../../data/ruleset';
import { bake, type Picture } from './bake';
import { modelOf, productMesh } from './index';
import { bakeJob } from './job';
import { box, dot, place, type Mesh } from './mesh';

const majors = ['germany', 'ussr', 'uk', 'usa', 'france', 'italy', 'japan'];
const solid = ({ data, width, x, y }: Picture): Set<string> => {
  const found = new Set<string>();
  for (let i = 0; i < data.length / 4; i++) if (data[i * 4 + 3]! > 200) found.add(`${(i % width) - Math.round(x)} ${Math.floor(i / width) - Math.round(y)}`);
  return found;
};
/** How much of two shapes is not shared, from 0 to 1. */
const difference = (a: Set<string>, b: Set<string>): number => {
  const shared = [...a].filter((spot) => b.has(spot)).length;
  return 1 - shared / (a.size + b.size - shared);
};
const flat = (mesh: Mesh, heading = 0) => solid(bake(mesh, { heading, scale: 8, shadow: false }));

describe('models', () => {
  it('has one for every unit type in the rules, for every country', () => {
    for (const type of Object.keys(ruleset.unitTypes)) expect(modelTypes).toContain(type);
    for (const nation of Object.keys(flags)) {
      for (const type of modelTypes) {
        const { poses, wreck, muzzles } = modelOf(type, nation);
        expect(poses.length, `${nation} ${type}`).toBeGreaterThan(0);
        for (const mesh of [...poses, wreck]) {
          expect(mesh.length).toBeGreaterThan(20);
          expect(mesh.every(({ points, normal }) => [...points.flat(), ...normal].every(Number.isFinite))).toBe(true);
        }
        expect(muzzles.length).toBeGreaterThan(0);
      }
    }
  }, 20_000);

  it('gives the great powers tanks, guns and planes of their own', () => {
    for (const part of ['tank', 'plane'] as const) expect(new Set(majors.map((nation) => kitOf(nation)[part])).size).toBe(majors.length);
    for (const type of ['tank', 'artillery', 'air']) {
      const shapes = ['germany', 'ussr', 'uk', 'usa', 'japan'].map((nation) => flat(modelOf(type, nation).poses[0]!));
      shapes.forEach((a, i) => shapes.slice(i + 1).forEach((b) => expect(difference(a, b)).toBeGreaterThan(0.08)));
    }
  });

  it('tells the types apart by their outline alone', () => {
    const shapes = modelTypes.map((type) => flat(modelOf(type, 'ussr').poses[0]!, 22));
    shapes.forEach((a, i) => shapes.slice(i + 1).forEach((b) => expect(difference(a, b)).toBeGreaterThan(0.35)));
  });

  it('has a picture for every production line', () => {
    for (const line of Object.keys(lineLook)) {
      for (const nation of majors) expect(productMesh(line, nation).length).toBeGreaterThan(20);
    }
  });
});

describe('baking', () => {
  const block = place(box([0, 0, 0], [4, 1, 1], { color: [200, 100, 50] }), {});

  it('makes the same picture every time', () => {
    const job = { what: 'tank', nation: 'ussr', pose: 0, heading: 45, scale: 6 } as const;
    expect(bakeJob(job)).toEqual(bakeJob(job));
  });

  it('turns models on the ground: right, then down', () => {
    const right = bake(block, { heading: 0, scale: 10, shadow: false });
    const down = bake(block, { heading: 90, scale: 10, shadow: false });
    expect(right.width).toBeGreaterThan(right.height);
    expect(down.height).toBeGreaterThan(down.width);
  });

  it('keeps every normal on the outside', () => {
    for (const { points, normal } of block) {
      const middle = points[0]!.map((_, axis) => points.reduce((sum, point) => sum + point[axis]!, 0) / points.length);
      expect(dot(normal, [middle[0]!, middle[1]!, middle[2]! - 0.5])).toBeGreaterThan(0);
    }
  });

  it('throws a shadow only when asked to', () => {
    const faint = (picture: Picture) => picture.data.filter((value, i) => i % 4 === 3 && value > 20 && value < 130).length;
    expect(faint(bake(block, { heading: 0, scale: 10 }))).toBeGreaterThan(faint(bake(block, { heading: 0, scale: 10, shadow: false })) + 20);
  });
});
