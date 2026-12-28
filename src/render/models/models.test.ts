import { describe, expect, it } from 'vitest';
import { kitOf, modelTypes } from '../../../data/equipment';
import { countries } from '../../../data/flags';
import { lineLook, roundels, tankSigns } from '../../../data/look';
import { ruleset } from '../../../data/ruleset';
import { bake, type Picture } from './bake';
import { modelOf, productMesh } from './index';
import { bakeJob } from './job';
import { box, dot, place, type Mesh } from './mesh';
import { colorOf, layersFor, sign } from './signs';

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
    for (const nation of countries) {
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

describe('signs', () => {
  /** The middles of the signs on a model, as numbers of different signs. */
  const signsOf = (mesh: Mesh) => new Set(mesh.flatMap(({ mark }) => (mark?.middle ? [mark.sign] : [])));

  it('are on both wings and both sides of a plane, and on both sides of a tank', () => {
    for (const nation of countries) {
      const { leftWingOnly } = roundels[nation] ?? {};
      expect(signsOf(modelOf('air', nation).poses[0]!).size, nation).toBe(roundels[nation] ? (leftWingOnly ? 3 : 4) : 0);
      expect(signsOf(productMesh('planes', nation)).size, nation).toBe(roundels[nation] ? (leftWingOnly ? 3 : 4) : 0);
      expect(signsOf(modelOf('tank', nation).poses[0]!).size, nation).toBe(tankSigns[nation] ? 2 : 0);
      for (const type of modelTypes) expect(signsOf(modelOf(type, nation).wreck).size).toBe(0);
    }
  });

  it('are never on the fin or the tail', () => {
    for (const nation of Object.keys(roundels)) {
      const tail = productMesh('planes', nation).filter(({ points }) => points.every(([x]) => x < -3.4));
      expect(tail.length).toBeGreaterThan(5);
      expect(tail.every(({ mark }) => !mark), nation).toBe(true);
    }
  });

  it('look the same in a mirror, as a swastika never does', () => {
    // The checkerboard of Poland does not, but it has no arms.
    const all = [...Object.entries(roundels).filter(([nation]) => nation !== 'poland').map(([, { layers }]) => layers), ...Object.values(tankSigns)];
    for (const layers of all) {
      for (let i = 0; i < 400; i++) {
        const [x, y] = [((i % 20) + 0.53) / 20, Math.floor(i / 20) / 10 - 0.957];
        expect(colorOf(layers, -x, y)).toBe(colorOf(layers, x, y));
      }
    }
  });

  it('get simpler and then disappear as they get smaller', () => {
    const cross = roundels.germany!.layers;
    expect(layersFor(cross, 30)).toHaveLength(3);
    expect(layersFor(cross, 6)).toHaveLength(2);
    expect(layersFor(cross, 3)).toHaveLength(0);
    expect(layersFor(cross, 6, 18)).toHaveLength(0);
    expect(layersFor(cross, 12, 36)).toHaveLength(3);
    expect(layersFor(roundels.uk!.layers, 3.5)).toHaveLength(3);
  });

  it('turn with the model and stay on their side', () => {
    const paint = { color: [90, 90, 90] } as const;
    const spot = { at: [1, 0, 0], right: [0, 1, 0], up: [1, 0, 0], out: [0, 0, 1], half: 0.8 } as const;
    const plate = sign(box([0, 0, 0], [4, 4, 0.2], paint), [{ shape: 'disc', size: 1, color: '#ff0000' }], spot);
    const redAt = (heading: number): readonly [number, number] => {
      const { data, width, x, y } = bake(plate, { heading, scale: 12, shadow: false });
      const red = Array.from({ length: data.length / 4 }, (_, i) => i).filter((i) => data[i * 4]! > 150 && data[i * 4 + 1]! < 40);
      expect(red.length).toBeGreaterThan(50);
      return [red.reduce((sum, i) => sum + (i % width) - x, 0) / red.length, red.reduce((sum, i) => sum + Math.floor(i / width) - y, 0) / red.length];
    };
    expect(redAt(0)[0]).toBeGreaterThan(8);
    expect(redAt(180)[0]).toBeLessThan(-8);
    expect(redAt(90)[1]).toBeGreaterThan(redAt(270)[1] + 8);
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
