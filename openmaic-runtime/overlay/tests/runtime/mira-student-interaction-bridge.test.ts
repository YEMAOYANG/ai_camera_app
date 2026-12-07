import { describe, expect, it } from 'vitest';
import { runInNewContext } from 'node:vm';
import type { Scene } from '@/lib/types/stage';
import type { InteractionObjective } from '@/lib/server/mira-formal-interaction-design';
import type { MiraInteractionOperation } from '@/lib/mira/student-runtime-events';
import {
  studentInteractionObjectives,
  requiredInteractionsBeforeScene,
  matchesStudentInteractionObjective,
  STUDENT_INTERACTION_OBSERVER,
} from '@/lib/mira/student-interaction-bridge';

const objective = {
  objectiveIndex: 0,
  demonstration: { sceneId: 'demo', quote: '把两个部分合起来' },
  operation: { sceneId: 'operate', controlSelector: '#quantity', action: 'range', value: '12' },
  feedback: {
    sceneId: 'operate',
    selector: '#result',
    textIncludes: '一个十两个一',
    reasonQuote: '十个一是一个十',
  },
  independentJudgment: { sceneId: 'quiz', questionId: 'q4' },
};
const scenes = [
  { id: 'demo', order: 0, type: 'slide', content: { type: 'slide' } },
  {
    id: 'operate',
    order: 1,
    type: 'interactive',
    content: {
      type: 'interactive',
      html: `<script type="application/json" id="mira-interaction-plan">${JSON.stringify({ schemaVersion: 'mira.openmaic.interaction-design-plan.v1', objectives: [objective] })}</script>`,
    },
  },
  { id: 'quiz', order: 2, type: 'quiz', content: { type: 'quiz', questions: [] } },
] as Scene[];
describe('student interaction teaching-plan navigation', () => {
  it('leaves historical courses unaffected and requires operation before later independent pages', () => {
    expect(studentInteractionObjectives([])).toEqual([]);
    expect(studentInteractionObjectives(scenes)).toEqual([
      {
        ...objective,
        participationControls: [{ controlSelector: '#quantity', action: 'range' }],
      },
    ]);
    expect(requiredInteractionsBeforeScene(scenes, 'operate')).toEqual([]);
    expect(requiredInteractionsBeforeScene(scenes, 'quiz')).toEqual([0]);
    expect(requiredInteractionsBeforeScene(scenes, 'demo')).toEqual([]);
  });
});

const fractionObjectives: InteractionObjective[] = [
  {
    ...objective,
    objectiveIndex: 0,
    operation: { sceneId: 'operate', controlSelector: '#numerator-plus', action: 'click' },
    feedback: {
      sceneId: 'operate',
      selector: '#reason',
      textIncludes: '50%',
      reasonQuote: '2÷4=0.5',
    },
  },
  {
    ...objective,
    objectiveIndex: 1,
    operation: { sceneId: 'operate', controlSelector: '#denominator-plus', action: 'click' },
    feedback: {
      sceneId: 'operate',
      selector: '#reason',
      textIncludes: '20%',
      reasonQuote: '1÷5=0.2',
    },
  },
];

describe('student participation is independent of publication sample answers', () => {
  it('binds the actual 3/5 observation to its declared control without requiring 2/4 or 1/5', () => {
    const observation: MiraInteractionOperation = {
      objectiveIndex: 0,
      controlSelector: '#numerator-plus',
      action: 'click',
      value: '',
      feedbackText: '3÷5=0.6，也就是60%。',
    };
    expect(matchesStudentInteractionObjective(fractionObjectives[0], observation)).toBe(true);
    for (const invalid of [
      { ...observation, objectiveIndex: 1 },
      { ...observation, controlSelector: '#reset' },
      { ...observation, action: 'fill' as const, value: '3' },
      { ...observation, value: 'invented-button-value' },
      { ...observation, feedbackText: '   ' },
    ]) {
      expect(matchesStudentInteractionObjective(fractionObjectives[0], invalid)).toBe(false);
    }
  });

  it('accepts the actual input value rather than the reviewer sample value', () => {
    expect(
      matchesStudentInteractionObjective(objective as InteractionObjective, {
        objectiveIndex: 0,
        controlSelector: '#quantity',
        action: 'range',
        value: '13',
        feedbackText: '十三个一，可以合成一个十和三个一。',
      }),
    ).toBe(true);
  });
});

