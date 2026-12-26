// The heights and depths of the source as smooth numbers for the pictures. It reads the nodes where they are: `readRelief` in
// grid.mjs is off by half a cell, and stays so because the provinces were made with it.
import { readFileSync } from 'node:fs';
import { mapEdges, project, UNIT } from '../../../data/map/projection.ts';

/** Degrees from one node to the next. */
export const STEP = 0.05;
export const COLS = 7200;
export const ROWS = 2801;
/** The first node is at 180° west, and here the first row is the one of 80° north. */
const [WEST, NORTH] = [-180, 80];
export const colOf = (lon) => (lon - WEST) / STEP;
export const rowOf = (lat) => (NORTH - lat) / STEP;
const METERS = 111_320;

const turn = (col) => ((col % COLS) + COLS) % COLS;

function readNodes() {
  const file = readFileSync('.map-sources/etopo1.nc');
  // The altitudes are the last thing in the file, from south to north, and 180° is in it twice.
  const start = file.length - ROWS * (COLS + 1) * 2;
  const meters = new Float32Array(ROWS * COLS);
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) meters[row * COLS + col] = file.readInt16BE(start + ((ROWS - 1 - row) * (COLS + 1) + col) * 2);
  }
  return meters;
}

/** Fills what is not known from what is around it: from close by where there is something, and else from further away. */
export function fillGaps(values, known, cols = COLS, rows = ROWS) {
  if (cols < 4 || rows < 4) {
    const sure = values.filter((_, i) => known[i] > 0);
    const mean = sure.reduce((sum, value) => sum + value, 0) / Math.max(sure.length, 1);
    return values.map((value, i) => (known[i] > 0 ? value : mean));
  }
  const [halfCols, halfRows] = [cols >> 1, Math.ceil(rows / 2)];
  const [half, sure] = [new Float32Array(halfCols * halfRows), new Float32Array(halfCols * halfRows)];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const [i, k] = [row * cols + col, (row >> 1) * halfCols + Math.min(col >> 1, halfCols - 1)];
      half[k] += values[i] * known[i];
      sure[k] += known[i];
    }
  }
  for (let k = 0; k < half.length; k++) {
    if (sure[k] === 0) continue;
    half[k] /= sure[k];
    sure[k] = 1;
  }
  const wide = fillGaps(half, sure, halfCols, halfRows);
  const at = (col, row) => wide[Math.min(Math.max(row, 0), halfRows - 1) * halfCols + ((col + halfCols) % halfCols)];
  return values.map((value, i) => {
    if (known[i] > 0) return value;
    const [x, y] = [((i % cols) - 0.5) / 2, (Math.floor(i / cols) - 0.5) / 2];
    const [c, r] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [x - c, y - r];
    return (at(c, r) * (1 - u) + at(c + 1, r) * u) * (1 - v) + (at(c, r + 1) * (1 - u) + at(c + 1, r + 1) * u) * v;
  });
}

/**
 * A surface without corners, also in its slopes (a cubic B-spline). It does not go through the nodes but close by, which takes
 * the edge off single ones: the source only has every third minute, and through every node its valleys would look like stairs.
 */
function smooth(nodes) {
  /** The height at a spot between the nodes, and how much it rises to the next column and to the next row. */
  return (x, y) => {
    const [c, r] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [x - c, y - r];
    const parts = (t) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
    const rises = (t) => [-((1 - t) ** 2) / 2, (3 * t * t - 4 * t) / 2, (-3 * t * t + 2 * t + 1) / 2, (t * t) / 2];
    const [px, py, qx, qy] = [parts(u), parts(v), rises(u), rises(v)];
    let [height, right, down] = [0, 0, 0];
    for (let j = 0; j < 4; j++) {
      const start = Math.min(Math.max(r + j - 1, 0), ROWS - 1) * COLS;
      let [sum, rise] = [0, 0];
      for (let i = 0; i < 4; i++) {
        const node = nodes[start + turn(c + i - 1)];
        sum += node * px[i];
        rise += node * qx[i];
      }
      height += sum * py[j];
      right += rise * py[j];
      down += sum * qy[j];
    }
    return [height, right, down];
  };
}

