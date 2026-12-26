import { Buffer, BufferUsage, Container, Geometry, UniformGroup } from 'pixi.js';
import { loadScenery, type Place } from '../../../data/map/scenery';
import { areEnemies } from '../../core/campaign/world';
import type { Point } from '../../core/hex';
import { boundsOf, boxAround, isInside } from '../outline';
import type { ProvinceShape, WorldShapes } from '../regionShapes';
import type { WorldScene } from '../worldView';
import type { Area, MapLayer } from './frame';
import { chain, ribbons } from './geometry';
import type { GroundShapes } from './ground';
import type { Pictures } from './pictures';
import { CATCH, DIE, fireLineProgram, flameProgram, lightProgram, smokeProgram } from './shaders/fire';
import type { Step } from './steps';
import { LINE_CORNER } from './triangles';
import { discard, f32, meshOf, vec, WHOLE, type Basis, type MapMesh, type Spot } from './view';

/*
 * What burns on the map: fronts, battles with fires and smoke, and at night the lights of towns. (Package C, with
 * shaders/fire.ts.) A battle burns, and so do the fronts around it. A front where nobody fights only glows here and there. So the
 * eye finds the places where something happens before it reads a single number.
 *
 * In a fast war a battle may be over after a tenth of a second. So each fire takes a moment to catch, and burns down where its battle
 * has ended. The shader works that out from two times. Here something only happens when a battle or a front is new.
 */

/* ---------- Where it burns ---------- */

/** What burns: `flameProgram` draws each of them in its own way. The last one is no fire but the flash of a gun. */
export const KINDS = { pyre: 0, grass: 1, house: 2, embers: 3, gun: 4 } as const;

export interface Fire {
  readonly at: Point;
  /** 0 to 1. From far away there is only room for the lowest ones. */
  readonly rank: number;
  /** How much larger than others. */
  readonly size: number;
  /** 0 to 1, different for each. */
  readonly seed: number;
  readonly kind: (typeof KINDS)[keyof typeof KINDS];
  /** It burns where the front is at least this hot, from 0 to 1, */
  readonly from: number;
  /** and no hotter than this. */
  readonly to: number;
}

const part = (value: number): number => value - Math.floor(value);
/** A number from 0 to 1 that is always the same for the same place. */
const chance = ({ x, y }: Point, which = 0): number => part(Math.sin(x * 12.9898 + y * 78.233 + which * 37.719) * 43758.5453);
/** The golden ratio spreads ranks so evenly that those below any number lie at even distances. */
const GOLDEN = 0.618034;

/** Map units from one group of fires on a front to the next. The ground between them is only scorched. */
const APART = 40;
/** The fires of a group from the first one, which shows from far away: how large they are, and how much that differs. */
const GROUP: readonly (readonly [size: number, more: number])[] = [[1.1, 0.5], [0.7, 0.3], [0.55, 0.25], [0.45, 0.2], [0.4, 0.15]];
/** How far they are from the middle of their group along the line and beside it, in map units. */
const SPREAD = [15, 9] as const;
/** Where nobody fights, one group in so many smolders. */
const CALM = 0.22;
/** A battle heats the fronts around it as far as this, in map units beyond half the width of its province. */
const HEAT = 70;

/** How hot it is at a spot, from 0 to 1: how close it is to a battle, and how much of that burns. */
export function heatFrom(battles: readonly { readonly at: Point; readonly reach: number; readonly strong?: number }[]): (x: number, y: number) => number {
  // This runs for every corner of every front, and most of them are far away from any battle.
  const all = battles.map(({ at, reach, strong = 1 }) => ({ at, reach, strong, end: (reach + HEAT) ** 2 }));
  return (x, y) => {
    let most = 0;
    for (const { at, reach, strong, end } of all) {
      const far = (x - at.x) ** 2 + (y - at.y) ** 2;
      if (far >= end) continue;
      const near = Math.min(1 - (Math.sqrt(far) - reach) / HEAT, 1);
      most = Math.max(most, near * near * (3 - 2 * near) * strong);
    }
    return most;
  };
}

const { pyre, grass, house, embers, gun } = KINDS;

