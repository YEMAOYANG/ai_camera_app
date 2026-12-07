import { createHash } from 'crypto';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  MIRA_TEXTBOOK_PINYIN_ZCS_PRONUNCIATION_POLICY as policy,
  MIRA_TEXTBOOK_PINYIN_ZCS_PRONUNCIATION_POLICY_SHA256 as policySha,
  MIRA_TEXTBOOK_PINYIN_ZCS_V2_PRONUNCIATION_POLICY as policyV2,
  MIRA_TEXTBOOK_PINYIN_ZCS_V2_PRONUNCIATION_POLICY_SHA256 as policyV2Sha,
  MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY,
  isMiraTextbookPinyinProviderPronunciation,
  prepareMiraTextbookPinyinPronunciation as prepare,
} from '@/lib/server/mira-textbook-pinyin-pronunciation';

const version = 'mira.textbook.pinyin-zcs-ssml.v1';
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const cases = [
  [
    "z",
    "zi1",
    "资"
  ],
  [
    "c",
    "ci1",
    "疵"
  ],
  [
    "s",
    "si1",
    "丝"
  ],
  [
    "zi",
    "zi1",
    "资"
  ],
  [
    "ci",
    "ci1",
    "疵"
  ],
  [
    "si",
    "si1",
    "丝"
  ],
  [
    "zá",
    "za2",
    "砸"
  ],
  [
    "zé",
    "ze2",
    "责"
  ],
  [
    "zǔ",
    "zu3",
    "祖"
  ],
  [
    "zuó",
    "zuo2",
    "昨"
  ],
  [
    "cā",
    "ca1",
    "擦"
  ],
  [
    "cè",
    "ce4",
    "册"
  ],
  [
    "cū",
    "cu1",
    "粗"
  ],
  [
    "cuō",
    "cuo1",
    "搓"
  ],
  [
    "sǎ",
    "sa3",
    "洒"
  ],
  [
    "sè",
    "se4",
    "色"
  ],
  [
    "sù",
    "su4",
    "素"
  ],
  [
    "suǒ",
    "suo3",
    "锁"
  ],
  [
    "zǐ",
    "zi3",
    "子"
  ],
  [
    "cì",
    "ci4",
    "次"
  ],
  [
    "sī",
    "si1",
    "丝"
  ],
  [
    "á",
    "a2",
    "啊"
  ],
  [
    "ā",
    "a1",
    "啊"
  ],
  [
    "ǎ",
    "a3",
    "啊"
  ],
  [
    "ó",
    "o2",
    "哦"
  ],
  [
    "ō",
    "o1",
    "哦"
  ],
  [
    "ǒ",
    "o3",
    "哦"
  ],
  [
    "u",
    "wu1",
    "乌"
  ]
];

describe('ZCS whole-token pronunciation identity', () => {
  it('mirrors the frozen backend policy and physical-body vector', () => {
    expect(policySha).toBe('5d311c9a903e00c9f819ec404af571bf21ef9a9caed229109ec7e2768e73815a');
    const source = path.resolve(process.cwd(), '../../../backend/content/textbook_pinyin_pronunciation_zcs.v1.json');
    if (existsSync(source)) expect(policy).toEqual(JSON.parse(readFileSync(source, 'utf8')));
    expect(policy.inputParameters).toEqual(MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.inputParameters);
    expect(policy.listeningRequired).toBe(true);
    expect(policy.approvalBoundary.formalUseAllowed).toBe(false);
    const text = '请听：' + cases.map(([token]) => token).sort().join('，') + '。字、词、句、子；句子和孩子。';
    const result = prepare(text, version);
    expect(result.profile.ssmlSha256).toBe('1ff98e847ac4a526ad0492fe850a1c754e4eb858a85820ac5eb71d9fc6f3fad4');
    expect(result.providerPronunciation.providerBodySha256)
      .toBe('15439393da188e0d6639dc5ec62e5c172ef2aaad2ec4a8faaab2d129187ab0a4');
    expect(Object.keys(result.profile).sort()).toEqual(['policySha256', 'policyVersion', 'ssmlSha256']);
    expect(isMiraTextbookPinyinProviderPronunciation(result.providerPronunciation, sha(text))).toBe(true);
    for (const prior of ['aoe', 'iuu', 'bpmf', 'dtnl', 'garden2', 'gkh', 'jqx']) {
      expect(isMiraTextbookPinyinProviderPronunciation({ ...result.providerPronunciation,
        policyVersion: `mira.textbook.pinyin-${prior}-ssml.v1` }, sha(text))).toBe(false);
    }
    expect(isMiraTextbookPinyinProviderPronunciation({ ...result.providerPronunciation, voiceId: 'Serena' }, sha(text))).toBe(false);
  });

  it('keeps whole recognition, neutral word and unrelated Chinese contexts separate', () => {
    expect(Object.keys(policy.symbols).sort()).toEqual(cases.map(([token]) => token).sort());
    for (const [token, ph, carrier] of cases) expect(prepare(`请听：${token}。`, version).ssml)
      .toBe(`<speak>请听：<phoneme alphabet="py" ph="${ph}">${carrier}</phoneme>。</speak>`);
    const whole = prepare('请听：zi、ci、si、zǐ、cì、sī。', version).ssml;
    expect([...whole.matchAll(/ph="([a-z]+[1-5])"/g)].map(match => match[1]))
      .toEqual(['zi1', 'ci1', 'si1', 'zi3', 'ci4', 'si1']);
    expect(prepare('字、词、句、子；句子和孩子。', version).ssml)
      .toBe('<speak>字、词、句、子；<phoneme alphabet="py" ph="ju4 zi5">句子</phoneme>和孩子。</speak>');
    expect(policy.approvalBoundary.humanListeningVerified).toBe(false);
    expect(policy.approvalBoundary.perceptualToneVerified).toBe(false);
    expect(policy.approvalBoundary.shortConsonantAccepted).toBe(false);
  });

  it.each(['zci', 'zi3', 'zh', 'zhi', 'zǐci', 'zī', 'i', 'Z', 'ｚ', '𝒛', 'constructor', 'zi\u030c', 'z\x00'])(
    'rejects unknown complete token %s without character fallback', token => {
      expect(() => prepare(`请听：${token}。`, version)).toThrow();
    });

  it.each([null, '', 'unknown', '__proto__'])(
    'rejects unknown or missing explicit policy %s', unknown => {
      expect(() => prepare('请听：zǐ。', unknown)).toThrow();
    });
});

