import { createHash } from 'node:crypto';
import { nanoid } from 'nanoid';
import {
  buildCompleteScene,
  type GeneratedSceneContent,
  type SceneOutline,
} from '@openmaic/generation';
import type { PPTElement, PPTShapeElement, QuizQuestion, WidgetConfigBase } from '@openmaic/dsl';
import type {
  ClassroomGenerationProgress,
  GenerateClassroomInput,
  GenerateClassroomResult,
} from '@/lib/server/classroom-generation';
import { AGENT_COLOR_PALETTE, AGENT_DEFAULT_AVATARS } from '@/lib/constants/agent-defaults';
import { persistClassroom } from '@/lib/server/classroom-storage';
import {
  completeMiraFormalAudioLifecycle,
  type MiraFormalAudioLifecycleReceipt,
} from '@/lib/server/mira-formal-audio-lifecycle';
import type { MiraFormalAudioSubject } from '@/lib/server/mira-formal-audio';
import {
  isExactMiraCoursewareAuthority,
  isExactMiraFormalRuntimeContract,
  MIRA_FORMAL_RUNTIME_CONTRACT_VERSION,
} from '@/lib/server/mira-formal-generation-policy';
import type { Action } from '@/lib/types/action';
import type { Scene, Stage } from '@/lib/types/stage';

type JsonObject = Record<string, unknown>;
// Formal classroom generation retains its registered three-subject contract.
// Standalone formal audio additionally supports the science teacher.
type MiraFormalCourseSubject = Exclude<MiraFormalAudioSubject, 'science'>;

export interface FormalQuestion {
  id: string;
  type: 'numeric' | 'single_choice' | 'exact_text' | 'accepted_text' | 'sequence' | 'tap_objects';
  prompt: string;
  skill: string;
  hint: string;
  explanation: string;
  choices?: Array<{ id: string; label: string }>;
  objects?: Array<{ id: string; shape: 'circle' | 'square' | 'triangle'; color: 'red' | 'blue' | 'yellow' | 'green' }>;
}

export interface FormalCoursewareSpec {
  buildItemId: string;
  runtimeRequestId: string;
  course: {
    id: string;
    version: string;
    gradeCode: string;
    subject: MiraFormalCourseSubject;
    skillId: string;
    title: string;
    objective: string;
  };
  intro: string;
  estimatedMinutes: number;
  teach: { title: string; sayText: string; keyPoints: string[] };
  recap: string;
  demo: FormalQuestion;
  guided: FormalQuestion[];
  independent: FormalQuestion[];
  progressiveLesson?: JsonObject;
  assessmentMode?: 'objective' | 'observed';
  observations?: string[];
  teacher: {
    name: string;
    avatar: string;
    voiceConfig: { providerId: string; modelId: string; voiceId: string };
  };
}

function record(value: unknown, label: string): JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`FORMAL_COMPILED_INPUT_INVALID:${label}`);
  }
  return value as JsonObject;
}

function textValue(value: unknown, label: string, maximum = 2_400): string {
  if (typeof value !== 'string') throw new Error(`FORMAL_COMPILED_INPUT_INVALID:${label}`);
  const valueText = value.trim();
  if (!valueText || valueText.length > maximum) {
    throw new Error(`FORMAL_COMPILED_INPUT_INVALID:${label}`);
  }
  return valueText;
}

function stringList(value: unknown, label: string, expected?: number): string[] {
  if (!Array.isArray(value) || (expected !== undefined && value.length !== expected)) {
    throw new Error(`FORMAL_COMPILED_INPUT_INVALID:${label}`);
  }
  const items = value.map((item, index) => textValue(item, `${label}.${index}`, 400));
  if (new Set(items).size !== items.length) {
    throw new Error(`FORMAL_COMPILED_INPUT_INVALID:${label}`);
  }
  return items;
}

function exactObject(value: unknown, expected: JsonObject): boolean {
  const canonical = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(canonical);
    if (item && typeof item === 'object') {
      return Object.fromEntries(
        Object.entries(item as JsonObject)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, nested]) => [key, canonical(nested)]),
      );
    }
    return item;
  };
  return JSON.stringify(canonical(value)) === JSON.stringify(canonical(expected));
}

function parseQuestion(value: unknown, label: string, progressive = false): FormalQuestion {
  const question = record(value, label);
  if (progressive && ['answer', 'evidence', 'hint', 'explanation', 'scoringRules'].some(key => Object.hasOwn(question, key)))
    throw new Error(`FORMAL_COMPILED_INPUT_INVALID:${label}.privateAssessment`);
  const type = textValue(question.type, `${label}.type`, 32);
  if (!(progressive ? ['single_choice', 'tap_objects'] : ['numeric', 'single_choice', 'exact_text', 'accepted_text', 'sequence']).includes(type)) {
    throw new Error(`FORMAL_COMPILED_INPUT_INVALID:${label}.type`);
  }
  const result: FormalQuestion = {
    id: textValue(question.id, `${label}.id`, 160),
    type: type as FormalQuestion['type'],
    prompt: textValue(question.prompt, `${label}.prompt`, 1_200),
    skill: progressive ? '' : textValue(question.skill, `${label}.skill`, 240),
    hint: progressive ? '' : textValue(question.hint, `${label}.hint`, 800),
    explanation: progressive ? '' : textValue(question.explanation, `${label}.explanation`, 1_600),
  };
  if (result.type === 'single_choice' || result.type === 'sequence') {
    if (!Array.isArray(question.choices) || question.choices.length < 2) {
      throw new Error(`FORMAL_COMPILED_INPUT_INVALID:${label}.choices`);
    }
    result.choices = question.choices.map((rawChoice, index) => {
      const choice = record(rawChoice, `${label}.choices.${index}`);
      return {
        id: textValue(choice.id, `${label}.choices.${index}.id`, 80),
        label: textValue(choice.label, `${label}.choices.${index}.label`, 480),
      };
    });
  }
  if (result.type === 'tap_objects') {
    if (!Array.isArray(question.objects) || !question.objects.length || question.objects.length > 20)
      throw new Error(`FORMAL_COMPILED_INPUT_INVALID:${label}.objects`);
    result.objects = question.objects.map((raw, index) => {
      const item = record(raw, `${label}.objects.${index}`);
      if (!['circle', 'square', 'triangle'].includes(String(item.shape)) || !['red', 'blue', 'yellow', 'green'].includes(String(item.color)))
        throw new Error(`FORMAL_COMPILED_INPUT_INVALID:${label}.objects`);
      return { id: textValue(item.id, `${label}.objects.${index}.id`, 80),
        shape: item.shape as 'circle' | 'square' | 'triangle', color: item.color as 'red' | 'blue' | 'yellow' | 'green' };
    });
    if (new Set(result.objects.map(item => item.id)).size !== result.objects.length)
      throw new Error(`FORMAL_COMPILED_INPUT_INVALID:${label}.objects`);
  }
  return result;
}

