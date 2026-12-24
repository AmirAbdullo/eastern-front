# Decisions

Written for whoever picks this up next, including AI sessions. The sprint list is in [plan.md](plan.md).

## Structure

- **The brief beats the general best practices.** No React, Daisy UI or Tailwind: the brief asks for plain TypeScript and Canvas. Kept from the best practices: the Projects folder, exact versions, `deploy/` as build output, all UI text in `data/textEnglish.json`, a self-hosted font, keyboard and touch support. The hamburger menu, About page, analytics, PWA and hosting setup came after the six sprints. Not done: a contrast check, prerendering and a build log in the build script.
- **`applyAction(state, rules, action)` is the only way a battle changes.** It returns the new state plus a list of events (hit, retreated, captured...), and throws `IllegalActionError` on a broken rule. The AI must use it too, so it cannot cheat.
- **The core gets the ruleset passed in** and never imports from `data/`. Its tests use made-up units and terrain, so balance changes do not break them.
- **`src/core/campaign/` works the same way** for the campaign map: `applyCampaignAction(state, world, action)`, with a state and events of its own. The `world` (scenario and rules) never changes, so saves only need the state.
- **Four screens in `src/screens/`: `title.ts`, `about.ts`, `campaign.ts` and `battle.ts`.** The last two share the camera (`render/viewport.ts`), the pacing of the computer's turn (`screens/pace.ts`) and panel parts, and keep their state while closed.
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

- **One formula, `damage()` in `src/core/combat.ts`**: base damage x (attack / defense) x luck, with attack scaled by the attacker's HP. The numbers are in `data/ruleset.ts`. Clashes on the campaign map use the same math through `hitSize()`.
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

- `data/campaigns/geography.ts` has real coordinates of the region centers and coasts for all of Europe. The drawing gives every spot of land to its closest center, so a region is moved or added by editing one line there.
- **Neighbors are written out in `europe.ts`**, because the rules may not depend on the drawing. A test compares them with the drawn borders and prints the difference.
- **An army is every unit in one region.** There are no army objects to merge or split: the player picks which units go. At most 8 units fit in a region.
- **March points:** infantry and guns 2, tanks 3. An own region costs 1, an enemy one 2, and so does an attack. With 4 points, lone tanks ran through to Moscow in a few turns.
- **Clash:** rounds of shooting until one side has lost 35% of its HP. Guns fire first and are only hit when nobody stands in front of them. Attackers stand in the open; 40% of hits find the defenders in the region's terrain. This is auto-resolve.
- **Beaten defenders fall back** to own regions with room, supplied ones first. Units without one are lost, so encircling pays off.
- **Supply** needs a chain of own regions to a home city. A captured city does not count, or every pocket with a city in it could hold out forever. Units without supply lose 3 HP a turn; supplied units that did nothing win back 2.
- **Production:** a home city trains up to 2 units at a time, ready next turn. Captured cities give half their points, rounded down, and train nothing.
- Winning is immediate, on taking the last goal.

## Three campaigns

- **`data/campaigns/europe.ts` is the one table of all regions,** each with its country, ground, output and neighbors. A campaign file says which countries take part, on which side, who occupies what, the armies, the goals and the dates. `data/campaigns/index.ts` lists the campaigns with the part of the map each one shows. The picker, tests and simulations follow that list.
- **A region has a country, and a country has a side.** An occupied region is held by the enemy but its home side stays the same. So France under German rule gives Germany half its points and no units, and once freed it is an Allied home again: full output, new French units, and supply.
- **Units are named and numbered by country,** for example British Infantry 3. The rules only look at the side.
- **Two sides or three.** In the Grand Campaign the USSR and the Allies are `partners`: they win together and count each other's goals as held, but stay out of each other's regions. That spares rules for shared stacks and shared supply.
- **Sea lanes are links between regions, not ships.** Crossing costs 2 march points, and beaten armies cannot retreat over water. `landings` lists the sides that can go ashore on an enemy coast: only the Allies. Without it, Germany took London in the first month of 1944.
- **A campaign can have a deadline** with a side that wins if it passes. In 1944 Germany has no other way to win. In the Grand Campaign Germany needs Moscow and Alexandria (the Suez Canal), or time.
- A turn is 30 days in the campaigns from 1941 and 14 days in 1944. Before, a turn was a week and the war was over by the autumn of 1941.
- The western map is coarse. Britain has 7 regions, France 13 with Corsica. Ireland, Spain, Switzerland, Turkey, Norway and Sweden stay out of it.

## Minor nations and lend-lease

- **Alignments are fixed data:** each campaign's setup says which side a country is on (`nations` in `takePart`). Nobody changes sides and there is no negotiating. The start screen lists the countries on each side, and those under occupation.
- **Minor nations** (`data/campaigns/nations.ts`) have no industry for tanks or aircraft, so their cities only train infantry and artillery. In the rules this is `trains` on a region, which knows nothing about countries.
- **Lend-lease** is `aid` in a campaign: points a side gets every turn from a date on. The USSR gets 3 from January 1942 and 6 from January 1943, against about 40 from its cities. The amount shows next to the points, and the report says when it starts or grows.
- The aid is not taken from the Allies in the Grand Campaign. That would ask the Allied player for a decision, and the brief wants no negotiation.

