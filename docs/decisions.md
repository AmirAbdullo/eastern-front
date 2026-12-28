# Decisions

Written for whoever picks this up next, including AI sessions. The sprint list is in [plan.md](plan.md).

## Structure

- **The brief beats the general best practices.** No React, Daisy UI or Tailwind: the brief asks for plain TypeScript and Canvas. Kept from the best practices: the Projects folder, exact versions, `deploy/` as build output, all UI text in `data/textEnglish.json`, a self-hosted font, keyboard and touch support. The hamburger menu, About page, analytics, PWA and hosting setup came after the six sprints. Not done: a contrast check, prerendering and a build log in the build script.
- **`applyAction(state, rules, action)` is the only way a battle changes.** It returns the new state plus a list of events (hit, retreated, captured...), and throws `IllegalActionError` on a broken rule. The AI must use it too, so it cannot cheat.
- **The core gets the ruleset passed in** and never imports from `data/`. Its tests use made-up units and terrain, so balance changes do not break them.
- **`src/core/campaign/` works the same way** for the campaign map: `advance(state, world)` is one tick, and `applyOrder(state, world, side, order)` an order. Both return a new state and events. The `world` (scenario and rules) never changes, so saves only need the state.
- **Four screens in `src/screens/`: `title.ts`, `about.ts`, `campaign.ts` and `battle.ts`.** The last two share the camera (`render/viewport.ts`), and panel parts, and keep their state while closed.
- **The address says which screen is open,** and `main.ts` decides where it really leads. `#battle` is a battle of the campaign and `#practice` the practice battle, both on the hex map. `#about` always works. Without a campaign everything else leads to `#title`.
- **`tsconfig.core.json` checks `src/core` and `data` without the DOM library.** A browser call there fails `npm run build`.
- **`data/look.ts` holds colors and symbols**, apart from the rules. `data/data.test.ts` fails when a unit, terrain or side has no look or name.

## Hexes

- Pointy-top, axial `{q, r}` everywhere in code. Map files use `[column, row]` from 0, and odd rows sit half a hex to the right.
- `DIRECTIONS[i]` crosses the edge between corners `i` and `i + 1`. The range outline and the rivers depend on that order, and a test checks it.

## Movement

- Friendly units can be passed through but not stopped on. Enemy units block. There are no zones of control; the brief does not ask for them.
- A unit can move in several steps until its points run out.
- Cost depends on the movement class (`foot`, `tracked`, `towed`). A class missing from `moveCost` can never enter that terrain.
- Rivers are hexes, slow to cross. A city on the river is the bridge, because it costs 1.
- Every unit can enter every terrain from a full allowance (tested), so nothing can get stuck.

## Combat

- **One formula, `damage()` in `src/core/combat.ts`**: base damage x (attack / defense) x luck, with attack scaled by the attacker's HP. The numbers are in `data/ruleset.ts`.
- Terrain works twice: `cover` raises the target's defense, and `assault` lowers the attack of some classes into that terrain. That is how tanks win on open ground and stall in forests and cities.
- One attack per turn, after any movement, and it ends the unit's turn. Nothing blocks line of sight.
- The target hits back if it holds its hex and the attacker is in its range. Artillery has range 2-3, so it can never hit a neighbor, not even back.
- **Retreat:** a unit that loses half of its current HP or more in one attack falls back one hex, away from the attacker, and does not hit back. It picks the hex with the fewest enemies next to it, then the best cover. With nowhere to go it stays and loses 2 more HP, so surrounding a unit pays off.
- Attackers never advance automatically. Taking a defended flag needs a second unit or the next turn.
- **`forecast()` tries every damage value the attack can roll**, so what it shows is exact. The AI uses its averages.
- Luck comes from `state.seed`. Same seed and same actions give the same battle.

## Winning

- A side wins when the enemy has no units, or when it starts its own turn owning every objective. So the enemy always gets one full turn to take a flag back.
- A flag belongs to the side that last stopped a unit on it. Passing through does not take it, and leaving does not lose it.
- The practice battle has four flags: a home town for each side and the two bridges. The USSR starts on both bridges, because with free bridges the side that moved first took both and nearly always won.

## Tactical AI

- `planNextStep(state, rules, weights)` in `src/ai/tactical.ts` returns one unit's next move, attack or both, or the end of the turn. The caller applies it through `applyAction` and asks again. It keeps no memory between calls.
- It scores every hex each unit can reach, alone and with every attack from there, and takes the plan that gains most over standing still. The weights are in `data/tacticalAi.ts`, on the scale of unit cost.
- **Goals:** each unit works toward one objective. A threatened own objective gets a small guard and everyone else goes for the ones to take.
- **Danger** is the damage the enemy could do on that hex next turn, terrain included.
- **Caution fades** every turn, and faster for the stronger side. Without this, two careful sides sat on their flags forever (31 of 40 battles never ended).
- **Fairness:** it sees what a player sees. It reads the seed only for small whims, so that battles open differently, and never looks up the luck of an attack.
- `npm run simulate -- 200` plays the AI against itself. At the end of sprint 3, over 240 battles: Germany won 100, the USSR 140, in 6 to 25 turns. With air wings, over 200: Germany 87, the USSR 112, and one battle that never ended. Run it after every change to units, weights or the map.
- In duels of 80 battles, no single changed weight was clearly better than the current ones, and the AI beat a plain "rush and attack" script in 94%.

## Campaign map

- **The map is built by a script from open geodata,** see [map.md](map.md). `scripts/map/places.ts` lists the states with their cities, so a state is moved or added there.
- **Neighbors and distances are in `data/map/provinces.json`**, written by the same script, because the rules may not depend on the drawing. A test compares them with the drawn borders.
- **All units in one province belong together** when somebody attacks it. Armies in the sense of the next sections came later.
- **Supply** needs a chain of own or partner provinces to a home city. A captured city does not count, or every pocket with a city in it could hold out forever.
- Winning is immediate, on taking the last goal.

## States and provinces

- **Two levels, as in Hearts of Iron.** Units stand, march and fight in provinces. Factories, resources, training and the right to the land belong to states. In the code a state is a `region`, because it was there first, and a tile is a `province`.
- **The province with the city has the id of its state.** So goals, capitals and factories point at a place where somebody can stand, without a second list.
- **Two kinds of owner.** `holders` says who holds each province, `owners` who has each state, and `homes` whose it is by right.
- **A state changes its owner when the old one and its friends have lost every province of it.** Until then both sides use their part: a state gives its owner output by the share of provinces held, and the stripes on the map show the rest. An all-or-nothing flip at the city would have made one battle decide a state again.
- **Pockets:** up to 4 provinces without supply and without troops go over by themselves. Otherwise every advance would leave crumbs to clean up by hand.
- **Victory points** (`points`) mark towns. A country gives up by what it lost, counted with factories and towns, so empty land in the Sahara or Siberia weighs little.
- **Landings take 12 days of loading** (`loading` in the scenario) before the ships leave. With small coastal provinces there are so many beaches that one without troops can always be found.
- **`canInvade` is the only answer to "may this side attack from here to there".** It knows about ships, straits and friends who are at peace with the enemy. The routes, the fronts and the computer all ask it.
- **Orders still take real time.** Distances are kilometers between the middles of provinces, so a march of 300 km takes as long as before, only in more steps.

## Three campaigns

