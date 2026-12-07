import type { Scene } from '@/lib/types/stage';
import type { MiraStudentRuntimeEventClient } from './student-runtime-events';
import { requiredInteractionsBeforeScene } from './student-interaction-bridge';

/** Restore navigation only, after the authenticated status has been read.
 * The server's index/id pair must match the fresh classroom, and the ordinary
 * Next-page participation gate still applies. No local cursor grants a page.
 */
export function studentResumeSceneId(
  classroomId: string,
  scenes: readonly Scene[],
  progress: Pick<MiraStudentRuntimeEventClient, 'getResumeScene' | 'hasCompletedInteractions'>,
): string | undefined {
  const resume = progress.getResumeScene();
  if (!resume) return undefined;
  const ordered = [...scenes].sort((left, right) => left.order - right.order);
  const scene = ordered[resume.sceneIndex];
  if (scene?.id !== resume.sceneId || scene.stageId !== classroomId)
    throw new Error('保存的学习位置与当前课堂不一致，请重试。');
  if (!progress.hasCompletedInteractions(requiredInteractionsBeforeScene(ordered, scene.id)))
    return undefined;
  return scene.id;
}
