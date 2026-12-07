import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useInteractiveIframePool } from '@/lib/store/interactive-iframe-pool';
import {
  createWidgetIframePlayback, observationDemoScene, supportsRecordedWidgetReadiness, supportsWidgetDemoRecording,
  supportsWidgetDemoResult, usesRecordedWidgetPlayback, useWidgetIframeStore,
} from '@/lib/store/widget-iframe';
import type { Scene } from '@/lib/types/stage';
import { patchHtmlForIframe } from '@/lib/utils/iframe';
import { pathToFileURL } from 'node:url';

const checkpoint = `<script>
(() => {
  let lastObservation = null;
  window.miraActivityCheckpoint = {
    version: 1,
    capture: () => lastObservation,
    restore: (saved) => {
      if (saved?.schemaVersion !== 'mira.game.observation.v1' ||
          saved.kind !== 'simulation' || saved.sceneId !== "scene-game") return false;
      lastObservation = saved;
      return true;
    },
  };
  window.addEventListener('mira-game-observation-ready', () => {
    const record = window.K?.game?.observation?.();
    if (record?.sceneId !== "scene-game" || record.kind !== 'simulation') return;
    lastObservation = record;
    window.dispatchEvent(new Event('mira-activity-state-changed'));
  });
})();
</script>`;

// Source signatures from the reviewed classic receiver and private result port.
// These are capability fixtures, not a successful runtime observation.
const protocol = `<script>
var acceptWidgetDemoResult;
if(wait&&(e.source!==W.parent||e.ports.length!==1))return;
if(accept&&accept===acceptWidgetDemoResult)accept(state,e.ports[0]);
port.postMessage({type:'mira:widget-demo-result',status:status,level:1});
if(releaseRecording)postDemoResult(port,'recording-ready',true);
acceptWidgetDemoResult=function(s,port,applyAfterRecording,recorded=false){};
</script>`;
const card = '<script type="application/json" id="mira-observation-card">{"title":"Compare","familyTask":"Observe","levels":[]}</script>';
const audio = '<script data-courseware-reused-audio></script>';
const html = `<html><head>${audio}</head><body class="classic-arcade">${protocol}${card}${checkpoint}</body></html>`;
const marker = '<meta name="mira-activity-checkpoint" content="v1">';
const stage = { id: 'tbpub_' + 'a'.repeat(24), fixedTextbook: true };
const releaseSha256 = 'b'.repeat(64), contentSha256 = 'c'.repeat(64);

function scene(content = html): Scene {
  return {
    id: 'scene-game', stageId: stage.id, order: 1, title: 'Observe', type: 'interactive',
    content: { type: 'interactive', html: content },
    actions: [{ id: 'release', type: 'widget_setState', state: { pause: false }, waitForDemoResult: true }],
    miraActivityPersistence: { schemaVersion: 'mira.textbook.activity-state.v1', releaseSha256, contentSha256 },
    miraStudentActivityControls: {
      schemaVersion: 'mira.textbook.student-activity-controls.v1', template: 'shutterScout',
      version: 1, releaseSha256, contentSha256,
    },
  };
}

