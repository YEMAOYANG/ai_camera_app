import type { Frame, Page } from 'playwright-core';
import { createHash } from 'node:crypto';
import { VISUAL_RUBRIC } from './mira-formal-visual-contract';
import { sameNumericResetVisual, type NumericResetCapture } from './mira-formal-reset-visual';

export const EXPLORATION_SCHEMA = 'mira.openmaic.multistate-exploration.v1' as const;
export const EXPLORATION_POLICY = {
  schemaVersion: EXPLORATION_SCHEMA, minimumStates: 3, maximumStates: 5, resetRequired: true,
  inputModes: ['pointer', 'touch'],
  mechanismRegistry: ['fraction-ratio-percentage.v1', 'semantic-state-model.v1'],
} as const;
type Operation = { selector: string; action: 'click' | 'fill' | 'select'; value?: string };
export type ExplorationState = { id: string; operations: Operation[]; resultText: string; explanationText: string;
  numerator?: number; denominator?: number };
export type Exploration = {
  schemaVersion: typeof EXPLORATION_SCHEMA;
  mechanism: { kind: 'fraction-ratio-percentage.v1'; numeratorSelector: string; denominatorSelector: string;
    decimalSelector: string; percentSelector: string; wholeSelector: string; partSelector: string }
    | { kind: 'semantic-state-model.v1' };
  diagramSelector: string; feedbackSelector: string; states: ExplorationState[];
  reset: { selector: string; stateId: string };
};
export type ExplorationObservation = {
  mechanism: Exploration['mechanism']['kind']; verification: 'independent_numeric_svg' | 'structural_then_semantic_visual_review';
  inputMode: 'pointer' | 'touch'; resetPassed: true;
  states: Array<{ stateId: string; diagramSha256: string; feedbackSha256: string;
    numeric?: { numerator: number; denominator: number; decimal: number; percent: number; diagramRatio: number } }>;
};
const obj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v: unknown, fields: string[]) => obj(v) && Object.keys(v).sort().join(',') === fields.sort().join(',');
const sel = (v: unknown): v is string => typeof v === 'string' && /^#[A-Za-z][A-Za-z0-9_-]{0,98}$/.test(v);
const text = (v: unknown) => typeof v === 'string' && v.trim().length >= 3 && v.length <= 500;
const fail = (path?: string, reason?: string): never => {
  throw new Error(`FORMAL_EXPLORATION_CONTRACT_INVALID${path ? `: ${path}: ${reason}` : ''}`);
};
function fields(value: unknown, expected: string[], path: string): asserts value is Record<string, any> {
  if (!obj(value)) return fail(path, 'expected an object');
  const keys = Object.keys(value);
  const missing = expected.filter(key => !keys.includes(key));
  const unexpected = keys.filter(key => !expected.includes(key));
  if (missing.length || unexpected.length) fail(path, [
    ...(missing.length ? [`missing required fields: ${missing.join(', ')}`] : []),
    ...(unexpected.length ? [`unexpected fields: ${unexpected.join(', ')}`] : []),
  ].join('; '));
}