/** Some fires around a spot, a large one first. `way` is where the line goes there, as a vector of length 1. */
function groupAt(on: Point, way: Point, order: number, always: boolean): Fire[] {
  const fires = GROUP.map(([size, more], i): Fire => {
    const pick = chance(on, i * 7 + 1);
    // The first one lies close to the line, and the others around it.
    const [along, aside] = [(chance(on, i * 7 + 2) * 2 - 1) * SPREAD[0] * (i === 0 ? 0.3 : 1), (chance(on, i * 7 + 3) * 2 - 1) * SPREAD[1] * (i === 0 ? 0.6 : 1)];
    const kind = i === 0 ? (pick < 0.4 ? pyre : pick < 0.75 ? house : grass) : pick < 0.4 ? grass : pick < 0.65 ? embers : pick < 0.85 ? pyre : house;
    return {
      at: { x: on.x + way.x * along - way.y * aside, y: on.y + way.y * along + way.x * aside },
      rank: (i + order) / GROUP.length, size: size + more * chance(on, i * 7 + 4), seed: chance(on, i * 7 + 5), kind, from: always ? 0 : 0.35 + 0.5 * chance(on, i * 7 + 6), to: 1,
    };
  });
  // Guns stand some way behind the line, on both sides.
  const guns = [-1, 1].map((side): Fire => {
    const [along, aside] = [(chance(on, 50 + side) - 0.5) * APART, side * (7 + 9 * chance(on, 60 + side))];
    return {
      at: { x: on.x + way.x * along - way.y * aside, y: on.y + way.y * along + way.x * aside },
      rank: part(order + side * 0.25) * 0.5, size: 0.4 + 0.25 * chance(on, 70 + side), seed: chance(on, 80 + side), kind: gun, from: 0.5, to: 1,
    };
  });
  return [...fires, ...guns];
}

/** Fires along a stretch of border, in groups. They depend on nothing but the border, so those of one do not jump when another one moves. */
export function firesAlong(line: readonly Point[]): Fire[] {
  const fires: Fire[] = [];
  let left = APART * chance(line[0]!);
  let count = Math.floor(chance(line[0]!, 1) * 1000);
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    for (; left < long; left += APART) {
      const way = { x: (b.x - a.x) / long, y: (b.y - a.y) / long };
      const on = { x: a.x + way.x * left, y: a.y + way.y * left };
      const order = part(++count * GOLDEN);
      fires.push(...groupAt(on, way, order, false));
      if (order < CALM) fires.push({ at: on, rank: order, size: 0.45 + 0.2 * chance(on, 90), seed: chance(on, 91), kind: chance(on, 92) < 0.6 ? embers : grass, from: 0, to: 0.35 });
    }
    left -= long;
  }
  return fires;
}

/** Fires in a province that is fought over: around its town, and at a place out in the land. */
export function firesIn({ outline, center, town }: Pick<ProvinceShape, 'outline' | 'center' | 'town'>): Fire[] {
  const { width, height } = boxAround(outline);
  const spots = [town];
  for (let i = 0; spots.length < 2 && i < 40; i++) {
    const [far, turn] = [0.25 + 0.2 * chance(center, i * 3), chance(center, i * 3 + 1) * 2 * Math.PI];
    const at = { x: center.x + Math.cos(turn) * far * width, y: center.y + Math.sin(turn) * far * height };
    // Two groups at one place would only be a blot.
    if (isInside(outline, at) && Math.hypot(at.x - town.x, at.y - town.y) > APART * 0.8) spots.push(at);
  }
  return spots.flatMap((spot, i) => {
    const turn = chance(spot, 40) * Math.PI;
    // The town burns first.
    return groupAt(spot, { x: Math.cos(turn), y: Math.sin(turn) }, i * 0.5, true).filter(({ at, kind }) => kind !== gun && isInside(outline, at));
  });
}

/** Of each size of `Place`: how far its lights reach, in map units, and how many they are. */
const LIGHTS: readonly (readonly [reach: number, count: number])[] = [[1.8, 2], [3, 4], [5, 10], [7.2, 20], [9.8, 36], [13, 60]];
/** From these scales on the first light of a town of each size shows. */
const FIRST = [0.75, 0.45, 0.24, 0.1, 0.05, 0.05];
/** So many pixels lie between two lights of a town, or it would only be a blot. */
const BETWEEN = 3.2;

