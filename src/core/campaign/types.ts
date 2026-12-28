import type { BattleAction, BattleEvent, BattleState, Ruleset } from '../types';

/*
 * Campaign data: what the content files provide. As in battles, every id is a plain string.
 * A side is whoever acts as one: a country, or a bloc like the Allies in the smaller campaigns.
 */

/** So much of each thing, such as equipment or resources. */
export type Amounts = Readonly<Record<string, number>>;

/*
 * The map has two levels. A region is what the game calls a state: it has a city, factories, resources and an owner. It is made of
 * provinces, and those are what armies stand in, march through and fight for. The province with the city has the same id as its region.
 */

export interface RegionDef {
  /** The side its people are on. That side can train units here, others cannot. */
  readonly home: string;
  /** The side that holds it at the start, when that is not its home side: an occupied country. */
  readonly holder?: string;
  /** The country whose units are raised here. Without one, units go by the name of their side. */
  readonly nation?: string;
  /** The only unit types its city can train. Without this, all of them. */
  readonly trains?: readonly string[];
  /** Factories at the start. A region that has some has a city, which is also a source of supply. */
  readonly factories?: number;
  /** Resources it gives, as a flow: one unit keeps one factory busy. */
  readonly resources?: Amounts;
}

export interface ProvinceDef {
  /** The region it is a part of. */
  readonly region: string;
  /** The kind of ground, from the campaign rules. */
  readonly terrain: string;
  /** What the towns in it count for: how much a country minds losing it, and how much others want it. */
  readonly points?: number;
  /** Neighboring provinces, and how many kilometers it is to the middle of each. */
  readonly neighbors: Readonly<Record<string, number>>;
  /** Those of its neighbors that are across the water. */
  readonly sea?: readonly string[];
  /** Those across water so narrow that it takes no ships to land there. */
  readonly strait?: readonly string[];
  /** Those on the other bank of a river. */
  readonly rivers?: readonly string[];
  /** What fortresses add to the defense of the side it belongs to: 1 doubles it. */
  readonly fort?: number;
}

/** What the kinds of ground on the campaign map do to a march and a fight. */
export interface CampaignGround {
  /** The terrain of a battle map that is most like it. Its cover and what it does to an attack count here as well. */
  readonly like: string;
  /** Share of their speed that units keep on their way into it. */
  readonly speed: number;
  /** How many times as well it is defended as that terrain. */
  readonly defense?: number;
}

/** How a country is governed. It decides whom it may stand with, and whom it may attack. */
export type Ideology = 'democratic' | 'fascist' | 'communist' | 'neutral';

/** How the people and the powers of a country lean: shares that add up to 100. */
export type Support = Readonly<Record<Ideology, number>>;

/** How one government gives way to another of a different kind: by votes, by the army or the palace, or by force of arms. */
export type WayOfChange = 'referendum' | 'coup' | 'civilWar';

/** What the government of a country rests on. Only campaigns that name `ideologies` have this. */
export interface Politics {
  readonly rule: Ideology;
  readonly support: Support;
  /** Who has a seat next to the head of the government, and since which tick. */
  readonly advisers: readonly { readonly id: string; readonly since: number }[];
  /** The majority wants another government. It gets one on that tick, if nothing changes. */
  readonly crisis: { readonly to: Ideology; readonly way: WayOfChange; readonly until: number } | null;
  /**
   * The country fights itself, for or against a new government, until that tick. `help` counts the deliveries of arms from each
   * country abroad: above zero for the rebels, below for the government.
   */
  readonly war: {
    readonly to: Ideology; readonly since: number; readonly until: number; readonly help: Readonly<Record<string, number>>;
  } | null;
  /** The tick until which the country is in disorder after a change. */
  readonly unrest: number;
  /** What its people are used to. It pulls them back, and follows them after a change. */
  readonly roots: Support;
  /** The tick of the last change of government, or null for the government of the start, and the share of its land that was lost by then. */
  readonly since: number | null;
  readonly lostThen: number;
}

/** A campaign for the ideas of one country in another one. */
export interface Influence {
  readonly by: string;
  readonly on: string;
  readonly since: number;
}

/** A coup of history on its day, or an uprising that leads to a civil war until another one. */
export interface Upheaval {
  readonly side: string;
  readonly on: string;
  readonly to: Ideology;
  readonly until?: string;
  /** Points of support that the new camp gains on that day. */
  readonly mood: number;
  /** It only comes while the government has less support than that. */
  readonly below: number;
}

