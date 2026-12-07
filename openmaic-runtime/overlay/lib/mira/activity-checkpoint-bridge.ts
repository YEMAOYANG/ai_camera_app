import { ACTIVITY_CHECKPOINT_MAX_BYTES, activityState, createActivityCheckpointClient, type ActivityIdentity } from './activity-checkpoint-client';

/** Separate from participation/assessment channels; no completion or grading calls. */
export function connectActivityCheckpointFrame(options: {
  frame: HTMLIFrameElement; identity: ActivityIdentity; active: () => boolean;
  onError: (error: Error) => void; fetcher?: typeof fetch; storage?: Storage | null;
  onReady?: () => void; onRestoring?: () => void;
  observationOnly?: boolean;
  bindSelectedIntro?: (control: ((requested: boolean) => void) | null) => void;
}): () => void {
  let alive = true, channel: MessageChannel | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let client: ReturnType<typeof createActivityCheckpointClient> | null = null;
  let connectedDocument: string | null = null;
  let restoring: Promise<unknown> | null = null;
  let selectedIntro = false, offerSelectedIntro = () => {};
  options.bindSelectedIntro?.(requested => { selectedIntro = requested; offerSelectedIntro(); });
  const connect = () => {
    if (!alive) return;
    clearTimeout(retry);
    channel?.port1.close();
    const current = new MessageChannel(); channel = current;
    let ready = false;
    offerSelectedIntro = () => {
      if (alive && current === channel && ready) current.port1.postMessage({
        type: 'mira:checkpoint-selected-intro', requested: selectedIntro && options.active(),
      });
    };
    current.port1.onmessage = async event => {
      if (!alive || channel !== current) return;
      const data = event.data;
      if (data?.type === 'mira:checkpoint-unsupported') { clearTimeout(retry); options.onReady?.(); return; }
      if (data?.type === 'mira:checkpoint-ready' && typeof data.documentId === 'string') {
        clearTimeout(retry);
        if (connectedDocument !== data.documentId) {
          options.onRestoring?.();
          client?.close();
          client = createActivityCheckpointClient(options.identity, options);
          connectedDocument = data.documentId;
          restoring = client.load();
        }
        try {
          const state = await restoring;
          if (!alive || channel !== current) return;
          current.port1.postMessage({ type: 'mira:checkpoint-restore', state, active: options.active(),
            sceneId: options.identity.sceneId, contentSha256: options.identity.contentSha256,
            classroomId: options.identity.classroomId, releaseSha256: options.identity.releaseSha256,
            observationOnly: options.observationOnly === true });
        } catch {
          // Keep the old server snapshot; never replace it with fresh initial state.
          if (alive && channel === current) current.port1.postMessage({ type: 'mira:checkpoint-unavailable' });
        }
        return;
      }
      if (data?.type === 'mira:checkpoint-restored') { ready = true; options.onReady?.(); offerSelectedIntro(); return; }
      if (data?.type === 'mira:checkpoint-intro-consumed') { selectedIntro = false; return; }
      if (data?.type === 'mira:checkpoint-rejected') {
        ready = false;
        current.port1.postMessage({ type: 'mira:checkpoint-unavailable' });
        options.onError(new Error('activity_restore_rejected')); return;
      }
      if (data?.type === 'mira:checkpoint-state' && ready && options.active()) {
        try {
          const accepted = client?.save(activityState(data.state)) === true;
          current.port1.postMessage({ type: 'mira:checkpoint-captured', snapshotId: data.snapshotId, accepted });
        } catch (error) { options.onError(error as Error); }
      } else if (data?.type === 'mira:checkpoint-state') {
        current.port1.postMessage({ type: 'mira:checkpoint-captured', snapshotId: data.snapshotId, accepted: false });
      }
    };
    retry = setTimeout(connect, 500);
    options.frame.contentWindow?.postMessage({ type: 'mira:activity-checkpoint-connect' }, '*', [current.port2]);
  };
  const flush = () => { void client?.flush().catch(() => undefined); };
  options.frame.addEventListener('load', connect);
  window.addEventListener('pagehide', flush);
  window.addEventListener('online', flush);
  connect();
  return () => {
    alive = false; clearTimeout(retry);
    options.bindSelectedIntro?.(null);
    flush(); client?.close();
    options.frame.removeEventListener('load', connect);
    window.removeEventListener('pagehide', flush);
    window.removeEventListener('online', flush);
    channel?.port1.close();
  };
}

