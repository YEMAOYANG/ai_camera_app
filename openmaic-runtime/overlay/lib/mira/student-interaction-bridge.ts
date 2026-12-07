import type { Scene } from '@/lib/types/stage';
import type { InteractionObjective } from '@/lib/server/mira-formal-interaction-design';
import { interactionPayload, type MiraInteractionOperation } from './student-runtime-events';

type ParticipationControl = Pick<MiraInteractionOperation, 'controlSelector' | 'action'>;
type StudentInteractionObjective = InteractionObjective & {
  participationControls?: ParticipationControl[];
};

/** Mirror the backend's reviewed-HTML control scope. The formal plan itself is
 * unchanged; these alternatives record participation, never assessment. */
function participationControls(
  html: string,
  objective: InteractionObjective,
): ParticipationControl[] {
  const original = objective.operation;
  const controls: ParticipationControl[] = [
    { controlSelector: original.controlSelector, action: original.action },
  ];
  if (typeof DOMParser === 'undefined') return controls;
  const document = new DOMParser().parseFromString(html, 'text/html');
  const ids = new Map<string, Element>();
  const duplicates = new Set<string>();
  for (const node of document.querySelectorAll('[id]')) {
    if (ids.has(node.id)) duplicates.add(node.id);
    ids.set(node.id, node);
  }
  for (const id of duplicates) ids.delete(id);
  const reset = objective.exploration?.reset.selector;
  for (const state of objective.exploration?.states ?? []) {
    for (const operation of state.operations) {
      if (
        operation.selector.startsWith('#') &&
        ids.has(operation.selector.slice(1)) &&
        operation.selector !== reset
      ) {
        controls.push({ controlSelector: operation.selector, action: operation.action });
      }
    }
  }
  // Mirror the server: each reviewed state anchors its own direct button
  // group. Never widen to ancestors or unrelated buttons in the scene.
  for (const anchor of [...controls]) {
    const selected = ids.get(anchor.controlSelector.slice(1));
    const parent = selected?.parentElement;
    if (selected?.tagName === 'BUTTON' && parent && !['HTML', 'BODY'].includes(parent.tagName)) {
      for (const [id, node] of ids) {
        if (
          /^[A-Za-z][A-Za-z0-9_-]{0,98}$/.test(id) &&
          node.tagName === 'BUTTON' &&
          node.parentElement === parent &&
          !node.hasAttribute('disabled') &&
          !['reset', 'submit'].includes((node.getAttribute('type') ?? 'button').toLowerCase()) &&
          '#' + id !== reset
        ) {
          controls.push({ controlSelector: '#' + id, action: 'click' });
        }
      }
    }
  }
  return controls.filter(
    (item, index) =>
      controls.findIndex(
        (other) => other.controlSelector === item.controlSelector && other.action === item.action,
      ) === index,
  );
}

/** The persisted plan is public teaching data. The backend independently binds
 * every submission to the frozen professional receipt, never to this parser. */
