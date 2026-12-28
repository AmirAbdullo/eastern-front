# Ideology

How support for ideas moves in the world campaigns, what happens when it crosses a line, and which number to turn when something feels wrong.

- **The numbers:** `data/ideology.ts` (rules and advisers), `data/campaigns/support.ts` (who stood where, and the dates of history). `PoliticsRules` in `src/core/campaign/types.ts` says what each number means. Names `like this` below are the ones to look for.
- **The code:** `src/core/campaign/ideology.ts`, one short function for each rule below. What the computer does with it is in `src/ai/politics.ts`.
- **The screen:** the Government board shows a player the same list of causes that the code adds up. Nothing is hidden, and nothing is random: the same campaign with the same orders gives the same politics.

It runs in World 1936, 1939 and 1941. The regional campaigns have no ideologies, and nothing in them changed.

## 1. Support

Each country has 100 points of support, split across four kinds of ideas: **democratic, fascist, communist** and **non-aligned** (`neutral` in the code: everybody who stood for a throne, an army, a church, or nothing at all). None of them ever falls under 1.

One of the four governs. That is not always the one with the most support: in January 1936 Japan or Poland were run by people who had no majority, and that is fine until somebody else has one.

When something pushes one kind of ideas up, the other three make room in proportion to what they have. That has two results worth knowing: a push of +1 is worth +1 for any idea, and a small camp is not wiped out by a big one.

## 2. Why it moves

Every day the game adds up the causes. All of them are in **points a month**, and a day is one thirtieth of that.

| Cause | Points a month | Where |
|---|---|---|
| Focuses and decisions, for good (`drift`) | as written there, the sum for one idea is capped at 1 | `mostDrift` |
| Advisers, from 14 days after they are appointed | organizer +0.5, speaker +0.8 | `advisers`, `settleDays` |
| The government itself, unless it is a democracy | +0.3 to its own ideas | `incumbent` |
| Weariness of war | −2 × weariness, from the government to its strongest rival | `exhaustion.cost` |
| Each great power across a land border, unless at war with it | 0.4 × share of strength, 0.5 at most in all | `neighbor` |
| Each campaign from abroad | 1.4 × leverage | `campaign.push` |
| Roots: what the country is used to | 2% of the way back | `roots` |

Focuses, decisions and events can also move support **once** (`sway`), by the number of points that the button shows.

**Share of strength** is `army A / (army A + army B)`, by the size of the armies now. **Great powers** feel only 35% of what comes from outside (`resist`).

### Roots

Every country is pulled back to its *roots*, which are the values it started with. So a steady push does not go on for ever: it ends where the pull is as strong as the push.

> end = roots + push ÷ 0.02, half of the way after 34 months

A push of +1 a month ends about 50 points higher, +0.5 about 25 points higher. Take the push away, and the country goes home again. That is why one good year does not turn a country, and why one that has been turned needs looking after.

In 1939 and 1941 the roots are still those of 1936, except for countries that have been through a change since then (Spain, Greece, Romania, Brazil).

### Weariness of war

Months of war count only against great powers. Land and the capital count whoever has taken them.

> time = months at war ÷ 48, at most 0.5
> attacked countries: weariness = time × 0.3
> countries that began the war: weariness = time + 6 × share of their own land lost + 0.3 if the capital is lost, at most 2

A country that was attacked closes ranks: losing land does not turn it against its government. One that began the war is asked what for. Whoever joins a faction for help against an invader has not begun anything. A mediator halves all of it. At **1 or more** a country is *broken*, which matters in section 4. A new government is only blamed for the months and the land that are lost after it came, but a capital in enemy hands still counts. The numbers are `exhaustion.*`.

### Leverage

What one country can do for its ideas in another, from 0 to 1. It counts for campaigns and for coups.

> leverage = share of strength × reach × (1 + trust ÷ 200) × (1.5 with an envoy) × (0.35 if the other is a great power) × (0.5 if it has a press office)

Reach is 1 for a friend or a neighbor by land, and 0.8 for everybody else. A campaign costs 2% of the output (`campaign.cost`). Great powers can run three at a time, others one (`campaign.most`). None can begin in a country at civil war.

### Advisers

Great powers have two seats, others one. An adviser starts to count after 14 days and stays for at least 90. They are jobs, not real people.

| Adviser | What they do |
|---|---|
| Organizer, for each of the four | +0.5 a month |
| Speaker, for each of the four | +0.8 a month, −6% output, and 5 points less trust from the great powers whose ideas are not the ones spoken for |
| Press office | halves what neighbors and campaigns from abroad do |
| Mediator | halves the weariness of war |
| Envoy | own campaigns abroad and coups count for half as much again |

## 3. Lines that matter

