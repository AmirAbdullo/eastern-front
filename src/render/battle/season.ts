import { climateAt } from '../../../data/map/climate';
import { river, seasonAt } from '../../../data/mapLook';
import { locate, type LonLat } from '../../../data/map/projection';
import type { Point } from '../../core/hex';
import { mix, smoothstep } from './random';

/** Most of the plains that the war is fought on are about as high as this. */
const PLAINS = 150;
/** And about as high as this are the battlefields in hills and mountains, where snow comes earlier and stays longer. */
const HEIGHTS: Readonly<Record<string, number>> = { hills: 450, mountains: 1200 };

export const heightOf = (terrain: string): number => HEIGHTS[terrain] ?? PLAINS;

/** Where on earth a spot is. Most campaigns show only a part of the world, and count from the corner of that part. */
export const placeOn = (origin: Point, at: Point): LonLat => locate(origin.x + at.x, origin.y + at.y);

/** What time of the year a battlefield shows. It only changes how the ground looks. Everything goes from 0 to 1. */
export interface Season {
  /** How much of the ground lies under snow, how wet the earth is, and how much of a river is frozen. */
  readonly snow: number;
  readonly mud: number;
  readonly ice: number;
  /** How much of the year's colors is spring, autumn and winter. What is missing to 1 is summer. */
  readonly spring: number;
  readonly autumn: number;
  readonly winter: number;
  /** Trees that are still bare have buds, because it gets warmer. */
  readonly buds: number;
}

/** Battles without a date are fought in summer. */
export const SUMMER: Season = { snow: 0, mud: 0, ice: 0, spring: 0, autumn: 0, winter: 0, buds: 0 };

/** The same for two battlefields that look the same, to find what was drawn for one of them again. */
export const seasonKey = ({ snow, mud, ice, spring, autumn, winter, buds }: Season): string => [snow, mud, ice, spring, autumn, winter, buds].join(' ');

const YEAR = 365;
/** The coldest day where the year has its winter in January, and the warmest one. */
const [COLDEST, WARMEST] = [28, 28 + YEAR / 2];
/** Running water freezes some days later than the land, as on the map of the campaign. */
const ICE_LAGS = 8;
/** Where the coldest day is warmer than the first, some trees keep their leaves all year, and above the second all do. */
const EVERGREEN = [9.5, 13] as const;

const between = (value: number): number => Math.min(Math.max(value, 0), 1);
/** In steps, so that two days that look alike are the same season. */
const inSteps = (value: number): number => Math.round(between(value) * 20) / 20;

/** The season of a battlefield, by the same climate and the same colors as on the map of the campaign. */
export function seasonOn(day: string, [lon, lat]: LonLat, meters = PLAINS): Season {
  const date = new Date(`${day}T00:00:00Z`);
  const dayOfYear = (date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86_400_000 + 1;
  const { degrees, snow, mud } = climateAt(lon, lat, meters, dayOfYear);
  const degreesOn = (other: number): number => climateAt(lon, lat, meters, other).degrees;
  const [january, july] = [degreesOn(COLDEST), degreesOn(WARMEST)];
  const [coldest, warmest] = [Math.min(january, july), Math.max(january, july)];
  // South of the equator the year turns the other way around.
  const turn = Math.sin((2 * Math.PI * (dayOfYear - COLDEST)) / YEAR) * Math.sign(july - january);
  const rising = smoothstep(-0.3, 0.3, turn);
  const { spring, autumn, winter } = seasonAt(degrees, warmest, coldest, rising);
  const changes = 1 - smoothstep(...EVERGREEN, coldest);
  return {
    snow: inSteps(snow),
    mud: inSteps(mud),
    ice: inSteps(1 - smoothstep(river.freezes - 2, river.freezes + 1.5, degreesOn(dayOfYear - ICE_LAGS))),
    spring: inSteps(spring * changes),
    autumn: inSteps(autumn * changes),
    winter: inSteps(winter * changes),
    buds: inSteps(winter * changes * smoothstep(0, 0.6, turn) * smoothstep(-1.5, 2, degrees)),
  };
}

/** The name that screens/campaign.ts knows. */
export const liesInSnow = seasonOn;

/** A color or a number for each part of the year. */
export interface Year<T> { readonly summer: T; readonly spring: T; readonly autumn: T; readonly winter: T }
export type Tint = readonly [number, number, number];

/** What the year makes of a number, */
export function numberIn({ spring, autumn, winter }: Season, year: Year<number>): number {
  return Math.max(1 - spring - autumn - winter, 0) * year.summer + spring * year.spring + autumn * year.autumn + winter * year.winter;
}

/** and of a color. */
export function tintIn(season: Season, { summer, spring, autumn, winter }: Year<Tint>): Tint {
  const part = (i: 0 | 1 | 2): number => numberIn(season, { summer: summer[i], spring: spring[i], autumn: autumn[i], winter: winter[i] });
  return [part(0), part(1), part(2)];
}

export const mixTint = (a: Tint, b: Tint, part: number): Tint => [mix(a[0], b[0], part), mix(a[1], b[1], part), mix(a[2], b[2], part)];
