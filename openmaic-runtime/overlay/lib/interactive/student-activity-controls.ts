import { intersectClientBoxes, type ClientBox } from '@/lib/edit/visible-client-rect';
import { mapEmbeddedActivityDocument } from '@/lib/mira/activity-checkpoint-adapters';
import type { Scene } from '@/lib/types/stage';
import { CLASSROOM_TOUCH_CONTROL_SIZE } from '@/lib/ui/classroom-controls';
import { injectIntoDocumentHead } from '@/lib/utils/html-document';
import { fitGenUiViewport, GENUI_LOGICAL_HEIGHT, GENUI_LOGICAL_WIDTH } from './logical-viewport';
import { studentActivityCardActionsCss, studentActivityCardActionsScript } from './student-activity-card-actions';

export const SHORT_LANDSCAPE_QUERY = '(max-width: 640px) and (max-height: 380px) and (orientation: landscape)';
export const STUDENT_ACTIVITY_CONTROLS_MESSAGE = 'mira:student-activity-controls';
export const STUDENT_ACTIVITY_INPUT_SCOPE_MESSAGE = 'mira:student-activity-input-scope';
export const STUDENT_ACTIVITY_INPUT_STATUS_MESSAGE = 'mira:student-activity-input-status';
const SHA256 = /^[a-f0-9]{64}$/;
const GAP = 8;
const EDGE = 6;
const TARGET = CLASSROOM_TOUCH_CONTROL_SIZE;
// The approved Classic v1 stylesheet gives each original button a 94px minimum height.
const CLASSIC_V1_CONTROL_SIZE = 94;
const PITCH = TARGET + GAP;
const ROWS = 2;
const railWidth = (columns: number) => columns * PITCH - GAP;

// Preserve the original slot order for the iframe and keep left/right
// adjacent when the right rail has to fold into two columns.
const BUTTONS = [
  { role: 'music', side: 'left', column: 0, row: 1, narrowColumn: 0, narrowRow: 1 },
  { role: 'replay', side: 'left', column: 1, row: 1, narrowColumn: 1, narrowRow: 1 },
  { role: 'left', side: 'right', column: 0, row: 1, narrowColumn: 0, narrowRow: 1 },
  { role: 'right', side: 'right', column: 2, row: 1, narrowColumn: 1, narrowRow: 1 },
  { role: 'up', side: 'right', column: 1, row: 0, narrowColumn: 0, narrowRow: 0 },
  { role: 'down', side: 'right', column: 1, row: 1, narrowColumn: 0, narrowRow: 2 },
  { role: 'action', side: 'right', column: 2, row: 0, narrowColumn: 1, narrowRow: 0 },
] as const;

type Template = NonNullable<Scene['miraStudentActivityControls']>['template'];
type Input = Exclude<typeof BUTTONS[number]['role'], 'music' | 'replay'>;
const HORIZONTAL = ['left', 'right', 'action'] as const;
const FOUR_DIRECTIONS = [...HORIZONTAL, 'up', 'down'] as const;
const CLASSIC_V1_INPUTS: Record<Template, readonly Input[]> = {
  bubbleMaze: FOUR_DIRECTIONS,
  compareSnake: FOUR_DIRECTIONS,
  fallingTiles: [...HORIZONTAL, 'down'],
  fireflySwing: HORIZONTAL,
  listenDelivery: FOUR_DIRECTIONS,
  magnetMarbles: HORIZONTAL,
  orchardCatch: HORIZONTAL,
  platformHop: [...HORIZONTAL, 'up'],
  shapeBridge: [...HORIZONTAL, 'up'],
  shadowStage: FOUR_DIRECTIONS,
  shutterScout: FOUR_DIRECTIONS,
  slideMerge: FOUR_DIRECTIONS,
  sortingDepot: FOUR_DIRECTIONS,
  wordBubbles: HORIZONTAL,
};

function isClassicV1Template(template: unknown): template is Template {
  return typeof template === 'string' && Object.prototype.hasOwnProperty.call(CLASSIC_V1_INPUTS, template);
}

function templateForControlsKey(key: string | undefined): Template | undefined {
  const parts = key?.split(':');
  if (!parts || parts.length !== 4) return;
  const [release, content, template, version] = parts;
  if (version === '1' && SHA256.test(release) && SHA256.test(content)
      && isClassicV1Template(template)) return template;
}