- **`data/campaigns/europe.ts` has the factories of Europe's regions,** and `data/map/regions.ts` their ground, owners and neighbors. A campaign file says which countries take part, on which side, who occupies what, the armies, the goals and the dates. `data/campaigns/index.ts` lists the campaigns with the part of the map each one shows. The picker, tests and simulations follow that list.
- **A region has a country, and a country has a side.** An occupied region is held by the enemy but its home side stays the same. So France under German rule gives Germany half its factories and no units, and once freed it is an Allied home again: all its factories, new French units, and supply.
- **Units are named and numbered by country,** for example British Infantry 3. The rules only look at the side.
- **Two sides or three.** In the Grand Campaign the USSR and the Allies share a faction: they win together and count each other's goals as held. They may use each other's land and supply, and land that one frees goes back to the side it belongs to.
- **Sea lanes are links between regions, not ships.** Beaten armies cannot retreat over water. `landings` lists the sides that can go ashore on an enemy coast: only the Allies. Without it, Germany took London in the first month of 1944.
- **A campaign can have a deadline** with a side that wins if it passes. In 1944 Germany has no other way to win. In the Grand Campaign Germany needs Moscow and Alexandria (the Suez Canal), or time.

## Minor nations and lend-lease

- **Alignments are fixed data:** each campaign's setup says which side a country is on (`nations` in `takePart`). Nobody changes sides and there is no negotiating. The start screen lists the countries on each side, and those under occupation.
- **Minor nations** (`data/campaigns/nations.ts`) have no industry for tanks or aircraft, so their cities only train infantry and artillery. In the rules this is `trains` on a region, which knows nothing about countries.
- **Lend-lease** is `aid` in a campaign: equipment a side gets every month from a date on. The report says when it starts or grows.
- The aid is not taken from the Allies in the Grand Campaign. That would ask the Allied player for a decision, and the brief wants no negotiation.

## Air power

- **One air unit type, `air`.** Any unit type with `air: true` in the ruleset follows these rules, so more would only need data.
- **In a battle a wing is not on the map.** It sits in `BattleState.wings` and once a turn strikes any enemy unit. Nobody hits back, but the ground costs it 1 HP, or about 4 when the target stands in a city (`antiAir` on the terrain).
- **On the campaign map a wing helps in one battle near it:** at most 3 provinces away (`airRange`). It adds to the fire of its side, and flak costs it strength.
- **Wings alone never take, attack or hold a province.** When an army walks in on them they fly to the next province of their own, or are lost.
- Wings do not fight each other. That would need its own rules and screen, and the brief asked for simple ones.
- Attack 3 for 4 points. With attack 4 played battles cost defenders far more than auto-resolved ones.

## Real time

- **One tick is 6 hours** (`hoursPerTick`). `advance()` lets time pass by one tick: battles, marches, supply and rest, production, and the end of the campaign. It never looks at a clock, so tests and simulations just call it in a loop.
- **`src/screens/clock.ts` turns seconds into ticks.** Five speeds, in `data/settings.json`: 1 to 45 ticks a second. One frame spends at most 14 ms on ticks, so at the highest speed a slow phone runs behind instead of freezing. The clock stops with a dialog, another screen, a hidden tab and a battle on the hex map.
- **Every campaign starts and loads paused.**
- **Orders are data on the units.** `path` is the way a unit still has to go, `covered` the km of the first step. An order counts at once, also while paused, and can be changed at any time. Distances are real km between the middles of provinces, so a march takes the time it should: infantry 26 km a day, less than half of that over enemy ground.
- **Units have strength (`hp`) and organization (`org`).** Fighting costs mostly organization; a side whose organization is gone falls back, and is lost when it has nowhere to go. That is what makes encirclement pay off. Rest brings organization back in about two weeks and strength slowly.
- **Battles belong to a province.** Attackers fight from their own provinces and only move in when no defender stands. At most 5 units a side fight at once, 2 more for every extra direction, so masses do not decide everything. Terrain, digging in, guns, wings, supply and landings change the hits. See `combat.ts` and `campaignRules.ts`.
- **The forecast is the same math without luck,** played forward. The AI uses it too.
- **Upkeep:** every unit costs a share of its price each month. Without it the armies grew without limit in a stalemate, to more than 800 units.
- Turn-based saves opened until the map of real geography came.

## Armies, fronts and plans

- **An army (`ArmyGroup`) is a set of units, a list of front provinces and maybe a plan.** All units in one province without regard to armies are called "units" in the texts, never "army".
- **The same code leads the player's armies and the computer.** `planGroup()` in `src/ai/strategic.ts` runs the AI's break off, strike and deploy steps for the units, front and goals of one army. The computer has no armies of its own; it plans for all its units at once.
- **A line or an arrow.** To a line, an army takes everything on the shortest ways there (`planZone`). Along an arrow it takes only the provinces of the arrow. The rules turn a tapped goal into a chain of provinces.
- **Fronts move by themselves** (`shiftFronts`): a province that is taken goes to the army next to it, and a broken front falls back to the provinces behind.
- **An arrow moves the front only once it is started.** The army then borrows the province where the way crosses the border (`loan`) and sends one and a half times a province's share of its units there (`sendAhead`). The army that guards it keeps it for now. Before, it left at once, and the province was empty for weeks. Stopping, replacing or removing the plan gives a loan back.
- **The closest units go, but the front keeps what it needs:** as many as the enemy has opposite and at least half, or one where nobody stands opposite. If too few are left to send, each province keeps only half. Without that second look, an arrow in the middle of a war often sent nobody, because there are as many enemies as units almost everywhere. Sending from all along the front in equal parts looked fairer, but they arrived later and more was lost at home.
- **A loan ends** (`endLoans`) when the borrower has as many units there as the guards, or enough against the enemies opposite (at least two), or three weeks after its first unit has come, even if that has been sent on since. The weeks count from the arrival and not from the order: counted from the order, crossings were lost, because a single unit took over.
- **Units sent ahead belong to the loan** (`freeSent`): when it ends or changes, or the enemy comes between, they are free again. Otherwise they would attack the lost crossing on their own, and nothing could stop them.
- **An arrow whose start is lost gets a new one** (`startArrow`): the way is worked out again from the front, and what the enemy has taken on it becomes a part of the arrow. Only taking the start out of the front by hand leaves it without one.
- **A plan ends** when the point of its arrow is ours, or when at least one province of it is ours and no enemy holds any of the rest, however that came about. The army holds then.
- **New fronts are covered** (`coverFront`): a province that has just become front or has just lost its army goes to the closest army that takes recruits, at most eight steps away on foot, and rather to one with fewer than ten provinces. What was front without an army before stays that way, because the player may have left it out on purpose.
- **An army that is no more hands its front on:** to the army that its units were put into, or else, as when it is disbanded, to the closest ones that take recruits, by the same rule as a new front.
- **Three stances** set the odds at which it attacks and gives up, and how rested units must be (`stances` in `data/strategicAi.ts`).
- **Units sent by hand** stay in their army, which leaves them alone until they arrive (`byHand`).
- A new campaign starts with armies along the whole front, all of them holding. Doing nothing is a defense, not an empty map.
- **Drawing:** with a tool picked, one finger draws and two still move the map. A stroke over one province counts as a tap, which adds to a line or a front. The keyboard does the same with the cursor and Enter.
- **Beaten units with no supplied province around them give up.** Before, the remains of a pocket fled back and forth for months.

## Production

