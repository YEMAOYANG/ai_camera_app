// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import postcss, { type AtRule, type Rule } from 'postcss';
import { act, createElement, Fragment } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InteractiveIframeHost } from '@/components/scene-renderers/InteractiveIframeHost';
import { InteractiveRenderer } from '@/components/scene-renderers/interactive-renderer';
import {
  injectStudentActivityControls,
  planStudentActivityControls,
  SHORT_LANDSCAPE_QUERY,
  STUDENT_ACTIVITY_CONTROLS_MESSAGE,
  STUDENT_ACTIVITY_INPUT_SCOPE_MESSAGE,
  STUDENT_ACTIVITY_INPUT_STATUS_MESSAGE,
  studentActivityControlsBelowTouchTarget,
  studentActivityControlsKey,
} from '@/lib/interactive/student-activity-controls';
import { useInteractiveIframePool } from '@/lib/store/interactive-iframe-pool';
import { useStageStore } from '@/lib/store/stage';
import type { InteractiveContent, Scene, Stage } from '@/lib/types/stage';
import { CLASSROOM_TOUCH_CONTROL_SIZE, classroomControlCss } from '@/lib/ui/classroom-controls';
import { patchHtmlForIframe } from '@/lib/utils/iframe';

vi.mock('@/lib/contexts/mira-student-runtime-context', () => ({
  useMiraStudentRuntime: () => true,
  useMiraStudentRuntimeEvents: () => null,
}));
vi.mock('@/lib/mira/student-interaction-bridge', () => ({
  studentInteractionObjectives: () => [],
  connectStudentInteractionFrame: vi.fn(),
  STUDENT_INTERACTION_OBSERVER: '',
}));
vi.mock('@/lib/hooks/use-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const stage = { id: 'tbpub_' + 'c'.repeat(24), fixedTextbook: true } as Stage & { fixedTextbook: boolean };
const source = '<!doctype html><html><head></head><body><div id="cv"></div></body></html>';
const binding = {
  schemaVersion: 'mira.textbook.student-activity-controls.v1',
  releaseSha256: 'a'.repeat(64),
  contentSha256: 'b'.repeat(64),
  template: 'sortingDepot',
  version: 1,
} as const;
const game = {
  id: 'interactive', stageId: stage.id, type: 'interactive', order: 0,
  content: { type: 'interactive', html: source },
  miraStudentActivityControls: binding,
} as Scene;
type Template = NonNullable<Scene['miraStudentActivityControls']>['template'];
const profileInputs = {
  bubbleMaze: ['left', 'right', 'up', 'down', 'action'],
  compareSnake: ['left', 'right', 'up', 'down', 'action'],
  fallingTiles: ['left', 'right', 'down', 'action'],
  fireflySwing: ['left', 'right', 'action'],
  listenDelivery: ['left', 'right', 'up', 'down', 'action'],
  magnetMarbles: ['left', 'right', 'action'],
  orchardCatch: ['left', 'right', 'action'],
  platformHop: ['left', 'right', 'up', 'action'],
  shapeBridge: ['left', 'right', 'up', 'action'],
  shadowStage: ['left', 'right', 'up', 'down', 'action'],
  shutterScout: ['left', 'right', 'up', 'down', 'action'],
  slideMerge: ['left', 'right', 'up', 'down', 'action'],
  sortingDepot: ['left', 'right', 'up', 'down', 'action'],
  wordBubbles: ['left', 'right', 'action'],
} satisfies Record<Template, string[]>;
const templates = Object.keys(profileInputs) as Template[];

function gameFor(template: Template) {
  return { ...game, miraStudentActivityControls: { ...binding, template } };
}

const key = studentActivityControlsKey(true, stage, game)!;
const slot = { left: 8, top: 56, width: 623, height: 143 };
const compactPlan = planStudentActivityControls(slot, slot)!;
const rails = '[data-mira-student-activity-rails]';
const targets = '[data-mira-student-activity-rail-button]';

describe('ordinary embedded student game layout', () => {
  const marker = '[data-mira-compact-student-game]';
  const chrome = readFileSync('components/edit/PlaybackChromeRoot.tsx', 'utf8');
  const css = postcss.parse(readFileSync('app/mira-student-orbit.css', 'utf8'));
  const rules: Rule[] = [];
  css.walkRules(rule => {
    if (rule.selectors.some(selector => selector.includes(marker))) rules.push(rule);
  });

  it('enables compact chrome only for a certified student game outside presentation', () => {
    expect(chrome).toMatch(
      /const certifiedStudentGame = Boolean\(studentActivityControlsKey\(studentMode, stage, currentScene\)\);/,
    );
    expect(chrome).toMatch(
      /const compactStudentActivity = certifiedStudentGame \|\| guidedStudentActivity;/,
    );
    expect(chrome).toMatch(
      /data-mira-compact-student-game=\{\s*!isPresenting && compactStudentActivity \? '' : undefined\s*\}/,
    );
    expect(studentActivityControlsKey(true, stage, gameFor('shutterScout'))).toBeDefined();
    expect(studentActivityControlsKey(false, stage, game)).toBeUndefined();
    expect(studentActivityControlsKey(true, stage, { ...game, miraStudentActivityControls: undefined })).toBeUndefined();
    for (const type of ['slide', 'quiz'] as const) {
      expect(studentActivityControlsKey(true, stage, { ...game, type } as Scene)).toBeUndefined();
    }
  });

  it('limits the new rules to short landscape outside fullscreen and preserves the quiz selectors', () => {
    expect(rules).not.toHaveLength(0);
    for (const rule of rules) {
      expect(rule.parent).toMatchObject({ type: 'atrule', name: 'media' });
      expect((rule.parent as AtRule).params).toMatch(
        /^\(max-width: (640|520)px\) and \(max-height: 380px\) and \(orientation: landscape\)$/,
      );
      for (const selector of rule.selectors.filter(selector => selector.includes(marker))) {
        expect(selector).toContain('[data-mira-classroom-root]:not(:fullscreen) ' + marker);
      }
      expect(rule.selectors.some(selector => selector.includes('[data-mira-student-quiz]'))).toBe(true);
    }
  });

  it('fits the original 48px controls in the 640×360 Student Web frame', () => {
    const discussion = rules.find(rule =>
      rule.selectors.some(selector => selector.includes(marker + " [data-mira-chrome='discussion']")));
    const height = discussion?.nodes.find(node => node.type === 'decl' && node.prop === 'height');
    expect(height).toMatchObject({ type: 'decl', value: '105px' });

    const frameHeight = 360 - 60; // Student Web's pinned schoolbag header.
    const slotWithDiscussion = (discussionHeight: number) => ({
      left: 8, top: 56, width: 623, height: frameHeight - 48 - discussionHeight - 16,
    });
    const oldSlot = slotWithDiscussion(153);
    expect(planStudentActivityControls(oldSlot, oldSlot)).toBeNull();

    const slot = slotWithDiscussion(105);
    const plan = planStudentActivityControls(slot, slot)!;
    expect(plan).not.toBeNull();
    const target = CLASSROOM_TOUCH_CONTROL_SIZE;
    expect(target).toBe(48);
    expect(plan.buttons).toHaveLength(7);
    for (const button of plan.buttons) {
      expect(button.left).toBeGreaterThanOrEqual(0);
      expect(button.top).toBeGreaterThanOrEqual(0);
      expect(button.left + target).toBeLessThanOrEqual(slot.width);
      expect(button.top + target).toBeLessThanOrEqual(slot.height);
      expect(button.left + target <= plan.canvas.left
        || button.left >= plan.canvas.left + plan.canvas.width).toBe(true);
    }
  });
});

describe('Gateway binding and visible geometry', () => {
  it('accepts all twelve exact Classic v1 template contracts', () => {
    for (const template of templates) {
      expect(studentActivityControlsKey(true, stage, gameFor(template))).toBe(
        [binding.releaseSha256, binding.contentSha256, template, 1].join(':'),
      );
    }
    expect(SHORT_LANDSCAPE_QUERY).toBe('(max-width: 640px) and (max-height: 380px) and (orientation: landscape)');
  });

  it('requires the student fixed textbook and a complete scene with a valid binding', () => {
    expect(studentActivityControlsKey(false, stage, game)).toBeUndefined();
    expect(studentActivityControlsKey(true, { ...stage, fixedTextbook: false } as Stage, game)).toBeUndefined();
    expect(studentActivityControlsKey(true, stage, { ...game, stageId: 'another-classroom' })).toBeUndefined();
    expect(studentActivityControlsKey(true, { ...stage, id: 'direct-preview' },
      { ...game, stageId: 'direct-preview' })).toBeUndefined();
    expect(studentActivityControlsKey(true, stage, { ...game, miraActivity: { id: 'other', section: 'games' } })).toBeUndefined();
    expect(studentActivityControlsKey(true, stage, { ...game, miraPageSummary: true })).toBeUndefined();
    expect(studentActivityControlsKey(true, stage, { ...game, miraStudentActivityControls: undefined })).toBeUndefined();
    // shadowStage now has an approved profile; windCourier remains deliberately unmapped.
    const malformed = [
      { releaseSha256: '0' }, { contentSha256: 7 }, { template: 'windCourier' },
      { template: 'constructor' }, { template: '__proto__' }, { template: 'MagnetMarbles' },
      { schemaVersion: 'wrong' }, { version: 2 }, { unexpected: true },
    ];
    for (const value of malformed) {
      expect(studentActivityControlsKey(true, stage, {
        ...game, miraStudentActivityControls: { ...binding, ...value },
      } as Scene)).toBeUndefined();
    }
    for (const invalid of ['</script>', key + ':extra', key.replace('sortingDepot', 'constructor'),
      key.replace('sortingDepot', 'windCourier'), key.replace(/:1$/, ':2')]) {
      expect(injectStudentActivityControls(source, invalid)).toBe(source);
    }
  });

  it('keeps approval, version and digest-format gates for shadowStage', () => {
    const shadow = gameFor('shadowStage');
    expect(studentActivityControlsKey(true, stage, shadow)).toContain(':shadowStage:1');
    for (const changed of [{version:2}, {contentSha256:'x'.repeat(64)}, {releaseSha256:'0'},
      {template:'windCourier'}, {schemaVersion:'wrong'}]) {
      expect(studentActivityControlsKey(true,stage,{...shadow,
        miraStudentActivityControls:{...shadow.miraStudentActivityControls,...changed}} as Scene)).toBeUndefined();
    }
  });

  it('folds the right rail without moving the board at the observed 640x360 geometry', () => {
    const fullHeight = { ...slot, height: 191 };
    expect(planStudentActivityControls(fullHeight, fullHeight)).toBeNull();
    const roles = ['music', 'replay', 'left', 'right', 'up', 'down', 'action'];
    for (const template of templates) {
      const certified = studentActivityControlsKey(true, stage, gameFor(template));
      const plan = planStudentActivityControls(fullHeight, fullHeight, certified)!;
      expect(plan.canvas).toEqual({
        left: expect.closeTo(141.7222),
        top: 0,
        width: expect.closeTo(339.5556),
        height: 191,
      });
      expect(planStudentActivityControls(slot, slot, certified)).toEqual(compactPlan);
      const active = plan.buttons.filter((_, index) => index < 2 || profileInputs[template].includes(roles[index]));
      for (const [index, point] of active.entries()) {
        expect(point.top).toBeGreaterThanOrEqual(6);
        expect(point.top + 48).toBeLessThanOrEqual(fullHeight.height - 6);
        expect(point.left).toBeGreaterThanOrEqual(6);
        expect(point.left + 48).toBeLessThanOrEqual(fullHeight.width - 6);
        expect(point.left + 48 <= plan.canvas.left
          || point.left >= plan.canvas.left + plan.canvas.width).toBe(true);
        expect(active.slice(index + 1).some(other =>
          Math.abs(point.left - other.left) < 48 && Math.abs(point.top - other.top) < 48)).toBe(false);
      }
    }
    expect(planStudentActivityControls(fullHeight, { ...fullHeight, width: 580 }, key)).toBeNull();
  });

  it('allocates real hit boxes when the nested classroom opens chat or uses browser fullscreen', () => {
    const shadowKey = studentActivityControlsKey(true, stage, gameFor('shadowStage'));
    const stockChat = { left: 8, top: 56, width: 304, height: 131 };
    expect(planStudentActivityControls(stockChat, stockChat, shadowKey)).toBeNull();
    expect(studentActivityControlsBelowTouchTarget(stockChat)).toBe(true);
    expect(planStudentActivityControls(stockChat, stockChat, shadowKey, true)).toBeNull();
    const chat = { ...stockChat, top: 54, width: 447, height: 192 };
    const fullscreen = { left: 56, top: 0, width: 527, height: 296.4375 };
    expect(planStudentActivityControls(fullscreen, fullscreen, shadowKey)).toBeNull();
    expect(studentActivityControlsBelowTouchTarget(fullscreen)).toBe(true);
    const closed = { ...chat, width: 623 };
    expect(planStudentActivityControls(closed, closed, shadowKey, true))
      .toEqual(planStudentActivityControls(closed, closed, shadowKey));

    for (const [box, expectedWidth] of [[chat, 211], [fullscreen, 416.78]] as const) {
      const plan = planStudentActivityControls(box, box, shadowKey, true)!;
      expect(plan?.canvas.width).toBeCloseTo(expectedWidth, 1);
      expect(plan.canvas.width / plan.canvas.height).toBeCloseTo(16 / 9, 5);
      const hitBoxes = [
        ...plan.buttons.map(button => ({ ...button, width: 48, height: 48 })),
        { ...plan.compact!.cardAction, height: 48 },
      ];
      const overlap = (a: typeof plan.canvas, b: typeof plan.canvas) =>
        a.left < b.left + b.width && a.left + a.width > b.left &&
        a.top < b.top + b.height && a.top + a.height > b.top;
      for (const [index, hit] of hitBoxes.entries()) {
        expect(hit.left).toBeGreaterThanOrEqual(6);
        expect(hit.top).toBeGreaterThanOrEqual(6);
        expect(hit.left + hit.width).toBeLessThanOrEqual(box.width - 6);
        expect(hit.top + hit.height).toBeLessThanOrEqual(box.height - 6);
        expect(overlap(hit, plan.canvas)).toBe(false);
        expect(hitBoxes.slice(index + 1).some(other => overlap(other, hit))).toBe(false);
      }
    }
    expect(planStudentActivityControls(fullscreen, fullscreen, undefined, true)).toBeNull();
    expect(planStudentActivityControls(fullscreen, { ...fullscreen, width: 480 }, shadowKey, true)).toBeNull();
    const side = planStudentActivityControls(chat, chat, shadowKey, true)!;
    expect(side.canvas.left).toBe(118);
    expect(side.canvas.left + side.canvas.width / 2).toBe(chat.width / 2);
    const rounded = { ...chat, left: chat.left + 0.5, width: chat.width - 0.5 };
    const roundedPlan = planStudentActivityControls(chat, rounded, shadowKey, true)!;
    expect(roundedPlan.canvas.width).toBeCloseTo(210.5, 3);
    expect(roundedPlan.buttons[0].left).toBe(6.5);
    expect(roundedPlan.compact?.viewport.width).toBe(chat.width);
  });

  it('requests rails for the measured 1000x563 board while retaining the wide fixed layout', () => {
    const medium = { left: 8, top: 56, width: 983, height: 283 };
    const wide = { ...medium, width: 1263, height: 440 };
    expect(studentActivityControlsBelowTouchTarget(medium)).toBe(true);
    expect(planStudentActivityControls(medium, medium, key)?.canvas.height).toBe(283);
    expect(studentActivityControlsBelowTouchTarget(wide)).toBe(false);
  });

  it('keeps seven 48px targets outside the original canvas and inside the real clip', () => {
    expect(compactPlan.buttons).toHaveLength(7);
    expect(compactPlan.canvas).toEqual({ left: expect.any(Number), top: 0, width: expect.any(Number), height: 143 });
    const size = CLASSROOM_TOUCH_CONTROL_SIZE;
    expect(size).toBe(48);
    const intersects = (a: { left: number; top: number }, b: { left: number; top: number }) =>
      Math.abs(a.left - b.left) < size && Math.abs(a.top - b.top) < size;
    for (const [index, rect] of compactPlan.buttons.entries()) {
      expect(rect.top).toBeGreaterThanOrEqual(6);
      expect(rect.top + size).toBeLessThanOrEqual(slot.height - 6);
      expect(rect.left).toBeGreaterThanOrEqual(6);
      expect(rect.left + size).toBeLessThanOrEqual(slot.width - 6);
      expect(rect.left + size <= compactPlan.canvas.left
        || rect.left >= compactPlan.canvas.left + compactPlan.canvas.width).toBe(true);
      expect(compactPlan.buttons.slice(index + 1).some(other => intersects(rect, other))).toBe(false);
    }
    expect(planStudentActivityControls(slot, { ...slot, width: 570 })).toBeNull();
    expect(planStudentActivityControls(slot, { ...slot, top: slot.top + 1 })).toBeNull();
    expect(planStudentActivityControls({ ...slot, height: 260 }, { ...slot, height: 260 })).toBeNull();
    expect(planStudentActivityControls({ ...slot, width: Infinity }, slot)).toBeNull();
    expect(classroomControlCss('iframe')).toContain('--mira-classroom-secondary-size: 48px');
  });
});

const shim = '[data-mira-student-activity-controls]';
type Delivery = 'inline' | 'gateway-wrapper';
const deliveries: Delivery[] = ['inline', 'gateway-wrapper'];

function deliveredHtml(mode: Delivery, html = source) {
  if (mode === 'inline') return html;
  const page = JSON.stringify(html).replace(/</g, '\\u003c');
  return '<!doctype html><html><head><meta charset="utf-8"></head><body><script>'
    + '(function(){const assets=[];let page=' + page + ';'
    + 'for(const asset of assets){const binary=atob(asset.base64);const bytes=new Uint8Array(binary.length);'
    + 'for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);'
    + 'const url=URL.createObjectURL(new Blob([bytes],{type:asset.mimeType}));page=page.split(asset.path).join(url);}'
    + 'document.open();document.write(page);document.close();})();</script></body></html>';
}

function activityDocument(mode: Delivery, html: string): Document {
  const parse = (input: string) => new DOMParser().parseFromString(input, 'text/html');
  const outer = parse(html);
  if (mode === 'inline') return outer;
  expect(outer.querySelector(shim)).toBeNull();
  let content = '';
  const write = vi.fn((value: string) => { content = value; });
  const transport = { open: vi.fn(), write, close: vi.fn() };
  const script = outer.body.querySelector('script')!;
  new Function('document', script.textContent!)(transport);
  expect(transport.open).toHaveBeenCalledOnce();
  expect(write).toHaveBeenCalledOnce();
  expect(transport.close).toHaveBeenCalledOnce();
  return parse(content);
}

function childFixture(
  mode: Delivery = 'inline',
  template: Template = 'sortingDepot',
  doc = document.implementation.createHTMLDocument(),
) {
  const fixtureKey = studentActivityControlsKey(true, stage, gameFor(template))!;
  const buttons = profileInputs[template]
    .map(name => '<button type="button" class="arc-key" data-arc-input="' + name + '"></button>').join('');
  const html = source.replace('<div id="cv"></div>',
    '<div id="cv" class="classic-arcade"><canvas></canvas><div class="arc-controls" hidden>'
    + '<button type="button" class="arc-key arc-music" data-game-native-space aria-pressed="true" style="color:red"></button>'
    + '<button type="button" class="arc-key arc-voice" data-game-native-space hidden disabled></button>'
    + '<div class="arc-pad">' + buttons + '</div></div><div id="unchanged"></div></div>');
  const delivered = deliveredHtml(mode, html);
  const actual = activityDocument(mode, patchHtmlForIframe(injectStudentActivityControls(delivered, fixtureKey)));
  expect(actual.querySelectorAll('style' + shim)).toHaveLength(1);
  expect(actual.querySelectorAll('script' + shim)).toHaveLength(1);
  doc.body.innerHTML = actual.body.innerHTML;
  doc.head.innerHTML = actual.head.innerHTML;
  const script = doc.head.querySelector('script[data-mira-student-activity-controls]')!;
  const canvas = doc.querySelector<HTMLDivElement>('#cv')!;
  const bar = doc.querySelector<HTMLDivElement>('.arc-controls')!;
  const originals = [...bar.querySelectorAll<HTMLButtonElement>('button')];
  const other = doc.querySelector('#unchanged')!;
  let bounds = compactPlan.canvas;
  canvas.getBoundingClientRect = () => DOMRect.fromRect({
    x: bounds.left, y: bounds.top, width: bounds.width, height: bounds.height,
  });
  let frame: (() => void) | undefined;
  const parent = { postMessage: vi.fn() };
  const callbacks = new Map<string, (event: unknown) => void>();
  const gameState = { state: 'play', auto: false, paused: false };
  const child = {
    parent,
    K: { game: { current: gameState } },
    requestAnimationFrame(callback: () => void) { frame = callback; return 1; },
    cancelAnimationFrame() { frame = undefined; },
    addEventListener(name: string, listener: (event: unknown) => void) { callbacks.set(name, listener); },
  };
  new Function('window', 'document', script.textContent!)(child, doc);
  const updateInput = (data: object, options = {}) => {
    callbacks.get('message')!({ source: parent, isTrusted: true, ports: [], data, ...options });
    const pending = frame;
    frame = undefined;
    pending?.();
  };
  return { doc, canvas, bar, originals, other, gameState, parent, updateInput, key: fixtureKey,
    keyDown(key: string) {
      const event = { key, preventDefault: vi.fn(), stopImmediatePropagation: vi.fn() };
      callbacks.get('keydown')?.(event);
      return event;
    },
    send(plan: typeof compactPlan | null, options = {}) {
      callbacks.get('message')!({
        source: parent, isTrusted: true, data: { type: STUDENT_ACTIVITY_CONTROLS_MESSAGE, key: fixtureKey, plan }, ...options,
      });
      const pending = frame;
      frame = undefined;
      pending?.();
    },
    setBounds(next: typeof compactPlan.canvas) { bounds = next; },
  };
}

describe('isolated document reuses the real controls', () => {
  it.each(templates)('moves only the native controls of %s into their original plan slots', template => {
    const { doc, canvas, bar, originals, send } = childFixture('inline', template);
    const slotRoles = ['music', 'replay', 'left', 'right', 'up', 'down', 'action'];
    const roles = ['music', 'replay', ...profileInputs[template]];
    send(compactPlan);
    expect(bar.parentElement).toBe(doc.body);
    expect([...bar.querySelectorAll(targets)]).toEqual(originals);
    expect(bar.querySelectorAll('button')).toHaveLength(roles.length);
    for (const [index, role] of roles.entries()) {
      const target = compactPlan.buttons[slotRoles.indexOf(role)];
      expect(originals[index].style.getPropertyValue('--mira-student-activity-button-left')).toBe(target.left + 'px');
      expect(originals[index].style.getPropertyValue('--mira-student-activity-button-top')).toBe(target.top + 'px');
    }
    send(null);
    expect(bar.parentElement).toBe(canvas);
    expect(bar.querySelectorAll(targets)).toHaveLength(0);
    expect([...bar.querySelectorAll('button')]).toEqual(originals);
  });

  it('keeps focus and button identity while activating and restoring a wrapped three-input game', () => {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    try {
      const { doc, canvas, bar, originals, send } = childFixture('gateway-wrapper', 'magnetMarbles', frame.contentDocument!);
      const action = originals[4];
      const pointer = vi.fn();
      action.addEventListener('pointerdown', pointer);
      bar.hidden = false;
      action.focus();
      expect(doc.activeElement).toBe(action);
      send(compactPlan);
      expect(doc.activeElement).toBe(action);
      action.dispatchEvent(new Event('pointerdown'));
      expect(pointer).toHaveBeenCalledOnce();
      send(null);
      expect(bar.parentElement).toBe(canvas);
      expect(doc.activeElement).toBe(action);
      action.dispatchEvent(new Event('pointerdown'));
      expect(pointer).toHaveBeenCalledTimes(2);
    } finally {
      frame.remove();
    }
  });

  const malformedControls: Record<string, (bar: HTMLDivElement, buttons: HTMLButtonElement[]) => void> = {
    'missing required input': (_bar, buttons) => buttons[4].remove(),
    'extra known but undeclared input': (_bar, buttons) => {
      const extra = buttons[4].cloneNode() as HTMLButtonElement;
      extra.dataset.arcInput = 'up';
      buttons[4].after(extra);
    },
    'duplicate input replacing a required input': (_bar, buttons) => { buttons[4].dataset.arcInput = 'left'; },
    'quiz picture posing as a native input': (_bar, buttons) => { buttons[4].setAttribute('data-mira-picture-choice', ''); },
    'draggable posing as a native input': (_bar, buttons) => { buttons[4].draggable = true; },
    'radio posing as a native input': (_bar, buttons) => { buttons[4].setAttribute('role', 'radio'); },
    'lookalike utility missing the native keyboard marker': (_bar, buttons) => {
      buttons[0].removeAttribute('data-game-native-space');
    },
    'authored adapter marker': (_bar, buttons) => { buttons[4].setAttribute('data-mira-student-activity-rail-button', ''); },
    'non-button pretending to be an input': (_bar, buttons) => {
      const lookalike = buttons[4].ownerDocument.createElement('span');
      lookalike.className = 'arc-key';
      lookalike.dataset.arcInput = 'action';
      buttons[4].replaceWith(lookalike);
    },
    'extra fake pad': bar => bar.appendChild(bar.ownerDocument.createElement('div')).classList.add('arc-pad'),
  };

  it.each(Object.entries(malformedControls))('rejects %s', (_name, mutate) => {
    const { canvas, bar, originals, send } = childFixture('inline', 'magnetMarbles');
    mutate(bar, originals);
    send(compactPlan);
    expect(bar.parentElement).toBe(canvas);
    expect(bar.matches(rails)).toBe(false);
    expect(originals[0].hasAttribute('data-mira-activity-control')).toBe(false);
  });

  it.each(deliveries)('locks the original teacher-owned pad and releases it after the handoff in %s', mode => {
    const child = childFixture(mode, 'shadowStage');
    const pad = child.bar.querySelector('.arc-pad')!;
    const inputScope = { type: STUDENT_ACTIVITY_INPUT_SCOPE_MESSAGE, key: child.key, active: true };
    Object.assign(child.gameState, { auto: true, paused: true });
    child.originals[2].disabled = true;
    child.updateInput(inputScope, { source: {} });
    child.updateInput({ ...inputScope, key: 'previous-document' });
    child.updateInput(inputScope, { isTrusted: false });
    expect(pad.hasAttribute('inert')).toBe(false);
    child.updateInput(inputScope);
    expect(pad.hasAttribute('inert')).toBe(true);
    expect(child.originals[0].closest('[inert]')).toBeNull();
    expect(child.parent.postMessage).toHaveBeenCalledWith({
      type: STUDENT_ACTIVITY_INPUT_STATUS_MESSAGE, key: child.key, locked: true,
    }, '*');
    expect(child.keyDown('ArrowRight').preventDefault).toHaveBeenCalledOnce();
    expect(child.keyDown('Enter').preventDefault).not.toHaveBeenCalled();

    child.gameState.paused = false; // The teacher's automatic demonstration runs.
    child.updateInput({ type: 'SET_WIDGET_STATE' });
    expect(pad.hasAttribute('inert')).toBe(true);
    child.gameState.auto = false;
    child.updateInput({ type: 'SET_WIDGET_STATE' });
    expect(pad.hasAttribute('inert')).toBe(false);
    expect(child.keyDown('ArrowRight').preventDefault).not.toHaveBeenCalled();
    expect(child.originals[2].disabled).toBe(true); // Voice lead keeps its own lock.
    expect(child.parent.postMessage).toHaveBeenLastCalledWith({
      type: STUDENT_ACTIVITY_INPUT_STATUS_MESSAGE, key: child.key, locked: false,
    }, '*');

    child.gameState.paused = true;
    child.updateInput({ type: 'SET_WIDGET_STATE' });
    expect(pad.hasAttribute('inert')).toBe(true);
    child.updateInput({ ...inputScope, active: false });
    expect(pad.hasAttribute('inert')).toBe(false);
  });

  it('restores the original bar when a mounted input changes on the next layout', () => {
    const { canvas, bar, originals, send } = childFixture('inline', 'platformHop');
    send(compactPlan);
    expect(bar.matches(rails)).toBe(true);
    originals[4].dataset.arcInput = 'down';
    send(compactPlan);
    expect(bar.parentElement).toBe(canvas);
    expect(bar.matches(rails)).toBe(false);
    expect(bar.querySelectorAll(targets)).toHaveLength(0);
  });

  it('ignores a plan for another certified template even when its release and document hashes match', () => {
    const { canvas, bar, send } = childFixture('gateway-wrapper', 'fallingTiles');
    const stale = studentActivityControlsKey(true, stage, gameFor('platformHop'));
    send(compactPlan, { data: { type: STUDENT_ACTIVITY_CONTROLS_MESSAGE, key: stale, plan: compactPlan } });
    expect(bar.parentElement).toBe(canvas);
    send(compactPlan);
    expect(bar.matches(rails)).toBe(true);
    send(null);
    expect(bar.parentElement).toBe(canvas);
  });

  it.each(deliveries)('keeps native handlers and restores the same DOM for %s delivery', mode => {
    const { doc, bar, canvas, originals, other, send } = childFixture(mode);
    const click = vi.fn();
    originals[0].addEventListener('click', click);
    const attributes = (button: HTMLButtonElement) => [...button.attributes]
      .filter(attr => attr.name !== 'style').map(attr => [attr.name, attr.value]);
    const originalAttrs = originals.map(attributes);
    send(compactPlan);
    expect(bar.parentElement).toBe(doc.body);
    expect([...bar.querySelectorAll(targets)]).toEqual(originals);
    expect(bar.hidden).toBe(true);
    expect(originals[1].hidden && originals[1].disabled).toBe(true);
    expect(originals[0].getAttribute('aria-pressed')).toBe('true');
    expect(originals[0].getAttribute('data-mira-activity-control')).toBe('secondary');
    bar.hidden = false;
    originals[0].click();
    expect(click).toHaveBeenCalledOnce();
    send(compactPlan);
    expect(doc.querySelectorAll(rails)).toHaveLength(1);
    send(null);
    expect(bar.parentElement).toBe(canvas);
    expect(bar.nextElementSibling).toBe(other);
    expect(bar.hidden).toBe(false);
    expect(originals.map(attributes)).toEqual(originalAttrs);
    expect(originals[0].style.color).toBe('red');
    expect(originals.every(button => !button.style.getPropertyValue('--mira-student-activity-button-left'))).toBe(true);
    expect(originals.slice(1).every(button => !button.hasAttribute('style'))).toBe(true);
    originals[0].click();
    expect(click).toHaveBeenCalledTimes(2);
  });

  it('rejects stale or synthetic plans, an unexpected key set, and mismatched child bounds', () => {
    const { canvas, bar, originals, send, setBounds } = childFixture();
    send(compactPlan, { source: {} });
    send(compactPlan, { isTrusted: false });
    send(compactPlan, { data: { type: STUDENT_ACTIVITY_CONTROLS_MESSAGE, key: 'old', plan: compactPlan } });
    expect(bar.parentElement).toBe(canvas);
    setBounds({ ...compactPlan.canvas, top: 3 });
    send(compactPlan);
    expect(bar.parentElement).toBe(canvas);
    setBounds(compactPlan.canvas);
    originals[6].setAttribute('data-arc-input', 'shutter');
    send(compactPlan);
    expect(bar.parentElement).toBe(canvas);
    expect(bar.querySelectorAll(targets)).toHaveLength(0);
  });
});

describe('real renderer and host use the same delivered scene', () => {
  let root: ReturnType<typeof createRoot> | undefined;
  afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    document.body.replaceChildren();
    useInteractiveIframePool.getState().reset();
    useStageStore.setState({ stage: null, scenes: [], currentSceneId: null });
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function setup(scene: Scene) {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.stubGlobal('innerWidth', 640);
    vi.stubGlobal('innerHeight', 360);
    let compact = true;
    const listeners = new Set<() => void>();
    vi.stubGlobal('matchMedia', () => ({
      get matches() { return compact; },
      addEventListener: (_event: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_event: string, listener: () => void) => listeners.delete(listener),
    }));
    const send = vi.fn();
    vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockReturnValue({ postMessage: send } as unknown as Window);
    useStageStore.setState({ stage, scenes: [scene], currentSceneId: scene.id });
    const element = document.createElement('div');
    document.body.appendChild(element);
    root = createRoot(element);
    await act(async () => root!.render(createElement(Fragment, null,
      createElement(InteractiveRenderer, { sceneId: scene.id, content: scene.content as InteractiveContent }),
      createElement<{ container: HTMLElement }>(InteractiveIframeHost, { container: element }),
    )));
    await act(async () => useInteractiveIframePool.getState().setRect(scene.id, slot));
    return { send, frame: element.querySelector('iframe')!,
      async resize(width: number, height: number, boardHeight: number) {
        compact = false;
        vi.stubGlobal('innerWidth', width);
        vi.stubGlobal('innerHeight', height);
        await act(async () => {
          useInteractiveIframePool.getState().setRect(scene.id, { ...slot, width: width - 17, height: boardHeight });
          listeners.forEach(listener => listener());
        });
      },
    };
  }

  it('uses an unscaled iframe on a regular 640 viewport and keeps the same iframe on exit', async () => {
    const { send, frame, resize } = await setup(game);
    const originalSrc = frame.getAttribute('srcdoc');
    expect(originalSrc).toContain('data-mira-student-activity-controls');
    expect(frame.style.width).toBe('623px');
    expect(frame.style.transform).toBe('none');
    expect(frame.getAttribute('data-mira-student-activity-layout')).toBe('side-rails');
    expect(send).toHaveBeenCalledWith({ type: STUDENT_ACTIVITY_CONTROLS_MESSAGE, key, plan: compactPlan }, '*');
    await resize(1000, 563, 283);
    expect(document.querySelector('iframe')).toBe(frame);
    expect(frame.getAttribute('srcdoc')).toBe(originalSrc);
    expect(frame.style.width).toBe('983px');
    expect(frame.getAttribute('data-mira-student-activity-layout')).toBe('side-rails');
    await resize(1280, 720, 440);
    expect(document.querySelector('iframe')).toBe(frame);
    expect(frame.getAttribute('srcdoc')).toBe(originalSrc);
    expect(frame.style.width).toBe('1280px');
    expect(frame.style.transform).toMatch(/^scale\(/);
    expect(frame.getAttribute('data-mira-student-activity-layout')).toBeNull();
    const layouts = send.mock.calls.filter(([data]) => data.type === STUDENT_ACTIVITY_CONTROLS_MESSAGE);
    expect(layouts.at(-1)).toEqual([{ type: STUDENT_ACTIVITY_CONTROLS_MESSAGE, key, plan: null }, '*']);
  });

  it('reflows certified Classic inputs in a clipped-height medium Student Web slot', async () => {
    const scene = gameFor('shutterScout');
    const sceneKey = studentActivityControlsKey(true, stage, scene)!;
    const { send, frame, resize } = await setup(scene);
    const originalSrc = frame.getAttribute('srcdoc');
    await resize(1000, 503, 135);
    const middle = { left: 228, top: 56, width: 444, height: 135 };
    await act(async () => useInteractiveIframePool.getState().setRect(scene.id, middle));
    expect(planStudentActivityControls(middle, middle, sceneKey)).toBeNull();
    const reflow = planStudentActivityControls(middle, middle, sceneKey, true);
    expect(reflow?.compact).toBeDefined();
    expect(reflow?.canvas.width).toBeGreaterThanOrEqual(160);
    expect(frame.getAttribute('data-mira-student-activity-layout')).toBe('side-rails');
    expect(frame.style.width).toBe('444px');
    expect(frame.style.transform).toBe('none');
    expect(send).toHaveBeenCalledWith({ type: STUDENT_ACTIVITY_CONTROLS_MESSAGE, key: sceneKey, plan: reflow }, '*');
    expect(document.querySelector('iframe')).toBe(frame);
    expect(frame.getAttribute('srcdoc')).toBe(originalSrc);
  });

  it('deactivates and restores a narrower profile without replacing its source document', async () => {
    const scene = gameFor('wordBubbles');
    const sceneKey = studentActivityControlsKey(true, stage, scene)!;
    const { send, frame } = await setup(scene);
    const originalSrc = frame.getAttribute('srcdoc');
    const latestLayout = () => send.mock.calls.filter(([data]) => data.type === STUDENT_ACTIVITY_CONTROLS_MESSAGE).at(-1);
    expect(frame.getAttribute('data-mira-student-activity-layout')).toBe('side-rails');
    await act(async () => useStageStore.setState({ currentSceneId: 'another-scene' }));
    expect(document.querySelector('iframe')).toBe(frame);
    expect(frame.getAttribute('srcdoc')).toBe(originalSrc);
    expect(frame.getAttribute('data-mira-student-activity-layout')).toBeNull();
    expect(latestLayout()).toEqual([{ type: STUDENT_ACTIVITY_CONTROLS_MESSAGE, key: sceneKey, plan: null }, '*']);
    await act(async () => useStageStore.setState({ currentSceneId: scene.id }));
    expect(document.querySelector('iframe')).toBe(frame);
    expect(frame.getAttribute('srcdoc')).toBe(originalSrc);
    expect(frame.getAttribute('data-mira-student-activity-layout')).toBe('side-rails');
    expect(latestLayout()).toEqual([{ type: STUDENT_ACTIVITY_CONTROLS_MESSAGE, key: sceneKey, plan: compactPlan }, '*']);
  });

  it('passes the original Gateway wrapper to the adapter before generic iframe patches', async () => {
    const scene = { ...game, content: { type: 'interactive', html: deliveredHtml('gateway-wrapper') } } as Scene;
    const { frame } = await setup(scene);
    const inner = activityDocument('gateway-wrapper', frame.getAttribute('srcdoc')!);
    expect(inner.querySelectorAll('style' + shim)).toHaveLength(1);
    expect(inner.querySelectorAll('script' + shim)).toHaveLength(1);
  });

  it.each(deliveries)('leaves an unbound %s document on its original viewport', async mode => {
    const scene = { ...game, content: { type: 'interactive', html: deliveredHtml(mode) },
      miraStudentActivityControls: undefined } as Scene;
    const { send, frame } = await setup(scene);
    expect(activityDocument(mode, frame.getAttribute('srcdoc')!).querySelector(shim)).toBeNull();
    expect(frame.style.width).toBe('1280px');
    expect(send.mock.calls.some(([data]) => data.type === STUDENT_ACTIVITY_CONTROLS_MESSAGE)).toBe(false);
  });
});
