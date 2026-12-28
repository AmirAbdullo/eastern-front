import {
  appointProblem, armProblem, campaignsBy, campsOf, coupFrom, coupReasons, freeToGo, ideologies, influenceProblem, isNextTo, resistProblem,
  leverageOf, overthrowProblem, priceOf, reformProblem, trendOf, wayOf,
} from '../core/campaign/ideology';
import type { CampaignState, Ideology, Order, World } from '../core/campaign/types';
import { areEnemies, isThere, ruleOf, ticksPerDay } from '../core/campaign/world';
import { t } from '../text';
import { reasonList } from './dealText';
import { closeFromOutside } from './dialogs';
import { flagIcons } from './flags';
import { icon, type IconName } from './icons';
import { ideaMark } from './ideas';
import { element, flaggedLine, gauge, part } from './parts';
import { officerPicture } from './portraits';
import {
  adviserFacts, capital, causeText, crisisText, dateOn, exact, goodsText, holdOf, ideologyName, isStill, leverageParts, lossOf, monthText, reasonsFor, signed, tiredOf, whole,
  type Hold,
} from './politicsText';
import { setTip } from './tooltip';

export interface PoliticsActions {
  /** What can be taken back, or costs little. */
  give(order: Order): void;
  /** These ask first. */
  reform(to: Ideology): void;
  resist(): void;
  overthrow(on: string): void;
}

export interface PoliticsBoard {
  /** Shows the government of a country. */
  open(side: string): void;
  update(world: World, state: CampaignState, player: string): void;
}

/** So many reasons show without asking for all of them. */
const FEW = 6;
/** Officers on army cards are counted from 1, so advisers get faces of their own. */
const FACES = 200;

/** Where it says why nothing can be ordered, once for all buttons. */
const STOP = 'politics-stop';

const holdIcons: Readonly<Record<Hold, IconName>> = { fallen: 'whiteFlag', firm: 'check', held: 'check', shaky: 'warning', crisis: 'warning', unrest: 'warning', war: 'war' };

/** What a look at one country needs. `own` is that of the player. */
interface Look {
  readonly world: World;
  readonly state: CampaignState;
  readonly player: string;
  readonly side: string;
  /** Why nothing at all can be ordered now, or null. */
  readonly stop: string | null;
}

const stopOf = ({ winner, hexBattle }: CampaignState): string | null =>
  (winner !== null ? t('politics.stop.over') : hexBattle !== null ? t('politics.stop.battle') : null);

/** A button that stays where it is when it cannot be used, and says why. The reason stands next to it as well. */
function action(id: string, text: string, problem: string | null, data: Readonly<Record<string, string>> = {}, className = '', label = text): HTMLElement[] {
  const button = element('button', className, text) as HTMLButtonElement;
  button.type = 'button';
  Object.assign(button.dataset, data, { action: id, key: [id, ...Object.values(data)].join(' ') });
  if (label !== text) button.setAttribute('aria-label', label);
  if (problem === null) return [button];
  button.setAttribute('aria-disabled', 'true');
  setTip(button, () => ({ title: label, warning: problem }), `why ${button.dataset.key}`);
  return [button, element('p', 'why', problem)];
}

/** A button that gives an order. */
function command({ stop }: Look, id: string, text: string, problem: string | null, data: Readonly<Record<string, string>> = {}, className = '', label = text): HTMLElement[] {
  if (stop === null) return action(id, text, problem, data, className, label);
  const [button] = action(id, text, stop, data, '', label);
  button!.setAttribute('aria-describedby', STOP);
  return [button!];
}

function section(className: string, title: string, ...content: (HTMLElement | string)[]): HTMLElement {
  const node = element('section', className);
  node.append(flaggedLine('h4', 'kicker', title, 13), ...content);
  return node;
}

