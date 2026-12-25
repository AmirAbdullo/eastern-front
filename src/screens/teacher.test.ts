import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tutorialWorld, worldOf } from '../../scripts/campaigns';
import { createCampaign } from '../core/campaign/world';
import type { Advice } from '../render/coach';
import type { Desk } from './lessons';

/** The card without a page: what it shows, and its buttons. */
let shown: Advice | null = null;
let answer: (id: string) => void;
vi.mock('../render/coach', () => ({
  createCoach: (listener: typeof answer) => {
    answer = listener;
    return { show: (advice: Advice | null) => (shown = advice), sit() {}, place: () => null, follow() {} };
  },
}));
vi.stubGlobal('document', { querySelector: () => null, body: null });

const world = worldOf('barbarossa');
const desk = (more: Partial<Desk> = {}): Desk => ({
  world, campaign: createCampaign(world, 3), player: 'ussr', screen: 'campaign', selected: null, chosen: 0, looked: false,
  paused: true, board: null, pickedInBattle: null, hungry: 0, ...more,
});
const press = (id: string) => {
  expect(shown!.answers.map((one) => one.id)).toContain(id);
  answer(id);
};

describe('the card', () => {
  let teacher: typeof import('./teacher');
  beforeEach(async () => {
    shown = null;
    vi.resetModules();
    teacher = await import('./teacher');
  });

  it('goes away with "Got it", and the hint does not come back', () => {
    teacher.teach(desk());
    press('gotIt');
    expect(shown).toBeNull();
    teacher.teach(desk());
    expect(shown).toBeNull();
    expect(teacher.hintsOn()).toBe(true);
  });

  it('goes away with "No more hints", and no other one comes', () => {
    teacher.teach(desk());
    press('off');
    expect(shown).toBeNull();
    teacher.teach(desk({ hungry: 3 }));
    expect(shown).toBeNull();
    expect(teacher.hintsOn()).toBe(false);
  });

  it('makes room once time runs, because it says that time stands still', () => {
    teacher.teach(desk());
    const first = shown!.title;
    teacher.teach(desk({ paused: false }));
    expect(shown).toBeNull();
    teacher.teach(desk({ paused: false, hungry: 3 }));
    expect(shown!.title).not.toBe(first);
  });

  it('shows the next lesson after its buttons, and nothing after the end', () => {
    const lesson = desk({ world: tutorialWorld, campaign: createCampaign(tutorialWorld, 7) });
    const leave = vi.fn();
    teacher.beginLessons({ pause() {}, clear() {}, reveal() {}, leave });
    teacher.teach(lesson);
    expect(shown!.step!.at).toBe(1);
    press('next');
    expect(shown!.step!.at).toBe(2);
    press('next');
    expect(shown!.step!.at).toBe(3);
    press('leave');
    expect(shown).toBeNull();
    expect(leave).toHaveBeenCalledWith(false);
  });
});
