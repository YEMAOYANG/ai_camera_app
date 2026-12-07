import {
  readInteractionDesignPlan, interactionDesignProbes,
} from '../lib/server/mira-formal-interaction-design';
import type { FormalSceneInspectionInput } from '../lib/types/formal-scene-inspection';

/** Use the same validated objective planner as reviewFormalCourse. This only
 * selects browser probes; it does not issue a teaching-quality receipt. */
export function savedStageInspectionPlanner(
  context?: Parameters<typeof readInteractionDesignPlan>[0],
) {
  const plan = context ? readInteractionDesignPlan(context) : undefined;
  const multistate = plan?.schemaVersion === 'mira.openmaic.interaction-design-plan.v2';
  return (sceneId: string): Pick<FormalSceneInspectionInput, 'multistate' | 'probes'> => {
    const probes = plan ? interactionDesignProbes(plan, sceneId) : [];
    return {
      ...(multistate ? { multistate: true } : {}),
      ...(probes.length ? { probes } : {}),
    };
  };
}
