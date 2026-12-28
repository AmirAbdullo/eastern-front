# Style: a war room

The player sits in a war room. On the table lies a staff map with painted miniatures. Around it stand iron cabinets with brass fittings, and messages arrive on paper. This file has three parts: [the room](#part-1-the-room), which is every screen, panel and button, [the cockpit](#part-2-the-cockpit), which is how the screen of the campaign is laid out, and [the table](#part-3-the-table), which is the maps and the models.

# Part 1: the room

## Three materials

| Material | Means | Used for |
| --- | --- | --- |
| **Iron** | the room itself | bars, panels, dialogs, ordinary buttons |
| **Brass** | you can use this, or this matters | the main button, what is picked, frames, icons, small headings |
| **Paper** | somebody is telling you this | orders, questions, dispatches, the manual, the page about the game |

If a new thing fits none of the three, it probably should not be there.

- The textures are made by `node scripts/art/materials.mjs` and lie in `src/art/`. They are only grain. The color comes from CSS and lies under them, so one texture serves for every shade.
- Iron has a light line on its upper edge and a dark one below. Light comes from above, everywhere.
- Large dialogs have the riveted frame `frame.svg`. Paper has the torn edge `sheet.svg`.
- Numbers and gauges are sunk into the iron (`--sunk`). Buttons stand out from it (`--bevel`).
- Corners are square or 2 pixels round. No pills, no floating cards, no blur, no glow.

## Colors

All of them are in `src/styles/tokens.css`. No other file makes up a new gray or gold. Contrast is measured against the lightest place the pair is used on, and must be at least 4.5.

| Words | On | Contrast |
| --- | --- | --- |
| `--text` | iron 900 | 14.1 |
| `--text` | a lit iron button | 8.2 |
| `--text-soft` | iron 900 | 8.1 |
| `--text-soft` | a lit iron plate | 5.2 |
| `--brass-400` | iron 800 | 6.8 |
| `--amber` | a lit iron plate | 4.8 |
| `--green-bright` | a lit iron plate | 6.3 |
| `--red-text` | a lit iron plate | 6.4 |
| `--red-bright` | iron 800 | 5.7 |
| dark words | brass, at its darkest | 5.2 |
| `--ink` | paper | 11.8 |
| `--ink-soft` | paper | 6.1 |
| words of a button that is off | iron 800 | 4.6 |

- Red words on a plate use `--red-text`. `--red-bright` has only 4.0 there.
- **Yellow `--pencil` is only for what is picked on a map and for keyboard focus.** On paper the focus line is ink.
- Color never says something alone. There is an icon, a number or a word as well.
- Four colors stand for ideas: `--democratic`, `--fascist`, `--communist` and `--neutral`. They differ in lightness too, each has a weave of its own, and the word stands next to it. They are for marks and bars, never for text.

## Type

| Font | For | How |
| --- | --- | --- |
| League Gothic | the name of the game, titles, big numbers, orders like "Advance" | capitals, 0.03 to 0.05em apart, weight 400 only |
| Sofia Sans Condensed | everything else | 500 for text, 600 to 700 for names and buttons, figures of equal width |
| Libre Caslon Text | what is written on paper | text on paper, and italics on the title |

- Sizes: `--size-title` 2.25, `--size-head` 1.75, `--size-sub` 1.31, `--size-text` 1.06, `--size-small` 0.94, `--size-label` 0.81 rem. Labels are bold brass capitals, never sentences.
- One rem is 16 pixels at 1440 x 900 and grows to 22 on very large screens. Use rem for everything that should grow along, and pixels only for lines.

## Space

- Steps of about 0.3 rem between things that belong together, 0.6 between groups, 0.9 to 1.4 at the edge of a panel. This is a strategy game: dense, but lined up.
- The side panel is 21 rem wide. On a window up to 900 pixels wide that stands upright it lies under the map, always equally high, so that the map never moves away under the pointer, and scrolls as a whole. Browser zoom makes such windows on a PC, too. Low windows keep the panel at the side and let all of it scroll (`low.css`).
- What can be pressed is at least `--press` high: 2.25 rem with a mouse, 2.75 rem (44 pixels) for fingers and on narrow screens.
- A panel keeps its height when its content changes, so that lists do not jump under the mouse.

## Parts

| Part | Class | States |
| --- | --- | --- |
| Button | `button` | lighter with a brass edge under the mouse; one pixel down and darker when pressed; flat and gray when off; brass rim when picked |
| The one that matters | `.main-button` | brass. **One for each screen or question** |
| Cannot be undone | `.grave-button` | red. The safe answer next to it is the brass one |
| Switch | `.toggle` with `.state` | a lever: iron at the left, brass at the right, and the word On or Off |
| One of a few | `.picks` with `.pick` around real radio buttons | iron plates in a row, the picked one with a brass rim |
| Slider | `input[type=range]` | brass knob in a slot |
| Country | `.side`, `.nation-plate` | flag, name, and a line in the color it has on the map |
| Calendar | `.window` | numbers seen through brass windows |
| Gauge | `.gauge`, `.bar` | `--share` from 0 to 1; green, amber or red by `good`, `fair`, `poor` |
| Fact | `.fact` | icon, number, name |
| List row | `.unit` | icon, name, status, and a line along the foot only if something is worn |
| Dialog of iron | `.board` | head with icon and title, body, close button at the right |
| Question on paper | `.question` | small heading, question, text, answers |
| Note on paper | `.note-paper` | |

A button that is off but should still explain itself has `aria-disabled`, not `disabled`, so that it keeps the focus and its explanation.

## Icons

- All are in `src/render/icons.ts`, drawn for this game on a grid of 24 with a line of 1.75, square corners, and a light tint for the mass. They take the color of the words next to them.
- In the page write `data-icon="name"`, in a script `icon('name')`. A test fails if one is missing.
- 1.25 rem next to text, 1.5 to 1.75 in titles. An icon alone needs a `data-label` and an explanation.
- No emoji, no icon fonts.

## Explanations (tooltips)

- One system: `src/render/tooltip.ts`. In the page `data-tip="id"`, in a script `setTip(node, content, id)`. The words are `tooltip.id` (title), `tooltip.id.text` and `tooltip.id.key` (the key on the keyboard).
- They come after a short rest of the mouse, at once when moving on to the next one, with keyboard focus, and when a finger holds.
- They never cover what they explain, and never hold something that can be pressed.
- Say what it does or what the number means. If the button already says it all, leave the explanation out.
- What stands on the map is explained by the same card, next to the mouse.

## News (toasts)

- `src/render/toasts.ts`, at the top right of the map. Icon in a colored field: green for good news, red for bad, brass for politics.
- Three at most, two in a very narrow window, for 5.5 seconds. They wait while the mouse or the focus is on them. [The rest waits its turn](#news-waits-its-turn).
- A click goes to the place. The cross puts one away. All of them stay in the list of dispatches.
- Only what the player would want to know. Everything else goes only into the list.

## Motion

- 150 ms for small things, 220 ms for panels and dialogs. Quick at first, then slower. A fade and a few pixels, never a bounce.
- Leaving is faster than coming, and nothing waits for it: the next screen is there and takes clicks while the old one fades.
- Screens and dialogs move with CSS alone, in `src/styles/motion.css`.
- With reduced motion switched on, nothing moves. The settings can say it another way than the computer, so styles look at `[data-motion]` and never at `prefers-reduced-motion`.

## Words

- Short, plain and friendly. "Pick a focus", not "No national focus has been selected".
- Buttons say what happens: "Declare war", not "OK". No full stop on buttons.
- Every word is in `data/textEnglish.json`. Tests check that none is missing.

## Do and don't

| Do | Don't |
| --- | --- |
| put a number next to its icon, sunk into the iron | put every number in a card of its own |
| use brass once and mean it | make everything gold |
| use a line with a small heading to separate | use empty space the size of a panel |
| check 1280, 1920 and 2560 pixels, and a browser zoom of 200% | check only your own screen |

# Part 2: the cockpit

The screen of the campaign is one desk. The map lies in the middle, sunk into the iron, and everything the player has to know stands around it. Nothing floats over the map except what is about the map.

| Place | Class | What is there |
| --- | --- | --- |
| First row at the top | `.topbar` | country, calendar, clock, focus, alarm lamps, the in-tray |
| Second row, the ledger | `.ledger` | what the country has: factories, stores, men, resources, supply, politics, trade |
| Right | `aside` | the dossier of what is picked, and the dispatches |
| Bottom, the deck | `.deck` | small map with the map modes, then a card for each army |
| Upper left of the map | `.tray` | slips of paper: choices that wait for the player |
| Upper right of the map | `.toasts` | news, one after the other |

## No gauge without a fact

A number, a lamp or a mark is only there if the rules know it. **Nothing is made up to fill a place.** This is what stands for what:

| On the desk | In the rules |
| --- | --- |
| Factories by type | the lines they work on: guns, artillery, tanks, planes, building |
| Stores | equipment in the pool, and what is made, worn out and sent in a month |
| Manpower | units in the field and in training, against the most the country can raise. In peace that is less |
| Fuel, steel, rubber | the flow: what comes in against what the factories need. **Nothing is stored** |
| Supply | the share of the units with a chain of provinces back to a home city |
| Politics | national focuses: done, days left, and how many could start now. **There are no points to spend** |
| Trade | resources from outside the map, and equipment that others send |
| Veterans | how well the troops of this country fight on this day, in five steps. **It belongs to the country, not to the unit** |
| Brigades | the units in a counter |
| Convoys | sea lanes that troops cross now, or that supply for units overseas has to take |
| Ships at sea | whose ports lie around a sea. **There are no fleets to command**, so there are no fleet cards: troops at sea have a card of their own |
| Air bases | where air wings stand, and how many |

## Ledger

- One group is one button, sunk into the iron, with an engraved line between two of them. The numbers in it have their icons and no names: the explanation has the names and the whole sum.
- Amber means short. The number and a warning in the explanation say it too.
- On narrow windows the stores go first, then trade and politics. The production board has all of it.

## Alarm lamps

- A small square lamp each, always in the same place. **Dark and engraved when all is well, so that a light means something.** Amber: look at this soon. Red: units are being lost.
- Every lamp has an icon and, when lit, a number. The explanation names the places.
- A click goes to the first place, the next click to the next one. A dark lamp does nothing, and says that all is well.
- A lamp that goes on makes one short sound, and no more until it has been dark.

## In-tray

- One slip for each choice that is open now: no focus, a faction that would take the country in, a battle the player can lead, an army whose plan is drawn and waits, factories without work, units without an army.
- A slip has an icon, a title, one line, one button that does it and a cross for "not now". Put away, it comes back only when something about it has changed.
- Three lie open, the rest is a number at the foot of the stack. The button in the bar shows how many there are and folds the tray.

## News waits its turn

- Three slips at a time. The others wait below as "4 more" and come up as room gets free; while many wait, each stays for a shorter time.
- War, a lost capital and other red news goes to the front of the queue. More than twelve never wait: the oldest go to the dispatches only.

## Deck and army cards

- A card is an iron plate with a strip in the color of its army on top, a portrait in a brass frame, name and officer, what the army is made of, and the two bars for strength and organization.
- **Portraits are painted by code** from cap, uniform and face, in the light of a desk lamp, one half in shadow. They are nobody: no real officer, no medals that mean something, no emblem on the cap. The names are common family names of the country.
- With nothing picked, all armies lie side by side. With several picked, their cards lie on each other like cards in a hand, and the one under the mouse comes forward. Shift and a click adds an army or a counter.
- Buttons on the card: **Reorganize** (takes in free units nearby, and hands over those that stand at another army's front), **Split** (cuts the army and its front in two, and both keep the plan), and **Merge** when several are picked.

## Map modes

| Mode | Shows |
| --- | --- |
| Political | who holds what |
| Terrain | the kind of ground, with the colors of the countries nearly gone |
| Supply | where supply gets to and where not, from the player's side |
| Air | what the wings of each side can reach, and where both can |
| Naval | ports, sea lanes and whose they are; the land steps back |

- `V` goes on to the next, `Shift` and `V` back. The small map and the large one always show the same.
- Every mode has a legend with words. A mode changes colors only: armies, fronts and orders stay readable.

## Marks on the map

- **Victory star:** brass, on the town, in three sizes for its points. **Port:** an anchor. **Air base:** a plane on a round plate, with the number of wings. **Fortress:** one to three square pips. All in ink and brass, all smaller than a counter, and gone when the map is so far away that they would be noise. A fortress that helps nobody, because an enemy of its country holds it, is a dim shadow of itself.
- **Whose sea it is:** a ship on a small plate near the name of the sea, with the flag of whoever has the most ports around it. When an enemy has ports there too, its flag is beside it and the rim is red. The rules have no fleets, so the plate never counts any.
- **Room:** marks come last. They keep clear of counters, names and each other, and one that finds no room waits until the map is closer. A map mode brings its own marks out from farther away and leaves out what has nothing to do with it.
- **Convoys** are dashes that move along the lane, in the color of their side. They stand still with reduced motion.
- **Counter:** enamel plate with flag, sign of the kind there is most of, number of brigades, veteran pips, strength and organization. Close up all of it, farther away less of it: first the pips go, then the sign of the kind, which cannot be read when it is small, then the organization.
- **Banner of an army:** when the map is far enough away, the counters of an army gather under one standard with its number, its size and its color. It stands where most of them are. A picked army has a rim in pencil yellow, and units that are picked one by one stay on the map as counters.

## The edge

The map lies lower than the desk. A shadow falls on it from the bar at the top and more weakly from the sides, and it never takes a click.

# Part 3: the table

Everything on the maps should look like it stands on one table: a printed staff map, and on it small painted models that somebody moves by hand. When in doubt, ask what a good miniature painter would do. This file says how to keep new pictures in line with the old ones.

![Every model, by country](docs/graphics/models.jpg)

## How it is made

- Models are built in code from simple solids in `src/render/models/`: `tanks.ts`, `troops.ts`, `planes.ts`, `ships.ts`. No files, no library, nothing to license.
- `bake.ts` turns a model into a flat picture, for 16 directions and in steps of size. The map then only copies pictures, which is what keeps it fast.
- Which country has what, and in which paint, is in `data/equipment.ts`. **A new country needs one line there.** Names of equipment are in `data/textEnglish.json` as `equipment.…`.

## Camera and light

- The camera looks down at 32° above the horizon, with no perspective.
- The sun is at the upper left. Every model has one soft shadow, to the lower right.
- An outline in ink, `#181a14`, goes around the model and along its hard edges. It gets thinner as the model gets smaller, from 1.8 pixels to half a pixel.
- Units with nowhere to go look to the right and a little toward the viewer (22°). Otherwise they face where they march, or whom they shoot at.

## Proportions

The shape has to be recognized at 40 pixels, so true scale comes second.

| What | Size, compared to life |
| --- | --- |
| Tanks | 1 |
| Men | 1.7, with larger heads and helmets |
| Guns | 1.5, with a crew of three |
| Planes | 0.7, above their own shadow |
| Ships | tiny: a freighter and a warship side by side |

- Exaggerate what makes a design itself: the sloped hull and forward turret of the T-34, the boxy hull and side skirts of the Panzer IV, the bent wings of the Ju 87, the ring on the turret of the Chi-Ha.
- **Small sizes** have models of their own: fewer and larger men in lighter paint, larger guns.

## Color

- Paint is muted and a little lighter than in reality. Two or three tones for each model, and patches where the country used them.
- **A model must stand out from the base of its own side.** That is why German uniforms are lighter than field gray was.
- The paint shows the country and its equipment. The **base** and the **plate** show the side, in the color from `data/look.ts`. White text on them passes AA.
- Only selection, the player's pencil and keyboard focus use the yellow `#ffe14d`.

## A piece on the map

In a **battle**, from back to front: shadow, round base, model, plate, bars.

- **Base:** the color of the side with a white rim. The more units, the thicker.
- **Plate:** the national flag and a number, which is HP for a unit and the number of units for an army.

On the map of the **campaign**, the land matters more, so an army hides as little of it as it can.

- **Models** stand on the land itself, their feet exactly where the army is, with a soft shadow to the lower right. They are painted as large as they show, so they are sharp at every zoom.
- **Pane:** under them lies the color of the side, a quarter opaque, with a bright rim. Up close it goes away, and the land carries the models.
- **Sign:** a small enamel plate in front of them, with flag, kind, number, pips and bars. It is above all models, also those of others, and 15% smaller up close.
- **Formations:** up close an army is 1, 3, 5, 7 or 9 models for 1, 2-4, 5-9, 10-16 and more units, of the kinds that it has. Tanks stand in front, guns behind.
- **Picked:** a yellow ring around all of its models, and a yellow rim on its sign.
- **Crowded:** counters make room for each other, by .6 of their width at most, and the small ones more than the large ones. They glide there in 140 ms, or are there at once with reduced motion.

For both:

- **Strength bar:** green above 60%, yellow above 30%, then red. Its length says the same without color. Below it a thin pale bar shows organization, on the map of the campaign and only from close up.
- **Air wings** of an army are the plate of an air base over its shoulder, and up close a small plane beside it.
- **Done for this turn:** a gray wash over model and base, never see-through.
- **From far away:** the largest armies as a small model with only the bar, all others as dots. From very far, only dots.

## Battle

- Moving takes 0.19 seconds for each hex, with a little dust. Turning takes 0.14.
- Fire is a short flash at the muzzle and a kick back. Tanks fire once, infantry in bursts.
- Shells of artillery fly in an arc with a trail, and a shadow on the ground below.
- A hit shakes the target and floats the lost HP above it. Below 40% strength, vehicles and guns smoke.
- **Wrecks** are the same model, burnt and tilted. They stay on their hex until the battle is over. What is left of infantry is a helmet, a rifle and some sandbags. **Never show bodies or blood.**
- With reduced motion switched on, everything goes to its result at once.

## In panels

Equipment stands on a light patch of ground, in the same light and from the same side as on the map. The name is always next to it as text.

## Never

- No swastikas or other Nazi symbols, no runes, no emblems of units or parties. This holds for the national flags too, at every size: [docs/flags.md](docs/flags.md) says what is shown instead.
- No text or numbers on models.
- No photos, no pictures from elsewhere.
- No buttons that look as the browser made them.