export function studentActivityControlsKey(
  studentMode: boolean,
  stage: { readonly id: string } | null | undefined,
  scene: Scene | null | undefined,
): string | undefined {
  const fixedTextbook = (stage as { fixedTextbook?: unknown } | null | undefined)?.fixedTextbook;
  const binding = scene?.miraStudentActivityControls;
  if (!studentMode || fixedTextbook !== true || !stage || !scene || scene.miraPageSummary
      || !/^tbpub_[a-f0-9]{24}$/.test(stage.id) || scene.stageId !== stage.id || scene.miraActivity
      || scene.type !== 'interactive' || scene.content.type !== 'interactive'
      || typeof scene.content.html !== 'string' || !scene.content.html.trim()
      || !binding || Object.keys(binding).length !== 5
      || binding.schemaVersion !== 'mira.textbook.student-activity-controls.v1' || binding.version !== 1
      || typeof binding.releaseSha256 !== 'string' || !SHA256.test(binding.releaseSha256)
      || typeof binding.contentSha256 !== 'string' || !SHA256.test(binding.contentSha256)
      || !isClassicV1Template(binding.template)) return;
  // The gateway binds the source HTML before media embedding. The delivered
  // HTML differs, so the runtime pairs that certified identity with its srcDoc.
  return [binding.releaseSha256, binding.contentSha256, binding.template, binding.version].join(':');
}

type ControlPoint = Pick<ClientBox, 'left' | 'top'>;

export interface StudentActivityControlsPlan {
  readonly canvas: ClientBox;
  readonly buttons: readonly ControlPoint[];
  // Only the constrained short-screen layouts move the fitted board.
  readonly compact?: {
    readonly viewport: Pick<ClientBox, 'width' | 'height'>;
    readonly cardAction: ControlPoint & { readonly width: number };
  };
}

function planCompactControls(slot: ClientBox, visible: ClientBox): StudentActivityControlsPlan | null {
  const viewport = { width: slot.width, height: slot.height };
  const { width, height } = visible;
  const offset = (point: ControlPoint): ControlPoint => ({
    left: point.left + visible.left - slot.left,
    top: point.top + visible.top - slot.top,
  });
  const compactSideRails = () => {
    const folded = height >= railWidth(3) + EDGE * 2;
    const directionRail = railWidth(folded ? 2 : 3) + GAP + EDGE;
    // A folded layout keeps the board centered and leaves its companion
    // visuals the same clear space on the left as in the ordinary layout.
    const utilityRail = folded ? directionRail : TARGET + GAP + EDGE;
    if (width <= utilityRail + directionRail || height < railWidth(ROWS) + EDGE * 2) return null;
    const left = EDGE;
    const right = width - directionRail + GAP;
    const utilityTop = (height - railWidth(ROWS)) / 2;
    const directionTop = folded ? (height - railWidth(3)) / 2 : utilityTop;
    const cardAction = folded
      ? { left: right + PITCH, top: directionTop + 2 * PITCH, width: TARGET }
      : { left: right, top: directionTop, width: TARGET };
    return {
      canvas: fitGenUiViewport({
        left: utilityRail, top: 0, width: width - utilityRail - directionRail, height,
      }, 'fixed').box,
      buttons: BUTTONS.map(({ side, column, row, narrowColumn, narrowRow }, index) => side === 'left'
        ? { left, top: utilityTop + index * PITCH }
        : { left: right + (folded ? narrowColumn : column) * PITCH,
          top: directionTop + (folded ? narrowRow : row) * PITCH }),
      compact: { viewport, cardAction },
    };
  };
  const compactFooter = () => {
    const directionColumns = BUTTONS.length - 2;
    const allColumns = BUTTONS.length + 2; // the main card action spans two columns
    const singleRow = width >= railWidth(allColumns) + EDGE * 2;
    const controlsHeight = singleRow ? TARGET : railWidth(ROWS);
    if (height <= controlsHeight + GAP + EDGE || width < railWidth(directionColumns) + EDGE * 2) return null;
    const top = height - EDGE - controlsHeight;
    const utilityLeft = (width - railWidth(singleRow ? allColumns : 4)) / 2;
    const gameLeft = singleRow ? utilityLeft + 4 * PITCH : (width - railWidth(directionColumns)) / 2;
    return {
      canvas: fitGenUiViewport({ left: 0, top: 0, width, height: top - GAP }, 'fixed').box,
      buttons: BUTTONS.map((_, index) => index < 2
        ? { left: utilityLeft + index * PITCH, top }
        : { left: gameLeft + (index - 2) * PITCH, top: top + (singleRow ? 0 : PITCH) }),
      compact: { viewport, cardAction: { left: utilityLeft + 2 * PITCH, top, width: railWidth(2) } },
    };
  };

  const side = compactSideRails();
  const footer = compactFooter();
  const result = !side || (footer && footer.canvas.width > side.canvas.width) ? footer : side;
  // A strip narrower than the direction rail is not a usable game board.
  if (!result || result.canvas.width < railWidth(3)) return null;
  return {
    canvas: { ...result.canvas, ...offset(result.canvas) },
    buttons: result.buttons.map(offset),
    compact: { viewport, cardAction: { ...result.compact.cardAction, ...offset(result.compact.cardAction) } },
  };
}