export function parseFormalCoursewareSpec(input: GenerateClassroomInput): FormalCoursewareSpec {
  if (
    !isExactMiraFormalRuntimeContract(input.formalRuntimeContract) ||
    !isExactMiraCoursewareAuthority(input.coursewareAuthority)
  ) {
    throw new Error('FORMAL_COURSEWARE_AUTHORITY_INVALID');
  }
  let rawContract: unknown;
  try {
    rawContract = JSON.parse(input.requirement);
  } catch {
    throw new Error('FORMAL_COMPILED_INPUT_INVALID:requirement');
  }
  const contract = record(rawContract, 'contract');
  if (
    contract.schemaVersion !== MIRA_FORMAL_RUNTIME_CONTRACT_VERSION ||
    contract.authority !== 'mira_backend_formal_candidate' ||
    !isExactMiraCoursewareAuthority(contract.coursewareAuthority)
  ) {
    throw new Error('FORMAL_COURSEWARE_AUTHORITY_INVALID');
  }
  const buildItemId = textValue(contract.buildItemId, 'buildItemId', 128);
  const runtimeRequestId = textValue(contract.runtimeRequestId, 'runtimeRequestId', 128);
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(buildItemId) ||
    runtimeRequestId !== input.runtimeRequestId
  ) {
    throw new Error('FORMAL_COMPILED_INPUT_INVALID:runtimeIdentity');
  }
  const brief = record(contract.teachingBrief, 'teachingBrief');
  const progressive = brief.schemaVersion === 'mira.learning.formal-runtime-teaching-brief.progressive.v1';
  const briefAuthority = record(brief.authority, 'teachingBrief.authority');
  if (
    (!progressive && brief.schemaVersion !== 'mira.learning.formal-runtime-teaching-brief.v1') ||
    !exactObject(briefAuthority, {
      source: 'locked_learning_course',
      answerContractProvided: false,
      scoringRulesProvided: false,
      providerSecretsProvided: false,
    })
  ) {
    throw new Error('FORMAL_COMPILED_INPUT_INVALID:teachingBrief');
  }
  const course = record(brief.course, 'course');
  const subject = textValue(course.subject, 'course.subject', 64);
  if (!['chinese', 'math', 'english'].includes(subject)) {
    throw new Error('FORMAL_COMPILED_INPUT_INVALID:course.subject');
  }
  const lesson = record(brief.lesson, 'lesson');
  const flow = record(lesson.teachingFlow, 'teachingFlow');
  const teach = record(flow.teach, 'teachingFlow.teach');
  const recap = record(flow.recap, 'teachingFlow.recap');
  const observed = progressive && lesson.assessmentMode === 'observed';
  if (progressive && (flow.schemaVersion !== 'mira.learning.progressive-teaching-flow.v1'
      || !['objective', 'observed'].includes(String(lesson.assessmentMode))
      || lesson.autoMasteryEligible !== !observed || lesson.manualConfirmationRequired !== observed))
    throw new Error('FORMAL_COMPILED_INPUT_INVALID:progressiveAssessment');
  if (!Array.isArray(lesson.questions) || (progressive
      ? (observed ? lesson.questions.length !== 0 : lesson.questions.length < 6 || lesson.questions.length > 14)
      : lesson.questions.length !== 5)) {
    throw new Error('FORMAL_COMPILED_INPUT_INVALID:questions');
  }
  const questions = lesson.questions.map((item, index) =>
    parseQuestion(item, `questions.${index}`, progressive),
  );
  const questionById = new Map(questions.map((question) => [question.id, question]));
  if (questionById.size !== questions.length) throw new Error('FORMAL_COMPILED_INPUT_INVALID:questionIds');
  const demoId = progressive ? undefined : textValue(flow.demoQuestionId, 'teachingFlow.demoQuestionId', 160);
  const guidedIds = stringList(flow.guidedQuestionIds, 'teachingFlow.guidedQuestionIds', progressive ? undefined : 2);
  const independentIds = stringList(
    flow.independentQuestionIds,
    'teachingFlow.independentQuestionIds',
    progressive ? undefined : 2,
  );
  if (progressive && (Object.hasOwn(flow, 'demoQuestionId') || (observed
      ? guidedIds.length + independentIds.length !== 0
      : !guidedIds.length || guidedIds.length > 4 || independentIds.length < 5 || independentIds.length > 10)))
    throw new Error('FORMAL_COMPILED_INPUT_INVALID:teachingRoles');
  const orderedIds = [...(demoId ? [demoId] : []), ...guidedIds, ...independentIds];
  if (
    new Set(orderedIds).size !== questions.length ||
    orderedIds.some((id, index) => questions[index]?.id !== id || !questionById.has(id))
  ) {
    throw new Error('FORMAL_COMPILED_INPUT_INVALID:teachingRoles');
  }
  const examples = progressive && Array.isArray(flow.examples)
    ? flow.examples.map((item, index) => textValue(record(item, 'example').text, `examples.${index}`, 2_400)) : [];
  const observations = progressive && Array.isArray(flow.observations)
    ? flow.observations.map((item, index) => textValue(record(item, 'observation').text, `observations.${index}`, 2_400)) : [];
  if (progressive && (!examples.length || (observed && !observations.length)))
    throw new Error('FORMAL_COMPILED_INPUT_INVALID:progressiveDemonstration');
  const teacherContract = record(contract.teacher, 'teacher');
  const runtimeTeacher = record(teacherContract.runtime, 'teacher.runtime');
  const voiceConfig = record(runtimeTeacher.voiceConfig, 'teacher.runtime.voiceConfig');
  if (runtimeTeacher.role !== 'teacher') {
    throw new Error('FORMAL_COMPILED_INPUT_INVALID:teacher.role');
  }
  const minutes = lesson.estimatedMinutes;
  if (
    typeof minutes !== 'number' ||
    !Number.isSafeInteger(minutes) ||
    minutes < 5 ||
    minutes > 30
  ) {
    throw new Error('FORMAL_COMPILED_INPUT_INVALID:estimatedMinutes');
  }
  return {
    buildItemId,
    runtimeRequestId,
    course: {
      id: textValue(course.id, 'course.id', 255),
      version: textValue(course.version, 'course.version', 64),
      gradeCode: textValue(course.gradeCode, 'course.gradeCode', 64),
      subject: subject as MiraFormalCourseSubject,
      skillId: textValue(course.skillId, 'course.skillId', 120),
      title: textValue(course.title, 'course.title', 160),
      objective: textValue(course.objective, 'course.objective', 600),
    },
    intro: textValue(lesson.intro, 'lesson.intro', 1_200),
    estimatedMinutes: minutes,
    teach: {
      title: textValue(teach.title, 'teachingFlow.teach.title', 320),
      sayText: textValue(teach.sayText, 'teachingFlow.teach.sayText', 2_400),
      keyPoints: stringList(teach.keyPoints, 'teachingFlow.teach.keyPoints'),
    },
    recap: textValue(recap.sayText, 'teachingFlow.recap.sayText', 1_200),
    // New lessons have a teaching demonstration, never a fabricated scored demo item.
    demo: progressive ? { id: 'teaching-demonstration', type: 'exact_text', prompt: examples.join('\n'),
      skill: '', hint: '', explanation: '' } : questionById.get(demoId!)!,
    guided: guidedIds.map(id => questionById.get(id)!),
    independent: independentIds.map(id => questionById.get(id)!),
    ...(progressive ? { progressiveLesson: record(brief.progressiveLesson, 'progressiveLesson'),
      assessmentMode: lesson.assessmentMode as 'objective' | 'observed', observations } : {}),
    teacher: {
      name: textValue(runtimeTeacher.name, 'teacher.runtime.name', 160),
      avatar: textValue(runtimeTeacher.avatar, 'teacher.runtime.avatar', 500),
      voiceConfig: {
        providerId: textValue(voiceConfig.providerId, 'voiceConfig.providerId', 80),
        modelId: textValue(voiceConfig.modelId, 'voiceConfig.modelId', 160),
        voiceId: textValue(voiceConfig.voiceId, 'voiceConfig.voiceId', 160),
      },
    },
  };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function scriptJson(value: unknown): string {
  return JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e');
}

