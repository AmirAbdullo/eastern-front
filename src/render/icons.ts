/**
 * The icons of the interface: engraved lines of one weight on a grid of 24, in the color of the text around them.
 * In index.html `data-icon="name"` puts one in front of what a button says.
 */

/** Lines, then parts with a light tint inside the line, then small solid parts. */
type Drawing = readonly [line: string, tint?: string, solid?: string];

const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`;
const STAR = 'M12 3.5L14.5 9.2L20.6 9.8L16 13.9L17.3 20L12 16.8L6.7 20L8 13.9L3.4 9.8L9.5 9.2Z';
const FACTORY = 'M3 20.5V10.5L8 7.5V10.5L13 7.5V10.5H15.5L16 3.5H19.5L20.5 10.5V20.5Z';
const HELMET = 'M4.5 12.5A7.5 7.5 0 0 1 19.5 12.5L21.5 15H2.5Z';
const BURST = 'M12 2.5L14 7.6L18.8 5.2L17 10.2L21.8 12L17 13.8L18.8 18.8L14 16.4L12 21.5L10 16.4L5.2 18.8L7 13.8L2.2 12L7 10.2L5.2 5.2L10 7.6Z';
const FLAG = 'M6 4.5C9 2.8 11.5 6.2 19 4.2V13.2C11.5 15.2 9 11.8 6 13.5Z';
const SHIELD = 'M12 3L19.5 5.5V11.5C19.5 16 16.5 19.2 12 21C7.5 19.2 4.5 16 4.5 11.5V5.5Z';
const DOC = 'M5.5 3H14.5L18.5 7V21H5.5Z';
const SPEAKER = 'M3.5 9.5H7.5L12.5 5V19L7.5 14.5H3.5Z';

const drawings = {
  /* The desk of the campaign */
  inbox: ['M3.5 13V19.5H20.5V13L17 5H7ZM3.5 13H8.5L10 16H14L15.5 13H20.5', 'M3.5 13H8.5L10 16H14L15.5 13H20.5V19.5H3.5Z'],
  idle: [FACTORY + 'M6.5 14V17.5M9.5 14V17.5', FACTORY],
  manpower: [`${circle(9, 7.5, 3.5)}M3 20V17C3 14.5 5 13 9 13S15 14.5 15 17V20ZM15 4.5A3.2 3.2 0 0 1 15 10.6M17 13.4C19.5 13.9 21 15.2 21 17V20`, 'M3 20V17C3 14.5 5 13 9 13S15 14.5 15 17V20Z'],
  trade: ['M3 8.5H19M15 4.5L19 8.5L15 12.5M21 15.5H5M9 11.5L5 15.5L9 19.5'],
  anchor: [`${circle(12, 5, 2)}M12 7V20.5M7.5 10.5H16.5M4 13.5C4.5 18 8 20.5 12 20.5S19.5 18 20 13.5M2.5 15.5L4 13L6.3 14.8M21.5 15.5L20 13L17.7 14.8`],
  ship: ['M2.5 14.5H21.5L18.5 19.5H5.5ZM7 14.5V10.5H15V14.5M10.5 10.5V5.5H13V10.5M15 12H18V14.5', 'M2.5 14.5H21.5L18.5 19.5H5.5Z'],
  reorganize: ['M19.5 9A8 8 0 0 0 5 8M4.5 15A8 8 0 0 0 19 16M5 3.5V8H9.5M19 20.5V16H14.5'],
  split: ['M12 20.5V13L5.5 6.5M12 13L18.5 6.5M5 11V6H10M19 11V6H14'],
  merge: ['M5.5 4L12 11.5M18.5 4L12 11.5V20.5M8 16.5L12 20.5L16 16.5'],
  retreating: [`${SHIELD}M15.5 11.5H8.5M11.5 8.5L8.5 11.5L11.5 14.5`, SHIELD],

  /* The machine */
  menu: ['M3.5 6.5H20.5M3.5 12H20.5M3.5 17.5H20.5'],
  close: ['M5.5 5.5L18.5 18.5M18.5 5.5L5.5 18.5'],
  play: ['', '', 'M7 4.5L19.5 12L7 19.5Z'],
  pause: ['', '', 'M6.5 5H10.5V19H6.5ZM13.5 5H17.5V19H13.5Z'],
  skip: ['M18.5 5V19', '', 'M4.5 5L11 12L4.5 19ZM11 5L17.5 12L11 19Z'],
  slower: ['', '', 'M12 5V19L4 12ZM20 5V19L12 12Z'],
  faster: ['', '', 'M4 5L12 12L4 19ZM12 5L20 12L12 19Z'],
  plus: ['M12 5V19M5 12H19'],
  minus: ['M5 12H19'],
  zoomIn: [`${circle(10.5, 10.5, 6.5)}M15.2 15.2L21 21M10.5 7.5V13.5M7.5 10.5H13.5`, circle(10.5, 10.5, 6.5)],
  zoomOut: [`${circle(10.5, 10.5, 6.5)}M15.2 15.2L21 21M7.5 10.5H13.5`, circle(10.5, 10.5, 6.5)],
  overview: ['M3.5 6L9 3.5L15 6L20.5 3.5V18L15 20.5L9 18L3.5 20.5ZM9 3.5V18M15 6V20.5', 'M9 3.5L15 6V20.5L9 18Z'],
  fullscreen: ['M3.5 9V3.5H9M15 3.5H20.5V9M20.5 15V20.5H15M9 20.5H3.5V15'],
  settings: [
    `${circle(12, 12, 3.2)}M10.4 3H13.6L14.1 5.7L16.1 6.8L18.7 5.8L20.3 8.6L18.2 10.4V13.6L20.3 15.4L18.7 18.2L16.1 17.2L14.1 18.3L13.6 21H10.4L9.9 18.3L7.9 17.2L5.3 18.2L3.7 15.4L5.8 13.6V10.4L3.7 8.6L5.3 5.8L7.9 6.8L9.9 5.7Z`,
    'M10.4 3H13.6L14.1 5.7L16.1 6.8L18.7 5.8L20.3 8.6L18.2 10.4V13.6L20.3 15.4L18.7 18.2L16.1 17.2L14.1 18.3L13.6 21H10.4L9.9 18.3L7.9 17.2L5.3 18.2L3.7 15.4L5.8 13.6V10.4L3.7 8.6L5.3 5.8L7.9 6.8L9.9 5.7Z',
  ],
  soundOn: [`${SPEAKER}M15.5 9C17 10.8 17 13.2 15.5 15M18 6.5C21 9.6 21 14.4 18 17.5`, SPEAKER],
  soundOff: [`${SPEAKER}M15.5 9.5L20.5 14.5M20.5 9.5L15.5 14.5`, SPEAKER],
  save: ['M4 4H17L20 7V20H4ZM8 4V9.5H15.5V4M7.5 20V13.5H16.5V20', 'M7.5 20V13.5H16.5V20Z'],
  load: ['M3.5 19.5V5H9.5L11.5 7.5H19.5V10.5M3.5 19.5L6.5 10.5H22L19 19.5Z', 'M3.5 19.5L6.5 10.5H22L19 19.5Z'],
  help: ['M5 3.5H17.5V20.5H7C5.6 20.5 5 19.6 5 18.6ZM5 18.6C5 17.6 5.6 17 7 17H17.5M9 8.6C9 5.6 13.8 5.6 13.8 8.4C13.8 10.2 11.4 10 11.4 12', 'M5 3.5H17.5V17H7C5.6 17 5 17.6 5 18.6Z', 'M10.6 13H12.2V14.6H10.6Z'],
  info: [`${circle(12, 12, 8.5)}M12 11V17`, circle(12, 12, 8.5), 'M11 7H13V9H11Z'],
  warning: ['M12 3.5L21.5 20.5H2.5ZM12 9.5V15', 'M12 3.5L21.5 20.5H2.5Z', 'M11.1 16.5H12.9V18.3H11.1Z'],
  check: ['M4.5 12.5L10 18L19.5 6.5'],
  lock: ['M5.5 11H18.5V20.5H5.5ZM8 11V7.5A4 4 0 0 1 16 7.5V11M12 14V17.5', 'M5.5 11H18.5V20.5H5.5Z'],
  back: ['M10 5L3.5 12L10 19M3.5 12H20.5'],
  install: ['M12 3.5V14M7.5 10L12 14.5L16.5 10M4 16V20.5H20V16'],
  update: ['M19.5 12A7.5 7.5 0 1 1 16.8 6.2M17.5 2.5V6.8H13'],

  /** A house with columns, as governments sit in everywhere */
  government: ['M2.5 9.5L12 3.5L21.5 9.5ZM5.5 9.5V17.5M9.8 9.5V17.5M14.2 9.5V17.5M18.5 9.5V17.5M3.5 17.5H20.5M2 20.5H22', 'M2.5 9.5L12 3.5L21.5 9.5Z'],

  /* The war */
  war: ['M4 4L15.5 15.5M20 4L8.5 15.5M12.7 18.3L18.3 12.7M11.3 18.3L5.7 12.7M16.5 16.5L20.5 20.5M7.5 16.5L3.5 20.5'],
  battle: [BURST, BURST],
  peace: ['M4 12.5C7 7.5 11 7 13.5 9.5L21 6.5C20.5 12.5 17 16.5 11.5 16.5L6.5 20.5L7.5 15.5C5.5 15 4.3 14 4 12.5ZM13.5 9.5C12.5 7.5 12.8 5.2 14.5 3.5', 'M4 12.5C7 7.5 11 7 13.5 9.5L21 6.5C20.5 12.5 17 16.5 11.5 16.5L6.5 20.5L7.5 15.5C5.5 15 4.3 14 4 12.5Z'],
  battleWon: [`${circle(12, 15, 5.5)}M8 10.5L5 3H9.5L12 8.5L14.5 3H19L16 10.5`, circle(12, 15, 5.5), 'M12 11.8L13 14L15.3 14.2L13.6 15.8L14.1 18L12 16.8L9.9 18L10.4 15.8L8.7 14.2L11 14Z'],
  battleLost: [`${SHIELD}M13.5 3.5L10.5 9.5L14 12L10 20`, SHIELD],
  regionTaken: [`M6 21V3.5${FLAG}M12.5 21V16.5M9.8 19L12.5 16.2L15.2 19`, FLAG],
  regionLost: [`M6 21V3.5${FLAG}M12.5 16V20.5M9.8 18L12.5 20.8L15.2 18`, ''],
  flag: [`M6 21V3.5${FLAG}`, FLAG],
  whiteFlag: [`M6 21V3.5${FLAG}M9 21H3`, ''],
  star: ['', '', STAR],
  medal: [`${circle(12, 15, 5.5)}M8 10.5L5 3H9.5L12 8.5L14.5 3H19L16 10.5`, circle(12, 15, 5.5), 'M12 11.8L13 14L15.3 14.2L13.6 15.8L14.1 18L12 16.8L9.9 18L10.4 15.8L8.7 14.2L11 14Z'],
  focus: [`${circle(12, 12, 8)}${circle(12, 12, 3.2)}M12 1.5V6.5M12 17.5V22.5M1.5 12H6.5M17.5 12H22.5`, circle(12, 12, 3.2)],
  faction: ['M2.5 7.5L6.5 6L12 8.5L17.5 6L21.5 7.5V15L18.5 15.5L13 20L11 19.5L5.5 15.5L2.5 15ZM12 8.5L8.5 12C10 13.6 11.8 13.2 13 11.8L18.5 15.5', 'M2.5 7.5L6.5 6L12 8.5L17.5 6L21.5 7.5V15L18.5 15.5L13 20L11 19.5L5.5 15.5L2.5 15Z'],
  shield: [SHIELD, SHIELD],
  attack: ['M3 12H16M11 5.5L18 12L11 18.5M21 4V20'],
  arrow: ['M3.5 18.5C5 12 9 8.5 15 8.5M11 3.5L16.5 8.5L11 13.5M20.5 4V20'],
  line: ['M3 17L8 13L13 15.5L21 8M5 8L8 4.5M8 4.5V8.5M8 4.5H4M14 7.5L17 4M17 4V8M17 4H13'],
  front: ['M2.5 16C6 11 9 17.5 12.5 14S18.5 10.5 21.5 13', '', 'M4.2 12.4L6.2 6.5L9 12.6ZM10.6 13.6L13.4 7.4L15.4 11.6ZM17 10.6L20 5L21.6 11.2Z'],
  units: [`M8.5 11A3 3 0 1 1 8.5 5A3 3 0 1 1 8.5 11M3 19.5V17.5C3 14.8 5 13.5 8.5 13.5S14 14.8 14 17.5V19.5ZM17.5 8V14M14.5 11H20.5`, 'M3 19.5V17.5C3 14.8 5 13.5 8.5 13.5S14 14.8 14 17.5V19.5Z'],
  halt: ['M8.3 3.5H15.7L20.5 8.3V15.7L15.7 20.5H8.3L3.5 15.7V8.3ZM8 12H16', 'M8.3 3.5H15.7L20.5 8.3V15.7L15.7 20.5H8.3L3.5 15.7V8.3Z'],
  disband: ['M4 5H20V19H4ZM8.5 9L15.5 15M15.5 9L8.5 15'],
  army: ['M3 5.5H21V18.5H3ZM3 5.5L21 18.5M21 5.5L3 18.5', 'M3 5.5H21V18.5H3Z'],
  supply: ['M2.5 7H14V16.5H2.5ZM14 10H18.5L21.5 13V16.5H14', 'M2.5 7H14V16.5H2.5Z', `${circle(7, 17.8, 2.2)}${circle(17.5, 17.8, 2.2)}`],
  training: ['M4 14.5L12 9L20 14.5M4 20L12 14.5L20 20', '', 'M12 1.8L13.2 4.4L16 4.7L13.9 6.6L14.5 9.4L12 8L9.5 9.4L10.1 6.6L8 4.7L10.8 4.4Z'],
  report: [`${DOC}M14.5 3V7H18.5M8.5 11H15.5M8.5 14H15.5M8.5 17H13`, DOC],
  calendar: ['M3.5 5.5H20.5V20.5H3.5ZM3.5 10H20.5M8 3V7.5M16 3V7.5', 'M3.5 5.5H20.5V10H3.5Z', 'M7 13H9.5V15.5H7ZM12 13H14.5V15.5H12Z'],
  aid: ['M4 8.5L12 4.5L20 8.5V16.5L12 20.5L4 16.5ZM4 8.5L12 12.5L20 8.5M12 12.5V20.5', 'M4 8.5L12 12.5V20.5L4 16.5Z'],
  strength: ['M12 20.5L4.5 13C1.5 9.6 4 5 7.8 5C9.8 5 11.2 6 12 7.6C12.8 6 14.2 5 16.2 5C20 5 22.5 9.6 19.5 13Z', 'M12 20.5L4.5 13C1.5 9.6 4 5 7.8 5C9.8 5 11.2 6 12 7.6C12.8 6 14.2 5 16.2 5C20 5 22.5 9.6 19.5 13Z'],
  organization: ['M4 20.5V14.5H8V20.5M10 20.5V9.5H14V20.5M16 20.5V4.5H20V20.5M2.5 20.5H21.5', 'M4 20.5V14.5H8V20.5ZM10 20.5V9.5H14V20.5ZM16 20.5V4.5H20V20.5Z'],
  moves: ['M4.5 5.5L11 12L4.5 18.5M12.5 5.5L19 12L12.5 18.5'],
  retreat: ['M19.5 5.5L13 12L19.5 18.5M11.5 5.5L5 12L11.5 18.5'],

  /* What fights */
  infantry: [`${HELMET}M7 15.5V17C7 19.4 9 21 12 21S17 19.4 17 17V15.5`, HELMET],
  tank: [
    'M8 10.5L9 6H15L16 10.5M15.4 8H22.5M3.5 10.5H19L21.5 14H1.5ZM5.2 14H18.8A3 3 0 0 1 18.8 20H5.2A3 3 0 0 1 5.2 14Z',
    'M8 10.5L9 6H15L16 10.5ZM3.5 10.5H19L21.5 14H1.5Z', `${circle(6, 17, 1.1)}${circle(10, 17, 1.1)}${circle(14, 17, 1.1)}${circle(18, 17, 1.1)}`,
  ],
  artillery: [`${circle(12.5, 15.5, 4.5)}M8.5 11.5L20.5 5.5L21.8 8.2L15.8 11.2M8.6 13.5L2 18.5M12.5 7L15 11`, circle(12.5, 15.5, 4.5), circle(12.5, 15.5, 1.3)],
  air: ['M12 2.5C13.2 3.4 13.6 5 13.6 7.5L22 11.5V14L13.4 12.6L13 17.5L16 19.5V21L12 20L8 21V19.5L11 17.5L10.6 12.6L2 14V11.5L10.4 7.5C10.4 5 10.8 3.4 12 2.5Z', 'M12 2.5C13.2 3.4 13.6 5 13.6 7.5L22 11.5V14L13.4 12.6L13 17.5L16 19.5V21L12 20L8 21V19.5L11 17.5L10.6 12.6L2 14V11.5L10.4 7.5C10.4 5 10.8 3.4 12 2.5Z'],

  /** A crane */
  building: ['M6 20.5V4.5H20.5M6 9L10.5 4.5M17.5 4.5V10M3 20.5H12M15 10.5H20V15H15Z', 'M15 10.5H20V15H15Z'],
  /* What feeds it */
  factory: [`${FACTORY}M7 17.5V14.5M11.7 17.5V14.5M16.5 17.5V14.5`, FACTORY],
  steel: ['M8 6H17L15.5 11H6.5ZM3.5 13H11.5L13 18.5H2ZM13.5 13H20.5L22 18.5H15', 'M8 6H17L15.5 11H6.5ZM3.5 13H11.5L13 18.5H2Z'],
  oil: ['M5 5C5 2.8 19 2.8 19 5V19C19 21.2 5 21.2 5 19ZM5 5C5 7.2 19 7.2 19 5M5 10C5 12.2 19 12.2 19 10M5 15C5 17.2 19 17.2 19 15', 'M5 10C5 12.2 19 12.2 19 10V15C19 17.2 5 17.2 5 15Z'],
  rubber: [`${circle(12, 12, 9)}${circle(12, 12, 4)}M12 3V8M12 16V21M3 12H8M16 12H21`, `${circle(12, 12, 9)}`],

  /* The ground */
  plains: ['M2.5 18.5H21.5M4 15C8 12.5 16 12.5 20 15M7 12V8M7 8L5 6.5M7 8L9 6.5M12.5 11V6M12.5 6L10.5 4.5M12.5 6L14.5 4.5M18 12V8.5M18 8.5L16.2 7M18 8.5L19.8 7'],
  forest: ['M8 3.5L12.5 10H10L14 16H2L6 10H3.5ZM8 16V20.5M16.5 7L20 12H18L21.5 17H16M17 17V20.5', 'M8 3.5L12.5 10H10L14 16H2L6 10H3.5Z'],
  hills: ['M2 19L8.5 7.5L13 15M10.5 19L16 10L22 19ZM2 19H10.5', 'M2 19L8.5 7.5L13 15L10.5 19Z'],
  mountains: [
    'M1.5 20L9 4.5L16.5 20ZM12.6 12L16 7L22.5 20H16.5M6.2 10.3L7.8 12L9 10.2L10.2 12L11.8 10.3', 'M1.5 20L9 4.5L16.5 20Z',
  ],
  marsh: [
    'M2 16.5C4 15 6 15 8 16.5S12 18 14 16.5S18 15 22 16.5M5 20.5C7 19.3 9 19.3 11 20.5M13.5 20.5C15.5 19.3 17.5 19.3 19.5 20.5M8 13V5M11.5 13.5V7.5M5 13.5C5 11 4.2 9.4 2.8 8.4M16 13.5C16 9.5 17.2 7 19.5 5.5',
    'M2 16.5C4 15 6 15 8 16.5S12 18 14 16.5S18 15 22 16.5V20.5H2Z', 'M7 3.2H9V8.6H7ZM10.5 6.2H12.5V10.8H10.5Z',
  ],
  desert: [
    `M2 20.5C6 14.5 10 13.5 13 16C15 17.6 18 17.5 22 15.5M2 20.5H22M9 20.5C10 18.4 11.4 17 13 16${circle(17.5, 6.5, 3)}M6.5 14V4.5M6.5 11.5H3.8V7.5M6.5 9.5H9.2V6.5`,
    'M2 20.5C6 14.5 10 13.5 13 16C11.4 17 10 18.4 9 20.5Z', circle(17.5, 6.5, 1.4),
  ],
  fortress: ['M5 20.5V4H8.5V7H10.5V4H13.5V7H15.5V4H19V20.5M2.5 20.5H21.5M10 20.5V15.5H14V20.5M5 11H19', 'M5 20.5V11H19V20.5H14V15.5H10V20.5Z'],
  city: ['M3 20.5V11H9V20.5M9 20.5V4L15 6.5V20.5M15 20.5V10.5H21V20.5M2 20.5H22M11.8 9.5V11.5M11.8 14V16M5.8 14V16M18 13.5V15.5', 'M9 20.5V4L15 6.5V20.5Z'],
  river: ['M7 2.5C12 6 3.5 9.5 8.5 13.5S9 18.5 9 21.5M15 2.5C20 6 11.5 9.5 16.5 13.5S17 18.5 17 21.5', 'M7 2.5C12 6 3.5 9.5 8.5 13.5S9 18.5 9 21.5H17C17 18.5 21.5 17.5 16.5 13.5S20 6 15 2.5Z'],
  sea: ['M2.5 8C5 5.5 7 5.5 9 8S13 10.5 15 8S19 5.5 21.5 8M2.5 13C5 10.5 7 10.5 9 13S13 15.5 15 13S19 10.5 21.5 13M2.5 18C5 15.5 7 15.5 9 18S13 20.5 15 18S19 15.5 21.5 18'],
} as const satisfies Readonly<Record<string, Drawing>>;

export type IconName = keyof typeof drawings;
/** The lines of an icon, and its tinted part, for a canvas. */
export const linesOf = (name: IconName): Drawing => drawings[name];

export const iconNames = Object.keys(drawings) as readonly IconName[];

const NS = 'http://www.w3.org/2000/svg';

/** A picture for the eye only. What it means has to stand next to it, or in the label of its button. */
export function icon(name: IconName, className = ''): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icon ${className}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  const [line, tint, solid] = drawings[name] as Drawing;
  for (const [d, part] of [[tint, 'tint'], [line, 'line'], [solid, 'solid']] as const) {
    if (!d) continue;
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', part);
    svg.append(path);
  }
  return svg;
}

/** Changes the picture on a button that lasts. */
export function setIcon(node: Element, name: IconName): void {
  const now = node.querySelector(':scope > .icon');
  if (now?.getAttribute('data-name') === name) return;
  const next = icon(name);
  next.dataset.name = name;
  if (now) now.replaceWith(next);
  else node.prepend(next);
}

/** Fills in the pictures that index.html asks for. */
export function placeIcons(root: ParentNode): void {
  for (const node of root.querySelectorAll<HTMLElement>('[data-icon]')) setIcon(node, node.dataset.icon as IconName);
}

/** The icon of a type of unit, or of what a production line makes. */
const KINDS: Readonly<Record<string, IconName>> = {
  infantry: 'infantry', guns: 'infantry', tank: 'tank', tanks: 'tank', artillery: 'artillery', air: 'air', planes: 'air',
  building: 'building', factory: 'factory',
};
export const kindIcon = (id: string): IconName => KINDS[id] ?? 'factory';
