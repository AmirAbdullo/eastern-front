import { describe, expect, it } from 'vitest';
import { campaignRules } from '../../data/campaigns/campaignRules';
import { barbarossa } from '../../data/campaigns/barbarossa';
import { loadMap } from '../../data/map';
import { applyOrder } from '../core/campaign/orders';
import { changeRule } from '../core/campaign/ideology';
import type { CampaignEvent, CampaignState, World } from '../core/campaign/types';
import { createCampaign, pairOf, provincesOf, ticksPerDay } from '../core/campaign/world';
import { plain } from '../render/named';
import { createNewsroom } from './news';
import { worldOf } from './worlds';

const world: World = { scenario: barbarossa, rules: campaignRules };
const start = createCampaign(world, 1);
const week = 7 * ticksPerDay(world);
const smolensk = provincesOf(world, 'smolensk');

/** The start, some ticks later, with other holders of some provinces. */
const later = (ticks: number, provinces: readonly string[] = []): CampaignState =>
  ({ ...start, tick: start.tick + ticks, holders: { ...start.holders, ...Object.fromEntries(provinces.map((id) => [id, 'germany'])) } });
const captured = (province: string): CampaignEvent => ({ type: 'captured', side: 'germany', from: province, province });
const newsroom = () => createNewsroom(world, 'germany', start);
const fields = smolensk.filter((id) => id !== 'smolensk');
/** Nobody stands there and it is no city, so a battle for it is a small one. */
const quietField = fields.find((id) => !start.units.some(({ province }) => province === id))!;