- **Factories stand in states and work on lines.** There is a line for each kind of equipment and one that builds factories. The numbers are in `campaignRules.industry`, the factories and resources of each region in `data/campaigns/europe.ts`.
- **Everything flows through the store.** Lines fill it. New units, repairs and wear empty it. Without equipment, hurt units stay hurt and all units slowly melt to 40% of their strength.
- **Resources are flows, not stocks.** One unit of steel keeps one factory busy. A line that is short works slower, but never below 35%. What a side has left over goes to friends who are short.
- **`imports` stand for what lies off the map,** such as Swedish ore or the oil of Baku.
- **A factory that changes lines starts at 40% and learns for four months.** So it pays to decide early, and the staff only rearranges when a lot would change.
- **The staff** (`manageLines` and `recruit` in `src/ai/strategic.ts`) is the AI's own code. It runs both jobs for the player until they are switched off. Moving a factory by hand switches off the first.
- **New units join the closest army that takes any,** and rather a small one.
- **Points are gone.** Old saves turn theirs into guns.

## National focuses

- **Trees are data:** one file per nation in `data/focuses/`, a line per focus. `effects.ts` has a short word for each effect, and a test checks names, places, order and ids. To add a tree, write its file and add it to `index.ts`.
- **A focus takes 2 to 10 weeks and then takes effect** (`src/core/campaign/focus.ts`). Factories, equipment and units come once. Boosts, resources and help for others count as long as the focus is done, so nothing extra has to be saved.
- **The order in the file is the computer's order.** `ai` is the first day on which it takes a focus, for history's big steps, or `never` for the roads not taken. A person may take them earlier.
- **A focus that would change nothing is passed over:** without Austria on the map, what comes after it opens anyway. So one tree serves every start date.
- **Diplomacy happens through focuses** (`politics.ts`): war, annexing a country, claiming regions, joining a faction, promising help. A country that is told to hand over land does so. It does not get to refuse, which is a simplification.
- **The one attacked gets help** from its faction and from everybody who promised it. The attacker's faction stays out of it, except for small countries that follow it.
- **`homes` in the state** says which side a region belongs to by right, since that can now change.
- Boosts count on the campaign map, not in battles played by hand.

## The world

- **One map for all campaigns.** 345 states. Each campaign shows a part of it, and states of countries that do not take part are land outside the war.
- **The map uses a Miller projection** and is cut in the Pacific. Lanes and marches across the cut go off one edge and come in at the other.
- **`world.ts` has the world of 1936, `worldWar.ts` the three starts.** A start says what has changed hands since, who is at war, and where the armies stand. `history()` works out which focuses each country has done by then, and gives it their factories.
- **Every country is a side of its own.** Canada, India, Australia, New Zealand and South Africa play as part of the United Kingdom. Most of Latin America, Ireland, Arabia, Afghanistan, Tibet and the far north are land outside the war. Manchuria is home land of Japan.
- **Factions win together** (`victory`): the Axis with London, Paris and Moscow, the others with Berlin, Rome and Tokyo. On 1 January 1948 the faction that holds the largest part of its goal wins, and if two are as close, the one with more factories. (Until December 2026 only factories counted. With America on one side, the Axis could not win that way even with Moscow and Paris in its hands.)
- **A country gives up** when it has lost its capital and 40% of its mainland, or 80% without that. Some have a limit of their own (`surrender.limits`). Its army is gone and its enemies share the land. France, the Netherlands, Belgium and the UK fight on overseas. Friends who take the land back bring the country back.
- **In peace** factories give a quarter of their output, and only part of the men are under arms: less in democracies.
- **War comes from three places:** focuses, a person's own declaration, and small countries that are far stronger than a neighbor nobody protects. Democracies only declare war on somebody who is attacking others.
- **Attacks by focus can be a surprise,** which leaves the victim in disorder for some weeks. `caught` in the state has the date.
- **Forts** (`fort`) stand for the Maginot Line, Gibraltar, Singapore and the like. They only help the country they belong to.
- **Straits** can be crossed without ships of one's own. A focus can give a country ships (`ships`).
- **From far away the map changes:** names of countries, dots for armies, no trees. Close up it only draws what is in view. That keeps the world as fast as one front.
- **The report only has what matters to the player:** their own war, and capitals. Alliances that go to war share one line.
- **The Spanish Civil War is left out,** and Karelia is a demand rather than the Winter War.

## From campaign to battle and back

- **The player can take over any battle of theirs:** `fight` sets up the hex battle, `battle` passes on the moves in it, and `settle` carries the result over. The clock decides all others.
- **The battle lives inside the campaign state** (`state.hexBattle`). One saved object holds everything, also in the middle of a battle. No time passes until it is settled.
- **The units are the real ones,** with their names and wounds. Of a large army the 8 freshest units and 2 wings fight; the others take no losses, but win or fall back with them.
- **Maps come from `data/map/battles.json`:** the real ground around the province, 19 by 13 hexes, seen from the side the attack comes from. `buildBattlefield()` puts the armies on it. If the file did not arrive, the province's terrain picks a recipe in `campaignRules.ts` and the seed does the rest.
- **The map and the battle maps are fetched apart from the code,** `drawing.json` right after the title shows and `battles.json` when a campaign opens.
- **Campaign battles have limits that the practice battle has not:** an army breaks after losing half its HP, and attackers have 10 turns.
- **The clock is fitted to played battles.** `npm run simulate -- link 200` settles attacks from real campaigns both ways: attackers win 68% by the clock and 62% on the hex map. Losses are about double on the hex map, which is the price of deciding in one afternoon what otherwise takes a week.
- "Finish it for me" lets the AI play both sides to the end of a battle.

## Strategic AI

- `playTick(state, world, weights, isComputer)` in `src/ai/strategic.ts` lets every computer side give orders, then time pass. Each side thinks every 8 ticks, not all in the same one, so no tick is slow.
- It trains units, breaks off attacks that go badly, attacks where the forecast is good, moves units to the front provinces that need them most, and stations wings.
- It plays any side. Weights are in `data/strategicAi.ts`. It gives orders through `applyOrder`, so it cannot cheat.
- The capital keeps a guard that grows as the enemy comes closer. Fortresses and large industrial cities close to the front keep one too (`strongholds`). Without it, the computer sent everybody forward and Leningrad fell to whoever walked in.
- **Theaters:** fronts and coasts that hang together. Units stay in theirs until another one is short of a good part of its troops. Otherwise armies travel between the Pacific and the Rhine for months and fight nowhere.
- **Nobody is sent on a journey of more than 75 days** (`journey`), with loading and sailing counted. Only when a great enemy has given up do units with no front near them go further. Without that exception, the armies in Europe stayed there after Germany fell, and the war against Japan never ended.
- **The computer does not offer an alliance that a focus of its own will bring later.** Japan joined the Axis a year early and was at war with the Allies before Pearl Harbor.
- `npm run simulate -- campaign 100` plays the AI against itself. It says so when a side wins more than 65%.

## June 1941 and balance

- **The shape we want:** Germany surges first, and the Soviet cities, which have more factories, turn the tide if they hold.
- **`surprised` in the scenario** gives one side a bad start: less organization, weaker fire, and no attacks before a date. That date is the strongest lever. It is data, so another scenario can surprise the other side or nobody.

### Balance of the three campaigns in Europe

The winners of history should win 60 to 75% of the games that the computer plays alone. Measured in December 2026, with the Soviet Union in depth:

| Campaign | Games | Won by | Ends (middle) |
|---|---|---|---|
| Eastern Front, 1941 | 120 | USSR 69%, Germany 31% | July 1942 |
| Western Front, 1944 | 40 | Allies 67.5%, Germany 32.5% | March 1945 |
| Grand Campaign, 1941 | 40 | USSR and Allies 67.5%, Germany 32.5% | Sept 1942 |