export function planStudentActivityControls(
  slot: ClientBox, clip: ClientBox, key?: string, allowCompactReflow = false,
): StudentActivityControlsPlan | null {
  if (![slot, clip].every(box => [box.left, box.top, box.width, box.height].every(Number.isFinite)
      && box.width > 0 && box.height > 0)) return null;
  const visible = intersectClientBoxes(slot, clip);
  const reflow = () => {
    // Keep controls strictly inside the clip. Tolerate at most the iframe's
    // one-CSS-pixel rounding difference, never a slot clipped by another panel.
    if (!allowCompactReflow || !templateForControlsKey(key)
        || slot.width - visible.width > 1 || slot.height - visible.height > 1) return null;
    return planCompactControls(slot, visible);
  };
  const { box: canvas } = fitGenUiViewport(slot, 'fixed');
  const left = canvas.left - GAP - railWidth(2);
  const right = canvas.left + canvas.width + GAP;
  const leftTop = visible.top + (visible.height - railWidth(ROWS)) / 2;
  if (left < visible.left + EDGE || leftTop < visible.top + EDGE || canvas.top < visible.top
      || canvas.top + canvas.height > visible.top + visible.height) return reflow();

  const rightEdge = visible.left + visible.width - EDGE;
  const narrow = right + railWidth(3) > rightEdge;
  let rightTop = leftTop;
  if (narrow) {
    const template = templateForControlsKey(key);
    if (!template || right + railWidth(2) > rightEdge) return reflow();
    const rows = CLASSIC_V1_INPUTS[template].includes('down') ? 3 : ROWS;
    rightTop = visible.top + (visible.height - railWidth(rows)) / 2;
    if (rightTop < visible.top + EDGE) return reflow();
  }

  return {
    canvas: { ...canvas, left: canvas.left - slot.left, top: canvas.top - slot.top },
    buttons: BUTTONS.map(({ side, column, row, narrowColumn, narrowRow }) => ({
      left: (side === 'left' ? left : right) + (narrow ? narrowColumn : column) * PITCH - slot.left,
      top: (side === 'left' ? leftTop : rightTop) + (narrow ? narrowRow : row) * PITCH - slot.top,
    })),
  };
}

export function studentActivityControlsBelowTouchTarget(slot: ClientBox): boolean {
  return fitGenUiViewport(slot, 'fixed').scale * CLASSIC_V1_CONTROL_SIZE < TARGET;
}

export function compactActivityViewport(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia(SHORT_LANDSCAPE_QUERY).matches;
}

export function subscribeCompactActivityViewport(update: () => void): () => void {
  const media = window.matchMedia?.(SHORT_LANDSCAPE_QUERY);
  media?.addEventListener('change', update);
  return () => media?.removeEventListener('change', update);
}