## Air power

- **One air unit type, `air`.** Any unit type with `air: true` in the ruleset follows these rules, so more would only need data.
- **In a battle a wing is not on the map.** It sits in `BattleState.wings` and once a turn strikes any enemy unit. Nobody hits back, but the ground costs it 1 HP, or about 4 when the target stands in a city (`antiAir` on the terrain).
- **On the campaign map a wing belongs to an army** and travels with it, over sea lanes too. Up to 2 fit in a region on top of the 8 ground units.
- **Wings alone never take, attack or hold a region.** When an army walks in on them they fly to the next region of their own, or are lost.
- In auto-resolve wings shoot together with the guns, at any enemy, and get the same ground fire. They do not count for when an army gives way.
- Wings do not fight each other. That would need its own rules and screen, and the brief asked for simple ones.
- Attack 3 for 4 points. With attack 4 played battles cost defenders far more than auto-resolved ones.

## From campaign to battle and back

- **An attack is resolved in one of two ways:** `attack` settles it at once, `fight` sets up a battle, `battle` passes on the moves in it, and `settle` carries the result over. Both ways end in the same function (`conclude` in `core/campaign/actions.ts`), so losses, retreat, encirclement and winning work the same.
- **The battle lives inside the campaign state** (`state.battle`). One saved object holds everything, also in the middle of a battle. Nothing else can happen until it is settled.
- **The units are the real ones,** with their names and wounds. No copies come back, only HP.
- **Maps come from `buildBattlefield()`:** the region's terrain picks a recipe in `campaignRules.ts`, the campaign's seed does the rest. Smaller armies get smaller maps. Germany always stands on the left, whoever attacks.
- **Campaign battles have limits that the practice battle has not:** an army breaks after losing half its HP, and attackers have 10 turns. Without the first, winners would come back as wrecks and auto-resolve could never match. Without the second, a defender could never win by holding out.
- **Auto-resolve is fitted to played battles.** `npm run simulate -- link 300` settles attacks from real campaigns both ways. At the end of sprint 6 attackers won 35% auto-resolved and 41% played, and both sides lost the same HP within 1 on average. The first version was off: ground decided nearly everything and there were no upsets. So hits now find cover only part of the time (`inCover`), and each army has good and bad days (`confusion`). With air wings it drifted again, because wings are shot at every turn of a played battle, and a clash has fewer rounds. `flak` makes up for that. Over 300 attacks: 32% won auto-resolved, 34% played, and HP losses within 2.
- It still differs most for weak attacks: at 10-40% odds they win 20% auto-resolved and 40% played by the AI.
- That change made attacks succeed more often, so the USSR got a few reserves on the road to Moscow and both capitals stronger garrisons.
- The player is asked for every attack they make or face. "Auto-resolve all this turn" stops the questions until the player's next turn.
- "Finish it for me" lets the AI play both sides to the end of a battle.

## Strategic AI

