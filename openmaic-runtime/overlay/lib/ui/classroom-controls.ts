import { installGuidedTouchLayout } from '@/lib/interactive/guided-media-layout';

export const CLASSROOM_TOUCH_CONTROL_SIZE = 48;

export const COURSEWARE_GAME_CARD_SCALE_MESSAGE = 'mira:courseware-game-card-scale';

// A fixed iframe can be scaled by the classroom as well as by the courseware
// kit itself (--k). Size the kit's existing buttons in rendered CSS pixels.
export const coursewareGameCardControls = `<style data-mira-courseware-game-card-controls>
  #cv > #gcard > .card > button.btn.xl:is(#g-next, #g-retry) {
    --mira-game-card-target: calc(${CLASSROOM_TOUCH_CONTROL_SIZE}px / var(--k, 1) / var(--mira-widget-scale, 1));
    min-width: var(--mira-game-card-target) !important;
    min-height: var(--mira-game-card-target) !important;
  }
  [data-guided-media-activity][data-mira-guided-touch-layout] > :is([data-media-gesture], button[data-media-trigger]) {
    position: absolute !important;
    box-sizing: border-box !important;
    inset: var(--mira-guided-touch-top) auto auto var(--mira-guided-touch-left) !important;
    width: var(--mira-guided-touch-size) !important;
    height: var(--mira-guided-touch-size) !important;
    min-width: var(--mira-guided-touch-size) !important;
    min-height: var(--mira-guided-touch-size) !important;
  }
  [data-mira-guided-touch-layout] > button[data-media-trigger] {
    font-size: calc(var(--mira-guided-touch-size) / 3) !important;
    padding: 0 !important;
    line-height: 1 !important;
  }
  [data-mira-guided-touch-layout] > [data-media-gesture] > :first-child {
    width: 72% !important;
    height: 72% !important;
  }
  [data-mira-guided-touch-layout] > [data-media-gesture] svg {
    width: 70% !important;
    height: 70% !important;
  }
</style><script>
  const syncGuidedTouchLayout = (${installGuidedTouchLayout.toString()})(${CLASSROOM_TOUCH_CONTROL_SIZE});
  window.addEventListener('message', function(event) {
    const data = event.data;
    if (event.source !== window.parent || !event.isTrusted || data?.type !== ${JSON.stringify(COURSEWARE_GAME_CARD_SCALE_MESSAGE)}
        || !Number.isFinite(data.scale) || data.scale <= 0) return;
    document.documentElement.style.setProperty('--mira-widget-scale', String(data.scale));
    syncGuidedTouchLayout(data.scale);
  });
</script>`;

/** One presentation contract for native classroom utilities and isolated games.
 * Picture answers, draggable objects and visibility remain author-owned. */
