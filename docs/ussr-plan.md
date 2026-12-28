# USSR rollout: plan

The Soviet Union gets what Germany got in December 2026, out of the same systems. Where those lacked something, the rule reads data, so that the next country needs only a file.

**Tone.** As in [germany-plan.md](germany-plan.md): factual and sober, no insignia, no praise. The terror of the regime, its orders against its own soldiers and its occupations are named in the notes on what really happened. None of that is a way to win.

## 1. Decisions

`data/decisions/ussr.ts`, 25 of them. What Germany offers in 1939 now needs an answer from Moscow, so a treaty takes two.

| Path of the computer | Open from | What it is |
|---|---|---|
| `history` | every start | As it was |
| `early` | 1936 | Early mobilization: plants in the east from 1938, a treaty only to win time, an army that is awake in June 1941 |
| `west` | 1936 | West first: no treaty, an agreement with London and Paris, and war in the west while Germany is in France |
| `alert` | 1936, 1939 | The same army awake in 1941, for a start after the course has been set |
| `depth` | every start until 1941 | The long defense: give ground, save the armies, move everything, strike late |

## 2. Focus tree

About 60 in five parts: as in history, early mobilization, west first, economy, army. The spine of history is the move of industry and the winter counteroffensives.

## 3. How a country fights and talks

`data/doctrines.ts`, by the name of the focus tree, so any country can have one.

- **Deep reserves.** More units wait behind the lines of a hex battle. On the campaign map, those who wait behind the line of a battle rest a little.
- **Scorched earth.** A province of their own that is lost to an enemy is burned for some weeks: whoever stands there hardly recovers, and marches more slowly. It also hurts those who come back.
- **Views.** Reasons of its own for or against a deal, with conditions. Soviet pockets hold out longer, and Moscow does not exchange prisoners, unless its government has decided otherwise.
- **Requests.** Moscow can ask those who fight the same enemy for supplies and for a second front. They weigh it by reasons that both see. Supplies come out of their stores. Whoever promises a front lands better for a while, and is trusted more or less afterwards.
- **On the alert.** An army that has been warned is not caught off guard.

## 4. Balance

As before: the winners of history win 60 to 75% of the games that the computer plays alone, on every start.

## 5. Desktop

Every build gets a folder of its own, the zip first and the installer after it, so nothing that worked is ever overwritten.
