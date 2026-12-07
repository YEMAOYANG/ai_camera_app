import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkOutlineAgainstSkill,
  createNativeSkillReadTool,
  findSkill,
  listSkills,
} from '@/lib/server/agent-runtime/skills';
import {
  composeMiraFormalSceneSkillContext,
  formalSkillReferencePaths,
  prepareMiraFormalSkillBundle,
} from '@/lib/server/mira-formal-skill-policy';

const policyReference =
  'mira-primary-courseware/references/meaningful-interactivity.v1.json';

describe('meaningful textbook interaction source and context', () => {
  it('permits consecutive renderers and explanatory pages without relaxing native schema checks', async () => {
    const deep = (await findSkill('deep-interactive'))!;
    const outlines = [
      { order: 0, type: 'slide', title: 'Notice the problem' },
      {
        order: 1,
        type: 'interactive',
        title: 'Arrange and count',
        widgetType: 'simulation',
        widgetOutline: { concept: 'one-to-one counting' },
      },
      {
        order: 2,
        type: 'interactive',
        title: 'Rearrange and compare',
        widgetType: 'simulation',
        widgetOutline: { concept: 'count is independent of arrangement' },
      },
      { order: 3, type: 'slide', title: 'Explain the evidence' },
      { order: 4, type: 'slide', title: 'Model checking' },
      { order: 5, type: 'pbl', title: 'Use the same idea in a new situation' },
    ];
    expect(checkOutlineAgainstSkill(outlines, deep.constraints)).toEqual([]);
    expect(
      checkOutlineAgainstSkill(
        outlines.map((scene, index) =>
          index === 1 ? { ...scene, widgetType: 'invented-renderer' } : scene,
        ),
        deep.constraints,
      ),
    ).toContain('widget types not allowed by the skill: invented-renderer');
    expect(
      checkOutlineAgainstSkill(
        outlines.map((scene, index) =>
          index === 1 ? { ...scene, widgetOutline: {} } : scene,
        ),
        deep.constraints,
      ),
    ).toContain('`widgetOutline.concept` missing on scene(s) 1');
  });

  it('makes the source-bound author projection readable without creating a second policy identity', async () => {
    const installed = await listSkills();
    const primary = installed.find(
      (skill) => skill.id === 'mira-primary-courseware',
    )!;
    const path = resolve(
      primary.filePath,
      '..',
      'references/meaningful-interactivity.v1.json',
    );
    const text = await readFile(path, 'utf8');
    const projection = JSON.parse(text);
    expect(projection).toMatchObject({
      schemaVersion: 'mira.textbook.author-experience-projection.v1',
      policyId: 'mira-textbook-author-experience-projection',
      version: 1,
      sourcePolicySchemaVersion: 'mira.textbook.interaction-policy.v1',
      sourcePolicyId: 'mira-textbook-meaningful-interactivity',
      sourcePolicyVersion: 6,
      sourcePolicySha256: '724b598914f131c9848aca2303c3f756024ec2078d8a970990f4febb14e2c6c8',
    });
    expect(projection.projectionBoundary).toContain('不是第二份完整策略');
    expect(projection.appliesTo).toEqual(['chinese', 'math', 'english', 'science']);
    expect(projection.htmlGameExperienceContract).toMatchObject({
      purpose: expect.stringContaining('HTML'),
      stage: expect.stringContaining('主要画面'),
      controls: expect.stringContaining('28–40px'),
    });
    expect(
      projection.rules.find(
        (rule: { id: string }) => rule.id === 'free_html_game_stage_and_compact_controls',
      )?.requirement,
    ).toContain('至少48px是命中区，不是可视尺寸');
    expect(
      projection.rules.find((rule: { id: string }) => rule.id === 'low_reading_and_accessibility')
        ?.requirement,
    ).toContain('可视控件不必同样巨大');

    const skillText = await readFile(primary.filePath, 'utf8');
    expect(skillText).toContain('frozen `pagePlan`');
    expect(skillText).toContain('free HTML, inline SVG and canvas');
    expect(skillText).toContain('ordinary auxiliary controls are normally 28–40px visually');
    expect(skillText).not.toContain('prefer 6–8 pages');
    expect(skillText).not.toContain('Use one to four quiz pages');
    expect(skillText).not.toContain('all four locked assessment questions');
    expect(skillText).not.toContain('at least every second page');

    const read = createNativeSkillReadTool(installed, () => undefined);
    const result = await read.execute('read-meaningful-interaction-policy', {
      path,
      offset: 1,
      limit: text.split(/\r?\n/).length,
    });
    expect(result).not.toMatchObject({ isError: true });
    expect(result.content).toEqual([{ type: 'text', text }]);
    expect(result.details).toMatchObject({
      path,
      offset: 1,
      sourceHash: createHash('sha256').update(text).digest('hex').slice(0, 16),
    });

    // The new workbench freezes and dispatches the full policy explicitly.
    // The public Skill body is intentionally upgraded, while the extra policy
    // reference remains outside the legacy bundle and frozen prompt profiles.
    expect(formalSkillReferencePaths('math')).not.toContain(policyReference);
    const legacy = await prepareMiraFormalSkillBundle(installed, 'math');
    expect(
      legacy.resources.some(
        (resource) => resource.resourcePath === policyReference,
      ),
    ).toBe(false);
    expect(
      composeMiraFormalSceneSkillContext(legacy, {
        sceneType: 'interactive',
        phase: 'content',
      }).contextSha256,
    ).toBe('ce511ff36462925733f62e66cd6f20ecdf6fd02f953f3694d671d9e4b166768a');
  });
});