export interface Light {
  readonly at: Point;
  readonly from: number;
  readonly bright: number;
  readonly seed: number;
}

/** The lights of towns, dense in the middle, and stretched along the rail or the river. None where `isWet` says that a light would be in the water. */
export const lightsOf = (places: readonly Place[], isWet: (light: Point, town: Point) => boolean = () => false): Light[] => places.flatMap(({ at, size, turn }) => {
  const [reach, count] = LIGHTS[size]!;
  const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  return Array.from({ length: count }, (_, i): Light => {
    // In a spiral no two of them ever come close to each other.
    const [far, way] = [i === 0 ? 0 : reach * Math.sqrt((i + 0.4 * (chance(at, i) - 0.5)) / count), i * 2.39996 + chance(at) * 6.28];
    const [along, aside] = [Math.cos(way) * far * 1.25, Math.sin(way) * far * 0.75];
    const apart = reach / Math.sqrt(count);
    return {
      at: { x: at.x + along * cos - aside * sin, y: at.y + along * sin + aside * cos },
      from: i === 0 ? FIRST[size]! : Math.max(FIRST[size]!, (BETWEEN * (0.6 + (0.4 * i) / count)) / apart),
      bright: (0.55 + size * 0.09) * (1 - (0.45 * far) / reach), seed: chance(at, i + 50),
    };
  }).filter((light, i) => i === 0 || !isWet(light.at, at));
});

/** Larger than the largest town reaches, in map units, so that all coasts near a town are in the cells around it. */
const CELL = 24;
/** Closer to a coast than this, a light would shine on the water as well. */
const SHORE = 0.4;

/**
 * Whether a light is in the water. All towns are on land, so it is there when the way from its town crosses a coast once, or three
 * times. That only takes the coasts nearby, while asking whether a spot is inside of all of Asia takes thousands of steps.
 */
export function* waterNear(places: readonly Pick<Place, 'at'>[], coasts: readonly (readonly Point[])[]): Generator<Step, (light: Point, town: Point) => boolean> {
  type Piece = readonly [Point, Point];
  const cellOf = (x: number, y: number): number => Math.floor(x / CELL) * 4096 + Math.floor(y / CELL);
  const near = new Map<number, Piece[]>(places.map(({ at }) => [cellOf(at.x, at.y), []]));
  let count = 0;
  for (const ring of coasts) {
    let a = ring.at(-1)!;
    for (const b of ring) {
      if (++count % 2000 === 0) yield;
      const [left, right, top, bottom] = [Math.min(a.x, b.x) - CELL, Math.max(a.x, b.x) + CELL, Math.min(a.y, b.y) - CELL, Math.max(a.y, b.y) + CELL];
      for (let x = left; x < right + CELL; x += CELL) for (let y = top; y < bottom + CELL; y += CELL) near.get(cellOf(x, y))?.push([a, b]);
      a = b;
    }
  }
  /** On which side of the line from a to b a point is */
  const side = (a: Point, b: Point, { x, y }: Point): boolean => (b.x - a.x) * (y - a.y) > (b.y - a.y) * (x - a.x);
  return (light, town) => {
    let wet = false;
    for (const [a, b] of near.get(cellOf(town.x, town.y)) ?? []) {
      const long = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      const share = long === 0 ? 0 : Math.min(Math.max(((light.x - a.x) * (b.x - a.x) + (light.y - a.y) * (b.y - a.y)) / long, 0), 1);
      if (Math.hypot(light.x - a.x - (b.x - a.x) * share, light.y - a.y - (b.y - a.y) * share) < SHORE) return true;
      if (side(a, b, light) !== side(a, b, town) && side(light, town, a) !== side(light, town, b)) wet = !wet;
    }
    return wet;
  };
}

