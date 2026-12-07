import { describe, expect, it } from 'vitest';

import {
  canonicalizeMiraFormalResearchFooters,
  hasMiraFormalSlideSpotlightSequence,
  resolveMiraFormalStageId,
  withMiraFormalImageInstructions,
  withMiraFormalVideoInstructions,
} from '@/lib/server/mira-formal-professional-classroom';
import {
  MIRA_LEGACY_PROFESSIONAL_CREATION_POLICY,
  MIRA_IMAGE_PROFESSIONAL_CREATION_POLICY,
  MIRA_INTEGRATED_PROFESSIONAL_CREATION_POLICY,
  MIRA_PROFESSIONAL_CREATION_POLICY,
  MIRA_VIDEO_PROFESSIONAL_CREATION_POLICY,
  MIRA_QWEN3_PLAYFUL_PROFESSIONAL_CREATION_POLICY,
} from '@/lib/server/mira-formal-generation-policy';
import type { Scene } from '@/lib/types/stage';

describe('formal classroom dependency diagnostics', () => {
  const limitedSearch = { type: 'tool_execution_end', data: {
    toolName: 'web_search', isError: true,
    result: { content: [{ type: 'text', text: 'Brave Search error (429): limited' }] },
  } };
  it('identifies a failed search before a classroom was created', () => {
    expect(() => resolveMiraFormalStageId([limitedSearch])).toThrow('FORMAL_PROFESSIONAL_WEB_SEARCH_RATE_LIMITED');
  });
  it('does not relabel a completed stage or ambiguous multiple stages', () => {
    const stage = { type: 'stage_link', data: { stageId: 'original-stage' } };
    expect(resolveMiraFormalStageId([limitedSearch, stage])).toBe('original-stage');
    expect(() => resolveMiraFormalStageId([limitedSearch, stage,
      { type: 'stage_link', data: { stageId: 'other-stage' } },
    ])).toThrow('FORMAL_PROFESSIONAL_STAGE_LINK_INVALID');
  });
  it('does not mistake a successful result mentioning 429 for a provider failure', () => {
    expect(() => resolveMiraFormalStageId([{ ...limitedSearch,
      data: { ...limitedSearch.data, isError: false },
    }])).toThrow('FORMAL_PROFESSIONAL_STAGE_LINK_INVALID');
  });
});

function slide(actions: Scene['actions'], elementId = 'focus-target'): Scene {
  return {
    id: 'slide-1',
    stageId: 'stage-1',
    order: 0,
    type: 'slide',
    title: '聚光讲解',
    content: {
      type: 'slide',
      canvas: {
        id: 'canvas-1',
        viewportSize: 1000,
        viewportRatio: 0.5625,
        elements: [
          {
            id: elementId,
            type: 'text',
            content: '<p>先看这里</p>',
            left: 120,
            top: 120,
            width: 320,
            height: 80,
            rotate: 0,
          },
          {
            id: 'detail-target',
            type: 'text',
            content: '<p>再看这里</p>',
            left: 520,
            top: 120,
            width: 320,
            height: 80,
            rotate: 0,
          },
        ],
      },
    },
    actions,
    createdAt: Date.UTC(2026, 0, 1),
    updatedAt: Date.UTC(2026, 0, 1),
  } as Scene;
}

