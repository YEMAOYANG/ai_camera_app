import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentMessage, AgentTool } from '@earendil-works/pi-agent-core';
import type { AgentConfig } from '@/lib/orchestration/registry/types';
import type { StatelessChatRequest, StatelessEvent } from '@/lib/types/chat';

const mocks = vi.hoisted(() => ({
  buildAgent: vi.fn(),
  runNativeChild: vi.fn(),
  createCallLlmStreamFn: vi.fn(),
  transport: vi.fn(),
}));

vi.mock('@/lib/agent/runtime/build-agent', () => ({ buildAgent: mocks.buildAgent }));
vi.mock('@/lib/agent/runtime/run-native-child', () => ({
  runNativeChild: mocks.runNativeChild,
}));
vi.mock('@/lib/agent/runtime/stream-fn', () => ({
  createCallLlmStreamFn: mocks.createCallLlmStreamFn,
}));

import { runPiDirectorLoop } from '@/lib/chat/pi/director-loop';

const IDENTITY_VERSION = 'mira.classroom-speaker-identity.v1';
const LEARNER_TEXT = '乐乐的例子让我发现，分母表示整体分成几份，分子表示占几份。';
const OLD_TEACHER_TEXT = '对，乐乐说到点上了。';
const TEACHER_OUTPUT = '你说得对，要同时看分子和分母。';

const teacher: AgentConfig = {
  id: 'mira-formal-teacher',
  name: '小数老师',
  role: 'teacher',
  persona: '围绕原课件讨论给学生反馈。',
  avatar: '',
  color: '#425CBA',
  priority: 100,
  allowedActions: [],
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  isDefault: false,
};

function savedDiscussionBody(): StatelessChatRequest {
  return {
    messages: [
      {
        id: 'saved-teacher-reply',
        role: 'assistant',
        parts: [{ type: 'text', text: OLD_TEACHER_TEXT }],
        metadata: { agentId: teacher.id },
      },
      {
        id: 'real-child-reply',
        role: 'user',
        parts: [{ type: 'text', text: LEARNER_TEXT }],
        // A display name matching a virtual classmate must not override role.
        metadata: { senderName: '乐乐', originalRole: 'user' },
      },
    ],
    config: {
      agentIds: [teacher.id],
      agentConfigs: [teacher],
      sessionType: 'discussion',
      triggerAgentId: teacher.id,
      discussionTopic: '分子和分母的关系',
      discussionPrompt: '请乐乐说说他只看分子、忘了看分母时会怎么错。',
    },
    storeState: {
      stage: { id: 'stage-identity', name: '分数与百分数', createdAt: 1, updatedAt: 2 },
      scenes: [
        {
          id: 'scene-p3',
          stageId: 'stage-identity',
          title: '观察分数',
          order: 0,
          type: 'slide',
          content: { type: 'slide', canvas: { elements: [] } as never },
        },
      ],
      currentSceneId: 'scene-p3',
      mode: 'autonomous',
      whiteboardOpen: false,
    },
    apiKey: '',
  } as StatelessChatRequest;
}

type CapturedContext = {
  systemPrompt: string;
  history: AgentMessage[];
  tools: AgentTool[];
};

function textOf(message: AgentMessage): string {
  if (!('content' in message)) return '';
  return typeof message.content === 'string'
    ? message.content
    : message.content
        .filter((part) => part.type === 'text')
        .map((part) => ('text' in part ? part.text : ''))
        .join('');
}

function expectIdentityContext(context: CapturedContext, required: boolean) {
  const user = context.history.find((message) => message.role === 'user');
  const priorTeacher = context.history.find((message) => message.role === 'assistant');
  expect(user).toBeDefined();
  expect(priorTeacher).toBeDefined();

  if (required) {
    expect(context.systemPrompt).toContain(IDENTITY_VERSION);
    expect(context.systemPrompt).toContain('Address the real learner directly as “你”');
    expect(context.systemPrompt).toContain('Prior teacher messages may have misnamed the learner');
    expect(textOf(user!)).toBe('[Real learner / 真人学生]\n' + LEARNER_TEXT);
    expect(textOf(priorTeacher!)).toBe(
      '[Classroom agent / AI角色; agentId="mira-formal-teacher"]\n' + OLD_TEACHER_TEXT,
    );
  } else {
    expect(context.systemPrompt).not.toContain(IDENTITY_VERSION);
    expect(textOf(user!)).toBe(LEARNER_TEXT);
    expect(textOf(priorTeacher!)).toBe(OLD_TEACHER_TEXT);
  }
}

