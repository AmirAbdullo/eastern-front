# Eastern Front: plan

A browser WWII strategy game with two layers. **Strategic**: a real-time map of states and provinces, armies, cities and supply, in the style of Hearts of Iron. **Tactical**: a turn-based hex battle for the fights the player wants to lead in person.

## Phases of the real-time game

The game must build and be playable at every tag.

- [x] **phase-1. Real time**: ticks of 6 hours, pause and five speeds, orders at any time, battles over days, AI that acts all the time, saves with migration.
- [x] **phase-2. Fronts and orders**: armies with a part of the front each, lines and arrows drawn on the map, plans that armies carry out by themselves.
- [x] **phase-3. Production**: factories in regions, production lines for guns, artillery, tanks, planes and new factories, equipment in store that repairs and new units take from, and steel, oil and rubber.
- [x] **phase-4. Focus trees**: a tree each for Germany, the USSR, the UK, the USA, France, Italy and Japan with 17 to 25 focuses, and a small one for everybody else.
- [x] **phase-5. World map**: 329 regions and 34 countries, starts in 1936, 1939 and 1941, three factions, war declarations by focus, by hand and by small bullies, and countries that give up and come back.
- [x] **phase-6. Balance and report**: how well each country's troops fight over the years, a tool that compares games with history, and [HOI4_REPORT.md](../HOI4_REPORT.md).

Later, with the rules unchanged:

- [x] **graphics-1. Miniatures**: models of tanks, infantry, guns, planes and ships by country, on both maps, on the production screen and in tips, animated battles with wrecks, and [STYLE.md](../STYLE.md).
- [x] **map-1. Real geography**: the whole map built by a script from open geodata, borders of 1936, 1939 and 1941, and battle maps with the real rivers, woods and coasts. See [map.md](map.md).
- [x] **National flags**: a drawn flag for every country, on the title, in the top bar, in news and diplomacy, in tooltips and on the pieces. See [flags.md](flags.md).
- [x] **commercial-1. Look and feel of a finished game**, with the rules unchanged:
  - the campaign map on the graphics card with PixiJS, with the old map as the fallback
  - the war room look on every screen, see [STYLE.md](../STYLE.md)
  - hex battles as a diorama, with an opening, effects and an after-action report
  - music that is composed while it plays, new sounds, and volumes, see [sound.md](sound.md)
  - a tutorial and hints
  - a desktop app for Windows, see [BUILD_DESKTOP.md](../BUILD_DESKTOP.md)
  - a checklist for Steam, see [STEAM_PREP.md](../STEAM_PREP.md)
- [x] **provinces-1. Two-level map**: 345 states cut into more than 2,500 provinces along rivers, ridges and coasts. Armies, fronts, battles and supply work by province, factories and ownership by state. Computer, campaigns, saves and balance moved over. See [decisions.md](decisions.md).
- [x] **pc-graphics-1. Graphics for PCs**: goals for phones dropped, land, water, air, seasons and night lit by the graphics card, a zoom from a globe to single houses, presets and switches in the settings. The last scoring did not pass; see [KNOWN_ISSUES.md](../KNOWN_ISSUES.md) and [graphics-plan.md](graphics-plan.md).
- [x] **cockpit-1. The cockpit**: a ledger with every number explained, alarm lamps, an in-tray for choices, news that waits its turn, army cards with officers, a small map with five map modes, marks for towns, ports, forts, air bases and convoys, counters with signs and pips, banners for armies, and new sounds. Rules unchanged. One judging round, and what it left is in [KNOWN_ISSUES.md](../KNOWN_ISSUES.md#the-cockpit).
- [x] **germany-1. Germany in depth**, the pilot for every other country, with new rules: battle control on the hex map, pockets that surrender and prisoners, 25 decisions with results years later and three ways through the war, offers between countries, and focus trees of 67 for Germany and 31 for the USSR. Balance measured anew. See [GERMANY_PILOT.md](../GERMANY_PILOT.md).
- [x] **ussr-1. The Soviet Union in depth**, after the template of Germany: 26 decisions, 67 focuses, five paths, a doctrine of its own (deep reserves, scorched earth, its view of prisoners) and requests to the Allies for supplies and a second front. Balance measured anew. See [USSR_ROLLOUT.md](../USSR_ROLLOUT.md).

Out of scope: multiplayer, a 3D map, naval combat, and air combat beyond the wings.

The two lists below are how the turn-based game came about.

## Sprints

One at a time. Each ends playable with `npm run dev`; stop and summarize before starting the next.

- [x] **1. Hex map engine**: terrain grid, units, select and move with ranges and terrain costs, end turn. No combat.
- [x] **2. Combat**: attacks, terrain bonuses, the three unit types, losses, retreat, death, win and lose conditions for one battle.
- [x] **3. Tactical AI**: defends terrain, attacks weak units, screens artillery. One battle should be fun twice.
- [x] **4. Strategic layer**: Eastern Front region map, army stacks, production, supply, basic strategic AI for Germany.
- [x] **5. Layer link**: collisions trigger fight or auto-resolve, battle maps come from region terrain and the real armies, results flow back.
- [x] **6. Campaign**: June 1941 setup, victory conditions, balance pass, title screen, save/load, short how-to-play.

Then the expansion, one commit per item:

- [x] **1. Western Front**: France, UK, Italy and the Mediterranean, and a choice of three campaigns.
- [x] **2. Air power**: one air unit type per side, anti-air defense in cities.
- [x] **3. Diplomacy lite**: minor nations with fixed alignments, lend-lease for the USSR from 1942.
- [x] **4. Sound**: synthesized, with a mute toggle.
- [x] **5. Art pass**: unit icons, terrain, colors.
- [x] **6. Balance and QA**: no side above about 65% in any campaign.

After the sprints, also done: menu, About page, statistics (off), offline install and hosting setup. Going online is described in [deploy.md](deploy.md).

## Architecture rules

- Plain TypeScript and Vite. PixiJS draws the campaign map, canvas everything else. No backend.
- `src/core/` holds all game rules: pure, deterministic, no DOM, unit-tested with Vitest.
- `src/ai/` holds the tactical and strategic AI: simple scoring, no machine learning.
- `src/render/` draws and handles input.
- `data/` holds all content: units, terrain, scenarios, text. Never hardcode content in logic. A new nation must need only new data.
- Game state is one JSON-serializable object, for save/load, undo and replay. Saves go to localStorage, or to files in the desktop app, with JSON export and import.

## Rules for v1

- The campaign runs in ticks; on the hex map the sides take turns.
- **Tactical**: hex map about 20 x 15. Infantry is cheap and strong on defense in forests and cities; tanks are fast and strong on open ground; artillery attacks at 2-3 hexes and is weak if reached. Terrain (plains, forest, hills, city, river) gives defense bonuses and movement costs. Units have HP; damage is attack against defense with terrain modifiers and a small random part. A battle ends when one side holds the objective hexes or is destroyed.
- **Strategic**: factories make equipment, which new units, repairs and wear use up. An army with no path of friendly regions to a home city is out of supply and wastes away.
- **The clock settles battles** unless the player fights them, and results roughly match.
- **Victory**: Germany takes Moscow, or the USSR takes Berlin.
