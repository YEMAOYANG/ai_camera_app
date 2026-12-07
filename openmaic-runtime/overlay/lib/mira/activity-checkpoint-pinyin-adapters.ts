import { CHECKPOINT_VALUE_CODEC } from './activity-checkpoint-common-adapters';
import { ACTIVITY_CHECKPOINT_ARCHIVE_RUNTIME } from './activity-checkpoint-archive';
import { INTERACTIVE_AUDIO_EXPLICIT_PLAY_EVENT } from './interactive-audio-controls';

/** Exact-program compatibility for reviewed, immutable phonics activities.
 * Domain bindings are restored without synthesizing input, grading or speech.
 * Pending narration and pointer gestures are transient: a checkpoint represents
 * the last settled authored transition, rather than claiming unheard feedback.
 */
type PinyinProfile = {
  fields: string[]; constants: string[]; render: string; stop: string;
  busy: string; tail: string; begin: string; quiet: string[]; transientState: string[];
  roundCards: boolean; setup: string; sharedPathHistory: boolean; archive: boolean; pointInput: boolean;
};

/** A fresh document may schedule an introduction before hydration. Cancel only
 * those initial document timers when restoring, then retire this small hook. */
const INITIAL_TIMERS = `;(function(){
  const original=window.setTimeout,ids=new Set();
  function tracked(callback,delay,...args){const id=original.call(window,callback,delay,...args);if(ids.size<4096)ids.add(id);return id;}
  window.setTimeout=tracked;
  window.__miraPhonicsInitialTimers={settle(cancel){
    if(window.setTimeout===tracked)window.setTimeout=original;
    if(cancel)for(const id of ids)window.clearTimeout(id);
    ids.clear();
  }};
})();\n`;