| Support of a rival | What becomes possible |
|---|---|
| 40 (`overthrow.from`) | another country can back a coup, if the rest speaks for it |
| 45 (`push`) | the player can change their own government |
| 50 (`majority`) | a **crisis**: 30 days (`crisisDays`), and then the government changes by itself |

**Which way** it changes is decided by the state of the country, in this order:

1. **Referendum**: a democracy still stands on all of its land and has lost the majority. No disorder follows.
2. **Civil war**: the government still has 40 or more (`stand`), and the capital.
3. **Referendum**, when a majority wants a democracy and the country is at peace.
4. **Coup**: everything else. 90 days of disorder.

When a crisis runs out, nobody fights any more: what would have been a civil war is a coup. During the 30 days a government can win its majority back, or, if it is no democracy, holds its capital and has at least 20 (`lastStand`), **resist**, which means civil war. A government in exile can do neither.

**Disorder** takes 20% of the output and of the rest that troops get, and the country can neither declare war nor join anybody. A focus that would do so waits until it is over. An invitation from others still counts. As long as it lasts, no crisis begins and the player cannot change the government.

### Civil war

It lasts 240 days, or until the day that history gave it. There is no front on the map: the country has half its output, its troops get half their rest, and support stands still. At the end the game adds up the camps:

> support of the rebels − support of the government + the army + help from abroad ≥ 0: the rebels win

- **The army** is worth +10 to a non-aligned camp and +5 to a fascist one, on whichever side it stands.
- **Help**: a delivery of 30 guns is worth 10, the second one from the same country 5. There is no third. All help together is worth 25 at most. There have to be 60 days between two deliveries, and great powers that helped the other camp trust the sender 10 less.

After a civil war come 120 days of disorder, whoever has won, and a government that has won gains 10 points. The numbers are `civilWar.*`.

Every unit of the country loses 20% of its strength. An attack from abroad or the loss of the capital ends it at once, and the government stays. A war that the country begins itself does not. When the whole country is lost, crisis and civil war are over without a winner.

### Backing a coup

A country can do that in another one when its campaign there has run for 90 days, its ideas have at least 40, and the sum is not below zero:

> (support − 50) + 12 × leverage + trust ÷ 10 + 10 × weariness of the target − 10 for each great power that guards it

It costs guns: 30 (`overthrow.arms`), or as many as the country could call up divisions if that is more (`overthrow.perMan`). After it, neither side of it can go through that again for a year, and every great power with another government trusts the sponsor 10 less (`overthrow.guard`, the same number that counts for each guard).

## 4. What a change does

- **Support:** +10 for the winner, and the roots move three quarters of the way to the new mood. A change is meant to last.
- **Advisers** of other ideas leave. **Campaigns** abroad end, **guarantees** given are gone, and so are those received from governments that are not close to the new one.
- **Focuses and decisions** are written for a kind of government. Those of the old one are barred, and what lies behind them on the tree opens without them. Wars, conquests and invitations that were under way are dropped.
- **Factions:** the country leaves its faction when the new government is further than 0.5 from what the faction stands for. Same kind: 1. Democratic and non-aligned, fascist and non-aligned: 0.5. Communist and democratic: 0.25. Everything else: 0. A *broken* country leaves in any case. Land that belongs to former friends goes back to them, and troops go home.
- **Wars:** a small country that leaves is out of the war, with the borders of before. A great power stays in it and has to ask for peace, unless it is broken: then the guns fall silent where they stand.
- **Invitations** by the focuses of others are off when the new government does not fit their faction.
- **Trust:** +25 with whoever backed the coup, or else +10 with the great power that leads the faction of the new kind.
- **Victory:** a country that changed sides does not share in the victory of those it has fought, nor in that of new friends whom it has never helped: it has to fight one of their enemies, or hold one of their goals that is not its own city. A goal of the enemy counts as reached when its country has given up the government it had at the start and stands in no faction.
- **The flag** changes everywhere at once.

Every month, a great power and each government of its own kind trust each other 0.5 more (up to 30), and great powers of opposite kinds 0.25 less (down to −30): `bond`. From 20 points of trust with one of its great powers on (`joinAt`), a country can join the faction of its own kind also in peace.

## 5. What the computer does