/** The lights of all towns on dry land. That is much to look at, so it goes in steps. */
export function* dryLights(places: readonly Place[], coasts: readonly (readonly Point[])[]): Generator<Step, Light[]> {
  const isWet = yield* waterNear(places, coasts);
  const lights: Light[] = [];
  for (let i = 0; i < places.length; i += 200) {
    for (const light of lightsOf(places.slice(i, i + 200), isWet)) lights.push(light);
    yield;
  }
  return lights;
}

/** Milliseconds of steps in one go. The pictures between them come as always. */
const GO = 4;
async function inGoes<Result>(steps: Generator<Step, Result>): Promise<Result> {
  for (let until = performance.now() + GO; ;) {
    const step = steps.next();
    if (step.done) return step.value;
    if (performance.now() < until) continue;
    await new Promise<void>((done) => { setTimeout(done); });
    until = performance.now() + GO;
  }
}

/* ---------- As triangles ---------- */

/** x, y, the corner in two numbers, `aLook` in four and `aLit` in two */
const CORNER = 10;
const SQUARE = [0, 1, 2, 0, 2, 3] as const;
/** `lit` is when it began and when it went out, in seconds since the layer was made. */
type Dot = readonly [at: Point, look: readonly [number, number, number, number], lit: readonly [from: number, to: number]];
/** Long before the layer, and longer than anybody plays. */
const [EVER, NEVER] = [-10, 1e7];

