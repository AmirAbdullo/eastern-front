import { kitOf, type ModelType } from '../../../data/equipment';
import { roundels, tankSigns } from '../../../data/look';
import { rgb, both, box, slab, tube, type Mesh, type Paint } from './mesh';
import { plain, STEEL, tint, type Model } from './model';
import { planeMesh, planeModel } from './planes';
import { shipModel } from './ships';
import { tankModel } from './tanks';
import { armsMesh, gunMesh, gunModel, squadModel, type Clothes } from './troops';

const spotted = (color: string, patches?: string): Paint => ({ color: rgb(color), ...(patches && { patches: rgb(patches) }) });

function clothesOf(nation: string): Clothes {
  const { helmet, uniform } = kitOf(nation);
  return { helmet, uniform: plain(uniform), helmetPaint: tint(plain(uniform), helmet === 'cap' ? -0.1 : -0.24) };
}

const makers: Record<ModelType, (nation: string) => Model> = {
  infantry: (nation) => squadModel(clothesOf(nation)),
  tank: (nation) => tankModel(kitOf(nation).tank, spotted(kitOf(nation).armor, kitOf(nation).patches), tankSigns[nation]),
  artillery: (nation) => gunModel(kitOf(nation).gun, spotted(kitOf(nation).armor, kitOf(nation).patches), clothesOf(nation)),
  air: (nation) => planeModel(kitOf(nation).plane, spotted(kitOf(nation).wings, kitOf(nation).wingPatches), roundels[nation]),
  ship: (nation) => shipModel(kitOf(nation).ship, plain(kitOf(nation).hull)),
};

const built = new Map<string, Model>();
/** The model for the units of a country. It is built once. */
export function modelOf(type: string, nation: string): Model {
  const key = `${type} ${nation}`;
  let model = built.get(key);
  if (!model) {
    const maker = makers[type as ModelType];
    if (!maker) throw new Error(`No model for "${type}"`);
    built.set(key, model = maker(nation));
  }
  return model;
}

/** Two halls with slanted roofs and a chimney. */
function factory(): Mesh {
  const [brick, roof, light] = [plain('#9c5f46'), plain('#6c6f70'), plain('#dcd2b4')];
  return [
    ...[-2.2, 0, 2.2].flatMap((x) => [
      ...box([x, 0, 0], [2.2, 4.4, 1.7], brick),
      ...slab([[x - 1.1, -2.2], [x + 1.1, -2.2], [x + 1.1, 2.2], [x - 1.1, 2.2]], 1.7, 2.7, roof, [[x - 1.1, -2.2], [x - 0.9, -2.2], [x - 0.9, 2.2], [x - 1.1, 2.2]]),
      ...box([x, 2.21, 0.5], [1.3, 0.04, 0.75], light),
    ]),
    ...tube([3.9, -1.2, 0], [3.9, -1.2, 5], 0.45, brick, 0.32, 10),
    ...tube([3.9, -1.2, 4.6], [3.9, -1.2, 4.8], 0.42, light, 0.42, 10),
    ...both((s) => box([4.6, s * 1.4 + 1, 0], [1, 0.8, 0.6], STEEL)),
  ];
}

/** What a production line makes, as it leaves the factory. */
export function productMesh(line: string, nation: string): Mesh {
  const kit = kitOf(nation);
  switch (line) {
    case 'guns': return armsMesh(kit.helmet, clothesOf(nation).helmetPaint);
    case 'artillery': return gunMesh(kit.gun, spotted(kit.armor, kit.patches)).mesh;
    case 'tanks': return modelOf('tank', nation).poses[0]!;
    case 'planes': return planeMesh(kit.plane, spotted(kit.wings, kit.wingPatches), roundels[nation]);
    default: return factory();
  }
}