describe('explicit ZCS v2 natural Chinese revision recipe', () => {
  const versionV2 = 'mira.textbook.pinyin-zcs-ssml.v2';

  it('matches the Python policy and exact physical-body vector', () => {
    expect(policyV2Sha).toBe('aa4ccf02d781fcbec0212f469abdfc035f610de1c5ef56ce8688c7fa8683017c');
    const source = path.resolve(process.cwd(), '../../../backend/content/textbook_pinyin_pronunciation_zcs.v2.json');
    if (existsSync(source)) expect(policyV2).toEqual(JSON.parse(readFileSync(source, 'utf8')));
    const text = '中间这个字读句。我们把一句完整的话叫作句子，请看清这个字。';
    const result = prepare(text, versionV2);
    expect(result.ssml).toBe(`<speak>${text}</speak>`);
    expect(result.providerPronunciation.providerBodySha256)
      .toBe('66fef3519cc22e5d39e8e3405242a667df09a0b7750ce215c9edaddb1489fa6f');
    expect(prepare(text, version).providerPronunciation.providerBodySha256)
      .toBe('85bcc656ad2b2a51f9eafa308c1b06cb662196f2e727afcfa6312707cd2eb040');
  });

  it('preserves all Latin recipes and provider settings while removing the Chinese word override', () => {
    expect(policyV2.policyVersion).toBe(versionV2);
    expect(policyV2.words).toEqual({});
    expect(policy.words).toEqual({ '句子': { ph: 'ju4 zi5', carrier: '句子' } });
    for (const field of ['symbols', 'subject', 'providerId', 'modelId', 'voiceId', 'endpointPath',
      'inputParameters', 'textHandling', 'listeningRequired'] as const) {
      expect(policyV2[field]).toEqual(policy[field]);
    }
    expect(Object.keys(policyV2.symbols)).toHaveLength(28);
    for (const [token] of cases) {
      const source = `请听：${token}。`;
      const original = prepare(source, version);
      const revised = prepare(source, versionV2);
      expect(revised.ssml).toBe(original.ssml);
      expect(revised.providerBody).toBe(original.providerBody);
      expect(revised.profile.policyVersion).not.toBe(original.profile.policyVersion);
      expect(revised.profile.policySha256).not.toBe(original.profile.policySha256);
    }
  });

  it('keeps the complete Chinese text natural without decomposing whole recognition tokens', () => {
    const source = '句子和孩子；字、词、句、子。请听：zi、ci、si、zǐ、cì、sī。';
    expect(prepare(source, versionV2).ssml).toBe('<speak>句子和孩子；字、词、句、子。请听：' +
      '<phoneme alphabet="py" ph="zi1">资</phoneme>、' +
      '<phoneme alphabet="py" ph="ci1">疵</phoneme>、' +
      '<phoneme alphabet="py" ph="si1">丝</phoneme>、' +
      '<phoneme alphabet="py" ph="zi3">子</phoneme>、' +
      '<phoneme alphabet="py" ph="ci4">次</phoneme>、' +
      '<phoneme alphabet="py" ph="si1">丝</phoneme>。</speak>');
    expect(prepare('句子和孩子。', version).ssml)
      .toBe('<speak><phoneme alphabet="py" ph="ju4 zi5">句子</phoneme>和孩子。</speak>');
    expect(policyV2.approvalBoundary.humanListeningVerified).toBe(false);
    expect(policyV2.approvalBoundary.perceptualToneVerified).toBe(false);
    expect(policyV2.approvalBoundary.formalUseAllowed).toBe(false);
  });

  it('requires the exact v1 or v2 identity rather than interchanging their receipts', () => {
    const text = '句子和孩子。请听：zuó。';
    const original = prepare(text, version);
    const revised = prepare(text, versionV2);
    expect(isMiraTextbookPinyinProviderPronunciation(original.providerPronunciation, sha(text))).toBe(true);
    expect(isMiraTextbookPinyinProviderPronunciation(revised.providerPronunciation, sha(text))).toBe(true);
    for (const [record, other] of [[original.providerPronunciation, revised.providerPronunciation],
      [revised.providerPronunciation, original.providerPronunciation]]) {
      expect(isMiraTextbookPinyinProviderPronunciation({ ...record, policyVersion: other.policyVersion }, sha(text))).toBe(false);
      expect(isMiraTextbookPinyinProviderPronunciation({ ...record, policySha256: other.policySha256 }, sha(text))).toBe(false);
    }
  });

  it.each(['zci', 'zi3', 'zh', 'zhi', 'zǐci', 'zī', 'i', 'Z', 'ｚ', '𝒛', 'constructor', 'zi\u030c', 'z\x00'])(
    'keeps v2 whole-token rejection for %s', token => {
      expect(() => prepare(`请听：${token}。`, versionV2)).toThrow();
    });
});
