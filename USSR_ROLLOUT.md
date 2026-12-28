# USSR rollout

The second country in depth, after the template of [Germany](GERMANY_PILOT.md). Live at https://amirabdullo.github.io/eastern-front/, tag `ussr-1`.

**Tone.** The war told soberly. No symbols beyond the national flag, and nothing that praises the regime. What it did to its own people and to others stands in the notes on what really happened: the Polish prisoners shot in 1940, Order 270, Order 227, the occupations. None of that is a mechanic to gain by.

## What is in

### 1. Decisions, 1936 to 1945

- **26 for the USSR,** from arms for Spain to the war against Japan. Among them the ones you named: the pact or no pact, the border warnings of 1941, the factories, the Siberian reserves, and lend-lease with its routes.
- **Many results come later,** some of them years later, and only if the world is still like that.
- **A treaty takes two now.** When Germany proposes the pact, Moscow has to answer. If it says no, Germany gets no goods, Moscow gets nothing of Poland, the Baltic states or Romania, and Germany attacks Poland all the same.
- **Decisions wait for what they are about.** Nobody is asked to move factories while the front stands in Poland.

### 2. Paths

| Path | What happens |
|---|---|
| **As in history** | Treaty, Finland, the surprise of June 1941, the factories go east, the winter offensives |
| **Ready in time** (early mobilization) | The treaty buys time. The army is called up before the attack, which then finds nobody off guard. |
| **With the West** (west first) | No treaty. An agreement with London and Paris, no land taken from the neighbors, and war with Germany while France still fights. |
| On the alert, and in depth | Two smaller ones that begin in 1941, so the later starts have a choice as well |

The first three play from 1936 to the end. A test plays both ahistorical ones and checks each step.

### 3. Focuses

**67,** as many as Germany has, in five parts: the three ways, the economy and the army. The spine is the move of industry (evacuation council, industry east, steel from Magnitogorsk, Tank City) and the winter counteroffensives (Moscow, the Volga, the third winter, summer 1944).

### 4. How the USSR fights and talks

- **Deep reserves.** Up to 4 units wait behind the lines of a hex battle instead of 2. On the big map, units that wait for a place in the line rest a little.
- **Scorched earth.** Land that is given up is burned for 45 days: troops there recover at 70% of the rate and march in a little more slowly. That holds for both sides, so it also slows the way back. The supply map shows it.
- **Prisoners.** Under Order 270 there is no exchange, and pockets hold out longer. A government that stands by its prisoners has neither. Germany goes by the usual rules.
- **Requests to the Allies:** supplies every month, or a second front. London and Washington weigh them with reasons that you can read before asking. A promised landing is prepared better, and a broken promise costs trust.

All of it is data (`data/doctrines.ts`), so the next country can have its own without new rules.

### Along the way

- **Small countries stay near home.** Before, a Chinese army could end up in Moscow after a collapse. Germany's allies still march with Germany.
- **Every desktop build gets a folder of its own,** so a blocked build can never overwrite a good one.

## Balance

The aim: the winners of history win 60 to 75% of the games that the computer plays alone.

| Start | Games | Allies or USSR win |
|---|---|---|
| World 1936, as in history | 16 | 75% |
| World 1936, decisions drawn by lot | 16 | 69% |
| World 1939 | 16 | 62.5% |
| World 1941 | 16 | 62.5% |
| Eastern Front 1941 | 120 | 69% |
| Western Front 1944 | 40 | 67.5% |
| Grand Campaign 1941 | 40 | 67.5% |

**All seven are inside the band, but the four world starts only as measured.** 16 games can be off by about 12 points either way, and three of the four sit near an edge. A run to confirm them with other games was stopped before it was done, so that is still open. The 64 world games together give 67%.

**History still lands** (the middle date of the games in which it happened):

| Event | Really | In the game |
|---|---|---|
| Germany attacks the USSR | June 1941 | June 1941, always |
| Kiev taken | Sept 1941 | Oct 1941 (from 1939: Jan 1942), in 42 of 48 |
| Moscow | held | Taken in 34 of 48, mostly in the summer or autumn of 1942 |
| The USSR falls | never | 20 of 48 |
| Germany falls | May 1945 | Aug 1944 to March 1945, in 25 of 48 |

