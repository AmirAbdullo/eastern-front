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
import { fireLineProgram, flameProgram, lightProgram, smokeProgram } from './shaders/fire';
import { LINE_CORNER } from './triangles';
import { discard, f32, meshOf, vec, WHOLE, type Basis, type MapMesh, type Spot } from './view';

/*
 * What burns on the map: fronts, battles with fires and smoke, and at night the lights of towns. (Package C, with
 * shaders/fire.ts.) A battle burns, and so do the fronts around it. A front where nobody fights only glows here and there. So the
 * eye finds the places where something happens before it reads a single number.
 */

/* ---------- Where it burns ---------- */

export interface Fire {
  readonly at: Point;
  /** 0 to 1. From far away there is only room for the lowest ones. */
  readonly rank: number;
  /** How much larger than others. */
  readonly size: number;
  /** 0 to 1, different for each. */
  readonly seed: number;
}

const part = (value: number): number => value - Math.floor(value);
/** A number from 0 to 1 that is always the same for the same place. */
const chance = ({ x, y }: Point, which = 0): number => part(Math.sin(x * 12.9898 + y * 78.233 + which * 37.719) * 43758.5453);
/** The golden ratio spreads ranks so evenly that those below any number lie at even distances. */
const GOLDEN = 0.618034;

/** Map units from one fire on a front to the next, when all of them show, and how far off the line they are at most. */
const APART = 9;
const ASIDE = 15;
/** A battle heats the fronts around it as far as this, in map units beyond half the width of its province. */
const HEAT = 70;

/** How hot it is at a spot, from 0 to 1: how close it is to a battle. */
export function heatFrom(battles: readonly { readonly at: Point; readonly reach: number }[]): (x: number, y: number) => number {
  // This runs for every corner of every front, and most of them are far away from any battle.
  const all = battles.map(({ at, reach }) => ({ at, reach, end: (reach + HEAT) ** 2 }));
  return (x, y) => {
    let most = 0;
    for (const { at, reach, end } of all) {
      const far = (x - at.x) ** 2 + (y - at.y) ** 2;
      if (far < end) most = Math.max(most, Math.min(1 - (Math.sqrt(far) - reach) / HEAT, 1));
    }
    return most * most * (3 - 2 * most);
  };
}

/** Single fires along a stretch of border. They depend on nothing but the border, so those of one do not jump when another one moves. */
export function firesAlong(line: readonly Point[]): Fire[] {
  const fires: Fire[] = [];
  let left = APART * chance(line[0]!);
  let count = Math.floor(chance(line[0]!, 1) * 1000);
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    for (; left < long; left += APART) {
      const on = { x: a.x + ((b.x - a.x) * left) / long, y: a.y + ((b.y - a.y) * left) / long };
      const [turn, off] = [chance(on, 2) * 2 * Math.PI, chance(on, 3) ** 1.5 * ASIDE];
      fires.push({ at: { x: on.x + Math.cos(turn) * off, y: on.y + Math.sin(turn) * off }, rank: part(++count * GOLDEN), size: 0.6 + 0.55 * chance(on, 4), seed: chance(on, 5) });
    }
    left -= long;
  }
  return fires;
}

const IN_BATTLE = 16;
/** Fires all over a province that is fought over, more around its middle. */
export function firesIn({ outline, center }: Pick<ProvinceShape, 'outline' | 'center'>): Fire[] {
  const { width, height } = boxAround(outline);
  const fires: Fire[] = [];
  for (let i = 0; fires.length < IN_BATTLE && i < IN_BATTLE * 12; i++) {
    const [far, turn] = [Math.sqrt(chance(center, i * 3)), chance(center, i * 3 + 1) * 2 * Math.PI];
    const at = { x: center.x + Math.cos(turn) * far * width * 0.45, y: center.y + Math.sin(turn) * far * height * 0.45 };
    if (!isInside(outline, at)) continue;
    // The first ones are large, and show from far away.
    fires.push({ at, rank: fires.length / IN_BATTLE, size: 1.55 - 0.05 * fires.length, seed: chance(at, 7) });
  }
  return fires;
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

/** The lights of towns, dense in the middle, and stretched along the rail or the river. */
export const lightsOf = (places: readonly Place[]): Light[] => places.flatMap(({ at, size, turn }) => {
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
  });
});

/* ---------- As triangles ---------- */

/** x, y, the corner in two numbers, and `aLook` in three */
const CORNER = 7;
const SQUARE = [0, 1, 2, 0, 2, 3] as const;
type Dot = readonly [at: Point, look: readonly [number, number, number]];