/** Registered mechanisms never execute generated JS to decide the expected answer. */
export function validateExploration(raw: unknown, skillId?: unknown): asserts raw is Exploration {
  const path = 'exploration';
  fields(raw, ['schemaVersion','mechanism','diagramSelector','feedbackSelector','states','reset'], path);
  const value = raw;
  if (value.schemaVersion !== EXPLORATION_SCHEMA) fail(`${path}.schemaVersion`, `must equal ${EXPLORATION_SCHEMA}`);
  if (!sel(value.diagramSelector)) fail(`${path}.diagramSelector`, 'must be a local #element-id selector');
  if (!sel(value.feedbackSelector)) fail(`${path}.feedbackSelector`, 'must be a local #element-id selector');
  if (value.diagramSelector === value.feedbackSelector) fail(`${path}.feedbackSelector`, 'must differ from diagramSelector');
  if (!Array.isArray(value.states) || value.states.length < 3 || value.states.length > 5)
    fail(`${path}.states`, 'must contain 3 to 5 states');
  fields(value.reset, ['selector','stateId'], `${path}.reset`);
  if (!sel(value.reset.selector)) fail(`${path}.reset.selector`, 'must be a local #element-id selector');
  if (!obj(value.mechanism)) fail(`${path}.mechanism`, 'expected an object');
  const numeric = value.mechanism.kind === 'fraction-ratio-percentage.v1';
  if (numeric) {
    fields(value.mechanism, ['kind','numeratorSelector','denominatorSelector','decimalSelector','percentSelector','wholeSelector','partSelector'], `${path}.mechanism`);
    for (const [key, selector] of Object.entries(value.mechanism))
      if (key !== 'kind' && !sel(selector)) fail(`${path}.mechanism.${key}`, 'must be a local #element-id selector');
  } else {
    fields(value.mechanism, ['kind'], `${path}.mechanism`);
    if (value.mechanism.kind !== 'semantic-state-model.v1') fail(`${path}.mechanism.kind`, 'must name a registered exploration mechanism');
  }
  // This known quantitative skill cannot silently downgrade to a semantic check.
  if (skillId === 'fraction_ratio_percentage' && !numeric)
    fail(`${path}.mechanism.kind`, 'fraction_ratio_percentage requires fraction-ratio-percentage.v1; semantic fallback is not allowed');
  const ids = new Set<string>(), outputs = new Set<string>(), ratios = new Set<number>();
  for (const [index, s] of value.states.entries()) {
    const statePath = `${path}.states[${index}]`;
    fields(s, ['id','operations','resultText','explanationText',...(numeric ? ['numerator','denominator'] : [])], statePath);
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(s.id)) fail(`${statePath}.id`, 'must contain 1 to 40 letters, digits, underscores or hyphens');
    if (ids.has(s.id)) fail(`${statePath}.id`, 'duplicates an earlier state id');
    if (!text(s.resultText)) fail(`${statePath}.resultText`, 'must be a string with at least 3 non-padding characters and at most 500 characters');
    if (!text(s.explanationText)) fail(`${statePath}.explanationText`, 'must be a string with at least 3 non-padding characters and at most 500 characters');
    if (!Array.isArray(s.operations) || !s.operations.length || s.operations.length > 3)
      fail(`${statePath}.operations`, 'must contain 1 to 3 operations');
    ids.add(s.id); outputs.add(s.resultText);
    for (const [operationIndex, op] of s.operations.entries()) {
      const operationPath = `${statePath}.operations[${operationIndex}]`;
      if (!obj(op)) fail(operationPath, 'expected an object');
      fields(op, ['selector','action',...(op.action !== 'click' ? ['value'] : [])], operationPath);
      if (!sel(op.selector)) fail(`${operationPath}.selector`, 'must be a local #element-id selector');
      if (!['click','fill','select'].includes(op.action)) fail(`${operationPath}.action`, 'must be click, fill or select');
      if (op.action !== 'click' && (typeof op.value !== 'string' || !op.value || op.value.length > 100))
        fail(`${operationPath}.value`, 'fill/select requires a non-empty string of at most 100 characters');
    }
    if (numeric) {
      if (!Number.isInteger(s.numerator) || s.numerator <= 0)
        fail(`${statePath}.numerator`, 'must be a positive integer');
      if (!Number.isInteger(s.denominator) || s.denominator > 1000)
        fail(`${statePath}.denominator`, 'must be an integer no greater than 1000 and at least numerator');
      if (s.numerator > s.denominator)
        fail(`${statePath}.numerator`, 'must not exceed denominator; denominator must be positive');
      ratios.add(s.numerator / s.denominator);
    }
  }
  if (!ids.has(value.reset.stateId)) fail(`${path}.reset.stateId`, 'must identify one of the declared states');
  if (outputs.size !== value.states.length) fail(`${path}.states[*].resultText`, 'every state must have distinct resultText');
  if (numeric && ratios.size !== value.states.length)
    fail(`${path}.states[*].numerator/denominator`, 'every state must have a distinct ratio; equivalent fractions do not count as different states');
}