describe('classic teacher demonstration beside an observation-only checkpoint', () => {
  it('admits the stock observation contract before and after iframe patching', () => {
    const patched = patchHtmlForIframe(html);
    expect(patched).toContain(marker);
    expect(patched).toContain(checkpoint);
    expect(patched).toContain(card);
    for (const document of [html, patched]) {
      expect(supportsWidgetDemoResult(document), document === html ? 'authored' : 'patched').toBe(true);
      expect(supportsWidgetDemoRecording(document)).toBe(true);
      expect(observationDemoScene(document)).toBe('scene-game');
      expect(supportsRecordedWidgetReadiness(document, true)).toBe(true);
    }
    expect(usesRecordedWidgetPlayback(true, stage, scene())).toBe(true);
  });

  it('keeps unknown checkpoint programs out even with the classic protocol and card markers', () => {
    const assignments = [
      'window.miraActivityCheckpoint', "window['miraActivityCheckpoint']", 'globalThis.miraActivityCheckpoint',
    ];
    for (const assignment of assignments) {
      const unknown = html.replace(checkpoint,
        `<script>${assignment} = {version:1,capture:()=>({draft:1}),restore:()=>true};</script>`);
      for (const document of [unknown, patchHtmlForIframe(unknown)]) {
        expect(supportsWidgetDemoResult(document)).toBe(false);
        expect(observationDemoScene(document)).toBeUndefined();
        expect(supportsRecordedWidgetReadiness(document, true)).toBe(false);
        expect(usesRecordedWidgetPlayback(true, stage, scene(document))).toBe(false);
      }
    }
  });

  it.each([
    'var acceptWidgetDemoResult;',
    'if(wait&&(e.source!==W.parent||e.ports.length!==1))return;',
    'if(accept&&accept===acceptWidgetDemoResult)accept(state,e.ports[0]);',
    "port.postMessage({type:'mira:widget-demo-result',status:status,level:1});",
    "if(releaseRecording)postDemoResult(port,'recording-ready',true);",
    'acceptWidgetDemoResult=function(s,port,applyAfterRecording,recorded=false)',
  ])('refuses a checkpoint missing real classic protocol source: %s', signature => {
    const partial = html.replace(signature, '');
    expect(supportsWidgetDemoResult(patchHtmlForIframe(partial))).toBe(false);
    expect(usesRecordedWidgetPlayback(true, stage, scene(partial))).toBe(false);
  });

  it('does not turn a checkpoint or a reused-audio marker alone into a demo protocol', () => {
    for (const content of [checkpoint, audio + checkpoint, protocol + checkpoint,
      html + '<script>window.miraActivityCheckpoint = otherApi;</script>',
      html + "<script>window['miraActivityCheckpoint'] = otherApi;</script>",
      html + '<script>globalThis.miraActivityCheckpoint = otherApi;</script>',
      html + '<script>self.miraActivityCheckpoint = otherApi;</script>',
      html + '<script>Object.assign(window, {miraActivityCheckpoint: otherApi});</script>',
      html + '<script>Object.defineProperty(window, "miraActivityCheckpoint", {value: otherApi});</script>',
      html + '<button onclick="globalThis.miraActivityCheckpoint = otherApi">Replace</button>',
      html + '<script data-mira-science-sensory>window.miraActivityCheckpoint = otherApi;</script>',
      html.replace('lastObservation = saved;', 'lastObservation = {};'),
      html.replace("saved.kind !== 'simulation'", "saved.kind !== 'sim ulation'"),
      html.replace('record?.sceneId !== "scene-game"', 'record?.sceneId !== "other-scene"')]) {
      expect(usesRecordedWidgetPlayback(true, stage, scene(content))).toBe(false);
    }
  });

  it('requires the same authenticated classic scene/release/content and an explicit demo wait', () => {
    const game = scene();
    expect(usesRecordedWidgetPlayback(false, stage, game)).toBe(false);
    expect(usesRecordedWidgetPlayback(true, { id: stage.id }, game)).toBe(false);
    expect(usesRecordedWidgetPlayback(true, { ...stage, id: 'other' }, game)).toBe(false);
    for (const changed of [
      { ...game, miraActivityPersistence: undefined },
      { ...game, miraStudentActivityControls: undefined },
      { ...game, stageId: 'other' },
      { ...game, id: 'other-scene' },
      { ...game, miraActivityPersistence: { ...game.miraActivityPersistence!, contentSha256: 'd'.repeat(64) } },
      { ...game, actions: [{ id: 'state', type: 'widget_setState' as const, state: { pause: false } }] },
    ]) expect(usesRecordedWidgetPlayback(true, stage, changed)).toBe(false);
  });

  it('preserves recorded widgets without checkpoints and rejects unrecognized legacy documents', () => {
    const old = '<script>/* mira:widget-demo-result recording-ready */</script>';
    expect(supportsWidgetDemoResult(old)).toBe(true);
    expect(supportsRecordedWidgetReadiness(old, true)).toBe(true);
    expect(usesRecordedWidgetPlayback(true, stage, scene(old))).toBe(true);
    expect(supportsRecordedWidgetReadiness(audio)).toBe(true);
    expect(supportsRecordedWidgetReadiness(marker + audio, true)).toBe(false);
    expect(supportsRecordedWidgetReadiness(undefined)).toBe(false);
  });
});