function textElement(
  id: string,
  content: string,
  left: number,
  top: number,
  width: number,
  height: number,
  fontSize: number,
  fill?: string,
  options: {
    align?: 'left' | 'center' | 'right';
    color?: string;
    fontWeight?: number;
    lineHeight?: number;
    textType?: 'title' | 'subtitle' | 'content' | 'item' | 'itemTitle' | 'itemNumber';
  } = {},
): PPTElement {
  const lineHeight = options.lineHeight ?? 1.35;
  const align = options.align ?? 'left';
  return {
    id,
    type: 'text',
    content: `<p style="font-size:${fontSize}px;line-height:${lineHeight};margin:0;font-weight:${options.fontWeight ?? 700};text-align:${align}">${escapeHtml(content)}</p>`,
    left,
    top,
    width,
    height,
    rotate: 0,
    defaultFontName: 'Microsoft YaHei',
    defaultColor: options.color ?? '#18324a',
    fill,
    lineHeight,
    paragraphSpace: 0,
    textType: options.textType ?? (top < 120 ? 'title' : 'content'),
    vAlign: 'middle',
  };
}

function roundedShape(
  id: string,
  left: number,
  top: number,
  width: number,
  height: number,
  fill: string,
  radius = 16,
): PPTShapeElement {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  return {
    id,
    type: 'shape',
    left,
    top,
    width,
    height,
    rotate: 0,
    viewBox: [width, height],
    path: `M ${r} 0 H ${width - r} Q ${width} 0 ${width} ${r} V ${height - r} Q ${width} ${height} ${width - r} ${height} H ${r} Q 0 ${height} 0 ${height - r} V ${r} Q 0 0 ${r} 0 Z`,
    fixedRatio: false,
    fill,
  };
}

function subjectLabel(subject: MiraFormalCourseSubject): string {
  return { chinese: '语文', math: '数学', english: '英语' }[subject];
}

function openingSlideContent(spec: FormalCoursewareSpec): GeneratedSceneContent {
  return {
    elements: [
      roundedShape('opening-accent', 54, 48, 10, 430, '#2d6cdf', 5),
      textElement(
        'slide-kicker',
        `小学一年级 · ${subjectLabel(spec.course.subject)}`,
        86,
        58,
        430,
        38,
        18,
        undefined,
        { color: '#2d5ba8', fontWeight: 800, textType: 'subtitle' },
      ),
      textElement('slide-title', spec.course.title, 84, 108, 510, 126, 48, undefined, {
        fontWeight: 900,
        lineHeight: 1.15,
      }),
      textElement('slide-lead', spec.course.objective, 86, 246, 500, 94, 24, undefined, {
        color: '#36516b',
        fontWeight: 700,
        lineHeight: 1.5,
      }),
      roundedShape('opening-question-bg', 632, 86, 302, 296, '#ffffff', 18),
      textElement('opening-question-label', '今天先想一想', 668, 112, 232, 42, 18, undefined, {
        color: '#9a5b12',
        fontWeight: 800,
        align: 'center',
        textType: 'subtitle',
      }),
      textElement('opening-question', spec.intro, 664, 164, 238, 160, 27, undefined, {
        align: 'center',
        fontWeight: 850,
        lineHeight: 1.45,
      }),
      textElement(
        'opening-path',
        '看一看   →   想一想   →   试一试',
        120,
        414,
        760,
        52,
        22,
        '#dfeafd',
        {
          align: 'center',
          color: '#244f98',
          fontWeight: 850,
        },
      ),
    ],
    background: { type: 'solid', color: '#f4f8ff' },
  };
}

function teachingSlideContent(spec: FormalCoursewareSpec): GeneratedSceneContent {
  const points = spec.teach.keyPoints.slice(0, 3);
  return {
    elements: [
      textElement('slide-kicker', '发现方法', 68, 42, 200, 36, 17, undefined, {
        color: '#276b63',
        fontWeight: 850,
        textType: 'subtitle',
      }),
      textElement('slide-title', spec.teach.title, 66, 78, 868, 76, 40, undefined, {
        fontWeight: 900,
      }),
      roundedShape('teach-lead-bg', 66, 170, 868, 118, '#e6f5f2', 16),
      textElement('slide-lead', spec.teach.sayText, 96, 184, 808, 90, 24, undefined, {
        color: '#1d514b',
        fontWeight: 760,
        lineHeight: 1.45,
      }),
      ...points.flatMap((point, index) => {
        const left = 66 + index * 294;
        return [
          roundedShape(
            `slide-point-bg-${index + 1}`,
            left,
            324,
            272,
            148,
            index === 1 ? '#fff2d8' : '#edf2ff',
            16,
          ),
          roundedShape(
            `slide-point-number-${index + 1}`,
            left + 18,
            344,
            42,
            42,
            index === 1 ? '#d89020' : '#376fcb',
            21,
          ),
          textElement(
            `slide-point-index-${index + 1}`,
            String(index + 1),
            left + 18,
            344,
            42,
            42,
            20,
            undefined,
            {
              align: 'center',
              color: '#ffffff',
              fontWeight: 900,
              textType: 'itemNumber',
            },
          ),
          textElement(`slide-point-${index + 1}`, point, left + 72, 338, 180, 112, 21, undefined, {
            fontWeight: 820,
            lineHeight: 1.4,
            textType: 'item',
          }),
        ];
      }),
    ],
    background: { type: 'solid', color: '#fbfdfc' },
  };
}

function workedExampleSlideContent(spec: FormalCoursewareSpec): GeneratedSceneContent {
  return {
    elements: [
      textElement('slide-kicker', '老师示范', 68, 42, 200, 36, 17, undefined, {
        color: '#765019',
        fontWeight: 850,
        textType: 'subtitle',
      }),
      textElement('slide-title', '把方法用在一道题里', 66, 78, 868, 76, 40, undefined, {
        fontWeight: 900,
      }),
      roundedShape('demo-question-bg', 66, 176, 372, 286, '#fff3db', 16),
      textElement('demo-question-label', '先读题', 96, 198, 130, 38, 18, undefined, {
        color: '#8a570b',
        fontWeight: 850,
        textType: 'subtitle',
      }),
      textElement('demo-question', spec.demo.prompt, 96, 244, 312, 176, 27, undefined, {
        fontWeight: 850,
        lineHeight: 1.45,
      }),
      textElement('demo-arrow', '→', 454, 280, 70, 64, 42, undefined, {
        align: 'center',
        color: '#39736c',
        fontWeight: 900,
      }),
      roundedShape('demo-thinking-bg', 540, 176, 394, 286, '#e7f5f2', 16),
      textElement('demo-thinking-label', '这样想', 570, 198, 140, 38, 18, undefined, {
        color: '#276b63',
        fontWeight: 850,
        textType: 'subtitle',
      }),
      textElement('demo-hint', spec.demo.hint, 570, 242, 334, 74, 22, undefined, {
        color: '#24554f',
        fontWeight: 850,
        lineHeight: 1.4,
      }),
      textElement('demo-explanation', spec.demo.explanation, 570, 320, 334, 116, 20, undefined, {
        color: '#36516b',
        fontWeight: 700,
        lineHeight: 1.45,
      }),
    ],
    background: { type: 'solid', color: '#fffdf8' },
  };
}

