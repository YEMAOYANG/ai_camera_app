import { createHash } from 'crypto';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY,
  MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY_SHA256,
  MIRA_TEXTBOOK_PINYIN_IUU_PRONUNCIATION_POLICY,
  MIRA_TEXTBOOK_PINYIN_IUU_PRONUNCIATION_POLICY_SHA256,
  MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY,
  MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY_SHA256,
  MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY,
  MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY_SHA256,
  MIRA_TEXTBOOK_PINYIN_GARDEN2_PRONUNCIATION_POLICY,
  MIRA_TEXTBOOK_PINYIN_GARDEN2_PRONUNCIATION_POLICY_SHA256,
  MIRA_TEXTBOOK_PINYIN_GKH_PRONUNCIATION_POLICY,
  MIRA_TEXTBOOK_PINYIN_GKH_PRONUNCIATION_POLICY_SHA256,
  isMiraTextbookPinyinProviderPronunciation,
  prepareMiraTextbookPinyinPronunciation,
} from '@/lib/server/mira-textbook-pinyin-pronunciation';

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

describe('lesson-bound GKH whole-token recipe', () => {
  const version = 'mira.textbook.pinyin-gkh-ssml.v1';
  const cases = [
    ['g', 'ge1', '哥'], ['k', 'ke1', '科'], ['h', 'he1', '喝'],
    ['gā', 'ga1', '嘎'], ['gè', 'ge4', '个'], ['gù', 'gu4', '固'],
    ['kǎ', 'ka3', '卡'], ['kē', 'ke1', '科'], ['kǔ', 'ku3', '苦'],
    ['hā', 'ha1', '哈'], ['hē', 'he1', '喝'], ['hǔ', 'hu3', '虎'],
    ['guā', 'gua1', '瓜'], ['guà', 'gua4', '挂'], ['kuā', 'kua1', '夸'],
    ['huá', 'hua2', '滑'], ['guō', 'guo1', '锅'], ['kuò', 'kuo4', '阔'], ['huǒ', 'huo3', '火'],
    ['u', 'wu1', '乌'], ['ā', 'a1', '啊'], ['ò', 'o4', '哦'], ['ǒ', 'o3', '哦'],
  ];

  it('mirrors the backend object and golden body without granting listening approval', () => {
    const policy = MIRA_TEXTBOOK_PINYIN_GKH_PRONUNCIATION_POLICY;
    expect(MIRA_TEXTBOOK_PINYIN_GKH_PRONUNCIATION_POLICY_SHA256)
      .toBe('c007c1ba8cbfab2b565a432de8f3e379290839dbe3f10df678e2b3c4757b382c');
    const source = path.resolve(process.cwd(), '../../../backend/content/textbook_pinyin_pronunciation_gkh.v1.json');
    if (existsSync(source)) expect(policy).toEqual(JSON.parse(readFileSync(source, 'utf8')));
    expect(policy.inputParameters).toEqual(MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.inputParameters);
    expect(policy.listeningRequired).toBe(true);
    expect(policy.approvalBoundary).toMatchObject({
      humanReview: 'pending', pronunciationApproved: false, formalUseAllowed: false, shortConsonantAccepted: false,
    });
    const text = '请听：' + cases.map(([token]) => token).join('，') + '。哥哥、弟弟、画画、荷花。';
    const prepared = prepareMiraTextbookPinyinPronunciation(text, version);
    expect(prepared.profile.ssmlSha256).toBe('922b17c64a74da17ec9987e16cdf7ab79ca3b737dedba5a046e78bcdc1ad6bbd');
    expect(prepared.providerPronunciation.providerBodySha256)
      .toBe('58b01872eb555e2dca92f38020c68f6dacd50fb24785c152634a27e2441405f9');
    expect(Object.keys(prepared.profile).sort()).toEqual(['policySha256', 'policyVersion', 'ssmlSha256']);
    expect(isMiraTextbookPinyinProviderPronunciation(prepared.providerPronunciation, sha(text))).toBe(true);
    for (const prior of [MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY, MIRA_TEXTBOOK_PINYIN_IUU_PRONUNCIATION_POLICY,
      MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY, MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY,
      MIRA_TEXTBOOK_PINYIN_GARDEN2_PRONUNCIATION_POLICY]) {
      expect(isMiraTextbookPinyinProviderPronunciation({ ...prepared.providerPronunciation,
        policyVersion: prior.policyVersion }, sha(text))).toBe(false);
    }
  });

  it('keeps exactly 23 tokens and leaves ordinary words as natural Chinese', () => {
    expect(Object.keys(MIRA_TEXTBOOK_PINYIN_GKH_PRONUNCIATION_POLICY.symbols).sort()).toEqual(cases.map(c => c[0]).sort());
    expect(MIRA_TEXTBOOK_PINYIN_GKH_PRONUNCIATION_POLICY.words).toEqual({});
    for (const [token, ph, carrier] of cases) expect(prepareMiraTextbookPinyinPronunciation(`请听：${token}。`, version).ssml)
      .toBe(`<speak>请听：<phoneme alphabet="py" ph="${ph}">${carrier}</phoneme>。</speak>`);
    const chinese = '哥哥、弟弟、画画、荷花；哥、弟、画、花。';
    expect(prepareMiraTextbookPinyinPronunciation(chinese, version).ssml).toBe(`<speak>${chinese}</speak>`);
    expect(prepareMiraTextbookPinyinPronunciation('😀<&>"\'guā。', version).ssml)
      .toBe('<speak>😀&lt;&amp;&gt;&quot;&apos;<phoneme alphabet="py" ph="gua1">瓜</phoneme>。</speak>');
  });

  it.each([
    ['g、u、ā。再听：guā', ['ge1', 'wu1', 'a1', 'gua1']],
    ['k、u、ò。再听：kuò', ['ke1', 'wu1', 'o4', 'kuo4']],
    ['h、u、ǒ。再听：huǒ', ['he1', 'wu1', 'o3', 'huo3']],
  ] as const)('keeps the final three-part syllable whole: %s', (text, expected) => {
    const encoded = prepareMiraTextbookPinyinPronunciation(`先听：${text}。`, version).ssml;
    expect([...encoded.matchAll(/ph="([a-z]+[1-5])"/g)].map(match => match[1])).toEqual(expected);
  });

  it.each(['gua', 'gua1', 'guāguà', 'gu', 'kǒ', 'a', 'ɑ', 'i', 'ü', 'gē',
    'āh', 'a\u0304', 'G', 'ｇ', '𝒈', 'constructor', 'g\x00'])(
    'rejects an unknown whole token without normalization or character fallback: %s', token => {
      expect(() => prepareMiraTextbookPinyinPronunciation(`请听：${token}。`, version)).toThrow();
    });
});