/** The dialog about the government of a country: what its people want and why, and what the player can do about it. */
export function createPoliticsBoard(dialog: HTMLDialogElement, actions: PoliticsActions): PoliticsBoard {
  const find = part<HTMLInputElement>(dialog, 'find-country');
  const rows = part(dialog, 'country-rows');
  const about = part(dialog, 'about-country');
  const said = part(dialog, 'said');
  let looking = '';
  let latest: [World, CampaignState, string] | null = null;
  let shown = '';
  /** The player wants to see all reasons, and all who could take a seat although none is free. */
  let [all, candidates] = [false, false];
  part(dialog, 'close').addEventListener('click', () => dialog.close());
  closeFromOutside(dialog);
  find.placeholder = t('politics.find');

  /* ---------- The list of countries ---------- */

  function entry(state: CampaignState, id: string, share: Ideology): HTMLElement {
    const { support } = state.politics[id]!;
    const item = element('li', '');
    const button = element('button', 'country-entry') as HTMLButtonElement;
    button.type = 'button';
    Object.assign(button.dataset, { action: 'look-country', side: id, key: `look-country ${id}` });
    button.setAttribute('aria-pressed', String(id === looking));
    const flags = element('span', 'entry-flag');
    flags.append(...flagIcons(id, 15));
    const number = element('span', 'entry-share');
    number.append(ideaMark(share), element('span', 'for-readers', `${ideologyName(share)} `), `${whole(support[share])}%`);
    button.append(flags, element('span', 'entry-name', t(`side.${id}`)), number);
    item.append(button);
    return item;
  }

  function countries({ world, state, player }: Look): HTMLElement[] {
    const there = world.scenario.sides.filter((id) => state.politics[id] && isThere(state, world, id) && id !== player);
    const wanted = find.value.trim().toLowerCase();
    const byName = (a: string, b: string) => t(`side.${a}`).localeCompare(t(`side.${b}`), 'en');
    if (wanted !== '') {
      const found = [player, ...there].filter((id) => t(`side.${id}`).toLowerCase().includes(wanted)).toSorted(byName);
      return found.length > 0 ? found.map((id) => entry(state, id, ruleOf(state, id))) : [element('li', 'stats', t('politics.notFound'))];
    }
    const left = new Set(there);
    const take = (is: (id: string) => boolean): string[] => {
      const taken = [...left].filter(is);
      for (const id of taken) left.delete(id);
      return taken.toSorted(byName);
    };
    const campaigns = new Set(campaignsBy(state, player).map(({ on }) => on));
    const groups = {
      campaigns: take((id) => campaigns.has(id)),
      trouble: take((id) => !state.fallen.includes(id) && (!!state.politics[id]!.war || !!state.politics[id]!.crisis)),
      great: take((id) => world.scenario.majors?.includes(id) ?? false),
      near: take((id) => isNextTo(state, world, player, id)),
      others: take(() => true),
    };
    return [
      element('li', 'kicker', t('politics.group.own')), entry(state, player, ruleOf(state, player)),
      ...Object.entries(groups).flatMap(([group, ids]) => (ids.length === 0 ? [] : [
        // For a campaign it is our ideas that count.
        element('li', 'kicker', t(`politics.group.${group}`)), ...ids.map((id) => entry(state, id, ruleOf(state, group === 'campaigns' ? player : id))),
      ])),
    ];
  }

  /* ---------- What the people want ---------- */

  function head({ world, state, side }: Look): HTMLElement {
    const { rule, since } = state.politics[side]!;
    const node = element('header', 'country-head');
    const flags = element('span', 'country-flag');
    flags.append(...flagIcons(side, 72));
    const words = element('div', '');
    const faction = state.factions[side];
    const hold = holdOf(state, world, side);
    const stands = element('p', `hold ${hold}`, t(`politics.hold.${hold}`));
    stands.prepend(icon(holdIcons[hold]));
    const name = element('h3', '', t(`side.${side}`));
    // The region around it goes by this name.
    name.id = 'politics-country';
    words.append(name, element('p', '', [
      t(faction ? 'politics.rule' : 'politics.ruleAlone', { ideology: ideologyName(rule), faction: faction ? t(`faction.${faction}`) : '' }),
      ...(since === null ? [] : [t('politics.since', { date: dateOn(world, since) })]),
    ].join(' ')), stands);
    node.append(flags, words);
    return node;
  }

  function support({ world, state, side }: Look): HTMLElement {
    const { rule, support: now } = state.politics[side]!;
    const { majority } = world.rules.politics;
    const began = world.scenario.support?.[side];
    const trend = trendOf(state, world, side);
    const table = element('ul', 'ideas');
    table.append(...ideologies.map((id) => {
      const row = element('li', `idea${id === rule ? ' in-power' : ''}`);
      const name = element('span', 'idea-name', capital(ideologyName(id)));
      name.prepend(ideaMark(id));
      const bar = element('span', 'idea-bar');
      const fill = element('i', 'fill');
      fill.dataset.idea = id;
      bar.append(fill);
      bar.style.setProperty('--share', (now[id] / 100).toFixed(4));
      bar.style.setProperty('--majority', String(majority / 100));
      if (began) {
        bar.style.setProperty('--began', String(began[id] / 100));
        bar.append(element('i', 'began'));
      }
      const steady = isStill(trend[id]);
      const change = element('span', `idea-trend ${steady ? 'steady' : ''}`, monthText(trend[id]));
      row.append(name, element('strong', '', t('politics.share', { percent: exact(now[id]) })), bar, change,
        ...(began ? [element('span', 'idea-began', t('politics.began', { percent: Math.round(began[id]) }))] : []));
      return row;
    }));
    return section('wants', t('politics.support'), table, element('p', 'note', t('politics.majority', { percent: majority })));
  }

  function causes({ world, state, side }: Look): HTMLElement {
    if (state.politics[side]!.war) return section('causes', t('politics.causes'), element('p', 'stats', t('politics.causes.war')));
    if (state.fallen.includes(side)) return section('causes', t('politics.causes'), element('p', 'stats', t('politics.causes.fallen')));
    const reasons = reasonsFor(state, world, side);
    const table = element('ul', '');
    table.append(...reasons.slice(0, all ? Infinity : FEW).map((cause) => {
      const row = element('li', '');
      const idea = element('span', 'cause-idea', ideologyName(cause.ideology));
      idea.prepend(ideaMark(cause.ideology));
      row.append(flaggedLine('span', 'cause-name', causeText(cause), 14), idea, element('strong', '', signed(cause.by)));
      return row;
    }));
    const more = reasons.length - FEW;
    const button = element('button', 'all-reasons', all ? t('politics.causes.few') : t(more === 1 ? 'politics.causes.all.one' : 'politics.causes.all.other', { count: more })) as HTMLButtonElement;
    button.type = 'button';
    Object.assign(button.dataset, { action: 'all-reasons', key: 'all-reasons' });
    button.setAttribute('aria-expanded', String(all));
    const node = section('causes', t('politics.causes'), table, ...(more > 0 ? [button] : []));
    node.firstElementChild!.append(element('span', 'unit-of', t('politics.causesAbout')));
    return node;
  }

  function weariness({ world, state, side }: Look): HTMLElement {
    const tired = tiredOf(state, world, side);
    const { cost, broken } = world.rules.politics.exhaustion;
    const node = element('section', 'tired');
    const dial = gauge(t('politics.tired'), `${Math.round(tired * 100)}%`, tired, { icon: 'manpower', tip: 'tired', level: false });
    if (tired >= 0.6) dial.classList.add(tired >= 1 ? 'poor' : 'fair');
    node.append(dial, element('p', 'note', tired < 0.005 ? t('politics.tired.none')
      : t(tired >= 1 ? 'politics.tired.broken' : 'politics.tired.text', { by: exact(tired * broken * cost) })));
    return node;
  }

  /* ---------- What goes on ---------- */

  function trouble(look: Look): HTMLElement[] {
    const { world, state, player, side } = look;
    const { crisis, war, unrest, support: now, rule } = state.politics[side]!;
    const { politics } = world.rules;
    // Whoever has lost the country has nothing to fight about.
    if (state.fallen.includes(side)) return [];
    if (war) {
      const { output, rest, loss } = politics.civilWar;
      return [section('trouble', t('politics.war', { date: dateOn(world, war.until) }),
        element('p', '', [
          t('politics.war.text', { ideology: ideologyName(war.to), output: lossOf(output), rest: lossOf(rest), loss: Math.round(loss * 100) }),
          ...(side === player ? [t('politics.war.own')] : []),
        ].join(' ')), reasonList('camp', campsOf(state, world, side)), element('p', 'note', t('politics.war.plus')))];
    }
    if (crisis) {
      const ideology = ideologyName(crisis.to);
      const node = section('trouble', t('politics.crisis'), element('p', '', crisisText(state, world, side, player)));
      if (side !== player) return [node];
      const problem = resistProblem(state, world, side);
      const why = problem && t(`politics.crisis.${problem}`, { percent: politics.lastStand, have: exact(now[rule]) });
      node.append(element('p', '', t('politics.crisis.avoid', { ideology, percent: politics.majority })),
        ...command(look, 'resist', t('politics.crisis.resist'), why, {}, why ? '' : 'grave-button'),
        ...(why ? [] : [element('p', 'note', t('politics.crisis.resistNote'))]));
      return [node];
    }
    if (unrest <= state.tick) return [];
    const { output, rest } = politics.unrest;
    return [section('trouble', t('politics.unrest', { date: dateOn(world, unrest) }), element('p', '', t('politics.unrest.text', { output: lossOf(output), rest: lossOf(rest) })))];
  }

  /* ---------- The own country ---------- */

  const faceOf = (world: World, player: string, id: string): HTMLElement => {
    const frame = element('span', 'adviser-face');
    frame.append(officerPicture(player, FACES + Object.keys(world.rules.politics.advisers).indexOf(id)));
    return frame;
  };

  function adviserWords(world: World, id: string): HTMLElement {
    const words = element('div', 'adviser-words');
    words.append(element('h5', '', t(`adviser.${id}`)), element('p', 'adviser-facts', adviserFacts(world.rules.politics.advisers[id]!).join(' · ')));
    return words;
  }

  function cabinet(look: Look): { seats: HTMLElement; pool: HTMLElement[] } {
    const { world, state, player, stop } = look;
    const { advisers } = state.politics[player]!;
    const { politics } = world.rules;
    const seats = politics.seats[world.scenario.majors?.includes(player) ? 0 : 1];
    const table = element('ul', 'seats');
    table.append(...advisers.map(({ id, since }) => {
      const seat = element('li', 'seat');
      const words = adviserWords(world, id);
      const settled = since + politics.settleDays * ticksPerDay(world);
      const free = freeToGo(world, since);
      words.append(element('p', 'note', t(`adviserAbout.${id}`)), ...(settled > state.tick ? [element('p', 'note', t('politics.settling', { date: dateOn(world, settled) }))] : []),
        ...command(look, 'dismiss', t('politics.dismiss'), free > state.tick ? t('politics.dismiss.from', { date: dateOn(world, free) }) : null, { adviser: id }, '', `${t('politics.dismiss')}: ${t(`adviser.${id}`)}`));
      seat.append(faceOf(world, player, id), words);
      return seat;
    }), ...Array.from({ length: Math.max(seats - advisers.length, 0) }, () => {
      const seat = element('li', 'seat empty');
      const face = element('span', 'adviser-face');
      face.append(icon('manpower'));
      const words = element('div', 'adviser-words');
      words.append(element('h5', '', t('politics.advisers.empty')), element('p', 'note', t('politics.advisers.pick')));
      seat.append(face, words);
      return seat;
    }));
    const isFull = advisers.length >= seats;
    const node = section('cabinet', t('politics.advisers'), table);
    node.firstElementChild!.append(element('span', 'unit-of', t('politics.advisers.seats', { taken: advisers.length, all: seats })));
    if (isFull) {
      const button = element('button', 'all-reasons', t(candidates ? 'politics.advisers.hide' : 'politics.advisers.show')) as HTMLButtonElement;
      button.type = 'button';
      Object.assign(button.dataset, { action: 'show-candidates', key: 'show-candidates' });
      button.setAttribute('aria-expanded', String(candidates));
      node.append(button);
    }
    if (isFull && !candidates) return { seats: node, pool: [] };
    const others = element('ul', 'candidates');
    others.append(...Object.keys(politics.advisers).filter((id) => !advisers.some((one) => one.id === id)).map((id) => {
      const item = element('li', 'candidate');
      const problem = appointProblem(state, world, player, id);
      const why = stop ?? (problem && t(`politics.appoint.${problem}`));
      const [button] = command(look, 'appoint', t('politics.appoint'), why, { adviser: id }, '', `${t('politics.appoint')}: ${t(`adviser.${id}`)}`);
      const words = adviserWords(world, id);
      // What they are like, for whoever wants to know more than the numbers
      for (const node of [words, button!]) {
        setTip(node, () => ({ title: t(`adviser.${id}`), text: t(`adviserAbout.${id}`), ...(why ? { warning: why } : {}) }), `adviser ${id}`);
      }
      item.append(words, button!);
      return item;
    }));
    return { seats: node, pool: [section('pool', t('politics.advisers.candidates'), ...(isFull ? [element('p', 'why', t('politics.appoint.seat'))] : []), others)] };
  }

  function reforms(look: Look): HTMLElement {
    const { world, state, player, stop } = look;
    const { rule, support: now } = state.politics[player]!;
    const { push } = world.rules.politics;
    const table = element('ul', 'reforms');
    table.append(...ideologies.filter((id) => id !== rule).map((id) => {
      const row = element('li', 'reform');
      const problem = reformProblem(state, world, player, id);
      const name = element('span', 'reform-name', capital(t('politics.reform.row', { ideology: ideologyName(id) })));
      name.prepend(ideaMark(id));
      const why = problem && t(`politics.reform.${problem}`, { have: exact(now[id]), percent: push });
      const [button] = command(look, 'reform', t('politics.reform.do'), why, { to: id }, '', `${t('politics.reform.do')}: ${t('politics.reform.row', { ideology: ideologyName(id) })}`);
      row.append(name, element('span', 'why', why ?? (stop === null ? t('politics.reform.now', { way: t(`way.${wayOf(state, world, player, id)}`) }) : '')), button!);
      return row;
    }));
    return section('reform-box', t('politics.reform'), element('p', 'note', t('politics.reform.text', { percent: push })), table);
  }

  function abroad({ world, state, player }: Look): HTMLElement {
    const running = campaignsBy(state, player);
    const most = world.rules.politics.campaign.most[world.scenario.majors?.includes(player) ? 0 : 1];
    const rule = ruleOf(state, player);
    const table = element('ul', 'campaigns-abroad');
    table.append(...running.map(({ on }) => {
      const row = element('li', '');
      const button = element('button', '') as HTMLButtonElement;
      button.type = 'button';
      Object.assign(button.dataset, { action: 'look-country', side: on, key: `campaign ${on}` });
      button.setAttribute('aria-label', t('politics.look', { side: t(`side.${on}`) }));
      button.append(...flagIcons(on, 16), t(`side.${on}`));
      row.append(button, element('span', '', capital(t('politics.abroad.row', { ideology: ideologyName(rule), percent: exact(state.politics[on]!.support[rule]) }))));
      return row;
    }));
    const node = section('abroad', t('politics.abroad'), running.length > 0 ? table : element('p', 'note', t('politics.abroad.none')));
    node.firstElementChild!.append(element('span', 'unit-of', t('politics.abroad.count', { count: running.length, most })));
    return node;
  }

  /* ---------- Another country ---------- */

  function influence({ world, state, player, side }: Look): HTMLElement {
    const leverage = leverageOf(state, world, player, side);
    const table = element('ul', 'factors');
    table.append(...leverageParts(state, world, player, side).map(({ id, by }) => {
      const row = element('li', '', t(`politics.leverage.${id}`));
      row.append(element('strong', '', id === 'size' ? `${Math.round(by * 100)}%` : `× ${by.toFixed(2)}`));
      return row;
    }));
    return section('influence', t('politics.leverage'), gauge(t('politics.leverage.text'), `${Math.round(leverage * 100)}%`, leverage, { tip: 'leverage', level: false }), table);
  }

  function campaign(look: Look): HTMLElement {
    const { world, state, player, side } = look;
    const { push, cost, most } = world.rules.politics.campaign;
    const mine = campaignsBy(state, player);
    const running = mine.find(({ on }) => on === side);
    const rule = ruleOf(state, player);
    const vars = {
      by: signed(push * leverageOf(state, world, player, side)), cost: Math.round(cost * 100), count: mine.length,
      most: most[world.scenario.majors?.includes(player) ? 0 : 1], date: running ? dateOn(world, running.since) : '',
    };
    const problem = influenceProblem(state, world, player, side);
    const isFighting = state.politics[side]!.war !== null;
    return section('campaign-box', t('politics.campaign', { ideology: ideologyName(rule) }),
      element('p', '', t(running ? 'politics.campaign.running' : 'politics.campaign.text', vars)),
      ...(isFighting && running ? [element('p', 'why', t('politics.campaign.civilWar'))] : []),
      ...(running ? command(look, 'stop-influence', t('politics.campaign.stop'), null, { on: side })
        : command(look, 'influence', t('politics.campaign.start'), problem && t(`politics.campaign.${problem === 'running' ? 'running.why' : problem}`, vars), { on: side }, problem ? '' : 'main-button')));
  }

  function arms(look: Look): HTMLElement[] {
    const { world, state, player, side } = look;
    const { war } = state.politics[side]!;
    if (!war) return [];
    const { arms: price, help, again } = world.rules.politics.civilWar;
    const sent = war.help[player] ?? 0;
    const next = (state.asked[`${player}|${side}|arms`] ?? 0) + again * ticksPerDay(world);
    const why = (rebels: boolean): string | null => {
      const problem = armProblem(state, world, player, side, rebels);
      return problem && t(`politics.arms.${problem}`, { price: goodsText(price), date: dateOn(world, next) });
    };
    const [forRebels, forGovernment] = [why(true), why(false)];
    const buttons = element('div', 'pair');
    // The same reason for both is said once.
    const same = forRebels === forGovernment ? forRebels : null;
    for (const [rebels, problem] of [[true, forRebels], [false, forGovernment]] as const) {
      const [button, reason] = command(look, 'arm', t(rebels ? 'politics.arms.rebels' : 'politics.arms.government'), problem, { on: side, rebels: String(rebels) });
      const box = element('div', '');
      box.append(button!, ...(reason && same === null ? [reason] : []));
      buttons.append(box);
    }
    return [section('arms', t('politics.arms'),
      element('p', '', [
        t('politics.arms.text', { price: goodsText(price), by: new Intl.ListFormat('en-GB').format(help.map(String)), most: help.length }),
        ...(sent === 0 ? [] : [t(sent > 0 ? 'politics.arms.sent.rebels' : 'politics.arms.sent.government', { count: Math.abs(sent) })]),
      ].join(' ')), buttons, ...(same === null ? [] : [element('p', 'why', same)]))];
  }

  function coup(look: Look): HTMLElement[] {
    const { world, state, player, side } = look;
    const rule = ruleOf(state, player);
    if (rule === ruleOf(state, side) || state.politics[side]!.war) return [];
    const { overthrow } = world.rules.politics;
    const price = goodsText(priceOf(world, side));
    const problem = overthrowProblem(state, world, player, side);
    const running = campaignsBy(state, player).find(({ on }) => on === side);
    const from = coupFrom(state, world, player, side);
    const why = problem && t(`politics.coup.${problem === 'campaign' && running ? 'campaignUntil' : problem}`, {
      price, days: overthrow.days, percent: overthrow.from, have: exact(state.politics[side]!.support[rule]),
      date: problem === 'campaign' ? (running ? dateOn(world, running.since + overthrow.days * ticksPerDay(world)) : '') : Number.isFinite(from) ? dateOn(world, from) : '',
    });
    return [section('coup', t('politics.coup'),
      element('p', '', t('politics.coup.text', { ideology: ideologyName(rule), price, trust: overthrow.guard })),
      reasonList('coup', coupReasons(state, world, player, side)),
      ...command(look, 'overthrow', t('politics.coup.do'), why, { on: side }, problem ? '' : 'grave-button'))];
  }

  /* ---------- All of it ---------- */

  function describe(look: Look): HTMLElement[] {
    const { state, player, side, stop } = look;
    const [people, measures] = [element('div', 'people'), element('div', 'measures')];
    if (stop !== null) {
      const line = element('p', 'why', stop);
      line.id = STOP;
      measures.append(line);
    }
    // What the war costs does not count while the country is occupied.
    people.append(support(look), causes(look), ...(state.fallen.includes(side) ? [] : [weariness(look)]));
    if (side === player) {
      people.append(abroad(look));
      const { seats, pool } = cabinet(look);
      // The long list comes last, or nobody would find what is below it.
      measures.append(...trouble(look), seats, reforms(look), ...pool);
    } else {
      const isEnemy = areEnemies(state, player, side);
      measures.append(...trouble(look), ...(isEnemy ? [element('p', 'why', t('politics.campaign.war'))] : [
        ...(ruleOf(state, player) === ruleOf(state, side) ? [] : [influence(look)]), campaign(look), ...arms(look), ...coup(look),
      ]));
    }
    const columns = element('div', 'country-columns');
    columns.append(people, measures);
    return [head(look), columns];
  }

  function update(world: World, state: CampaignState, player: string): void {
    latest = [world, state, player];
    if (!dialog.open) return;
    if (!state.politics[player] || !isThere(state, world, player)) {
      dialog.close();
      return;
    }
    // A country that has gone off the map makes way for the own one.
    if (!state.politics[looking] || !isThere(state, world, looking)) looking = player;
    const look: Look = { world, state, player, side: looking, stop: stopOf(state) };
    const [entries, details] = [countries(look), describe(look)];
    // Only what looks different, so that a button does not go away under the mouse.
    const now = [...entries, ...details].map((node) => node.outerHTML).join('');
    if (now === shown) return;
    shown = now;
    const active = dialog.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const key = active?.dataset.key;
    const place = rows.scrollTop;
    rows.replaceChildren(...entries);
    rows.scrollTop = place;
    about.replaceChildren(...details);
    if (key === undefined) return;
    const same = [...dialog.querySelectorAll<HTMLElement>('[data-key]')].find((node) => node.dataset.key === key);
    // What was pressed is done, so there is nothing left where the focus was.
    (same ?? about).focus({ preventScroll: true });
  }

  function lookAt(side: string): void {
    looking = side;
    [all, candidates] = [false, false];
    if (latest) update(...latest);
    about.scrollTop = 0;
    // Everything on the right side is another one now. Readers of the screen hear whose it is and how it stands there.
    said.textContent = [...about.querySelectorAll('.country-head :is(h3, p)')].map((node) => node.textContent.replace(/[^.]$/, '$&.')).join(' ');
  }

  find.addEventListener('input', () => {
    if (latest) update(...latest);
    rows.scrollTop = 0;
    const count = rows.querySelectorAll('[data-side]').length;
    said.textContent = find.value.trim() === '' ? '' : count === 0 ? t('politics.notFound') : t(count === 1 ? 'politics.found.one' : 'politics.found.other', { count });
  });
  find.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    const first = rows.querySelector<HTMLElement>('[data-side]')?.dataset.side;
    if (find.value.trim() !== '' && first !== undefined) lookAt(first);
  });
  dialog.addEventListener('click', ({ target }) => {
    const button = target instanceof Element ? target.closest<HTMLElement>('[data-key]') : null;
    if (!button || !latest || button.getAttribute('aria-disabled') === 'true') return;
    const { action: id, side, adviser, on, to, rebels } = button.dataset;
    switch (id) {
      case 'look-country':
        lookAt(side!);
        break;
      case 'all-reasons':
        all = !all;
        update(...latest);
        break;
      case 'show-candidates':
        candidates = !candidates;
        update(...latest);
        break;
      case 'appoint':
        candidates = false;
        actions.give({ type: 'appoint', adviser: adviser! });
        break;
      case 'dismiss':
        actions.give({ type: 'appoint', adviser: adviser!, out: true });
        break;
      case 'influence':
        actions.give({ type: 'influence', on: on! });
        break;
      case 'stop-influence':
        actions.give({ type: 'influence', on: on!, stop: true });
        break;
      case 'arm':
        actions.give({ type: 'arm', on: on!, rebels: rebels === 'true' });
        break;
      case 'reform':
        actions.reform(to as Ideology);
        break;
      case 'resist':
        actions.resist();
        break;
      case 'overthrow':
        actions.overthrow(on!);
    }
  });

  return {
    open(side) {
      find.value = '';
      shown = '';
      if (!dialog.open) dialog.showModal();
      lookAt(side);
    },
    update,
  };
}