function guidedSlideContent(spec: FormalCoursewareSpec): GeneratedSceneContent {
  return {
    elements: [
      textElement('slide-kicker', '一起试一试', 68, 42, 200, 36, 17, undefined, {
        color: '#315d9d',
        fontWeight: 850,
        textType: 'subtitle',
      }),
      textElement('slide-title', '先找方法，再动手', 66, 78, 868, 76, 40, undefined, {
        fontWeight: 900,
      }),
      textElement(
        'slide-lead',
        '两道练习都先读清题目，再选择刚才学到的方法。',
        68,
        154,
        864,
        58,
        22,
        undefined,
        {
          color: '#45617f',
          fontWeight: 730,
        },
      ),
      ...spec.guided.flatMap((question, index) => {
        const left = 66 + index * 444;
        return [
          roundedShape(
            `guided-hint-bg-${index + 1}`,
            left,
            232,
            420,
            194,
            index === 0 ? '#eaf1ff' : '#e8f6f1',
            16,
          ),
          textElement(
            `guided-hint-label-${index + 1}`,
            `线索 ${index + 1}`,
            left + 28,
            252,
            110,
            36,
            17,
            undefined,
            {
              color: index === 0 ? '#315d9d' : '#276b63',
              fontWeight: 850,
              textType: 'subtitle',
            },
          ),
          textElement(
            `guided-hint-${index + 1}`,
            question.hint,
            left + 28,
            294,
            364,
            106,
            24,
            undefined,
            {
              fontWeight: 830,
              lineHeight: 1.45,
              textType: 'item',
            },
          ),
        ];
      }),
      textElement(
        'guided-path',
        '读题   →   找方法   →   说理由',
        166,
        458,
        668,
        50,
        21,
        '#dfeafd',
        {
          align: 'center',
          color: '#244f98',
          fontWeight: 850,
        },
      ),
    ],
    background: { type: 'solid', color: '#f8fbff' },
  };
}

function independentSlideContent(spec: FormalCoursewareSpec): GeneratedSceneContent {
  const checks = ['读清题目', '自己作答', '完成后检查'];
  return {
    elements: [
      textElement('slide-kicker', '独立练习前', 68, 42, 200, 36, 17, undefined, {
        color: '#6b4d8f',
        fontWeight: 850,
        textType: 'subtitle',
      }),
      textElement('slide-title', '把方法装进自己的工具箱', 66, 78, 868, 76, 40, undefined, {
        fontWeight: 900,
      }),
      roundedShape('recap-bg', 66, 178, 482, 286, '#f1edfa', 16),
      textElement('recap-label', '先说一遍方法', 98, 204, 190, 38, 18, undefined, {
        color: '#6b4d8f',
        fontWeight: 850,
        textType: 'subtitle',
      }),
      textElement('slide-lead', spec.recap, 98, 252, 418, 170, 26, undefined, {
        color: '#493663',
        fontWeight: 820,
        lineHeight: 1.5,
      }),
      ...checks.flatMap((check, index) => [
        roundedShape(`check-dot-${index + 1}`, 594, 194 + index * 88, 48, 48, '#2d6cdf', 24),
        textElement(`check-index-${index + 1}`, '✓', 594, 194 + index * 88, 48, 48, 24, undefined, {
          align: 'center',
          color: '#ffffff',
          fontWeight: 900,
          textType: 'itemNumber',
        }),
        textElement(`check-${index + 1}`, check, 662, 190 + index * 88, 250, 56, 24, undefined, {
          fontWeight: 850,
          textType: 'item',
        }),
      ]),
    ],
    background: { type: 'solid', color: '#fcfbff' },
  };
}

function runtimeQuestion(question: FormalQuestion): QuizQuestion {
  const runtimeType =
    question.type === 'single_choice'
      ? 'single'
      : question.type === 'sequence'
        ? 'multiple'
        : 'short_answer';
  return {
    id: question.id,
    type: runtimeType,
    question: question.prompt,
    ...(question.choices
      ? {
          options: question.choices.map((choice) => ({
            value: choice.id,
            label: choice.label,
          })),
        }
      : {}),
    answer: [],
    hasAnswer: false,
    points: 1,
  };
}

function widgetConfigScript(config: WidgetConfigBase): string {
  return `<script type="application/json" id="widget-config">${scriptJson(config)}</script>`;
}

function highlightScript(): string {
  return `<script>window.addEventListener('message',function(event){const data=event.data;if(data&&data.type==='HIGHLIGHT_ELEMENT'){const target=document.getElementById(data.target);if(target){target.classList.add('mira-highlight');}}});</script>`;
}

