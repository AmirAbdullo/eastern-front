import type { FocusTree } from '../../src/core/campaign/types';
import { france } from './france';
import { germany } from './germany';
import { italy } from './italy';
import { japan } from './japan';
import { minor } from './minor';
import { uk } from './uk';
import { ussr } from './ussr';
import { usa } from './usa';

/** All focus trees. A campaign says which side uses which one. */
export const focuses: Readonly<Record<string, FocusTree>> = { germany, ussr, uk, usa, france, italy, japan, minor };

/** The focuses of a tree that lead somewhere else than to better factories and troops. */
export function doneBy(tree: string, ...later: readonly string[]): string[] {
  return Object.keys(focuses[tree]!).filter((id) => !later.includes(id));
}