function programSignature(source: string): string {
  const text = source.replace(/(['"])(?:\/api\/classroom-media\/|data:(?:image|audio)\/|blob:)[^'"\r\n]*\1/g, '"MIRA_MEDIA"')
    .replace(/\r\n/g, '\n').trim();
  let first = 2166136261, second = 2246822507;
  for (let index = 0; index < text.length; index++) {
    first = Math.imul(first ^ text.charCodeAt(index), 16777619) >>> 0;
    second = Math.imul(second ^ text.charCodeAt(index), 3266489917) >>> 0;
  }
  return `${text.length}:${first.toString(16)}:${second.toString(16)}`;
}

// Reviewed full-program signatures. Only media delivery addresses are ignored;
// changing handlers, physics, evidence or state bindings refuses compatibility.
const PINYIN_PROFILES: PinyinProfile[] = [
  {
    "fields": [
      "round",
      "displayRound",
      "done",
      "started",
      "canAnswer",
      "selected",
      "showHelp",
      "reviewIndex",
      "completed",
      "guided"
    ],
    "constants": [
      "completed",
      "guided"
    ],
    "render": "render();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();clearDrag();",
    "quiet": [
      "begin"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateView&&(gateView.busy||gateView.speaking||gateView.error))",
    "tail": "})();",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "started",
      "completed",
      "phase",
      "admitted",
      "round",
      "displayRound",
      "selected",
      "focusId",
      "feedbackId",
      "guided",
      "reviewId",
      "bookAvailable",
      "expressionChoice",
      "expressionCount",
      "accepted",
      "guidedRounds",
      "expressionSelections"
    ],
    "constants": [
      "accepted",
      "guidedRounds",
      "expressionSelections"
    ],
    "render": "renderReview();refresh();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();cancelDrag();awaiting=null;active=null;",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)||(active!==null&&typeof active==='object')",
    "tail": "",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "phase",
      "round",
      "stroke",
      "displayTone",
      "done",
      "traceEnabled",
      "accepted",
      "heard",
      "pendingSuccess",
      "guideVisible"
    ],
    "constants": [],
    "render": "drawEvidence();drawGuide();renderControls();drawEvidence();drawGuide();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();stopDemo();dropPointer();",
    "quiet": [
      "request",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))",
    "tail": "})();",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "round",
      "displayRound",
      "started",
      "completed",
      "admitted",
      "phase",
      "selected",
      "reviewTarget",
      "placed",
      "demoSlot"
    ],
    "constants": [],
    "render": "drawSlots();drawSlots();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();releaseDrag();",
    "quiet": [
      "speak",
      "begin"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "introIndex",
      "round",
      "admitted",
      "done",
      "awaitingDone",
      "bookMode",
      "bookChoice",
      "selected",
      "guided",
      "opened",
      "accepted",
      "highlight",
      "allowPoem"
    ],
    "constants": [],
    "render": "paint();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [
      "say"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))",
    "tail": "",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "started",
      "completed",
      "phase",
      "admitted",
      "round",
      "displayRound",
      "focusId",
      "feedbackId",
      "reviewIndex",
      "guided",
      "selected",
      "bookAvailable",
      "choiceId",
      "lastMeaningful",
      "accepted",
      "guidedRounds"
    ],
    "constants": [
      "accepted",
      "guidedRounds"
    ],
    "render": "refresh();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();cancelDrag();awaiting=null;active=null;",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)||(active!==null&&typeof active==='object')",
    "tail": "",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "round",
      "displayRound",
      "started",
      "completed",
      "admitted",
      "phase",
      "selected",
      "reviewTarget",
      "placed",
      "demoSlot"
    ],
    "constants": [],
    "render": "drawSlots();drawSlots();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();releaseDrag();",
    "quiet": [
      "speak",
      "begin"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))",
    "tail": "})();",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "started",
      "completed",
      "admitted",
      "round",
      "shown",
      "phase",
      "focus",
      "feedback",
      "selected",
      "choice",
      "lastCue",
      "accepted"
    ],
    "constants": [
      "accepted"
    ],
    "render": "refresh();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();cancelDrag();awaiting=null;active=null;",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)||(active!==null&&typeof active==='object')",
    "tail": "",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "started",
      "done",
      "canAnswer",
      "helping",
      "demonstrating",
      "assisted"
    ],
    "constants": [],
    "render": "render();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [
      "begin"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateView&&(gateView.busy||gateView.speaking||gateView.error))",
    "tail": "})();",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "round",
      "displayRound",
      "phase",
      "started",
      "completed",
      "admitted",
      "selected",
      "reviewTarget",
      "modelKind",
      "placed"
    ],
    "constants": [],
    "render": "drawSlots();drawSlots();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();releaseDrag();",
    "quiet": [
      "speak",
      "begin"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "phase",
      "completed",
      "solved",
      "heard"
    ],
    "constants": [
      "heard"
    ],
    "render": "renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [
      "speak",
      "startLesson"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "round",
      "displayRound",
      "phase",
      "started",
      "completed",
      "admitted",
      "selected",
      "reviewTarget",
      "modelKind",
      "placed",
      "assembly",
      "assemblyHistory",
      "assemblyGuided",
      "assemblyAttempts",
      "assemblyRound"
    ],
    "constants": [
      "assembly",
      "assemblyHistory"
    ],
    "render": "drawSlots();drawSlots();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();releaseDrag();",
    "quiet": [
      "speak",
      "begin"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "active",
      "done",
      "canChoose",
      "score",
      "attempts"
    ],
    "constants": [],
    "render": "if(canChoose)unlock();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof gate.checkpointCancel==='function')gate.checkpointCancel();",
    "quiet": [
      "play"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(gate.waiting()||gate.needsRetry())||(active!==null&&typeof active==='object')",
    "tail": "})();\n",
    "begin": ""
  },
  {
    "fields": [
      "active",
      "round",
      "canPlace",
      "selected",
      "done"
    ],
    "constants": [],
    "render": "clearDrag();if(done){$('tone-slot').innerHTML=toneSVG(4);$('tone-slot').classList.add('filled');}else resetSlot();$('i-dot').style.opacity=active||done?'0':'1';$('compare-btn').style.display=done?'inline-flex':'none';",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof gate.checkpointCancel==='function')gate.checkpointCancel();clearDrag();",
    "quiet": [
      "play"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(gate.waiting()||gate.needsRetry())||(active!==null&&typeof active==='object')",
    "tail": "})();\n",
    "begin": ""
  },
  {
    "fields": [
      "active",
      "done",
      "round",
      "score",
      "canChoose"
    ],
    "constants": [],
    "render": "render();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof gate.checkpointCancel==='function')gate.checkpointCancel();",
    "quiet": [
      "play"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(gate.waiting()||gate.needsRetry())||(active!==null&&typeof active==='object')",
    "tail": "})();\n",
    "begin": ""
  },
  {
    "fields": [
      "started",
      "completed",
      "phase",
      "admitted",
      "index",
      "reviewIndex",
      "accepted"
    ],
    "constants": [],
    "render": "refresh();drawWriting();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();stopDemo();awaiting=null;",
    "quiet": [
      "send",
      "begin"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "started",
      "completed",
      "phase",
      "admitted",
      "round",
      "displayRound",
      "reviewTarget",
      "accepted",
      "guided",
      "mark",
      "helpTarget",
      "speakingTarget"
    ],
    "constants": [],
    "render": "refresh();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();awaiting=null;",
    "quiet": [
      "send",
      "begin"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "slots",
      "edges",
      "history",
      "selection",
      "started",
      "admitted",
      "result",
      "attempts",
      "assisted",
      "playIndex"
    ],
    "constants": [],
    "render": "drawLinks();render();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();",
    "quiet": [
      "narrate"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "busy",
    "tail": "})();",
    "begin": ""
  },
  {
    "fields": [
      "introduced",
      "demoed",
      "solved"
    ],
    "constants": [],
    "render": "renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())",
    "tail": "",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "started",
      "completed",
      "phase",
      "admitted",
      "index",
      "reviewIndex",
      "displayIndex",
      "accepted"
    ],
    "constants": [],
    "render": "refresh();drawWriting();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();stopDemo();awaiting=null;",
    "quiet": [
      "send",
      "begin"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "round",
      "displayRound",
      "started",
      "completed",
      "admitted",
      "phase",
      "selected",
      "reviewTarget",
      "placed",
      "demoSlot",
      "assembly",
      "assemblyHistory",
      "assemblyGuided",
      "assemblyAttempts",
      "assemblyRound"
    ],
    "constants": [
      "assembly",
      "assemblyHistory"
    ],
    "render": "drawSlots();drawSlots();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();releaseDrag();",
    "quiet": [
      "speak",
      "begin"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "accepted",
      "index",
      "phase",
      "admitted",
      "reviewIndex",
      "feedbackKind"
    ],
    "constants": [
      "accepted"
    ],
    "render": "drawProgress();refresh();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();stopDemo();dropPointer();active=null;",
    "quiet": [
      "startLesson"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(active!==null&&typeof active==='object')",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "state"
    ],
    "constants": [
      "state"
    ],
    "render": "syncCard();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();clearDrag();",
    "quiet": [
      "speak"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "state"
    ],
    "constants": [
      "state"
    ],
    "render": "sync();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();",
    "quiet": [
      "say",
      "start"
    ],
    "transientState": [
      "active",
      "failed",
      "queue",
      "sequence",
      "epoch",
      "audioUnsafe",
      "orphanCue"
    ],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();\n",
    "begin": ""
  },
  {
    "fields": [
      "drafts",
      "state"
    ],
    "constants": [
      "drafts",
      "state"
    ],
    "render": "render();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();",
    "quiet": [
      "request"
    ],
    "transientState": [
      "active",
      "failed",
      "queue",
      "sequence",
      "epoch",
      "audioUnsafe",
      "orphanCue"
    ],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();\n",
    "begin": ""
  },
  {
    "fields": [
      "state"
    ],
    "constants": [
      "state"
    ],
    "render": "sync();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();",
    "quiet": [
      "say",
      "play"
    ],
    "transientState": [
      "active",
      "failed",
      "queue",
      "sequence",
      "epoch",
      "audioUnsafe",
      "orphanCue"
    ],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();",
    "begin": ""
  },
  {
    "fields": [
      "state"
    ],
    "constants": [
      "state"
    ],
    "render": "sync();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();",
    "quiet": [
      "say",
      "start"
    ],
    "transientState": [
      "active",
      "failed",
      "queue",
      "sequence",
      "epoch",
      "audioUnsafe",
      "orphanCue"
    ],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();",
    "begin": ""
  },
  {
    "fields": [
      "state",
      "nextId"
    ],
    "constants": [
      "state"
    ],
    "render": "syncOrder();sync();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();cancelDrag();",
    "quiet": [
      "say",
      "start"
    ],
    "transientState": [
      "active",
      "failed",
      "queue",
      "sequence",
      "epoch",
      "audioUnsafe",
      "orphanCue"
    ],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();",
    "begin": ""
  },
  {
    "fields": [
      "state"
    ],
    "constants": [
      "state"
    ],
    "render": "sync();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();",
    "quiet": [
      "start"
    ],
    "transientState": [
      "active",
      "failed",
      "queue",
      "sequence",
      "epoch",
      "audioUnsafe",
      "orphanCue"
    ],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();\n",
    "begin": ""
  },
  {
    "fields": [
      "heardSet"
    ],
    "constants": [
      "heardSet"
    ],
    "render": "updateStatus();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();",
    "quiet": [],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "false",
    "tail": "})();\n",
    "begin": ""
  },
  {
    "fields": [
      "state",
      "guideReady",
      "started"
    ],
    "constants": [],
    "render": "render();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();failed=null;active=null;",
    "quiet": [
      "say",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))||(active!==null&&typeof active==='object')",
    "tail": "})();\n",
    "begin": ""
  },
  {
    "fields": [
      "state"
    ],
    "constants": [],
    "render": "render();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();failed=null;active=null;",
    "quiet": [
      "request",
      "play"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))||(active!==null&&typeof active==='object')",
    "tail": "})();\n",
    "begin": ""
  },
  {
    "fields": [
      "state",
      "guideReady",
      "lastCue"
    ],
    "constants": [
      "state"
    ],
    "render": "render();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();cancelDrag();failed=null;active=null;",
    "quiet": [
      "requestCue"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))||(active!==null&&typeof active==='object')",
    "tail": "})();\n",
    "begin": ""
  },
  {
    "fields": [
      "state"
    ],
    "constants": [],
    "render": "render();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();failed=null;active=null;",
    "quiet": [
      "request",
      "play"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))||(active!==null&&typeof active==='object')",
    "tail": "})();",
    "begin": ""
  },
  {
    "fields": [
      "state"
    ],
    "constants": [],
    "render": "render();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();failed=null;active=null;",
    "quiet": [
      "request",
      "play"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))||(active!==null&&typeof active==='object')",
    "tail": "})();",
    "begin": ""
  },
  {
    "fields": [
      "visitedSet",
      "currentSound"
    ],
    "constants": [
      "visitedSet"
    ],
    "render": "updateHouseVisuals();updateHintText();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())",
    "tail": "})();\n  ",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "state",
      "cueMap"
    ],
    "constants": [
      "state",
      "cueMap"
    ],
    "render": "updateComparedDisplay();updateFinalButtons();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();\n  ",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "currentTargetIndex",
      "currentTarget",
      "chosenComponents",
      "completedSyllables",
      "helpUsed",
      "lastFeedback"
    ],
    "constants": [],
    "render": "renderSlots();renderComponentDock();updateProgressDots();updateTargetDisplay();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "state",
      "currentTarget"
    ],
    "constants": [
      "state"
    ],
    "render": "updateSlotsView();updateTrayView();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "currentTarget",
      "slots",
      "doneSyllables",
      "helpUsed",
      "pendingVerify",
      "blockedUntilPlayback"
    ],
    "constants": [],
    "render": "renderPalette();renderSlots();renderTarget();refreshUI();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "dockItems",
      "currentSelected",
      "currentSource",
      "undoStack",
      "placedInStation",
      "lastAction",
      "heardItem",
      "completionShown"
    ],
    "constants": [],
    "render": "render();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "domainState",
      "pathHistory"
    ],
    "constants": [
      "domainState"
    ],
    "render": "updateCoverageUI();renderAllPaths();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": true,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||domainState.activePointerId!==null&&domainState.activePointerId!==undefined",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "itemLocation",
      "selectedItemKey",
      "history",
      "completedShown",
      "helpedThisRound",
      "started"
    ],
    "constants": [
      "itemLocation"
    ],
    "render": "render();renderGate({busy:false,speaking:false,error:false,canRetry:false,pendingCue:null});",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();cancelDrag();failed=null;active=null;",
    "quiet": [
      "requestCue"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(active!==null&&typeof active==='object')",
    "tail": "})();\n",
    "begin": ""
  },
  {
    "fields": [
      "slotsStatus",
      "handChars",
      "selectedChar",
      "history",
      "helpUsed",
      "helpPlacedChar",
      "completedShown",
      "started"
    ],
    "constants": [],
    "render": "render();renderGate({busy:false,speaking:false,error:false,canRetry:false,pendingCue:null});",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();cancelDrag();failed=null;active=null;",
    "quiet": [
      "requestCue"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(active!==null&&typeof active==='object')",
    "tail": "})();\n",
    "begin": ""
  },
  {
    "fields": [
      "route",
      "selectedCardId",
      "actionHistory",
      "helpUsed",
      "completionAnnounced",
      "audioReady"
    ],
    "constants": [],
    "render": "render();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();failed=null;",
    "quiet": [
      "requestCue"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "busy",
    "tail": "})();\n",
    "begin": ""
  },
  {
    "fields": [
      "state"
    ],
    "constants": [
      "state"
    ],
    "render": "renderUI();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [
      "request",
      "begin"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "domainState",
      "state"
    ],
    "constants": [
      "domainState",
      "state"
    ],
    "render": "renderUI();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();\n    ",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "state"
    ],
    "constants": [
      "state"
    ],
    "render": "renderVisuals();renderUI();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "state"
    ],
    "constants": [
      "state"
    ],
    "render": "updateControls();renderBoard();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();\n  ",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "state"
    ],
    "constants": [
      "state"
    ],
    "render": "render();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();releaseDrag();",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateSnapshot&&(gateSnapshot.busy||gateSnapshot.speaking||gateSnapshot.error))||(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "state"
    ],
    "constants": [
      "state"
    ],
    "render": "render();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateSnapshot&&(gateSnapshot.busy||gateSnapshot.speaking||gateSnapshot.error))||(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "state"
    ],
    "constants": [
      "state"
    ],
    "render": "render();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();releaseDrag();",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();\n  ",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "state"
    ],
    "constants": [
      "state"
    ],
    "render": "render();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "state"
    ],
    "constants": [
      "state"
    ],
    "render": "render();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "})();\n    ",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "started",
      "admitted",
      "phase",
      "current",
      "accepted",
      "done",
      "selected",
      "placed",
      "demoVisible",
      "reviewChoice"
    ],
    "constants": [],
    "render": "renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();cancelDrag();awaiting=null;",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "started",
      "current",
      "accepted",
      "acceptedInk",
      "admitted",
      "done",
      "phase"
    ],
    "constants": [],
    "render": "draw();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));pointMode.render();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();stopDemo();awaiting=null;",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": true,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "current",
      "accepted",
      "pageDone",
      "introCompleted",
      "admitted",
      "initialGuidanceRequested",
      "submission"
    ],
    "constants": [],
    "render": "updatePaths();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));pointMode.render();",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();awaiting=null;",
    "quiet": [
      "send",
      "begin"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": true,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "rounds",
      "current",
      "boards",
      "accepted",
      "started",
      "admitted",
      "done",
      "phase"
    ],
    "constants": [
      "rounds"
    ],
    "render": "paint();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();cancelDrag();awaiting=null;",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "current",
      "boards",
      "selected",
      "accepted",
      "visited",
      "started",
      "admitted",
      "done",
      "phase"
    ],
    "constants": [],
    "render": "paint();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();cancelDrag();awaiting=null;",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n    ",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "current",
      "boards",
      "accepted",
      "started",
      "admitted",
      "solved",
      "phase",
      "reviewIndex"
    ],
    "constants": [],
    "render": "paint();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();cancelDrag();awaiting=null;",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n    ",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "board",
      "selected",
      "started",
      "admitted",
      "solved",
      "accepted",
      "phase",
      "focus",
      "reviewChar",
      "version"
    ],
    "constants": [],
    "render": "paint();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();cancelDrag();awaiting=null;",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n  ",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "slots",
      "history",
      "selectedChoice",
      "reviewChoice",
      "admitted",
      "started",
      "readyAnnounced",
      "retained",
      "retainedWorks"
    ],
    "constants": [],
    "render": "render();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(active!==null&&typeof active==='object')",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "boards",
      "completedRounds",
      "currentTarget",
      "phase",
      "pageCompleted",
      "admitted",
      "selectedPart",
      "initialGuidanceRequested"
    ],
    "constants": [
      "boards",
      "completedRounds"
    ],
    "render": "renderSelection();renderBoard();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [
      "send"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))",
    "tail": "})();\n  ",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "currentGroupIndex",
      "boards",
      "groupCompleted",
      "pageDone",
      "admitted",
      "selectedPoolCard",
      "initialGuidanceRequested"
    ],
    "constants": [],
    "render": "renderSlots();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();awaiting=null;",
    "quiet": [
      "send"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n  ",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "currentTarget",
      "currentStrokeIndex",
      "acceptedStrokes",
      "pendingCommit",
      "initialGuidanceRequested",
      "pageCompleted",
      "introCompleted",
      "practice",
      "canTrace",
      "admitted",
      "currentInk"
    ],
    "constants": [
      "acceptedStrokes"
    ],
    "render": "renderGrid();renderReference();renderAccepted();updateStrokeProgress();updateImage();updateTargetButtons();updateControls();renderTarget();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();awaiting=null;",
    "quiet": [
      "send",
      "startSequence"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n  ",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "currentStrokeIndex",
      "acceptedStrokes",
      "pageDone",
      "introCompleted",
      "admitted",
      "canTrace",
      "initialGuidanceRequested",
      "currentInkPoints",
      "pendingStrokeSubmit"
    ],
    "constants": [
      "acceptedStrokes"
    ],
    "render": "updateStrokeVisibility();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();awaiting=null;",
    "quiet": [
      "requestCue",
      "playInitialSequence"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n  ",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "currentRoundIndex",
      "boards",
      "completedRounds",
      "guidedRounds",
      "selectedComponent",
      "helpParts",
      "admitted",
      "pageDone",
      "initialGuidanceRequested",
      "checkInProgress",
      "currentDemoSyllable"
    ],
    "constants": [
      "boards",
      "completedRounds",
      "guidedRounds"
    ],
    "render": "renderRoundIndicator();renderSlots();updateSlotVisuals();renderTray();renderBoard();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();awaiting=null;",
    "quiet": [
      "send"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "currentRoundIndex",
      "slots",
      "acceptedRounds",
      "guidedRounds",
      "admitted",
      "selectedCardToken",
      "helpDemoActive",
      "feedbackState",
      "feedbackText",
      "started",
      "completed",
      "phase"
    ],
    "constants": [
      "acceptedRounds",
      "guidedRounds"
    ],
    "render": "updateStatus();updateControls();renderRoundTabs();renderSlots();renderCards();renderHelpDemo();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();clearDrag();awaiting=null;",
    "quiet": [
      "send"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "boards",
      "currentRoundIndex",
      "admitted",
      "startedOnce",
      "completed",
      "acceptedRounds",
      "selectedComponent",
      "helpDemoSlots",
      "pendingFeedback"
    ],
    "constants": [
      "boards",
      "acceptedRounds"
    ],
    "render": "updateControlsEnabled();updateSelectedVisual();renderSlotContents();renderSlots();renderTray();renderRoundSelector();renderAll();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();clearDrag();awaiting=null;",
    "quiet": [
      "requestCue"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "currentRoundIndex",
      "boards",
      "completedRounds",
      "guidedRounds",
      "visitedRounds",
      "selectedComponent",
      "helpParts",
      "admitted",
      "pageDone",
      "initialGuidanceRequested",
      "checkInProgress",
      "currentDemoSyllable"
    ],
    "constants": [
      "boards",
      "completedRounds",
      "guidedRounds",
      "visitedRounds"
    ],
    "render": "renderRoundIndicator();renderSlots();updateSlotVisuals();renderTray();renderBoard();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();awaiting=null;",
    "quiet": [
      "send"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "currentRoundIndex",
      "admitted",
      "initialGuidanceRequested",
      "donePlayed",
      "checkInProgress",
      "boards",
      "acceptedRounds",
      "visitedRounds",
      "guidedRounds",
      "histories",
      "selectedSourceId",
      "helpParts",
      "currentDemoRound"
    ],
    "constants": [
      "boards",
      "acceptedRounds",
      "visitedRounds",
      "guidedRounds",
      "histories"
    ],
    "render": "updateControls();renderSourceCards();renderSlots();updateSlotVisuals();renderRoundSelector();renderBoard();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();clearDrag();awaiting=null;",
    "quiet": [
      "send"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "currentRoundIndex",
      "currentRoundToken",
      "reviewToken",
      "admitted",
      "selectedToken",
      "feedback",
      "acceptedRounds",
      "guidedRounds",
      "doneState",
      "started",
      "initialGuidanceRequested",
      "visibleDemo"
    ],
    "constants": [
      "acceptedRounds",
      "guidedRounds"
    ],
    "render": "updateProgressDots();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();awaiting=null;",
    "quiet": [
      "send"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "currentTarget",
      "reviewTarget",
      "selectedWord",
      "placements",
      "acceptedRounds",
      "guidedRounds",
      "admitted",
      "started",
      "initialGuidanceRequested",
      "pageDone",
      "focusTarget",
      "helpActive"
    ],
    "constants": [
      "acceptedRounds",
      "guidedRounds"
    ],
    "render": "renderPlacements();renderFocus();renderControls();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();awaiting=null;",
    "quiet": [
      "send"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n\n  ",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "currentTarget",
      "selectedTarget",
      "completedTargets",
      "guidedTargets",
      "pageDone",
      "started",
      "autoStartFired",
      "admitted",
      "helpTarget",
      "reviewTarget"
    ],
    "constants": [],
    "render": "render();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();awaiting=null;",
    "quiet": [
      "send"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n    ",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "slots",
      "editHistory",
      "savedArrangements",
      "workVersion",
      "savedVersion",
      "selectedSourceId",
      "started",
      "initialGuidanceRequested",
      "admitted",
      "pageDone",
      "currentFocusActivity",
      "lastActivity",
      "helpVisible"
    ],
    "constants": [],
    "render": "renderControls();renderFocus();renderSelection();renderWorkspace();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();awaiting=null;",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "currentChoice",
      "responsePeer",
      "speakingPeer",
      "started",
      "startCompleted",
      "admitted",
      "donePlayed",
      "autoStartFired",
      "observedChoices",
      "history"
    ],
    "constants": [
      "observedChoices",
      "history"
    ],
    "render": "renderPeers();render();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();awaiting=null;",
    "quiet": [
      "send"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "introduced",
      "demoed",
      "admitted",
      "solved",
      "guided",
      "phase",
      "accepted"
    ],
    "constants": [],
    "render": "renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [
      "say",
      "begin"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())",
    "tail": "",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "started",
      "completed",
      "phase",
      "admitted",
      "round",
      "displayRound",
      "focusId",
      "feedbackId",
      "reviewIndex",
      "guided",
      "selected",
      "bookAvailable",
      "choiceId",
      "lastMeaningful",
      "accepted",
      "guidedRounds",
      "contributions"
    ],
    "constants": [
      "accepted",
      "guidedRounds",
      "contributions"
    ],
    "render": "refresh();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();cancelDrag();awaiting=null;active=null;",
    "quiet": [
      "send",
      "start"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(awaiting&&!awaiting.used)||(active!==null&&typeof active==='object')",
    "tail": "",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "round",
      "displayRound",
      "started",
      "completed",
      "admitted",
      "phase",
      "selected",
      "reviewTarget",
      "placed",
      "demoSlot",
      "assembly",
      "assemblyHistory",
      "assemblyGuided",
      "assemblyAttempts",
      "assemblyRound"
    ],
    "constants": [
      "assembly",
      "assemblyHistory"
    ],
    "render": "drawSlots();drawSlots();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();releaseDrag();",
    "quiet": [
      "speak",
      "begin"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))",
    "tail": "})();",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "state"
    ],
    "constants": [],
    "render": "render();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();clearDrag();",
    "quiet": [
      "speak"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())||(gateState&&(gateState.busy||gateState.speaking||gateState.error))||(state&&typeof state==='object'&&((state.active!==null&&typeof state.active==='object')||state.busy||(state.awaiting&&!state.awaiting.used)||state.operation||state.pointer||state.drag))",
    "tail": "",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "started",
      "compareOpen",
      "tried",
      "done",
      "retryHintGiven"
    ],
    "constants": [],
    "render": "renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "started",
      "tryOpen",
      "tried",
      "done",
      "retryHintGiven"
    ],
    "constants": [],
    "render": "renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "rounds",
      "currentRound",
      "started",
      "done",
      "dragEnabled"
    ],
    "constants": [],
    "render": "renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [],
    "transientState": [],
    "roundCards": true,
    "setup": "document.querySelectorAll('.mouth-card,.card').forEach((node,index)=>{if(!node.id)node.id='mira-checkpoint-card-'+index;});",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "started",
      "step",
      "reviewOpen",
      "done",
      "traceEnabled"
    ],
    "constants": [],
    "render": "renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [],
    "transientState": [],
    "roundCards": false,
    "setup": "document.querySelectorAll('.route,.tp').forEach((node,index)=>{if(!node.id)node.id='mira-checkpoint-route-'+index;});",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "started",
      "step",
      "reviewOpen",
      "done",
      "retryHintGiven"
    ],
    "constants": [],
    "render": "renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "started",
      "done",
      "awaitingAnswer",
      "currentStep",
      "revealing"
    ],
    "constants": [],
    "render": "renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "rounds",
      "currentRound",
      "started",
      "done",
      "dragEnabled",
      "retryHintGiven"
    ],
    "constants": [],
    "render": "renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();",
    "quiet": [],
    "transientState": [],
    "roundCards": true,
    "setup": "document.querySelectorAll('.mouth-card,.card').forEach((node,index)=>{if(!node.id)node.id='mira-checkpoint-card-'+index;});",
    "sharedPathHistory": false,
    "archive": false,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "started",
      "done",
      "strokeIndex",
      "canDraw",
      "accepted"
    ],
    "constants": [],
    "render": "refresh();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();cancelCurrentStroke();stopDemo();",
    "quiet": [
      "requestCue",
      "startLesson"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  },
  {
    "fields": [
      "refSrcs",
      "started",
      "done",
      "strokeIndex",
      "canDraw",
      "accepted"
    ],
    "constants": [
      "refSrcs"
    ],
    "render": "refresh();renderGate((typeof narrationGate.snapshot==='function'?narrationGate.snapshot():{busy:false,speaking:false,error:false,canRetry:false,pendingCue:null}));",
    "stop": "if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();if(typeof narrationGate.cancel==='function')narrationGate.cancel(false);else if(typeof narrationGate.cancelPending==='function')narrationGate.cancelPending();cancelCurrentStroke();stopDemo();",
    "quiet": [
      "requestCue",
      "startLesson"
    ],
    "transientState": [],
    "roundCards": false,
    "setup": "",
    "sharedPathHistory": false,
    "archive": true,
    "pointInput": false,
    "busy": "(typeof narrationGate.snapshot==='function'&&(narrationGate.snapshot().busy||narrationGate.snapshot().error))||(typeof narrationGate.isBusy==='function'&&narrationGate.isBusy())",
    "tail": "})();\n",
    "begin": "if(typeof narrationGate.snapshot==='function'&&narrationGate.snapshot().error&&typeof narrationGate.retry==='function')narrationGate.retry();"
  }
];
const REVIEWED_PINYIN_PROGRAMS: Record<string, number> = {
  "10138:2afd94d0:f12368ba": 0,
  "16480:598cfdab:13116bb5": 1,
  "18138:e06b367f:2d8aca35": 2,
  "14570:926a504d:702f2549": 3,
  "16223:5fe03c31:d724cfcf": 4,
  "15869:ac95fda6:71b32c30": 5,
  "13327:82c35ff7:e6adb1ad": 6,
  "13559:723878fb:8479158d": 3,
  "11713:7356fe5d:10620177": 7,
  "6513:ff0458d2:ac60e078": 8,
  "14187:c6762ec8:1bb714a6": 9,
  "14469:94e15b78:a7a8121a": 9,
  "8027:3c0600e5:80048a03": 10,
  "8027:8a1c1927:be687c1f": 10,
  "8027:13bf161f:8cf84e5d": 10,
  "8027:82d86df1:5c061f59": 10,
  "18489:46786766:80bf672c": 11,
  "18207:4b6e3df6:99a8c260": 11,
  "8632:9251d163:8693e185": 12,
  "8632:6de63276:3745ac10": 12,
  "8632:a1d5f6de:37142e82": 12,
  "10416:32ce60c6:77e9e82e": 13,
  "8724:511bf040:8494594c": 14,
  "22547:1ca775c3:ffba2ebf": 15,
  "26063:4ccdfc00:cd0680f0": 15,
  "14513:d3b2dadb:daec7289": 16,
  "10590:bec40216:609def00": 16,
  "11022:2c7f2d9c:2e6ff3d0": 16,
  "16395:bec055bb:9be4cf0b": 4,
  "9973:336c2819:93678edf": 17,
  "6128:a63dcb30:d65952ac": 18,
  "6128:bf68764c:6b9fb212": 18,
  "6128:e7297fdc:b1c43810": 18,
  "23653:21ff52db:8947bfa1": 19,
  "23671:284fe7a0:fd30814e": 19,
  "23773:bd0ad82b:5b316b69": 19,
  "18452:dda287ee:9b89ab3a": 20,
  "22148:d72f0b9d:89bc6bb": 15,
  "21637:227ca748:260b0918": 15,
  "21692:7efe50be:b8b4131c": 15,
  "22336:bf4c8512:608df5b4": 21,
  "21586:565568ac:c0af221e": 21,
  "21918:da678a67:8bcff5f3": 21,
  "19452:7ba2be03:18113675": 21,
  "21532:747a6991:e5fe8dbb": 21,
  "21266:844e9cad:4ef61f69": 21,
  "23669:4ad4fed0:71e762c": 21,
  "20862:83f127d8:d7e6baea": 21,
  "24078:d779b578:a3bcdf14": 22,
  "24078:17486c6c:9941c922": 22,
  "24078:40c10851:b2d728eb": 22,
  "9027:2d52c20e:c77a965c": 23,
  "11116:576952cd:403ad135": 24,
  "10269:96ece52a:b646614e": 24,
  "10141:5eba4b7a:46f45be6": 25,
  "10593:6c425dcb:f06e777f": 26,
  "21628:5eeabe1e:e78161b8": 27,
  "10676:7d98edb0:ea19a0ac": 28,
  "3305:44317a1c:d62e58da": 29,
  "9653:eef3cb29:bcde31d9": 30,
  "12036:bb4575f4:ed24877a": 31,
  "12266:97aae3f:5593c30f": 31,
  "12055:39a82499:cfb2755f": 31,
  "12999:92a56ff4:cbf679d2": 32,
  "9547:c91658a8:62200e98": 33,
  "12188:a4264698:e159f936": 34,
  "10401:17b93f11:8594d471": 35,
  "16994:3d433713:9110c07b": 36,
  "15399:76bb7f22:b65d0fcc": 37,
  "16246:7d06f558:dbca1648": 38,
  "15860:a50fce54:d2e1aac": 39,
  "15414:5a657d82:deedd146": 40,
  "24714:f71c5d50:f6b48f4a": 41,
  "10548:d2ac7ef1:afe47209": 42,
  "10350:a250889:75a3de99": 43,
  "11678:957f3d3a:232f69ea": 44,
  "11093:fafda746:547d8a4e": 45,
  "15332:463c300f:4149f43f": 46,
  "28743:e990ce8f:f08483f9": 47,
  "25909:213ebe30:a83bee3c": 47,
  "19684:ccf982e2:18bcec04": 48,
  "17730:82447adf:5228726f": 49,
  "16107:bb3382d9:612a2445": 49,
  "11565:33eb6e9f:3f6a535b": 50,
  "15465:b31d5622:ff3c6ea2": 51,
  "13692:126e113:edf27713": 52,
  "9126:d2a67375:1f2144f5": 53,
  "11440:8222c5d4:a21614d8": 54,
  "28836:b01ae6e9:1119450f": 55,
  "28412:8307f49e:37a0a77c": 56,
  "13752:96b75bfb:4b8949e7": 57,
  "11590:f4136c8c:5a8890b4": 54,
  "12543:4ad08b8d:9cd1cf27": 58,
  "14749:b56e8940:c71283e0": 59,
  "14536:c471b3c7:dad4ff6d": 60,
  "10702:390f4658:e6544aa0": 61,
  "15564:44b416f8:bbc4ae54": 62,
  "15983:fc090b05:7ba777f5": 63,
  "42475:2c69c671:7421e165": 64,
  "24631:b430dcb1:a6a8c409": 65,
  "30730:e107bba0:18baa0e0": 66,
  "25009:5c43f408:f0e07d68": 67,
  "25293:a0196126:455b5c2a": 68,
  "33910:5d159346:a1da2dcc": 69,
  "38243:ce2a7c00:7a271f68": 70,
  "22587:4033addd:78719d53": 71,
  "20185:452a1c2e:7f0a2030": 72,
  "14630:acb36c9d:76f9cc51": 73,
  "16412:75fae1b3:e5632db3": 74,
  "13029:a760da15:a0edbcdb": 75,
  "6878:72dee557:36f6fee1": 76,
  "6878:2ec2773f:41225971": 76,
  "6878:36339a8c:7f11b196": 76,
  "20681:86a2592f:8e4fffed": 19,
  "20912:21af106b:8fb9bc3f": 19,
  "20987:9f1cd91:8ae6e271": 19,
  "18961:f87893e0:b3b69b62": 77,
  "17201:3e9dc93:745914df": 78,
  "18509:c3b0636d:3f70c481": 11,
  "33895:5da8cdd0:1010605e": 79,
  "33898:dad6a5dd:daf67d75": 79,
  "33895:1c52f521:225c6019": 79,
  "33876:1b168ed1:f1af2b33": 79,
  "33867:dd2fed40:997ab67c": 79,
  "33907:2c1bd4ad:18e38d9b": 79,
  "18195:284ba820:64e4d3ac": 11,
  "4273:464db719:3843f3ef": 80,
  "3946:6940e5b8:a08e322a": 81,
  "4156:a45d76fc:d61c37a2": 81,
  "6168:1a0c5f3d:e0d85a99": 82,
  "19904:31c96544:3710acda": 83,
  "4124:3b7c45ca:714ab61e": 84,
  "20086:4469808a:823e66da": 83,
  "4376:309a2349:2b144c05": 84,
  "4282:ca6e08a4:cdb19276": 85,
  "6181:995fb13:b23e913b": 86,
  "17711:f82c5690:7ad64934": 87,
  "15436:b33ffe8a:f2037124": 88,
  "15351:dff5f6c8:bda811c0": 88,
  "14175:ad0a918e:1537bd9a": 9,
  "16208:c9389d4f:d75525cd": 4
};