// Run the production injected script against an isolated DOM/event simulator.
// This does not open a browser or send any learning-progress request. Trusted
// and synthetic event flags explicitly exercise the observer's boundary.
class ObserverElement {
  value = '';
  visible = true;
  validity = { valid: true };
  constructor(
    public tagName: string,
    public textContent = '',
  ) {}
  get innerText() {
    return this.textContent;
  }
  contains(target: unknown) {
    return target === this;
  }
  getBoundingClientRect() {
    return { width: this.visible ? 100 : 0, height: this.visible ? 30 : 0 };
  }
  checkVisibility() {
    return this.visible;
  }
}
class ObserverPort {
  messages: Array<{ type: string; observationId?: number; operation?: MiraInteractionOperation }> =
    [];
  onmessage?: (message: { data: unknown }) => void;
  get observations() {
    return this.messages
      .filter((message) => message.type === 'mira:student-interaction')
      .map((message) => message.operation!);
  }
  acknowledge(accepted: boolean) {
    const observation = this.messages.findLast(
      (message) => message.type === 'mira:student-interaction',
    )!;
    this.onmessage?.({
      data: {
        type: 'mira:student-interaction-ack',
        observationId: observation.observationId,
        accepted,
      },
    });
  }
  closed = false;
  close() {
    this.closed = true;
  }
  postMessage(message: ObserverPort['messages'][number]) {
    this.messages.push(message);
  }
}

function observerHarness(plan: InteractionObjective[]) {
  const nodes = new Map<string, ObserverElement>();
  for (const item of plan) {
    nodes.set(
      item.operation.controlSelector,
      new ObserverElement(item.operation.action === 'click' ? 'BUTTON' : 'INPUT'),
    );
    nodes.set(item.feedback.selector, new ObserverElement('OUTPUT', '原来的可见反馈'));
  }
  const listeners = new Map<string, Array<(event: Record<string, unknown>) => void>>();
  const queue: Array<{ at: number; run: () => void }> = [];
  let now = 0;
  const parent = {};
  const emit = (type: string, event: Record<string, unknown>) => {
    for (const listener of listeners.get(type) ?? []) listener(event);
  };
  runInNewContext(
    STUDENT_INTERACTION_OBSERVER.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''),
    {
      window: {
        parent,
        setTimeout: (run: () => void, delay = 0) => queue.push({ at: now + delay, run }),
        addEventListener: (type: string, listener: (event: Record<string, unknown>) => void) => {
          listeners.set(type, [...(listeners.get(type) ?? []), listener]);
        },
      },
      document: { querySelector: (selector: string) => nodes.get(selector) },
      HTMLElement: ObserverElement,
      MessagePort: ObserverPort,
      performance: { now: () => now },
    },
  );
  const connect = (source: object = parent) => {
    const port = new ObserverPort();
    emit('message', {
      source,
      data: { type: 'mira:observe-student-interactions', objectives: plan },
      ports: [port],
      stopImmediatePropagation() {},
    });
    return port;
  };
  const flush = () => {
    const end = now + 2100;
    while (queue.length) {
      queue.sort((a, b) => a.at - b.at);
      if (queue[0].at > end) break;
      const next = queue.shift()!;
      now = next.at;
      next.run();
    }
    now = end;
  };
  const dispatch = (type: string, control: ObserverElement, trusted = true) =>
    emit(type, { type, target: control, isTrusted: trusted });
  return { nodes, connect, flush, dispatch };
}