describe('the news', () => {
  it('say nothing about single provinces, and sum them up after a week', () => {
    const { follow } = newsroom();
    expect(follow(fields.slice(0, 3).map(captured), later(1, fields.slice(0, 3)))).toEqual([]);
    const [sum, ...more] = follow([], later(week, fields.slice(0, 3)));
    expect(sum).toMatchObject({ kind: 'advance', quiet: true });
    expect(sum!.text).toMatch(/Soviet Union.*: you took 3 provinces this week\.$/);
    expect(more).toEqual([]);
    // The next week starts from there.
    expect(follow([], later(2 * week, fields.slice(0, 3)))).toEqual([]);
  });

  it('say who lost the land, whosever it is', () => {
    const held = { ...start, holders: { ...start.holders, ...Object.fromEntries(fields.slice(0, 3).map((id) => [id, 'germany'])) } };
    const [sum] = createNewsroom(world, 'germany', held).follow([], later(week));
    expect(sum).toMatchObject({ kind: 'retreat' });
    expect(sum!.text).toMatch(/Soviet Union.*: you lost 3 provinces this week\.$/);
  });

  it('tell of a city that falls while the rest of its state holds out', () => {
    const news = newsroom().follow([captured('smolensk')], later(1, ['smolensk']));
    expect(news).toMatchObject([{ kind: 'regionTaken', province: 'smolensk', sound: 'regionTaken' }]);
  });

  it('tell when the owner of a state is back in its city, while others still hold the land around it', () => {
    const held = { ...start, holders: { ...start.holders, ...Object.fromEntries(smolensk.map((id) => [id, 'germany'])) } };
    const now = { ...held, tick: held.tick + 1, holders: { ...held.holders, smolensk: 'ussr' } };
    const back: CampaignEvent = { type: 'captured', side: 'ussr', from: fields[0]!, province: 'smolensk' };
    const [news, ...more] = createNewsroom(world, 'ussr', held).follow([back], now);
    expect(news).toMatchObject({ kind: 'regionTaken', province: 'smolensk', sound: 'regionTaken' });
    expect(news!.text).toMatch(/USSR is back in Smolensk\.$/);
    expect(more).toEqual([]);
    expect(createNewsroom(world, 'germany', held).follow([back], now)).toMatchObject([{ province: 'smolensk', text: news!.text }]);
  });

  it('tell of a state only once when its city is the last to fall', () => {
    const events: CampaignEvent[] = [captured('smolensk'), { type: 'regionTaken', side: 'germany', from: 'ussr', region: 'smolensk' }];
    expect(newsroom().follow(events, later(1, smolensk))).toHaveLength(1);
  });

  it('leave out small battles, but not those that turn out bloody', () => {
    const battle = { province: quietField, attacker: 'germany', defender: 'ussr' };
    const { follow } = newsroom();
    expect(follow([{ type: 'battleStarted', ...battle }], later(1))).toEqual([]);
    expect(follow([{ type: 'battleEnded', ...battle, won: true, attackerLoss: 2, defenderLoss: 6 }], later(2))).toEqual([]);
    expect(follow([{ type: 'battleEnded', ...battle, won: true, attackerLoss: 20, defenderLoss: 60 }], later(3))).toMatchObject([{ kind: 'battleWon' }]);
  });

  it('announce a battle for a city, but not again when it flares up the next day', () => {
    const event: CampaignEvent = { type: 'battleStarted', province: 'smolensk', attacker: 'germany', defender: 'ussr' };
    const { follow } = newsroom();
    expect(follow([event], later(1))).toMatchObject([{ kind: 'battle', sound: 'battleStarts' }]);
    expect(follow([event], later(5))).toEqual([]);
    expect(follow([event], later(4 * week))).toHaveLength(1);
  });

  it('count the units lost in a pocket together at the end of the day', () => {
    const { follow } = newsroom();
    const event: CampaignEvent = { type: 'trapped', side: 'germany', by: 'ussr', province: 'smolensk', units: 2, men: 7 };
    expect(follow([event], later(1))).toEqual([]);
    expect(follow([event], later(2))).toEqual([]);
    const news = follow([], later(ticksPerDay(world)));
    expect(news).toMatchObject([{ kind: 'prisoners', province: 'smolensk' }]);
    expect(news[0]!.text).toContain('4 units');
    expect(news[0]!.text).toContain('14,000 men');
  });

  it('put all new units of a week into one line', () => {
    const { follow } = newsroom();
    const arrived: CampaignEvent = { type: 'arrived', side: 'germany', region: 'berlin', unitType: 'infantry' };
    expect(follow([arrived, arrived], later(1))).toEqual([]);
    expect(follow([arrived], later(week))).toMatchObject([{ kind: 'unit', quiet: true }]);
  });

  it('tell whether a promise was kept, to those it is about', () => {
    const kept: CampaignEvent = { type: 'promise', side: 'uk', to: 'ussr', what: 'front', kept: true };
    expect(createNewsroom(world, 'ussr', start).follow([kept], later(1))).toMatchObject([{ kind: 'talks', text: expect.stringMatching(/has landed/) }]);
    expect(createNewsroom(world, 'ussr', start).follow([{ ...kept, kept: false }], later(1))).toMatchObject([{ text: expect.stringMatching(/has not landed/) }]);
    expect(newsroom().follow([kept], later(1))).toEqual([]);
  });
});

describe('the news of other governments', async () => {
  await loadMap();
  const whole = worldOf('world1936');
  const first = createCampaign(whole, 1);
  const room = () => createNewsroom(whole, 'germany', first);
  const change = (side: string, more = {}): CampaignEvent => ({ type: 'regime', side, from: 'neutral', to: 'democratic', way: 'referendum', ...more });
  const quiet = (...events: CampaignEvent[]) => room().follow(events, first).filter(({ kind }) => kind === 'regime').map((one) => one.quiet);

  it('are loud for a great power and a neighbor, and wait in the dispatches for the others', () => {
    expect(quiet(change('usa'), change('austria'), change('brazil'))).toEqual([false, false, true]);
  });

  it('are loud when the player had a hand in it', () => {
    expect(quiet(change('brazil', { by: 'germany', way: 'coup' }))).toEqual([false]);
  });

  it('are loud for a friend that leaves the faction with it', () => {
    const allied = { ...first, factions: { ...first.factions, germany: 'axis' } };
    const events: CampaignEvent[] = [change('brazil'), { type: 'left', side: 'brazil', faction: 'axis' }];
    expect(room().follow(events, allied).find(({ kind }) => kind === 'regime')!.quiet).toBe(false);
  });

  it('say how a civil war began and ended', () => {
    const war = (won?: boolean): CampaignEvent => ({ type: 'civilWar', side: 'spain', to: 'neutral', ...(won === undefined ? {} : { won }) });
    const lines = room().follow([war(), war(true), war(false)], first);
    expect(lines.map(({ kind }) => kind)).toEqual(['regime', 'regime', 'regime']);
    expect(new Set(lines.map(({ text }) => text)).size).toBe(3);
  });

  it('tell of a won civil war once, with the new government', () => {
    const events: CampaignEvent[] = [
      { type: 'civilWar', side: 'poland', to: 'communist', won: true }, { type: 'regime', side: 'poland', from: 'neutral', to: 'communist', way: 'civilWar' },
    ];
    const news = room().follow(events, first);
    expect(news).toHaveLength(1);
    expect(news[0]!.text).toMatch(/The rebels have won, and a communist government is in power\.$/);
  });
});

