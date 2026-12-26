import { decodeNumbers } from './lines.ts';
import type { LonLat } from './projection';

/*
 * Warmth, snow and mud for any place and day, for looks only: no rule knows about them. One set of numbers serves the shaders,
 * the script that paints `climate.webp`, the battle maps and the tests. (Package A, section 2.3 of docs/graphics-plan.md.)
 */

export interface Climate {
  /** Mean of the day, in °C. */
  readonly degrees: number;
  /** How much of the ground is covered, from 0 to 1, without the patches that the shader adds. */
  readonly snow: number;
  readonly mud: number;
}

const clamp = (x: number): number => Math.min(Math.max(x, 0), 1);
/** As in shaders, where the first edge has to be the smaller one. */
const smoothstep = (from: number, to: number, x: number): number => clamp((x - from) / (to - from)) ** 2 * (3 - 2 * clamp((x - from) / (to - from)));

/* ---------- What a place is like, in the picture and in `climateAt` ---------- */

/** How far the grid below reaches, and how far apart its places are, in degrees. */
export const inlandGrid = { west: -180, north: 75, step: 3, cols: 120, rows: 45 } as const;
/**
 * How far every place is from the sea that the west wind comes over: 0 at the coast and up to 1, in hundredths, each as the
 * step from the place before it. scripts/map/climate.mjs writes this line.
 */
const inland = '000000000000000000044442000022224403531246GMMIEEA8840DPTNHD9553311001001000100222000000024468666441555135510001131101001I333100424202011102444642233000064201577516IQQKIEC609NVPHD973311010224201111002400026226688A8866644200039931203557777311q2DHHH728A8886403022011000055320103934237B71AOUQIC47BJNLFB75311100288A884137532444446406868668684664444200120201535775501s1PNNPB28CACAA8664621931312011039BJL90825BB58QY1O27HJHB511553310006AC888A6013246888642024464446444424222022222020110000003Z2X1LDB38CEECAACCA8A80337510213BLPFFB024079734MUEDJF9710423311004AEE632866448AA888660000426424442240222000022200015B73125Dj3973128CE82028CEGKGA603310113Lb1TJ91CC43399514A45731101000022016GEC090688AACAAA866621022444242222220220200219JH97FJ95537Bd1010022462331228ISSKE864211109JNPJ98GC82BLJ95110100000000248050688216EEEEAAA686644422422224022001022220201Hf1f1VF93467973130000200000100026GQSQKC6420772019NJ4AA843JX1RD7111000000006886518E888EECCA886424442402200222202037544240223Lb1j1Z1L92A277310100000000000000024KUW1UKC642571132572425DBFRRF731100000000448C6CIGGCAC88646422224222020020200020151202202005Tn1l1TB301311000000000000000000006KW1W1UOA84201DLD04860BTVF9D9511000000000026GKMMICAA86073146051644664022224244220000120011Hl1n1Z1L9310100000000000000000000002Ic1e1W1OE842209RRF1865HNPH933110000000000268IIEC808EE6HRF3GK0L1C8CCCC6486666624020000003BLf1l1RHB5310000000000000000000000002Oo1k1SIC822021FHF53Lb1VH953100000000000008IMG3F9104GI6BB24KS2Z1FEGGEEIC886442222002039D1Bb1f1X1F5773010000000000000000000000002Ge1o1Y1MEA420001115X1z1j1N9301000000000000008MM4FD5310686EMMIII2d1TAKGCEGC84220200020007Z1j1JBVN5455310000000000000000000000000004Oc1a1Y1QG82200021Hv1_1TB5010000000000000004GKC6A6HPF520AGIOMKK05AE8868440000000002005d1Z2d199340973100000000000000000000000000006IQa1g1UE420130Fj1r1X1D3110000000000000000CSY1QIE6FVX1D0330COMKKKEA84440200111040200005Rb2r1H31135110000000000000000000000000000004EQm1i1K8BPJD5BX1N931000000000000000024Ma1UMGCA45D722353ACA3F8ECA644202001042020135J_1z1P731100000000000000000000000000000000006EY1q1a18d1r1RD143711000000000000000006IQSOIECC8644240BX1BCA3VP28CACCA88444244222017Z1b2n1L5110000000000000000000000000000000000024Ei1s1Il1r1L514013010000000000000002ESSOKGCCC66424207f1b16IA5HBPR98MOKGC610ACA6059Rl1j1R931000000000000000000000020100000000000004Qs1Y1Pj1D5B5201031100000000000004KUSMIGCA866442221Nr1BKGA6Bp1r1N1EQSMCDP5IOK8HNNRJ971100000000000000000000000201000000000000008QY1E72DTJ502233010000000000004KW1SMIECA8664422207j1f1EM6BX1l1T936MUI7RN5ISSCNZ1L9023110000000000000000000000000000000000000000048EEI6BPH31210100000000000004MW1SMIECA8644242200Lf1F1LVTH5302IS4LJ518IQO0X1T9265310000000000000000000000000000000000000000000028CA9B0A801795100000000002GUUOKGC888444222201Hd1X1Vb1J71000AM0H91128EKAJL70425110000000000000000000000000000000000000000000002842MUMA2FZ1RD510000000006KUSMGA8CA8644422201DJn1_1T911004A4753024442730046551000000000000000000000000000000000000000000000022Eg1i1OCA1NVZ1X1F31000000008IMG614IKKEAA8642240Rd2v1L71000024111048637368130331000000000000000000000000000000000000000000000002Mo1a1KEA843Z1_1f1D3100000000462032CSUOKEE84460Jr1v1T71100000000006CA3D4IGDH731010000000000000000000000000000000000000000000000Aa1g1QGE8644Fh1h1TF931000000000000AQW1QKIE874CJr1p1N7300000000000028I2BAQAJFD52020350100000000000000000000000000000000000000000Gi1a1KGC640225DJPZ1X1D5100000000006KW1SMIG8185r1v1P73000000000000002EC50C255952AGG0HH731100000000000000000000000000000000000000Ei1e1MGC846444205Z1Z2l1F310000000002ASW1QKG6AENb2l1F31000000000000000482023103104GUK7RJ931100000000000000000000000000000000000006W1o1SICA88642423Z1h2n1F5100000000006Se1UMGA66JZ2p1F510000000000000000224211001002CC47D701010000000000000000000000000000000000000Im1k1QCA8664222JX2_1R71100000000008g1u1Y1GE807Fz1v1J351100000000000000000020024C87723311121000000000000000000000000000000000000004So1g1OC8644420b1j2n1F3100000000000Em1q1UEA625Lx1l153H71100000000000000000006EKMGFH2BL711000000201000000000000000000000000000000006Mm1o1QA664423l1h2b1B3100000000000Ec1k1SGAA6Jp1n19GBNB110000000000000000026GSQOG232Ll1V931021021000000000000000000000000000000000008i1y1Y1C84425Lt1v1L711000000000006W1s1c1GAA2h1b2V8GFJ51100000000000000004GKQOKIEA869j1v1X1B3000100000000000000000000000000000000000008k1y1SC862Df1h1Z1L7110000000000002Mo1e1KIC7r1x1P64B91100000000000000000CQUOKGEAA664Ft1z1R930100000000000000000000000000000000000000Cm1q1OA860d1z1b1B51000000000000000CY1Y1W1W1GV_1d1F10310000000000000000000ASSOKICAA6660Z1d2j1F51000000000000000000000000000000000000000Gm1e1IAA4Hp1j1J5110000000000000004GY1c1a10j1l1L7110000000000000000000006MUOG86ACAA84TX2j1F31100000000000000000000000000000000000000Gk1Y1IA2Bd1d1L711000000000000000008OQEDRJ51100000000000000000000004EKE0736GKKG4Vl1P931000411000000000000000000000000000000002Ki1UG6Dd1X1H71100000000000000000026403501000000000000000000000000244233128GOK0RPB310042451100000000000000000000000000000004MY1O69PRF5110000000000000000000000000000000000000000000000000000000000024CA1B73100266730100000000000000000000000000000004IUG9PF930100000000000000000000000000000000000000000000000000000000000000260311002841901000000000000000000000000000000006IM6HH9301000000000000000000000000000000000000000000000000000000000000000020010006807500000000000000000000000000000000008KK3JB5301000000000000000000000000000000000000000000000000000000000000000000000002411100000000000000000000000000000000006GE7B73101000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000002860531110000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000220101000000000000000000000000000000000000000000000000000000000000000000000000000000';

