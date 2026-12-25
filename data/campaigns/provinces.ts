import type { ProvinceDef } from '../../src/core/campaign/types';
import type { Edges } from '../../src/render/regionShapes';
import { mapEdges, project } from '../map/projection';
import { provinceFacts, provinceWays } from '../map/provinces';

/** Most of the time goes into loading and landing, so a long way takes less for each kilometer. */
const sailing = (km: number): number => Math.round(km <= 900 ? km : 900 + (km - 900) / 4);

/** Lines of bunkers along a border, with the city behind them, and rocks in the sea. */
const lines: Readonly<Record<string, number>> = {
  metz: 1.8, nancy: 1, reims: 0.3, liege: 0.4, cologne: 0.5, frankfurt: 0.4, stuttgart: 0.5, gibraltar: 1.5, malta: 1, singapore: 0.3,
  viipuri: 0.7, leningrad: 0.3, sevastopol: 0.5, iwojima: 0.8, okinawa: 0.6,
};

/** Land that keeps everybody out: mountain passes with few roads. */
const lands: Readonly<Record<string, number>> = { bern: 1, chungking: 0.8, chengtu: 0.5, sian: 0.5, changsha: 0.4 };

/** Map units between the edge of the map and the closest army. */
const RIM = 40;

/**
 * The provinces of the regions that take part in a campaign, and what is next to them there. Those past the edge of its map are left
 * out, such as the Sahara in a campaign about France: nobody would see the armies in them.
 */
export function provincesFor(nations: Readonly<Record<string, string>>, view: Edges): Readonly<Record<string, ProvinceDef>> {
  const provinces: Record<string, ProvinceDef> = {};
  const [left, top] = project([view.west, view.north]);
  const [right, bottom] = project([view.east, view.south]);
  const played = new Set(Object.keys(provinceFacts).filter((id) => {
    const { region, at: [lon, lat] } = provinceFacts[id]!;
    const [x, y] = project([lon < mapEdges.west ? lon + 360 : lon, lat]);
    return nations[region] !== undefined && (id === region || Math.min(x - left, right - x, y - top, bottom - y) > RIM);
  }));
  // Nor does anybody get to a place that only had a way through those.
  for (const id of played) if (!provinceWays[id]!.some(({ to }) => played.has(to))) played.delete(id);
  for (const id of played) {
    const { region, terrain, points } = provinceFacts[id]!;
    const ways = provinceWays[id]!.filter(({ to }) => played.has(to));
    const idsOf = (is: (way: (typeof ways)[number]) => boolean) => ways.filter(is).map(({ to }) => to);
    const sea = idsOf((way) => way.sea);
    const strait = idsOf((way) => way.strait);
    const rivers = idsOf((way) => way.river);
    const isBorder = ways.some((way) => !way.sea && nations[provinceFacts[way.to]!.region] !== nations[region]);
    const fort = lands[region] ?? (id === region || isBorder ? lines[region] : undefined);
    provinces[id] = {
      region, terrain,
      ...(points > 0 && { points }),
      neighbors: Object.fromEntries(ways.map(({ to, km, sea: water }) => [to, water ? sailing(km) : km])),
      ...(sea.length > 0 && { sea }),
      ...(strait.length > 0 && { strait }),
      ...(rivers.length > 0 && { rivers }),
      ...(fort && { fort }),
    };
  }
  return provinces;
}
