import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';
import * as registry from '@/lib/server/mira-textbook-pinyin-pronunciation';
import { assertMiraFormalTtsRequest, MiraFormalAudioError } from '@/lib/server/mira-formal-audio';

const version = 'mira.textbook.pinyin-garden4-ssml.v1';
const checksum = 'd3c08335bc9137633bba84d2d338c2dc23d9509bf6a923dab1ded03619f235a2';
const policy = JSON.parse(readFileSync(fileURLToPath(new URL(
  '../../../../../backend/content/textbook_pinyin_pronunciation_garden4.v1.json', import.meta.url,
)), 'utf8'));
const prepare = registry.prepareMiraTextbookPinyinPronunciation;
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const contrasts = [
  ['yǎn', 'yan3'], ['yuǎn', 'yuan3'], ['yīn', 'yin1'], ['yīng', 'ying1'],
  ['jiǎn', 'jian3'], ['juǎn', 'juan3'], ['zuān', 'zuan1'], ['zhuān', 'zhuan1'],
  ['chán', 'chan2'], ['chuán', 'chuan2'], ['chuáng', 'chuang2'],
] as const;
const initials = 'b p m f d t n l g k h j q x zh ch sh r z c s y w'.split(' ');
const finals = 'a o e i u ü ai ei ui ao ou iu ie üe er an en in un ün ang eng ing ong'.split(' ');
const whole = 'zhi chi shi ri zi ci si yi wu yu ye yue yuan yin yun ying'.split(' ');

describe('Garden four exact scoped pronunciation registration', () => {
  it('matches the Python policy and leaves perceptual/formal approval pending', () => {
    expect(registry.MIRA_TEXTBOOK_PINYIN_GARDEN4_PRONUNCIATION_POLICY).toEqual(policy);
    expect(registry.MIRA_TEXTBOOK_PINYIN_GARDEN4_PRONUNCIATION_POLICY_SHA256).toBe(checksum);
    expect(Object.keys(policy.symbols).sort())
      .toEqual([...contrasts.map(([t]) => t), ...initials, ...finals, ...whole].sort());
    expect(Object.keys(policy.symbols)).toHaveLength(74);
    for (const key of ['humanListeningVerified', 'perceptualToneVerified', 'pronunciationApproved', 'formalUseAllowed'])
      expect(policy.approvalBoundary[key]).toBe(false);
    expect(policy.exactTextSsml).toBeUndefined();
    expect(prepare('请听。', version).profile.policySha256).toBe(checksum);
  });

  it.each(contrasts)('keeps the complete contrast token %s, without vowel fragments', (token, phoneme) => {
    const result = prepare(`请听：${token}。`, version);
    expect(result.ssml).toBe(`<speak>请听：<phoneme alphabet="py" ph="${phoneme}">${policy.symbols[token].carrier}</phoneme>。</speak>`);
    expect(sha(result.providerBody)).toBe(result.providerPronunciation.providerBodySha256);
  });

  it.each([...initials, ...finals, ...whole])('registers the actual printed table token %s', token => {
    const result = prepare(token, version);
    expect(result.ssml).toBe(`<speak><phoneme alphabet="py" ph="${policy.symbols[token].ph}">${policy.symbols[token].carrier}</phoneme></speak>`);
  });

  it('registers ASCII entries explicitly and the lesson-only Chinese 谁 override', () => {
    expect(prepare('ai an ang ao', version).ssml)
      .toContain('<phoneme alphabet="py" ph="ai1">');
    expect(policy.symbols.ai).toEqual(registry.MIRA_TEXTBOOK_PINYIN_AIEIUI_V4_PRONUNCIATION_POLICY.symbols['ɑi']);
    expect(prepare('谁知盘中餐。', version).ssml)
      .toBe('<speak><phoneme alphabet="py" ph="shui2">谁</phoneme>知盘中餐。</speak>');
    expect(prepare('老师陪你读诗。', version).ssml).toBe('<speak>老师陪你读诗。</speak>');
  });

  it.each(['ɑi', 'ɑn', 'ɑng', 'ɑo', 'AI', 'ａｉ', 'ai1', 'yuan3', 'yǎnyuǎn',
    'juǎn1', 'a\u0304i', 'ng', 'weng', 'men', 'li5', 'constructor']) (
    'rejects unsupported aliases or concatenated token %s before any provider request', token => {
      expect(() => prepare(`请听：${token}。`, version)).toThrow();
    });

  it('passes the existing pure formal validator only with its exact new profile', () => {
    const text = '请听：yǎn、yuǎn。谁知盘中餐。';
    const request = { requestId: `tbptts1_${'a'.repeat(64)}`, classroomId: 'classroom-garden-four',
      classroomContentSha256: 'b'.repeat(64), subject: 'chinese', sceneId: 'scene-one', sceneOrder: 0,
      actionId: 'speech-one', narrationSegmentId: 'speech-one', text, textSha256: sha(text),
      teacherProfileId: 'mira_chinese_gentle', teacherProfileVersion: 2, teacherGender: 'female',
      teacherProfileSha256: 'a5fd163af249705bda4bb0be5448f65d275eb423285557727f9c50ea442f01f8',
      pronunciationProfile: prepare(text, version).profile };
    expect(assertMiraFormalTtsRequest(request)).toEqual(request);
    expect(() => assertMiraFormalTtsRequest({ ...request, pronunciationProfile: {
      ...request.pronunciationProfile, policySha256: '0'.repeat(64),
    } })).toThrow(MiraFormalAudioError);
    expect(prepare('请听。', 'mira.textbook.pinyin-angengingong-ssml.v1').profile.policySha256)
      .toBe('77c1218ebc89639fbcb6360dfa0db0fdb5faccdeb09b3559c4c124a9acc63514');
    expect(prepare('luó bo', 'mira.textbook.pinyin-aieiui-ssml.v4').ssml)
      .toBe('<speak><sub alias="萝卜">luó bo</sub>。</speak>');
  });
});
