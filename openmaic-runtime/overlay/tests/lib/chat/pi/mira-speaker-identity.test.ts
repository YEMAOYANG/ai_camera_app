import { describe, expect, it } from 'vitest';
import type { AgentMessage } from '@earendil-works/pi-agent-core';
import { buildUserPrompt, toHistoryMessages } from '@/lib/chat/pi/prompts';
import { withRequiredLearnerIdentity } from '@/lib/prompts/mira-classroom-speaker-identity.v1';
import type { StatelessChatRequest } from '@/lib/types/chat';

const REAL_LEARNER = '[Real learner / 真人学生]';
const AI_AGENT = '[Classroom agent / AI角色';
const oldDiscussion = '乐乐，请说说你是怎样把分数化成百分数的。';
const oldTeacherReply = '乐乐，你的想法很清楚。';
const learnerReply = '我先用分子除以分母，再乘以百分之百。';

function makeBody(messages: StatelessChatRequest['messages']): StatelessChatRequest {
  return {
    messages,
    config: {
      agentIds: ['teacher'],
      sessionType: 'discussion',
      discussionPrompt: oldDiscussion,
    },
    storeState: {
      stage: { id: 'identity-stage', name: '分数与百分数', createdAt: 0, updatedAt: 0 },
      scenes: [],
      currentSceneId: null,
      mode: 'playback',
      whiteboardOpen: false,
    },
    apiKey: '',
  };
}

function humanMessage(
  metadata?: StatelessChatRequest['messages'][number]['metadata'],
): StatelessChatRequest['messages'][number] {
  return {
    id: 'real-reply',
    role: 'user',
    parts: [{ type: 'text', text: learnerReply }],
    metadata,
  };
}

function historyText(message: AgentMessage): string {
  const content = (message as { content: string | Array<{ type: string; text?: string }> }).content;
  return typeof content === 'string'
    ? content
    : content
        .filter((part) => part.type === 'text')
        .map((part) => part.text ?? '')
        .join('\n');
}

describe('required Pi teaching keeps the real learner separate from classroom agents', () => {
  it('labels a fresh human reply even when a saved discussion and old teacher reply called someone 乐乐', () => {
    const body = makeBody([
      {
        id: 'old-teacher',
        role: 'assistant',
        parts: [{ type: 'text', text: oldTeacherReply }],
        metadata: { agentId: 'teacher' },
      },
      humanMessage(),
    ]);
    const before = structuredClone(body);
    const userPrompt = buildUserPrompt(body, true);
    const history = toHistoryMessages(body.messages, 12, true);

    expect(body.userProfile).toBeUndefined();
    expect(userPrompt).toContain(oldDiscussion);
    expect(userPrompt).toContain(`${REAL_LEARNER}`);
    expect(userPrompt).toContain(learnerReply);
    expect(history.map((message) => message.role)).toEqual(['assistant', 'user']);
    expect(historyText(history[0])).toContain(AI_AGENT);
    expect(historyText(history[0])).toContain('agentId="teacher"');
    expect(historyText(history[0])).toContain(oldTeacherReply);
    expect(historyText(history[1])).toContain(REAL_LEARNER);
    expect(historyText(history[1])).toContain(learnerReply);
    expect(historyText(history[1])).not.toContain('乐乐');
    expect(body).toEqual(before);
  });

  it('does not let a human message borrow an AI identity from sender metadata', () => {
    const body = makeBody([
      humanMessage({ senderName: '乐乐', agentId: 'peer-lele', originalRole: 'agent' }),
    ]);
    const history = toHistoryMessages(body.messages, 12, true);

    expect(history[0].role).toBe('user');
    expect(historyText(history[0])).toContain(REAL_LEARNER);
    expect(historyText(history[0])).not.toContain(AI_AGENT);
    expect(historyText(history[0])).not.toContain('乐乐');
    expect(historyText(history[0])).not.toContain('peer-lele');
    expect(buildUserPrompt(body, true)).toContain(`${REAL_LEARNER}`);
    expect(buildUserPrompt(body, true)).not.toContain('[乐乐]');
  });

  it('keeps virtual peer speech as assistant history with its agent id, distinct from the next real reply', () => {
    const body = makeBody([
      {
        id: 'peer-turn',
        role: 'assistant',
        parts: [{ type: 'text', text: '我想试试另一种方法。' }],
        metadata: { senderName: '乐乐', agentId: 'peer-lele' },
      },
      humanMessage(),
    ]);
    const history = toHistoryMessages(body.messages, null, true);

    expect(history.map((message) => message.role)).toEqual(['assistant', 'user']);
    expect(historyText(history[0])).toContain(AI_AGENT);
    expect(historyText(history[0])).toContain('agentId="peer-lele"');
    expect(historyText(history[0])).not.toContain(REAL_LEARNER);
    expect(historyText(history[0])).not.toContain('乐乐');
    expect(historyText(history[1])).toContain(REAL_LEARNER);
    expect(historyText(history[1])).not.toContain(AI_AGENT);
  });

  it('does not turn a scripted invitation or the opening turn into a human answer', () => {
    const body = makeBody([]);
    const prompt = buildUserPrompt(body, true);

    expect(prompt).toContain(oldDiscussion);
    expect(prompt).toContain('(none)');
    expect(prompt).not.toContain('Latest speaker:');
    expect(prompt).not.toContain(learnerReply);
    expect(toHistoryMessages(body.messages, 12, true)).toEqual([]);
  });

  it('preserves non-required history and latest-turn prompts', () => {
    const body = makeBody([
      {
        id: 'peer-turn',
        role: 'assistant',
        parts: [{ type: 'text', text: oldTeacherReply }],
        metadata: { agentId: 'peer-lele', senderName: '乐乐' },
      },
      humanMessage({ senderName: '乐乐' }),
    ]);
    const history = toHistoryMessages(body.messages, 12, false);

    expect(history.map((message) => message.role)).toEqual(['assistant', 'user']);
    expect(history.map(historyText)).toEqual([oldTeacherReply, learnerReply]);
    expect(buildUserPrompt(body, false)).toBe(
      [
        'Handle the latest classroom turn.',
        `Discussion context: ${oldDiscussion}`,
        `Latest user message: ${learnerReply}`,
      ].join('\n'),
    );
    expect(buildUserPrompt(body)).toBe(buildUserPrompt(body, false));
    expect(toHistoryMessages(body.messages).map(historyText)).toEqual(history.map(historyText));
  });

  it('adds the real-learner address rule at execution time without rewriting an old system prompt', () => {
    const oldSystemPrompt = '你是数学老师。' + oldDiscussion;
    const requiredPrompt = withRequiredLearnerIdentity(oldSystemPrompt, true);
    const identityRules = requiredPrompt.replace(oldSystemPrompt, '');

    expect(requiredPrompt).toContain(oldSystemPrompt);
    expect(identityRules).toContain(REAL_LEARNER);
    expect(identityRules).toContain('Address the real learner directly as “你”');
    expect(identityRules).toContain('Do not infer a personal name');
    expect(identityRules).toContain('Prior teacher messages may have misnamed the learner');
    expect(requiredPrompt).not.toBe(oldSystemPrompt);
    expect(withRequiredLearnerIdentity(oldSystemPrompt, false)).toBe(oldSystemPrompt);
  });
});