export interface CampaignScenario {
  readonly id: string;
  readonly sides: readonly string[];
  /** Sides that can be picked by the player. Without this, all of them. */
  readonly playable?: readonly string[];
  /** Which sides fight together: they win together and may use each other's land. */
  readonly factions?: Readonly<Record<string, string>>;
  /** Pairs of sides that are at war at the start. */
  readonly wars: readonly (readonly [string, string])[];
  /** First day, as year-month-day. It starts at midnight. */
  readonly startDate: string;
  /** Sides with the ships to land on an enemy coast. Without this, everybody can. */
  readonly landings?: readonly string[];
  /** Sides whose fleets close the seas to the trade of their enemies. */
  readonly blockades?: readonly string[];
  /** A side wins as soon as it and its friends hold all of these. */
  readonly goals: Readonly<Record<string, readonly string[]>>;
  /**
   * Cities that decide a world war, per faction. It wins when all of them have fallen: to one of its own, or to
   * somebody else who is not its enemy. Then `goals` only say what each side is after.
   */
  readonly victory?: Readonly<Record<string, readonly string[]>>;
  /** If nobody has won by this day, this side has. Without a name, it is the faction that has come closest to its goal. */
  readonly deadline?: { readonly date: string; readonly winner?: string };
  /** Countries that act all over the map. The others look after their own borders. */
  readonly majors?: readonly string[];
  /** How each country is governed at the start, how its people lean, and what they are used to, if that is something else. */
  readonly ideologies?: Readonly<Record<string, Ideology>>;
  readonly support?: Readonly<Record<string, Support>>;
  readonly roots?: Readonly<Record<string, Support>>;
  readonly upheavals?: readonly Upheaval[];
  /** Countries that a government wants to win over, and since when, the most wanted first. The computer goes by it. */
  readonly interests?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** The day from which on the computer backs coups abroad in a campaign that follows history. */
  readonly coupsFrom?: string;
  /** What the members of each faction have in common. */
  readonly blocs?: Readonly<Record<string, Ideology>>;
  /** With this, countries give up when they have lost too much. */
  readonly surrender?: {
    /** Countries whose land overseas fights on when they fall. */
    readonly exiles: readonly string[];
    /** Share of a country's own factories and land that it can lose, for those that are unlike the others. */
    readonly limits: Readonly<Record<string, number>>;
  };
  /** Share of its attack a unit keeps when it lands, where that differs from the rules. */
  readonly landing?: number;
  /** Days that ships take to load before troops go ashore on a coast the enemy holds. It gives the other side time to get there. */
  readonly loading?: number;
  /**
   * How well a side's troops are led, trained and equipped, from a date on: 1.2 is a fifth more out of every attack
   * and defense. This is where the war changes over the years. The first entry counts from the start.
   */
  readonly skill?: Readonly<Record<string, readonly (readonly [from: string, skill: number])[]>>;
  /** Most units a side has the men for. */
  readonly men?: Readonly<Record<string, number>>;
  /** Equipment a side gets every month from a date on, whatever it holds. More than one adds up. */
  readonly aid?: readonly { readonly side: string; readonly from: string; readonly equipment: Amounts }[];
  /** Resources a side gets from outside the map or by trade, all the time. */
  readonly imports?: Readonly<Record<string, Amounts>>;
  /** Equipment in store at the start. Without it, a side has what its lines make in a while. */
  readonly stock?: Readonly<Record<string, Amounts>>;
  /** The focus tree of each side that has one, and what of it is done at the start. */
  readonly focuses?: Readonly<Record<string, { readonly tree: string; readonly done?: readonly string[] }>>;
  /** The region each country is run from. */
  readonly capitals?: Readonly<Record<string, string>>;
  /** Countries that go along when a certain friend attacks somebody. */
  readonly followers?: Readonly<Record<string, string>>;
  /** Who has promised to help whom. */
  readonly guarantees?: readonly (readonly [string, string])[];
  readonly regions: Readonly<Record<string, RegionDef>>;
  readonly provinces: Readonly<Record<string, ProvinceDef>>;
  /**
   * Units at the start: how many of each type stand in a region, for the side that holds it. They spread out over its provinces,
   * with those next to an enemy first. An army that is given to a province other than the one with the city stands in that one.
   */
  readonly armies: Readonly<Record<string, Readonly<Record<string, number>>>>;
  /** Whose units they are, where it is not the region's own country that defends it. */
  readonly troops?: Readonly<Record<string, string>>;
  /** A side that is caught off guard: weaker at first, and in no state to attack until a date. */
  readonly surprised?: {
    readonly side: string;
    readonly hp: number;
    readonly org: number;
    readonly until: string;
  };
}

export interface CampaignRules {
  /** Unit types and terrain are the same as in hex battles. */
  readonly battle: Ruleset;
  readonly hoursPerTick: number;
  /** Kilometers a day on friendly ground, per unit type. */
  readonly speed: Readonly<Record<string, number>>;
  /** Share of that speed on ground the enemy holds. */
  readonly enemyGround: number;
  /** Kilometers a day over the water, for everybody who cannot fly. */
  readonly seaSpeed: number;
  /** Days it takes to raise a unit, per type, and most that a city raises at a time. */
  readonly trainDays: Readonly<Record<string, number>>;
  readonly trainLimit: number;
  /** Share of its factories and resources that a region gives to a side it does not belong to. */
  readonly capturedOutput: number;
  /** Share of its output that a side at peace puts into its army. */
  readonly peaceOutput: number;
  /** Share of its men that a country at peace has under arms, by how it is governed. */
  readonly mobilized: Readonly<Record<Ideology, number>>;
  /** Share of its own factories and land that a country can lose along with its capital, and without that. */
  readonly giveUp: readonly [withCapital: number, without: number];
  readonly industry: IndustryRules;
  /** Share of the rest below that a unit gets on ground its side has no home on. */
  readonly farFromHome: number;
  /** What a supplied unit wins back in a day: strength, and organization when it stands or marches. */
  readonly restHp: number;
  readonly restOrg: number;
  readonly marchOrg: number;
  /** What a unit without supply loses in a day. */
  readonly hungerHp: number;
  readonly hungerOrg: number;
  /** The kinds of ground that provinces have. */
  readonly ground: Readonly<Record<string, CampaignGround>>;
  readonly combat: CombatRules;
  readonly battlefield: BattlefieldRules;
  /** The focus trees, by name. */
  readonly focuses: Readonly<Record<string, FocusTree>>;
  /** What the governments have to decide, by the name of their focus tree. */
  readonly decisions: Readonly<Record<string, Readonly<Record<string, DecisionDef>>>>;
  /** Ways other than that of history that the computer can take through those decisions. */
  readonly paths: Readonly<Record<string, Readonly<Record<string, PathDef>>>>;
  readonly prisoners: PrisonerRules;
  /** What is special about how a country fights and talks, by the name of its focus tree. */
  readonly doctrines: Readonly<Record<string, Doctrine>>;
  readonly requests: RequestRules;
  readonly politics: PoliticsRules;
}

