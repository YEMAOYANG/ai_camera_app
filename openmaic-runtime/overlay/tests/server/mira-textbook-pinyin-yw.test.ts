import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';
import * as registry from '@/lib/server/mira-textbook-pinyin-pronunciation';
const corpus = JSON.parse(readFileSync(process.env.MIRA_YW_CORPUS || fileURLToPath(new URL('../../../../../backend/tests/fixtures/textbook_pinyin_yw/corpus.v1.json', import.meta.url)), 'utf8'));
const version = 'mira.textbook.pinyin-yw-ssml.v1';
const prepare = registry.prepareMiraTextbookPinyinPronunciation;
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
describe('YW exact candidate recipe', () => {
  it('preserves all prior policy hashes and transport, with no approval claim', () => {
    const p = registry.MIRA_TEXTBOOK_PINYIN_YW_PRONUNCIATION_POLICY;
    expect(registry.MIRA_TEXTBOOK_PINYIN_YW_PRONUNCIATION_POLICY_SHA256).toBe(corpus.policySha256);
    expect(p.inputParameters).toEqual(registry.MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.inputParameters);
    expect(p.words).toEqual({});
    for (const [v,h] of Object.entries(corpus.priorHashes)) expect(prepare('请听。',v).profile.policySha256).toBe(h);
    expect(p.approvalBoundary).toMatchObject({formalUseAllowed:false,pronunciationApproved:false,
      humanListeningVerified:false,perceptualToneVerified:false,shortConsonantAccepted:false});
  });
  it.each(corpus.tokens as [string,string,string][])('keeps complete %s as one phoneme', (token,ph,carrier) => {
    expect(prepare('请听：'+token+'。',version).ssml).toBe(`<speak>请听：<phoneme alphabet="py" ph="${ph}">${carrier}</phoneme>。</speak>`);
  });
  it('matches all 112 Python physical request and SSML identities', () => {
    expect(corpus.speech).toHaveLength(112);
    for (const row of corpus.speech) {
      const result = prepare(row.text,version);
      expect(result.providerPronunciation).toEqual(row.providerPronunciation);
      expect(Object.keys(result.profile).sort()).toEqual(['policySha256','policyVersion','ssmlSha256']);
      expect(registry.isMiraTextbookPinyinProviderPronunciation(result.providerPronunciation,sha(row.text))).toBe(true);
    }
    const t='鱼、鸭子、乌鸦、蚂蚁、孩子、房子。';
    expect(prepare(t,version).ssml).toBe(`<speak>${t}</speak>`);
    expect([...prepare('yu、yǔ、u、wǔ。',version).ssml.matchAll(/ph="([a-z]+[1-5])"/g)].map(x=>x[1])).toEqual(['yu1','yu3','wu1','wu3']);
  });
  it.each(['y1','yi1','yū','yú','wā','yuü','yáwá','YW','hello','constructor','ｙ','𝒚','y\u0304','y\x00'])('rejects %s', token => {
    expect(()=>prepare('请听：'+token+'。',version)).toThrow();
  });
  it('rejects unknown profiles and cross-policy receipts', () => {
    expect(()=>prepare('请听。',version+'-unknown')).toThrow();
    const r=prepare('请听：yu。',version);
    for (const v of Object.keys(corpus.priorHashes))
      expect(registry.isMiraTextbookPinyinProviderPronunciation({...r.providerPronunciation,policyVersion:v},sha('请听：yu。'))).toBe(false);
    expect(()=>registry.assertMiraTextbookPinyinProfile({...r.profile,policySha256:'0'.repeat(64)},r.profile)).toThrow();
  });
});
