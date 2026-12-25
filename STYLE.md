# Style: painted miniatures on a staff map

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
- Only selection and the player's pencil use the yellow `#ffe14d`.

## A piece on the map

From back to front: shadow, round base, model, plate, bars.

- **Base:** the color of the side with a white rim. The more units, the thicker.
- **Plate:** the national flag and a number, which is HP for a unit and the number of units for an army.
- **Strength bar:** green above 60%, yellow above 30%, then red. Its length says the same without color. Below it a thin pale bar shows organization, on the map of the campaign and only from close up.
- **Air wings** of an army are a small plane over its shoulder.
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
