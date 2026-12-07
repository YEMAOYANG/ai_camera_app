import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';
import * as registry from '@/lib/server/mira-textbook-pinyin-pronunciation';

const version = 'mira.textbook.pinyin-aieiui-ssml.v1';
const policy = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL(
        '../../../../../backend/content/textbook_pinyin_pronunciation_aieiui.v1.json',
        import.meta.url,
      ),
    ),
    'utf8',
  ),
);
const prepare = registry.prepareMiraTextbookPinyinPronunciation;
const probes: Record<string, string[]> = {
  'ɑi，āi、ái、ǎi、ài': ['ai1', 'ai1', 'ai2', 'ai3', 'ai4'],
  'ei，ēi、éi、ěi、èi': ['ei1', 'ei1', 'ei2', 'ei3', 'ei4'],
  'ui，uī、uí、uǐ、uì': ['wei1', 'wei1', 'wei2', 'wei3', 'wei4'],
  'g、āi、gāi；g、u、āi、guāi；l、èi、lèi；t、uǐ、tuǐ': [
    'ge1',
    'ai1',
    'gai1',
    'ge1',
    'wu1',
    'ai1',
    'guai1',
    'le1',
    'ei4',
    'lei4',
    'te1',
    'wei3',
    'tui3',
  ],
  'pái duì': ['pai2', 'dui4'],
  'luó bo': ['luo2', 'bo5'],
};
const priorHashes: Record<string, string> = {
  'mira.textbook.pinyin-aoe-ssml.v1':
    'e325a2ef4706cb6e5cf6b11691d05ee0b30e59ce37d8a06c1528d8c6adf578c7',
  'mira.textbook.pinyin-iuu-ssml.v1':
    '09776788ae5c1dfbbf137179be923550e5838256f5abd30ae8b78b5493f2f8fb',
  'mira.textbook.pinyin-bpmf-ssml.v1':
    '0db25c66499d66ddf8569e6c621d74fc63e344ff3436cfd7908e78e5509a84de',
  'mira.textbook.pinyin-dtnl-ssml.v1':
    '20e7b95f0c368e54f2ca219643381d8fec6244ede8d44c7f106a47c7c4a4a709',
  'mira.textbook.pinyin-garden2-ssml.v1':
    '36c5b794c1e80ff0d6491e83e983d60915229c3f4275d5c69f7ad842588ad72b',
  'mira.textbook.pinyin-gkh-ssml.v1':
    'c007c1ba8cbfab2b565a432de8f3e379290839dbe3f10df678e2b3c4757b382c',
  'mira.textbook.pinyin-jqx-ssml.v1':
    '0f1957af0ce218d3f0323c79886f199a80210d2e1c49a7b68f6dc70071d6366b',
  'mira.textbook.pinyin-zcs-ssml.v1':
    '5d311c9a903e00c9f819ec404af571bf21ef9a9caed229109ec7e2768e73815a',
  'mira.textbook.pinyin-zcs-ssml.v2':
    'aa4ccf02d781fcbec0212f469abdfc035f610de1c5ef56ce8688c7fa8683017c',
  'mira.textbook.pinyin-zhchshr-ssml.v1':
    'e4faadb5854f3813b1ea94a20aee7ff4496dc6f2ac9b889686555d4405c8b800',
  'mira.textbook.pinyin-yw-ssml.v1':
    '77b30e78c17440453999a96b4dfb77fb95bd538e814419289a6bcbc942052335',
  'mira.textbook.pinyin-garden3-ssml.v1':
    '472da6bc4ce841cc9916593db4ec1837576a7ab66761975725d68622264b6e6a',
  'mira.textbook.pinyin-garden3-ssml.v2':
    '9ea68dcd614baeee676492b25f05c2b156d629ceced33a10eebf58ecb2e00f31',
};