// Exact inert transport emitted by embedTextbookSceneMedia. No JavaScript from
// this wrapper is executed by the capability classifier.
function mediaWrapper(document: string) {
  const json = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');
  return '<!doctype html><html><head><meta charset="utf-8"></head><body><script>'
    + '(function(){const assets=[];let page=' + json(document) + ';'
    + 'for(const asset of assets){const binary=atob(asset.base64);const bytes=new Uint8Array(binary.length);'
    + 'for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);'
    + 'const url=URL.createObjectURL(new Blob([bytes],{type:asset.mimeType}));page=page.split(asset.path).join(url);}'
    + 'document.open();document.write(page);document.close();})();</script></body></html>';
}

describe('observation demonstration in the exact Gateway media wrapper', () => {
  it('recognizes the actual inner contract before and after the iframe checkpoint injection', () => {
    for (const content of [mediaWrapper(html), patchHtmlForIframe(mediaWrapper(html))]) {
      expect(supportsWidgetDemoResult(content)).toBe(true);
      expect(supportsWidgetDemoRecording(content)).toBe(true);
      expect(supportsRecordedWidgetReadiness(content, true)).toBe(true);
      expect(usesRecordedWidgetPlayback(true, stage, scene(content))).toBe(true);
    }
  });

  it('never treats an altered shell or unknown inner checkpoint as the stock contract', () => {
    const wrapped = mediaWrapper(html);
    const unknown = html.replace(checkpoint, '<script>window.miraActivityCheckpoint = otherApi;</script>');
    for (const content of [
      mediaWrapper(unknown),
      mediaWrapper(html + '<script>globalThis.miraActivityCheckpoint = otherApi;</script>'),
      mediaWrapper(html + '<button onclick="globalThis.miraActivityCheckpoint = otherApi">Replace</button>'),
      wrapped.replace('document.close();', 'document.close();globalThis.miraActivityCheckpoint=otherApi;'),
      wrapped.replace('const assets=[];', 'const assets=[];unknown();'),
      wrapped.replace('<head>', '<head>' + marker + marker),
    ]) {
      expect(supportsWidgetDemoResult(content)).toBe(false);
      expect(usesRecordedWidgetPlayback(true, stage, scene(content))).toBe(false);
    }
  });

  it('bounds nested known wrappers without admitting a different scene', () => {
    let content = html;
    for (let depth = 1; depth <= 4; depth++) {
      content = mediaWrapper(content);
      expect(usesRecordedWidgetPlayback(true, stage, scene(content))).toBe(true);
    }
    expect(usesRecordedWidgetPlayback(true, stage, scene(mediaWrapper(content)))).toBe(false);
    expect(usesRecordedWidgetPlayback(true, stage, { ...scene(mediaWrapper(html)), id: 'other-scene' })).toBe(false);
  });

  it.skipIf(!process.env.MIRA_GATEWAY_SOURCE)('uses the real Gateway >2MiB transport with inert synthetic media', async () => {
    const { embedTextbookSceneMedia } = await import(pathToFileURL(process.env.MIRA_GATEWAY_SOURCE!).href);
    const path = '/api/classroom-media/' + stage.id + '/media/' + 'd'.repeat(64) + '.png';
    const original = html.replace('</body>', `<img src="${path}"></body>`);
    // Bytes only exercise the transport-size branch, never image semantics.
    const wrapped = embedTextbookSceneMedia(original, [{ path, mimeType: 'image/png',
      base64: Buffer.alloc(2 * 1024 * 1024).toString('base64') }]);
    expect(wrapped.length).toBeGreaterThan(2 * 1024 * 1024);
    expect(wrapped).toContain('document.open();document.write(page);document.close();');
    for (const content of [wrapped, patchHtmlForIframe(wrapped)]) {
      expect(usesRecordedWidgetPlayback(true, stage, scene(content))).toBe(true);
    }
  });
});

