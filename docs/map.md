# The map

The map is made from open geodata by a script. Nobody drew a coast or a border by hand.

```
node scripts/map/fetch.mjs   # downloads the sources to .map-sources/ (not in the repository)
node scripts/map/build.mjs   # writes data/map/regions.ts, provinces.json, drawing.json and battles.json, in about a minute
```

The four files are in the repository, so you only need this to change the map.

## Sources

| What | From | License |
| --- | --- | --- |
| Coasts, islands, lakes, rivers, cities | [Natural Earth](https://www.naturalearthdata.com), 1:10 million | Public domain |
| Heights | [ETOPO1](https://www.ncei.noaa.gov/products/etopo-global-relief-model) by NOAA | Free to use and redistribute. Not intended for legal use |
| Forest, desert, marsh | MODIS land cover (MCD12Q1) of 2003, through [NASA GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api) | Free and open NASA data |
| Borders of 1936, 1939 and 1941 | [OpenHistoricalMap](https://www.openhistoricalmap.org) and its contributors | CC0, except for the lines below |

Some lines in OpenHistoricalMap have a license of their own, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The game uses them simplified:

- Spain: Centro Nacional de Información Geográfica (CNIG), [Líneas límite](https://centrodedescargas.cnig.es/CentroDescargas/catalogo.do?Serie=LILIM)
- Slovenia: Geodetska uprava Republike Slovenije (GURS), [public geodetic data](https://ipi.eprostor.gov.si/jgp/data)
- Norway: Kartverket, administrative units
- 31 lines without a named author, tagged CC BY 4.0 in OpenHistoricalMap

Not used, because their licenses do not fit: CShapes 2.0 (no commercial use), historical-basemaps (GPL) and Euratlas (paid).

## States and provinces

The map has two levels. **States** (called `region` in the code) have a city, factories, resources and an owner. **Provinces** are the small pieces a state is made of: armies stand on them, march from one to the next, and fight over them. There are 345 states and 2560 provinces. The province with the city of a state has the same id as the state (`berlin`), the others are numbered (`berlin-1`).

## From data to provinces

1. **Projection** (`data/map/projection.ts`): Miller, cut in the Pacific. North is up everywhere, which suits a map you scroll around on, and Europe is not blown up as much as with Mercator.
2. **Ground** (`ground.mjs`): the world as cells of 0.05 degrees. Each knows its height, what grows there, and whose land it was on 1 January 1936, 1 September 1939 and 22 June 1941.
3. **Regions** (`grow.mjs`): `places.ts` lists the 345 regions, each with its city. A region grows from there until it meets the next one. Borders between countries are walls. Rivers and slopes take longer to cross, so that is where regions meet.
4. **Provinces** (`provinces.mjs`): each state is cut into pieces of about the same size, smaller in Europe and larger where hardly anybody fought. They grow from the city and from spots spread evenly around it, and meet at rivers, ridges and coasts, because those take long to cross. Where the war was fought, very wide rivers such as the Volga, the Danube, the Yangtze and the Dnieper below Kiev are an edge of provinces. A bank is a province of its own from 2000 km² on. A smaller one goes with the land across the river, as its state has nothing else beside it: at Munich, at Tsaochow and in the delta of the Danube. The rivers in the source end a little before the sea, so at the mouths of the Mekong and the Yellow River both banks hang together: the province of Can Tho lies on both sides of the Mekong. A city on such a river has the bank that its coordinates are on, and `ownBanks` in `places.ts` names the few where the river in the source runs on the wrong side of the city. Land that others cut off from the rest of its state, such as Suwalki or Port Arthur, is a province of its own. Small islands go with the closest coast, unless a group of them is large enough for a province, such as Osel and Dago. Nine towns always have a province of their own, because players look for their battles (`ownProvinces` in `places.ts`): Kalinin, Grozny, Dunkirk, Antwerp, Monte Cassino, El Alamein, Bir Hakeim, Nagasaki and Guam. They come on top of the others and only take land from those around them. No border is drawn by hand.
5. **Facts**: `regions.ts` has the city of each state and its owners on the three days. `provinces.json` has for each province its state, terrain, victory points (where a town is) and name, and the links between provinces, with the distance, rivers, straits and sea lanes (`links.mjs`, and `data/map/lanes.ts` for the lanes). Land links only join the mainland of two provinces, never an island of one. A part of a state that has neighbors on land gets no long strait to the rest of it, but a sea lane that needs ships, such as from Korea to Port Arthur. So does one over an ocean, such as from Wake to Guam. A link goes over a river if half of the border is on a big one or three quarters of it are right beside one, or one that armies are known to have stood at, such as the Bug and the Prut (`notable` in `ground.mjs`).
6. **Names** (`names.mjs`): the largest town in a province, as it was called then (`thenCalled.ts`). A town on a wide river counts for the province on its own bank. Of two with the same name, the bigger one has it. Towns that were built after the war give no name and no points, nor does Giza, which is a part of Cairo here (`notThen` in the same file). A province without a town is named by where it is, such as “Berlin North”.
7. **Drawing** (`shapes.mjs`): coasts, borders and rivers as simplified lines that neighbors share, so there are no gaps.
8. **Battle maps** (`battles.mjs`): for each province and each side an attack can come from, 19 by 13 hexes around its town, with the rivers, woods, hills and coast that are there. A hex is 3 to 10 km wide, by the size of the province, and less on small islands. If the attack comes over a river or the sea, the map moves until that water lies in front of the town, or shows more ground, up to 10 km to a hex. About 3 in 100 river attacks still have a dry map, because the town is too far away.

`data/campaigns/borders.test.ts` compares who owns what in each campaign with the borders of that day, and lists every exception with its reason.

## Where the script departs from the sources

- **Tiny islands** such as Malta, Midway and Wake are drawn larger, or nobody could tap them.
- **Gibraltar** is a circle around the Rock.
- **Qinghai** belongs to China. The source gives it to Tibet, though a Chinese provincial government ruled it.
- **Reservoirs** on the Dnieper and the Volga are drawn as rivers, since the dams came after the war.
- **Occupied countries** of 1941 keep their borders, and the campaigns say who holds them.
- **Memel** is part of the Kaunas region, so it stays with Lithuania in 1939.
- **Known rivers** such as the Oka, the Donets and the Pripet show earlier than their size in the source would allow.
- The land cover is from 2003. Forests and deserts are about where they were, but not exactly.

## The pictures of the map

The WebGL map is drawn from pictures of the world that `node scripts/map/paint/world.mjs` makes from the same sources, in about two minutes, or only some of them with their names behind it. Run `fetch.mjs` first. They are grey: each pixel is a number, and [graphics-plan.md](graphics-plan.md) (2.1) says how to read it back. `scripts/map/paint/encode.ts` has the formulas, and `pictures.test.ts` beside it checks the finished files.

| Picture in `src/art/map/` | Pixels | What it holds |
| --- | --- | --- |
| `slopes-x-0`, `slopes-x-1`, `slopes-y-0`, `slopes-y-1` | 8192 wide, in two halves | How steeply the land rises to the right and down the map, from ETOPO1 |
| `coast-0`, `coast-1` | 8192 wide, in two halves | How far the coast is, from the very lines that the game draws (`drawing.json` after `soften`) |
| `heights` | 4096 wide | Heights of the land. Lakes lie at the height of their banks |
| `depth` | 2048 wide | Depth of the water. It goes on below the land, so that no pale rim shows at the coast. Lakes have no depth in the source and count as 15 m. Saved without loss, because WebP draws square blocks into shallow seas, and the loader rounds off the steps between two greys |
| `biomes-0` to `biomes-3` | 4096 wide, two planes in each | How much of what grows there: conifer, broadleaf, fields, steppe, scrub, sand, tundra, marsh. Together they are about 1 |
| `climate` | 512 wide, four planes | Mean and swing of the warmth over the year, how easily the ground turns to mud, and how little snow falls |
| `inset-x-0` to `inset-x-3`, `inset-y-0` to `inset-y-3` | 6568 by 5160, in four strips | What finer slopes of Europe add to those of the world. They have a script of their own, see below |

The source of the heights only has every third minute of ETOPO1, about 5 km. The surface through it is rounded a little, because valleys would look like stairs otherwise. So single slopes are gentler than in nature.

Without the inset, all of them together may take 7 MB, and the script says at its end how much they do.

### Ridges and valleys in Europe

At the largest zoom, the heights of the source are 11 pixels apart, so mountains would look soft. `node scripts/map/paint/inset.mjs` lets water run over Europe until the mountains have ridges and valleys that are four times as fine as the slopes of the world. It takes seven to ten minutes, and the result is the same every time. Its area is in `data/map/inset.ts`: from 11° west to 62° east and from 34° to 71° north.

- **How:** every spot sends its rain to a lower one beside it, and where much water comes together, it cuts deeper (`erosion.ts`). Which of the lower ones is up to chance, or the valleys would only run in the eight directions of the pixels. Large valleys are found first, with half as many pixels. The rivers of the map are pressed in before, so they run in valleys.
- **What is real:** the mountains are, and how high they are. After each round, the land goes back to its real height, as seen from about 8 pixels away. The small valleys between are made up. They look right, but nobody can find their own valley there.
- **What the pictures hold:** only what is new, as a slope that comes on top of the one of the world. So plains and the sea are empty, nothing changes the light of a whole mountainside, and toward its rim the inset fades out. In the south it does so over 150 map units, because the rim runs through mountains there.
- **When it comes:** only with the settings High and Ultra, and only once the camera of a campaign is close to Europe. It may take 7 MB, and the script says how much it does.

### What grows where

`scripts/map/paint/biomes.mjs` makes the eight kinds of ground from the 17 classes of the land cover, the climate and the heights. Four things differ from the satellite of 2003, because the map shows the war:

- **Marshes** that were drained later are back: on the Pripet, on the Volkhov and in the delta of the Danube. The list is `marshes`.
- **The steppe** beyond the Volga and in Kazakhstan was plowed from 1954 on. East of the line `edgeOfSteppe` its fields are steppe again.
- **Woods** are conifers in the north and high up, and broadleaf in the south, where the source only says "mixed".
- **The Sahel** has no edge in nature, but the source goes from sand to grass within a degree, nearly along a line. So `mixSahel` looks at how much of the wider land is sand, lets the edge come and go by up to 250 km, and mixes sand, thorn scrub and grass in patches over hundreds of kilometers. Where exactly a patch lies is made up.

### Warmth, snow and mud

`data/map/climate.ts` knows them for any place, height and day, and has the same formulas for shaders. The warmth of a year is a curve from its mean and its swing, which follow from the latitude, the distance to the sea, and a few corrections for places that are warmer or colder than that, such as the Gulf Stream, the harbors up to Murmansk, the plain of the lower Danube, and the north of Japan, where the wind from Siberia brings long winters. `climate.test.ts` holds it to the days when snow and mud came in the east. How far inland a place is comes from `node scripts/map/climate.mjs`, which writes one line of `climate.ts`. Run it before `world.mjs` when coasts change.

### The land close up

Woods, fields, dunes and the rest up close are not photographs. `src/render/gl/detail.ts` works them out from formulas and chance on the player's computer, in a few seconds and away from the page, once the camera of a campaign is close enough. There are eleven pictures of 1024 pixels that repeat every 160 map units: the eight kinds of ground, then rock, snow and town. Each pixel has the direction that the ground faces, how light it is, and how high it is. There is no light in them, because the sun of the map moves.

The height also says what is there. In `fields`, plowed earth is below .2, meadows are around .4, ripe grain is from .6 and hedges are from .85. In `marsh`, open water is below .12. In `town`, streets are 0 and roofs are from .6. The comments above the functions have the rest.

`detailGlsl` in the same file is how shaders read them. It takes the picture from another corner every so often, so that nobody sees it repeat. The same file makes one picture with noise, clouds and waves.

To look at them, run `node scripts/map/paint/detail.mjs <outdir>`, with names behind it for only some of them. For each it draws three sheets: as large as at the largest zoom, as at a province, and repeated eight times each way. `detail.test.ts` checks that there is no seam, and that they change neither the color nor the light of the land on average.

### Which way rivers flow

The source draws one river in five from its mouth up. `node scripts/map/flows.mjs` finds out which, and writes a digit for each river into `data/map/flows.ts`. It follows the rivers from the sea up through everything that joins them, and only asks the heights where that does not tell. Run it again whenever `drawing.json` changes, because the digits are in the order of its rivers. `flows.test.ts` sends a boat down eleven great rivers. Small arms and rivers that the source draws in several loose pieces can still be wrong.

## Rails and towns

`node scripts/map/rails.mjs` writes `data/map/rails.json` and `places.json` in about 40 seconds. Run `fetch.mjs` first, and run this again whenever `drawing.json` changes, or lines could end up in the water. The rules never read either file, and the start screen loads neither (`loadScenery` in `data/map/scenery.ts`).

- **Which railways there were** is written by hand in `scripts/map/railways.ts`, as rows of stations: "Moscow - Tver - ...". It is the net of about 1943 from general knowledge, not from a map or a data set, so small lines are missing and some years may be off. Lines that came later are left out, and `withoutRails` lists places that no line may come near.
- **Where they run** the script works out: around mountains, over few rivers, along lines that are there already. It is a likely way, not the surveyed one. Junctions closer than 8 map units become one. Only `bridges` may cross water. Train ferries are not drawn.
- **Main lines** are on the shortest way between many cities of states, or in the list `trunks`.
- **Towns** are those of Natural Earth with 20,000 people or more today, without those built after the war (`notThen`), and some smaller ones: cities of states, places of famous battles, and where a line ends. Each is turned along its railway or river.

To look at the result, add `--draw <folder>`, and `--area 22,46,46,61,2400` for one piece of the map (west, south, east, north, pixels across). The script also says where a line makes a hook or ends right before another one. Most of those are as they should be, but a missing bridge or station shows up there. `scripts/map/rails.test.ts` checks the finished files.

## Seas

`data/map/seas.ts` says where the names of the seas are.
