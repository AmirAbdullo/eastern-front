// From the grid to lines: the borders between regions, each kept once, and where a region's middle is.
import { project, UNIT } from '../../data/map/projection.ts';
import { CELLS, COLS, HIGH, ROWS, SIZE, TOP, WIDE, placeOf } from './grid.mjs';

/** Corners of cells, numbered from the top left. */
const LINE = COLS + 1;
const cornerAt = (corner) => project([-170 + (corner % LINE) * SIZE, TOP - Math.floor(corner / LINE) * SIZE]);

/** Every border as one line from one meeting point of three to the next, with the numbers on its left and right, how many
 * kilometers of it are dry, and how many of those an army can cross. */
export function traceBorders(label, land, isEasy) {
  const at = (col, row) => (col < 0 || row < 0 || col >= COLS || row >= ROWS ? 0 : label[row * COLS + col]);
  const dry = (col, row) => col >= 0 && row >= 0 && col < COLS && row < ROWS && land[row * COLS + col] === 1;
  // For each corner, a bit for each direction in which a border leaves it: east, south, west, north
  const ways = new Uint8Array(LINE * (ROWS + 1));
  for (let row = 0; row <= ROWS; row++) {
    for (let col = 0; col <= COLS; col++) {
      const corner = row * LINE + col;
      if (col < COLS && at(col, row - 1) !== at(col, row)) {
        ways[corner] |= 1;
        ways[corner + 1] |= 4;
      }
      if (row < ROWS && at(col - 1, row) !== at(col, row)) {
        ways[corner] |= 2;
        ways[corner + LINE] |= 8;
      }
    }
  }
  const STEP = [1, LINE, -1, -LINE];
  const isNode = (corner) => {
    const count = [1, 2, 4, 8].filter((bit) => ways[corner] & bit).length;
    return count > 2;
  };
  const used = new Uint8Array(ways.length);
  const arcs = [];
  const follow = (start, first) => {
    const corners = [start];
    let [corner, way] = [start, first];
    const [col, row] = [start % LINE, Math.floor(start / LINE)];
    // Looking along the way, what is on the left and on the right
    const [left, right] = [[at(col, row - 1), at(col, row)], [at(col, row), at(col - 1, row)], [at(col - 1, row), at(col - 1, row - 1)], [at(col - 1, row - 1), at(col, row - 1)]][way];
    let length = 0;
    let easy = 0;
    for (;;) {
      used[corner] |= 1 << way;
      const [x, y] = [corner % LINE, Math.floor(corner / LINE)];
      const sides = [[x, y - 1, x, y], [x - 1, y, x, y], [x - 1, y - 1, x - 1, y], [x - 1, y - 1, x, y - 1]][way];
      if (dry(sides[0], sides[1]) && dry(sides[2], sides[3])) {
        const km = way % 2 ? HIGH : WIDE[Math.min(y, ROWS - 1)];
        length += km;
        if (isEasy(sides[1] * COLS + sides[0]) || isEasy(sides[3] * COLS + sides[2])) easy += km;
      }
      corner += STEP[way];
      used[corner] |= 1 << ((way + 2) % 4);
      corners.push(corner);
      if (corner === start || isNode(corner)) break;
      way = [0, 1, 2, 3].find((next) => next !== (way + 2) % 4 && ways[corner] & (1 << next));
    }
    arcs.push({ left, right, corners, length, easy });
  };
  for (const nodes of [true, false]) {
    for (let corner = 0; corner < ways.length; corner++) {
      if (!ways[corner] || isNode(corner) !== nodes) continue;
      for (let way = 0; way < 4; way++) if (ways[corner] & (1 << way) && !(used[corner] & (1 << way))) follow(corner, way);
    }
  }
  return arcs;
}