export const EXPLORATION_PROMPT = `
MULTISTATE EXPLORATION v2: For each core goal extend its interaction-plan objective with exploration.
Use plan schema mira.openmaic.interaction-design-plan.v2. exploration schema is ${EXPLORATION_SCHEMA}.
Shape: {schemaVersion,mechanism,diagramSelector:'#model',feedbackSelector:'#result',states:[
{id:'state-a',operations:[{selector:'#control',action:'fill',value:'1'}],resultText:'observable result',explanationText:'why it happens'}],
reset:{selector:'#reset',stateId:'state-a'}}. Exactly 3-5 distinct meaningful states; 1-3 local click/fill/select operations per state;
click omits value. Every state MUST change the actual diagram AND explain the corresponding result. Reset restores the stated baseline.
Use semantic-state-model.v1 for language/classification/other models: mechanism:{kind:'semantic-state-model.v1'}.
For fraction_ratio_percentage, use the independently checked mechanism {kind:'fraction-ratio-percentage.v1',
numeratorSelector:'#numerator',denominatorSelector:'#denominator',decimalSelector:'#decimal',percentSelector:'#percent',
wholeSelector:'#whole-bar',partSelector:'#part-bar'}. Every state adds numerator and denominator (positive integers <=1000,
numerator<=denominator). The inputs expose those actual numbers. Decimal and percent elements contain ONLY their numeric value
(percent may end with %). Show an SVG fraction bar: separate whole and part rects share x/y/height, and part.width/whole.width=numerator/denominator.
Compute decimal=numerator/denominator and percent=100*decimal. Test three DIFFERENT ratios, not equivalent fractions or altered button colors.
For example 1/4, 2/5, 3/4 create distinct quantity/diagram/explanation states; use values aligned with the locked grade/difficulty.
Never fake data attributes, static answer labels or decorative bars. This numeric skill cannot use the semantic fallback.
Provide visible reset and labelled controls with >=44px touch targets, body type >=14px, clear heading hierarchy, unclipped content,
and a central teaching graphic at least 120x80px. Desktop pointer and touch paths must both operate the same model without hover-only actions.
Visual inspection will review ACTUAL screenshots; a text-only reviewer never counts as image review.
Use the teaching model as the main visual region, adjacent parameter controls, clear numeric units, synchronized explanation,
meaningful presets and reset. Match older primary learners: restrained, precise visual language, short copy but intact reasoning,
not decorative card piles or childish illustrations. Complete the teaching chain within at most 16 well-planned scenes (32 actual screenshots).
The independent visual rubric is: ${JSON.stringify(VISUAL_RUBRIC)}
`;

/** Recheck persisted observations rather than accepting a signed-looking cached pass. */
export function assertExplorationObservation(raw: unknown, model: Exploration, mode: 'pointer' | 'touch'): asserts raw is ExplorationObservation {
  validateExploration(model);
  if (!obj(raw)) return fail();
  const numeric = model.mechanism.kind === 'fraction-ratio-percentage.v1';
  if (!exact(raw, ['mechanism','verification','inputMode','resetPassed','states'])
    || raw.mechanism !== model.mechanism.kind || raw.resetPassed !== true || raw.inputMode !== mode
    || raw.verification !== (numeric ? 'independent_numeric_svg' : 'structural_then_semantic_visual_review')
    || !Array.isArray(raw.states) || raw.states.length !== model.states.length) fail();
  for (const [index, actual] of raw.states.entries()) {
    const state = model.states[index];
    if (!exact(actual, ['stateId','diagramSha256','feedbackSha256',...(numeric ? ['numeric'] : [])])
      || actual.stateId !== state.id || !/^[a-f0-9]{64}$/.test(actual.diagramSha256)
      || !/^[a-f0-9]{64}$/.test(actual.feedbackSha256)) fail();
    if (numeric) {
      const n = actual.numeric, ratio = state.numerator! / state.denominator!;
      if (!exact(n, ['numerator','denominator','decimal','percent','diagramRatio'])
        || Object.values(n).some(v => typeof v !== 'number' || !Number.isFinite(v))
        || n.numerator !== state.numerator || n.denominator !== state.denominator
        || Math.abs(n.decimal-ratio)>0.0001 || Math.abs(n.percent-ratio*100)>0.01
        || Math.abs(n.diagramRatio-ratio)>0.015) fail();
    }
  }
  if (new Set(raw.states.map((s: any) => s.diagramSha256)).size !== model.states.length
    || new Set(raw.states.map((s: any) => s.feedbackSha256)).size !== model.states.length) fail();
}

