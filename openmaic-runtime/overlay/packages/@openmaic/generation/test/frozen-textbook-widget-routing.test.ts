import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildPrompt, generateSceneContent, generateWidgetContent, type SceneOutline } from '@openmaic/generation';

const kinds = ['simulation', 'diagram', 'game', 'visualization3d', 'procedural-skill'] as const;
const precise = { concept: 'frozen goal', gameType: 'memory-with-revision',
  keyVariables: { domain: 'positions' }, playerControls: 'listen then move; may revise',
  notTeachingFlowchart: true, geometry: { stroke: 'M0 0 L30 10', sourceSha256: 'a'.repeat(64) } };
const outline = (widgetType: (typeof kinds)[number]): SceneOutline => ({
  id: 'frozen-page', order: 2, title: 'Prescribed task', description: 'change domain state',
  type: 'interactive', widgetType, widgetOutline: precise, keyPoints: ['scope only'],
});
const response = '<html><head></head><body><script id="widget-config" type="application/json">{"type":"game"}</script></body></html>';
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

describe('server-only frozen textbook prompt routing', () => {
  it.each([undefined, 'textbook-v1'] as const)('ignores frozen DOM metadata for historical profile %s', async profile => {
    const capture = async (withContract: boolean) => {
      let captured;
      await generateSceneContent(outline('game'), async (system, user) => {
        captured = { system, user }; return response;
      }, {
        ...(profile ? { textbookPromptProfile: profile } : {}),
        ...(withContract ? { pictureDomContract: {
          schemaVersion: 'mira.frozen-textbook.picture-dom.v1' as const,
          representation: 'initial-dom-img' as const, parser: 'parse5' as const,
          minimumVisibleImages: 1 as const, allowHiddenSentinels: false as const,
          dynamicBehavior: 'reuse-or-move-declared-img' as const,
          sources: [{ assetKey: 'photo', src: '/owned/photo.png', sha256: 'a'.repeat(64) }],
        } } : {}),
      });
      return captured;
    };
    expect(await capture(true)).toEqual(await capture(false));
  });
  it('keeps the pre-v2 frozen-textbook-v1 system bytes as a fixed golden', async () => {
    let captured = { system: '', user: '' };
    await generateSceneContent(outline('game'), async (system, user) => {
      captured = { system, user };
      return response;
    }, { textbookPromptProfile: 'frozen-textbook-v1' });
    expect(captured.system).toContain('# Frozen Textbook Interactive Authoring v1');
    expect(captured.system).not.toContain('28–40 CSS pixels');
    expect(sha256(captured.system)).toBe(
      'ac0e537b7f4a7a9a924b0e38e0872fede189511214c26e5c73e0ddb75a33fc08',
    );
  });
  it.each(kinds)('routes %s through the new contract without generic contradictory instructions', async kind => {
    let captured = { system: '', user: '' };
    await generateSceneContent(outline(kind), async (system, user) => { captured = { system, user }; return response; }, {
      textbookPromptProfile: 'frozen-textbook-v2', allowProceduralSkill: true,
      interactiveIncludeKatex: false, includeWidgetOutline: true, editDirective: 'exact source controller here',
      exactActions: [{ id: 'speech-intro', type: 'speech', text: 'exact words' }],
      assignedImages: [{ id: 'real', pageNumber: 1, src: '/api/classroom-media/stage-fixture/media/real.png', description: 'real teaching picture' }],
    });
    expect(captured.system).toContain('# Frozen Textbook Interactive Authoring v2');
    expect(captured.system).toContain('exactly one `<meta name="mira-responsive-activity"');
    expect(captured.system).toContain('mira.interactive.narration-cues.v1');
    expect(captured.system).toContain('only ready after matching playing');
    expect(captured.system).toContain('If required source bytes or exact implementation details are absent');
    expect(captured.system).toContain('real direct-manipulation HTML experience');
    expect(captured.system).toContain('Tapping and dragging are inputs, not game designs');
    expect(captured.system).toContain('28–40 CSS pixels');
    expect(captured.system).toContain('48 CSS-pixel hit target');
    expect(captured.system).toContain('do not interpret the touch target as a 48–56 pixel visible button');
    expect(captured.system).toContain('button wall');
    expect(captured.user).toContain(JSON.stringify(precise));
    expect(captured.user).toContain('exact source controller here');
    expect(captured.user).toContain('speech-intro');
    expect(captured.user).toContain('/api/classroom-media/stage-fixture/media/real.png');
    expect(captured.system + captured.user).not.toMatch(/localStorage|sessionStorage|indexedDB|speedBonus|correctPoints|56 CSS|44px|Do not use external media assets|\{\{/);
    expect(captured.user).toContain('memory-with-revision');
    expect(captured.system).toContain('touch dimensions');
  });
  it('does not enable procedural widgets when the existing capability is absent', async () => {
    let calls = 0;
    expect(await generateWidgetContent(outline('procedural-skill'), async () => { calls++; return response; }, '', { textbookPromptProfile: 'frozen-textbook-v2' })).toBeNull();
    expect(calls).toBe(0);
  });
  it.each(['game', 'visualization3d'] as const)('keeps historical textbook-v1 %s system and user bytes exact', async kind => {
    let captured: unknown;
    const o = { ...outline(kind), widgetOutline: { gameType: 'quiz', visualizationType: 'geometry' as const, objects: [], interactions: [] } };
    await generateSceneContent(o, async (system, user) => { captured = { system, user }; return response; }, { textbookPromptProfile: 'textbook-v1' });
    const variables = { title: o.title, description: o.description, keyPoints: o.keyPoints.join('\n'), languageDirective: '',
      ...(kind === 'game' ? { gameType: 'Choose puzzle, card or strategy with picture matching, placement, sorting or building for the exact frozen objective. No quiz or assessment.', scoring: {} }
        : { visualizationType: 'geometry', objects: [], interactions: [] }) };
    expect(captured).toEqual(buildPrompt(kind === 'game' ? 'textbook-game-content' : 'textbook-visualization3d-content', variables));
    if (kind === 'game') {
      expect(sha256((captured as { system: string }).system)).toBe(
        'b74b8fe00f30a82c987e7255b1adb167a5d57a19e07988ff2f1cf7fe90b1e149',
      );
    }
  });
});
