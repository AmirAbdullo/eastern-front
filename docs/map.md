# The map

The map is made from open geodata by a script. Nobody drew a coast or a border by hand.

```
node scripts/map/fetch.mjs   # downloads the sources to .map-sources/ (not in the repository)
node scripts/map/build.mjs   # writes data/map/regions.ts, drawing.json and battles.json, in about 40 seconds
```

The three files are in the repository, so you only need this to change the map.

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

## From data to regions

1. **Projection** (`data/map/projection.ts`): Miller, cut in the Pacific. North is up everywhere, which suits a map you scroll around on, and Europe is not blown up as much as with Mercator.
2. **Ground** (`ground.mjs`): the world as cells of 0.05 degrees. Each knows its height, what grows there, and whose land it was on 1 January 1936, 1 September 1939 and 22 June 1941.
3. **Regions** (`grow.mjs`): `places.ts` lists the 345 regions, each with its city. A region grows from there until it meets the next one. Borders between countries are walls. Rivers and slopes take longer to cross, so that is where regions meet.
4. **Facts** (`regions.ts`): owners on the three days, terrain from the most common ground, neighbors with the distance between their cities.
5. **Drawing** (`shapes.mjs`): coasts, borders and rivers as simplified lines that neighbors share, so there are no gaps.
6. **Battle maps** (`battles.mjs`): for each region and each side an attack can come from, 19 by 13 hexes of about 10 km around the city, with the rivers, woods, hills and coast that are there.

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

## The painted map

`node scripts/map/paint.mjs` makes the pictures that the WebGL map is painted with, from the same sources, in about 80 seconds. Run `fetch.mjs` first.

| Picture in `src/art/map/` | Pixels | What it holds |
| --- | --- | --- |
| `land.webp`, `land-small.webp` | 8192, 4096 wide | Land by what grows there (MODIS), lit by its heights (ETOPO1). Phones get the small one. |
| `sea.webp` | 2048 wide | The sea by its depth |
| `cover.webp` | 2048 wide | Woods in red, steep ground in green, sand in blue, for details close up |
| `coast.webp` | 4096 wide | How far the coast is, for shallows and surf |

`data/map/seas.ts` says where the names of the seas are.