/** A bounded browser verifier. Generated code supplies observations, never executable oracle code. */
export type FormalViewportRect = { x: number; y: number; width: number; height: number };

/** Chromium's iframe locator boxes may omit host CSS scale. Project through
 * every actual host, just as the native control probe does, into page pixels. */
export async function projectFormalFrameRect(target: Page | Frame, local: FormalViewportRect): Promise<FormalViewportRect> {
  let frame: Frame = 'frameElement' in target ? target : target.mainFrame();
  let rect: FormalViewportRect = local;
  for (;;) {
    const viewport = await frame.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    if (Object.values(rect).some(value => !Number.isFinite(value)) ||
        rect.width < 0 || rect.height < 0 || rect.x < 0 || rect.y < 0 ||
        rect.x + rect.width > viewport.width + 0.5 || rect.y + rect.height > viewport.height + 0.5)
      throw new Error('probe region is outside the viewport');
    const parent: Frame | null = frame.parentFrame();
    if (!parent) return rect;
    const host = await frame.frameElement();
    try {
      rect = await host.evaluate((element, local) => {
        const iframe = element as HTMLIFrameElement;
        const bounds = iframe.getBoundingClientRect();
        // Bounding rectangles cannot reconstruct rotated/skewed/perspective
        // hosts. Reject those instead of guessing a clip or click coordinate.
        for (let ancestor: Element | null = iframe; ancestor; ancestor = ancestor.parentElement) {
          const matrix = new DOMMatrix(getComputedStyle(ancestor).transform);
          if (!matrix.is2D || matrix.b !== 0 || matrix.c !== 0 || matrix.a <= 0 || matrix.d <= 0)
            throw new Error('probe iframe transform is unsupported');
        }
        const style = getComputedStyle(iframe);
        if (iframe.offsetWidth <= 0 || iframe.offsetHeight <= 0 || bounds.width <= 0 || bounds.height <= 0 ||
          parseFloat(style.paddingLeft) !== 0 || parseFloat(style.paddingTop) !== 0 ||
          parseFloat(style.paddingRight) !== 0 || parseFloat(style.paddingBottom) !== 0)
          throw new Error('probe iframe geometry is unsupported');
        const scaleX = bounds.width / iframe.offsetWidth;
        const scaleY = bounds.height / iframe.offsetHeight;
        const projected = {
          x: bounds.x + (iframe.clientLeft + local.x) * scaleX,
          y: bounds.y + (iframe.clientTop + local.y) * scaleY,
          width: local.width * scaleX, height: local.height * scaleY,
        };
        if (document.elementFromPoint(projected.x + projected.width / 2,
          projected.y + projected.height / 2) !== iframe)
          throw new Error('probe iframe is outside the viewport or covered');
        return projected;
      }, rect);
    } finally { await host.dispose(); }
    frame = parent;
  }
}

export async function captureFormalDiagram(target: Page | Frame, selector: string): Promise<Buffer> {
  const diagram = target.locator(selector);
  await diagram.scrollIntoViewIfNeeded({ timeout: 2500 });
  const local = await diagram.evaluate(element => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height };
  });
  const clip = await projectFormalFrameRect(target, local);
  const page = 'frameElement' in target ? target.page() : target;
  // fullPage=false uses viewport-relative clip coordinates, including when the
  // main page has scrolled. Adding scroll offsets here would crop the wrong area.
  return page.screenshot({ clip, animations: 'disabled', timeout: 2500 });
}