/** What somebody next to the head of the government does there. */
export interface AdviserDef {
  /** Points of support a month. */
  readonly drift?: Readonly<Partial<Record<Ideology, number>>>;
  /** What it does to the output of the factories: -0.04 is 4% less. */
  readonly production?: number;
  /** Share by which pressure and campaigns from abroad are weaker, by which the war wears people out less, and by which own campaigns abroad are stronger. */
  readonly shield?: number;
  readonly calm?: number;
  readonly reach?: number;
  /** What it costs in trust with every great power that is governed otherwise. */
  readonly trust?: number;
}

/** All numbers of the ideology system. IDEOLOGY.md explains them. Everything that is "a month" is in points of support. */
export interface PoliticsRules {
  readonly advisers: Readonly<Record<string, AdviserDef>>;
  /** Seats in the government of a great power, and of any other country. */
  readonly seats: readonly [major: number, minor: number];
  /** Days until an adviser makes a difference, and until one can be sent away. */
  readonly settleDays: number;
  readonly stayDays: number;
  /** Share of the way back to where it began that support goes in a month. */
  readonly roots: number;
  /** What a government that need not stand for election does for its own ideas, a month. */
  readonly incumbent: number;
  /** The most that focuses and decisions can do for the same ideas, a month. */
  readonly mostDrift: number;
  /** How a country was governed in history, by its name. It counts in campaigns that are only about the war. */
  readonly history: Readonly<Record<string, Ideology>>;
  readonly exhaustion: {
    /** Months of war against great powers that count as one whole point, and the most that time alone comes to. */
    readonly months: number;
    readonly time: number;
    /** Share of that for a country that others have attacked. What it has lost is held against the enemy, not against its government. */
    readonly attacked: number;
    /** What losing all of its land counts for one that has begun a war, and what the capital does. */
    readonly land: number;
    readonly capital: number;
    /** The most it can come to, and what the government loses a month for each whole point of it. */
    readonly most: number;
    readonly cost: number;
    /** From here on, a new government asks for peace at any price. */
    readonly broken: number;
  };
  readonly neighbor: {
    /** A month, from a great power that is infinitely stronger, and the most from all of them. */
    readonly push: number;
    readonly most: number;
  };
  /** Share of what comes from abroad that a great power feels. */
  readonly resist: number;
  readonly campaign: {
    /** A month, with all the leverage there can be. */
    readonly push: number;
    /** Leverage across the sea or a third country, next to that over a neighbor or a friend. */
    readonly far: number;
    /** Campaigns that a great power, and any other country, can pay for at a time, and the share of its output that each costs. */
    readonly most: readonly [major: number, minor: number];
    readonly cost: number;
  };
  /** Support with which another government comes without a push. */
  readonly majority: number;
  /** Support with which it can be pushed through from inside before that. */
  readonly push: number;
  /** Days from there to the change. */
  readonly crisisDays: number;
  /** Support a government needs to fight for its place, and when only its own will decides. */
  readonly stand: number;
  readonly lastStand: number;
  readonly civilWar: {
    readonly days: number;
    /** Share of its output, and of the rest of its troops. */
    readonly output: number;
    readonly rest: number;
    /** Share of its strength that every unit has lost at the end. */
    readonly loss: number;
    /** What the army is worth for the camp it leans to, by the ideas of that camp. */
    readonly army: Readonly<Record<Ideology, number>>;
    /** What one delivery from abroad is made of, what the first and each later one is worth, and the days until the next one. */
    readonly arms: Amounts;
    readonly help: readonly number[];
    readonly again: number;
    /** The most that all of them together can do for one camp, and the trust each costs with great powers that help the other. */
    readonly most: number;
    readonly trust: number;
  };
  readonly overthrow: {
    /** Support that a coup needs, and the days that a campaign abroad has to run first. */
    readonly from: number;
    readonly days: number;
    /** What it takes at least, and how much of that for each man-unit the country can raise. */
    readonly arms: Amounts;
    readonly perMan: number;
    /** Days that have to pass after a change in that country, and after the last coup that the same country has backed. */
    readonly pause: number;
    /** What trust from -100 to 100 and leverage from 0 to 1 are worth next to a point of support. */
    readonly trust: number;
    readonly leverage: number;
    /** What each great power counts that stands with the country, and how much a worn out government helps. */
    readonly guard: number;
    readonly worn: number;
  };
  /** Days of disorder after a change, by the way it came, and the shares of output and rest in that time. */
  readonly unrest: Readonly<Record<WayOfChange, number>> & { readonly output: number; readonly rest: number };
  /** What the new government gains at once. */
  readonly honeymoon: number;
  /** How much of the new mood the people take for granted from then on: the rest is what they were used to before. */
  readonly settled: number;
  /** Trust that whoever has backed a change wins, and that the leader of the faction of that kind does without. */
  readonly thanks: readonly [backed: number, kin: number];
  /** How near the ideas are to each other, from 0 to 1, as "a|b" in alphabetical order. The same ones are 1, and what is not here is 0. */
  readonly kin: Readonly<Record<string, number>>;
  /** What governments of the same kind, and great powers of opposite kinds, think better or worse of each other in a month, and how far that goes. */
  readonly bond: { readonly same: number; readonly opposed: number; readonly most: number };
  /** Trust in one of its great powers with which a country can join the faction of its own kind. */
  readonly joinAt: number;
}

export interface Doctrine {
  /** More units than usual wait behind the lines of a hex battle, and on the big map those who wait their turn rest at a share of the usual. */
  readonly reserve?: { readonly waiting: number; readonly rest: number };
  readonly scorched?: Scorched;
  /** What speaks for or against something for this country only. */
  readonly views?: readonly View[];
  /** And what it can say to those it asks for something. */
  readonly pleas?: readonly View[];
  /** What it asks of others who fight the same enemy. */
  readonly asks?: readonly Request[];
}

