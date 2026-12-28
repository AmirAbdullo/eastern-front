# Germany pilot

One country, made as deep as the map is detailed. Every system reads data, so the next country is new files and not new rules. Live at https://amirabdullo.github.io/eastern-front/, tag `germany-1`.

**Tone.** Strategy and politics, told soberly. No party symbols, nothing that praises the regime. Where a decision was tied to its crimes, the note under it says so in plain words, and nothing of that is a mechanic of the game. Prisoners are about exchange, supply and negotiation, and nothing else.

## What is in

### 1. Battle control

- **Flanks.** An attack from a second side is stronger, and one from behind the most.
- **Trenches** grow over up to three turns, and can be seen on the ground. From the side they are worth half.
- **A reserve** waits behind the lines and can be sent in once per turn. It only counts for holding out once it is there.
- **Air strikes** come from the real wings near the battle, one to three calls each. Then they are used up.
- **Ways out matter.** Whoever breaks without one is routed, and half of what is left is taken prisoner.
- The tutorial has lessons on all of this.

### 2. Pockets and prisoners

- Troops without supply fight on and weaken, or lay down their arms. The computer goes by the same list of reasons that the player reads.
- Prisoners are counted per country and holder. They slow down the holder's supply a little, and are missing from their own army.
- They go home by exchange, with a peace, or when their holder gives up. Six in ten take up arms again. Relieving a pocket in time saves its men.

### 3. Decisions, 1936 to 1945

- **25 for Germany,** from the Rhineland to the last offer of peace. They come up on their day, and time stands still for them.
- What they lead to can come years later: 51 such consequences are written down, and many only come if the world is still like that. The news names the decision behind it.
- **Three ways play from start to finish:** as in history, *Britain first*, and *the east first* with Poland as an ally and the west at peace.
- Both other ways run against a clock. Stalin does not wait forever while Germany is busy in the west. London and Paris do not watch for long while the east is falling.

### 4. Offers between nations

- Exchange of prisoners, trade for a year, an armistice for 90 days, and a peace on the lines as they are or as before the war.
- Every offer is weighed by reasons with a weight: how the war goes, land, other enemies, allies, trust, prisoners. There are no dice, and the player sees the list before asking.
- Small countries can leave a lost war by themselves.

### 5. Focuses

- **67 for Germany** in five parts: three ways, the economy and the army. A decision opens a way and closes the others.
- **31 for the USSR,** with an answer of its own if Germany turns the treaty down.
- The computer keeps itself free for history's steps, so Austria, Norway, France and the USSR come within days of the real dates.

### Along the way

- The slips of the in-tray lie at the foot of the panel and no longer cover counters.
- On the last day of 1947, whoever is closest to the goal wins. Before, it was whoever had more factories, and with America on one side that was never in doubt.
- Two faults that the long games brought to light are gone: the computer could stop a game by accepting an offer that had just become impossible, and the table of army strength was off by years when two campaigns with different start dates were played one after the other.

## Balance

The aim was that the winners of history win 60 to 75% of the games that the computer plays alone.

| Start | Games | Allies or USSR | Axis |
|---|---|---|---|
| World 1936, as in history | 16 | 69% | 31% |
| World 1936, off the path of history | 16 | 69% | 31% |
| World 1939 | 16 | 75% | 25% |
| World 1941 | 16 | 62.5% | 37.5% |
| Eastern Front 1941 | 60 | 65% | 35% |
| Western Front 1944 | 40 | 67.5% | 32.5% |
| Grand Campaign 1941 | 40 | 67.5% | 32.5% |

- **How sure this is:** a full world war takes the computer minutes, so there are 16 games per start. Each of those numbers can be off by about 12 points. All 64 together give 69% and 31%.
- **The history checks still pass.** From 1936, the big steps up to December 1941 come in the right month in every game: Austria, Prague, Poland, the USSR, Pearl Harbor. France falls half a year late in about half of them.
- **After 1941 history is open.** That is the price of an Axis that can win. The Soviet Union falls in 19 of 48 games, and half of the wars last until the end of 1947, where the faction closest to its goal wins.
- **The other two ways** won 4 of 8 (*Britain first*) and 2 of 8 (*the east first*) while they were tuned.

The dates of all big events are in [docs/decisions.md](docs/decisions.md#balance-of-the-world).

## What was simplified

- **Only Germany decides.** Other countries react to its decisions, by conditions, but have none of their own yet. The USSR has no say when Germany asks for the pact.
- **Flanks go by hexes.** Units do not face anywhere.
- **Prisoners are a number.** They have no place on the map, and nobody can free them by taking a region.
- **Exchanges are more common than they were.** The great powers hardly ever swapped healthy prisoners.
- **A peace has two kinds,** the lines as they are or as before. Single regions cannot be bargained for. A great power signs for the small countries at its side.
- **Trade needs no ships.** Enemy fleets close the sea as a whole. There are no convoys to sink, so the focuses about submarines and convoys work on Britain's resources and production.
- **Trust is one number** for two countries, the same in both directions.
- **The single-front maps** (1941 in the east, 1944 in the west) have no decisions, peace or trade. They show armies, not governments.
- **The numbers were set with the computer on both sides.** Nobody has tuned them for people yet.

**The desktop app:** the zip and the folder are built from this version. The installer is not, because Smart App Control in Windows stopped it. [BUILD_DESKTOP.md](BUILD_DESKTOP.md) says more.

## The next countries

| Order | Country | Why then | What it needs |
|---|---|---|---|
| 1 | **USSR** | It is the other half of the war in the east, its focuses are there, and it needs no new system. | About 15 decisions: answer to the pact, Finland, the warning of 1941, holding Kiev or not, going on past the border in 1944. One small new thing: a decision that asks another country's government. |
| 2 | **UK** | Many of Germany's decisions already ask what London does. With both, the war in the west has two sides. | About 15 decisions: Munich, Norway, France in June 1940, Greece or Africa, where to land. **First a simple sea war:** convoys and escorts as a number per sea, no ships to steer. |
| 3 | **Japan** | It uses the sea war of the UK, and its choice between north and south decides when America comes in. | About 15 decisions, islands that are worth something, China as a war that ties down troops. |
| 4 | **USA** | Until 1941 it reacts to others. Its best questions only make sense once the UK and Japan decide for themselves. | About 12 decisions: neutrality, lend-lease, Europe or the Pacific first, where to land. |

You named the USA before Japan. I would swap them, for the reason in the table.

**For each country:** `data/decisions/<country>.ts` with its paths, `data/focuses/<country>.ts` with its parts, the texts under `decision.<country>` and `focus.*`, one test that plays each path, and then the balance with `node scripts/run-milestones.mjs world1936 8 '{"paths":{"<country>":"<path>"}}'`. The writing is the larger part of the work. Balance takes many long games: with 16 threads, 8 full wars take about five minutes.
