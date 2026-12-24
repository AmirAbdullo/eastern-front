/**
 * What the troops of each country look like: which design they use, and in which colors. The rules never read this
 * file. Countries without an industry of their own use what they had at the time, or something close to it.
 */
export type TankDesign = 't34' | 'panzer4' | 'sherman' | 'churchill' | 'somua' | 'm13' | 'chiha' | 'vickers';
export type Helmet = 'ssh40' | 'stahlhelm' | 'm1' | 'brodie' | 'adrian' | 'm33' | 'type90' | 'cap';
export type GunDesign = 'zis3' | 'lefh18' | 'm2a1' | 'pounder25' | 'canon75' | 'type90gun';
export type PlaneDesign = 'il2' | 'ju87' | 'p47' | 'spitfire' | 'd520' | 'c202' | 'zero' | 'pzl23';
export type ShipDesign = 'tall' | 'long' | 'twin' | 'pagoda';

export type Rifle = 'mosin' | 'kar98' | 'garand' | 'enfield' | 'mas36' | 'carcano' | 'arisaka' | 'mauser';

export interface Kit {
  readonly rifle: Rifle;
  readonly tank: TankDesign;
  readonly helmet: Helmet;
  readonly gun: GunDesign;
  readonly plane: PlaneDesign;
  readonly ship: ShipDesign;
  /** Paint of vehicles and guns, and the patches over it. */
  readonly armor: string;
  readonly patches?: string;
  readonly uniform: string;
  /** Planes from above. */
  readonly wings: string;
  readonly wingPatches?: string;
  readonly hull: string;
}

const soviet: Kit = {
  rifle: 'mosin', tank: 't34', helmet: 'ssh40', gun: 'zis3', plane: 'il2', ship: 'long',
  armor: '#5f7a38', uniform: '#a08c55', wings: '#6b7f45', wingPatches: '#4a5535', hull: '#7d8a90',
};
const german: Kit = {
  rifle: 'kar98', tank: 'panzer4', helmet: 'stahlhelm', gun: 'lefh18', plane: 'ju87', ship: 'tall',
  armor: '#8b959b', uniform: '#94a28d', wings: '#5f6f62', wingPatches: '#414f49', hull: '#8b9499',
};
const british: Kit = {
  rifle: 'enfield', tank: 'churchill', helmet: 'brodie', gun: 'pounder25', plane: 'spitfire', ship: 'tall',
  armor: '#8a7444', patches: '#4d4a2c', uniform: '#a5865a', wings: '#6f7a4c', wingPatches: '#7d6040', hull: '#8193a0',
};
const american: Kit = {
  rifle: 'garand', tank: 'sherman', helmet: 'm1', gun: 'm2a1', plane: 'p47', ship: 'twin',
  armor: '#6b6a3a', uniform: '#9a9468', wings: '#75774a', hull: '#6f8296',
};
const french: Kit = {
  rifle: 'mas36', tank: 'somua', helmet: 'adrian', gun: 'canon75', plane: 'd520', ship: 'long',
  armor: '#5f8070', patches: '#947c48', uniform: '#7a8798', wings: '#6b7f88', wingPatches: '#7a6a48', hull: '#93a0a4',
};
const italian: Kit = {
  rifle: 'carcano', tank: 'm13', helmet: 'm33', gun: 'canon75', plane: 'c202', ship: 'long',
  armor: '#b8a066', patches: '#75804a', uniform: '#8a9474', wings: '#ad9a68', wingPatches: '#6a7a48', hull: '#a3a8a2',
};
const japanese: Kit = {
  rifle: 'arisaka', tank: 'chiha', helmet: 'type90', gun: 'type90gun', plane: 'zero', ship: 'pagoda',
  armor: '#a88f4e', patches: '#67592e', uniform: '#b89a58', wings: '#a4a890', hull: '#76808a',
};
/** What was sold all over the world between the wars. */
const bought: Kit = {
  rifle: 'mauser', tank: 'vickers', helmet: 'adrian', gun: 'canon75', plane: 'pzl23', ship: 'long',
  armor: '#85855a', patches: '#5f5636', uniform: '#8a8562', wings: '#7f8458', hull: '#8f9a9c',
};

const kits: Readonly<Record<string, Kit>> = {
  ussr: soviet,
  mongolia: { ...soviet, armor: '#7a7a42', uniform: '#a5834e' },
  germany: german,
  austria: { ...german, tank: 'vickers', armor: '#7f8878' },
  hungary: { ...german, tank: 'vickers', armor: '#6f7a4a', patches: '#8a6f42', uniform: '#8a7c50' },
  bulgaria: { ...german, tank: 'vickers', armor: '#84805a', uniform: '#86734e' },
  slovakia: { ...german, tank: 'vickers' },
  finland: { ...german, tank: 'vickers', armor: '#7a8078', patches: '#5c6a4a', uniform: '#8b8f8c', wings: '#66745a' },
  uk: british,
  canada: { ...british, tank: 'sherman', armor: '#7d7844', patches: undefined },
  australia: { ...british, uniform: '#ab915c', armor: '#8c8048' },
  newzealand: { ...british, uniform: '#a58c62' },
  southafrica: { ...british, uniform: '#b89a66', armor: '#a89058' },
  india: { ...british, uniform: '#b39662', armor: '#a48c56' },
  usa: american,
  brazil: { ...american, uniform: '#85906c' },
  mexico: { ...american, tank: 'vickers', uniform: '#a08e5e' },
  cuba: { ...american, tank: 'vickers', uniform: '#b0a070' },
  france: french,
  vichy: { ...french, armor: '#7d8574', patches: undefined, uniform: '#8f8a6c' },
  italy: italian,
  albania: { ...italian, uniform: '#8c8468' },
  ethiopia: { ...bought, helmet: 'cap', uniform: '#c0a878' },
  japan: japanese,
  siam: { ...japanese, helmet: 'cap', armor: '#8f8a50', patches: undefined, uniform: '#9c9468' },
  china: { ...bought, helmet: 'cap', uniform: '#8492a4', armor: '#7d8a62' },
  poland: { ...bought, helmet: 'm33', uniform: '#8b8a62' },
  portugal: { ...bought, helmet: 'brodie', uniform: '#8a9296' },
  turkey: { ...bought, uniform: '#93845a' },
  switzerland: { ...bought, helmet: 'm33', uniform: '#7c8a84', armor: '#7d8a80', patches: undefined },
  sweden: { ...bought, helmet: 'm33', uniform: '#8f959a', armor: '#768272', patches: undefined },
  netherlands: { ...bought, helmet: 'm33', uniform: '#7f8f86' },
  denmark: { ...bought, helmet: 'm33', uniform: '#94866a' },
};

export const kitOf = (nation: string): Kit => kits[nation] ?? bought;

/** The size of a map model in meters is not its real size. Men are drawn larger and ships much smaller. */
export const modelTypes = ['infantry', 'tank', 'artillery', 'air', 'ship'] as const;
export type ModelType = (typeof modelTypes)[number];
