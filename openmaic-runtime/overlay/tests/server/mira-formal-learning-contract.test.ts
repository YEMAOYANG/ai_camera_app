import { describe, expect, it } from 'vitest';
import { assertLearningInteractiveSyntax, formalLearningContract, formalLearningContractFromPrompt,
  assertFormalLearningScenes, MIRA_FORMAL_SCENE_LEARNING_POLICY, withFormalLearningContract } from '@/lib/server/mira-formal-learning-contract';
import { formalCanonicalSha256 } from '@/lib/server/mira-formal-skill-selection';
import { formalAdaptiveSkillSelectionInput } from '@/lib/server/mira-formal-professional-classroom';
import fixtures from '../fixtures/mira-formal-candidate-lesson-boundaries-v1.json';

const spec = { course: { gradeCode: 'primary_1', subject: 'math' as const } } as any;
const policy = { modelPolicyId: 'deepseek-v4.1-flash-candidate-v1', sceneLearningPolicy: MIRA_FORMAL_SCENE_LEARNING_POLICY };
function mathInput() { return structuredClone(fixtures[0].input); }
describe('formal scene contract authority and compile-only checks', () => {
  it('keeps historical policies and prompts unchanged', () => {
    expect(formalLearningContract({}, spec, {})).toBeUndefined();
    expect(withFormalLearningContract('historical bytes', undefined)).toBe('historical bytes');
    expect(formalLearningContractFromPrompt('historical bytes')).toBeUndefined();
  });
  it('derives the exact registered lesson bound, never a title heuristic', () => {
    const contract = formalLearningContract(policy, spec, mathInput())!;
    expect(contract.maximumQuantity).toBe(5);
    expect(contract.pictureChoicesRequired).toBe(true);
    expect(formalLearningContractFromPrompt(withFormalLearningContract('formal', contract))).toEqual(contract);
  });
  it('the actual formal compiler forwards candidate identity to the exact adaptive parser', () => {
    const payload = mathInput();
    const selection = formalAdaptiveSkillSelectionInput({
      professionalCreationPolicy:policy,requirement:JSON.stringify(payload),
    } as any);
    expect(selection).toEqual(payload);
    const old = formalAdaptiveSkillSelectionInput({
      professionalCreationPolicy:{},requirement:JSON.stringify(payload),
    } as any);
    expect(Object.hasOwn(old,'modelPolicyId')).toBe(false);
  });
  it('supports a registered nonnumeric lesson without inventing a numeric bound', () => {
    const payload = structuredClone(fixtures[1].input);
    const chinese = { course: { gradeCode: 'primary_1', subject: 'chinese' as const } } as any;
    expect(formalLearningContract(policy, chinese, payload)?.maximumQuantity).toBeUndefined();
  });
  it('does not infer a bound from prompt text or an unauthoritative lesson override', () => {
    const input = mathInput();
    (input.teachingBrief.lesson as unknown as Record<string, unknown>).constraints = { maximumNumber: 6 };
    input.gradeBoundary.allowedContent.push('最大数量6，六个苹果，maximumNumber=6');
    input.gradeBoundarySha256 = formalCanonicalSha256(input.gradeBoundary);
    expect(formalLearningContract(policy, spec, input)?.maximumQuantity).toBe(5);
    delete (input.gradeBoundary as Partial<typeof input.gradeBoundary>).constraints;
    input.gradeBoundarySha256 = formalCanonicalSha256(input.gradeBoundary);
    expect(() => formalLearningContract(policy, spec, input)).toThrow('GRADE_BOUNDARY_INVALID');
  });
  it('rejects forged/removed authority before a generated quantity scene is accepted', () => {
    const input = mathInput();
    input.gradeBoundary.constraints.maximumNumber = 6;
    input.gradeBoundarySha256 = formalCanonicalSha256(input.gradeBoundary);
    expect(() => formalLearningContract(policy, spec, input)).toThrow('REGISTERED_CONSTRAINTS_INVALID');
    expect(() => formalLearningContract({sceneLearningPolicy:MIRA_FORMAL_SCENE_LEARNING_POLICY}, spec, mathInput()))
      .toThrow('MODEL_POLICY_INVALID');
    expect(() => formalLearningContract(policy, {course:{gradeCode:'primary_2',subject:'math'}} as any, mathInput()))
      .toThrow('BOUNDARY_MISMATCH');
  });
  it('actually rejects six-object pictures under the registered five-object contract', () => {
    const contract = formalLearningContract(policy, spec, mathInput());
    const scene = { id:'quantity-test', type:'quiz', content:{type:'quiz',questions:[{
      id:'q',type:'single',question:'看看这组物体，点同样多的一组。',hasAnswer:false,answer:[],
      options:[{value:'a',label:'这组'},{value:'b',label:'那组'}],visual:{kind:'quantity',count:5},
      optionVisuals:{a:{kind:'quantity',count:5},b:{kind:'quantity',count:4}},
    }]},actions:[] } as any;
    expect(() => assertFormalLearningScenes([scene], contract)).not.toThrow();
    scene.content.questions[0].optionVisuals.b.count = 6;
    expect(() => assertFormalLearningScenes([scene], contract)).toThrow('QUANTITY_OUT_OF_RANGE');
  });
  it('rejects unknown policy and tampered duplicated context', () => {
    expect(() => formalLearningContract({ sceneLearningPolicy: { ...MIRA_FORMAL_SCENE_LEARNING_POLICY, enforced: false } }, spec, {})).toThrow('POLICY_INVALID');
    const prompt = withFormalLearningContract('', formalLearningContract(policy, spec, mathInput())!);
    expect(() => formalLearningContractFromPrompt(prompt + prompt)).toThrow('CONTEXT_INVALID');
  });
  it('compiles scripts without executing them, rejecting truncated JS', () => {
    expect(() => assertLearningInteractiveSyntax('<script>throw new Error("must never execute");</script>')).not.toThrow();
    expect(() => assertLearningInteractiveSyntax('<script>const result = ;</script>')).toThrow('SYNTAX_INVALID');
    expect(() => assertLearningInteractiveSyntax('<button onclick="const x = ;">x</button><script>const x=1;</script>')).toThrow('HANDLER_SYNTAX_INVALID');
  });
});