/** A private port, sandbox preserved. Restoring does not replay input or teacher cues. */
export const ACTIVITY_CHECKPOINT_SHIM = `<script data-mira-activity-checkpoint>
(function () {
  var port = null, hydrated = false, restoring = false, last = null, notice = null, sent = null, sequence = 0, fresh = false, active = false, resumedWorld = false, selectedIntro = false, narrationVisible = false, selectedIntroTimer = null;
  var documentId = Math.random().toString(36).slice(2) + Date.now().toString(36);
  function contract() {
    var api = window.miraActivityCheckpoint;
    return api && api.version === 1 && typeof api.capture === 'function' && typeof api.restore === 'function' ? api : null;
  }
  function send(data) { if (port) { try { port.postMessage(data); } catch (_) {} } }
  function cancelSelectedIntro() {
    if (selectedIntroTimer !== null) { clearTimeout(selectedIntroTimer); selectedIntroTimer = null; }
    if (selectedIntro) send({type:'mira:checkpoint-intro-consumed'});
    selectedIntro = false;
  }
  // A native message dispatch can run microtasks between its listeners. The
  // prerecorded helper is registered later, so a microtask is still too early.
  // One bounded task lets every visibility listener settle; execution rechecks
  // the live intent/visibility/authority guards and never replays child input.
  function scheduleSelectedIntro() {
    if (!selectedIntro || selectedIntroTimer !== null) return;
    selectedIntroTimer = setTimeout(function () {
      selectedIntroTimer = null;
      maybeBeginSelectedIntro();
    }, 0);
  }
  function maybeBeginSelectedIntro() {
    if (!selectedIntro || !hydrated || !active || !narrationVisible || document.hidden) return;
    var api = contract();
    if (!api || api.beginRequiresSelectedSceneIntent !== true || typeof api.begin !== 'function'
        || (!fresh && api.beginMayResumeSelectedSceneIntent !== true)) return;
    try {
      if (api.begin() === true) { cancelSelectedIntro(); fresh = false; }
    } catch (_) { cancelSelectedIntro(); }
  }
  function status(text) {
    if (!document.body) return;
    if (!notice) {
      notice = document.createElement('div'); notice.setAttribute('role','status');
      notice.setAttribute('data-mira-progress-notice','');
      notice.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:2147483646;padding:6px 12px;border-radius:10px;background:#fff;color:#334155;font:14px system-ui;box-shadow:0 1px 6px #0002;';
      document.body.appendChild(notice);
    }
    notice.textContent = text; notice.hidden = !text;
  }
  function capture() {
    if (!port || !hydrated || restoring || !active) return;
    var api = contract(); if (!api) return;
    try {
      var state = api.capture();
      // An authored animation/audio transition may not have a stable snapshot.
      // Keep the last valid state; the settled narration event/interval retries.
      if (state === null) return;
      var json = JSON.stringify(state);
      if (!json || json.length > ${ACTIVITY_CHECKPOINT_MAX_BYTES} || json === last || (sent && sent.json === json)) return;
      sent = {id:++sequence,json:json};
      send({type:'mira:checkpoint-state', snapshotId:sent.id, state:JSON.parse(json)});
    } catch (_) { send({type:'mira:checkpoint-rejected'}); }
  }
  // The lecture can resend its opening widget demonstration after hydration.
  // That is an authored state mutation, not a renderer, and can erase the
  // child's restored draft/undo history. Keep a successfully resumed world
  // until genuine child input resumes the original teaching protocol. Fresh
  // lessons/previews and every other teacher/narration message stay unchanged.
  window.addEventListener('message', function (event) {
    if (resumedWorld && event.source === window.parent && event.data?.type === 'SET_WIDGET_STATE') event.stopImmediatePropagation();
  }, true);
  ['pointerdown','keydown'].forEach(function (type) {
    document.addEventListener(type, function (event) {
      if (event.isTrusted && hydrated) { resumedWorld = false; if (selectedIntro) { cancelSelectedIntro(); fresh = false; } }
    }, true);
  });
  window.addEventListener('message', function (event) {
    if (event.source !== window.parent) return;
    if (event.data?.type === 'mira:checkpoint-visibility') {
      active = event.data.active === true;
      if (active) { queueMicrotask(capture); scheduleSelectedIntro(); }
      else cancelSelectedIntro();
      return;
    }
    // Author/review previews have no learning-session authority. They still
    // release the genuine fresh intro, without connecting a persistence port.
    if (event.data?.type === 'mira:checkpoint-local-preview') {
      if (!port && !hydrated && contract()) { hydrated = true; fresh = true; status(''); }
      return;
    }
    if (event.data?.type === 'MIRA_NARRATION_VISIBILITY') {
      narrationVisible = event.data.visible === true;
      if (event.data.visible === true && hydrated) {
        var initial = contract();
        if (fresh && initial && typeof initial.begin === 'function' && initial.beginRequiresSelectedSceneIntent !== true) {
          fresh = false;
          queueMicrotask(function () { var api = contract(); if (api && api.beginRequiresSelectedSceneIntent !== true && typeof api.begin === 'function') api.begin(); });
        } else {
          scheduleSelectedIntro();
        }
      }
      return;
    }
    if (event.data?.type !== 'mira:activity-checkpoint-connect' || !event.ports[0]) return;
    event.stopImmediatePropagation();
    if (port) port.close(); port = event.ports[0]; sent = null;
    port.onmessage = function (message) {
      var data = message.data;
      if (data?.type === 'mira:checkpoint-captured' && sent && data.snapshotId === sent.id) {
        if (data.accepted === true) last = sent.json;
        sent = null; return;
      }
      if (data?.type === 'mira:checkpoint-unavailable') {
        cancelSelectedIntro();
        status('进度暂时无法恢复，请重新进入课堂。'); return;
      }
      if (data?.type === 'mira:checkpoint-selected-intro') {
        selectedIntro = data.requested === true;
        if (selectedIntro) scheduleSelectedIntro(); else cancelSelectedIntro();
        return;
      }
      if (data?.type !== 'mira:checkpoint-restore') return;
      try {
        active = data.active === true;
        if (!hydrated) {
          fresh = data.state === null;
          if (!fresh) {
            restoring = true;
            var state = data.state;
            // This hook applies only to three verified pages in this release.
            // A different authored activity may define the same global name.
            var reviewedMath = data.classroomId === 'tbpub_c52a83637037d27822e26450'
              && data.releaseSha256 === '41b056348d6eabfecb3f21b713ad2325ab31365b3360ff9b165e31ab426f91ba'
              && (data.sceneId === 'scene-p6' && data.contentSha256 === 'b9d5e30d69d7f6383ffcbb4a65361e20acda77e3139119e9a753f55b1d61fbc2'
                || data.sceneId === 'scene-p11' && data.contentSha256 === 'e3fa57882036c537fe11a8b2592dd77e78a183384cc944e7f30c29861e5736a6'
                || data.sceneId === 'scene-p12' && data.contentSha256 === '66b8dc605e3d29878e3c6a4ddc8ac098f53217099363b06c8cdc3f857173ef4e');
            if (reviewedMath) {
              if (typeof window.prepareMathSubtractZeroCheckpoint !== 'function') throw new Error('checkpoint_adapter_unavailable');
              state = window.prepareMathSubtractZeroCheckpoint(data.sceneId, data.contentSha256, data.state);
            }
            if (contract().restore(state) !== true) throw new Error('invalid_checkpoint');
            // The host admits this only for the exact observation contract.
            // It restores saved evidence, with no game world to protect.
            resumedWorld = data.observationOnly !== true;
          }
        }
        hydrated = true; restoring = false;
        status('');
        // Baseline is captured without emitting: hydration is never a new action.
        last = JSON.stringify(contract().capture());
        send({type:'mira:checkpoint-restored'});
      } catch (_) { restoring = false; status('进度暂时无法恢复，请重新进入课堂。'); send({type:'mira:checkpoint-rejected'}); }
    };
    // Historical pages initialize their original world in window.load. An
    // early contract is not ready to restore until those genuine initializers
    // have run; the host's load listener/retry reconnects after completion.
    if (document.readyState !== 'complete') return;
    if (contract()) { if (!hydrated) status('正在恢复小游戏进度…'); send({type:'mira:checkpoint-ready', documentId:documentId}); }
    else send({type:'mira:checkpoint-unsupported'});
  });
  // Capture after authored handlers, including bounded async transitions.
  ['click','input','change','pointerup','keyup'].forEach(function (type) {
    document.addEventListener(type, function () { queueMicrotask(capture); }, true);
  });
  // An authored gate can commit only after real audio ends, long after the
  // original click. Capture after those handlers and their settled microtasks.
  window.addEventListener('mira-narration-state', function (event) {
    if (selectedIntro && event.detail?.status === 'playing') { cancelSelectedIntro(); fresh = false; }
    queueMicrotask(function () { queueMicrotask(function () { queueMicrotask(capture); }); });
  });
  window.addEventListener('mira-activity-state-changed', function () {
    queueMicrotask(capture); scheduleSelectedIntro();
  });
  window.addEventListener('mira-course-operation-ready', scheduleSelectedIntro);
  window.addEventListener('pagehide', capture);
  document.addEventListener('visibilitychange', function () { if (document.hidden) capture(); });
  ['pointerdown','click','keydown','input','change'].forEach(function (type) {
    document.addEventListener(type, function (event) {
      if (contract() && !hydrated && port) { event.preventDefault(); event.stopImmediatePropagation(); }
    }, true);
  });
  setInterval(capture, 250);
})();
</script>`;
