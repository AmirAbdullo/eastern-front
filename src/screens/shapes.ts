import { campaigns, tutorial } from '../../data/campaigns';
import { buildShapes, readWorld, type WorldShapes } from '../render/regionShapes';

const known = new Map<string, WorldShapes>();

/** The map of a campaign, drawn up when it is first needed. */
export function shapesOf(id: string): WorldShapes {
  let shapes = known.get(id);
  if (!shapes) {
    const { scenario, view } = [...campaigns, tutorial].find((choice) => choice.scenario.id === id)!;
    known.set(id, (shapes = buildShapes(view, (id) => id in scenario.provinces)));
  }
  return shapes;
}

/** The same in small parts, one for each turn of the page, so that it answers in between. */
export async function prepareShapes(id: string): Promise<void> {
  const pause = () => new Promise((done) => { setTimeout(done); });
  for (const _ of readWorld()) await pause();
  await pause();
  shapesOf(id);
  await pause();
}
