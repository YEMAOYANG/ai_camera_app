import type { MiraStudentRuntimeEventClient } from './student-runtime-events';

/** The parent supplies all identity. The iframe can send actions, never credit. */
export function connectCourseOperationFrame(options: {
  frame: HTMLIFrameElement; sceneId: string; sceneIndex: number; contractSha256: string; contentSha256?: string;
  active: () => boolean; events: MiraStudentRuntimeEventClient; onError: () => void;
  bindParentReplay?: (request: (() => boolean) | null) => void;
  onReady?: () => void; onRestoring?: () => void;
  guardMathInteraction?: boolean;
  canAuthorize?: () => boolean;
}): () => void {
  let alive = true, channel: MessageChannel | null = null, retry: ReturnType<typeof setTimeout> | undefined;
  // Keep request IDs and any already-posted operation across port retries.
  // Only a server ACK consumes a relevant replay request. Audio never waits.
  const replayRequests = new Map<string, {operation?: {name: string; work: unknown}; postedTo?: MessageChannel}>();
  let flushReplays = () => {};
  options.bindParentReplay?.(() => {
    if (!alive || !options.active() || replayRequests.size >= 64) return false;
    const bytes = new Uint8Array(16); crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
    const id = `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
    replayRequests.set(id, {}); flushReplays(); return true;
  });
  const connect = () => {
    if (!alive) return;
    options.onRestoring?.();
    clearTimeout(retry); channel?.port1.close();
    const current = new MessageChannel(); channel = current;
    let ready = false, preparing = false, replayKind = false, awaitingAuthorization = false;
    flushReplays = () => {
      if (!alive || current !== channel || !ready || !options.active()) return;
      // Only these new course profiles opt into toolbar support evidence.
      if (!replayKind) { replayRequests.clear(); return; }
      for (const [requestId, request] of replayRequests) {
        if (request.postedTo === current) continue;
        request.postedTo = current;
        current.port1.postMessage({type: 'mira:course-operation-parent-replay', requestId,
          ...(request.operation ? {work: request.operation.work} : {})});
      }
    };
    current.port1.onmessage = async event => {
      if (!alive || current !== channel) return;
      const data = event.data;
      if (data?.type === 'mira:course-operation-ready') {
        clearTimeout(retry);
        try {
          await options.events.resume();
          if (!alive || current !== channel || !options.active()) return;
          const serverState = options.events.getCourseSceneState(options.sceneId, options.contractSha256);
          replayKind = /^math-(subtract|zero)$/.test((serverState as {kind?: string})?.kind ?? '');
          const sourceContext = options.events.getCourseSceneSourceContext(options.sceneId, options.contractSha256);
          if ((sourceContext as {available?: boolean} | null)?.available === false) replayKind = false;
          preparing = true;
          current.port1.postMessage({type: 'mira:course-operation-restore', sceneId: options.sceneId, serverState, contentSha256: options.contentSha256,
            ...(sourceContext === null ? {} : {sourceContext})});
        } catch { ready = false; options.onError(); }
      } else if (data?.type === 'mira:course-operation-restored' && preparing && data.matches === true && options.active()) {
        preparing = false;
        if (options.canAuthorize && !options.canAuthorize()) {
          ready = false; current.port1.postMessage({type:'mira:course-operation-unavailable'}); options.onError(); return;
        }
        ready = true;
        awaitingAuthorization = options.guardMathInteraction === true;
        current.port1.postMessage({type: 'mira:course-operation-authorized', sceneId: options.sceneId});
        if (!awaitingAuthorization) options.onReady?.();
        flushReplays();
      } else if (data?.type === 'mira:course-operation-authorization-ready' && ready && awaitingAuthorization && options.active()) {
        awaitingAuthorization = false;
        if (options.canAuthorize && !options.canAuthorize()) {
          ready = false; current.port1.postMessage({type:'mira:course-operation-unavailable'}); options.onError(); return;
        }
        options.onReady?.();
      } else if (data?.type === 'mira:course-operation-restored') {
        ready = false; preparing = false; options.onError();
      } else if (data?.type === 'mira:course-operation-parent-replay-blocked' && ready) {
        // The page can explicitly decline a toolbar request while restoring.
        // This is not an acknowledgement and cannot credit a replay. Never
        // discard an operation already posted to the server by a prior port.
        const request = replayRequests.get(data.requestId);
        if (!request || request.operation) {
          ready = false; current.port1.postMessage({type:'mira:course-operation-unavailable'}); options.onError(); return;
        }
        replayRequests.delete(data.requestId);
      } else if (data?.type === 'mira:course-operation-replay-unavailable' && ready) {
        ready = false; options.onError();
      } else if (data?.type === 'mira:course-operation-client-error' && ready) {
        ready = false; options.onError();
      } else if (data?.type === 'mira:course-operation' && ready && options.active()) {
        try {
          const request = replayRequests.get(data.operationId);
          if (request) {
            if (data.operation?.name !== 'replay' || request.operation && JSON.stringify(request.operation) !== JSON.stringify(data.operation))
              throw new Error('operation_replay_mismatch');
            request.operation = data.operation;
          }
          await options.events.courseOperation({sceneId: options.sceneId, sceneIndex: options.sceneIndex,
            contractSha256: options.contractSha256, operationId: data.operationId, operation: data.operation});
          replayRequests.delete(data.operationId);
          if (alive && current === channel) current.port1.postMessage({type: 'mira:course-operation-ack', operationId: data.operationId});
        } catch {
          ready = false; if (alive && current === channel) options.onError();
          if (alive && current === channel) current.port1.postMessage({type: 'mira:course-operation-error', operationId: data.operationId});
        }
      } else if (data?.type === 'mira:course-operation') {
        ready = false;
        current.port1.postMessage({type: 'mira:course-operation-error', operationId: data.operationId});
      }
    };
    retry = setTimeout(connect, 500);
    options.frame.contentWindow?.postMessage({type: 'mira:course-operation-connect',
      guardMathInteraction: options.guardMathInteraction === true}, '*', [current.port2]);
  };
  options.frame.addEventListener('load', connect); connect();
  return () => { alive = false; replayRequests.clear(); options.bindParentReplay?.(null); clearTimeout(retry); options.frame.removeEventListener('load', connect);
    channel?.port1.postMessage({type:'mira:course-operation-unavailable'}); channel?.port1.close(); };
}

/** Installed in the sandbox only; no host identity or completion assertion originates here. */
export const COURSE_OPERATION_SHIM = `<script data-mira-course-operation>
(function () {
  var port=null, ready=false, pending=new Map(), tail=Promise.resolve(), adapter=null, mathFence=false, mathGuardEnabled=false;
  function disarm(){ready=false;if(mathGuardEnabled)mathFence=true;}
  window.addEventListener('mira-course-operation-error',function(){
    if(!mathGuardEnabled)return;
    disarm();if(port)port.postMessage({type:'mira:course-operation-client-error'});
  });
  // Retain a fail-closed input fence during math adapter replacement. The
  // old checkpoint remains unavailable until an authorized successor exists.
  ['pointerdown','pointermove','pointerup','pointercancel','click','keydown','input','change'].forEach(function(type){
    document.addEventListener(type,function(event){
      if(mathFence){event.preventDefault();event.stopImmediatePropagation();}
    },true);
  });
  window.addEventListener('message',function(event){
    if(mathFence && event.source===window.parent && (event.data?.type==='SET_WIDGET_STATE'
      || event.data?.type==='MIRA_INTERACTIVE_AUDIO_CONTROL' && event.data?.command==='play')){
      event.preventDefault();event.stopImmediatePropagation();
    }
  },true);
  // randomUUID is restricted to secure contexts; getRandomValues remains
  // available in ordinary HTTP classroom sandboxes and is still cryptographic.
  function operationId(){
    if(!window.crypto || typeof crypto.getRandomValues!=='function') throw new Error('operation_unavailable');
    var bytes=new Uint8Array(16);crypto.getRandomValues(bytes);
    bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
    var hex=Array.from(bytes,function(v){return v.toString(16).padStart(2,'0');}).join('');
    return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
  }
  var api=Object.freeze({get ready(){return ready;}, restoreConfirmed:function(matches){
    if(port)port.postMessage({type:'mira:course-operation-restored',matches:matches===true});
  }, send:function(operation,options){
    if(!ready || !port) return Promise.reject(new Error('operation_unavailable'));
    var id;try{id=options?.operationId||operationId();if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))throw new Error('operation_id_invalid');}catch(error){return Promise.reject(error);}
    var run=function(){return new Promise(function(resolve,reject){
      if(!ready || !port){reject(new Error('operation_unavailable'));return;}
      pending.set(id,{resolve:resolve,reject:reject});
      try {port.postMessage({type:'mira:course-operation',operationId:id,operation:operation});}
      catch(error){pending.delete(id);disarm();reject(error);}
    });};
    var result=tail.then(run); tail=result.catch(function(){disarm();window.dispatchEvent(new Event('mira-course-operation-error'));});
    return result;
  }});
  Object.defineProperty(window,'miraCourseOperation',{value:api,configurable:false,writable:false});
  window.addEventListener('message',function(event){
    if(event.source!==window.parent || event.data?.type!=='mira:course-operation-connect' || !event.ports[0])return;
    if(port)port.close();mathGuardEnabled=event.data.guardMathInteraction===true;disarm();
    if(adapter&&!mathFence){adapter.dispose();adapter=null;}
    pending.forEach(function(entry){entry.reject(new Error('operation_connection_changed'));});pending.clear();
    port=event.ports[0];
    port.onmessage=function(message){var data=message.data;
      if(data?.type==='mira:course-operation-parent-replay'){
        var result=ready && adapter && typeof adapter.requestParentReplay==='function'
          ? adapter.requestParentReplay(data.requestId,data.work) : false;
        if(result==='blocked'){
          port.postMessage({type:'mira:course-operation-parent-replay-blocked',requestId:data.requestId});return;
        }
        if(result!==true){
          disarm();port.postMessage({type:'mira:course-operation-replay-unavailable',requestId:data.requestId});
          window.dispatchEvent(new Event('mira-course-operation-error'));
        }return;
      }
      if(data?.type==='mira:course-operation-authorized'){
        ready=true;mathFence=false;
        window.dispatchEvent(new CustomEvent('mira-course-operation-ready',{detail:{sceneId:data.sceneId}}));
        if(mathGuardEnabled)port.postMessage({type:'mira:course-operation-authorization-ready'});
        return;
      }
      if(data?.type==='mira:course-operation-restore'){
        disarm();
        if(mathGuardEnabled && (!/^math-(subtract|zero)$/.test(data.serverState?.kind)
            || typeof window.installMathSubtractZeroCourseAdapter!=='function')){api.restoreConfirmed(false);return;}
        if(/^math-(subtract|zero)$/.test(data.serverState?.kind) && typeof window.installMathSubtractZeroCourseAdapter==='function'){
          mathFence=true;var oldCheckpoint=window.miraActivityCheckpoint;
          try{
            if(adapter)adapter.dispose();adapter=window.installMathSubtractZeroCourseAdapter(data.sceneId,data.serverState.kind,data.contentSha256);
            adapter.restore(data.serverState,data.sourceContext);
          }catch(_){
            if(oldCheckpoint)window.miraActivityCheckpoint=Object.freeze({...oldCheckpoint,capture:function(){return null;}});
            api.restoreConfirmed(false);
          }return;
        }
        if(data.serverState?.kind==='science-fruit' && typeof window.installScienceFruitAdapter==='function'){
          if(adapter)adapter.dispose();adapter=window.installScienceFruitAdapter(data.sceneId);adapter.restore(data.serverState);return;
        }
        if(data.serverState?.kind==='science-sensory' && typeof window.installScienceSensoryAdapter==='function'){
          if(adapter)adapter.dispose();adapter=window.installScienceSensoryAdapter(data.sceneId);adapter.restore(data.serverState);return;
        }
        if(data.serverState?.kind==='english-classroom' && typeof window.installEnglishClassroomAdapter==='function'){
          if(adapter)adapter.dispose();adapter=window.installEnglishClassroomAdapter(data.sceneId);adapter.restore(data.serverState);return;
        }
        if(/^math-(split|add)$/.test(data.serverState?.kind) && typeof window.installSplitAddCourseAdapter==='function'){
          if(adapter)adapter.dispose();adapter=window.installSplitAddCourseAdapter(data.sceneId,data.serverState.kind);adapter.restore(data.serverState);return;
        }
        if(/^math-(compare|ordinal)$/.test(data.serverState?.kind) && typeof window.installMathCourseAdapter==='function'){
          if(adapter)adapter.dispose();adapter=window.installMathCourseAdapter(data.sceneId,data.serverState.kind);adapter.restore(data.serverState);return;
        }
        if(/^scene-p(?:8|9|10|11|12)$/.test(data.sceneId) && typeof window.installAutumnCourseAdapter==='function'){
          if(adapter)adapter.dispose();adapter=window.installAutumnCourseAdapter(data.sceneId);
        }
        window.dispatchEvent(new CustomEvent('mira-course-operation-restore',{detail:{sceneId:data.sceneId,serverState:data.serverState}}));return;
      }
      if(data?.type==='mira:course-operation-unavailable'){disarm();pending.forEach(function(entry){entry.reject(new Error('operation_unavailable'));});pending.clear();return;}
      var entry=pending.get(data?.operationId);if(!entry)return;pending.delete(data.operationId);
      if(data.type==='mira:course-operation-ack')entry.resolve(true);
      else {disarm();entry.reject(new Error('operation_not_saved'));}
    };
    var openedPort=port;
    var announce=function(){if(port===openedPort)openedPort.postMessage({type:'mira:course-operation-ready'});};
    if(document.readyState==='complete')announce();else window.addEventListener('load',announce,{once:true});
  });
})();
</script>`;