let places: readonly number[] | null = null;
function inlandAt([lon, lat]: LonLat): number {
  if (!places) {
    let sum = 0;
    places = decodeNumbers(inland).map((step) => (sum += step) / 100);
  }
  const { west, north, step, cols, rows } = inlandGrid;
  const [x, y] = [(lon - west) / step, Math.min(Math.max((north - lat) / step, 0), rows - 1.001)];
  const [col, row] = [Math.floor(x), Math.floor(y)];
  const at = (c: number, r: number): number => places![r * cols + (((c % cols) + cols) % cols)] ?? 0;
  const across = (r: number): number => at(col, r) + (at(col + 1, r) - at(col, r)) * (x - col);
  return across(row) + (across(row + 1) - across(row)) * (y - row);
}

const bell = (x: number, middle: number, width: number): number => Math.exp(-(((x - middle) / width) ** 2));

export interface Yearly {
  /** Mean of the year at the height of the sea, in °C. */
  readonly mean: number;
  /** How much warmer the middle of summer is than that. South of the equator it is below 0, so the seasons turn around. */
  readonly swing: number;
  /** How well the ground turns to mud there, from 0 to 1, where there are fields, steppe or marsh. */
  readonly mud: number;
}

export function yearlyAt([anyLon, lat]: LonLat): Yearly {
  const lon = anyLon > 180 ? anyLon - 360 : anyLon;
  const far = inlandAt([lon, lat]);
  // The Gulf Stream warms the west of Europe.
  const west = smoothstep(-60, -10, lon) * (1 - smoothstep(0, 40, lon)) * smoothstep(38, 50, lat);
  // Where it ends, the harbors up to Murmansk stay open all winter.
  const north = smoothstep(60, 69, lat) * smoothstep(-25, 5, lon) * (1 - smoothstep(35, 60, lon));
  // The east of Asia and the middle of North America get their winters from the Arctic.
  const asia = smoothstep(90, 120, lon) * smoothstep(25, 40, lat) * (1 - smoothstep(140, 150, lon));
  const america = smoothstep(-115, -100, lon) * (1 - smoothstep(-80, -65, lon)) * smoothstep(38, 48, lat);
  const east = 0.6 * Math.max(asia, america);
  // Cold air stays in the plains around the lower Danube, behind the Carpathians.
  const danube = 3 * bell(lon, 26, 6) * bell(lat, 45, 2.6);
  // The winter wind from Siberia crosses to Hokkaido and Kamchatka, which have snow for months at the latitude of Florence.
  const japan = smoothstep(35, 43, lat) * smoothstep(136, 141, lon) * (1 - smoothstep(165, 180, lon));
  const mean = 27.5 - 0.0073 * lat ** 2 + 4 * west + 6 * north - 7 * east - danube - 2.5 * japan;
  return {
    mean,
    swing: lat * (0.1 + 0.26 * far) + 4 * east + 3 * japan,
    // Deep inside the land, and wherever the winter is long
    mud: Math.max(smoothstep(0.3, 0.6, far), 1 - smoothstep(3, 6, mean)),
  };
}

