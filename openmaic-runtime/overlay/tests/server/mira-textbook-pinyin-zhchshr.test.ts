import { createHash } from 'crypto';
import { describe, expect, it } from 'vitest';
import * as registry from '@/lib/server/mira-textbook-pinyin-pronunciation';

const policy = registry.MIRA_TEXTBOOK_PINYIN_ZHCHSHR_PRONUNCIATION_POLICY;
const version = 'mira.textbook.pinyin-zhchshr-ssml.v1';
const prepare = registry.prepareMiraTextbookPinyinPronunciation;
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const cases = [
  [
    "zh",
    "zhi1",
    "知"
  ],
  [
    "ch",
    "chi1",
    "吃"
  ],
  [
    "sh",
    "shi1",
    "诗"
  ],
  [
    "r",
    "ri1",
    "日"
  ],
  [
    "zhi",
    "zhi1",
    "知"
  ],
  [
    "chi",
    "chi1",
    "吃"
  ],
  [
    "shi",
    "shi1",
    "诗"
  ],
  [
    "ri",
    "ri1",
    "日"
  ],
  [
    "zhí",
    "zhi2",
    "直"
  ],
  [
    "chī",
    "chi1",
    "吃"
  ],
  [
    "shī",
    "shi1",
    "诗"
  ],
  [
    "rì",
    "ri4",
    "日"
  ],
  [
    "zhā",
    "zha1",
    "扎"
  ],
  [
    "zhè",
    "zhe4",
    "这"
  ],
  [
    "zhù",
    "zhu4",
    "住"
  ],
  [
    "zhuǎ",
    "zhua3",
    "爪"
  ],
  [
    "zhuō",
    "zhuo1",
    "桌"
  ],
  [
    "chá",
    "cha2",
    "茶"
  ],
  [
    "chē",
    "che1",
    "车"
  ],
  [
    "chū",
    "chu1",
    "出"
  ],
  [
    "chuō",
    "chuo1",
    "戳"
  ],
  [
    "shà",
    "sha4",
    "煞"
  ],
  [
    "shé",
    "she2",
    "蛇"
  ],
  [
    "shǔ",
    "shu3",
    "鼠"
  ],
  [
    "shuā",
    "shua1",
    "刷"
  ],
  [
    "shuō",
    "shuo1",
    "说"
  ],
  [
    "rè",
    "re4",
    "热"
  ],
  [
    "rǔ",
    "ru3",
    "乳"
  ],
  [
    "ruò",
    "ruo4",
    "若"
  ],
  [
    "u",
    "wu1",
    "乌"
  ],
  [
    "à",
    "a4",
    "啊"
  ],
  [
    "á",
    "a2",
    "啊"
  ],
  [
    "è",
    "e4",
    "鹅"
  ],
  [
    "é",
    "e2",
    "鹅"
  ],
  [
    "ò",
    "o4",
    "哦"
  ],
  [
    "ù",
    "wu4",
    "乌"
  ],
  [
    "ā",
    "a1",
    "啊"
  ],
  [
    "ē",
    "e1",
    "鹅"
  ],
  [
    "ō",
    "o1",
    "哦"
  ],
  [
    "ū",
    "wu1",
    "乌"
  ],
  [
    "ǎ",
    "a3",
    "啊"
  ],
  [
    "ǔ",
    "wu3",
    "乌"
  ]
] as const;
const prior = {
  "mira.textbook.pinyin-aoe-ssml.v1": "e325a2ef4706cb6e5cf6b11691d05ee0b30e59ce37d8a06c1528d8c6adf578c7",
  "mira.textbook.pinyin-iuu-ssml.v1": "09776788ae5c1dfbbf137179be923550e5838256f5abd30ae8b78b5493f2f8fb",
  "mira.textbook.pinyin-bpmf-ssml.v1": "0db25c66499d66ddf8569e6c621d74fc63e344ff3436cfd7908e78e5509a84de",
  "mira.textbook.pinyin-dtnl-ssml.v1": "20e7b95f0c368e54f2ca219643381d8fec6244ede8d44c7f106a47c7c4a4a709",
  "mira.textbook.pinyin-garden2-ssml.v1": "36c5b794c1e80ff0d6491e83e983d60915229c3f4275d5c69f7ad842588ad72b",
  "mira.textbook.pinyin-gkh-ssml.v1": "c007c1ba8cbfab2b565a432de8f3e379290839dbe3f10df678e2b3c4757b382c",
  "mira.textbook.pinyin-jqx-ssml.v1": "0f1957af0ce218d3f0323c79886f199a80210d2e1c49a7b68f6dc70071d6366b",
  "mira.textbook.pinyin-zcs-ssml.v1": "5d311c9a903e00c9f819ec404af571bf21ef9a9caed229109ec7e2768e73815a",
  "mira.textbook.pinyin-zcs-ssml.v2": "aa4ccf02d781fcbec0212f469abdfc035f610de1c5ef56ce8688c7fa8683017c"
} as const;