- `planCampaignStep(state, world, weights)` in `src/ai/strategic.ts` returns one order at a time. First it trains units, then takes the attack or advance that gains most, then moves units up to the front regions that need them.
- It plays either side. Weights are in `data/strategicAi.ts`.
- The odds of a clash come from fighting it 12 times with made-up luck (40 for the player's forecast), never from the campaign's seed.
- Two units always stay in the capital. Before that, the USSR emptied Moscow on turn 1. A bigger guard made campaigns longer but lost duels against the small one.
- **Bolder weights won.** In duels of 64 campaigns, minding danger and far threats less (`danger` 0.4, `farThreat` 0.3, `loss` 0.7) beat the sprint 5 weights 52 to 12.
- **Caution drops the further a side is ahead.** Without that, 8 of 80 campaigns never ended: the winner surrounded the last city and would not storm it.
- `npm run simulate -- campaign 100` plays the AI against itself. It says so when a side wins more than 65%. The latest numbers are under "Balance of the three campaigns".

## June 1941 and balance

- **The shape we want:** Germany surges first, and the Soviet cities, which make more points, turn the tide if they hold.
- **The AI goes for the goal its front is closest to,** so in the Grand Campaign Germany fights for Moscow and Alexandria at the same time.
- **`surprised` in the scenario** gives one side a bad start: its units begin with 9 of 10 HP and 1 march point in their first turn, so they can shift but not attack. It is data, so another scenario can surprise the other side or nobody.
- **Starting HP is the strongest lever.** With 8 HP Germany won three in four, with 10 one in three. Change that first when the balance is off.
- Moscow starts full, with 8 units, because it is what decides this campaign. Units can be trained there once some have marched off.

### Balance of the three campaigns

The AI on all sides, 200 campaigns each, with different seeds than those used for tuning:

| Campaign | Won by | Turns (middle) |
|---|---|---|
| Eastern Front, 1941 | USSR 54%, Germany 46% | 5 to 31 (9) |
| Western Front, 1944 | Allies 57%, Germany 43% | 7 to 24 (15) |
| Grand Campaign, 1941 | USSR and Allies 60%, Germany 40% | 5 to 21 (9) |

- Air wings and lend-lease had tipped the balance: Germany won 83% in the east, and the Allies 95% in the west. Two things brought it back: ground fire in auto-resolved attacks that costs wings as much as in played battles, and larger reserves at Smolensk and Moscow in 1941 and in France and western Germany in 1944.
- One infantry unit more or less near a capital moves a result by up to 10 points, so measure at least 200 campaigns after a change.
- The Grand Campaign is short. Berlin, Moscow and Alexandria are all within reach of someone early, so the first to break through wins.

## Saves

- **`core/campaign/save.ts` turns a campaign into text and back.** `readSave` checks everything (regions, owners, units, the battle in progress) and throws `BadSaveError`, because a file can come from anywhere. A file and the browser's own save have the same format.
- **There is one save, written after every action,** also in battles and in the computer's turn. Reloading goes on from exactly there. The seed is saved too, so reloading does not change your luck.
- The save goes away when the campaign ends. Starting or loading another one asks first.
- When storage is blocked or full the game still works, and the title screen says to save to a file.
- Changing the map, the unit types or the shape of the state can make old saves unreadable. The title screen then says so. Raise `SCHEMA` when the shape changes.
- **A new campaign drops whatever the old one was waiting for:** its open question (`AbortSignal` in `ask()`) and its battle (`dropMatch()`). A question also hides while its screen is closed, because an open dialog blocks the whole page.

## Screen

- The player picks a side before each battle. The computer plays the other one, one step at a time with pauses; the End turn button turns into Skip ahead meanwhile.

- With a mouse or keyboard the forecast shows before the click. A finger cannot hover, so the first tap on an enemy shows the forecast and the second attacks.
- On phones the battle report lies over the top of the map and lets taps through, so the map never changes size.

## Menu, statistics, offline and hosting

- **One menu button at the top left of every screen** (`screens/menu.ts`). It replaced the "Main menu" links on the maps. On phones the report and the result banner keep clear of it.
- **How to play is one dialog outside the screens,** because a dialog inside a hidden screen cannot show.
- **Statistics are off** until `data/settings.json` has an ID and `enableAnalytics: true`. They never run in `npm run dev`. Even then nothing from Google loads before the player says yes, because Google Analytics sets cookies. The answer can be changed on the About page.
- `src/analytics.ts` lists everything that is counted: screens, campaign start and end, how attacks are settled, practice battles and installs. Never saves or file names.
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
- App icons come from `public/logo.svg` through `npm run icons`.

## Art

- **Everything is drawn in code** (`src/render/terrain.ts`, `counters.ts`), with colors and unit outlines in `data/look.ts`. No pictures are loaded and no emblems are used: the small flags on counters are plain color bands, and the Soviet one is plain red.
- **Colors:** slate for Germany, red for the USSR, green for the Allies. Slate replaces the old blue, which was close to the sea. White text passes AA on all three, and a test keeps it so.
- **Counters** show the unit as a silhouette, the country's colors, HP (or the number of units), and a strip for health. A pile means more than one unit, a small round plane means an air wing.
- **The ground is painted once and copied** (`src/render/layer.ts`), a bit larger than the screen. It is painted again when a region changes hands, or after zooming or dragging far. On the Grand Campaign map that cut a frame of dragging from about 36 ms to 12.

## Sound

- **No audio files.** `data/sounds.ts` describes each sound as a few tones and bursts of noise, and `src/sound.ts` plays them with Web Audio. Nothing to license or download, and the security policy stays as strict as it was.
- Buttons click, marches and moves rustle, attacks and air strikes boom, and a win or a loss has a short tune. When the player skips ahead, only the final tune plays.
- **The switch is in the menu** and is remembered in the browser. Sound is on at first, but browsers only let it start after the first click or key.
- A test checks the recipes. How they sound was judged from the measured signal, not by ear, so give them a listen.

## Limits for now, on purpose

- There is one campaign at a time in the browser. More than one means saving to files.
- The practice battle is not saved.
- A battle cannot be broken off. "Finish it for me" is the way out.
- Battle maps know nothing about the real rivers or towns of a region, only its terrain.
- The tactical AI does not know about the breaking point. As a defender with a turn limit it stays on its flags, unless it is much stronger or time runs on.
- Unit numbers, city outputs and dates are set for play, not taken from records.
- There is one difficulty level.
- The USSR is somewhat favored in the practice battle: it won 112 of 200.
- Balance was measured with the AI on both sides. Nobody has yet tuned it for how people play.
- `riverCrossing` is a practice map, not a historical place.
