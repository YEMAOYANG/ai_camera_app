import { expect, it } from 'vitest';
import { firstUnfinishedTeachingScene } from '@/lib/mira/student-teaching-navigation';
import type { Scene } from '@/lib/types/stage';

it('returns missed discussion, permits returning to it, and respects accepted progress on re-entry', () => {
  const scenes = [
    { id: 'p1', order: 1, actions: [] },
    { id: 'p2', order: 2, actions: [{ type: 'discussion', id: 'd2' }] },
    { id: 'p3', order: 3, actions: [] },
    { id: 'p7', order: 7, actions: [{ type: 'discussion', id: 'd7' }] },
  ] as unknown as Scene[];
  expect(firstUnfinishedTeachingScene(scenes, 'p3', () => false)?.id).toBe('p2');
  expect(firstUnfinishedTeachingScene(scenes, 'p2', () => false)).toBeUndefined();
  expect(firstUnfinishedTeachingScene(scenes, 'p7', (id) => id === 'p2')).toBeUndefined();
});