- It holds on to power: an organizer when support falls under 60, resistance in a crisis when it still has 40.
- It works on the countries in `interests`. Each has the date from which the real government courted it. In a campaign that does not follow history nobody waits for these dates. A great power whose government has changed works on the small neighbors of another kind instead. It begins no campaign with less than 0.12 leverage, or where two great powers guard the country.
- It backs a coup only where its ideas have 45 or more, and when it has twice the guns that it takes. It leaves friends alone, and countries at war. In a campaign that follows history it backs none before 1942 (`coupsFrom`).
- Great powers at peace that are no democracies send arms to the camp in a civil war that is nearer to them.
- Whoever has changed its government joins the faction of its new kind as soon as it trusts one of the great powers in it. Countries that were of that kind all along stay out until somebody attacks or invites them. (Tried: joining by themselves once a war was at the border. Then Switzerland, Denmark and the Low Countries were all in the war within two days of September 1939.)
- Governments of another kind than in history follow only the focuses that are open to them. In each tree except those of Germany and the USSR there is one for every kind of government to secure its place (`data/focuses/home.ts`). The computer takes it when one rival has 25 or more and the government itself still has 55 or more. In the trees of the great powers and China it never takes the one for the government of history. Germany and the USSR have a lane for another government instead (`ger.change`, `sov.change`). Focuses that prepare another government (`any.opposition`, `any.officers`, `ger.caution`, `sov.arrestsStop`, `sov.ballot`) are for players only. A few others move a point or a few to other ideas on the side.

## 6. History

`upheavals` in `data/campaigns/support.ts` holds the changes that had little to do with votes. On that day the new camp gets a few points (`mood`), and the change comes, unless the government has more support than `below`. That hardly ever happens by itself, and none of these countries can be played. What others can do is send arms to a side in Spain.

| Country | Day | What |
|---|---|---|
| Spain | 17 July 1936 | civil war until 1 April 1939 |
| Greece | 4 August 1936 | coup, non-aligned |
| Brazil | 10 November 1937 | coup, non-aligned |
| Romania | 10 February 1938 | coup, non-aligned |

### Where the start values come from

There were no opinion polls. The values start from the last free elections before the date, sorted into four camps, and from what historians write about the years after. **They are estimates. An error of 5 to 8 points either way is normal**, and more for Albania, Ethiopia, Mongolia, Persia, Siam and Turkey, which had no free elections to start from. Some that need a word:

- **Germany 1936 (49% fascist).** The last free election was in November 1932 (33% for the Nazi party). Under terror in March 1933 it still got only 44%. The value adds what full employment and the Saar did for the regime. The votes of 1934 to 1938 were not free and are not used.
- **USSR 1936 (60% communist, 24% non-aligned).** The only free election, in 1917, is too old to use (the Bolsheviks had 23%). The value rests on what party and police reports of the time say about the mood, and on the census of 1937, in which most adults called themselves believers.
- **Japan (40% fascist in 1936).** Fascist groups got only a few percent in elections, and the research behind this file calls the cabinet of January 1936 non-aligned. In this game "fascist" also stands for the officers who took the country into war, so about half of those who stood for throne and army are counted there.
- **Slovakia** counts by itself from 1939 on. Its values for 1936 are the ones it had later, because the game only needs them then.
- **Spain 1936.** Republicans, socialists, Catalans, Basques and half of the Catholic right are counted as democratic. The anarchists fit nowhere; most are among the non-aligned. The government after 1939 is non-aligned here, because it rested on army, church and monarchists as much as on its party.

A label is a tool of the game. It groups governments by how they ruled and whom they sided with, and it does not say that a king, an officer and a party leader wanted the same.

## 7. Turning the knobs

Change one, then run `node scripts/run-watch.mjs world1936 1 30 2500`, which plays one campaign and prints every change of government and every civil war. After that, `node scripts/run-milestones.mjs world1936 8` shows the course of the war in eight games, and `npm test` looks after the history. To try a number without changing the file, give it to that script: `'{"rules":{"politics":{"roots":0.015}}}'`. A group such as `exhaustion` has to be given whole.

| When | Turn |
|---|---|
| nothing ever changes | `roots` down (0.015 makes every push worth a third more), or `campaign.push` up |
| countries flip too often | `majority` up, `roots` up, or fewer entries in `interests` |
| aggressors fall too early or too late | `exhaustion.land` (6), then `exhaustion.time` (0.5) |
| attacked countries turn on themselves | `exhaustion.attacked` down |
| neighbors are swept along | `neighbor.push`, then `neighbor.most` |
| a player turns a great power too fast | `mostDrift`, the drift of `speaker`, or the sways in `data/focuses` and `data/decisions` |
| coups are too cheap | `overthrow.perMan` for larger countries, `overthrow.arms` for small ones, `overthrow.days`, `overthrow.guard` |
| civil wars go the wrong way | `civilWar.army`, `civilWar.most`; for Spain the `mood` of its upheaval |
| disorder hurts too little or too much | `unrest` and `civilWar.output` |
| new governments collapse again | `settled` up, `honeymoon` up |

**A rule of thumb for content:** `sway` for what people talked about for a month, 1 to 6 points. `drift` for what changed a country, 0.2 to 0.6 a month; remember that 0.5 a month ends up as 25 points.