/** Land of its own that a country has to give up is burned: for so many days, whoever stands there recovers and marches at a share of the usual. */
export interface Scorched {
  readonly days: number;
  readonly rest: number;
  readonly speed: number;
  readonly when?: readonly FocusCondition[];
}

export interface View extends Reason {
  readonly about: 'exchange' | 'pocket' | Request;
  readonly when?: readonly FocusCondition[];
}

/** Supplies, or a landing on the coast of the enemy. */
export type Request = 'aid' | 'front';

export interface RequestRules {
  /** Days for which each promise counts. */
  readonly days: Readonly<Record<Request, number>>;
  /** Days until somebody can ask for the same again. */
  readonly again: number;
  /** What is sent every month, out of the stores of whoever has promised it. */
  readonly aid: Amounts;
  /** What a promised landing gains, because it is prepared sooner: 0.2 is a fifth. */
  readonly landing: number;
  /** Trust won by a promise that was kept, lost by one that was broken, and lost by a refusal. */
  readonly kept: number;
  readonly broken: number;
  readonly refused: number;
}

export interface PrisonerRules {
  /** Men of a full unit, in HP. */
  readonly perUnit: number;
  /** What a holder's troops rest less for as many prisoners as it has men itself, and the most that this can become. */
  readonly upkeep: number;
  readonly mostUpkeep: number;
  /** Share of the men in captivity that a country cannot replace with others. */
  readonly missing: number;
  /** Share of those who come home that takes up arms again at once, and the units they form. */
  readonly fit: number;
  readonly unitType: string;
  /** A unit without supply that is down to so much strength cannot go on. */
  readonly starved: number;
}

/** Focuses by id, in the order in which the computer takes them. */
export type FocusTree = Readonly<Record<string, FocusDef>>;

export interface FocusDef {
  readonly branch: 'political' | 'industry' | 'military';
  /** Column and row in the picture of the tree. */
  readonly at: readonly [column: number, row: number];
  /** The part of the picture it stands in, if the tree has several with a heading each. */
  readonly lane?: string;
  readonly days: number;
  /** All of these have to be done first. */
  readonly needs?: readonly string[];
  /** Doing one of these rules it out, and the other way around. */
  readonly excludes?: readonly string[];
  readonly when?: readonly FocusCondition[];
  /** The computer waits for this day, or never takes it. */
  readonly ai?: string;
  /** What else has to be so before the computer takes it. A person can take it anyway. */
  readonly aiWhen?: readonly FocusCondition[];
  readonly effects: readonly FocusEffect[];
}

/** A choice that comes up by itself. */
export interface DecisionDef {
  /** The first day on which it can come up, and the day from which on it no longer does. */
  readonly from: string;
  readonly until?: string;
  readonly when?: readonly FocusCondition[];
  /** Days to make up one's mind. After that it goes as in history. */
  readonly days: number;
  /** What happened in the real war comes first. */
  readonly options: Readonly<Record<string, OptionDef>>;
}

export interface OptionDef {
  readonly when?: readonly FocusCondition[];
  /** What happens at once. */
  readonly effects?: readonly FocusEffect[];
  readonly later?: readonly Consequence[];
}

/** What comes of a decision after so many days, if the world is still like that. */
export interface Consequence {
  readonly after: number;
  readonly when?: readonly FocusCondition[];
  readonly effects: readonly FocusEffect[];
}

/** A set of decisions that make sense together. Whatever is not in it goes as in history. */
export interface PathDef {
  /** How often the computer takes it, next to the others. */
  readonly weight: number;
  readonly choices: Readonly<Record<string, string>>;
}

export interface SideStory {
  /** The option taken, by decision. */
  readonly taken: Readonly<Record<string, string>>;
  /** Decisions that wait for an answer, and the tick until which they do. */
  readonly open: readonly { readonly id: string; readonly until: number }[];
  /** What is still to come of those that were made: the consequence with that place in the list, on that day. */
  readonly pending: readonly { readonly decision: string; readonly option: string; readonly index: number; readonly on: string }[];
  /** And what has come of them, on which day. */
  readonly came: readonly { readonly decision: string; readonly option: string; readonly index: number; readonly on: string }[];
}

export type FocusCondition =
  | { readonly type: 'date'; readonly from: string }
  /** At war with a side, or with anybody. It can also be about somebody else. */
  | { readonly type: 'atWar'; readonly on?: string; readonly who?: string }
  | { readonly type: 'atPeace'; readonly on?: string }
  /** The side has lost its capital, or is not there. */
  | { readonly type: 'fallen'; readonly side: string }
  /** We or our friends hold a region. */
  | { readonly type: 'holds'; readonly region: string }
  /** A side, or this one, has decided so. */
  | { readonly type: 'chose'; readonly side?: string; readonly decision: string; readonly option: string }
  /** What another side thinks of this one, from -100 to 100. */
  | { readonly type: 'trust'; readonly side: string; readonly atLeast: number }
  | { readonly type: 'friends'; readonly side: string }
  /** How a side, or this one, is governed, and what share of its people leans one way. */
  | { readonly type: 'rule'; readonly ideology: Ideology; readonly side?: string }
  | { readonly type: 'support'; readonly ideology: Ideology; readonly atLeast: number; readonly side?: string }
  | { readonly type: 'not'; readonly of: FocusCondition }
  | { readonly type: 'any'; readonly of: readonly FocusCondition[] };

/** Numbers of a side that focuses can change. */
export type Stat =
  | 'production' | 'building' | 'learning' | 'wear'
  | 'attack' | 'defense' | 'landing' | 'speed' | 'organization' | 'repair' | 'training';

