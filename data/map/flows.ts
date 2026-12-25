/**
 * Which way each river of drawing.json flows, and whether it begins at a source: a digit for each, in their order. drawing.json
 * itself must not change, because the provinces hang on it, and only 6 in 7 of its lines run downhill. (Package A: a script
 * writes this from the heights, as section 2.1 of docs/graphics-plan.md says. So far it is empty.)
 */
const flows = '';

/** `backward`: the line runs from its mouth up. `source`: where it begins, once it is turned around, no other line ends. */
export function flowOf(index: number): { readonly backward: boolean; readonly source: boolean } {
  const digit = Number(flows[index] ?? 0);
  return { backward: (digit & 1) !== 0, source: (digit & 2) !== 0 };
}