/** How `climate.webp` keeps the mean and the swing: as (value + OFFSET) / RANGE. */
export const [CLIMATE_OFFSET, CLIMATE_RANGE] = [30, 60];

/* ---------- What a day is like. The same twice, for the processor and for the graphics card ---------- */

const day = {
  /** It gets colder by so many degrees with each meter up. */
  lapse: 0.0065,
  /** The coldest day of the year. */
  coldest: 28,
  /** Below the first all is white, above the second nothing is. */
  frozen: -3,
  melted: 1.5,
  /** How many degrees large and small patches differ, and how much longer snow lies on a slope that looks north. */
  largePatches: 4,
  smallPatches: 2,
  north: 1.5,
  /** Snow falls through the needles, and little of it falls where it is dry. */
  underTrees: 0.45,
  dry: 0.75,
  /** The ground is softest at this warmth, and firm some way from it. */
  softest: 4.4,
  firm: 4.2,
} as const;

/** How much less snow lies under firs, and where it is dry. */
export const snowThins = { underTrees: day.underTrees, dry: day.dry } as const;

/** `day` is the day of the year, from 1, and `meters` the height above the sea. As it is on open fields. */
export function climateAt(lon: number, lat: number, meters: number, dayOfYear: number): Climate {
  const { mean, swing, mud } = yearlyAt([lon, lat]);
  const degrees = mean - day.lapse * meters - swing * Math.cos((2 * Math.PI * (dayOfYear - day.coldest)) / 365);
  const snow = 1 - smoothstep(day.frozen, day.melted, degrees);
  return { degrees, snow, mud: mud * Math.exp(-(((degrees - day.softest) / day.firm) ** 2)) * (1 - snow) };
}

/** A number as shaders want it, which take 4 for a whole one. */
const f = (value: number): string => (Number.isInteger(value) ? `${value}.0` : String(value));

/**
 * The same for shaders. `climate` is what `uClimate` has for the spot: yearly mean, swing, readiness for mud, and how little
 * snow falls. The noises go from 0 to 1 and have waves of 60 and 9 map units, `north` is 1 on a slope that looks north,
 * `conifer` is that weight. `snowOn` wants the last of `climate` as `thin`, and `mudOn` the third as `mud`.
 */
export const climateGlsl = `
float degreesAt(vec4 climate, float meters, float day) {
  float mean = climate.r * ${f(CLIMATE_RANGE)} - ${f(CLIMATE_OFFSET)};
  float swing = climate.g * ${f(CLIMATE_RANGE)} - ${f(CLIMATE_OFFSET)};
  return mean - ${f(day.lapse)} * meters - swing * cos(6.2831853 * (day - ${f(day.coldest)}) / 365.0);
}
float snowOn(float degrees, float n60, float n9, float north, float conifer, float thin) {
  float felt = degrees + (n60 - 0.5) * ${f(day.largePatches)} + (n9 - 0.5) * ${f(day.smallPatches)} - north * ${f(day.north)};
  return (1.0 - smoothstep(${f(day.frozen)}, ${f(day.melted)}, felt)) * (1.0 - ${f(day.underTrees)} * conifer) * (1.0 - ${f(day.dry)} * thin);
}
float mudOn(float degrees, float snow, float mud) {
  float away = (degrees - ${f(day.softest)}) / ${f(day.firm)};
  return mud * exp(-away * away) * (1.0 - snow);
}
`;