describe('lesson-bound Garden 2 whole-token recipe', () => {
  const version = 'mira.textbook.pinyin-garden2-ssml.v1';
  const cases = [
    ['dǎ', 'da3', '打'], ['dà', 'da4', '大'], ['mō', 'mo1', '摸'], ['mó', 'mo2', '磨'],
    ['bí', 'bi2', '鼻'], ['bǐ', 'bi3', '笔'], ['pú', 'pu2', '葡'], ['pù', 'pu4', '铺'],
    ['là', 'la4', '蜡'], ['mǐ', 'mi3', '米'], ['fú', 'fu2', '扶'], ['tī', 'ti1', '梯'],
    ['dì', 'di4', '地'], ['tú', 'tu2', '图'], ['b', 'bo1', '波'], ['d', 'de1', '的'],
    ['f', 'fo1', '佛'], ['t', 'te1', '特'], ['ɑ', 'a1', '啊'], ['i', 'yi1', '衣'], ['u', 'wu1', '乌'],
  ];

  it('mirrors the backend policy and physical-body vector without claiming human approval', () => {
    const policy = MIRA_TEXTBOOK_PINYIN_GARDEN2_PRONUNCIATION_POLICY;
    expect(MIRA_TEXTBOOK_PINYIN_GARDEN2_PRONUNCIATION_POLICY_SHA256)
      .toBe('36c5b794c1e80ff0d6491e83e983d60915229c3f4275d5c69f7ad842588ad72b');
    const source = path.resolve(process.cwd(), '../../../backend/content/textbook_pinyin_pronunciation_garden2.v1.json');
    if (existsSync(source)) expect(policy).toEqual(JSON.parse(readFileSync(source, 'utf8')));
    expect(policy.inputParameters).toEqual(MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.inputParameters);
    expect(policy.listeningRequired).toBe(true);
    expect(policy.approvalBoundary).toMatchObject({
      humanReview: 'pending', pronunciationApproved: false, formalUseAllowed: false, shortConsonantAccepted: false,
    });
    const text = '请听：' + cases.map(([token]) => token).join('，') + '。蜡笔、大米、扶梯、地图。';
    const prepared = prepareMiraTextbookPinyinPronunciation(text, version);
    expect(prepared.profile.ssmlSha256).toBe('6d0bd49f01e52829e1dac9c24769105ef6294e1a6f3a48203722815eb38f943e');
    expect(prepared.providerPronunciation.providerBodySha256)
      .toBe('f2241ed04b80d52b573044a69012757a5398a10c4775727757f09b6e5387618e');
    expect(Object.keys(prepared.profile).sort()).toEqual(['policySha256', 'policyVersion', 'ssmlSha256']);
    expect(isMiraTextbookPinyinProviderPronunciation(prepared.providerPronunciation, sha(text))).toBe(true);
    for (const prior of [MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY, MIRA_TEXTBOOK_PINYIN_IUU_PRONUNCIATION_POLICY,
      MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY, MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY]) {
      expect(isMiraTextbookPinyinProviderPronunciation({ ...prepared.providerPronunciation,
        policyVersion: prior.policyVersion }, sha(text))).toBe(false);
    }
  });

  it('keeps exactly 21 complete tokens and leaves unannotated Chinese text unchanged', () => {
    expect(Object.keys(MIRA_TEXTBOOK_PINYIN_GARDEN2_PRONUNCIATION_POLICY.symbols).sort()).toEqual(cases.map(c => c[0]).sort());
    expect(MIRA_TEXTBOOK_PINYIN_GARDEN2_PRONUNCIATION_POLICY.words).toEqual({});
    for (const [token, ph, carrier] of cases) expect(prepareMiraTextbookPinyinPronunciation(`请听：${token}。`, version).ssml)
      .toBe(`<speak>请听：<phoneme alphabet="py" ph="${ph}">${carrier}</phoneme>。</speak>`);
    const chinese = '蜡笔、大米、扶梯、地图；本、学、校、班、级、姓、名、王、九。';
    expect(prepareMiraTextbookPinyinPronunciation(chinese, version).ssml).toBe(`<speak>${chinese}</speak>`);
    expect(prepareMiraTextbookPinyinPronunciation('😀<&>"\'bǐ。', version).ssml)
      .toBe('<speak>😀&lt;&amp;&gt;&quot;&apos;<phoneme alphabet="py" ph="bi3">笔</phoneme>。</speak>');
  });

  it.each(['da', 'da3', 'dǎmō', 'momo', 'pu2', 'p', 'm', 'n', 'l', 'e', 'ü',
    'xué', 'bān', 'jiǔ', 'di\u0300', 'D', 'ｄ', '𝒅', 'constructor', 'x\x00'])(
    'rejects an unsupported whole token without character fallback: %s', token => {
      expect(() => prepareMiraTextbookPinyinPronunciation(`请听${token}。`, version)).toThrow();
    });
});