export type FocusEffect =
  /** Changes a number for good, by a share of it: 0.1 is a tenth more. */
  | { readonly type: 'boost'; readonly stat: Stat; readonly by: number; readonly units?: readonly string[] }
  | { readonly type: 'factories'; readonly count: number; readonly region?: string }
  | { readonly type: 'resources'; readonly amounts: Amounts }
  | { readonly type: 'equipment'; readonly amounts: Amounts }
  | { readonly type: 'units'; readonly unitType: string; readonly count: number; readonly region?: string }
  /** Equipment every month for others, while they are at war. */
  | { readonly type: 'send'; readonly to: readonly string[]; readonly equipment: Amounts }
  /** Declares war. Whoever does not see it coming is caught off guard for some days. */
  | { readonly type: 'war'; readonly on: string; readonly surprise?: number }
  /** Takes over a country, or some regions, without a fight. */
  | { readonly type: 'annex'; readonly side: string }
  /** Regions change hands without a fight: to the side itself, or to another one. */
  | { readonly type: 'take'; readonly regions: readonly string[]; readonly from: readonly string[]; readonly to?: string }
  /** On paper means without joining the wars of the others. */
  | { readonly type: 'invite'; readonly side: string; readonly faction: string; readonly onPaper?: boolean }
  | { readonly type: 'join'; readonly faction: string; readonly onPaper?: boolean }
  | { readonly type: 'enterWars'; readonly with: string }
  | { readonly type: 'guarantee'; readonly side: string }
  /** The ships it takes to land on an enemy coast. */
  | { readonly type: 'ships' }
  /** From now on, nobody catches the army off guard. */
  | { readonly type: 'alert' }
  /** What another side thinks of this one. */
  | { readonly type: 'trust'; readonly side: string; readonly by: number }
  /** More support for some ideas at once, or a little more every month for good. */
  | { readonly type: 'sway'; readonly ideology: Ideology; readonly by: number }
  | { readonly type: 'drift'; readonly ideology: Ideology; readonly by: number }
  /** Another government takes over: by votes, or by a coup. */
  | { readonly type: 'regime'; readonly ideology: Ideology; readonly way: WayOfChange }
  /** What the side's faction has to hold to win, in place of what the campaign says. */
  | { readonly type: 'aim'; readonly cities: readonly string[] }
  /** A focus is done without the work. */
  | { readonly type: 'finish'; readonly focus: string }
  /** An offer to another side, which weighs it like any other. */
  | { readonly type: 'propose'; readonly to: string; readonly deal: Deal }
  /** Something that another side does. */
  | { readonly type: 'as'; readonly side: string; readonly effect: FocusEffect };

export interface IndustryRules {
  readonly resources: readonly string[];
  /** What factories can make: months of work of one factory for one piece, and resources each factory needs. */
  readonly equipment: Readonly<Record<string, { readonly cost: number; readonly needs: Amounts }>>;
  /** What it takes to set up a unit of each type. */
  readonly unitNeeds: Readonly<Record<string, Amounts>>;
  /** Share of a unit's equipment that wears out in a month. */
  readonly wear: number;
  /** How well a factory works on its first day on a line, and how long it takes to do it well. */
  readonly startEfficiency: number;
  readonly learnDays: number;
  /** Share of its work a line still does without any resources. */
  readonly shortage: number;
  /** Months of work of one factory that a new factory takes. */
  readonly buildCost: number;
  /** How the factories are divided at the start, and months of output that are in store. */
  readonly startShares: Amounts;
  readonly startMonths: number;
}

export interface CombatRules {
  /** Organization lost in a tick to one enemy when attack equals defense, with average luck. */
  readonly pace: number;
  /** Strength lost for each point of organization. */
  readonly bite: number;
  /** Units that fit in the front line for an attack from one direction, and more for each other one. */
  readonly width: number;
  readonly flank: number;
  /** Guns that can support them from behind. */
  readonly guns: number;
  /** An attacker with less organization than this breaks off. */
  readonly breakOff: number;
  /** Share of its attack a unit keeps when it comes over the water, and without supply. */
  readonly landing: number;
  readonly hungry: number;
  /** Share of its attack a unit keeps when it comes over a river. */
  readonly river: number;
  /** How many provinces away from its base an air wing helps. */
  readonly airRange: number;
  /** Share of its defense that a surprised side has. */
  readonly surprised: number;
  /** What digging in adds to the defense, and how many days it takes. */
  readonly digIn: number;
  readonly digDays: number;
  /** Strength an air wing loses in a tick over a battle, for each HP a strike costs in a hex battle. */
  readonly flak: number;
  /** Terrain the attackers stand on, and whatever a battle map has nothing else for. */
  readonly openGround: string;
}

/** How a province turns into a battle map. */
export interface BattlefieldRules {
  /** Most units an army brings to the map, and most air wings. */
  readonly units: number;
  readonly wings: number;
  /** Most units that come along and wait in the reserve, when an army has more. */
  readonly reserve: number;
  /** Organization that a wing loses with every call. */
  readonly callOrg: number;
  /** Columns and rows for the smallest armies, and for full ones. */
  readonly smallest: readonly [cols: number, rows: number];
  readonly largest: readonly [cols: number, rows: number];
  /** The attackers have this many turns. */
  readonly turns: number;
  /** An army that has lost this share of its HP gives way. */
  readonly giveWay: number;
  /** Terrain under the flags at the back of each army. */
  readonly flagGround: string;
  /** What lies on the open ground, per terrain of the province. Later patches cover earlier ones. */
  readonly ground: Readonly<Record<string, readonly GroundPatch[]>>;
}

export interface GroundPatch {
  readonly terrain: string;
  /** About how much of the map it covers, and how many hexes one patch has. */
  readonly share: number;
  readonly size: number;
  /** A long thin patch, like a stream. */
  readonly line?: boolean;
  /** Only where the defenders stand. */
  readonly near?: 'defender';
}