/** A square around each spot, which the shader makes as large as it wants. Without any there is one that has no size. */
function dots(all: readonly Dot[]): Geometry {
  const many = Math.max(all.length, 1);
  const corners = new Float32Array(many * 4 * CORNER);
  const triangles = new Uint32Array(many * 6);
  // Thousands of them may come at once, so no list is made for each.
  let [at, used] = [0, 0];
  for (const [i, [{ x, y }, [one, two, three]]] of all.entries()) {
    for (let k = 0; k < 4; k++, at += CORNER) {
      corners[at] = x;
      corners[at + 1] = y;
      corners[at + 2] = k === 0 || k === 3 ? -1 : 1;
      corners[at + 3] = k < 2 ? -1 : 1;
      corners[at + 4] = one;
      corners[at + 5] = two;
      corners[at + 6] = three;
    }
    for (const k of SQUARE) triangles[used++] = i * 4 + k;
  }
  const buffer = new Buffer({ data: corners, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const stride = CORNER * 4;
  return new Geometry({
    attributes: {
      aPosition: { buffer, format: 'float32x2', stride, offset: 0 }, aCorner: { buffer, format: 'float32x2', stride, offset: 8 }, aLook: { buffer, format: 'float32x3', stride, offset: 16 },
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

const smooth = (from: number, to: number, x: number): number => {
  const share = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return share * share * (3 - 2 * share);
};

/** `edges` are those of the ground. One for each map, above all other layers of it. */
export function createFire(basis: Basis, { edges }: Pick<GroundShapes, 'edges'>, { noise, coast }: Pictures): MapLayer {
  const { shapes, drawing } = basis;
  const [flames, glow] = [new Container(), new Container()];
  /** The same shape twice: with sharp edges onto the picture, and soft into the target that the halo is made from. */
  const [sharp, soft] = [0, 1].map((uSoft) => new UniformGroup({ uSoft: f32(uSoft), uWide: f32(10), uSize: f32(1), uShare: f32(1), uShine: f32(1), uThick: f32(0), uBend: f32(0), uHalf: vec(1, 1) })) as [UniformGroup, UniformGroup];
  const both = (geometry: Geometry, program: Parameters<typeof meshOf>[1]): [MapMesh, MapMesh] => {
    const pair = ([[drawing, sharp], [basis.glow, soft]] as [Spot, UniformGroup][]).map(([{ shared }, fire]) => meshOf(geometry, program, { ...shared, fire, uNoise: noise, uCoast: coast })) as [MapMesh, MapMesh];
    pair[1].blendMode = 'add';
    return pair;
  };
  const lines = both(ribbons([]).geometry, fireLineProgram());
  const fires = both(dots([]), flameProgram());
  const lights = both(dots([]), lightProgram());
  const smoke = meshOf(dots([]), smokeProgram(), { ...drawing.shared, fire: sharp, uNoise: noise });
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
  /** Which part of the map each front and each battle takes. */
  let fronts: Box[] = [];
  let fights: Box[] = [];

  /** The numbers of the borders that are a front, and the provinces that are fought over. */
  let [front, fought] = ['', ''];

  /** Makes only what is new: a battle goes on for weeks at the same place, while its numbers change all the time. */
  function kindle({ state }: WorldScene): void {
    const { holders: held } = state;
    const enemies = edges.flatMap(({ id, to, line }, i) => (to !== null && held[id] !== held[to] && areEnemies(state, held[id]!, held[to]!) ? [{ i, line }] : []));
    const now = [enemies.map(({ i }) => i).join(), Object.keys(state.battles).toSorted().join()] as const;
    const [isNewFront, isNewFight] = [now[0] !== front, now[1] !== fought];
    if (!isNewFront && !isNewFight) return;
    [front, fought] = now;
    const provinces = Object.keys(state.battles).map((id) => [id, shapes.provinces.get(id)!] as const);
    const heatAt = heatFrom(provinces.map(([, { center, outline }]) => {
      const { width, height } = boxAround(outline);
      return { at: center, reach: (width + height) / 4 };
    }));
    fights = provinces.map(([, { outline }]) => boxAround(outline));
    if (isNewFront) {
      const chains = chain(enemies.map(({ line }) => line));
      fronts = chains.map(boundsOf);
      take(lines, ribbons(chains.map((points) => ({ points }))).geometry);
    }
    const buffer = lines[0].geometry.getBuffer('aPosition');
    const corners = buffer.data as Float32Array;
    // The two corners at each point are at the same spot.
    for (let at = 0; at < corners.length; at += LINE_CORNER * 2) corners[at + 6] = corners[at + 6 + LINE_CORNER] = heatAt(corners[at]!, corners[at + 1]!);
    buffer.update();
    const burning = provinces.flatMap(([id, province]) => known(inside, id, () => firesIn(province)));
    const near = enemies.flatMap(({ i, line }) => known(along, i, () => firesAlong(line))).flatMap((fire): Fire[] => {
      const heat = heatAt(fire.at.x, fire.at.y);
      // Where nobody fights, one in five burns, and small.
      const [most, size] = [0.2 + 0.8 * heat, fire.size * (0.6 + 0.4 * heat)];
      return fire.rank < most ? [{ ...fire, size }] : [];
    });
    // Whoever is further down stands in front.
    const all = [...near, ...burning].toSorted((a, b) => a.at.y - b.at.y);
    take(fires, dots(all.map(({ at, rank, size, seed }): Dot => [at, [rank, size, seed]])));
    take([smoke], dots(burning.filter(({ rank }) => rank === 0 || rank === 5 / IN_BATTLE || rank === 9 / IN_BATTLE).map(({ at, size, seed }): Dot => [at, [0, size, seed]])));
  }

  /** The towns of the whole world, or null as long as nobody asked for them. */
  let places: 'coming' | 'there' | null = null;
  function askForPlaces({ origin, width, height }: WorldShapes): void {
    places = 'coming';
    void loadScenery().then(({ places: all }) => all, () => []).then((all) => {
      // The map may be gone by now.
      if (lights[0].destroyed) return;
      const own = all.map((place) => ({ ...place, at: { x: place.at.x - origin.x, y: place.at.y - origin.y } })).filter(({ at: { x, y } }) => x > 0 && y > 0 && x < width && y < height);
      take(lights, dots(lightsOf(own).map(({ at, from, bright, seed }): Dot => [at, [from, bright, seed]])));
      places = 'there';
    });
  }

  return {
    flames,
    glow,
    update(scene, { area, graphics: { post }, now, still, sky, pixel }) {
      const { state, camera: { scale, bend }, view, when } = scene;
      if (!post) {
        flames.visible = glow.visible = false;
        return { more: false, drawing: false };
      }
      const wanted = [state.holders, state.wars, state.battles];
      const isOld = wanted.some((one, i) => one !== seen[i]);
      const isTime = still || now - since > EVERY || seen.length === 0;
      if (isOld && isTime) {
        kindle(scene);
        [seen, since] = [wanted, now];
      }

      // The title has an hour of its own. It never loads the towns, and its hour is one of the day.
      const isDark = when.hour === undefined && [0, 0.25, 0.5, 0.75, 1].some((share) => sky.night((area.left + area.width * share + shapes.origin.x) / WHOLE.width) > 0.1);
      if (isDark && places === null) askForPlaces(shapes);

      const near = Math.min(scale, NEAR);
      const room = 60 * pixel;
      const [hasFront, hasFight] = [fronts.some((sides) => isSeen(area, sides, room)), fights.some((sides) => isSeen(area, sides, room))];
      const isThick = 0.8 * smooth(0.35, 0.8, scale);
      for (const mesh of lines) mesh.visible = hasFront;
      for (const mesh of fires) mesh.visible = hasFront || hasFight;
      for (const mesh of lights) mesh.visible = isDark && places === 'there';
      smoke.visible = hasFight && isThick > 0;
      flames.visible = glow.visible = hasFront || hasFight || lights[0].visible;

      const large = Math.max((near / 0.8) ** 0.8, 0.7);
      for (const { uniforms } of [sharp, soft]) {
        uniforms.uSize = large;
        // The line stays thin, whatever the zoom.
        uniforms.uWide = (uniforms.uSoft ? 7 : 13) * Math.sqrt(large);
        // So many of all fires that they are about 30 pixels from each other
        uniforms.uShare = Math.min(Math.max((APART * scale) / 30, 0.05), 1);
        // From far away a battle is only as large as its halo, and with a strong one it would be an orange spot on the land.
        uniforms.uShine = 0.45 + 0.55 * smooth(0.2, 0.7, scale);
        uniforms.uThick = isThick;
      }
      // The halo is bent later, with the rest of the picture. What is drawn onto that has to bend by itself.
      sharp.uniforms.uBend = bend;
      (sharp.uniforms.uHalf as Float32Array).set([view.width / 2, view.height / 2]);
      return { more: isOld && !isTime, drawing: false };
    },
    destroy: () => discard([flames, glow], basis),
  };
}