function simulationContent(spec: FormalCoursewareSpec): GeneratedSceneContent {
  const phases = [spec.teach.keyPoints[0] || spec.teach.title, spec.demo.hint, spec.recap];
  const config: WidgetConfigBase = {
    type: 'simulation',
    concept: spec.course.skillId,
    description: `按步骤观察、练习并检查《${spec.course.title}》的方法。`,
    variables: [
      { name: 'step', label: '学习步骤', min: 1, max: 3, default: 1, step: 1, unit: '步' },
    ],
    presets: [
      { name: '先观察', variables: { step: 1 } },
      { name: '再练习', variables: { step: 2 } },
      { name: '会检查', variables: { step: 3 } },
    ],
  };
  const phaseJson = scriptJson(phases);
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
*{box-sizing:border-box}body{margin:0;font-family:"Microsoft YaHei",system-ui,sans-serif;background:#f4faf8;color:#17324a}.app{max-width:920px;margin:auto;padding:26px 30px}header{display:flex;align-items:end;justify-content:space-between;gap:24px}h1{margin:0;font-size:34px;line-height:1.2}header p{max-width:360px;margin:0;color:#49657b;font-size:17px;line-height:1.5}.stepper{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:24px 0 16px;padding:0;list-style:none}.stepper li{display:flex;align-items:center;gap:9px;padding:11px 14px;border-radius:12px;color:#587184;background:#e4eeeb;font-weight:800}.stepper b{display:grid;width:30px;height:30px;place-items:center;border-radius:50%;background:#fff}.stepper li.is-current{color:#1d514b;background:#cceae4}.studio{display:grid;grid-template-columns:180px 1fr;gap:22px;align-items:stretch;padding:24px;border-radius:16px;background:#fff}.control{display:flex;flex-direction:column;justify-content:center}.control label{font-size:17px;font-weight:800}.control input{width:100%;margin:18px 0;accent-color:#2e9187}.step-number{display:flex;align-items:baseline;gap:6px;color:#2e9187}.step-number output{font-size:58px;font-weight:900;line-height:1}.step-number span{font-size:16px;font-weight:800}.result{display:flex;min-height:210px;flex-direction:column;justify-content:center;padding:28px;border-radius:14px;background:#eaf6f3}.result small{color:#2a6a62;font-size:15px;font-weight:850}.result p{margin:12px 0 0;font-size:28px;font-weight:850;line-height:1.5}.mira-highlight{outline:5px solid #f2a85b;outline-offset:5px;transition:outline .22s ease}@media(max-width:680px){.app{padding:18px}header{align-items:start;flex-direction:column}.stepper{grid-template-columns:1fr}.studio{grid-template-columns:1fr}.result{min-height:150px}}@media(prefers-reduced-motion:reduce){.mira-highlight{transition:none}}
</style></head><body><main class="app"><header><h1>${escapeHtml(spec.course.title)} · 方法实验室</h1><p>拖动学习步骤，观察同一个方法怎样从理解走向独立使用。</p></header><ol class="stepper" aria-label="学习步骤"><li data-step="1"><b>1</b>先观察</li><li data-step="2"><b>2</b>再练习</li><li data-step="3"><b>3</b>会检查</li></ol><section class="studio"><div class="control"><label for="step-control">选择学习步骤</label><input id="step-control" data-var="step" type="range" min="1" max="3" step="1" value="1"><div class="step-number"><output id="step-output">1</output><span>/ 3</span></div></div><article class="result" aria-live="polite"><small id="step-label">先观察</small><p id="step-result"></p></article></section></main>${widgetConfigScript(config)}<script>const phases=${phaseJson};const labels=['先观察','再练习','会检查'];const stepControl=document.getElementById('step-control');const stepOutput=document.getElementById('step-output');const stepLabel=document.getElementById('step-label');const stepResult=document.getElementById('step-result');const markers=Array.from(document.querySelectorAll('[data-step]'));function renderStep(){const index=Number(stepControl.value)-1;stepOutput.textContent=String(index+1);stepLabel.textContent=labels[index];stepResult.textContent=phases[index];markers.forEach(function(marker,markerIndex){marker.classList.toggle('is-current',markerIndex===index);});}stepControl.addEventListener('input',renderStep);renderStep();</script>${highlightScript()}</body></html>`;
  return { html, widgetType: 'simulation', widgetConfig: config };
}

function gameContent(spec: FormalCoursewareSpec): GeneratedSceneContent {
  const levels = spec.teach.keyPoints.length ? spec.teach.keyPoints : [spec.teach.title];
  const config: WidgetConfigBase = {
    type: 'game',
    gameType: 'mastery_steps',
    description: `逐关说出《${spec.course.title}》的方法并完成自查。`,
    gameConfig: {
      controls: ['challenge-button', 'retry-button'],
      targets: [{ id: 'mastery-target', type: 'learning-checkpoint', label: '本课方法' }],
      initialConditions: { score: 0, level: 1, progress: 0 },
      successCondition: '完成全部方法关卡',
      levels: levels.map((point, index) => ({
        id: `level-${index + 1}`,
        targetId: 'mastery-target',
        label: `第${index + 1}关`,
        description: point,
        requiredScore: (index + 1) * 10,
      })),
    },
    scoring: { completionPoints: 10, levelPoints: 10 },
    achievements: [
      {
        id: 'method-mastered',
        name: '方法小老师',
        description: '完成全部方法关卡。',
        points: 10,
        targetId: 'mastery-target',
      },
    ],
  };
  const levelsJson = scriptJson(levels);
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
*{box-sizing:border-box}body{margin:0;font-family:"Microsoft YaHei",system-ui,sans-serif;background:#fff8ed;color:#29364a}.app{max-width:900px;margin:auto;padding:26px 30px}header{display:flex;align-items:start;justify-content:space-between;gap:24px}h1{margin:0;font-size:34px;line-height:1.2}header p{max-width:330px;margin:0;color:#6f604a;font-size:17px;line-height:1.5}.progress-shell{height:18px;margin:24px 0 10px;overflow:hidden;border-radius:999px;background:#eadfcd}.progress-fill{height:100%;width:0;border-radius:inherit;background:#2e9187;transition:width .22s ease}.hud{display:flex;justify-content:space-between;color:#6f604a;font-size:15px;font-weight:800}.challenge-stage{display:grid;grid-template-columns:140px 1fr;gap:22px;align-items:center;min-height:248px;margin:18px 0;padding:28px;border-radius:16px;background:#fff}.level-orb{display:grid;width:118px;height:118px;place-items:center;border-radius:50%;color:#fff;background:#d88d25}.level-orb span{display:block;font-size:15px;font-weight:800;text-align:center}.level-orb strong{display:block;font-size:44px;line-height:1}.target small{color:#8a5b17;font-size:15px;font-weight:850}.target p{margin:10px 0 0;font-size:29px;font-weight:880;line-height:1.45}.feedback{min-height:28px;margin-top:12px;color:#277167;font-size:16px;font-weight:800}.actions{display:flex;gap:12px}.actions button{min-height:52px;border:0;border-radius:12px;padding:13px 20px;font-size:17px;font-weight:850;cursor:pointer}.challenge{color:#fff;background:#2e9187}.retry{color:#443b72;background:#e9e6f7}.actions button:focus-visible{outline:4px solid #f2a85b;outline-offset:3px}.actions button:disabled{cursor:default;opacity:.52}canvas{display:block;width:100%;height:18px;margin-top:18px;border-radius:9px;background:#eadfcd}.mira-highlight{outline:5px solid #f2a85b;outline-offset:5px;transition:outline .22s ease}@media(max-width:650px){.app{padding:18px}header{flex-direction:column}.challenge-stage{grid-template-columns:1fr}.level-orb{width:92px;height:92px}.actions{flex-direction:column}}@media(prefers-reduced-motion:reduce){.progress-fill,.mira-highlight{transition:none}}
</style></head><body><main class="app"><header><h1>${escapeHtml(spec.course.title)} · 方法闯关</h1><p>先把当前方法说给自己听，再进入下一关。这里练的是表达，不替代正式答题。</p></header><div class="progress-shell" aria-hidden="true"><div id="progress-fill" class="progress-fill"></div></div><div class="hud"><span>方法关卡 <strong id="level-status">1</strong> / ${levels.length}</span><span>完成 <strong id="progress-status">0</strong>%</span></div><section class="challenge-stage"><div class="level-orb"><span>第 <strong id="level-orb-number">1</strong> 关</span></div><div id="mastery-target" class="target" aria-live="polite"><small>请说出这条方法</small><p id="target-copy"></p><div id="feedback" class="feedback"></div></div></section><div class="actions"><button id="challenge-button" class="challenge" type="button">我已经说清楚了</button><button id="retry-button" class="retry" type="button">再看一遍这条方法</button></div><canvas id="game-canvas" width="840" height="36" aria-label="闯关完成进度"></canvas></main>${widgetConfigScript(config)}<script>const levels=${levelsJson};let levelIndex=0;const levelStatus=document.getElementById('level-status');const levelOrbNumber=document.getElementById('level-orb-number');const progressStatus=document.getElementById('progress-status');const progressFill=document.getElementById('progress-fill');const targetCopy=document.getElementById('target-copy');const feedback=document.getElementById('feedback');const challengeButton=document.getElementById('challenge-button');const gameCanvas=document.getElementById('game-canvas');const gameContext=gameCanvas.getContext('2d');function renderGame(){const completed=Math.min(levelIndex,levels.length);const progress=Math.round(completed/levels.length*100);const shownIndex=Math.min(levelIndex,levels.length-1);levelStatus.textContent=String(shownIndex+1);levelOrbNumber.textContent=String(shownIndex+1);progressStatus.textContent=String(progress);progressFill.style.width=progress+'%';targetCopy.textContent=levels[shownIndex];gameContext.clearRect(0,0,gameCanvas.width,gameCanvas.height);gameContext.fillStyle='#2e9187';gameContext.fillRect(0,0,Math.round(gameCanvas.width*progress/100),gameCanvas.height);if(levelIndex>=levels.length){feedback.textContent='全部方法都说过一遍了，现在去完成正式练习。';challengeButton.textContent='闯关完成';challengeButton.disabled=true;}}challengeButton.addEventListener('click',function(){levelIndex+=1;feedback.textContent=levelIndex<levels.length?'很好，换下一条方法。':'';requestAnimationFrame(renderGame);});document.getElementById('retry-button').addEventListener('click',function(){feedback.textContent='慢一点，用自己的话再说一次。';});renderGame();</script>${highlightScript()}</body></html>`;
  return { html, widgetType: 'game', widgetConfig: config };
}

function visualizationContent(spec: FormalCoursewareSpec): GeneratedSceneContent {
  const labels = [spec.teach.title, ...spec.teach.keyPoints].slice(0, 3);
  while (labels.length < 3) labels.push(spec.course.objective);
  const config: WidgetConfigBase = {
    type: 'visualization3d',
    visualizationType: 'knowledge_blocks',
    description: `旋转知识积木，观察《${spec.course.title}》的方法关系。`,
    objects: labels.map((label, index) => ({
      id: ['concept-core', 'practice-block', 'mastery-block'][index],
      type: 'box',
      label,
      position: { x: index - 1, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      color: ['#2e9187', '#f2a85b', '#6956a8'][index],
    })),
    interactions: [
      {
        id: 'rotate-concepts',
        type: 'button',
        target: 'concept-core',
        action: 'rotate',
        label: '旋转观察',
      },
      {
        id: 'zoom-concepts',
        type: 'range',
        target: 'practice-block',
        param: 'zoom',
        label: '调整大小',
        min: 1,
        max: 2,
        step: 0.1,
      },
    ],
  };
  const labelsJson = scriptJson(labels);
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
*{box-sizing:border-box}body{margin:0;font-family:"Microsoft YaHei",system-ui,sans-serif;background:#eef4fb;color:#172b43}.app{display:grid;grid-template-columns:minmax(0,1fr) 286px;gap:18px;max-width:960px;margin:auto;padding:22px}.viewport{position:relative;min-height:470px;overflow:hidden;border-radius:16px;background:#dceafb}.viewport header{position:absolute;z-index:2;top:22px;left:26px;max-width:520px}.viewport h1{margin:0;font-size:32px;line-height:1.25}.viewport p{margin:8px 0 0;color:#405d78;font-size:16px}canvas{display:block;width:100%;height:470px}.panel{padding:22px;border-radius:16px;background:#fff}.panel h2{margin:0 0 14px;font-size:20px}.panel ol{display:grid;gap:10px;margin:0;padding:0;list-style:none}.panel li{padding:11px 12px;border-radius:10px;color:#45617a;background:#edf3f8;font-size:15px;font-weight:800}.panel li.is-active{color:#1e5f58;background:#d9eee9}.panel button{width:100%;min-height:50px;margin-top:20px;border:0;border-radius:12px;color:#fff;background:#2e9187;font-size:17px;font-weight:850;cursor:pointer}.panel button:focus-visible,.panel input:focus-visible{outline:4px solid #f2a85b;outline-offset:3px}.panel label{display:block;margin-top:20px;font-size:15px;font-weight:850}.panel input{width:100%;margin-top:10px;accent-color:#2e9187}.panel p{min-height:46px;margin:18px 0 0;color:#405d78;font-size:15px;line-height:1.5}.mira-highlight{outline:5px solid #f2a85b;outline-offset:5px;transition:outline .22s ease}@media(max-width:720px){.app{grid-template-columns:1fr;padding:14px}.viewport{min-height:360px}canvas{height:360px}.viewport header{right:20px}.panel{display:grid;grid-template-columns:1fr 1fr;gap:10px}.panel h2,.panel ol,.panel p{grid-column:1/-1}.panel button,.panel label{margin-top:4px}}@media(prefers-reduced-motion:reduce){.mira-highlight{transition:none}}
</style></head><body><main class="app"><section class="viewport"><header><h1>${escapeHtml(spec.course.title)} · 知识积木</h1><p>转动三个知识块，看本课方法怎样连在一起。</p></header><canvas id="concept-canvas" width="680" height="470" aria-label="可旋转的三组知识积木三维模型"></canvas></section><aside class="panel"><h2>三个方法块</h2><ol id="concept-list"><li>${labels.map(escapeHtml).join('</li><li>')}</li></ol><button id="rotate-button" type="button">旋转到下一块</button><label for="zoom-control">积木大小</label><input id="zoom-control" type="range" min="0.8" max="1.35" step="0.05" value="1"><p id="model-status" aria-live="polite">正在观察：${escapeHtml(labels[0])}</p></aside></main>${widgetConfigScript(config)}<script>const labels=${labelsJson};const canvas=document.getElementById('concept-canvas');const gl=canvas.getContext('webgl');const vertexShader=gl.createShader(gl.VERTEX_SHADER);gl.shaderSource(vertexShader,'attribute vec3 position;uniform float angle;uniform float zoom;uniform vec3 offset;void main(){float cy=cos(angle),sy=sin(angle),cx=cos(.45),sx=sin(.45);vec3 y=vec3(position.x*cy-position.z*sy,position.y,position.x*sy+position.z*cy);vec3 p=vec3(y.x,y.y*cx-y.z*sx,y.y*sx+y.z*cx)+offset;gl_Position=vec4(p.x*.26*zoom,p.y*.34*zoom,p.z*.08,1.0);}');gl.compileShader(vertexShader);const fragmentShader=gl.createShader(gl.FRAGMENT_SHADER);gl.shaderSource(fragmentShader,'precision mediump float;uniform vec3 color;void main(){gl_FragColor=vec4(color,1.0);}');gl.compileShader(fragmentShader);const program=gl.createProgram();gl.attachShader(program,vertexShader);gl.attachShader(program,fragmentShader);gl.linkProgram(program);gl.useProgram(program);const vertices=new Float32Array([-.5,-.5,.5,.5,-.5,.5,.5,.5,.5,-.5,-.5,.5,.5,.5,.5,-.5,.5,.5,-.5,-.5,-.5,-.5,.5,-.5,.5,.5,-.5,-.5,-.5,-.5,.5,.5,-.5,.5,-.5,-.5,-.5,-.5,-.5,.5,-.5,.5,.5,-.5,-.5,-.5,.5,.5,.5,-.5,-.5,-.5,-.5,-.5,.5,-.5,-.5,.5,.5,-.5,-.5,-.5,.5,.5,-.5,.5,.5,.5,.5,-.5,.5,-.5,-.5,-.5,-.5,-.5,.5,-.5,.5,.5,-.5,-.5,-.5,.5,.5,-.5,.5,-.5,-.5,-.5,.5,-.5,.5,.5,.5,.5,-.5,.5,-.5,-.5,-.5,-.5,.5,-.5,-.5,.5,.5,-.5,.5,.5,-.5,-.5,-.5,-.5,.5,.5,-.5,.5,.5,-.5,.5,-.5]);const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);const position=gl.getAttribLocation(program,'position');gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,3,gl.FLOAT,false,0,0);const angleLocation=gl.getUniformLocation(program,'angle');const zoomLocation=gl.getUniformLocation(program,'zoom');const offsetLocation=gl.getUniformLocation(program,'offset');const colorLocation=gl.getUniformLocation(program,'color');const modelStatus=document.getElementById('model-status');const zoomControl=document.getElementById('zoom-control');const listItems=Array.from(document.querySelectorAll('#concept-list li'));const offsets=[-1.9,0,1.9];const colors=[[.18,.57,.53],[.95,.58,.22],[.42,.34,.66]];let rotation=0;let zoom=1;let active=0;gl.enable(gl.DEPTH_TEST);function renderModel(){gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(.86,.92,.98,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniform1f(zoomLocation,zoom);offsets.forEach(function(x,index){gl.uniform1f(angleLocation,rotation+index*.22);gl.uniform3f(offsetLocation,x,0,0);gl.uniform3fv(colorLocation,colors[index]);gl.drawArrays(gl.TRIANGLES,0,36);});listItems.forEach(function(item,index){item.classList.toggle('is-active',index===active);});modelStatus.textContent='正在观察：'+labels[active];}document.getElementById('rotate-button').addEventListener('click',function(){active=(active+1)%labels.length;rotation+=.42;requestAnimationFrame(renderModel);});zoomControl.addEventListener('input',function(){zoom=Number(zoomControl.value);requestAnimationFrame(renderModel);});renderModel();</script>${highlightScript()}</body></html>`;
  return { html, widgetType: 'visualization3d', widgetConfig: config };
}

function outline(
  order: number,
  type: SceneOutline['type'],
  title: string,
  description: string,
  keyPoints: string[],
  widgetType?: 'simulation' | 'game' | 'visualization3d',
): SceneOutline {
  return {
    id: `mira-formal-scene-${String(order + 1).padStart(2, '0')}`,
    type,
    title,
    description,
    keyPoints,
    teachingObjective: description,
    estimatedDuration: 60,
    order,
    languageNote: '使用适合小学生的简短表达，不泄露正式练习答案。',
    ...(widgetType ? { widgetType, widgetOutline: { concept: description } } : {}),
    ...(type === 'quiz'
      ? { quizConfig: { questionCount: 2, difficulty: 'easy', questionTypes: ['single', 'text'] } }
      : {}),
  };
}

function speech(order: number, text: string): Action {
  return {
    id: `mira-formal-speech-${String(order + 1).padStart(2, '0')}`,
    type: 'speech',
    title: '课堂讲解',
    text,
  };
}

function spotlight(order: number, elementId: string): Action {
  return {
    id: `mira-formal-spotlight-${String(order + 1).padStart(2, '0')}`,
    type: 'spotlight',
    elementId,
  };
}

export function buildMiraFormalCompiledDraft(
  input: GenerateClassroomInput,
  classroomId = nanoid(10),
  artifactTimestamp = Date.now(),
  preparedSpec?: FormalCoursewareSpec,
): {
  stage: Stage;
  scenes: Scene[];
  formalAudioContext: { buildItemId: string; subject: MiraFormalCourseSubject };
} {
  const spec = preparedSpec || parseFormalCoursewareSpec(input);
  if (spec.progressiveLesson) throw new Error('FORMAL_PROGRESSIVE_PROFESSIONAL_CLASSROOM_REQUIRED');
  const stage: Stage = {
    id: classroomId,
    name: spec.course.title,
    description: spec.course.objective,
    languageDirective:
      spec.course.subject === 'english'
        ? '使用简体中文讲解，英语目标内容使用英语。'
        : '全程使用简体中文，句子简短，一次只要求一个学习动作。',
    style: 'interactive',
    interactiveMode: true,
    createdAt: artifactTimestamp,
    updatedAt: artifactTimestamp,
    generatedAgentConfigs: [
      {
        id: 'mira-formal-teacher',
        name: spec.teacher.name,
        role: 'teacher',
        persona: '耐心讲解、先教后练，并引导学生说出思考过程。',
        avatar: spec.teacher.avatar,
        color: AGENT_COLOR_PALETTE[0],
        priority: 10,
        voiceConfig: spec.teacher.voiceConfig,
      },
      ...['小问号', '会观察', '爱表达', '能检查'].map((name, index) => ({
        id: `mira-formal-peer-${index + 1}`,
        name,
        role: 'student',
        persona: '和学生一起观察、练习，并用短句交流学习方法。',
        avatar: AGENT_DEFAULT_AVATARS[(index + 1) % AGENT_DEFAULT_AVATARS.length],
        color: AGENT_COLOR_PALETTE[(index + 1) % AGENT_COLOR_PALETTE.length],
        priority: 5,
      })),
    ],
  };

  const sceneSpecs: Array<{
    outline: SceneOutline;
    content: GeneratedSceneContent;
    actions: Action[];
  }> = [
    {
      outline: outline(0, 'slide', spec.course.title, spec.course.objective, [spec.intro]),
      content: openingSlideContent(spec),
      actions: [spotlight(0, 'opening-question'), speech(0, spec.intro)],
    },
    {
      outline: outline(1, 'slide', spec.teach.title, spec.course.objective, spec.teach.keyPoints),
      content: teachingSlideContent(spec),
      actions: [
        spotlight(1, spec.teach.keyPoints.length ? 'slide-point-1' : 'slide-lead'),
        speech(1, spec.teach.sayText),
        {
          id: 'mira-formal-discussion-01',
          type: 'discussion',
          topic: `说一说《${spec.teach.title}》最重要的方法`,
          agentId: 'mira-formal-peer-1',
        },
      ],
    },
    {
      outline: outline(2, 'slide', '老师示范', spec.demo.prompt, [spec.demo.hint]),
      content: workedExampleSlideContent(spec),
      actions: [
        spotlight(2, 'demo-question'),
        speech(2, `${spec.demo.prompt} ${spec.demo.hint} ${spec.demo.explanation}`),
        {
          id: 'mira-formal-discussion-02',
          type: 'discussion',
          topic: '说一说示范题使用了什么方法',
          agentId: 'mira-formal-peer-2',
        },
      ],
    },
    {
      outline: outline(
        3,
        'slide',
        '跟着方法练',
        '先读题，再选择合适的方法。',
        spec.guided.map((item) => item.hint),
      ),
      content: guidedSlideContent(spec),
      actions: [
        spotlight(3, 'guided-hint-1'),
        speech(3, '接下来跟着方法练习。先认真读题，再根据提示想一想。'),
      ],
    },
    {
      outline: outline(4, 'slide', '独立练习前检查', spec.recap, [
        '读清题目',
        '自己作答',
        '完成后检查',
      ]),
      content: independentSlideContent(spec),
      actions: [spotlight(4, 'slide-lead'), speech(4, `${spec.recap} 下面请独立完成练习。`)],
    },
    {
      outline: outline(
        5,
        'quiz',
        '引导练习',
        '在提示支持下完成两道练习。',
        spec.guided.map((item) => item.skill),
      ),
      content: { questions: spec.guided.map(runtimeQuestion) },
      actions: [speech(5, '现在完成两道引导练习。可以使用刚才学到的方法，不着急。')],
    },
    {
      outline: outline(
        6,
        'quiz',
        '独立检测',
        '独立完成两道检测题。',
        spec.independent.map((item) => item.skill),
      ),
      content: { questions: spec.independent.map(runtimeQuestion) },
      actions: [speech(6, '现在请独立完成两道检测题。这里不会提前显示答案。')],
    },
    {
      outline: outline(
        7,
        'interactive',
        '方法模拟',
        '按步骤观察方法怎样使用。',
        spec.teach.keyPoints,
        'simulation',
      ),
      content: simulationContent(spec),
      actions: [
        {
          id: 'mira-formal-widget-highlight-01',
          type: 'widget_highlight',
          target: 'step-control',
        },
        speech(7, '拖动学习步骤控件，依次观察、练习和检查。'),
      ],
    },
    {
      outline: outline(
        8,
        'interactive',
        '方法闯关',
        '逐关说出本课方法。',
        spec.teach.keyPoints,
        'game',
      ),
      content: gameContent(spec),
      actions: [
        {
          id: 'mira-formal-widget-highlight-02',
          type: 'widget_highlight',
          target: 'mastery-target',
        },
        speech(8, '点击闯关按钮，每过一关就说出一种本课方法。'),
      ],
    },
    {
      outline: outline(
        9,
        'interactive',
        '知识积木',
        '旋转和缩放知识积木，回顾方法关系。',
        spec.teach.keyPoints,
        'visualization3d',
      ),
      content: visualizationContent(spec),
      actions: [
        {
          id: 'mira-formal-widget-highlight-03',
          type: 'widget_highlight',
          target: 'concept-canvas',
        },
        speech(9, `${spec.recap} 请旋转知识积木，再说出你已经学会的方法。`),
      ],
    },
  ];

  const scenes = sceneSpecs.map((item) => {
    const scene = buildCompleteScene(item.outline, item.content, item.actions, classroomId, {
      sceneId: `${classroomId}-${item.outline.id}`,
    });
    if (!scene) throw new Error(`FORMAL_COMPILED_SCENE_INVALID:${item.outline.id}`);
    const stableScene = {
      ...scene,
      createdAt: artifactTimestamp,
      updatedAt: artifactTimestamp,
    } as Scene;
    if (stableScene.type === 'slide' && stableScene.content.type === 'slide') {
      stableScene.content = {
        ...stableScene.content,
        canvas: {
          ...stableScene.content.canvas,
          id: `${stableScene.id}-canvas`,
        },
      };
    }
    return stableScene;
  });
  return {
    stage,
    scenes,
    formalAudioContext: { buildItemId: spec.buildItemId, subject: spec.course.subject },
  };
}

function deterministicFormalArtifactIdentity(runtimeRequestId: string): {
  classroomId: string;
  artifactTimestamp: number;
} {
  const digest = createHash('sha256').update(runtimeRequestId).digest('hex');
  return {
    classroomId: `mfc_${digest.slice(0, 24)}`,
    // PersistedClassroomData.createdAt remains the real wall-clock time. These
    // in-artifact timestamps are fixed so a safe replay has the same content
    // hash and therefore reuses the same Qwen request identities.
    artifactTimestamp: Date.UTC(2026, 0, 1),
  };
}

export async function generateMiraFormalCompiledClassroom(
  input: GenerateClassroomInput,
  options: {
    baseUrl: string;
    onProgress?: (progress: ClassroomGenerationProgress) => Promise<void> | void;
  },
): Promise<GenerateClassroomResult> {
  await options.onProgress?.({
    step: 'generating_outlines',
    progress: 25,
    message: 'Compiling the locked OpenMAIC courseware artifact',
    scenesGenerated: 0,
    totalScenes: 10,
  });
  const spec = parseFormalCoursewareSpec(input);
  const identity = deterministicFormalArtifactIdentity(spec.runtimeRequestId);
  const { stage, scenes, formalAudioContext } = buildMiraFormalCompiledDraft(
    input,
    identity.classroomId,
    identity.artifactTimestamp,
    spec,
  );
  await options.onProgress?.({
    step: 'generating_scenes',
    progress: 45,
    message: 'Compiled 10 classroom scenes with zero model calls',
    scenesGenerated: scenes.length,
    totalScenes: 10,
  });
  await options.onProgress?.({
    step: 'generating_tts',
    progress: 50,
    message: 'Generating and validating formal classroom audio inside OpenMAIC',
    scenesGenerated: scenes.length,
    totalScenes: 10,
  });
  const formalAudio: MiraFormalAudioLifecycleReceipt = await completeMiraFormalAudioLifecycle(
    {
      ...formalAudioContext,
      stage,
      scenes,
    },
    undefined,
    {
      onProgress: async ({ phase, completed, total }) => {
        const completedWork = (completed - 1) * 2 + (phase === 'tts' ? 1 : 2);
        await options.onProgress?.({
          step: 'generating_tts',
          progress: 50 + Math.floor((completedWork / (total * 2)) * 44),
          message:
            phase === 'tts'
              ? `Generated and verified formal audio ${completed}/${total}`
              : `Validated formal ASR round trip ${completed}/${total}`,
          scenesGenerated: scenes.length,
          totalScenes: 10,
        });
      },
    },
  );
  await options.onProgress?.({
    step: 'generating_tts',
    progress: 95,
    message: 'Validated 10 formal TTS assets and 10 ASR round trips',
    scenesGenerated: scenes.length,
    totalScenes: 10,
  });
  await options.onProgress?.({
    step: 'persisting',
    progress: 98,
    message: 'Persisting the compiled classroom',
    scenesGenerated: scenes.length,
    totalScenes: 10,
  });
  const persisted = await persistClassroom({ id: stage.id, stage, scenes }, options.baseUrl);
  await options.onProgress?.({
    step: 'completed',
    progress: 100,
    message: 'OpenMAIC classroom compilation completed without another model generation',
    scenesGenerated: scenes.length,
    totalScenes: 10,
  });
  return {
    id: persisted.id,
    url: persisted.url,
    stage,
    scenes,
    scenesCount: scenes.length,
    createdAt: persisted.createdAt,
    formalAudio,
  };
}