/** Everything about a campaign that never changes while it is played. */
export interface World {
  readonly scenario: CampaignScenario;
  readonly rules: CampaignRules;
  /** The real ground of a province, as it is for an attack from another one. Without it, battles make up their own. */
  readonly battleground?: (province: string, from: string) => Battleground | null;
}

/** Terrain for the largest battle map, row by row. */
export interface Battleground {
  /** Which side of it the attackers come from. */
  readonly attackersLeft: boolean;
  readonly rows: readonly (readonly string[])[];
}

/*
 * Campaign state: plain JSON values only.
 */

/** Organization of a unit that is fully rested. */
export const FULL_ORG = 100;

export interface CampaignUnit {
  readonly id: string;
  readonly side: string;
  readonly nation: string;
  readonly type: string;
  /** 1, 2, 3... among its country's units of the same type. */
  readonly number: number;
  readonly province: string;
  /** Strength: men and equipment. At 0 the unit is gone. */
  readonly hp: number;
  /** Organization, from 0 to 100: how long it can keep fighting. At 0 it falls back. */
  readonly org: number;
  /** The provinces it still has to go to, in order. If the first one is defended, it attacks. */
  readonly path: readonly string[];
  /** Kilometers it has covered on the way to the first one. */
  readonly covered: number;
  /** Days it has been digging in where it stands. */
  readonly dug: number;
  /** The army it belongs to. */
  readonly group: string | null;
  /** Its way was given to it directly, so its army leaves it alone until it is there. */
  readonly byHand: boolean;
}

export type Stance = 'careful' | 'balanced' | 'bold';

/** What an army is to do: advance until it holds a whole line, or strike along an arrow. */
export interface GroupPlan {
  readonly type: 'line' | 'arrow';
  /** The provinces of the line, or those along the arrow with its point last. */
  readonly provinces: readonly string[];
}

/** An army: units that look after a part of the front together. Only sides played by a person have them. */
export interface ArmyGroup {
  readonly id: string;
  readonly side: string;
  readonly number: number;
  /** The provinces it holds against the enemy. They move with the front. */
  readonly front: readonly string[];
  /**
   * The province in `front` where its arrow starts, as long as another army looks after that too: nobody leaves it before
   * somebody else has come.
   */
  readonly loan?: string;
  /** The tick on which its first units got there. */
  readonly loanSince?: number;
  /** Without a plan it only holds its front. */
  readonly plan: GroupPlan | null;
  /** Whether the plan is being carried out, or only drawn. */
  readonly running: boolean;
  readonly stance: Stance;
  /** Whether new units join it. */
  readonly recruits: boolean;
}

export interface TrainingOrder {
  readonly side: string;
  readonly region: string;
  readonly unitType: string;
  /** The tick on which it is ready. */
  readonly ready: number;
}

/** A battle between armies on the campaign map, while it lasts. */
export interface ProvinceBattle {
  readonly since: number;
  readonly attacker: string;
  readonly defender: string;
  /** Strength lost so far. */
  readonly attackerLoss: number;
  readonly defenderLoss: number;
}

export interface ProductionLine {
  readonly factories: number;
  /** From 0 to 1. It grows while the line runs. */
  readonly efficiency: number;
}

/** What a side makes and has in store. */
export interface Industry {
  readonly pool: Amounts;
  readonly lines: Readonly<Record<string, ProductionLine>>;
  /** Months of work that have gone into the next factory. */
  readonly built: number;
  /** What the staff looks after for a person who plays this side. */
  readonly staff: { readonly lines: boolean; readonly training: boolean; readonly focuses: boolean };
}

/** A side's way through its focus tree. */
export interface FocusState {
  readonly done: readonly string[];
  readonly current: string | null;
  /** Days of work on the current one. */
  readonly days: number;
}

/** Troops without supply, with the enemy around them. */
export interface Pocket {
  readonly side: string;
  /** All the land that is cut off, the province of one of its units first. */
  readonly provinces: readonly string[];
  readonly unitIds: readonly string[];
  /** The tick on which it was cut off. */
  readonly since: number;
}

/** Why somebody decides one way or the other. Above zero speaks for it. */
export interface Reason {
  readonly id: string;
  readonly weight: number;
}

/** How a peace draws the borders: everybody keeps the regions they run, or gives back what belongs to the others. */
export type PeaceTerms = 'lines' | 'before';

/** What one country proposes to another. `give` and `get` are meant from the one who makes the offer. */
export type Deal =
  /** So many prisoners go home on both sides, in HP. */
  | { readonly type: 'exchange'; readonly give: number; readonly get: number }
  /** So much of these resources every month, for some time. */
  | { readonly type: 'trade'; readonly give: Amounts; readonly get: Amounts }
  /** The guns fall silent for some time. To make that easier, the one who asks for it sends so many prisoners home, in HP. */
  | { readonly type: 'armistice'; readonly men: number }
  | { readonly type: 'peace'; readonly terms: PeaceTerms }
  /** Help against an enemy that both are fighting. */
  | { readonly type: 'request'; readonly what: Request };

/** What one country has promised another that fights the same enemy. */
export interface Pledge {
  readonly by: string;
  readonly to: string;
  readonly what: Request;
  /** The tick on which it ends. */
  readonly until: number;
}

/** A trade that is going on. What `a` gives, `b` gets. */
export interface Trade {
  readonly a: string;
  readonly b: string;
  readonly give: Amounts;
  readonly get: Amounts;
  /** The tick on which it ends. */
  readonly until: number;
}

export interface Offer {
  /** "from|to|kind": there is only one of a kind at a time. */
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly deal: Deal;
  /** The tick on which it is off the table. */
  readonly until: number;
}