describe('ZHCHSHR exact whole-token recipe without listening claims', () => {
  it('keeps nine historical policy identities and the approved transport settings', () => {
    expect(registry.MIRA_TEXTBOOK_PINYIN_ZHCHSHR_PRONUNCIATION_POLICY_SHA256)
      .toBe('e4faadb5854f3813b1ea94a20aee7ff4496dc6f2ac9b889686555d4405c8b800');
    for (const [oldVersion, oldSha] of Object.entries(prior))
      expect(prepare('请听。', oldVersion).profile.policySha256).toBe(oldSha);
    expect(policy.inputParameters).toEqual(registry.MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.inputParameters);
    expect(Object.keys(policy.symbols).sort()).toEqual(cases.map(c => c[0]).sort());
    expect(policy.words).toEqual({});
    expect(policy.listeningRequired).toBe(true);
    expect(policy.approvalBoundary).toMatchObject({formalUseAllowed:false, pronunciationApproved:false,
      humanListeningVerified:false, perceptualToneVerified:false, shortConsonantAccepted:false});
  });
  it.each(cases)('keeps %s one exact py syllable', (token, ph, carrier) => {
    expect(prepare(`请听：${token}。`, version).ssml)
      .toBe(`<speak>请听：<phoneme alphabet="py" ph="${ph}">${carrier}</phoneme>。</speak>`);
  });
  it('keeps natural words unchanged and agrees with the independent Python golden body', () => {
    const chinese = '桌子、擦桌子、折纸、读书、四、十、十四、四十。';
    expect(prepare(chinese, version).ssml).toBe(`<speak>${chinese}</speak>`);
    const text = '请听：' + cases.map(c => c[0]).sort().join('，') + '。' + chinese;
    const result = prepare(text, version);
    expect(result.profile.ssmlSha256).toBe('6eda2cb6ab2394a30f7b34617be79772d425c13dfcfb1232c6c28ae63c25e4a1');
    expect(result.providerPronunciation.providerBodySha256).toBe('3ff12b776b884c45bfb23b28b69620edb28cf7cad69896692b1c2b182f932b6e');
    expect(Object.keys(result.profile).sort()).toEqual(['policySha256','policyVersion','ssmlSha256']);
    expect(registry.isMiraTextbookPinyinProviderPronunciation(result.providerPronunciation, sha(text))).toBe(true);
    for (const oldVersion of Object.keys(prior))
      expect(registry.isMiraTextbookPinyinProviderPronunciation({...result.providerPronunciation,policyVersion:oldVersion},sha(text))).toBe(false);
  });
  it.each(['r1','R','zhr','shā','rú','hello','r\u030c','zhch','zhi1','i','yī','constructor','ｒ','𝒓','r\x00'])(
    'rejects unsupported complete token %s without character fallback', token => {
      expect(() => prepare(`请听：${token}。`, version)).toThrow();
    });
  it('does not split whole-recognition i into yi1 or concatenate component audio', () => {
    const text = '先听：zhi、chi、shi、ri、zhí、chī、shī、rì。';
    expect([...prepare(text,version).ssml.matchAll(/ph="([a-z]+[1-5])"/g)].map(m=>m[1]))
      .toEqual(['zhi1','chi1','shi1','ri1','zhi2','chi1','shi1','ri4']);
    expect(prepare('先听：zh、u、ǎ。再听：zhuǎ。',version).ssml)
      .toContain('<phoneme alphabet="py" ph="zhua3">爪</phoneme>');
  });
});
