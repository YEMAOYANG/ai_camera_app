import { CLASSROOM_TOUCH_CONTROL_SIZE } from '@/lib/ui/classroom-controls';

const TARGET = CLASSROOM_TOUCH_CONTROL_SIZE;
const GAP = 8;

// The certified Classic controls already reserve two columns on the left.
// Their upper row is free; put the one visible ready/finish action there,
// outside the scaled illustration and above music and teacher replay.
export const studentActivityCardActionsCss = `
  body > button[data-mira-student-activity-card-action] {
    position: absolute;
    left: var(--mira-student-card-left);
    top: var(--mira-student-card-top);
    width: ${TARGET * 2 + GAP}px !important;
    min-width: ${TARGET}px !important;
    max-width: ${TARGET * 2 + GAP}px !important;
    --mira-classroom-primary-size: ${TARGET}px;
    transform: none !important;
    z-index: 21;
  }
  body > button[data-mira-student-activity-card-action='narrow'] {
    padding: 2px !important;
    font-size: 14px !important;
    line-height: 1.1 !important;
    white-space: normal !important;
    overflow-wrap: anywhere;
  }
`;

/** Runs inside the existing authenticated controls adapter. It never clones
 * a button or runs game callbacks; the original native click handler owns it. */
export const studentActivityCardActionsScript = `
  const cardActions = (() => {
    const marker = 'data-mira-student-activity-card-action';
    const ownedAttrs = [marker, 'data-mira-activity-control'];
    const ownedStyles = ['--mira-student-card-left', '--mira-student-card-top', 'width'];
    const candidates = [['ready', 'start-btn'], ['finish', 'btn-again']];
    let current = null, observed = null;
    const observer = typeof window.MutationObserver === 'function'
      ? new window.MutationObserver(schedule) : null;

    function restore() {
      if (!current) return;
      const {button, placeholder, attrs, styles, hadStyle} = current;
      // innerHTML replacement destroys the old card's button too. Never
      // resurrect that obsolete listener in a newly rendered finish card.
      if (placeholder.parentNode) {
        move(button, placeholder.parentNode, placeholder);
        placeholder.remove();
      } else if (button.parentNode === document.body) button.remove();
      ownedAttrs.forEach((name, i) => {
        if (attrs[i] === null) button.removeAttribute(name);
        else button.setAttribute(name, attrs[i]);
      });
      ownedStyles.forEach((name, i) => {
        const [value, priority] = styles[i];
        if (value) button.style.setProperty(name, value, priority);
        else button.style.removeProperty(name);
      });
      if (!hadStyle && !button.getAttribute('style')) button.removeAttribute('style');
      current = null;
    }

    function visible(node, canvas) {
      for (let parent = node; parent; parent = parent.parentElement) {
        if (parent.hidden || parent.classList.contains('gone') || parent.classList.contains('hide')
            || parent.getAttribute('aria-hidden') === 'true') return false;
        const style = typeof window.getComputedStyle === 'function' ? window.getComputedStyle(parent) : parent.style;
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse'
            || style.opacity === '0') return false;
        if (parent === canvas) return true;
      }
      return false;
    }

    function sync(plan, canvas) {
      if (observed !== canvas) {
        observer?.disconnect();
        observer?.observe(canvas, {subtree:true, childList:true, attributes:true,
          attributeFilter:['class','style','hidden','disabled','aria-hidden']});
        observed = canvas;
      }
      if (current && (!current.placeholder.isConnected || current.overlay.parentElement !== canvas
          || current.button.parentNode !== document.body || current.button.hidden
          || !visible(current.overlay, canvas))) restore();
      // Only the reflowed board needs its between-round button moved. The
      // ordinary in-board control still uses the original scale-aware style.
      const boardCards = plan.compact
        ? [...candidates, ['gcard', 'g-next'], ['gcard', 'g-retry']]
        : candidates;
      const overlays = boardCards.flatMap(([overlayId, buttonId]) => {
        const matches = canvas.querySelectorAll(':scope > #' + overlayId);
        const overlay = matches.length === 1 ? matches[0] : null;
        if (!overlay || !visible(overlay, canvas)) return [];
        const cards = overlay.querySelectorAll(':scope > .card');
        if (cards.length !== 1) return [];
        const card = cards[0];
        if (current?.overlay === overlay && current.card === card && current.button.id === buttonId) return [current];
        const buttons = card.querySelectorAll(':scope > button.btn.xl#' + buttonId);
        if (buttons.length !== 1 || card.querySelectorAll('button').length !== 1) return [];
        const button = buttons[0];
        if ((button.hasAttribute('type') && button.type !== 'button') || button.closest('form')
            || button.matches('[data-mira-picture-choice], [draggable="true"], [role="radio"]')
            || button.hasAttribute(marker) || !visible(button, canvas)) return [];
        return [{overlay, card, button}];
      });
      const {left, top, width} = plan.compact?.cardAction ?? {
        left: plan.buttons[0].left,
        top: plan.buttons[0].top - ${TARGET + GAP},
        width: ${TARGET * 2 + GAP},
      };
      if (overlays.length !== 1 || top < 6 || left < 6
          || (!plan.compact && left + width > plan.canvas.left - ${GAP})) { restore(); return; }
      const selected = overlays[0];
      if (current && current !== selected) restore();
      if (!current) {
        const {button, card, overlay} = selected;
        const placeholder = document.createElement('span');
        placeholder.setAttribute('data-mira-student-card-placeholder', '');
        placeholder.setAttribute('aria-hidden', 'true');
        // Keep the exact authored footprint, including font and box shadow,
        // so the result pictures and card retain their original geometry.
        placeholder.className = button.className;
        placeholder.style.cssText = button.style.cssText;
        placeholder.style.setProperty('visibility', 'hidden', 'important');
        placeholder.style.setProperty('pointer-events', 'none', 'important');
        placeholder.textContent = button.textContent;
        button.before(placeholder);
        current = {button, card, overlay, placeholder,
          attrs:ownedAttrs.map(name => button.getAttribute(name)),
          styles:ownedStyles.map(name => [button.style.getPropertyValue(name), button.style.getPropertyPriority(name)]),
          hadStyle:button.hasAttribute('style')};
        button.setAttribute('data-mira-activity-control', 'primary');
        move(button, document.body, canvas.nextSibling);
      }
      // Classic appends its result photos after creating the finish button.
      // Keep its button's placeholder last even when the photos arrive later.
      if (current.placeholder !== current.card.lastElementChild) current.card.append(current.placeholder);
      // The shared utility rule uses :is() with ID specificity and width:auto
      // !important. Manage this one projected width inline, then restore its
      // original value and priority when the authored card regains the node.
      const mode = width === ${TARGET} ? 'narrow' : '';
      if (current.button.getAttribute(marker) !== mode) current.button.setAttribute(marker, mode);
      for (const [name, value, priority] of [[ownedStyles[0], left + 'px', ''], [ownedStyles[1], top + 'px', ''], [ownedStyles[2], width + 'px', 'important']]) {
        if (current.button.style.getPropertyValue(name) !== value || current.button.style.getPropertyPriority(name) !== priority) current.button.style.setProperty(name, value, priority);
      }
    }
    return {sync, restore:() => {observer?.disconnect(); observed = null; restore();}};
  })();
`;