const RAILS_ATTRIBUTE = 'data-mira-student-activity-rails';
const BUTTON_ATTRIBUTE = 'data-mira-student-activity-rail-button';
const BOARD_ATTRIBUTE = 'data-mira-student-activity-board';
const shimStyle = `<style data-mira-student-activity-controls>
  ${studentActivityCardActionsCss}
  body > #cv[${BOARD_ATTRIBUTE}] {
    left: var(--mira-board-center-x) !important;
    top: var(--mira-board-center-y) !important;
    --k: var(--mira-board-scale) !important;
  }
  .arc-pad[data-mira-student-input-locked] {
    opacity: .55;
  }
  .arc-controls[${RAILS_ATTRIBUTE}] {
    position: absolute; inset: 0; pointer-events: none;
    --mira-classroom-secondary-size: ${TARGET}px;
  }
  .arc-controls[${RAILS_ATTRIBUTE}] button[${BUTTON_ATTRIBUTE}] {
    position: absolute;
    left: var(--mira-student-activity-button-left);
    top: var(--mira-student-activity-button-top);
    touch-action: none !important;
  }
</style>`;

/** Install a dormant adapter in this exact document. Resizing and visibility
 * only change the plan message, never srcDoc or the authored game state. */
export function injectStudentActivityControls(html: string, key: string): string {
  const template = templateForControlsKey(key);
  if (!template) return html;
  if (html.includes('<script data-mira-student-activity-controls>')) return html;
  const inputs = CLASSIC_V1_INPUTS[template];
  const slots = BUTTONS.flatMap(({ role }, slot) => {
    if (role === 'music' || role === 'replay') {
      const kind = role === 'music' ? 'music' : 'voice';
      return [{ slot, selector: 'button.arc-key.arc-' + kind + '[data-game-native-space]:not([data-arc-input])' }];
    }
    return inputs.includes(role)
      ? [{ slot, selector: 'button.arc-key[data-arc-input="' + role + '"]:not(.arc-music,.arc-voice,[data-game-native-space])' }]
      : [];
  });
  const shim = shimStyle + `<script data-mira-student-activity-controls>
(function () {
  const key = ${JSON.stringify(key)};
  const slots = ${JSON.stringify(slots)};
  const slotCount = ${BUTTONS.length};
  const railsAttribute = ${JSON.stringify(RAILS_ATTRIBUTE)};
  const buttonAttribute = ${JSON.stringify(BUTTON_ATTRIBUTE)};
  const roles = [buttonAttribute, 'data-mira-activity-control', 'data-mira-control-icon'];
  const styles = ['--mira-student-activity-button-left', '--mira-student-activity-button-top'];
  const boardAttribute = ${JSON.stringify(BOARD_ATTRIBUTE)};
  const boardProperties = ['--mira-board-center-x', '--mira-board-center-y', '--mira-board-scale'];
  let plan = null, mounted = null, board = null, frame = 0;
  let inputActive = false, inputFrame = 0, motionPad = null, inputReported = null;
  const lockedAttribute = 'data-mira-student-input-locked';

  ${studentActivityCardActionsScript}

  function restoreInput() {
    if (!motionPad) return;
    const {pad, inert} = motionPad;
    pad.removeAttribute(lockedAttribute);
    if (inert === null) pad.removeAttribute('inert');
    else pad.setAttribute('inert', inert);
    motionPad = null;
  }

  function isMotionLocked() {
    const game = window.K?.game?.current;
    return inputActive && game?.state === 'play' && (game.auto === true || game.paused === true);
  }

  function syncInput() {
    inputFrame = 0;
    const pad = document.querySelector('body > #cv.classic-arcade > .arc-controls > .arc-pad, body > .arc-controls > .arc-pad');
    const locked = Boolean(pad && isMotionLocked());
    if (motionPad && (!locked || motionPad.pad !== pad)) restoreInput();
    // Keep the authored narration-owned disabled flags on the buttons.
    // Lock the original pad as a group while the teacher owns its input.
    if (locked && !motionPad) {
      motionPad = {pad, inert:pad.getAttribute('inert')};
      pad.setAttribute('inert', '');
      pad.setAttribute(lockedAttribute, '');
    }
    if (!inputActive) { inputReported = null; return; }
    if (locked !== inputReported) {
      inputReported = locked;
      window.parent.postMessage({ type: ${JSON.stringify(STUDENT_ACTIVITY_INPUT_STATUS_MESSAGE)}, key, locked }, '*');
    }
  }

  function scheduleInput() {
    if (!inputFrame) inputFrame = window.requestAnimationFrame(syncInput);
  }

  function restoreBoard() {
    if (!board) return;
    const {canvas, kit, oldScale} = board;
    canvas.removeAttribute(boardAttribute);
    boardProperties.forEach(name => canvas.style.removeProperty(name));
    if (kit) {
      const fittedScale = Number.parseFloat(document.documentElement.style.getPropertyValue('--k'));
      kit.scale = fittedScale > 0 ? fittedScale : oldScale;
    }
    board = null;
  }

  function positionBoard(canvas) {
    if (board && (board.canvas !== canvas || !plan.compact)) restoreBoard();
    if (!plan.compact) return;
    if (canvas.offsetWidth !== ${GENUI_LOGICAL_WIDTH} || canvas.offsetHeight !== ${GENUI_LOGICAL_HEIGHT}) return;
    const {left, top, width, height} = plan.canvas;
    if (!board) {
      const kit = window.K?.stage?.() === canvas && typeof window.K.scale === 'number' ? window.K : null;
      board = {canvas, kit, oldScale: kit?.scale};
      canvas.setAttribute(boardAttribute, '');
    }
    const scale = width / ${GENUI_LOGICAL_WIDTH};
    const values = [left + width / 2 + 'px', top + height / 2 + 'px', String(scale)];
    boardProperties.forEach((name, index) => {
      if (canvas.style.getPropertyValue(name) !== values[index]) canvas.style.setProperty(name, values[index]);
    });
    // K uses the same transform for logical overlays and its drawing resolution.
    if (board.kit) board.kit.scale = scale;
  }

  function move(bar, parent, before) {
    const focus = bar.contains(document.activeElement) ? document.activeElement : null;
    if (typeof parent.moveBefore === 'function' && bar.isConnected && parent.isConnected) {
      parent.moveBefore(bar, before);
    } else parent.insertBefore(bar, before);
    if (focus && document.activeElement !== focus) focus.focus({ preventScroll: true });
  }

  function restore() {
    cardActions.restore();
    restoreBoard();
    if (!mounted) return;
    const { canvas, bar, following, buttons, original } = mounted;
    if (bar.parentNode === document.body && canvas.isConnected) {
      move(bar, canvas, following?.parentNode === canvas ? following : null);
    }
    bar.removeAttribute(railsAttribute);
    buttons.forEach((button, index) => {
      const state = original[index];
      roles.forEach((name, i) => {
        if (state.attrs[i] === null) button.removeAttribute(name);
        else button.setAttribute(name, state.attrs[i]);
      });
      styles.forEach((name, i) => {
        const [value, priority] = state.styles[i];
        if (value) button.style.setProperty(name, value, priority);
        else button.style.removeProperty(name);
      });
      if (!state.hadStyle && !button.getAttribute('style')) button.removeAttribute('style');
    });
    mounted = null;
  }

  function selectButtons(bar, active) {
    const pads = bar.querySelectorAll(':scope > div.arc-pad');
    if (!bar.matches('div.arc-controls') || bar.hasAttribute(railsAttribute) !== active
        || bar.children.length !== 3 || pads.length !== 1 || pads[0].children.length !== slots.length - 2
        || bar.querySelectorAll('button').length !== slots.length) return null;
    const groups = slots.map(({ slot, selector }) =>
      (slot < 2 ? bar : pads[0]).querySelectorAll(':scope > ' + selector));
    if (groups.some(group => group.length !== 1 || group[0].type !== 'button'
        || group[0].matches('[data-mira-picture-choice], [draggable="true"], [role="radio"]')
        || group[0].hasAttribute(buttonAttribute) !== active)) return null;
    const buttons = groups.map(group => group[0]);
    return new Set(buttons).size === slots.length ? buttons : null;
  }

  function apply() {
    frame = 0;
    const canvases = document.querySelectorAll('body > #cv.classic-arcade');
    const canvas = canvases.length === 1 ? canvases[0] : null;
    const viewport = plan?.compact?.viewport;
    if (!plan || !canvas || (viewport &&
        (Math.abs(viewport.width - window.innerWidth) > 1 || Math.abs(viewport.height - window.innerHeight) > 1))) {
      restore();
      return;
    }
    positionBoard(canvas);
    const bounds = canvas.getBoundingClientRect();
    // A similarly shaped document or a slot whose layout is still changing
    // cannot put controls into the illustration or over an adjacent panel.
    if (!['left', 'top', 'width', 'height'].every(name => Math.abs(bounds[name] - plan.canvas[name]) <= 1)) {
      restore();
      return;
    }
    const bars = canvas.querySelectorAll(':scope > .arc-controls');
    const bar = mounted?.bar ?? (bars.length === 1 ? bars[0] : null);
    const buttons = bar && selectButtons(bar, Boolean(mounted));
    if (!buttons || (mounted && (mounted.canvas !== canvas || bar.parentNode !== document.body
        || bars.length !== 0 || buttons.some((button, index) => button !== mounted.buttons[index])))) {
      restore();
      return;
    }
    if (!mounted) {
      const original = buttons.map(button => ({
        attrs: roles.map(name => button.getAttribute(name)),
        hadStyle: button.hasAttribute('style'),
        styles: styles.map(name => [button.style.getPropertyValue(name), button.style.getPropertyPriority(name)]),
      }));
      mounted = { canvas, bar, following: bar.nextSibling, buttons, original };
      bar.setAttribute(railsAttribute, '');
      for (const button of buttons) {
        button.setAttribute(buttonAttribute, '');
        button.setAttribute('data-mira-activity-control', 'secondary');
        button.setAttribute('data-mira-control-icon', '');
      }
      move(bar, document.body, canvas.nextSibling);
    }
    mounted.buttons.forEach((button, index) => {
      const { left, top } = plan.buttons[slots[index].slot];
      button.style.setProperty(styles[0], left + 'px');
      button.style.setProperty(styles[1], top + 'px');
    });
    cardActions.sync(plan, canvas);
  }

  function schedule() {
    if (plan && !frame) frame = window.requestAnimationFrame(apply);
  }

  window.addEventListener('message', event => {
    const data = event.data;
    if (event.source !== window.parent || !event.isTrusted) return;
    if (data?.type === 'SET_WIDGET_STATE' && inputActive) {
      scheduleInput();
      // A real demonstration may pause on its scoped port without a new
      // widget state message. Observing that port does not consume its reply.
      const port = event.ports[0];
      const syncPort = packet => {
        if (packet.data?.type === 'cancel' || packet.data?.type === 'release') scheduleInput();
      };
      port?.addEventListener('message', syncPort);
      return;
    }
    if (data?.key !== key) return;
    if (data.type === ${JSON.stringify(STUDENT_ACTIVITY_INPUT_SCOPE_MESSAGE)}) {
      if (typeof data.active === 'boolean') {
        inputActive = data.active;
        scheduleInput();
      }
      return;
    }
    if (data.type !== ${JSON.stringify(STUDENT_ACTIVITY_CONTROLS_MESSAGE)}) return;
    const next = data.plan;
    if (next !== null && (!next?.canvas || !Array.isArray(next.buttons) || next.buttons.length !== slotCount
        || ['left', 'top', 'width', 'height'].some(name => !Number.isFinite(next.canvas[name]))
        || next.buttons.some(button => !Number.isFinite(button?.left) || !Number.isFinite(button?.top)))) return;
    if (next?.compact) {
      const {viewport, cardAction: card} = next.compact;
      if (!viewport || !Number.isFinite(viewport.width) || !Number.isFinite(viewport.height)
          || !card || !Number.isFinite(card.left) || !Number.isFinite(card.top)
          || ![${TARGET}, ${railWidth(2)}].includes(card.width)) return;
    }
    plan = next;
    if (!plan) {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      restore();
      return;
    }
    schedule();
  });
  window.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();
    const movement = ['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(key);
    const action = key === ' ' && !event.target?.closest?.('[data-game-native-space]');
    if (isMotionLocked() && (movement || action)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  window.addEventListener('resize', schedule);
  document.addEventListener('DOMContentLoaded', () => {
    schedule();
    if (inputActive) scheduleInput();
  }, { once: true });
})();
</script>`;
  const inject = (document: string) => injectIntoDocumentHead(document, shim);
  // Large Gateway deliveries replace the outer document with the activity.
  // Install the adapter inside the replacement so it survives document.open().
  return mapEmbeddedActivityDocument(html, inject) ?? inject(html);
}
