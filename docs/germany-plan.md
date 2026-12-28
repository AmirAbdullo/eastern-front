# Germany pilot: plan

One country gets content as deep as the graphics. Everything is a system that reads data, so the next country is a new data file.

**Tone.** The strategy and the politics of the war, factual and sober. No party symbols, no praise. Where a choice was tied to the crimes of the regime, its note says so in plain words, and nothing about them is a game mechanic. Prisoners are about exchange, supply and negotiation, and nothing else.

## 1. Battle control (hex battles)

All numbers live in `data/ruleset.ts`.

- **Flanks.** Friends next to the target on other sides than the attacker make the attack stronger: more for a wide angle, most for the opposite side. A flanked unit also gets less out of its trenches.
- **Digging in.** `Unit.dug`, 0 to 3. A unit that has neither moved nor attacked in its turn digs in by one. Moving or falling back leaves the works behind. Each level adds to the defense and can be seen on the ground. Units bring what they have dug on the campaign map.
- **Reserve.** `BattleState.reserve`. The units of the campaign that did not fit wait behind the lines, and in the first turn a side can also hold back units that have not acted. `commit` brings one in at its own edge, once per turn, fresh. A reserve that is not committed does not count for the breaking point, and goes home unhurt.
- **Air strikes.** Each wing near the battle on the campaign map gives a few calls (`Wing.calls`), and then it is done for this battle.
- **Ways out.** A unit that has to fall back needs a way to its own edge that no enemy stands on or next to. Without one it is a rout: it loses more, and what is left of it can be taken prisoner (`BattleState.captured`, HP by unit id).

## 2. Prisoners (campaign)

- One HP is a thousand men. `CampaignState.prisoners` counts thousands, by `holder|side they come from`.
- **A pocket** is a group of units on ground without supply. Every tick it fights on, and weakens, or lays down its arms. The computer weighs relief, strength and time. The player gets a slip, and can decide again at any time.
- Beaten units without a way out are taken prisoner instead of vanishing.
- Prisoners **cost the holder supply**: its troops recover a little more slowly.
- Men in captivity are missing from the most units a country can have. When they are freed, a part of them comes back at once.
- A country that gives up lets its prisoners go.

## 3. Decisions

- `data/decisions/<country>.ts`: a decision has a day or a condition, options with effects now and `later`, what history did, and a note about what really happened.
- `CampaignState.story`: what was decided, what is still to come, and what is open. Effects are the same as those of focuses, and a few new ones: trust, aims, postures.
- The computer decides as in history, or freely, by a switch at the start of a campaign.

## 4. Offers

- `CampaignState.offers`, `trades`, `truces`, `trust`. Trade, exchange of prisoners, armistice, peace.
- One function weighs an offer for one side and returns the reasons with their weight. The computer decides by the sum, and the player sees the same list. No dice.

## 5. Focus trees

Germany about 60 in three branches (as in history, west first, east first) next to economy and army, wired to the decisions. The USSR about 25.

## 6. Balance

Full campaigns from all three dates of the world. The winners of history win 60 to 75% of the games that the computer plays alone. History checks still pass when it decides as in history.