describe('AI EI UI registered whole-token pronunciation', () => {
  it('mirrors the backend policy and preserves all prior policy identities', () => {
    expect(registry.MIRA_TEXTBOOK_PINYIN_AIEIUI_PRONUNCIATION_POLICY).toEqual(policy);
    expect(prepare('请听。', version).profile.policySha256).toBe(
      '8b927f95d0f279c31c9ae90c7aebcaf8520c34ed829982fda8aa4dfebadd4188',
    );
    for (const [prior, hash] of Object.entries(priorHashes)) {
      expect(prepare('请听。', prior).profile.policySha256).toBe(hash);
    }
    expect(Object.keys(policy.symbols)).toHaveLength(53);
    expect(policy.words).toEqual({});
    expect(policy.approvalBoundary).toMatchObject({
      formalUseAllowed: false,
      pronunciationApproved: false,
      humanListeningVerified: false,
      perceptualToneVerified: false,
    });
  });

  it.each(Object.entries(probes))(
    'fixes probe %s to its complete phoneme order',
    (text, expected) => {
      const phonemes = [
        ...prepare(text, version).ssml.matchAll(/<phoneme alphabet="py" ph="([^"]+)">/g),
      ].map((match) => match[1]);
      expect(phonemes).toEqual(expected);
    },
  );

  it('keeps all 21 textbook syllables and picture-word tokens whole', () => {
    const text =
      'gāi guāi tái kāi cāi huài kuài lèi bēi péi fēi gěi wéi hēi ' +
      'tuǐ huì duī chuī zuǐ suì ruì；pái duì；luó bo；bái cài；yā lí；xī guā；shū cài；shuǐ guǒ';
    const result = prepare(text, version);
    expect(result.ssml.match(/<phoneme /g) || []).toHaveLength(35);
    expect(result.ssml).toContain('ph="bo5"');
    expect(result.ssml).toContain('ph="shui3"');
  });

  it.each([
    'ai',
    'ai1',
    'ɑi1',
    'ei1',
    'ui1',
    'ūi',
    'úi',
    'ǔi',
    'ùi',
    'u\u0304i',
    'a\u0304i',
    'ɑ\u0304i',
    'āiei',
    'páiduì',
    'luóbo',
    'UI',
    'ｕｉ',
    'constructor',
  ])('rejects unsupported or normalized-looking token %s', (text) => {
    expect(() => prepare(text, version)).toThrow();
  });
});


describe('AI EI UI frozen v4 registration', () => {
  const v4 = 'mira.textbook.pinyin-aieiui-ssml.v4';
  const backendV4 = JSON.parse(readFileSync(fileURLToPath(new URL(
    '../../../../../backend/content/textbook_pinyin_pronunciation_aieiui.v4.json',
    import.meta.url,
  )), 'utf8'));

  it('matches the frozen backend policy without changing v1', () => {
    expect(registry.MIRA_TEXTBOOK_PINYIN_AIEIUI_V4_PRONUNCIATION_POLICY).toEqual(backendV4);
    expect(prepare('请听。', v4).profile.policySha256).toBe(
      'd26d1744a110f0ed327d08cdfeb950fe8f15b198fb322f98aa5611f866c6b8b8',
    );
    expect(prepare('请听。', version).profile.policySha256).toBe(
      '8b927f95d0f279c31c9ae90c7aebcaf8520c34ed829982fda8aa4dfebadd4188',
    );
    expect(prepare('luó bo', version).ssml).toBe(
      '<speak><phoneme alphabet="py" ph="luo2">萝</phoneme> <phoneme alphabet="py" ph="bo5">卜</phoneme></speak>',
    );
  });

  it('uses the approved full-source override only for its exact source', () => {
    expect(prepare('luó bo', v4).ssml).toBe('<speak><sub alias="萝卜">luó bo</sub>。</speak>');
    expect(prepare('请听，luó bo。', v4).ssml).toBe(prepare('请听，luó bo。', version).ssml);
    expect(prepare('luó  bo', v4).ssml).not.toContain('<sub');
    expect(() => prepare(' luó bo', v4)).toThrow();
  });

  it('keeps other whole-token recipes identical and rejects unregistered tokens', () => {
    for (const text of Object.keys(probes).filter(text => text !== 'luó bo')) {
      expect(prepare(text, v4).ssml).toBe(prepare(text, version).ssml);
      expect(prepare(text, v4).providerRequest).toEqual(prepare(text, version).providerRequest);
    }
    for (const text of ['ai', 'ūi', 'bo5', 'luo', 'áí', 'abc', 'u\u0301i']) {
      expect(() => prepare(text, v4)).toThrow();
    }
    expect(() => prepare('请听。', 'mira.textbook.pinyin-aieiui-ssml.v5')).toThrow();
  });
});