describe('fixed textbook aoe SSML policy', () => {
  it('matches the separately frozen Python policy digest', () => {
    expect(MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY_SHA256)
      .toBe('e325a2ef4706cb6e5cf6b11691d05ee0b30e59ce37d8a06c1528d8c6adf578c7');
    expect(MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.listeningRequired).toBe(true);
    // In the integrated repository compare actual JSON, not just the agreed digest.
    // The native package can also run standalone after applying its durable patch series.
    const source = path.resolve(process.cwd(), '../../../backend/content/textbook_pinyin_pronunciation.v1.json');
    if (existsSync(source)) expect(MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY)
      .toEqual(JSON.parse(readFileSync(source, 'utf8')));
  });

  it('matches independent Python SSML and physical-body vectors', () => {
    const prepared = prepareMiraTextbookPinyinPronunciation('e，ɑ o e，āáǎà。');
    expect(prepared.profile.ssmlSha256).toBe('18ca0381d4d11ce74efe08ac76111aaabc4f16d97ce0cb789e4421032140c737');
    expect(prepared.providerPronunciation.providerBodySha256)
      .toBe('d66a1a16ca8b98f99e8eba7c320a4e12f8d66ba1e57aa2280334b24913d6aca3');
  });

  it('maps only the reviewed aoe symbol inventory without changing logical identity', () => {
    const text = '请听ɑaāáǎàoōóǒòeēéěè。';
    const prepared = prepareMiraTextbookPinyinPronunciation(text);
    const phonemes = [...prepared.ssml.matchAll(/ph="([aoe][1-4])"/g)].map(item => item[1]);
    expect(phonemes).toEqual(['a1', 'a1', 'a1', 'a2', 'a3', 'a4',
      'o1', 'o1', 'o2', 'o3', 'o4', 'e1', 'e1', 'e2', 'e3', 'e4']);
    expect(prepared.providerPronunciation.sourceTextSha256).toBe(sha(text));
    expect(prepared.profile.ssmlSha256).toBe(sha(prepared.ssml));
    expect(prepared.providerPronunciation.providerBodySha256).toBe(sha(prepared.providerBody));
    expect(JSON.parse(prepared.providerBody)).toEqual({
      model: 'cosyvoice-v3-flash', input: {
        text: prepared.ssml, voice: 'longanwen_v3', format: 'wav', sample_rate: 24000,
        rate: 1, pitch: 1, enable_ssml: true, seed: 0, language_hints: ['zh'],
      },
    });
  });

  it('escapes ordinary text instead of allowing caller supplied SSML', () => {
    expect(prepareMiraTextbookPinyinPronunciation('请听：<&>"\'，é。').ssml)
      .toBe('<speak>请听：&lt;&amp;&gt;&quot;&apos;，<phoneme alphabet="py" ph="e2">鹅</phoneme>。</speak>');
    expect(prepareMiraTextbookPinyinPronunciation('请看这幅图。').ssml)
      .toBe('<speak>请看这幅图。</speak>');
  });

  it.each(['hello', 'A', 'ü', 'bɑ', 'ɑ\u0304', 'e\u0301', '<break time="1s"/>', 'éclair'])
    ('rejects unsupported Latin or combining marks before dispatch: %s', text => {
      expect(() => prepareMiraTextbookPinyinPronunciation(text)).toThrow();
    });
});