describe('Mira formal slide spotlight sequence', () => {
  it('adds bounded video teaching instructions only to the new exact policy', () => {
    const original = 'persisted prompt\n';
    for (const policy of [
      MIRA_LEGACY_PROFESSIONAL_CREATION_POLICY,
      MIRA_IMAGE_PROFESSIONAL_CREATION_POLICY,
      MIRA_INTEGRATED_PROFESSIONAL_CREATION_POLICY,
      MIRA_PROFESSIONAL_CREATION_POLICY,
    ]) {
      expect(withMiraFormalVideoInstructions(original, policy)).toBe(original);
      if ('image' in policy)
        expect(withMiraFormalImageInstructions(original, policy)).toContain(
          'Video generation is unavailable for this job.',
        );
    }
    const prompt = withMiraFormalVideoInstructions(
      withMiraFormalImageInstructions(original, MIRA_VIDEO_PROFESSIONAL_CREATION_POLICY),
      MIRA_VIDEO_PROFESSIONAL_CREATION_POLICY,
    );
    expect(prompt).not.toContain('Video generation is unavailable for this job.');
    for (const phrase of [
      'zero videos is valid',
      'ONE generate_video attempt',
      'durationSec=5',
      '720p',
      '16:9',
      'Every generated video must be referenced',
      'Never rely on generated video to prove how many',
    ])
      expect(prompt).toContain(phrase);
  });
  it('adds image teaching limits only to new jobs and preserves the legacy prompt bytes', () => {
    const original = 'persisted legacy prompt\nwith exact whitespace\n';
    expect(
      withMiraFormalImageInstructions(original, MIRA_LEGACY_PROFESSIONAL_CREATION_POLICY),
    ).toBe(original);
    const updated = withMiraFormalImageInstructions(original, MIRA_PROFESSIONAL_CREATION_POLICY);
    expect(updated.startsWith(original)).toBe(true);
    expect(updated).toContain('precise quantities, text, formulas, geometric relationships');
    expect(updated).toContain('with verifiable slide elements or HTML');
    expect(updated).toContain('Never use a generated image as the only basis');
    expect(updated).toContain('mira-formal-qwen-image.v1');
    expect(withMiraFormalImageInstructions(
      original,
      MIRA_QWEN3_PLAYFUL_PROFESSIONAL_CREATION_POLICY,
    )).toContain('mira-formal-qwen-image.v2');
  });
  it('accepts official focus sequences while allowing unfocused transition speech', () => {
    expect(
      hasMiraFormalSlideSpotlightSequence(
        slide([
          { id: 'speech-opening', type: 'speech', text: '我们先看整张图。' },
          { id: 'spotlight-1', type: 'spotlight', elementId: 'focus-target' },
          { id: 'spotlight-2', type: 'spotlight', elementId: 'detail-target' },
          { id: 'speech-focused', type: 'speech', text: '这两个位置共同说明了重点。' },
          { id: 'speech-closing', type: 'speech', text: '现在把它们连起来想一想。' },
        ]),
      ),
    ).toBe(true);

    expect(
      hasMiraFormalSlideSpotlightSequence(
        slide([
          { id: 'speech-1', type: 'speech', text: '顺序错误。' },
          { id: 'spotlight-1', type: 'spotlight', elementId: 'focus-target' },
        ]),
      ),
    ).toBe(false);
    expect(
      hasMiraFormalSlideSpotlightSequence(
        slide([
          { id: 'spotlight-1', type: 'spotlight', elementId: 'missing-target' },
          { id: 'speech-1', type: 'speech', text: '目标不存在。' },
        ]),
      ),
    ).toBe(false);
    expect(
      hasMiraFormalSlideSpotlightSequence(
        slide([
          { id: 'spotlight-1', type: 'spotlight', elementId: 'focus-target' },
          { id: 'speech-1', type: 'speech', text: '第一段。' },
          { id: 'speech-2', type: 'speech', text: '第二段。' },
        ]),
      ),
    ).toBe(true);
    expect(
      hasMiraFormalSlideSpotlightSequence(
        slide(
          Array.from({ length: 21 }, (_, index) => [
            { id: `spotlight-${index}`, type: 'spotlight' as const, elementId: 'focus-target' },
            { id: `speech-${index}`, type: 'speech' as const, text: `第 ${index + 1} 段。` },
          ]).flat(),
        ),
      ),
    ).toBe(false);
  });

  it('canonicalizes only an existing unambiguous source footer', () => {
    const source = {
      title: '汉语拼音韵母表_韵母_韵母表_韵母表图-www.hanyupinyin.cn',
      url: 'http://yunmu.hanyupinyin.cn/yunmubiao/',
      textSha256: 'a'.repeat(64),
    };
    const cited = slide([]);
    cited.id = 'p3';
    if (cited.content.type !== 'slide') throw new Error('invalid fixture');
    const citedText = cited.content.canvas.elements[0]!;
    if (citedText.type !== 'text') throw new Error('invalid fixture');
    citedText.content = '<p>口形参考:汉语拼音韵母表 · www.hanyupinyin.cn</p>';
    const uncited = slide([]);
    uncited.id = 'p4';
    if (uncited.content.type !== 'slide') throw new Error('invalid fixture');
    const uncitedText = uncited.content.canvas.elements[0]!;
    if (uncitedText.type !== 'text') throw new Error('invalid fixture');
    uncitedText.content = '<p>今天学习单韵母</p>';

    const repaired = canonicalizeMiraFormalResearchFooters([cited, uncited], [source]);

    expect(repaired.sourceUrls).toEqual([source.url]);
    expect(repaired.repairedSceneIds).toEqual(['p3']);
    expect(repaired.beforeScenesSha256).not.toBe(repaired.afterScenesSha256);
    expect(JSON.stringify(repaired.scenes[0])).toContain(source.url);
    expect(repaired.scenes[1]).toEqual(uncited);
  });
});