export interface CampaignState {
  readonly schema: 9;
  readonly scenarioId: string;
  readonly seed: number;
  /** How many ticks have passed. */
  readonly tick: number;
  /** Who holds each province: whose troops were there last. */
  readonly holders: Readonly<Record<string, string>>;
  /** Who runs each region. It stays with its owner until that has lost the last province of it. */
  readonly owners: Readonly<Record<string, string>>;
  /** The side each region belongs to by right: it can train there, and gets it back from its friends. */
  readonly homes: Readonly<Record<string, string>>;
  /** The faction of each side that has one. */
  readonly factions: Readonly<Record<string, string>>;
  /** Promises to help, as "helper|helped". */
  readonly guarantees: readonly string[];
  /** Countries that have given up and do not have their capital back. */
  readonly fallen: readonly string[];
  /** Sides that were caught off guard, and the day on which they have got over it. */
  readonly caught: Readonly<Record<string, string>>;
  readonly focus: Readonly<Record<string, FocusState>>;
  /** Pairs of sides at war, as "a|b" with the two in alphabetical order. */
  readonly wars: readonly string[];
  /** The tick on which a war began, by its pair. Those of the start are not in it. */
  readonly begun: Readonly<Record<string, number>>;
  /** Who has begun each of these wars. In those of the start it is the first of the two. */
  readonly attackers: Readonly<Record<string, string>>;
  readonly units: readonly CampaignUnit[];
  readonly groups: readonly ArmyGroup[];
  /** Factories in each region that has any. */
  readonly factories: Amounts;
  readonly industry: Readonly<Record<string, Industry>>;
  readonly training: readonly TrainingOrder[];
  /** How many units of each type a country has had, for their numbers. Keys are "nation type". */
  readonly raised: Readonly<Record<string, number>>;
  /** Battles going on, by province. */
  readonly battles: Readonly<Record<string, ProvinceBattle>>;
  /** The battle being played on the hex map right now. Until it is settled, time stands still. */
  readonly hexBattle: HexBattle | null;
  /** What the governments have decided, and what is still to come of it. */
  readonly story: Readonly<Record<string, SideStory>>;
  /** The path the computer takes with a country, when it does not follow history. */
  readonly paths: Readonly<Record<string, string>>;
  /** Effects of decisions that count from now on, by side. See `lastingEffect`. */
  readonly lasting: Readonly<Record<string, readonly string[]>>;
  /** What two sides think of each other, by "a|b" like wars: from -100 to 100, and 0 where nothing is written. */
  readonly trust: Amounts;
  /** Cities that a faction has to hold to win, where a decision has changed them. */
  readonly aims: Readonly<Record<string, readonly string[]>>;
  readonly pockets: readonly Pocket[];
  /** Prisoners in HP, as "holder|side they are from". */
  readonly prisoners: Amounts;
  /** Offers that nobody has answered yet. */
  readonly offers: readonly Offer[];
  /** When an offer of a kind was last made, by its id: nobody asks for the same thing every day. */
  readonly asked: Readonly<Record<string, number>>;
  /** Sides that may not attack each other, as "a|b" like wars, and the tick on which that ends: in an armistice, or after a peace. */
  readonly truces: Readonly<Record<string, number>>;
  readonly trades: readonly Trade[];
  readonly pledges: readonly Pledge[];
  /** Provinces that were burned on a retreat, and the tick until which that is felt. */
  readonly scorched: Amounts;
  /** What each government rests on. Empty in campaigns that are only about the war. */
  readonly politics: Readonly<Record<string, Politics>>;
  /** Campaigns that countries run for their ideas in others. */
  readonly influence: readonly Influence[];
  /** The side that took the last goal, or that held out. Nothing happens after that. */
  readonly winner: string | null;
}

export interface HexBattle {
  readonly province: string;
  /** Who fights, as the battle map knows them: allied units count for the first one's side. */
  readonly attacker: string;
  readonly defender: string;
  readonly attackerIds: readonly string[];
  readonly defenderIds: readonly string[];
  readonly state: BattleState;
}

/** What a side can tell its army to do. Orders can be given at any time, also while paused. */
export type Order =
  /** March to a province, and attack whoever stands in the way. */
  | { readonly type: 'move'; readonly unitIds: readonly string[]; readonly to: string; readonly byPlan?: boolean }
  /** Stop marching or attacking. */
  | { readonly type: 'halt'; readonly unitIds: readonly string[] }
  | { readonly type: 'train'; readonly region: string; readonly unitType: string }
  /** Put so many factories on each of these production lines. */
  | { readonly type: 'lines'; readonly factories: Amounts }
  | { readonly type: 'staff'; readonly lines?: boolean; readonly training?: boolean; readonly focuses?: boolean }
  /** Start on a focus, or stop. Work on one that is left is lost. */
  | { readonly type: 'focus'; readonly focus: string | null }
  /** Stand with a faction in its wars, or attack a country. */
  | { readonly type: 'join'; readonly faction: string }
  | { readonly type: 'declare'; readonly on: string }
  /** Set up armies along the whole front, in place of those there are. */
  | { readonly type: 'organize' }
  /** Put units into an army, into a new one, or into none. */
  | { readonly type: 'assign'; readonly unitIds: readonly string[]; readonly group: string | 'new' | null }
  | { readonly type: 'disband'; readonly group: string }
  /** Give an army a part of the front. */
  | { readonly type: 'front'; readonly group: string; readonly provinces: readonly string[] }
  | { readonly type: 'plan'; readonly group: string; readonly plan: GroupPlan | null }
  | {
      readonly type: 'manage';
      readonly group: string;
      readonly running?: boolean;
      readonly stance?: Stance;
      readonly recruits?: boolean;
    }
  | { readonly type: 'decide'; readonly decision: string; readonly option: string }
  /** The pocket around a province lays down its arms. */
  | { readonly type: 'surrender'; readonly province: string }
  | { readonly type: 'offer'; readonly to: string; readonly deal: Deal }
  | { readonly type: 'answer'; readonly offer: string; readonly yes: boolean }
  /** Give somebody a seat in the government, or take it away again. */
  | { readonly type: 'appoint'; readonly adviser: string; readonly out?: boolean }
  /** Start or stop a campaign for our ideas in another country. */
  | { readonly type: 'influence'; readonly on: string; readonly stop?: boolean }
  /** Help those who want our kind of government in another country to seize power. */
  | { readonly type: 'overthrow'; readonly on: string }
  /** Change our own kind of government, before a majority asks for it. */
  | { readonly type: 'reform'; readonly to: Ideology }
  /** Do not give way to the majority. */
  | { readonly type: 'resist' }
  /** Arms for one of the two camps of a civil war. */
  | { readonly type: 'arm'; readonly on: string; readonly rebels: boolean }
  /** Take a battle to the hex map, play it there, and carry over the result. */
  | { readonly type: 'fight'; readonly province: string }
  | { readonly type: 'battle'; readonly action: BattleAction }
  | { readonly type: 'settle' };