describe('lesson-bound BPMF whole-token recipe', () => {
  const version = 'mira.textbook.pinyin-bpmf-ssml.v1';

  it('matches backend JSON and Python physical-body identity without changing provider parameters', () => {
    expect(MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY_SHA256)
      .toBe('0db25c66499d66ddf8569e6c621d74fc63e344ff3436cfd7908e78e5509a84de');
    const source = path.resolve(process.cwd(), '../../../backend/content/textbook_pinyin_pronunciation_bpmf.v1.json');
    if (existsSync(source)) expect(MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY)
      .toEqual(JSON.parse(readFileSync(source, 'utf8')));
    expect(MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY.inputParameters)
      .toEqual(MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.inputParameters);
    expect(MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY.listeningRequired).toBe(true);
    expect(MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY.approvalBoundary.shortConsonantAccepted).toBe(false);
    const prepared = prepareMiraTextbookPinyinPronunciation('请听b p m f，ɑ ba bā bá bǎ bà，爸爸、妈妈。', version);
    expect(prepared.profile.ssmlSha256).toBe('8343595c46dbef24126d661bb5360bd9f31a88c2b01e1963e9a888f8df7a2701');
    expect(prepared.providerPronunciation.providerBodySha256)
      .toBe('c829841fca7dfa555c8d704612e60994774954387509c075ec1bbae2cf4d36ab');
    expect(isMiraTextbookPinyinProviderPronunciation(prepared.providerPronunciation,
      prepared.providerPronunciation.sourceTextSha256)).toBe(true);
    expect(isMiraTextbookPinyinProviderPronunciation({ ...prepared.providerPronunciation,
      policyVersion: 'mira.textbook.pinyin-iuu-ssml.v1' }, prepared.providerPronunciation.sourceTextSha256)).toBe(false);
  });

  it('emits exactly one phoneme for each entire supported syllable or call-name', () => {
    const cases = [
      ['b', 'bo1', '波'], ['p', 'po1', '坡'], ['m', 'mo1', '摸'], ['f', 'fo1', '佛'],
      ['ɑ', 'a1', '啊'], ['ba', 'ba1', '八'], ['bā', 'ba1', '八'], ['bá', 'ba2', '拔'],
      ['bǎ', 'ba3', '把'], ['bà', 'ba4', '坝'], ['bō', 'bo1', '波'], ['bí', 'bi2', '鼻'],
      ['bù', 'bu4', '布'], ['pá', 'pa2', '爬'], ['pò', 'po4', '破'], ['pī', 'pi1', '批'],
      ['pǔ', 'pu3', '普'], ['mǎ', 'ma3', '马'], ['mō', 'mo1', '摸'], ['mǐ', 'mi3', '米'],
      ['mù', 'mu4', '木'], ['fā', 'fa1', '发'], ['fó', 'fo2', '佛'], ['fǔ', 'fu3', '斧'],
    ];
    expect(Object.keys(MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY.symbols).sort()).toEqual(cases.map(c => c[0]).sort());
    for (const [token, ph, carrier] of cases) expect(prepareMiraTextbookPinyinPronunciation(`请听：${token}。`, version).ssml)
      .toBe(`<speak>请听：<phoneme alphabet="py" ph="${ph}">${carrier}</phoneme>。</speak>`);
  });

  it.each(['bai', 'e', 'baaa', 'bābá', 'bɑ', 'bǎng', 'B', 'pǐ', 'ba1',
    'bā\u0301', 'b\u0304a', 'bK', 'Ⅳ', '𝒃', 'hello', 'constructor', '\x85'])
    ('rejects unknown complete spelling without splitting: %s', text => {
      expect(() => prepareMiraTextbookPinyinPronunciation(`请听${text}。`, version)).toThrow();
    });

  it('keeps whole Chinese words and codepoint boundaries after an astral character', () => {
    expect(prepareMiraTextbookPinyinPronunciation('爸爸和妈妈。', version).ssml)
      .toBe('<speak><phoneme alphabet="py" ph="ba4 ba5">爸爸</phoneme>和<phoneme alphabet="py" ph="ma1 ma5">妈妈</phoneme>。</speak>');
    expect(prepareMiraTextbookPinyinPronunciation('😀<&>"\'爸爸，bā。', version).ssml)
      .toBe('<speak>😀&lt;&amp;&gt;&quot;&apos;<phoneme alphabet="py" ph="ba4 ba5">爸爸</phoneme>，<phoneme alphabet="py" ph="ba1">八</phoneme>。</speak>');
    expect(prepareMiraTextbookPinyinPronunciation('爸、妈、八。', version).ssml).toBe('<speak>爸、妈、八。</speak>');
  });
});