export function classroomControlCss(target: 'native' | 'iframe' = 'native'): string {
  const utility =
    ':is(.tools, #tools) > button:is(#start, #replay, #again, #finish, #reset, #restart, #retry, #listen, #hint)';
  const control =
    target === 'iframe'
      ? `:is(${utility}, button[data-mira-activity-control]):not([data-mira-picture-choice]):not([draggable="true"])`
      : '[data-mira-control][data-mira-control]';
  const primary =
    target === 'iframe'
      ? `${control}:is(#start, #finish, [data-mira-activity-control="primary"])`
      : `${control}[data-mira-control="primary"]`;
  const toolbar = `${control}[data-mira-control="toolbar"]`;
  // Iframe CSS precedes authored rules. Override normal inline dimensions,
  // without changing display, visibility, pointer events or authored content.
  const p = target === 'iframe' ? ' !important' : '';
  // A child can still use a compact viewport with a mouse or trackpad.
  const compactNativeToolbar = target === 'native' ? `
@media (max-width: 640px), (max-width: 1024px) and (max-height: 500px) {
  [data-mira-classroom-root] [data-mira-chrome="playback-controls"] {
    --mira-classroom-toolbar-size: ${CLASSROOM_TOUCH_CONTROL_SIZE}px;
  }
}
` : '';
  return `
:root {
  --mira-classroom-secondary-size: ${CLASSROOM_TOUCH_CONTROL_SIZE}px;
  --mira-classroom-primary-size: ${CLASSROOM_TOUCH_CONTROL_SIZE}px;
  --mira-classroom-toolbar-size: ${CLASSROOM_TOUCH_CONTROL_SIZE}px;
  --mira-control-surface: var(--mira-orbit-panel, #fffbf3);
  --mira-control-hover: var(--mira-orbit-raised, #f2eadb);
  --mira-control-line: var(--mira-orbit-line, #ded4c2);
  --mira-control-ink: var(--mira-orbit-text, #303b38);
  --mira-control-muted: var(--mira-orbit-muted, #6d726b);
  --mira-control-accent: var(--mira-orbit-lime, #f3c65b);
  --mira-control-active: var(--mira-orbit-cyan, #786747);
  --mira-control-danger: #9b3f32;
  --mira-control-danger-surface: #fff0e9;
}
${control} {
  --mira-control-size: var(--mira-classroom-secondary-size)${p};
  --mira-control-icon: 18px${p};
  --mira-control-font: 14px${p};
  box-sizing: border-box${p};
  flex-shrink: 0${p};
  align-items: center${p};
  justify-content: center${p};
  gap: 6px${p};
  width: auto${p};
  min-width: var(--mira-control-size)${p};
  height: var(--mira-control-size)${p};
  min-height: var(--mira-control-size)${p};
  padding: 6px 10px${p};
  border: 1px solid var(--mira-control-line)${p};
  border-radius: 8px${p};
  background: var(--mira-control-surface)${p};
  color: var(--mira-control-ink)${p};
  box-shadow: none${p};
  font-family: inherit${p};
  font-size: var(--mira-control-font)${p};
  font-weight: 500${p};
  line-height: 20px${p};
  text-decoration: none${p};
  cursor: pointer${p};
  touch-action: manipulation${p};
  transition: background-color 150ms, border-color 150ms${p};
}
${control} > svg {
  flex: 0 0 var(--mira-control-icon)${p};
  width: var(--mira-control-icon)${p};
  height: var(--mira-control-icon)${p};
  max-width: var(--mira-control-icon)${p};
  max-height: var(--mira-control-icon)${p};
  vertical-align: middle${p};
}
${control} > span {
  margin: 0${p};
  font-size: inherit${p};
  font-weight: inherit${p};
  line-height: inherit${p};
}
${control} [data-mira-indicator="whiteboard-content"],
${control} [data-mira-indicator="discussion-active"] {
  width: 6px${p};
  height: 6px${p};
  min-width: 6px${p};
  min-height: 6px${p};
  flex: 0 0 6px${p};
  border-radius: 50%${p};
}
${control} [data-mira-indicator="whiteboard-content"] { background: var(--mira-control-accent)${p}; }
${control} [data-mira-indicator="discussion-active"] { background: var(--mira-control-danger)${p}; }
${control}[data-mira-control-icon] {
  width: var(--mira-control-size)${p};
  padding: 0${p};
}
${toolbar} {
  --mira-control-size: var(--mira-classroom-toolbar-size)${p};
  --mira-control-icon: 16px${p};
  --mira-control-font: 12px${p};
  border-color: transparent${p};
  background: transparent${p};
  color: var(--mira-control-muted)${p};
  padding-inline: 6px${p};
}
${primary} {
  --mira-control-size: var(--mira-classroom-primary-size)${p};
  border-color: var(--mira-control-accent)${p};
  background: var(--mira-control-accent)${p};
  color: var(--mira-control-ink)${p};
  padding-inline: 14px${p};
}
${target === 'iframe' ? `
/* A projected 48px card action has no room for the ordinary primary inset.
   Match that primary selector's specificity so its important padding and line
   height cannot turn the original complete label into an overflowing column. */
${primary}[data-mira-student-activity-card-action="narrow"] {
  padding: 2px !important;
  font-size: 14px !important;
  line-height: 1.1 !important;
  white-space: normal !important;
  overflow-wrap: anywhere !important;
}
` : ''}
${control}:hover:not(:disabled) { background: var(--mira-control-hover)${p}; }
${primary}:hover:not(:disabled) { background: var(--mira-control-accent)${p}; }
${toolbar}[aria-pressed="true"], ${toolbar}[data-mira-control-active="true"] {
  color: var(--mira-control-active)${p};
  background: var(--mira-control-hover)${p};
}
${control}[data-mira-control-tone="danger"] { color: var(--mira-control-danger)${p}; background: var(--mira-control-danger-surface)${p}; }
${control}:disabled { opacity: .4${p}; cursor: default${p}; }
${control}:focus-visible { outline: 2px solid var(--mira-control-active)${p}; outline-offset: 2px${p}; }
@media (hover: hover) and (pointer: fine) {
  :root {
    --mira-classroom-secondary-size: 36px;
    --mira-classroom-primary-size: 40px;
    --mira-classroom-toolbar-size: 30px;
  }
}
@media (any-pointer: coarse) {
  :root {
    --mira-classroom-secondary-size: ${CLASSROOM_TOUCH_CONTROL_SIZE}px;
    --mira-classroom-primary-size: ${CLASSROOM_TOUCH_CONTROL_SIZE}px;
    --mira-classroom-toolbar-size: ${CLASSROOM_TOUCH_CONTROL_SIZE}px;
  }
}
${compactNativeToolbar}@media (prefers-reduced-motion: reduce) {
  ${control} { transition: none${p}; }
}
`;
}