describe('the news of campaigns abroad', async () => {
  await loadMap();
  const whole = worldOf('world1936');
  const first = createCampaign(whole, 1);
  const campaignIn = (state: CampaignState, on: string): CampaignState => applyOrder(state, whole, 'germany', { type: 'influence', on }).state;
  const running = campaignIn(first, 'brazil');
  const regime = (news: readonly { kind: string; text: string; quiet?: boolean }[]) => news.filter(({ kind }) => kind === 'regime');

  it('are loud about a crisis there, which nobody would hear of otherwise', () => {
    const crisis: CampaignEvent = { type: 'crisis', side: 'brazil', to: 'fascist', way: 'coup' };
    expect(createNewsroom(whole, 'germany', first).follow([crisis], first)).toEqual([]);
    const [news] = createNewsroom(whole, 'germany', running).follow([crisis], running);
    expect(news!.quiet).toBeFalsy();
  });

  it('tell when a country has come to our ideas, and that the campaign is over with it', () => {
    const events: CampaignEvent[] = [];
    const { follow } = createNewsroom(whole, 'germany', running);
    const after = changeRule(running, whole, 'brazil', 'fascist', 'coup', events);
    const news = regime(follow(events, after));
    expect(news.map(({ quiet }) => quiet ?? false)).toEqual([false, false]);
    expect(news[1]!.text).toMatch(/shares your ideas now\.$/);
    // Only once
    expect(regime(follow([], after))).toEqual([]);
  });

  it('say why a campaign ended when nobody stopped it', () => {
    const ended = { ...running, influence: [] };
    const told = (state: CampaignState) => regime(createNewsroom(whole, 'germany', running).follow([], state)).map(({ text }) => plain(text));
    expect(told({ ...ended, fallen: ['brazil'] })).toEqual(['Your campaign in Brazil is over: the country is occupied.']);
    const holders = Object.fromEntries(Object.entries(ended.holders).map(([id, side]) => [id, side === 'brazil' ? 'germany' : side]));
    expect(told({ ...ended, holders })).toEqual(['Your campaign in Brazil is over: it is no country of its own any more.']);
    expect(told({ ...ended, wars: [pairOf('brazil', 'germany')] })).toEqual(['Your campaign in Brazil is over: you are at war.']);
    expect(told(ended)).toEqual(['Your campaign in Brazil is over.']);
  });

  it('know the campaigns that began since, and say it once when the player stops one', () => {
    const { follow } = createNewsroom(whole, 'germany', first);
    follow([{ type: 'influence', by: 'germany', on: 'brazil', stop: false }], running);
    const { state, events } = applyOrder(running, whole, 'germany', { type: 'influence', on: 'brazil', stop: true });
    expect(regime(follow(events, state))).toMatchObject([{ quiet: true }]);
  });

  it('put all of them into one line when our own government goes', () => {
    const three = campaignIn(campaignIn(running, 'austria'), 'hungary');
    const events: CampaignEvent[] = [];
    const after = changeRule(three, whole, 'germany', 'democratic', 'coup', events);
    const news = regime(createNewsroom(whole, 'germany', three).follow(events, after));
    expect(news).toHaveLength(2);
    expect(plain(news[1]!.text)).toBe('With the old government, your campaigns in Brazil, Austria and Hungary are over.');
  });
});