describe('server-registered textbook IUU recipe', () => {
  const version = 'mira.textbook.pinyin-iuu-ssml.v1';

  it('matches the exact backend policy and independent Python physical-body vector', () => {
    expect(MIRA_TEXTBOOK_PINYIN_IUU_PRONUNCIATION_POLICY_SHA256)
      .toBe('09776788ae5c1dfbbf137179be923550e5838256f5abd30ae8b78b5493f2f8fb');
    const source = path.resolve(process.cwd(), '../../../backend/content/textbook_pinyin_pronunciation_iuu.v1.json');
    if (existsSync(source)) expect(MIRA_TEXTBOOK_PINYIN_IUU_PRONUNCIATION_POLICY)
      .toEqual(JSON.parse(readFileSync(source, 'utf8')));
    expect(MIRA_TEXTBOOK_PINYIN_IUU_PRONUNCIATION_POLICY.inputParameters)
      .toEqual(MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.inputParameters);
    expect(MIRA_TEXTBOOK_PINYIN_IUU_PRONUNCIATION_POLICY.listeningRequired).toBe(true);
    const prepared = prepareMiraTextbookPinyinPronunciation('请听i u ü，īíǐì，ūúǔù，ǖǘǚǜ。', version);
    expect(prepared.profile.ssmlSha256).toBe('964a9a10c25aa8d18dc20bdbd4f4d60443801715c546922f36ab35fca53dde17');
    expect(prepared.providerPronunciation.providerBodySha256)
      .toBe('c69c181546708796450e8cf441754dedd9fec457e540c5dca97d3026670b0dc6');
  });

  it('maps three bases and all twelve written tones without granting listening approval', () => {
    const prepared = prepareMiraTextbookPinyinPronunciation('iīíǐìuūúǔùüǖǘǚǜ', version);
    expect([...prepared.ssml.matchAll(/ph="([a-z]+[1-4])">([^<]+)</g)].map(m => [m[1], m[2]]))
      .toEqual([
        ['yi1', '衣'], ['yi1', '衣'], ['yi2', '衣'], ['yi3', '衣'], ['yi4', '衣'],
        ['wu1', '乌'], ['wu1', '乌'], ['wu2', '乌'], ['wu3', '乌'], ['wu4', '乌'],
        ['yu1', '迂'], ['yu1', '迂'], ['yu2', '迂'], ['yu3', '迂'], ['yu4', '迂'],
      ]);
    expect(Object.keys(prepared.profile).sort()).toEqual(['policySha256', 'policyVersion', 'ssmlSha256']);
    expect(prepareMiraTextbookPinyinPronunciation('请听<&>"\'。', version).ssml)
      .toBe('<speak>请听&lt;&amp;&gt;&quot;&apos;。</speak>');
  });

  it.each(['ɑ', 'e', 'é', 'I', 'ı', 'u\u0308', 'i\u0304', '你好hello'])
    ('does not expand this lesson policy to unregistered spelling: %s', text => {
      expect(() => prepareMiraTextbookPinyinPronunciation(text, version)).toThrow();
    });

  it.each([null, '', 'unknown', '__proto__', 'constructor', { policyVersion: version }])
    ('rejects unknown policy selectors without an AOE fallback: %j', selector => {
      expect(() => prepareMiraTextbookPinyinPronunciation('请听。', selector)).toThrow();
    });

  it('validates receipt version and digest as one registered identity', () => {
    for (const selected of [version, MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.policyVersion]) {
      const receipt = prepareMiraTextbookPinyinPronunciation('请听。', selected).providerPronunciation;
      expect(isMiraTextbookPinyinProviderPronunciation(receipt, receipt.sourceTextSha256)).toBe(true);
      const other = selected === version ? MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.policyVersion : version;
      for (const bad of [
        { ...receipt, policyVersion: other }, { ...receipt, policyVersion: 'unknown' },
        { ...receipt, policyVersion: undefined }, { ...receipt, policySha256: '0'.repeat(64) },
        { ...receipt, providerId: 'other-provider' }, { ...receipt, voiceId: 'Serena' },
        { ...receipt, inputParameters: { rate: 2 } },
      ]) expect(isMiraTextbookPinyinProviderPronunciation(bad, receipt.sourceTextSha256)).toBe(false);
    }
  });
});