/** Close to a river that a border follows, it is exactly on the river. */
export function riverSnapper(lines) {
  const cells = new Map();
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [[ax, ay], [bx, by]] = [line[i - 1], line[i]];
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.6) || 1;
      for (let step = 0; step <= steps; step++) {
        const point = [ax + ((bx - ax) * step) / steps, ay + ((by - ay) * step) / steps];
        const key = `${Math.floor(point[0] / 4)} ${Math.floor(point[1] / 4)}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(point);
      }
    }
  }
  return ([x, y]) => {
    let best = null;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const point of cells.get(`${Math.floor(x / 4) + dx} ${Math.floor(y / 4) + dy}`) ?? []) {
          const far = Math.hypot(point[0] - x, point[1] - y);
          if (far < 3.6 && (!best || far < best.far)) best = { far, point };
        }
      }
    }
    return best?.point ?? null;
  };
}

/** Leaves out the points that a line can do without, none of them farther than `most` from the new line. */
export function simplify(line, most) {
  if (line.length < 3) return line;
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const parts = [[0, line.length - 1]];
  while (parts.length > 0) {
    const [from, to] = parts.pop();
    const [[ax, ay], [bx, by]] = [line[from], line[to]];
    const long = (bx - ax) ** 2 + (by - ay) ** 2;
    let worst = { far: most, i: -1 };
    for (let i = from + 1; i < to; i++) {
      const [x, y] = line[i];
      const t = long === 0 ? 0 : Math.min(Math.max(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long, 0), 1);
      const far = Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
      if (far > worst.far) worst = { far, i };
    }
    if (worst.i < 0) continue;
    keep[worst.i] = 1;
    parts.push([from, worst.i], [worst.i, to]);
  }
  return line.filter((_, i) => keep[i]);
}

/** The line of an arc on the map: along rivers where it follows them, else with the steps of the grid taken out. */
export function lineOf({ corners, length }, snap) {
  const line = corners.map(cornerAt);
  if (length === 0) return simplify(line, 8);
  const snapped = line.map((point, i) => (i === 0 || i === line.length - 1 ? point : (snap(point) ?? point)));
  return simplify(snapped.filter((point, i) => i === 0 || Math.hypot(point[0] - snapped[i - 1][0], point[1] - snapped[i - 1][1]) > 0.2), 1.7);
}

/** Closed rings around a number, as arcs in order. One that is followed backward is counted from -1 down. */
export function ringsAround(number, arcs) {
  const open = new Map();
  arcs.forEach(({ left, right, corners }, i) => {
    if (left === right || (left !== number && right !== number)) return;
    const forward = left === number;
    const start = forward ? corners[0] : corners.at(-1);
    if (!open.has(start)) open.set(start, []);
    open.get(start).push({ arc: forward ? i : -1 - i, end: forward ? corners.at(-1) : corners[0] });
  });
  const rings = [];
  for (const [start, list] of open) {
    while (list.length > 0) {
      const ring = [];
      let corner = start;
      do {
        const next = open.get(corner).pop();
        ring.push(next.arc);
        corner = next.end;
      } while (corner !== start);
      rings.push(ring);
    }
  }
  return rings;
}

/** For every cell of land, how far it is on the map to the edge of its region or of the land. */
export function roomInside(label, land) {
  const wide = SIZE * UNIT;
  const high = Float64Array.from({ length: ROWS }, (_, row) => project([0, TOP - (row + 1) * SIZE])[1] - project([0, TOP - row * SIZE])[1]);
  const room = new Float32Array(CELLS).fill(1e6);
  for (let cell = 0; cell < CELLS; cell++) {
    const col = cell % COLS;
    if (land[cell] !== 1 || [col > 0 && cell - 1, col < COLS - 1 && cell + 1, cell - COLS, cell + COLS]
      .some((other) => other !== false && (land[other] !== 1 || label[other] !== label[cell]))) room[cell] = 0;
  }
  const pass = (from, to, step, sides) => {
    for (let cell = from; cell !== to; cell += step) {
      if (room[cell] === 0) continue;
      const row = Math.floor(cell / COLS);
      for (const [dx, dy] of sides) {
        const other = cell + dy * COLS + dx;
        if (other >= 0 && other < CELLS) room[cell] = Math.min(room[cell], room[other] + Math.hypot(dx * wide, dy * high[row]));
      }
    }
  };
  pass(0, CELLS, 1, [[-1, 0], [0, -1], [-1, -1], [1, -1]]);
  pass(CELLS - 1, -1, -1, [[1, 0], [0, 1], [1, 1], [-1, 1]]);
  return room;
}

/** What a counter with its name needs on the map, and half of it. */
const APART = 54;
const ROOM = 23;
/** Where the counters of a region stand: at its city, or if that is on the coast or a border, a bit further inside. */
export function spotsIn(cells, room, city, isDry) {
  const target = project(city);
  const spots = cells.map((cell) => {
    const at = project(placeOf(cell));
    return { at, score: Math.min(room[cell], ROOM) - 0.3 * Math.hypot(at[0] - target[0], at[1] - target[1]) };
  }).sort((a, b) => b.score - a.score);
  // The best ones, but no two of them right next to each other
  const few = [];
  for (const { at, score } of spots) {
    if (few.length === 40) break;
    if (few.every((other) => Math.hypot(other.at[0] - at[0], other.at[1] - at[1]) > 5) && isDry(at)) few.push({ at, score });
  }
  return few.length > 0 ? few : [spots[0]];
}

/** Picks one spot for every region, so that counters in small regions next to each other do not cover each other. */
export function spreadOut(all) {
  const picked = all.map((spots) => spots[0]);
  const crowd = (at, i) => picked.reduce((sum, other, j) => {
    if (i === j) return sum;
    const [dx, dy] = [Math.abs(other.at[0] - at[0]), Math.abs(other.at[1] - at[1])];
    // Next to each other they need less room than one above the other, where the names are.
    return sum + Math.max(APART - Math.hypot(dx * 1.05, dy), 0);
  }, 0);
  for (let round = 0; round < 6; round++) {
    all.forEach((spots, i) => {
      if (crowd(picked[i].at, i) === 0) return;
      const cost = ({ at, score }) => crowd(at, i) * 1.2 - score;
      picked[i] = spots.reduce((best, spot) => (cost(spot) < cost(best) ? spot : best));
    });
  }
  return picked.map(({ at }) => at);
}