- **Barbarossa lands, Moscow and the tide only in part.** Nobody takes Moscow in 1941, as in history. But it falls later in most games, and the tide turns in the east in a little more than half of them. An Axis that wins every third game has to win somewhere.
- **28 of 48 wars go on to the last day,** 1 January 1948, and are then decided by who is closer to the goal.
- **The new ways are stronger than history:** in 8 games each from 1936, *ready in time* won 7 and *with the West* 7. For the two small ones from 1941 I have no rates.
- **The Red Army had to fight a little worse than before** (`skill`) to make up for everything it got.

## What was simplified

- **"West first" means with the West.** There is no way in which the USSR attacks Britain or France.
- **Only Germany and the USSR decide.** London and Washington answer requests by reasons, but have no decisions of their own yet.
- **Burned land is a state of a province.** It costs no factories and does not touch the people who lived there. The facts under the decision say what it meant for them.
- **Routes for the convoys are a choice, not a map.** Each has its amount, its delay and its risk. No ship can be sunk.
- **The numbers were set with the computer on both sides.** Nobody has tuned them for people yet.

## The desktop app

Both came out this time, in `desktop\dist\0.1.0-20261228-055422\`:

| File | Size | Checked |
|---|---|---|
| `Eastern-Front-0.1.0-windows.zip` | 149 MB | Whole, holds this version |
| `Eastern-Front-Setup-0.1.0.exe` | 111 MB | Built, but **not run**: that would install it on this PC |
| `win-unpacked\Eastern Front.exe` | 326 MB (folder) | Starts here with Smart App Control on, and closes cleanly |

- **What was wrong:** a build wrote over the one before it, so when Windows blocked the installer, the good files were gone too. Now each build has a folder of its own, the zip is made first, and `latest.json` changes only after a good build.
- **The zip is the build to give away for now.** Nothing is signed, so Windows can still block the installer or the app on another PC, or here next time. Only a signature solves that, and it needs an account and proof of who you are ([what it takes](BUILD_DESKTOP.md#what-signing-takes)).

## Checks

- 1,607 tests (1,568 after Germany).
- Lighthouse on a desktop: 95 for performance as the middle of five runs (89 to 96), 100 for the rest. That is just on the goal.
- The map moves at about 149 frames a second here, on a Radeon RX 9070 GRE.
- Found and repaired on the way: notes in the talks with a country lay on top of each other. The version with Germany had that too.

## Next: the UK, and how large its sea war should be

**My recommendation: a sea war of numbers, with nothing to steer.** Britain's story needs it, because without the Atlantic there is no reason for most of its choices. But fleets as units on the map would be a second game beside this one.

| Part | What it is |
|---|---|
| **Six seas** | North Atlantic, Arctic, Mediterranean, Norwegian and North Sea, Indian Ocean, Pacific. Each has one number: how safe it is for each side. |
| **Convoys** | Trade, supplies and requests get a route through these seas. What arrives depends on how safe they are. That covers the three lend-lease routes and all trade there is now. |
| **Escorts and raiders** | Two new kinds of equipment, made in factories like tanks. You share your escorts out among the seas, with sliders on one board. |
| **Air wings** | A wing at a coast helps in the sea next to it. |
| **Landings** | Only in seas that are safe enough. That replaces the fixed list of who may land. |

- **Leave out:** ships with names, battle lines, carriers on the map, and hex battles at sea.
- **The order:** the sea war first, alone, and the balance again after it. It changes who gets what in every campaign. Then about 20 decisions (Munich, Norway, France in June 1940, Greece or Africa, where to land) and a tree of about 60.
- **What it costs elsewhere:** Germany's focuses about submarines and convoys work on Britain's production now, and would move to the new numbers. Japan and the USA then get the sea war for free.
- **The risk is balance.** Britain's supply decides whether the west holds, and one number per sea is easier to tune than fleets.