function contract(profile: PinyinProfile, signature: string, media: string[]): string {
  const stateClockMembers = ['blockedUntil','suppressUntil'];
  const stateMembers = ['awaiting','operation','pointer','drag','touches','ghostFrame',...stateClockMembers,...profile.transientState];
  const projected = profile.fields.filter(name => ['state','S','s'].includes(name));
  const read = `({${profile.fields.map(name => projected.includes(name)
    ? `${name}:Object.fromEntries(Object.entries(${name}).filter(([key])=>!${JSON.stringify(stateMembers)}.includes(key)))`
    : name === 'rounds' && profile.roundCards ? 'rounds:rounds.map(round=>({...round,placedCard:round.placedCard?.dataset?.key??null}))'
    : name === 'pathHistory' && profile.sharedPathHistory ? 'pathHistory:pathHistory.map(entry=>({regionId:entry.regionId,index:domainState[entry.regionId].paths.indexOf(entry.path)}))'
    : name).join(',')}${profile.pointInput ? ',pointInput:pointMode.checkpointRead()' : ''}})`;
  const write = profile.fields.map(name => projected.includes(name)
    ? `for(const key of Object.keys(${name}))if(!${JSON.stringify(stateMembers)}.includes(key))delete ${name}[key];Object.assign(${name},values.${name});`
    : name === 'rounds' && profile.roundCards ? `rounds=values.rounds.map(round=>({...round,placedCard:round.placedCard===null?null:Array.from(document.querySelectorAll('.mouth-card,.card')).find(card=>card.dataset.key===round.placedCard)||null}));`
    : name === 'pathHistory' && profile.sharedPathHistory ? 'pathHistory=values.pathHistory.map(entry=>({regionId:entry.regionId,path:domainState[entry.regionId].paths[entry.index]}));'
    : profile.constants.includes(name)
    ? `if(${name} instanceof Set){${name}.clear();for(const value of values.${name})${name}.add(value);}
      else if(${name} instanceof Map){${name}.clear();for(const pair of values.${name})${name}.set(pair[0],pair[1]);}
      else if(Array.isArray(${name})){${name}.splice(0,${name}.length,...values.${name});}
      else{for(const key of Object.keys(${name}))if(!${JSON.stringify(projected.includes(name) ? stateMembers : [])}.includes(key))delete ${name}[key];Object.assign(${name},values.${name});}`
    : `${name}=values.${name};`).join('\n');
  return `\n/* mira-activity-checkpoint-adapter:pinyin:v1 */
  (function(){
    ${CHECKPOINT_VALUE_CODEC}
    ${profile.archive ? ACTIVITY_CHECKPOINT_ARCHIVE_RUNTIME : ''}
    const encodeDomain=value=>checkpointEncode(${profile.archive ? '{checkpointArchive:checkpointArchiveEncode(value)}' : 'value'});
    const decodeDomain=value=>{const decoded=checkpointDecode(value);${profile.archive ? "if(!checkpointExact(decoded,['checkpointArchive']))throw Error('checkpoint_archive_identity');return checkpointArchiveDecode(decoded.checkpointArchive);" : 'return decoded;'}};
    ${profile.setup}
    const schemaVersion=${JSON.stringify('mira.activity-checkpoint.pinyin.' + signature + '.v1')};
    const readDomain=()=>${read};
    const writeDomain=values=>{${write}${profile.pointInput ? 'pointMode.checkpointWrite(values.pointInput);' : ''}};
    const renderDomain=()=>{${profile.render}};
    const stopTransient=()=>{${profile.stop}};
    const blocked=()=>!!(${profile.busy});
    const initial=readDomain();
    const kinds=Object.fromEntries(Object.entries(initial).map(([key,value])=>[key,
      value instanceof Set?'set':value instanceof Map?'map':Array.isArray(value)?'array':value===null?'nullable':typeof value]));
    const viewFlags=['hidden','visible','show','open','locked','is-visible','is-hidden','selected','correct','incorrect','wrong','placed','done','finished','current','active','success','focus','hint','help-target','filled','paired','completed','visited','heard','correct-card','wrong-card','correct-glow','wrong-shake','correct-highlight','wrong-flash','correct-locked'];
    const viewAttrs=['d','transform','opacity','visibility','data-state','data-tone','data-active'];
    const viewStyles=['display','opacity','visibility','left','top','transform'];
    const imageSources=new Set(${JSON.stringify(media)});
    let settled=null,restored=false,began=false,quietAfterRestore=false;
    ${profile.quiet.map((name, index) => `const checkpointQuietFunction${index}=${name};${name}=function(...args){if(quietAfterRestore)return false;return checkpointQuietFunction${index}(...args);};`).join('')}
    const originalNarrate=window.miraNarrate;
    if(typeof originalNarrate==='function')window.miraNarrate=function(...args){
      return quietAfterRestore?false:originalNarrate.apply(this,args);
    };
    for(const type of ['pointerdown','keydown'])document.addEventListener(type,event=>{
      if(event.isTrusted)quietAfterRestore=false;
    },true);
    window.addEventListener('${INTERACTIVE_AUDIO_EXPLICIT_PLAY_EVENT}',()=>{quietAfterRestore=false;});
    function captureView(){
      const nodes=[],all=Array.from(document.querySelectorAll('[id]')),counts=new Map();
      for(const node of all)counts.set(node.id,(counts.get(node.id)||0)+1);
      for(const node of all){
        if(counts.get(node.id)!==1)continue;
        if(['SCRIPT','STYLE','META','LINK'].includes(node.tagName)||nodes.length>=400)continue;
        const text=node.childElementCount===0&&!['INPUT','TEXTAREA','CANVAS','IMG','VIDEO','AUDIO','PATH'].includes(node.tagName)
          ?(node.textContent||'').slice(0,500):null;
        nodes.push({id:node.id,hidden:!!node.hidden,flags:viewFlags.filter(flag=>node.classList.contains(flag)),text,disabled:typeof node.disabled==='boolean'?node.disabled:null,pressed:node.getAttribute('aria-pressed'),ariaDisabled:node.getAttribute('aria-disabled'),pointerEvents:node.style.pointerEvents,
          attrs:Object.fromEntries(viewAttrs.map(key=>[key,node.getAttribute(key)]).filter(([,value])=>value!==null&&value.length<=12000)),
          style:Object.fromEntries(viewStyles.map(key=>[key,node.style[key]]).filter(([,value])=>value)),
          images:(node.tagName==='IMG'?[node]:Array.from(node.children).filter(child=>child.tagName==='IMG')).slice(0,8)
            .map((child,index)=>({index,src:child.getAttribute('src'),alt:child.getAttribute('alt')})).filter(item=>imageSources.has(item.src))});
      }
      return nodes;
    }
    function validView(nodes){
      return Array.isArray(nodes)&&nodes.length<=400&&new Set(nodes.map(node=>node?.id)).size===nodes.length
        &&nodes.every(node=>checkpointExact(node,['id','hidden','flags','text','disabled','pressed','ariaDisabled','pointerEvents','attrs','style','images'])&&typeof node.id==='string'&&node.id.length<=160
          &&typeof node.hidden==='boolean'&&Array.isArray(node.flags)&&node.flags.length<=viewFlags.length
          &&new Set(node.flags).size===node.flags.length&&node.flags.every(flag=>viewFlags.includes(flag))
          &&(node.text===null||typeof node.text==='string'&&node.text.length<=500)
          &&(node.disabled===null||typeof node.disabled==='boolean')
          &&[null,'true','false'].includes(node.pressed)&&[null,'true','false'].includes(node.ariaDisabled)
          &&checkpointPlain(node.attrs)&&Object.keys(node.attrs).every(key=>viewAttrs.includes(key)&&typeof node.attrs[key]==='string'&&node.attrs[key].length<=12000)
          &&checkpointPlain(node.style)&&Object.keys(node.style).every(key=>viewStyles.includes(key)&&typeof node.style[key]==='string'&&node.style[key].length<=200)
          &&Array.isArray(node.images)&&node.images.length<=8&&node.images.every(item=>checkpointExact(item,['index','src','alt'])&&Number.isInteger(item.index)&&item.index>=0&&item.index<8&&imageSources.has(item.src)&&(item.alt===null||typeof item.alt==='string'&&item.alt.length<=500))
          &&['','none','auto','all','visiblePainted','painted','visible','visibleFill','visibleStroke','fill','stroke','bounding-box','inherit','initial','unset'].includes(node.pointerEvents));
    }
    function applyView(nodes){
      for(const saved of nodes){
        const node=document.getElementById(saved.id);if(!node||['SCRIPT','STYLE','META','LINK'].includes(node.tagName))continue;
        node.hidden=saved.hidden;if(saved.disabled!==null&&typeof node.disabled==='boolean')node.disabled=saved.disabled;
        if(saved.pressed===null)node.removeAttribute('aria-pressed');else node.setAttribute('aria-pressed',saved.pressed);
        if(saved.ariaDisabled===null)node.removeAttribute('aria-disabled');else node.setAttribute('aria-disabled',saved.ariaDisabled);
        node.style.pointerEvents=saved.pointerEvents;
        for(const key of viewAttrs){if(Object.hasOwn(saved.attrs,key))node.setAttribute(key,saved.attrs[key]);else if(!(${profile.archive}&&key==='d'))node.removeAttribute(key);}
        for(const key of viewStyles)node.style[key]=saved.style[key]||'';
        const images=node.tagName==='IMG'?[node]:Array.from(node.children).filter(child=>child.tagName==='IMG');
        for(const item of saved.images){const child=images[item.index];if(!child)continue;child.setAttribute('src',item.src);if(item.alt===null)child.removeAttribute('alt');else child.setAttribute('alt',item.alt);}
        for(const flag of viewFlags)node.classList.toggle(flag,saved.flags.includes(flag));
        if(saved.text!==null&&node.childElementCount===0&&!['INPUT','TEXTAREA','CANVAS','IMG','VIDEO','AUDIO','PATH'].includes(node.tagName))node.textContent=saved.text;
      }
    }
    function validDomain(values){
      if(!checkpointExact(values,Object.keys(kinds)))return false;
      ${profile.pointInput ? "const p=values.pointInput;if(!checkpointExact(p,['kind','step','banks','records'])||!['guided','freehand'].includes(p.kind)||!Number.isInteger(p.step)||p.step<0||p.step>3||!checkpointExact(p.banks,['guided','freehand'])||!checkpointExact(p.records,['guided','freehand'])||!['guided','freehand'].every(key=>Array.isArray(p.records[key])&&p.records[key].length===2))return false;" : ''}
      for(const [name,kind]of Object.entries(kinds)){
        const value=values[name];
        if(kind==='set'&&!(value instanceof Set)||kind==='map'&&!(value instanceof Map)
          ||kind==='array'&&!Array.isArray(value)||kind==='boolean'&&typeof value!=='boolean'
          ||kind==='number'&&(!Number.isFinite(value)||Math.abs(value)>1000000)
          ||kind==='string'&&typeof value!=='string'
          ||kind==='object'&&!checkpointPlain(value))return false;
      }
      return true;
    }
    function collect(){return {schemaVersion,domain:encodeDomain(readDomain()),view:captureView()};}
    settled=collect();
    window.addEventListener('mira-narration-state',()=>queueMicrotask(()=>queueMicrotask(()=>{
      if(!blocked())settled=collect();
    })));
    window.miraActivityCheckpoint=Object.freeze({version:1,
      begin(){if(restored||began)return false;began=true;window.__miraPhonicsInitialTimers?.settle(false);${profile.begin}return true;},
      capture(){
        if(!settled||!blocked())settled=collect();
        return JSON.parse(JSON.stringify(settled));
      },
      restore(snapshot){
        let old=null;const previousQuiet=quietAfterRestore;
        try{
          if(!checkpointExact(snapshot,['schemaVersion','domain','view'])||snapshot.schemaVersion!==schemaVersion||!validView(snapshot.view)){return false;}
          const values=decodeDomain(snapshot.domain);if(!validDomain(values)){return false;}
          old=encodeDomain(readDomain());window.__miraPhonicsInitialTimers?.settle(true);stopTransient();
          ${projected.map(name => `for(const key of ${JSON.stringify(stateMembers)})if(Object.hasOwn(${name},key)){if(${JSON.stringify(stateClockMembers)}.includes(key))${name}[key]=0;else if(${name}[key] instanceof Set)${name}[key].clear();else if(Array.isArray(${name}[key]))${name}[key]=[];else if(typeof ${name}[key]==='number')${name}[key]++;else if(typeof ${name}[key]==='boolean')${name}[key]=false;else ${name}[key]=null;}`).join('')}
          writeDomain(values);
          quietAfterRestore=true;renderDomain();writeDomain(values);applyView(snapshot.view);restored=true;
          settled=JSON.parse(JSON.stringify(snapshot));return true;
        }catch(_){quietAfterRestore=previousQuiet;if(old){try{writeDomain(decodeDomain(old));renderDomain();}catch(__){}}return false;}
      }
    });
  })();\n`;
}