export async function inspectExploration(target: Page | Frame, model: Exploration, inputMode: 'pointer' | 'touch',
  activate: (selector: string, inputMode: 'pointer' | 'touch') => Promise<void>): Promise<ExplorationObservation> {
  validateExploration(model);
  const sha = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');
  const captures = new Map<string, NumericResetCapture>();
  const observe = async (s: ExplorationState) => {
    await target.waitForFunction(({model,s}) => {
      const f = document.querySelector<HTMLElement>(model.feedbackSelector);
      return !!f && f.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})
        && f.innerText.includes(s.resultText) && f.innerText.includes(s.explanationText);
    }, {model,s}, {timeout:2500});
    const actual = await target.evaluate(({model,s}) => {
      const visible = (selector: string) => {
        const e = document.querySelector(selector);
        if (!e || !e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) throw new Error('model element is not visible');
        return e;
      };
      const diagram = visible(model.diagramSelector), feedback = visible(model.feedbackSelector) as HTMLElement;
      if (diagram.contains(feedback) || feedback.contains(diagram)) throw new Error('diagram must be separate from explanation');
      const r = diagram.getBoundingClientRect();
      if (r.width < 120 || r.height < 80) throw new Error('teaching graphic too small');
      let numeric;
      if (model.mechanism.kind === 'fraction-ratio-percentage.v1') {
        const m = model.mechanism;
        const read = (selector: string, input=false) => {
          const e = visible(selector) as HTMLInputElement;
          const raw = (input ? e.value : e.innerText).trim().replace(/%$/, '');
          if (!/^-?\d+(?:\.\d+)?$/.test(raw)) throw new Error('numeric output must be a visible number');
          return Number(raw);
        };
        const numerator=read(m.numeratorSelector,true), denominator=read(m.denominatorSelector,true);
        const decimal=read(m.decimalSelector), percent=read(m.percentSelector);
        const whole=visible(m.wholeSelector), part=visible(m.partSelector);
        if (whole.tagName.toLowerCase() !== 'rect' || part.tagName.toLowerCase() !== 'rect'
          || !diagram.contains(whole) || !diagram.contains(part)) throw new Error('independent fraction verifier requires SVG rects');
        const w=whole.getBoundingClientRect(), p=part.getBoundingClientRect(), ratio=numerator/denominator;
        if (numerator !== s.numerator || denominator !== s.denominator || denominator <= 0
          || Math.abs(decimal-ratio)>0.0001 || Math.abs(percent-100*ratio)>0.01 || w.width<100 || w.height<12
          || Math.abs(p.x-w.x)>2 || Math.abs(p.y-w.y)>2 || Math.abs(p.height-w.height)>2
          || Math.abs(p.width/w.width-ratio)>0.015) throw new Error('fraction mechanism output or SVG geometry is incorrect');
        numeric={numerator,denominator,decimal,percent,diagramRatio:p.width/w.width};
      }
      return {feedback:feedback.innerText,numeric,
        svg: diagram.tagName.toLowerCase() === 'svg' ? diagram.outerHTML : null,
        rect: {x:r.x,y:r.y,width:r.width,height:r.height}};
    }, {model,s});
    const png=await captureFormalDiagram(target, model.diagramSelector);
    captures.set(s.id, {png, ...actual});
    return {stateId:s.id,diagramSha256:sha(png),feedbackSha256:sha(actual.feedback),...(actual.numeric?{numeric:actual.numeric}:{})};
  };
  const states: ExplorationObservation['states']=[];
  for (const s of model.states) {
    for (const op of s.operations) {
      await activate(op.selector,inputMode);
      const control=target.locator(op.selector);
      if (op.action === 'fill') await control.fill(op.value!,{timeout:2000});
      else if (op.action === 'select') await control.selectOption(op.value!,{timeout:2000});
    }
    states.push(await observe(s));
  }
  if (new Set(states.map(s=>s.diagramSha256)).size !== states.length
    || new Set(states.map(s=>s.feedbackSha256)).size !== states.length) throw new Error('exploration states do not change model and explanation');
  await activate(model.reset.selector,inputMode);
  const originalCapture=captures.get(model.reset.stateId)!;
  const reset=await observe(model.states.find(s=>s.id===model.reset.stateId)!);
  const baseline=states.find(s=>s.stateId===model.reset.stateId)!;
  const diagramMatches=reset.diagramSha256===baseline.diagramSha256 ||
    (model.mechanism.kind==='fraction-ratio-percentage.v1' &&
      reset.feedbackSha256===baseline.feedbackSha256 &&
      await sameNumericResetVisual(originalCapture,captures.get(model.reset.stateId)!));
  if (!diagramMatches || reset.feedbackSha256!==baseline.feedbackSha256)
    throw new Error('reset does not restore the original model and feedback');
  return {mechanism:model.mechanism.kind,verification:model.mechanism.kind==='fraction-ratio-percentage.v1'
    ?'independent_numeric_svg':'structural_then_semantic_visual_review',inputMode,resetPassed:true,states};
}
