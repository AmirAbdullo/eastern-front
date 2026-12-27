import type { DecisionDef, PathDef } from '../../src/core/campaign/types';
import { germanPaths, germany } from './germany';

/** What governments have to decide, by the name of their focus tree. Another country is another file here. */
export const decisions: Readonly<Record<string, Readonly<Record<string, DecisionDef>>>> = { germany };

/** The ways through them that the computer can take when a campaign does not have to follow history. */
export const paths: Readonly<Record<string, Readonly<Record<string, PathDef>>>> = { germany: germanPaths };
