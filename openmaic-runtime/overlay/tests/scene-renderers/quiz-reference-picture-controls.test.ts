import { readFileSync } from 'node:fs';
import postcss, { type AtRule } from 'postcss';
import { expect, it } from 'vitest';
import { CLASSROOM_TOUCH_CONTROL_SIZE } from '../../lib/ui/classroom-controls';

it('keeps the portalled student picture controls at touch size on short landscape screens', () => {
  const css = postcss.parse(readFileSync('components/scene-renderers/quiz-reference-picture.module.css', 'utf8'));
  const sizeRules: { selector: string; query: string; size: string }[] = [];
  css.walkRules((rule) => {
    for (const declaration of rule.nodes) {
      if (declaration.type !== 'decl' || declaration.prop !== '--mira-classroom-secondary-size') continue;
      expect(rule.parent?.type).toBe('atrule');
      const media = rule.parent as AtRule;
      expect(media.name).toBe('media');
      sizeRules.push({ selector: rule.selector, query: media.params, size: declaration.value });
    }
  });

  expect(sizeRules).toEqual([{
    selector: ":global(html[data-mira-student-theme='storybook']) .dialog",
    query: '(max-width: 640px) and (max-height: 380px) and (orientation: landscape)',
    size: CLASSROOM_TOUCH_CONTROL_SIZE + 'px',
  }]);
});