class Port {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  peer?: Port;
  closed = false;
  postMessage(data: unknown) { if (!this.closed && !this.peer?.closed) this.peer?.onmessage?.({ data }); }
  close() { this.closed = true; }
}
class Channel {
  port1 = new Port(); port2 = new Port();
  constructor() { this.port1.peer = this.port2; this.port2.peer = this.port1; }
}

describe('admitted observation widget keeps the current-document result port', () => {
  const gates: ReturnType<typeof createWidgetIframePlayback>[] = [];
  beforeEach(() => {
    vi.useFakeTimers(); vi.stubGlobal('MessageChannel', Channel);
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 16));
    vi.stubGlobal('cancelAnimationFrame', clearTimeout);
    useInteractiveIframePool.getState().reset();
    useWidgetIframeStore.setState({ readyByScene: {}, sendMessageByScene: {}, activeSceneId: null });
  });
  afterEach(() => { gates.splice(0).forEach(gate => gate.dispose()); vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('waits for the hydrated visible lease and releases only after its result and two host frames', async () => {
    const game = scene();
    expect(usesRecordedWidgetPlayback(true, stage, game)).toBe(true);
    const pool = useInteractiveIframePool.getState(), store = useWidgetIframeStore.getState();
    pool.configureClassroom(stage.id, []); pool.mount(game.id, { srcDoc: patchHtmlForIframe(html) });
    const postMessage = vi.fn(), target = { postMessage } as unknown as Window;
    const frame = { isConnected: true, inert: false, contentWindow: target } as HTMLIFrameElement;
    const lease = { classroomId: stage.id, sceneId: game.id,
      documentGeneration: useInteractiveIframePool.getState().entries[game.id].documentGeneration!, frame, target };
    const gate = createWidgetIframePlayback({ classroomId: stage.id, sceneId: game.id,
      isCurrent: () => true, onWaiting: vi.fn(), onUnavailable: vi.fn() });
    gates.push(gate);
    const start = vi.fn(); gate.run(start, () => true);
    expect(start).not.toHaveBeenCalled(); // Checkpoint hydration has not registered a ready lease.
    store.registerReadyIframe(lease, false); expect(start).not.toHaveBeenCalled();
    useWidgetIframeStore.getState().setReadyIframeVisible(lease, true);
    expect(start).toHaveBeenCalledTimes(1);
    const after = vi.fn(), pending = gate.waitForDemoResult({ state: { pause: false } }).then(after);
    const [payload, origin, ports] = postMessage.mock.calls[0];
    expect(payload).toEqual({ type: 'SET_WIDGET_STATE', state: { pause: false }, waitForDemoResult: true });
    expect(origin).toBe('*'); expect(ports).toHaveLength(1); expect(frame.inert).toBe(true);
    ports[0].postMessage({ type: 'mira:widget-demo-result', status: 'frame-rendered', level: 2 });
    await vi.advanceTimersByTimeAsync(32); expect(after).not.toHaveBeenCalled();
    ports[0].postMessage({ type: 'mira:widget-demo-result', status: 'frame-rendered', level: 1 });
    await vi.advanceTimersByTimeAsync(31); expect(after).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1); await pending;
    expect(after).toHaveBeenCalledTimes(1); expect(frame.inert).toBe(false);
  });
});