The day until which one side is `surprised` was enough to get there on the Western Front. The other two also have a `skill` for the Red Army, because its doctrine, decisions and focuses made it stronger.

### Balance of the world

The same aim. Measured with the ideology system, with the computer on all sides:

| Start | Games | Allies or USSR | Axis |
|---|---|---|---|
| 1936, as in history | 32 | 69% | 31% |
| 1936, off the path of history | 32 | 72% | 28% |
| 1939 | 32 | 66% | 34% |
| 1941 | 64 | 64% | 36% |

None of these games was used to pick the numbers before it. Even so, each result can be off by about 8 points with 32 games, and by 6 with 64. All 160 together give 67% and 33%.

**Numbers tuned on some games have to hold in others.** `run-milestones.mjs` plays the seeds from 0 on, and a setting picked from several tries on the same seeds looks better than it is. While trying another order of two Soviet focuses, one setting for 1941 won 75% of the 32 games it was tuned near, and a slightly weaker one only 59% of 64 new ones. With the ideology system it happened again: a setting for 1941 that won 69% of 16 games won 94% of the next 32. So confirm with other seeds: the last number of the command is the first seed. The table above was made that way.

- **`skill` in the scenario is the main lever:** how well a country's troops fight, with dates. The German army starts ahead and loses its lead, the Red Army learns from 1941 on, Japan peaks in 1942. The side panel shows the number for each country. Each start has numbers of its own for Germany and the USSR, because the armies that meet in June 1941 are not the same.
- **Weakening the Red Army alone was not enough in 1941.** When the USSR falls, the Axis still wins only about half of the games. So Germany got a little stronger there as well.
- **An ally more or less in 1940 moves everything.** On the free course France could turn Yugoslavia, and Italy lost its army there before June 1941: the Allies won 84% of 32 games. Since Italy works on Yugoslavia too, as it did from 1937 on, that no longer happens.
- **What is changed after December 1941 leaves the history tests alone.** They end before that.
- **Small countries stay near home.** They attack nothing that is more than `range` steps from their own land (`data/strategicAi.ts`), unless they have followed a great power into its war. Before that, a Chinese army could end up in Moscow after a collapse.
- **The war in the east snowballs.** One or two hundredths in the winter of 1941 decide whether Moscow falls in none or in half of the games. So change those numbers in small steps, and play at least 8 games after each.
- **The other ways of Germany have a clock** instead of worse troops: see `strategy`, `pact` and `barbarossa` in `data/decisions/germany.ts`. In 8 games each while tuning, *Britain first* won 4 and *the east first* 2.
- **`node scripts/run-milestones.mjs world1939 8`** plays games side by side and prints when each big event happened next to the real date. It takes numbers to try, like `run-tune.mjs`.

When things happen, in 16 games from each start (the middle one of those where it happened, the range, and how often):

| Event | Really | From 1936 | From 1939 | From 1941 |
|---|---|---|---|---|
| Japan attacks China | 1937-07 | 1937-07, always | | |
| Austria joins Germany | 1938-03 | 1938-03, always | | |
| Germany attacks Poland | 1939-09 | 1939-09, always | | |
| Poland falls | 1939-10 | 1939-10 (1939-09 to 1939-10), always | 1939-10 (1939-10 to 1940-02), always | |
| France falls | 1940-06 | 1940-06 (1940-03 to 1941-02), always | 1940-07 (1940-03 to 1940-11), always | |
| Germany attacks USSR | 1941-06 | 1941-06, always | 1941-06, always | |
| Kiev taken | 1941-09 | 1941-10 (1941-08 to 1942-04), 13 of 16 | 1942-01 (1941-09 to 1942-12), always | 1941-10 (1941-09 to 1942-06), 13 of 16 |
| Moscow taken | never | 1942-10 (1942-03 to 1943-04), 7 of 16 | 1942-07 (1942-02 to 1943-05), 14 of 16 | 1942-07 (1942-05 to 1942-08), 13 of 16 |
| Japan attacks USA | 1941-12 | 1941-12, always | 1941-12, always | 1941-12, always |
| Italy falls | 1943-09 | 1945-04 (1941-03 to 1947-06), 12 of 16 | 1945-07 (1945-01 to 1947-10), 10 of 16 | 1944-04 (1942-12 to 1947-09), 11 of 16 |
| Paris freed | 1944-08 | 1944-09 (1943-09 to 1947-03), 11 of 16 | 1944-12 (1944-04 to 1947-05), 7 of 16 | 1944-02 (1942-08 to 1947-09), 9 of 16 |
| Germany falls | 1945-05 | 1945-03 (1944-04 to 1946-06), 11 of 16 | 1945-02 (1944-07 to 1946-08), 7 of 16 | 1944-08 (1943-11 to 1945-06), 7 of 16 |
| USSR falls | never | 1943-01 (1942-10 to 1943-11), 4 of 16 | 1942-10 (1942-05 to 1943-02), 7 of 16 | 1942-07 (1942-06 to 1942-09), 9 of 16 |
| The war ends | 1945-08 | 1948-01 (1946-06 to 1948-01), always | 1948-01 (1944-09 to 1948-01), always | 1948-01 (1945-01 to 1948-01), always |

- **Up to December 1941 it rhymes well.** After that it is open, and that is the price of an Axis that can win: the Soviet Union falls in 20 of 48 games, Moscow in 34, and more than half of the wars (28) go on until the last day of 1947.
- **The other ways of the Soviet Union are stronger than history,** in 8 games each from 1936: *ready in time* won 7, *with the West* 7. They ask for sacrifices early and pay off late, which the computer does well.

## Saves

- **`core/campaign/save.ts` turns a campaign into text and back.** `readSave` checks everything (provinces, owners, units, the battle in progress) and throws `BadSaveError`, because a file can come from anywhere. A file and the browser's own save have the same format.
- **There is one save, written every 6 seconds while time runs,** on pause, in a battle after every move, and when the page is closed or hidden. The seed is saved too, so reloading does not change your luck.
- The save goes away when the campaign ends. Starting or loading another one asks first.
- When storage is blocked or full the game still works, and the title screen says to save to a file.
- **Older saves do not open.** The state is at version 9 since it knows provinces, and nothing older is translated: a unit in "Kiev" could be in any of its provinces, and half the front would stand in the wrong place. The title says that a save is from an older version, and leaves it alone until a new campaign starts.
- Changing the map, the unit types or the shape of the state can make old saves unreadable. The title screen then says so. Raise `SCHEMA` when the shape changes.
- **A new campaign drops whatever the old one was waiting for:** its battle (`dropMatch()`).

## Screen

- In a hex battle the computer plays its side one step at a time with pauses; the End turn button turns into Skip ahead meanwhile.
- **On the campaign map a tap picks, the next tap sends.** An army on the march is a piece of its own between two provinces. A right click or a long press sends the picked army also to a province where another army of yours stands.
- The number on a battle is how it leans for the player, in percent, green or red.
- "Pause for battles" is in Settings, off at first.

- With a mouse or keyboard the forecast shows before the click. A finger cannot hover, so the first tap on an enemy shows the forecast and the second attacks.
- On phones the battle report lies over the top of the map and lets taps through, so the map never changes size.

### The map on the graphics card

