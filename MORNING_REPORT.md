# Morning report

All six items are done. Nothing was skipped or reverted. Nothing was published, no account was used and no money was spent.

To play: `npm run dev`, then open the address it shows.

## What got done

| Item | Result | Commit |
|---|---|---|
| 1. Western Front | France, the UK, Italy, the Low Countries, the Balkans and the Mediterranean. The start screen offers Eastern Front 1941, Western Front 1944 and Grand Campaign 1941. Sea crossings and landings are new. | `866d07e` |
| 2. Air power | One air wing type. Wings stay off the hex map and strike once a turn. The ground shoots back, and cities shoot back much harder. | `f0821c3` |
| 3. Diplomacy lite | Fixed alignments, listed on the start screen. Minor nations train only infantry and artillery. The USSR gets 3 extra points a turn from January 1942 and 6 from January 1943. | `c36aeba` |
| 4. Sound | Clicks, marches, guns, battles, air strikes, victory and defeat, all made by the browser. The switch is in the menu and is remembered. | `f25b6c2` |
| 5. Art pass | Unit silhouettes, small country flags (plain color bands), painted terrain, coasts, and one color scheme. All drawn in code, with no insignia. | `1c0cd6c` |
| 6. Balance and QA | See below. | `7f12886`, `c90da0e` |

To undo one item, use `git revert` with its commit. Later items build on earlier ones, so start with the newest.

## Balance

The computer against itself, 200 campaigns each:

| Campaign | Result |
|---|---|
| Eastern Front, 1941 | USSR 54%, Germany 46% |
| Western Front, 1944 | Allies 57%, Germany 43% |
| Grand Campaign, 1941 | USSR and Allies 60%, Germany 40% |

Air wings had pushed two of these far off: Germany won 83% in the east and the Allies 95% in the west. `npm run simulate -- campaign 60` repeats the measurement and warns when a side wins more than 65%.

## Checks

- 253 automatic tests pass, and the production build works.
- In real Chrome, on the production build: six turns of each campaign (phone, tablet and laptop size), playing offline, installing, and updating to a new version. No errors.
- Lighthouse: 97 to 100 on phone settings, 100 on desktop.

Tests and checks also caught three problems, now fixed: attacks settled automatically were too kind to air wings, the production build failed after the sound item, and long dates slid under "End turn" on phones.

## Known bugs and limits

- **The Grand Campaign is short.** The computer usually ends it in about 9 turns, so Berlin or Moscow can fall in late 1941. That is balanced, but not historical.
- **Balance is measured between computers.** Nobody has tuned it for how people play.
- **A practice battle can drag on.** 1 of 200 between two computers never ended. Campaign battles have a turn limit.
- **Old saves are gone.** Campaigns saved before last night cannot be opened, because the map and rules changed. The game says so.
- The `+1` mark for units in training can sit under the name of a neighboring city, for example at Manchester.
- `npm audit` reports 4 moderate problems. They are in build tools, not in the game players get.

## What needs you

The steps are in [NEXT_STEPS.md](NEXT_STEPS.md):

1. Put it online. Done since: https://amirabdullo.github.io/eastern-front/
2. Listen to the sounds. I could only measure them.
3. Try it on a real phone.
4. Decide whether "Eastern Front" is still the right name.

Design decisions and their reasons are in [docs/decisions.md](docs/decisions.md).