/** Takes the mean of the nodes up to `far` steps away, three times, which is close to a bell curve. */
export function blur(nodes, far) {
  let from = nodes;
  for (let i = 0; i < 3; i++) {
    for (const [next, along] of [[(row, col, by) => row * COLS + turn(col + by), COLS], [(row, col, by) => Math.min(Math.max(row + by, 0), ROWS - 1) * COLS + col, ROWS]]) {
      const to = new Float32Array(from.length);
      for (let other = 0; other < from.length / along; other++) {
        const at = along === COLS ? (place, by) => from[next(other, place, by)] : (place, by) => from[next(place, other, by)];
        let sum = 0;
        for (let by = -far; by <= far; by++) sum += at(0, by);
        for (let place = 0; place < along; place++) {
          to[along === COLS ? other * COLS + place : place * COLS + other] = sum / (2 * far + 1);
          sum += at(place, far + 1) - at(place, -far);
        }
      }
      from = to;
    }
  }
  return from;
}

/** Between the nodes, in a straight line from one to the next. */
export function between(nodes, col, row) {
  const [c, r] = [Math.floor(col), Math.floor(row)];
  const [u, v] = [col - c, row - r];
  const across = (start) => nodes[start * COLS + turn(c)] * (1 - u) + nodes[start * COLS + turn(c + 1)] * u;
  return across(r) * (1 - v) + across(r + 1) * v;
}

/** Calls `visit(node, other)` for the nodes around a node, up to `far` steps away. */
function around(node, far, visit) {
  const [row, col] = [Math.floor(node / COLS), node % COLS];
  for (let r = Math.max(row - far, 0); r <= Math.min(row + far, ROWS - 1); r++) {
    for (let c = col - far; c <= col + far; c++) visit(r * COLS + turn(c));
  }
}

/** Lakes and rivers have no depth in the source. */
const LAKE = 15;
const SHALLOWEST = 4;

/** Heights as if the water were land at its own level, and depths as if they went on below the land. `shore` is from shore.ts. */
export function readSurface(shore) {
  const nodes = readNodes();
  /** As `shore.waterAt` has it, for every node. */
  const water = new Uint8Array(nodes.length);
  for (let row = 0; row < ROWS; row++) {
    const lat = NORTH - row * STEP;
    // Nothing is known of what lies above and below the map. It does not show.
    const y = project([0, Math.min(Math.max(lat, mapEdges.south), mapEdges.north)])[1];
    for (let col = 0; col < COLS; col++) {
      const lon = WEST + col * STEP;
      water[row * COLS + col] = shore.waterAt(((lon < mapEdges.west ? lon + 360 : lon) - mapEdges.west) * UNIT, y);
    }
  }
  // How high the waters inland lie: a little above the lowest land beside them
  const banks = new Map();
  for (let node = 0; node < nodes.length; node++) {
    if (water[node] < 2) continue;
    if (!banks.has(water[node])) banks.set(water[node], new Set());
    around(node, 1, (other) => { if (water[other] === 0) banks.get(water[node]).add(other); });
  }
  const levels = new Map([[1, 0]]);
  for (const [id, lands] of banks) {
    const heights = [...lands].map((node) => nodes[node]).sort((a, b) => a - b);
    levels.set(id, heights[Math.floor(heights.length * 0.15)] ?? 0);
  }
  const [heights, depths, wet] = [new Float32Array(nodes.length), new Float32Array(nodes.length), new Uint8Array(nodes.length)];
  for (let node = 0; node < nodes.length; node++) {
    const level = levels.get(water[node]);
    if (level !== undefined) {
      wet[node] = 1;
      heights[node] = level;
      // The root, because that is what the picture has.
      depths[node] = Math.sqrt(Math.max(level - nodes[node], water[node] > 1 ? LAKE : SHALLOWEST));
      continue;
    }
    heights[node] = nodes[node];
    // The coast of the source is not quite ours, and some islands are drawn larger than they are. Then the sea floor would be land.
    if (nodes[node] < 0) around(node, 8, (other) => { if (water[other] > 0) heights[node] = Math.max(heights[node], levels.get(water[other])); });
  }
  return { heightAt: smooth(heights), depths: fillGaps(depths, wet), levels };
}

/** From what `heightAt` says to meters for each meter of the way, to the right and down on the map. */
export const slopeOf = ([, right, down], lat) => [right / (STEP * METERS * Math.cos((lat * Math.PI) / 180)), down / (STEP * METERS)];