describe('injected student observer observes changes without rehearsing golden answers', () => {
  it('waits for saved ACK and retries the same trusted observation after rejection and reconnect', () => {
    const h = observerHarness(fractionObjectives);
    const port = h.connect();
    expect(port.messages).toEqual([{ type: 'mira:student-interaction-ready' }]);
    const control = h.nodes.get('#numerator-plus')!;
    h.dispatch('click', control);
    h.nodes.get('#reason')!.textContent = '3÷5=0.6，也就是60%。';
    h.flush();
    port.acknowledge(false);
    h.dispatch('click', control, false);
    h.flush();
    expect(port.observations).toHaveLength(1);
    const currentPort = h.connect();
    h.dispatch('click', control); // Feedback no longer changes, but the actual observation is retained.
    h.flush();
    expect(currentPort.observations).toEqual(port.observations);
    currentPort.acknowledge(true);
    h.dispatch('click', control);
    h.nodes.get('#reason')!.textContent = '后续探索';
    h.flush();
    expect(currentPort.observations).toHaveLength(1);
  });

  it('keeps pre-touch feedback when a compatibility click arrives before polling and reports once', () => {
    const h = observerHarness(fractionObjectives);
    const port = h.connect();
    const control = h.nodes.get('#numerator-plus')!;
    h.dispatch('touchstart', control);
    h.nodes.get('#reason')!.textContent = '触摸操作后的可见反馈';
    h.dispatch('click', control);
    h.flush();
    h.dispatch('click', control);
    h.nodes.get('#reason')!.textContent = '重复事件后的反馈';
    h.flush();
    expect(port.observations).toHaveLength(1);
    expect(port.observations[0]).toMatchObject({
      action: 'click',
      feedbackText: '触摸操作后的可见反馈',
    });
  });

  it('rejects synthetic and unchanged touches and expires their pending observation before a later click', () => {
    const h = observerHarness(fractionObjectives);
    const port = h.connect();
    const control = h.nodes.get('#numerator-plus')!;
    h.dispatch('touchstart', control, false);
    h.nodes.get('#reason')!.textContent = '脚本改了反馈';
    h.flush();
    h.dispatch('touchstart', control);
    h.flush();
    expect(port.observations).toEqual([]);
    h.dispatch('click', control);
    h.nodes.get('#reason')!.textContent = '之后真实点击的新反馈';
    h.flush();
    expect(port.observations).toHaveLength(1);
  });

  it('records real numerator and denominator button changes ending at 3/5 and 60%', () => {
    const h = observerHarness(fractionObjectives);
    const port = h.connect();
    const reason = h.nodes.get('#reason')!;
    reason.textContent = '2÷5=0.4，也就是40%。';
    h.dispatch('click', h.nodes.get('#numerator-plus')!);
    reason.textContent = '3÷5=0.6，也就是60%。';
    h.flush();
    reason.textContent = '3÷4=0.75，也就是75%。';
    h.dispatch('click', h.nodes.get('#denominator-plus')!);
    reason.textContent = '3÷5=0.6，也就是60%。';
    h.flush();
    expect(port.observations).toEqual([
      {
        objectiveIndex: 0,
        controlSelector: '#numerator-plus',
        action: 'click',
        value: '',
        feedbackText: '3÷5=0.6，也就是60%。',
      },
      {
        objectiveIndex: 1,
        controlSelector: '#denominator-plus',
        action: 'click',
        value: '',
        feedbackText: '3÷5=0.6，也就是60%。',
      },
    ]);
    expect(
      port.observations.every((observation) =>
        matchesStudentInteractionObjective(
          fractionObjectives[observation.objectiveIndex],
          observation,
        ),
      ),
    ).toBe(true);
  });

  it('observes an actual control-value change even when rounded visible feedback stays the same', () => {
    const h = observerHarness([objective as InteractionObjective]);
    const port = h.connect();
    const control = h.nodes.get('#quantity')!;
    control.value = '10';
    h.nodes.get('#result')!.textContent = '接近一个十';
    h.dispatch('beforeinput', control);
    control.value = '11';
    h.dispatch('input', control);
    h.flush();
    expect(port.observations).toEqual([
      {
        objectiveIndex: 0,
        controlSelector: '#quantity',
        action: 'range',
        value: '11',
        feedbackText: '接近一个十',
      },
    ]);
  });

  it('rejects synthetic operations, undeclared controls/actions, unchanged state and empty or hidden feedback', () => {
    const h = observerHarness(fractionObjectives);
    const port = h.connect();
    const control = h.nodes.get('#numerator-plus')!;
    const reason = h.nodes.get('#reason')!;
    h.dispatch('click', control, false);
    reason.textContent = '脚本改成60%';
    h.flush();
    h.dispatch('click', new ObserverElement('BUTTON'));
    reason.textContent = '另一个按钮改成60%';
    h.flush();
    h.dispatch('input', control);
    reason.textContent = '错误事件改成60%';
    h.flush();
    h.dispatch('click', control);
    h.flush();
    h.dispatch('click', control);
    reason.textContent = '';
    h.flush();
    reason.textContent = '隐藏反馈之前';
    reason.visible = false;
    h.dispatch('click', control);
    reason.textContent = '隐藏反馈之后';
    h.flush();
    expect(port.observations).toEqual([]);
  });

  it('rejects invalid control values despite generated feedback changing', () => {
    const h = observerHarness([objective as InteractionObjective]);
    const port = h.connect();
    const control = h.nodes.get('#quantity')!;
    control.value = '10';
    h.dispatch('beforeinput', control);
    control.value = 'invalid';
    control.validity.valid = false;
    h.dispatch('input', control);
    h.nodes.get('#result')!.textContent = '请重新输入';
    h.flush();
    expect(port.observations).toEqual([]);
  });

  it('rejects another frame handshake and pending observations from the replaced private port', () => {
    const h = observerHarness(fractionObjectives);
    const foreign = h.connect({});
    const control = h.nodes.get('#numerator-plus')!;
    const reason = h.nodes.get('#reason')!;
    h.dispatch('click', control);
    reason.textContent = '3÷5=0.6，也就是60%。';
    h.flush();
    expect(foreign.observations).toEqual([]);

    const oldPort = h.connect();
    h.dispatch('click', control);
    reason.textContent = '4÷5=0.8，也就是80%。';
    const currentPort = h.connect();
    h.flush();
    expect(oldPort.closed).toBe(true);
    expect(oldPort.observations).toEqual([]);
    expect(currentPort.observations).toEqual([]);
  });
});