export function studentInteractionObjectives(
  scenes: readonly Scene[],
): StudentInteractionObjective[] {
  const first = [...scenes]
    .sort((a, b) => a.order - b.order)
    .find((scene) => scene.type === 'interactive');
  if (first?.content.type !== 'interactive') return [];
  const scripts = [
    ...(first.content.html ?? '').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi),
  ];
  const plans = scripts.filter(
    (match) =>
      /\bid\s*=\s*["']mira-interaction-plan["']/i.test(match[1]) &&
      /\btype\s*=\s*["']application\/json["']/i.test(match[1]),
  );
  if (plans.length !== 1) return [];
  try {
    const value = JSON.parse(plans[0][2]);
    return [
      'mira.openmaic.interaction-design-plan.v1',
      'mira.openmaic.interaction-design-plan.v2',
    ].includes(value.schemaVersion) && Array.isArray(value.objectives)
      ? value.objectives
          .filter(
            (item: InteractionObjective) =>
              Number.isInteger(item?.objectiveIndex) &&
              item.objectiveIndex >= 0 &&
              item.objectiveIndex < 30 &&
              item.operation?.sceneId &&
              item.feedback?.sceneId,
          )
          .map((item: InteractionObjective) => {
            const scene = scenes.find((scene) => scene.id === item.operation.sceneId);
            return {
              ...item,
              participationControls: participationControls(
                scene?.content.type === 'interactive' ? (scene.content.html ?? '') : '',
                item,
              ),
            };
          })
      : [];
  } catch {
    return [];
  }
}

export function requiredInteractionsBeforeScene(
  scenes: readonly Scene[],
  targetSceneId: string,
): number[] {
  const target = scenes.find((scene) => scene.id === targetSceneId);
  if (!target) return [];
  return studentInteractionObjectives(scenes)
    .filter((objective) => {
      const operation = scenes.find((scene) => scene.id === objective.operation.sceneId);
      return operation && operation.order < target.order;
    })
    .map((objective) => objective.objectiveIndex);
}

/** Participation is bound to the reviewed control, not to the publisher's
 * sample answer. A private observer supplies actual changed-state evidence;
 * assessment and mastery remain separate from this participation receipt. */
export function matchesStudentInteractionObjective(
  objective: StudentInteractionObjective,
  observation: MiraInteractionOperation,
): boolean {
  try {
    const operation = interactionPayload(observation);
    return (
      objective.objectiveIndex === operation.objectiveIndex &&
      (objective.participationControls ?? [objective.operation]).some(
        (control) =>
          control.controlSelector === operation.controlSelector &&
          control.action === operation.action,
      )
    );
  } catch {
    return false;
  }
}

/** Only this private port is an observation channel. General iframe postMessage,
 * teacher widget actions, another frame and closed/hidden scenes cannot submit. */
export function connectStudentInteractionFrame(options: {
  frame: HTMLIFrameElement;
  objectives: readonly StudentInteractionObjective[];
  onOperation: (operation: MiraInteractionOperation) => Promise<void>;
  active: () => boolean;
}): () => void {
  let connected = true;
  let channel: MessageChannel | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const connect = () => {
    if (!connected) return;
    clearTimeout(retry);
    channel?.port1.close();
    const current = new MessageChannel();
    channel = current;
    let ready = false;
    const saving = new Map<number, Promise<void>>();
    current.port1.onmessage = async (event) => {
      if (!connected || channel !== current) return;
      if (event.data?.type === 'mira:student-interaction-ready') {
        ready = true;
        clearTimeout(retry);
        return;
      }
      const message = event.data;
      if (
        !ready ||
        message?.type !== 'mira:student-interaction' ||
        !Number.isSafeInteger(message.observationId) ||
        message.observationId < 1
      )
        return;
      const acknowledge = (accepted: boolean) => {
        if (connected && channel === current)
          current.port1.postMessage({
            type: 'mira:student-interaction-ack',
            observationId: message.observationId,
            accepted,
          });
      };
      if (!options.active()) {
        acknowledge(false);
        return;
      }
      try {
        const operation = interactionPayload(message.operation);
        const objective = options.objectives.find(
          (item) => item.objectiveIndex === operation.objectiveIndex,
        );
        if (!objective || !matchesStudentInteractionObjective(objective, operation)) {
          acknowledge(false);
          return;
        }
        let result = saving.get(message.observationId);
        if (!result) {
          result = Promise.resolve().then(() => options.onOperation(operation));
          saving.set(message.observationId, result);
        }
        await result;
        acknowledge(true);
      } catch {
        acknowledge(false);
      } finally {
        saving.delete(message.observationId);
      }
    };
    // The first message can arrive before srcDoc has installed its listener.
    // A fresh private port is retried until the observer explicitly acknowledges it.
    retry = setTimeout(connect, 250);
    options.frame.contentWindow?.postMessage(
      { type: 'mira:observe-student-interactions', objectives: options.objectives },
      '*',
      [current.port2],
    );
  };
  options.frame.addEventListener('load', connect);
  connect();
  return () => {
    connected = false;
    clearTimeout(retry);
    options.frame.removeEventListener('load', connect);
    if (channel) {
      channel.port1.onmessage = null;
      channel.port1.close();
    }
  };
}

/** Inject before generated scripts. A captured native MessageChannel endpoint
 * remains in this closure; page scripts only see the ordinary DOM controls.
 * This records browser interaction, not a tamper-proof remote attestation. */
export const STUDENT_INTERACTION_OBSERVER = `<script data-mira-student-interaction-observer>
(function () {
  var port = null, objectives = [], pending = new Map(), completed = new Set(), beforeValues = new WeakMap();
  var unacknowledged = new Map(), nextObservationId = 1;
  var query = document.querySelector.bind(document);
  var schedule = window.setTimeout.bind(window);
  var textGetter = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'innerText').get;
  var send = MessagePort.prototype.postMessage;
  function text(node) { return textGetter.call(node).trim().slice(0, 2000); }
  function submit(observation) {
    observation.saving = true;
    send.call(port, {type:'mira:student-interaction', observationId:observation.id, operation:observation.operation});
  }
  function controls(item) { return item.participationControls || [item.operation]; }
  function feedback(item, control) {
    var node = query(item.feedback.selector);
    if (!(node instanceof HTMLElement) || node === control || node.contains(control) || control.contains(node) ||
        /^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(node.tagName)) return null;
    var rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height || (node.checkVisibility && !node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))) return null;
    return node;
  }
  window.addEventListener('message', function (event) {
    if (event.source !== window.parent || event.data?.type !== 'mira:observe-student-interactions' || !event.ports[0]) return;
    event.stopImmediatePropagation();
    if (port) port.close();
    port = event.ports[0]; objectives = Array.isArray(event.data.objectives) ? event.data.objectives : [];
    pending.clear(); completed.clear(); beforeValues = new WeakMap();
    unacknowledged.forEach(function (observation, index) {
      var item = objectives.find(function (item) { return item.objectiveIndex === index; });
      if (!item || !controls(item).some(function (op) {
        return op.controlSelector === observation.operation.controlSelector && op.action === observation.operation.action;
      })) unacknowledged.delete(index);
      else observation.saving = false;
    });
    var currentPort = port;
    port.onmessage = function (message) {
      if (port !== currentPort || message.data?.type !== 'mira:student-interaction-ack') return;
      unacknowledged.forEach(function (observation, index) {
        if (observation.id !== message.data.observationId) return;
        if (message.data.accepted === true) {
          completed.add(index); unacknowledged.delete(index);
        } else observation.saving = false;
      });
    };
    send.call(port, {type:'mira:student-interaction-ready'});
  }, true);
  // input/change fire after the browser edits a control's value. Capture the
  // value before the trusted gesture, independently of generated handlers.
  function prepare(event) {
    if (!event.isTrusted || !port) return;
    objectives.forEach(function (item) {
      controls(item).forEach(function (op) {
        var control = query(op.controlSelector);
        if (op.action !== 'click' && control &&
            (event.target === control || control.contains(event.target))) {
          beforeValues.set(control, String(control.value));
        }
      });
    });
  }
  function observed(event) {
    if (!event.isTrusted || !port) return;
    objectives.forEach(function (item) {
      if (completed.has(item.objectiveIndex)) return;
      var control, op = controls(item).find(function (candidate) {
        var node = query(candidate.controlSelector);
        if (node && (event.target === node || node.contains(event.target))) { control = node; return true; }
        return false;
      });
      if (!op || !control) return;
      var touch = op.action === 'click' && event.type === 'touchstart';
      if (!touch && (op.action === 'click' ? 'click' : op.action === 'select' ? 'change' : 'input') !== event.type) return;
      // Retry the original trusted observation even when the control's result
      // is now unchanged. The Host reuses its pending idempotent runtime event.
      var unsaved = unacknowledged.get(item.objectiveIndex);
      if (unsaved) { if (!unsaved.saving) submit(unsaved); return; }
      // Some generated controls act on touchstart and cancel the compatibility
      // click. Observe before that handler, while keeping the same logical action.
      // If a click does follow, retain the pre-touch feedback until this bounded
      // observation finishes; replacing it would lose the already changed state.
      var previous = pending.get(item.objectiveIndex);
      if (event.type === 'click' && previous && previous.touch && previous.control === control) return;
      var node = feedback(item, control);
      if (!node) return;
      var before = text(node), beforeValue = beforeValues.get(control), currentPort = port, ticket = {touch:touch,control:control};
      pending.set(item.objectiveIndex, ticket);
      var started = performance.now();
      function inspect() {
        if (port !== currentPort || pending.get(item.objectiveIndex) !== ticket) return;
        var result = feedback(item, control), after = result ? text(result) : '';
        var value = op.action === 'click' ? '' : String(control.value);
        var valueChanged = op.action !== 'click' && beforeValue !== undefined && value !== beforeValue;
        var validValue = op.action === 'click' || (value.trim() && value.length <= 500 &&
          (!control.validity || control.validity.valid));
        if (after && validValue && (after !== before || valueChanged)) {
          pending.delete(item.objectiveIndex);
          var observation = {id:nextObservationId++, saving:false, operation:{objectiveIndex:item.objectiveIndex, controlSelector:op.controlSelector, action:op.action, value:value, feedbackText:after}};
          unacknowledged.set(item.objectiveIndex, observation);
          submit(observation);
        } else if (performance.now() - started < 2000) schedule(inspect, 40);
        else pending.delete(item.objectiveIndex);
      }
      schedule(inspect, 0);
    });
  }
  ['pointerdown','touchstart','keydown','beforeinput'].forEach(function (type) { window.addEventListener(type, prepare, true); });
  ['touchstart','click','input','change'].forEach(function (type) { window.addEventListener(type, observed, true); });
})();
</script>`;
