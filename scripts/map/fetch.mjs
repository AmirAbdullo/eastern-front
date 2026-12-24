// Downloads what the map is made from into .map-sources/ (about 100 MB, not in git): node scripts/map/fetch.mjs
// What is there already stays. Licenses are in docs/map.md.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { DATES } from './dates.mjs';

const DIR = '.map-sources';
mkdirSync(DIR, { recursive: true });

async function get(url, options = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(180_000), ...options, headers: { 'user-agent': 'map-pipeline', ...options.headers } });
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      throw new Error(`${response.status} for ${url.slice(0, 120)}`);
    } catch (error) {
      if (attempt === 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 5000));
    }
  }
}

async function keep(file, make) {
  const path = `${DIR}/${file}`;
  if (existsSync(path)) return;
  writeFileSync(path, await make());
  console.log(file);
}

/* ---------- Natural Earth: public domain ---------- */

const naturalEarth = [
  'land', 'minor_islands', 'lakes', 'lakes_europe', 'rivers_lake_centerlines', 'rivers_europe', 'populated_places_simple',
].map((name) => keep(`ne_10m_${name}.json`, () =>
  get(`https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_${name}.geojson`)));

/* ---------- ETOPO1 relief by NOAA: free to use. Every third minute, from 60° south to 80° north ---------- */

const relief = keep('etopo1.nc', () =>
  get('https://coastwatch.pfeg.noaa.gov/erddap/griddap/etopo180.nc?altitude%5B(-60):3:(80)%5D%5B(-180):3:(180)%5D'));

/* ---------- MODIS land cover (MCD12Q1, IGBP classes) by NASA: free to use. As colors, in eight pictures ---------- */

const cover = [-180, -90, 0, 90].flatMap((west) => [-90, 0].map((south) => keep(`lc_${west}_${south}.png`, () =>
  get('https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&STYLES=&FORMAT=image/png' +
    '&LAYERS=MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual&SRS=EPSG:4326&TIME=2003-01-01&WIDTH=1800&HEIGHT=1800' +
    `&BBOX=${west},${south},${west + 90},${south + 90}`))));

/* ---------- OpenHistoricalMap: CC0, and some lines CC BY. Every country on one of the days ---------- */

const ask = async (query) => JSON.parse(await get('https://overpass-api.openhistoricalmap.org/api/interpreter', {
  method: 'POST',
  body: `data=${encodeURIComponent(`[out:json][timeout:170];${query}`)}`,
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
})).elements;

/** '1937' is all of that year, and '1941-03' all of that month. */
const whole = (date, end) => (date.length === 4 ? `${date}-${end ? '12-31' : '01-01'}` : date.length === 7 ? `${date}-${end ? '28' : '01'}` : date);

const borders = keep('borders.json', async () => {
  const known = await ask('relation["boundary"="administrative"]["admin_level"="2"]["start_date"]' +
    '(if: t["start_date"] < "1941-06-23" && (!is_tag("end_date") || t["end_date"] > "1936-01-01"));out tags;');
  const dated = known.map(({ id, tags }) => {
    const [from, to] = [whole(tags.start_date), tags.end_date ? whole(tags.end_date, true) : '9999'];
    return { id, name: tags['name:en'] ?? tags.name, days: DATES.filter((day) => from <= day && day < to) };
  }).filter(({ days }) => days.length > 0);
  const lines = {};
  const members = {};
  const groups = Array.from({ length: Math.ceil(dated.length / 12) }, (_, i) => dated.slice(i * 12, i * 12 + 12));
  const work = async () => {
    for (let group; (group = groups.shift());) {
      for (const element of await ask(`relation(id:${group.map(({ id }) => id).join()});out body;way(r);out geom qt;`)) {
        if (element.type === 'relation') members[element.id] = element.members.filter(({ type }) => type === 'way').map(({ ref }) => ref);
        else lines[element.id] ??= {
          line: element.geometry.map(({ lon, lat }) => [Number(lon.toFixed(4)), Number(lat.toFixed(4))]),
          ...(element.tags?.license && { license: element.tags.license, source: element.tags.source }),
        };
      }
    }
  };
  await Promise.all([work(), work()]);
  return JSON.stringify({ countries: dated.map((country) => ({ ...country, lines: members[country.id] })), lines });
});

await Promise.all([...naturalEarth, relief, ...cover, borders]);