describe('required learner identity reaches the real Pi execution wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transport.mockImplementation(() => {
      throw new Error('Provider transport must never run in this wiring regression');
    });
    mocks.createCallLlmStreamFn.mockReturnValue(mocks.transport);
  });

  for (const mode of ['native', 'legacy'] as const) {
    for (const required of [true, false]) {
      it(`${mode}: director and teacher receive identity rules only when requiredVisibleTeaching=${required}`, async () => {
        const body = savedDiscussionBody();
        const originalBody = structuredClone(body);
        const events: StatelessEvent[] = [];
        const directorPrompt = vi.fn();
        let directorContext: CapturedContext | undefined;
        let childContext: CapturedContext | undefined;

        mocks.runNativeChild.mockImplementation(async (options) => {
          childContext = options;
          await options.onVisibleTextDelta(TEACHER_OUTPUT);
          return { status: 'completed', visibleOutput: TEACHER_OUTPUT };
        });

        mocks.buildAgent.mockImplementation((options: CapturedContext) => {
          const callAgent = options.tools.find((tool) => tool.name === 'call_agent');
          if (callAgent) {
            directorContext = options;
            return {
              // Exercise the actual director-created call_agent tool so the
              // required flag must propagate through both production layers.
              prompt: async (prompt: string) => {
                directorPrompt(prompt);
                const result = await callAgent.execute('identity-call', {
                  agentId: teacher.id,
                  instruction: '回应刚刚通过输入框回答的学生。',
                });
                expect(result).not.toMatchObject({ isError: true });
              },
              waitForIdle: async () => {},
            };
          }

          childContext = options;
          const output = JSON.stringify([{ type: 'text', content: TEACHER_OUTPUT }]);
          let subscriber: ((event: unknown) => unknown) | undefined;
          return {
            subscribe: (handler: (event: unknown) => unknown) => {
              subscriber = handler;
              return () => {};
            },
            prompt: async () => {},
            waitForIdle: async () => {
              await subscriber?.({
                type: 'message_update',
                assistantMessageEvent: { type: 'text_delta', delta: output },
              });
            },
            state: {
              messages: [{ role: 'assistant', content: [{ type: 'text', text: output }] }],
            },
          };
        });

        const signal = new AbortController().signal;
        await runPiDirectorLoop({
          body,
          agentConfigs: [teacher],
          send: async (event) => {
            events.push(event);
          },
          languageModel: {} as never,
          thinkingConfig: { mode: 'disabled', enabled: false },
          abortSignal: signal,
          signal,
          maxAgentTurns: 2,
          maxActionsPerAgent: 0,
          enableWhiteboardTools: false,
          childRuntimeMode: mode,
          requiredVisibleTeaching: required,
        });

        expect(directorContext).toBeDefined();
        expect(childContext).toBeDefined();
        expectIdentityContext(directorContext!, required);
        expectIdentityContext(childContext!, required);
        expect(directorPrompt).toHaveBeenCalledTimes(1);
        const turnPrompt = directorPrompt.mock.calls[0][0] as string;
        if (required) {
          expect(turnPrompt).toContain('Latest speaker: [Real learner / 真人学生]');
          expect(turnPrompt).toContain(
            'Original course discussion context (not the real learner identity)',
          );
          expect(turnPrompt).toContain('Latest real learner message: ' + LEARNER_TEXT);
        } else {
          expect(turnPrompt).toContain('Latest user message: ' + LEARNER_TEXT);
          expect(turnPrompt).not.toContain('[Real learner / 真人学生]');
          expect(turnPrompt).not.toContain('not the real learner identity');
        }

        expect(mocks.runNativeChild).toHaveBeenCalledTimes(mode === 'native' ? 1 : 0);
        expect(mocks.buildAgent).toHaveBeenCalledTimes(mode === 'native' ? 1 : 2);
        expect(
          events
            .filter((event) => event.type === 'text_delta')
            .map((event) => event.data.content)
            .join(''),
        ).toBe(TEACHER_OUTPUT);
        expect(events.at(-1)).toMatchObject({
          type: 'done',
          data: { totalAgents: 1, agentHadContent: true, cueUserReceived: true },
        });
        // Prompt annotations must not rewrite persisted teacher/user history.
        expect(body).toEqual(originalBody);
        expect(mocks.transport).not.toHaveBeenCalled();
      });
    }
  }
});
