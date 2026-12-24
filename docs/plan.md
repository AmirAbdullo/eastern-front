# Eastern Front: plan

A browser WWII strategy game with two layers. **Strategic**: a map of regions, armies, cities that produce units, supply. **Tactical**: when armies meet, a turn-based hex battle, or auto-resolve. Version 1 is USSR vs Germany from June 1941, single player against AI.

## Sprints

One at a time. Each ends playable with `npm run dev`; stop and summarize before starting the next.

- [x] **1. Hex map engine**: terrain grid, units, select and move with ranges and terrain costs, end turn. No combat.
- [x] **2. Combat**: attacks, terrain bonuses, the three unit types, losses, retreat, death, win and lose conditions for one battle.
- [x] **3. Tactical AI**: defends terrain, attacks weak units, screens artillery. One battle should be fun twice.
- [x] **4. Strategic layer**: Eastern Front region map, army stacks, production, supply, basic strategic AI for Germany.
- [x] **5. Layer link**: collisions trigger fight or auto-resolve, battle maps come from region terrain and the real armies, results flow back.
- [x] **6. Campaign**: June 1941 setup, victory conditions, balance pass, title screen, save/load, short how-to-play.

Not before all six work: other countries, diplomacy, navies, air power, multiplayer, tech trees, polish beyond basic art.

After the sprints, also done: menu, About page, statistics (off), offline install and hosting setup. Going online is described in [deploy.md](deploy.md).

## Architecture rules

- Plain TypeScript, Vite and Canvas (PixiJS only if canvas gets painful). No backend.
- `src/core/` holds all game rules: pure, deterministic, no DOM, unit-tested with Vitest.
- `src/ai/` holds the tactical and strategic AI: simple scoring, no machine learning.
- `src/render/` draws and handles input.
- `data/` holds all content: units, terrain, scenarios, text. Never hardcode content in logic. A new nation must need only new data.
- Game state is one JSON-serializable object, for save/load, undo and replay. Saves go to localStorage, with JSON export and import.

## Rules for v1

- The player moves all units and ends the turn, then the AI moves.
- **Tactical**: hex map about 20 x 15. Infantry is cheap and strong on defense in forests and cities; tanks are fast and strong on open ground; artillery attacks at 2-3 hexes and is weak if reached. Terrain (plains, forest, hills, city, river) gives defense bonuses and movement costs. Units have HP; damage is attack against defense with terrain modifiers and a small random part. A battle ends when one side holds the objective hexes or is destroyed.
- **Strategic**: a few dozen regions. Cities make production points each turn, spent on units. An army with no path of friendly regions to a friendly city is out of supply and loses strength each turn.
- **Auto-resolve** uses the same combat math in aggregate, so results roughly match played battles.
- **Victory**: Germany takes Moscow, or the USSR takes Berlin.