- **PixiJS draws the campaign map** (`src/render/gl/`), because painting land, relief, water and glows at 60 frames a second is work for a graphics card. It loads on its own after the first screen shows (about 200 KB zipped, and the pictures of the world after that). How fast it is stands in [HOI4_REPORT.md](../HOI4_REPORT.md#speed-1). Not measured on a laptop with a weak graphics chip.
- **Up to 900 px wide, the title shows a picture of the map** (`src/art/title-map.webp`, a photo of the game's own map without the shade of the page). There is little room for a live one between the cards of a narrow window. It loads at the first touch instead.
- **Finished figures and flags stay in main memory** (`willReadFrequently`). On the graphics card they would be empty after a crash of its driver. The first canvas of a page also waits for the graphics process of the browser, up to 200 ms while that is still starting, so figures that are done early wait .6 seconds after the first paint (`src/render/models/sprites.ts`).
- **The start screen loads alone.** The campaign and the battle follow after 1.5 seconds, or at the first click. `src/screens/game.ts` is the only way from the start screen and the menu to them, so do not import `campaign.ts` or `battle.ts` there. No `filter` on `.briefing`: it made the words show a second later in Lighthouse.
- **The old map stays as the fallback.** `src/render/mapStage.ts` uses it when there is no WebGL2, when the browser says that WebGL would be slow, when the files do not load, and at once when the graphics card is lost in the middle of a game. After such a loss, also in the middle of the first loading, the good map is asked for again, four times at most, and the plain one shows until it is there. The last time is after more than two minutes, because Chrome gives a page no WebGL for that long after two crashes. The desktop app switches that block off. Both get the same `WorldScene`, so no screen knows which one draws.
- **One WebGL picture for all screens.** It lies behind the clear canvas of the screen that is open, and that canvas still takes the mouse and the keys.
- **The land is worked out live, not painted.** `scripts/map/paint/world.mjs` turns open data into grey pictures of slopes, heights, biomes, climate, coast and depth, and the shaders make the color, the light, the season and the snow from them. So the sun can move and the year can pass. One painted picture (until December 2026) had its light in it.
- **Borders and fronts glow because the shader looks around.** One small picture holds the owner of every pixel. A second one counts, for each pixel, how much of the land around it is foreign and how much is hostile. So glows have the same width at every zoom and are right in the same frame in which a province falls.
- **A new map is prepared in steps,** one or a few for each frame (`prepare` in `worldMap.ts`), so the title keeps answering. Until all are done, the map before it stays.
- **Pictures of pieces are limited by their pixels,** 80 MB of them, because one piece on a sharp screen can have 0.6 MB.
- **Names come before factory plates.** A plate looks for a free place under or next to its city, and is left out where it would cover a name or an army.
- **Lines are ribbons** that the shader makes as wide as it needs to, never thinner than a pixel or two. When a border changes its kind, only the list of triangles changes.
- **Borders come in levels.** From far away only countries and states (regions) have borders, and those of provinces fade in with the zoom. Each line knows how large the land beside it is, and the shader shows it once that is wide enough on the screen, so zooming never builds a line anew. Fronts are joined into long lines first, or there would be gaps and doubled corners at every province.
- **Stripes on occupied land show whose home it is,** not who held it last: the land has the color of the side that holds it, the stripes that of the country it rightfully belongs to. So a map says at a glance what is conquered, and land that is won back is plain again at once. Stripes are a pattern as well as a color, so they also work for people who see colors differently. They are a bit stronger while a state is still fought over.
- **Armies that would cover each other are one counter** (`gather` in `stands.ts`). It looks at the whole map and the zoom, never at the part that shows, or counters would jump while the map moves. Only armies of one side are put together. They join at fixed steps of the zoom, each on top of the one before, so counters only ever join on the way out.
- **At most ten marches show, besides the picked ones.** Whoever goes the same way as a longer march is part of its arrow. An arrow for every unit covered half of Europe.
- **The outlines of provinces are not in `drawing.json`.** They are put together from the borders, which are there anyway. That made the file a quarter smaller (383 instead of 513 KB zipped).
- **Names of countries are set letter by letter**, with the kerning of the font, along a line that follows the land. The game tries the whole country and parts of it, and takes the largest name that stays inside. They fade as you come closer, and names of places fade in.
- **Pieces are still painted with the canvas** and then moved by the graphics card, at most 14 new ones a frame. Until one is ready its last picture is shown.
- **The map fills the screen.** You cannot zoom out until you see where it ends.
- **The camera glides**: zooming eases, a push runs on, and jumps to another place fly there. With reduced motion it jumps, and the sea and the fires stand still.
- PixiJS normally builds functions out of text, which the security policy forbids. Its `unsafe-eval` module replaces those, in spite of the name.

## Menu, statistics, offline and hosting

- **One menu button at the top left of every screen** (`screens/menu.ts`). It replaced the "Main menu" links on the maps. On phones the report and the result banner keep clear of it.
- **How to play is one dialog outside the screens,** because a dialog inside a hidden screen cannot show.
- **Statistics are off** until `data/settings.json` has an ID and `enableAnalytics: true`. They never run in `npm run dev`. Even then nothing from Google loads before the player says yes, because Google Analytics sets cookies. The answer can be changed on the About page.
- `src/analytics.ts` lists everything that is counted: screens, campaign start and end, tutorial start and end, battles fought by hand, practice battles and installs. Never saves or file names.
- **Updates wait for the player.** The service worker only shows a dot on the menu button; the reload is the player's choice. When the browser cannot keep the campaign, the update is not offered during one.
- The offline package leaves out the Cyrillic, Greek and Vietnamese font files, since the game has no text in them.
- **The security policy allows no inline code and no `data:` fonts,** so `assetsInlineLimit` is 0. `npm run preview` sends the headers from `firebase.json`, so a violation shows up locally. Firebase's emulator (CLI 15.37 on Node 26) did not send them; do not test them there.
- **The game is on GitHub Pages,** published by GitHub Actions on every push to `main`. Pages sends no headers of ours, so the build also writes the policy from `firebase.json` into the page. `frame-ancestors`, `nosniff` and the long cache for `/assets/` are lost there. The game has no accounts or forms, so that is acceptable.
- Paths in the build are relative. Only the app `id` and `siteUrl` name the folder.
- Commits use GitHub's no-reply address, because the repository is public.
- Cache rules in `firebase.json` never overlap, because the order in which Hosting applies them was not verified.
- Service workers do not register in Claude's preview pane. Offline and updates were tested in Chrome.
- Lighthouse on the production build: phone 98, 100, 100, 100 and desktop 100 in all four (performance, accessibility, best practices, SEO).
- `npm audit` lists 4 moderate findings in build tools below `vite-plugin-pwa` (glob, minimatch). None of that code reaches the site.
- **Licenses of others** are collected into `public/THIRD_PARTY_NOTICES.txt` by `node scripts/notices.mjs`. Run it after changing a package that ships; a test compares the versions. The website links the file from About, and the app has it next to the program.
- All icons come from `public/logo.svg` through `npm run icons` (`scripts/icons.mjs`). For 16, 24 and 32 pixels there are drawings of their own in `desktop/icon/`, because the logo turns to mush there. The page links the 32 pixel drawing as its SVG icon for the same reason.

## Tutorial and hints

- **The tutorial is a small campaign of its own,** `data/campaigns/rostov.ts`: the Soviet attack on Rostov in November 1941. It uses the same rules and screens as every other campaign, so nothing the player learns there is untrue later. In tests a beginner who only follows the cards won 12 of 12. Whoever lets time run for half a year without giving orders can lose it.
- **Each lesson watches the state of the game** (`src/screens/lessons.ts`) and goes on when the thing is done, however it was done. Nothing is locked, and every step can be skipped. Whoever runs ahead passes the lessons they no longer need. Time that runs without an attack passes nothing, so pressing Play first loses no lesson. A lesson that asks for something that is gone, such as a battle that is already won, passes by itself. When the campaign is over, only the last card is left.
- **It never touches the player's saved campaign,** and is not saved itself. It is meant to take less than 15 minutes, which nobody has timed with a beginner yet.
- **The card says what, the ring says where.** The map moves by itself when the region in question is out of sight or under the card. On phones the card is flat and lies at the top.
- **Hints are eight short cards for normal campaigns,** each shown once ever, when its subject first comes up. One click turns them off for good, and Settings turns them on again from the start. The two that would become untrue (time stands still, no focus) go away by themselves.
- In the tutorial the staff does not train units until the player has done it once.

## Desktop app

[BUILD_DESKTOP.md](../BUILD_DESKTOP.md) is for whoever builds it.

- **Electron, not Tauri,** although Tauri makes smaller apps. Tauri needs Rust and Microsoft's C++ Build Tools, with license terms that only the owner can accept.
- **`desktop/` has its own `package.json`,** so the website and its CI never download Electron. It is plain JavaScript with types in comments (`npm --prefix desktop run check`), so there is no build step. The parts without Electron are in `desktop/lib/` and are tested by the normal `npm test`.
- **All storage goes through `src/storage.ts`,** never `localStorage` directly. In the app the keys `eastern-front.campaign` and `eastern-front.campaign-<name>` become files in `saves/`, all other keys lines in `preferences.json`. It answers at once and throws, like localStorage, so the callers are the same. A save of 200 kB takes about 3 ms, with the wait until it is really on the disk.
- **Quitting needs no code of its own:** the page gets `pagehide` as in a browser, and the write is finished before the window goes. A test in the real app confirmed it for the button and for closing the window.
- **`data-only="desktop"` and `data-only="browser"`** in `index.html` show things in one of the two only. A text under `<key>.desktop` replaces `<key>` in the app.
- **`app://game/` instead of `file://`,** so the page has the rights of a website, module scripts and workers run, and the security policy of the website applies. The app also blocks every request to the internet, so statistics are off there for good.
- **A zip instead of a "portable" exe.** That kind unpacks 300 MB at every start, with nothing on the screen meanwhile, and brings along a helper program from 2019 that virus scanners dislike.
- **Not signed, and that matters on this computer:** Smart App Control is on here and judges every build anew. Several builds started, a later one was blocked (event 3077 in the CodeIntegrity log). `npm --prefix desktop start` uses the stock Electron program, which it let through. Do not switch the protection off or work around it; signing is the solution, and the owner's decision.
- No automatic updates, no Steam SDK.
- `npm audit` in `desktop/` lists findings in the packing tools (tar, minimatch, semver) with no newer electron-builder that fixes them. None of that code is in the app. The offered "fix" is an older electron-builder.

## Art

- **Everything is drawn in code** (`src/render/terrain.ts`, `pieces.ts`, `models/`), with colors in `data/look.ts` and equipment in `data/equipment.ts`. The only pictures that are loaded are the flags, which are SVG drawings of our own in `data/flags/`, one for each kind of government of a country ([flags.md](flags.md)). There are no emblems of parties or units. [STYLE.md](../STYLE.md) has the rules for new pictures.
- **Models are baked, not drawn live.** One tank was tried both ways first. Drawn as vector art it looked right only from the side, and 300 units took 5.8 ms a frame. As a low-poly model, turned into pictures by our own small renderer (`models/bake.ts`), it looks right in every direction and 300 units take 1 ms.
- **No Three.js for the models.** Three.js is a large library for models that need baking only once. So the game looks the same on computers without WebGL. Baking runs in a worker; where that fails it runs on the page, a few milliseconds at a time. Until a picture is ready, the closest one that is takes its place.
- **Pictures are kept up to 20 million pixels** (80 MB), or more with better graphics: `bakery` in `data/graphics.json`. After that, the ones unused for the longest go.
- **What a battle looks like is worked out next to the rules, not in them.** `src/render/stage.ts` compares the state before and after with the events, and makes a timeline of turns, moves, shots and hits. Rules and saves know nothing about it, so wrecks are gone after the page is reloaded.
- **Colors:** slate for Germany, red for the USSR, green for the Allies. Slate replaces the old blue, which was close to the sea. White text passes AA on all three, and a test keeps it so.
- **Ships are only a picture** for armies that cross the sea. There are no fleets in the rules.
- **The ground is painted once and copied** (`src/render/layer.ts`), a bit larger than the screen. It is painted again when a region changes hands, or after zooming or dragging far. On the Grand Campaign map that cut a frame of dragging from about 36 ms to 12.

## The look of a hex battle

- **Canvas 2D, not PixiJS.** The ground is one large picture that is painted once, pixel by pixel, in a worker. Everything on top is a few hundred small pictures. At 1920 x 1080 on a desktop with a fast graphics card that gave about 180 frames a second, and 127 in the enemy's turn with the processor slowed down to a quarter. It was not measured on a laptop with a weak graphics chip. One way of drawing needs no fallback.
- **The ground tells the truth about the rules.** Roads never cross water except over a city hex, because only there can units cross. Woods, hills and towns end where their hexes end, with soft edges.
- **Fire and smoke have no memory.** Each effect is worked out from how far along it is and one number, so there are no particles to keep, move or clean up.
- **The stage gives cues** for sounds, for the kick of the camera and for the red edge. The screen reacts to them, and stays silent and still when the player skips ahead.
- **At most one pulse of red in 420 milliseconds**, which stays under the three flashes a second that accessibility rules allow. With less motion it is a calm tint.
- **Losses can be told apart without color:** the player's stand on a red tag with notches, the enemy's are plain numbers.
- **The report counts next to the rules.** `src/render/battle/tally.ts` watches the events. The browser keeps the count of an open battle, so it survives a reload. Without it, the report counts from the reload on.
- **Medals are invented.** They copy no real decoration on purpose, and none is a cross. Nobody has compared the ribbon colors with a list of real ones.
- **A battlefield shows its season** (`src/render/battle/season.ts`), by date and place, with the climate and the seasons of the campaign map (`climateAt`, `seasonAt`). So nobody comes from a map in autumn colors to a battle in July. Snow, mud, ice and the share of each season are numbers from 0 to 1 in steps of 0.05, and what was drawn for one season is kept by them. None of it changes the rules: units cross a frozen river as slowly as an open one. Battles without a date are fought in summer.
- **A frozen river keeps some dark, open water.** In white snow, an all white river could not be found any more, and it still slows everybody down.

## Sound

How it works and how to change it is in [sound.md](sound.md). Why it is so:

- **No audio files, and no sound library.** Sounds are recipes (`data/sounds.ts`), the music is a score (`data/music.ts`), and `src/audio/` turns both into samples with its own small synthesizer. Nothing to license or download, and the security policy stays as strict as it was.
- **Samples are made once, in a worker, and then only played.** A chord of our strings is forty bowed strings with vibrato, each through eight resonances. Playing back what was made before, at other pitches, takes one source for each note. It also means that the whole orchestra can be tested without a browser.
- **The music is composed while it plays, not looped.** A player spends hours on the map. The composer picks sections, players and keys by rules, and leads the voices anew each time. Tests let it play for an hour and check every note against its chord.
- **The battle is one piece in layers.** Everybody plays all the time, and the tension only opens and closes the groups, on the beat. So it can change at any moment without a seam.
- **Everything runs at 32,000 samples a second.** The sounds are dark, with next to nothing above 12 kHz, and it saves a third of the work and the memory.
- **While nothing can be heard, the audio is suspended**: muted, in a hidden tab, or a few seconds after the last sound when the music is off.
- Loudness is set in the data in decibels, and the synthesizer brings every sound there. So the mix is a list of numbers and not the result of trying.
- Nobody has listened to it yet. It was judged from the measured signal.

## PC only, since December 2026

- **PC only from now on.** The bar is 60 fps at 1080p and 1440p, and desktop Lighthouse 95. Older results for phones in this file are history.
- **Narrow layouts stay,** because browser zoom on a PC makes narrow windows. Up to 600 pixels only what would be unusable otherwise has rules of its own: the production board, two pieces of news at once, covers without pictures.
- **The settings of the graphics are not on the start screen's way.** They load when the settings open for the first time, after 400 ms the settings open without them.
- **The preset comes from the name of the graphics card,** until it is measured. A card that is not in the list gets "medium".
- **On automatic, a guard only ever makes the map plainer** (`src/render/guard.ts`). What a finer picture costs, only trying it would tell, and a map that goes back and forth is worse than one that is a little less sharp. The next visit starts fresh. A preset that the player picked is never changed for being slow, they only hear about it once.
- **Motion can be set for this game alone.** Some people switch animations off for all of Windows, but want to see the sea move here, or the other way around.

## The cockpit

How it looks is in [STYLE.md](../STYLE.md#part-2-the-cockpit). `node scripts/look/cockpit.mjs <url> <folder>` clicks through it, and `scripts/look/sizes.mjs` looks whether it fits in windows of nine sizes.

- **No gauge without a fact.** The rules of the game were not changed for the cockpit, so it only shows what they know. Politics is counted in focuses, because there are no political points. Resources are a flow, because nothing is stored. Manpower is counted in units.
- **Lamps are always in the same places,** dark when all is well. Their limits (`src/render/alarms.ts`) are where something can be done: an army under 40% organization, a defense under 43%, a town with victory points and an enemy next door on land. A lamp that is on most of the time would be overlooked.
- **The in-tray only asks what the player alone can answer** (`src/render/choices.ts`). What the staff does by itself is not in it. A slip that was put away stays away until it is about something else.
- **News waits:** three at a time, at most twelve behind them, war and losses first. The more wait, the shorter each one stays. The dispatches keep all of them.
- **The buttons on the army cards give the usual orders** (`src/screens/regroup.ts`), several at once. Nothing there can do what the player could not do by hand.
- **Officers are nobody.** Family names that are common in their country, and faces from a random number. They change nothing in the game.

## Battle control, since December 2026

The plan for the whole Germany pilot is in [germany-plan.md](germany-plan.md). Its first part gives a battle on the hex map more to decide. `node scripts/look/battle.mjs <url> <folder>` clicks through it. All numbers are in `data/ruleset.ts` under `control`.

- **Flanks count hexes, not facing.** Units have no front of their own. A friend beside the target at 120 degrees from the attacker makes it a flank, one right behind the target a rear attack. This needs no new button, and the yellow arrows show it.
- **Trenches come from standing still,** a level per turn, up to three. From the side or behind they are worth half. In a campaign, days in a province count as trenches from the first turn.
- **The reserve is the next best units** that did not fit into the line, and whoever is held back in the first turn. One can come in per turn. It counts for the breaking point only once it is there, so holding back is a risk.
- **Wings have one to three calls,** by their organization, and every call costs them some. Before, a wing could strike every turn for free.
- **A cut-off unit that breaks is routed:** half of it is taken prisoner. When the battle is lost, that goes for everybody who has no way to their own edge. The campaign takes these as losses of the battle.
- **On the big map** an attack from several provinces already has a wider front than one from a single province (`flank` in `data/campaigns/campaignRules.ts`), so battles that nobody leads know flanks as well.
- **Old saves** with an open battle get the new fields when they are read: no trenches, no reserve, one call per wing.

## Pockets and prisoners, since December 2026

The rules are in `src/core/campaign/prisoners.ts`, the numbers under `prisoners` in `data/campaigns/campaignRules.ts`. `node scripts/look/talks.mjs <url> <folder>` clicks through the slips.

- **A pocket is land without supply** with somebody on it and an enemy next to it. It is looked for after every tick. Fighting on is what happens when nobody decides: the player is asked once when a pocket forms, and once more when there is no hope left, but time does not stop for it.
- **Hope is a sum of reasons,** with no dice: strength, friends nearby, the enemy around them, time, and their own city. The computer gives up below zero, and the player reads the same list.
- **Nobody vanishes any more.** Beaten units without a way out, starved ones and those taken on the hex map all count as prisoners of whoever took them. Planes do not.
- **Prisoners are only numbers.** They slow down the rest of the holder's troops by up to 15%, and half of them count as units that their own country cannot raise. There is nothing else that can be done with them than to exchange them or to let them go.
- **They go home** with an exchange, with peace, or when the holder gives up. Six in ten take up arms again at once: first in units that lost men, then in new ones.
- **Exchanges are more common than they were.** In the real war the great powers hardly ever swapped healthy prisoners. Here it is a rule of the game, about every three months between two countries at most.

## What governments decide, since December 2026

The rules are in `src/core/campaign/story.ts`, the decisions in `data/decisions/<country>.ts`, one file per country, and the texts under `decision.<country>` in `data/textEnglish.json`. `node scripts/look/decisions.mjs <url> <folder>` clicks through them.

- **A decision comes up by itself,** when its day has come and the world is ready for it. The board opens and time stands still. Whoever closes it has some weeks before it goes the way it did in history.
- **The first option is what happened.** It has next to no effects, because the numbers of the game are made for that course. So a campaign that follows history plays like before.
- **The others have results at once and later,** some of them years later and only if the world is still like that. The board does not say what will come, only that something will. When it comes, the news names it, and the board keeps it.
- **Decisions gate focuses.** A focus asks for a decision with `when` (nobody can take it) or `aiWhen` (the computer does not). A focus that has been decided against counts as out of the way, so what comes after it stays open.
- **Other countries react** through the same conditions: Britain and France only promise to help Poland when Germany has broken its word to the Czechs, and the Soviet Union only gets its share of Poland with the pact.
- **Paths** (`paths` in the same files) are sets of decisions that make sense together. "Leave the path of history" on the title screen lets the seed draw one for each country of the computer.
- **What was decided before the first day** of a campaign counts as decided like in history, together with what it still leads to.
- **What really happened** stands below each decision once it is made. Where a decision was tied to crimes, the text says so. None of that is a mechanic of the game.

## What countries agree on, since December 2026

`src/core/campaign/deals.ts` holds the offers and how they are weighed, `peace.ts` how a war ends, and `src/ai/diplomacy.ts` who asks when. `node scripts/look/talks.mjs <url> <folder>` clicks through it.

- **Five deals:** an exchange of prisoners, a trade for a year, an armistice for 90 days, and a peace where everybody keeps what they run or gives it back.
- **No dice.** `weigh` lists reasons with a weight, and whoever is asked says yes when the sum is not below zero. A player sees the same list before asking, and gets the same one with every offer.
- **What counts** for the end of a war: how it goes for the whole side and how much land is lost, other enemies, allies who would be left alone, how long it has gone on, trust, prisoners, and the land that would change hands. Great powers with different ideologies hardly ever stop, and governments in exile never do.
- **Prisoners are a chip** in every one of them. An armistice can be sweetened by sending some home, and the side that holds more is in the better place when it is about peace.
- **An armistice is not a peace.** The war stays on the books (`wars`), and only attacks are ruled out (`truces`, see `isOnHold`). So the front lines, the war economy and the prisoners stay as they are.
- **A great power signs for the small countries of its faction** and for friends who have lost their capital. A small country signs for itself, with everybody on the other side at once. Then it leaves its faction, unless it has another war in common with it.
- **After a peace, nobody attacks for a year.** A focus of history or a promise to help still can break it.
- **Trade** goes by what one side has left over and the other lacks. The fleets in `blockades` close the sea to their enemies, who can then only trade with their neighbors.
- **Maps of a single front have no peace.** They show armies, not governments.

## Trees with several ways, since December 2026

Germany and the USSR have 73 focuses each, 6 of them in the lane for another government, which only the world campaigns show. `node scripts/look/focuses.mjs <url> <folder>` shows the board. `node scripts/look/reach.mjs <url> <folder>` opens every board and tests with real mouse positions that each button can be hit. The other scripts press buttons by code and did not notice when the hidden part of the tree lay over them.

- **A lane is a part of the tree** with a heading (`inLane` in `data/focuses/effects.ts`, names under `focusLane`). Germany has three for its ways through the war, one each for the economy and the army, which every way needs, and one for another government.
- **Decisions open a way, focuses go down it.** `when: [chose('strategy', 'west')]` is all it takes. Once a decision speaks against a focus for good, it counts as "decided against", and nothing waits for it any more. No tree needs pairs of focuses that shut each other out.
- **The USSR answers.** If Germany turns the treaty down, the focuses about Poland are gone, and an agreement with Britain and France and a stronger border take their place.
- **History's steps come on their days.** A focus with a date (`ai`) goes first, and the computer starts nothing that would still be under way by then (`LATE` is how much of a delay it takes). The same rule works out what a side has behind it when a campaign starts later (`history` in `data/focuses/index.ts`).
- **What was decided against before the first day is not shown.** On the map of the Eastern Front in 1941 there is no way to Britain left to look at.

## How a country fights and talks, since December 2026

`data/doctrines.ts` holds what is special about a country, by the name of its focus tree, and `src/core/campaign/doctrine.ts` the rules. Only the USSR has an entry so far, so every other country goes by the usual rules. `node scripts/look/soviet.mjs <url> <folder>` clicks through it.

- **Everything in it is optional and can have conditions,** the same ones that focuses use. So a decision can switch a part of it on or off, without code.
- **Deep reserves.** Up to 4 units wait behind the lines of a hex battle instead of 2. On the big map, units in a battle that wait for a place in the line get back some organization. Others get none.
- **Scorched earth.** A province of one's own that is lost to an enemy is burned for 45 days, once the government has decided on it. Whoever stands there recovers at 70% of the rate, and marches in at 90% of the speed. That holds for both sides, so it also slows the way back. The supply map shows it, and so does the panel of the province.
- **Views** are reasons that only one country has. Under Order 270 the USSR does not exchange prisoners, and its pockets hold out longer. A government that stands by its prisoners has neither.
- **Requests** are a kind of deal: supplies every month, or a second front. Only a doctrine that `asks` can make them, to a great power outside the own faction that fights the same enemy. They are weighed with reasons like everything else. What the USSR says in public (`secondFront`) is one of them.
- **Supplies come out of the stores** of whoever has promised them, for 180 days. Nobody gives any while the enemy stands at their own border, near the capital: Egypt does not count for Britain, and Libya is no second front.
- **A promised landing** is prepared first: a quarter stronger, and the computer accepts worse odds for it. It is kept by taking a coast of the enemy from the sea within 300 days. Then trust goes up, or else down. Both kinds can be asked for again after 420 days.
- **On the alert** is an effect like any other. A war that begins with a surprise does not catch that army off guard.

## The Soviet Union's ways, since December 2026

- **A treaty takes two.** When Germany proposes the pact, Moscow has to answer. If it says no, Germany gets no goods, Moscow gets nothing of Poland, the Baltic states or Romania, and the focuses on both sides know it. Germany attacks Poland all the same.
- **Five paths** (`sovietPaths`): as in history, `early` (the army is called up before the attack), `west` (an agreement with London and Paris, and war while France still fights), `alert` and `depth`. The last two begin later, so the campaigns of 1939 and 1941 have a choice as well.
- **"West first" means with the West.** There is no way in which the USSR attacks Britain or France.
- **Decisions wait for what they are about.** Nobody is asked to move factories while the front stands in Poland: `lost(...)` in `data/decisions/ussr.ts` asks for a city that has fallen.
- **What the regime did to its own people and to others** stands in the notes on what really happened: the prisoners shot in 1940, Order 270, Order 227, the occupations. It is never something to gain by.

## Ideology, since December 2026

[IDEOLOGY.md](../IDEOLOGY.md) has all of the math, how the starting values were made, and a table for tuning. `node scripts/look/regimes.mjs <url> <folder>` changes governments in every way on the screen, and looks at the question before, the flag and the notice. These are the reasons.

- **Causes, never dice.** Support only moves for reasons that the Government board lists with their numbers. Whoever sees a bar move can find out why, and can do something about it.
- **Only the world campaigns have it.** The three campaigns in Europe are about one war of a few years. Without `ideologies` in the scenario there is no support, no board and no lane for another government.
- **Going back to the roots.** Without a pull toward what people are used to, every small drift would end at 100%. With it, each cause moves support to a new balance and not past it.
- **A flip changes who a country may stand with.** It leaves a faction of the opposite kind and gives up its guarantees and plans. Great powers fight on unless the war has broken them; small ones make peace.
- **History has its own days.** The coups of Greece, Brazil and Romania and the Spanish civil war come on their dates, but only against a government with too little support.
- **The computer bides its time.** It courts the countries that it courted in history, from the dates on. In a campaign that has left history's path it courts the same ones without waiting for the dates. A great power with another government than at the start turns to its small neighbors.
- **A changed government gives up the plans of the old one.** Focuses and options say with `ruled(...)` for whom they are. Every tree has something to do under every kind of government, and every decision an option; tests check both.
- **A new government anywhere brings a notice,** also a distant one, because its flag changes with it. The beginning of a distant civil war only goes to the dispatches.
- **What the regimes did is not a bonus.** No focus or adviser rewards persecution. Where the game names it, it says what it was.

## Flags of governments that never were, since December 2026

- **Real first.** A government that existed flies the flag that it flew. Another kind of government gets the real flag of a time when the country had one like it.
- **Five plain signs for the rest,** put on the real flag by `scripts/art/flags.mjs`: a wreath for an elected government, a crown for a royal one, a golden edge for a military one, a star for a communist one, a black band at the pole for a fascist one. None of them is the sign of a party.
- **They have to work at 16 pixels.** So each sign changes the outline or the colors, not only a detail.

## Limits for now, on purpose

- There is one campaign at a time in the browser. More than one means saving to files.
- The practice battle is not saved.
- A battle cannot be broken off. "Finish it for me" is the way out.
- Battle maps use about 10 km per hex, so small streams, villages and roads are not on them.
- The tactical AI does not know about the breaking point. As a defender with a turn limit it stays on its flags, unless it is much stronger or time runs on.
- Unit numbers, city outputs and dates are set for play, not taken from records.
- There is one difficulty level.
- Germany is somewhat favored in the practice battle: it won 123 of 200.
- Balance was measured with the AI on both sides. Nobody has yet tuned it for how people play.
- `riverCrossing` is a practice map, not a historical place.