/** A square around each spot, which the shader makes as large as it wants. Without any there is one that has no size. */
function dots(all: readonly Dot[]): Geometry {
  const many = Math.max(all.length, 1);
  const corners = new Float32Array(many * 4 * CORNER);
  const triangles = new Uint32Array(many * 6);
  // Thousands of them may come at once, so no list is made for each.
  let [at, used] = [0, 0];
  for (const [i, [{ x, y }, look, lit]] of all.entries()) {
    for (let k = 0; k < 4; k++, at += CORNER) {
      corners[at] = x;
      corners[at + 1] = y;
      corners[at + 2] = k === 0 || k === 3 ? -1 : 1;
      corners[at + 3] = k < 2 ? -1 : 1;
      corners.set(look, at + 4);
      corners.set(lit, at + 8);
    }
    for (const k of SQUARE) triangles[used++] = i * 4 + k;
  }
  const buffer = new Buffer({ data: corners, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const stride = CORNER * 4;
  return new Geometry({
    attributes: {
      aPosition: { buffer, format: 'float32x2', stride, offset: 0 }, aCorner: { buffer, format: 'float32x2', stride, offset: 8 },
      aLook: { buffer, format: 'float32x4', stride, offset: 16 }, aLit: { buffer, format: 'float32x2', stride, offset: 32 },
    },
    indexBuffer: new Buffer({ data: triangles, usage: BufferUsage.INDEX | BufferUsage.COPY_DST }),
  });
}

type Box = ReturnType<typeof boundsOf>;

/** Whether any of it is in the view, with some room around for halos. */
const isSeen = ({ left, top, width, height }: Area, box: Box, room: number): boolean =>
  box.x + box.width > left - room && box.x < left + width + room && box.y + box.height > top - room && box.y < top + height + room;

/* ---------- The layer ---------- */

/** Fronts and battles change several times a second in a fast war. Nobody sees fires move that often. */
const EVERY = 250;
/** From this scale on, fires keep their size on the screen, as pieces do. */
const NEAR = 1.9;
/** So quickly the flames come to rest when somebody stops the clock, in milliseconds. */
const CALMS = 300;

const limit = (value: number): number => Math.min(Math.max(value, 0), 1);
const smooth = (from: number, to: number, x: number): number => {
  const share = limit((x - from) / (to - from));
  return share * share * (3 - 2 * share);
};

/** A fire burns on for so many seconds before it begins to go out. In a fast war the next battle at the same place often comes sooner. */
const LINGER = 0.35;

/** Something that burns, with the times for `strength` of shaders/fire.ts. Both are changed when it goes out or is lit again. */
interface Lit { from: number; to: number }

/**
 * Lights what is new, lets what is no longer wanted go out, and forgets what has burned down. What is lit again while it goes out
 * catches from where it was, so nothing ever jumps. With `atOnce` nobody sees any of it.
 */
export function tend<Key, Value extends Lit>(burning: Map<Key, Value>, wanted: ReadonlyMap<Key, (lit: Lit) => Value>, now: number, atOnce: boolean): void {
  for (const [key, one] of burning) {
    if (wanted.has(key)) {
      if (one.to !== NEVER) [one.from, one.to] = [now - CATCH * limit(1 - (now - one.to) / DIE) * limit((now - one.from) / CATCH), NEVER];
    } else if (atOnce || now - one.to >= DIE) burning.delete(key);
    else if (one.to === NEVER) one.to = now + LINGER;
  }
  for (const [key, make] of wanted) if (!burning.has(key)) burning.set(key, make({ from: atOnce ? EVER : now, to: NEVER }));
}

/** `edges` are those of the ground. One for each map, above all other layers of it. */
export function createFire(basis: Basis, { edges }: Pick<GroundShapes, 'edges'>, { noise, coast }: Pictures): MapLayer {
  const { shapes, drawing } = basis;
  // Without `post` there is no light around fires and nothing that burns in every frame. Then they are a part of the drawing.
  const [flames, glow, onto] = [new Container(), new Container(), new Container()];
  /** The same shape twice: with sharp edges onto the picture, and soft into the target that the halo is made from. */
  const [sharp, soft] = [0, 1].map((uSoft) => new UniformGroup({
    uSoft: f32(uSoft), uWide: f32(10), uSize: f32(1), uShare: f32(1), uShine: f32(1), uThick: f32(0), uFar: f32(0), uGuns: f32(0), uClock: f32(0), uNow: f32(0), uWarm: f32(9), uBend: f32(0), uHalf: vec(1, 1),
  })) as [UniformGroup, UniformGroup];
  const both = (geometry: Geometry, program: Parameters<typeof meshOf>[1]): [MapMesh, MapMesh] => {
    const pair = ([[drawing, sharp], [basis.glow, soft]] as [Spot, UniformGroup][]).map(([{ shared }, fire]) => meshOf(geometry, program, { ...shared, fire, uNoise: noise, uCoast: coast })) as [MapMesh, MapMesh];
    pair[1].blendMode = 'add';
    return pair;
  };
  const lines = both(ribbons([]).geometry, fireLineProgram());
  const fires = both(dots([]), flameProgram());
  const lights = both(dots([]), lightProgram());
  const smoke = meshOf(dots([]), smokeProgram(), { ...drawing.shared, fire: sharp, uNoise: noise, uCoast: coast });
  flames.addChild(lights[0], lines[0], fires[0], smoke);
  glow.addChild(lights[1], lines[1], fires[1]);

  function take([one, other]: readonly [MapMesh, MapMesh?], geometry: Geometry): void {
    const old = one.geometry;
    one.geometry = geometry;
    if (other) other.geometry = geometry;
    old.destroy(true);
  }

  /** For each border and each province the fires that would be there, as soon as somebody asks. */
  const along = new Map<number, Fire[]>();
  const inside = new Map<string, Fire[]>();
  const known = <Key, Value>(all: Map<Key, Value>, key: Key, make: () => Value): Value => {
    if (!all.has(key)) all.set(key, make());
    return all.get(key)!;
  };

  let seen: readonly unknown[] = [];
  let since = -Infinity;
  /** When the layer was made and how long its flames have moved, in milliseconds, and when something last caught or went out, in seconds since then. */
  let [born, clock, changed]: [number | null, number, number] = [null, 0, -Infinity];
  /** From 0 to 1: how fast the flames move. They come to rest with the clock of the campaign. */
  let pace = 0;
  /** Which part of the map each front takes, and the battles with the fires that burn right now. */
  let fronts: Box[] = [];
  /** The line goes from the heat that a battle `was` giving to its `goal`. */
  const battles = new Map<string, Lit & { readonly at: Point; readonly reach: number; readonly box: Box; was: number; goal: number }>();
  const burning = new Map<string, Lit & { readonly fire: Fire }>();

  /** The numbers of the borders that are a front, and the provinces that are fought over. */
  let [front, fought] = ['', ''];

  /** Makes only what is new: a battle goes on for weeks at the same place, while its numbers change all the time. Returns whether anything was. */
  function kindle({ state }: WorldScene, now: number, atOnce: boolean): boolean {
    const { holders: held } = state;
    const enemies = edges.flatMap(({ id, to, line }, i) => (to !== null && held[id] !== held[to] && areEnemies(state, held[id]!, held[to]!) ? [{ i, line }] : []));
    const is = [enemies.map(({ i }) => i).join(), Object.keys(state.battles).toSorted().join()] as const;
    const [isNewFront, isNewFight] = [is[0] !== front, is[1] !== fought];
    if (!isNewFront && !isNewFight) return false;
    [front, fought] = is;
    // How hot it is right now, before anything changes, and how hot it is going to be
    for (const one of battles.values()) one.was += (one.goal - one.was) * limit((now - changed) / (one.was < one.goal ? CATCH : DIE));
    const heatBefore = heatFrom([...battles.values()].map((one) => ({ ...one, strong: one.was })));
    tend(battles, new Map(Object.keys(state.battles).map((id) => [id, (lit) => {
      const { center, outline } = shapes.provinces.get(id)!;
      const box = boxAround(outline);
      return { ...lit, at: center, reach: (box.width + box.height) / 4, box, was: 0, goal: 1 };
    }])), now, atOnce);
    for (const one of battles.values()) one.goal = one.to === NEVER ? 1 : 0;
    const heatAt = heatFrom([...battles.values()].filter(({ goal }) => goal === 1));
    if (isNewFront) {
      const chains = chain(enemies.map(({ line }) => line));
      fronts = chains.map(boundsOf);
      take(lines, ribbons(chains.map((points) => ({ points }))).geometry);
    }
    const buffer = lines[0].geometry.getBuffer('aPosition');
    const corners = buffer.data as Float32Array;
    // The two corners at each point are at the same spot. The shader goes from `aShare` to `aValue`.
    for (let at = 0; at < corners.length; at += LINE_CORNER * 2) {
      const [x, y] = [corners[at]!, corners[at + 1]!];
      const heat = heatAt(x, y);
      corners[at + 6] = corners[at + 6 + LINE_CORNER] = heat;
      corners[at + 7] = corners[at + 7 + LINE_CORNER] = atOnce ? heat : heatBefore(x, y);
    }
    buffer.update();
    const wanted = new Map<string, (lit: Lit) => Lit & { readonly fire: Fire }>();
    for (const id of Object.keys(state.battles)) for (const [i, fire] of known(inside, id, () => firesIn(shapes.provinces.get(id)!)).entries()) wanted.set(`${id} ${i}`, (lit) => ({ ...lit, fire }));
    for (const { i, line } of enemies) for (const [k, fire] of known(along, i, () => firesAlong(line)).entries()) {
      const heat = heatAt(fire.at.x, fire.at.y);
      if (heat >= fire.from && heat <= fire.to) wanted.set(`${i} ${k}`, (lit) => ({ ...lit, fire }));
    }
    tend(burning, wanted, now, atOnce);
    // Whoever is further down stands in front.
    const all = [...burning.values()].toSorted((a, b) => a.fire.at.y - b.fire.at.y);
    const dotOf = ({ fire: { at, rank, size, seed, kind }, from, to }: (typeof all)[number]): Dot => [at, [rank, size, seed, kind], [from, to]];
    take(fires, dots(all.map(dotOf)));
    // Grass and embers have hardly any.
    take([smoke], dots(all.filter(({ fire: { kind, size } }) => size > 0.65 && (kind === pyre || kind === house)).map(dotOf)));
    return true;
  }

  /** The towns of the whole world, or null as long as nobody asked for them. */
  let places: 'coming' | 'there' | null = null;
  function askForPlaces({ origin, width, height }: WorldShapes): void {
    places = 'coming';
    void loadScenery().then(({ places: all }) => all, () => []).then((all) => {
      const own = all.map((place) => ({ ...place, at: { x: place.at.x - origin.x, y: place.at.y - origin.y } })).filter(({ at: { x, y } }) => x > 0 && y > 0 && x < width && y < height);
      return inGoes(dryLights(own, basis.coasts));
    }).then((all) => {
      // The map may be gone by now.
      if (lights[0].destroyed) return;
      take(lights, dots(all.map(({ at, from, bright, seed }): Dot => [at, [from, bright, seed, 0], [EVER, NEVER]])));
      places = 'there';
    });
  }

  return {
    flames,
    glow,
    drawing: onto,
    update(scene, { area, graphics: { post }, now, passed, still, sky, pixel }) {
      const { state, camera: { scale, bend }, view, when } = scene;
      born ??= now;
      const seconds = (now - born) / 1000;
      const spot = post ? flames : onto;
      const isMoved = fires[0].parent !== spot;
      if (isMoved) spot.addChild(lines[0], fires[0], smoke);
      const wanted = [state.holders, state.wars, state.battles];
      const isOld = wanted.some((one, i) => one !== seen[i]);
      const isTime = still || now - since > EVERY || seen.length === 0;
      if (isOld && isTime) {
        // Whoever opens a map finds its fires burning.
        if (kindle(scene, seconds, still || seen.length === 0)) changed = seconds;
        [seen, since] = [wanted, now];
      }
      // A little longer than that, so that the last picture is the one without them.
      const isChanging = !still && seconds - changed < LINGER + DIE + 0.1;

      // The title has an hour of its own. It never loads the towns, and its hour is one of the day.
      const isDark = post && when.hour === undefined && [0, 0.25, 0.5, 0.75, 1].some((share) => sky.night((area.left + area.width * share + shapes.origin.x) / WHOLE.width) > 0.1);
      if (isDark && places === null) askForPlaces(shapes);

      const near = Math.min(scale, NEAR);
      const room = 60 * pixel;
      const [hasFront, hasFight] = [fronts.some((sides) => isSeen(area, sides, room)), [...battles.values()].some(({ box }) => isSeen(area, box, room))];
      const isThick = post ? 0.78 * smooth(0.35, 0.8, scale) : 0;
      for (const mesh of lines) mesh.visible = hasFront;
      for (const mesh of fires) mesh.visible = hasFront || hasFight;
      for (const mesh of lights) mesh.visible = isDark && places === 'there';
      smoke.visible = hasFight && isThick > 0;
      flames.visible = glow.visible = post && (hasFront || hasFight || lights[0].visible);

      // While the clock of the campaign stands still, so do the flames. In the drawing nothing moves by itself at all.
      const goes = post && !still && (when.running || when.hour !== undefined);
      pace = still || !post ? 0 : limit(pace + ((goes ? 1 : -1) * passed) / CALMS);
      clock = still || !post ? 0 : clock + passed * pace;

      const large = Math.max((near / 0.8) ** 0.8, 0.7);
      for (const { uniforms } of [sharp, soft]) {
        uniforms.uSize = large;
        // The line stays thin, whatever the zoom.
        uniforms.uWide = (uniforms.uSoft ? 7 : 13) * Math.sqrt(large);
        // So many of all fires that two of a group are about 30 pixels from each other
        uniforms.uShare = Math.min(Math.max((APART * scale) / GROUP.length / 30, 0.05), 1);
        // From far away a battle is only as large as its halo, and with a strong one it would be an orange spot on the land.
        uniforms.uShine = 0.45 + 0.65 * smooth(0.2, 0.7, scale);
        uniforms.uFar = 1 - smooth(0.2, 0.45, scale);
        uniforms.uThick = isThick;
        [uniforms.uClock, uniforms.uNow, uniforms.uWarm, uniforms.uGuns] = [clock / 1000, still ? NEVER / 2 : seconds, still ? DIE : seconds - changed, pace * smooth(0.5, 0.8, scale)];
      }
      // The halo is bent later, with the rest of the picture, and so is the drawing. What is drawn onto that has to bend by itself.
      sharp.uniforms.uBend = post ? bend : 0;
      (sharp.uniforms.uHalf as Float32Array).set([view.width / 2, view.height / 2]);
      return { more: (isOld && !isTime) || isChanging, drawing: isMoved || (!post && isChanging) };
    },
    destroy: () => discard([flames, glow, onto], basis),
  };
}