export function patchPinyinActivityCheckpointAdapters(html: string): string {
  if (html.includes('window.miraActivityCheckpoint')) return html;
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
    .filter(match => !/\b(?:src|type)\s*=/.test(match[1]) && !match[1].includes('mira-pre-recorded-audio'));
  const supported = scripts.flatMap(script => {
    const signature = programSignature(script[2]);
    const profile = PINYIN_PROFILES[REVIEWED_PINYIN_PROGRAMS[signature]];
    return profile ? [{ script, signature, profile }] : [];
  });
  if (supported.length !== 1) return html;
  const { script, signature, profile } = supported[0];
  const position = profile.tail ? script[2].lastIndexOf(profile.tail) : script[2].length;
  if (position < 0) return html;
  const media = [...new Set(html.match(/\/api\/classroom-media\/[^\s"'<>\\]+/g) ?? [])].filter(value => value.length <= 2048);
  let revised = script[2].slice(0, position) + contract(profile, signature, media) + script[2].slice(position);
  if (script[2].includes('function narrationGate(') && script[2].includes('needsRetry()')) {
    revised = revised.replace(/return \{\s*request,/, 'return {checkpointCancel(){pending=null;retryable=null;settled=null;},request,');
  }
  if (profile.pointInput) {
    // These two exact reviewed programs keep modality, partial guided steps,
    // independent banks and evidence in a closure. Restore them directly;
    // consume/complete/record handlers still run only on real authored input.
    const original = 'return {get kind(){return kind;},render,cancelPress,resetPartial,';
    if (!revised.includes(original)) return html;
    revised = revised.replace(original, `return {checkpointRead(){return {kind,step,banks,records};},checkpointWrite(value){cancelPress();token++;kind=value.kind;step=value.step;for(const key of ['freehand','guided']){banks[key]=value.banks[key];records[key]=value.records[key];}render();},get kind(){return kind;},render,cancelPress,resetPartial,`);
  }
  const strict = /^(\s*(['"])use strict\2\s*;)/.exec(revised);
  const preambleAt = strict?.[0].length ?? 0;
  revised = revised.slice(0, preambleAt) + INITIAL_TIMERS + revised.slice(preambleAt);
  return html.slice(0, script.index) + script[0].replace(script[2], () => revised) + html.slice(script.index! + script[0].length);
}
