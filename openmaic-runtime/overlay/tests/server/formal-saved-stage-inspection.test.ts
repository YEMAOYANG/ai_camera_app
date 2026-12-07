import { describe, expect, it } from 'vitest';
import type { Scene, Stage } from '@/lib/types/stage';
import { savedStageInspectionPlanner } from '../../scripts/formal-saved-stage-inspection';
import {
  MIRA_INTERACTION_DESIGN_POLICY, MIRA_MULTISTATE_INTERACTION_POLICY,
  readInteractionDesignPlan, interactionDesignProbes, type InteractionDesignPlan,
} from '@/lib/server/mira-formal-interaction-design';

function fixture(multistate = true) {
  const plan: InteractionDesignPlan = {
    schemaVersion: multistate ? 'mira.openmaic.interaction-design-plan.v2' : 'mira.openmaic.interaction-design-plan.v1',
    objectives: [{ objectiveIndex: 0,
      demonstration: { sceneId: 'demo', quote: '平均分成四份，取其中一份。' },
      operation: { sceneId: 'operate', controlSelector: '#numerator-plus', action: 'click' },
      feedback: { sceneId: 'operate', selector: '#reason', textIncludes: '50%', reasonQuote: '2÷4=0.5' },
      independentJudgment: { sceneId: 'judge', questionId: 'independent-1' },
      ...(multistate ? { exploration: {
        schemaVersion: 'mira.openmaic.multistate-exploration.v1' as const,
        diagramSelector: '#model', feedbackSelector: '#result',
        mechanism: { kind: 'fraction-ratio-percentage.v1' as const, numeratorSelector: '#n',
          denominatorSelector: '#d', decimalSelector: '#decimal', percentSelector: '#percent',
          wholeSelector: '#whole', partSelector: '#part' },
        states: [[1, 4], [2, 5], [3, 4]].map(([numerator, denominator], i) => ({ id: `s${i}`,
          numerator, denominator, operations: [{ selector: `#s${i}`, action: 'click' as const }],
          resultText: `${numerator}/${denominator}=${numerator / denominator * 100}%`,
          explanationText: `整体分成${denominator}份，取${numerator}份。` })),
        reset: { selector: '#reset', stateId: 's0' },
      } } : {}),
    }],
  };
  const scenes = [
    { id: 'demo', type: 'slide', content: { type: 'slide' }, actions: [
      { type: 'speech', text: plan.objectives[0].demonstration.quote }] },
    { id: 'operate', type: 'interactive', content: { type: 'interactive',
      // The first generic control is intentionally an idempotent reset.
      html: `<button id="reset">重置</button><button id="numerator-plus">加一份</button><output id="reason">25%</output><script type="application/json" id="mira-interaction-plan">${JSON.stringify(plan)}</script>` }, actions: [] },
    { id: 'judge', type: 'quiz', content: { type: 'quiz', questions: [{ id: 'independent-1' }] }, actions: [] },
  ].map((scene, order) => ({ ...scene, order, stageId: 'stage-1' })) as Scene[];
  return { stage: { id: 'stage-1' } as Stage, scenes,
    gradeBoundary: { learningObjectives: ['理解分数、小数与百分数'], skillId: 'fraction_ratio_percentage' },
    interactionDesign: { policy: multistate ? MIRA_MULTISTATE_INTERACTION_POLICY : MIRA_INTERACTION_DESIGN_POLICY,
      independentQuestionIds: ['independent-1'] } };
}

describe('saved-stage preflight uses the formal objective planner', () => {
  it.each([true, false])('matches normal review probes for multistate=%s even when reset is first', multistate => {
    const context = fixture(multistate);
    const options = savedStageInspectionPlanner(context)('operate');
    expect(options.probes).toEqual(interactionDesignProbes(readInteractionDesignPlan(context), 'operate'));
    expect(options.probes?.[0].selector).toBe('#numerator-plus');
    expect(options.probes?.[0].expect).toMatchObject({ selector: '#reason', textIncludes: '50%',
      textIncludesAll: ['2÷4=0.5'], changed: true, distinctFeedback: true });
    expect(options.multistate).toBe(multistate || undefined);
    if (multistate) expect(options.probes?.[0].exploration?.reset).toEqual({ selector: '#reset', stateId: 's0' });
  });
  it('keeps v2 device checks on every page and generic probes for pages without objectives', () => {
    expect(savedStageInspectionPlanner(fixture())('judge')).toEqual({ multistate: true });
    expect(savedStageInspectionPlanner(fixture(false))('judge')).toEqual({});
    expect(savedStageInspectionPlanner()('operate')).toEqual({});
  });
  it('does not downgrade a missing or malformed required contract to auto-click', () => {
    const context = fixture();
    (context.scenes[1].content as { html: string }).html = '<button id="reset">重置</button>';
    expect(() => savedStageInspectionPlanner(context)).toThrow('PLAN_MISSING_OR_DUPLICATE');
    (context.scenes[1].content as { html: string }).html += '<script type="application/json" id="mira-interaction-plan">{}</script>';
    expect(() => savedStageInspectionPlanner(context)).toThrow('FORMAL_INTERACTION_');
  });
  it('rejects changed objective coverage or independent-question authority before any browser probe', () => {
    const context = fixture();
    context.interactionDesign.independentQuestionIds = ['different-locked-question'];
    expect(() => savedStageInspectionPlanner(context)).toThrow('OBJECTIVE_MAPPING_INVALID');
    const other = fixture(); other.gradeBoundary.learningObjectives.push('另一目标');
    expect(() => savedStageInspectionPlanner(other)).toThrow('OBJECTIVE_COVERAGE_INVALID');
  });
});