describe('lesson-bound DTNL whole-token recipe', () => {
  const version = 'mira.textbook.pinyin-dtnl-ssml.v1';

  it('matches the backend frozen object and physical body without granting formal listening approval', () => {
    expect(MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY_SHA256)
      .toBe('20e7b95f0c368e54f2ca219643381d8fec6244ede8d44c7f106a47c7c4a4a709');
    const source = path.resolve(process.cwd(), '../../../backend/content/textbook_pinyin_pronunciation_dtnl.v1.json');
    if (existsSync(source)) expect(MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY)
      .toEqual(JSON.parse(readFileSync(source, 'utf8')));
    expect(MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY.inputParameters)
      .toEqual(MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.inputParameters);
    expect(MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY.approvalBoundary).toMatchObject({
      approvedProbeScope: 'four-base-call-names-and-two-whole-umlaut-syllables-only',
      shortConsonantAccepted: false,
      recipeStatus: 'candidate-pending-exact-formal-whole-sentence-listening',
    });
    expect(MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY.listeningRequired).toBe(true);
    const prepared = prepareMiraTextbookPinyinPronunciation('请听d t n l，ǎ dǎ tǐ nǚ lǘ，大地、马路、泥土。', version);
    expect(prepared.profile.ssmlSha256).toBe('3fc8331cf50551496929bc17dfa7696c06bfb79ced59fb97f06fd647d2f92bc9');
    expect(prepared.providerPronunciation.providerBodySha256).toBe('d8a02ecd04ce96e44fd0c9b5aebc348d8084fad4b73e9234819753d0534a41fa');
    expect(Object.keys(prepared.profile).sort()).toEqual(['policySha256', 'policyVersion', 'ssmlSha256']);
  });

  it('keeps 18 textbook syllables, four call-name recipes and a split vowel as whole tokens', () => {
    const cases = [
      ['d', 'de1', '的'], ['t', 'te1', '特'], ['n', 'ne1', '呢'], ['l', 'le1', '勒'], ['ǎ', 'a3', '啊'],
      ['dǎ', 'da3', '打'], ['dé', 'de2', '得'], ['dī', 'di1', '低'], ['dú', 'du2', '读'],
      ['tā', 'ta1', '他'], ['tè', 'te4', '特'], ['tǐ', 'ti3', '体'], ['tú', 'tu2', '图'],
      ['ná', 'na2', '拿'], ['né', 'ne2', '哪'], ['nǐ', 'ni3', '你'], ['nù', 'nu4', '怒'], ['nǚ', 'nv3', '女'],
      ['lā', 'la1', '拉'], ['lè', 'le4', '乐'], ['lǐ', 'li3', '里'], ['lù', 'lu4', '路'], ['lǘ', 'lv2', '驴'],
    ];
    expect(Object.keys(MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY.symbols).sort()).toEqual(cases.map(c => c[0]).sort());
    for (const [token, ph, carrier] of cases) expect(prepareMiraTextbookPinyinPronunciation(`请听：${token}。`, version).ssml)
      .toBe(`<speak>请听：<phoneme alphabet="py" ph="${ph}">${carrier}</phoneme>。</speak>`);
    expect(prepareMiraTextbookPinyinPronunciation('𠮷<&>"\'大地马路泥土。', version).ssml)
      .toBe('<speak>𠮷&lt;&amp;&gt;&quot;&apos;<phoneme alphabet="py" ph="da4 di4">大地</phoneme><phoneme alphabet="py" ph="ma3 lu4">马路</phoneme><phoneme alphabet="py" ph="ni2 tu3">泥土</phoneme>。</speak>');
    expect(prepareMiraTextbookPinyinPronunciation('大、马、路、土、地、泥。', version).ssml)
      .toBe('<speak>大、马、路、土、地、泥。</speak>');
  });

  it.each(['dt', 'dǎtǐ', 'nǚlǘ', 'dai', 'nv3', 'lv2', 'nü', 'lǜ', 'tí', 'b', 'e', 'D', 'dǎng',
    'd\u030c', 'nǚ\u0304', 'd1', 'dK', 'Ⅳ', '𝒏', 'constructor', '\x85'])
    ('rejects an unknown complete token without falling back to letters: %s', token => {
      expect(() => prepareMiraTextbookPinyinPronunciation(`请听${token}。`, version)).toThrow();
    });

  it('does not accept another recipe digest, provider override or unregistered version', () => {
    const receipt = prepareMiraTextbookPinyinPronunciation('请听nǚ。', version).providerPronunciation;
    expect(isMiraTextbookPinyinProviderPronunciation(receipt, receipt.sourceTextSha256)).toBe(true);
    for (const bad of [
      { ...receipt, policyVersion: 'mira.textbook.pinyin-bpmf-ssml.v1' },
      { ...receipt, policySha256: MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY_SHA256 },
      { ...receipt, policyVersion: 'mira.textbook.pinyin-dtnl-ssml.v2' },
      { ...receipt, voiceId: 'Serena' }, { ...receipt, providerId: 'qwen-tts' },
      { ...receipt, modelId: 'qwen3-tts-flash' },
    ]) expect(isMiraTextbookPinyinProviderPronunciation(bad, receipt.sourceTextSha256)).toBe(false);
    expect(() => prepareMiraTextbookPinyinPronunciation('请听。', 'mira.textbook.pinyin-dtnl-ssml.v2')).toThrow();
    expect(() => prepareMiraTextbookPinyinPronunciation('nǚ')).toThrow(); // Legacy default remains AOE.
    expect(() => prepareMiraTextbookPinyinPronunciation('nǚ', 'mira.textbook.pinyin-bpmf-ssml.v1')).toThrow();
  });
});
