import { campaigns, tutorial } from '../../data/campaigns';
import { buildShapes, type WorldShapes } from '../render/regionShapes';

const known = new Map<string, WorldShapes>();

/** The map of a campaign, drawn up when it is first needed. */
export function shapesOf(id: string): WorldShapes {
  let shapes = known.get(id);
  if (!shapes) {
    const { scenario, view } = [...campaigns, tutorial].find((choice) => choice.scenario.id === id)!;
    known.set(id, (shapes = buildShapes(view, (region) => region in scenario.regions)));
  }
  return shapes;
}