export type CampaignEvent =
  | { readonly type: 'hexBattle'; readonly events: readonly BattleEvent[] }
  /** Troops have marched into a province from another one. */
  | { readonly type: 'captured'; readonly side: string; readonly from: string; readonly province: string }
  /** A region has a new owner, after the old one has lost all of it. */
  | { readonly type: 'regionTaken'; readonly side: string; readonly from: string; readonly region: string }
  | { readonly type: 'battleStarted'; readonly province: string; readonly attacker: string; readonly defender: string }
  | {
      readonly type: 'battleEnded';
      readonly province: string;
      readonly attacker: string;
      readonly defender: string;
      readonly won: boolean;
      readonly attackerLoss: number;
      readonly defenderLoss: number;
    }
  /** Beaten and with nowhere to fall back to: they are taken prisoner. */
  | { readonly type: 'trapped'; readonly side: string; readonly by: string; readonly province: string; readonly units: number; readonly men: number }
  /** Cut off from supply, and out of it again. */
  | { readonly type: 'encircled'; readonly side: string; readonly by: string; readonly province: string; readonly units: number }
  | { readonly type: 'relieved'; readonly side: string; readonly province: string; readonly units: number }
  /** A pocket has laid down its arms. */
  | { readonly type: 'surrendered'; readonly side: string; readonly by: string; readonly province: string; readonly units: number; readonly men: number }
  /** Prisoners have come home. Some of them have formed new units. */
  | { readonly type: 'freed'; readonly side: string; readonly from: string; readonly men: number; readonly units: number }
  /** A decision has come up, has been made, and has led to something later. */
  | { readonly type: 'decision'; readonly side: string; readonly decision: string }
  | { readonly type: 'decided'; readonly side: string; readonly decision: string; readonly option: string }
  | { readonly type: 'consequence'; readonly side: string; readonly decision: string; readonly option: string; readonly index: number }
  | { readonly type: 'offered'; readonly offer: Offer }
  | { readonly type: 'answered'; readonly offer: Offer; readonly yes: boolean }
  /** Two sides have stopped shooting until a tick, and that time is over. */
  | { readonly type: 'armistice'; readonly side: string; readonly with: string; readonly until: number }
  | { readonly type: 'truceOver'; readonly side: string; readonly with: string }
  | { readonly type: 'peace'; readonly side: string; readonly with: string; readonly terms: PeaceTerms }
  /** A promise to another country was kept, or it was not. */
  | { readonly type: 'promise'; readonly side: string; readonly to: string; readonly what: Request; readonly kept: boolean }
  | { readonly type: 'arrived'; readonly side: string; readonly region: string; readonly unitType: string }
  /** An army has taken all that its plan was about. */
  | { readonly type: 'planDone'; readonly side: string; readonly group: string; readonly province: string }
  /** A side starts to get aid, or gets more than before. */
  | { readonly type: 'aid'; readonly side: string }
  | { readonly type: 'focusDone'; readonly side: string; readonly focus: string }
  | { readonly type: 'war'; readonly side: string; readonly on: string }
  | { readonly type: 'joined'; readonly side: string; readonly faction: string }
  | { readonly type: 'guaranteed'; readonly side: string; readonly other: string }
  | { readonly type: 'annexed'; readonly side: string; readonly other: string }
  /** A country gives up. What it had overseas may go on. */
  | { readonly type: 'capitulated'; readonly side: string }
  | { readonly type: 'handedOver'; readonly side: string; readonly region: string }
  | { readonly type: 'built'; readonly side: string; readonly region: string }
  /** A majority wants another government, or has thought better of it. */
  | { readonly type: 'crisis'; readonly side: string; readonly to: Ideology; readonly way: WayOfChange }
  | { readonly type: 'crisisOver'; readonly side: string }
  /** A country fights itself. Without `won` it has just begun, otherwise it says whether the rebels have. */
  | { readonly type: 'civilWar'; readonly side: string; readonly to: Ideology; readonly won?: boolean }
  /** A new kind of government, and who abroad has helped it into office. */
  | { readonly type: 'regime'; readonly side: string; readonly from: Ideology; readonly to: Ideology; readonly way: WayOfChange; readonly by?: string }
  | { readonly type: 'influence'; readonly by: string; readonly on: string; readonly stop: boolean }
  | { readonly type: 'armed'; readonly by: string; readonly on: string; readonly rebels: boolean }
  /** A country has left the faction it was in. */
  | { readonly type: 'left'; readonly side: string; readonly faction: string }
  | { readonly type: 'won'; readonly side: string };

export interface CampaignResult {
  readonly state: CampaignState;
  readonly events: readonly CampaignEvent[];
}
