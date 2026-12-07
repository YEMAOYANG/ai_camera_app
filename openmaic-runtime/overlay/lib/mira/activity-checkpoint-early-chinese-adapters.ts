import { PROFILE_CHECKPOINT_RUNTIME } from './activity-checkpoint-profile';
import { CHECKPOINT_VALUE_CODEC } from './activity-checkpoint-common-adapters';

type EarlyProfile = {
  family: number;
  rendererOwnsView?: boolean;
  archive?: boolean;
  tail: string; openingAnchor: string; openingOccurrence: number;
  read: string; write: string; render: string; cancel: string;
  after: string; stable: string; validate: string; setup?: string; edits?: [string, string, number][];
};

function signature(source: string): string {
  const text = source.replace(/(['"])(?:\/api\/classroom-media\/|data:(?:image|audio)\/|blob:)[^'"\r\n]*\1/g, '"MIRA_MEDIA"')
    .replace(/\r\n/g, '\n').trim();
  let a = 2166136261, b = 2246822507;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 16777619) >>> 0;
    b = Math.imul(b ^ text.charCodeAt(i), 3266489917) >>> 0;
  }
  return `${text.length}:${a.toString(16)}:${b.toString(16)}`;
}

const REVIEWED_EARLY_GATES: string[] = ["3384:20d36b7:593fff75","3390:d7de1b2e:67b05b0c","3465:a14c59dc:c2f92388"];

function patchEarlyPageGate(source: string): string | null {
  if (!REVIEWED_EARLY_GATES.includes(signature(source))) return null;
  const directive = source.indexOf("'use strict';");
  const opening = directive + "'use strict';".length;
  const anchor = 'window.miraPageNarrate=function(cue){';
  const closing = source.lastIndexOf('})();');
  if (directive < 0 || closing < 0 || source.split(anchor).length !== 2) return null;
  return source.slice(0, opening) + 'let checkpointQuiet=false;' + source.slice(opening, closing)
    .replace(anchor, anchor + 'if(checkpointQuiet)return false;') + String.raw`
    window.miraPageCheckpointGate=Object.freeze({
      capture:()=>({admitted:!locked&&!error,last}),stable:()=>expected===null,
      restore(value){epoch++;expected=null;seen=false;locked=!value.admitted;error=false;last=value.last;paint();},
      quiet(value){checkpointQuiet=value===true;}
    });
  ` + source.slice(closing);
}

const EARLY_PROFILES: EarlyProfile[] = [
  {
    "family": 0,
    "tail": "})();",
    "openingAnchor": "(()=>{",
    "openingOccurrence": 0,
    "read": "({currentCue:earlyPack(currentCue)})",
    "write": "currentCue=values.currentCue;",
    "render": "",
    "cancel": "cancelVoice();",
    "after": "unlockControls();",
    "stable": "expectedCue===null",
    "validate": "",
    "edits": [
      [
        "function request(id,picture,visual){",
        "function request(id,picture,visual){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 1,
    "tail": "})();",
    "openingAnchor": "(()=>{",
    "openingOccurrence": 0,
    "read": "({currentCue:earlyPack(currentCue)})",
    "write": "currentCue=values.currentCue;",
    "render": "",
    "cancel": "cancelVoice();",
    "after": "unlockControls();",
    "stable": "expectedCue===null",
    "validate": "",
    "edits": [
      [
        "function request(id,picture,visual){",
        "function request(id,picture,visual){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 2,
    "tail": "})();",
    "openingAnchor": "(()=>{",
    "openingOccurrence": 0,
    "read": "({currentCue:earlyPack(currentCue)})",
    "write": "currentCue=values.currentCue;",
    "render": "",
    "cancel": "cancelVoice();",
    "after": "unlockControls();",
    "stable": "expectedCue===null",
    "validate": "",
    "edits": [
      [
        "function request(id,picture,visual){",
        "function request(id,picture,visual){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 3,
    "tail": "})();",
    "openingAnchor": "(()=>{",
    "openingOccurrence": 0,
    "read": "({currentCue:earlyPack(currentCue),round:earlyPack(round),solved:earlyPack(solved)})",
    "write": "currentCue=values.currentCue;round=values.round;solved=values.solved;",
    "render": "render();",
    "cancel": "cancelVoice();",
    "after": "unlockControls();",
    "stable": "expectedCue===null",
    "validate": "if(!Number.isFinite(values.round)||Math.abs(values.round)>1e14)return false;if(typeof values.solved!=='boolean')return false;",
    "edits": [
      [
        "function request(id,picture,visual){",
        "function request(id,picture,visual){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 4,
    "tail": "})();",
    "openingAnchor": "(()=>{",
    "openingOccurrence": 0,
    "read": "({admitted:earlyPack(admitted),currentCue:earlyPack(currentCue),placed:earlyPack(placed),filled:earlyPack(filled),selected:earlyPack(selected),count:earlyPack(count),album:Array.from({length:2},(_,i)=>{const image=document.getElementById(\"slot-\"+i).querySelector(\"img\");return image?earlyPack(image.getAttribute(\"src\")||image.src):null;})})",
    "write": "admitted=values.admitted;currentCue=values.currentCue;placed=values.placed;filled=values.filled;selected=values.selected;count=values.count;earlyAlbumSlots=values.album;",
    "render": "",
    "cancel": "cancelVoice();",
    "after": "unlockControls();if(earlyAlbumSlots)earlyAlbumSlots.forEach((url,index)=>{const slot=document.getElementById(\"slot-\"+index);slot.replaceChildren();if(url){const image=document.createElement(\"img\");image.src=url;image.draggable=false;slot.appendChild(image);}else slot.innerHTML=placeholder;});",
    "stable": "expectedCue===null",
    "validate": "if(typeof values.admitted!=='boolean')return false;if(!Number.isFinite(values.count)||Math.abs(values.count)>1e14)return false;if(!Array.isArray(values.album)||values.album.length!==2||values.album.some(value=>value!==null&&typeof value!==\"string\"))return false;",
    "edits": [
      [
        "function request(id,picture,visual){",
        "function request(id,picture,visual){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 5,
    "tail": "})();",
    "openingAnchor": "(function(){",
    "openingOccurrence": 0,
    "read": "({observations:earlyObservedCues,lastObserved:earlyLastObserved})",
    "write": "earlyObservedCues=values.observations;earlyLastObserved=values.lastObserved;",
    "render": "",
    "cancel": "audio.cancel();",
    "after": "",
    "stable": "!audio.busy()",
    "validate": "if(!(values.observations instanceof Set)||[...values.observations].some(cue=>typeof cue!=='string'||cue.length>150)||values.lastObserved!==null&&typeof values.lastObserved!=='string')return false;",
    "edits": []
  },
  {
    "family": 6,
    "tail": "})();",
    "openingAnchor": "(function(){",
    "openingOccurrence": 0,
    "read": "({observations:earlyObservedCues,lastObserved:earlyLastObserved})",
    "write": "earlyObservedCues=values.observations;earlyLastObserved=values.lastObserved;",
    "render": "",
    "cancel": "audio.cancel();",
    "after": "",
    "stable": "!audio.busy()",
    "validate": "if(!(values.observations instanceof Set)||[...values.observations].some(cue=>typeof cue!=='string'||cue.length>150)||values.lastObserved!==null&&typeof values.lastObserved!=='string')return false;",
    "edits": []
  },
  {
    "family": 7,
    "tail": "})();",
    "openingAnchor": "(function(){",
    "openingOccurrence": 0,
    "read": "({state:earlyPack(state)})",
    "write": "state=values.state;",
    "render": "",
    "cancel": "audio.cancel();",
    "after": "",
    "stable": "!audio.busy()",
    "validate": "",
    "edits": [
      [
        "function request(id,nextState){",
        "function request(id,nextState){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 8,
    "tail": "})();",
    "openingAnchor": "(function(){",
    "openingOccurrence": 0,
    "read": "({filled:earlyPack(filled),placed:earlyPack(placed),placedSlots:earlyPack(placedSlots),count:earlyPack(count),audioReady:audio.canInteract()})",
    "write": "filled=values.filled;placed=values.placed;placedSlots=values.placedSlots;count=values.count;audio.checkpointRestoreAdmission(values.audioReady);",
    "render": "layout();",
    "cancel": "audio.cancel();cancelDrag();",
    "after": "",
    "stable": "!audio.busy()",
    "validate": "if(!Number.isFinite(values.count)||Math.abs(values.count)>1e14)return false;if(typeof values.audioReady!=='boolean')return false;",
    "edits": [
      [
        "canInteract:function(){return admitted&&!busy;}",
        "checkpointRestoreAdmission:function(value){admitted=value===true;},canInteract:function(){return admitted&&!busy;}",
        1
      ]
    ]
  },
  {
    "family": 8,
    "tail": "})();",
    "openingAnchor": "(function(){",
    "openingOccurrence": 0,
    "read": "({filled:earlyPack(filled),placed:earlyPack(placed),placedSlots:earlyPack(placedSlots),count:earlyPack(count)})",
    "write": "filled=values.filled;placed=values.placed;placedSlots=values.placedSlots;count=values.count;",
    "render": "layout();",
    "cancel": "audio.cancel();cancelDrag();",
    "after": "",
    "stable": "!audio.busy()",
    "validate": "if(!Number.isFinite(values.count)||Math.abs(values.count)>1e14)return false;",
    "edits": []
  },
  {
    "family": 9,
    "tail": "})();",
    "openingAnchor": "(function(){",
    "openingOccurrence": 0,
    "read": "({round:earlyPack(round),phase:earlyPack(phase),manualContinue:earlyPack(manualContinue)})",
    "write": "round=values.round;phase=values.phase;manualContinue=values.manualContinue;",
    "render": "if(phase!==\"done\")renderRound();",
    "cancel": "audio.cancel();cancelDrag();",
    "after": "",
    "stable": "!audio.busy()",
    "validate": "if(!Number.isFinite(values.round)||Math.abs(values.round)>1e14)return false;if(typeof values.manualContinue!=='boolean')return false;",
    "edits": [
      [
        "function playCue(id){",
        "function playCue(id){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 10,
    "tail": "})();",
    "openingAnchor": "(function(){",
    "openingOccurrence": 0,
    "read": "({state:earlyPack({\"placed\":state[\"placed\"],\"completed\":state[\"completed\"],\"active\":state[\"active\"],\"locked\":state[\"locked\"],\"retryChain\":state[\"retryChain\"]})})",
    "write": "Object.assign(state,values.state);",
    "render": "updateControls();",
    "cancel": "cancelVoice();releaseDrag();",
    "after": "updateControls();",
    "stable": "state.expected===null",
    "validate": "if(!checkpointExact(values.state,[\"placed\",\"completed\",\"active\",\"locked\",\"retryChain\"]))return false;",
    "edits": [
      [
        "function requestChain(chain){",
        "function requestChain(chain){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 11,
    "tail": "})();",
    "openingAnchor": "\n(()=>{",
    "openingOccurrence": 0,
    "read": "({slots:earlyPack(slots),edges:earlyPack(edges),history:earlyPack(history),selection:earlyPack(selection),started:earlyPack(started),admitted:earlyPack(admitted),result:earlyPack(result),attempts:earlyPack(attempts),assisted:earlyPack(assisted),playIndex:earlyPack(playIndex)})",
    "write": "slots=values.slots;edges=values.edges;history=values.history;selection=values.selection;started=values.started;admitted=values.admitted;result=values.result;attempts=values.attempts;assisted=values.assisted;playIndex=values.playIndex;error=false;busy=false;pending=null;",
    "render": "render();",
    "cancel": "suspend(false);",
    "after": "",
    "stable": "!pending&&!busy&&!error",
    "validate": "if(typeof values.started!=='boolean')return false;if(typeof values.admitted!=='boolean')return false;if(!Number.isFinite(values.attempts)||Math.abs(values.attempts)>1e14)return false;if(typeof values.assisted!=='boolean')return false;if(!Number.isFinite(values.playIndex)||Math.abs(values.playIndex)>1e14)return false;",
    "edits": [
      [
        "function narrate(cues,after){",
        "function narrate(cues,after){if(earlyWasRestored)return false;",
        1
      ]
    ],
    "rendererOwnsView": true,
    "archive": true
  },
  {
    "family": 12,
    "tail": "})();\n",
    "openingAnchor": "\n(function(){",
    "openingOccurrence": 0,
    "read": "({state:earlyPack({\"round\":state[\"round\"],\"completed\":state[\"completed\"],\"active\":state[\"active\"],\"locked\":state[\"locked\"],\"lastCue\":state[\"lastCue\"]})})",
    "write": "Object.assign(state,values.state);",
    "render": "sync();",
    "cancel": "invalidate();",
    "after": "sync();",
    "stable": "state.expected===null",
    "validate": "if(!checkpointExact(values.state,[\"round\",\"completed\",\"active\",\"locked\",\"lastCue\"]))return false;",
    "edits": [
      [
        "function requestNarration(cue){",
        "function requestNarration(cue){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 13,
    "tail": "})();\n",
    "openingAnchor": "\n(function(){",
    "openingOccurrence": 0,
    "read": "({state:earlyPack({\"readyToChoose\":state[\"readyToChoose\"],\"completed\":state[\"completed\"],\"active\":state[\"active\"],\"locked\":state[\"locked\"],\"lastCue\":state[\"lastCue\"]})})",
    "write": "Object.assign(state,values.state);",
    "render": "sync();",
    "cancel": "invalidate();",
    "after": "sync();",
    "stable": "state.expected===null",
    "validate": "if(!checkpointExact(values.state,[\"readyToChoose\",\"completed\",\"active\",\"locked\",\"lastCue\"]))return false;",
    "edits": [
      [
        "function requestNarration(cue){",
        "function requestNarration(cue){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 14,
    "tail": "})();\n",
    "openingAnchor": "\n(function(){",
    "openingOccurrence": 0,
    "read": "({state:earlyPack({\"placed\":state[\"placed\"],\"completed\":state[\"completed\"],\"active\":state[\"active\"],\"locked\":state[\"locked\"],\"lastCue\":state[\"lastCue\"]})})",
    "write": "Object.assign(state,values.state);",
    "render": "sync();",
    "cancel": "invalidate();releaseDrag();",
    "after": "sync();",
    "stable": "state.expected===null",
    "validate": "if(!checkpointExact(values.state,[\"placed\",\"completed\",\"active\",\"locked\",\"lastCue\"]))return false;",
    "edits": [
      [
        "function requestNarration(cue){",
        "function requestNarration(cue){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 15,
    "tail": "})();\n",
    "openingAnchor": "\n(function(){",
    "openingOccurrence": 0,
    "read": "({state:earlyPack({\"chosen\":state[\"chosen\"],\"completed\":state[\"completed\"],\"active\":state[\"active\"],\"locked\":state[\"locked\"],\"lastCue\":state[\"lastCue\"]})})",
    "write": "Object.assign(state,values.state);",
    "render": "sync();",
    "cancel": "invalidate();",
    "after": "sync();",
    "stable": "state.expected===null",
    "validate": "if(!checkpointExact(values.state,[\"chosen\",\"completed\",\"active\",\"locked\",\"lastCue\"]))return false;",
    "edits": [
      [
        "function requestNarration(cue){",
        "function requestNarration(cue){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 16,
    "tail": "})();\n",
    "openingAnchor": "\n(function(){",
    "openingOccurrence": 0,
    "read": "({state:earlyPack({\"round\":state[\"round\"],\"completed\":state[\"completed\"],\"active\":state[\"active\"],\"locked\":state[\"locked\"],\"lastCue\":state[\"lastCue\"]})})",
    "write": "Object.assign(state,values.state);",
    "render": "sync();",
    "cancel": "invalidate();",
    "after": "sync();",
    "stable": "state.expected===null",
    "validate": "if(!checkpointExact(values.state,[\"round\",\"completed\",\"active\",\"locked\",\"lastCue\"]))return false;",
    "edits": [
      [
        "function requestNarration(cue){",
        "function requestNarration(cue){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 17,
    "tail": "})();\n",
    "openingAnchor": "\n(function(){",
    "openingOccurrence": 0,
    "read": "({current:earlyPack(current)})",
    "write": "current=values.current;",
    "render": "",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "",
    "edits": [
      [
        "function narrate(id){",
        "function narrate(id){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 18,
    "tail": "})();\n",
    "openingAnchor": "\n(function(){",
    "openingOccurrence": 0,
    "read": "({char:earlyPack(char),step:earlyPack(step)})",
    "write": "char=values.char;step=values.step;",
    "render": "render();",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(!Number.isFinite(values.step)||Math.abs(values.step)>1e14)return false;",
    "edits": [
      [
        "function narrate(id){",
        "function narrate(id){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 19,
    "tail": "})();\n\n// Fit script exactly as required\n(function(){var r=document.getElementById('fit-root');if(!r)return;function fit(){r.style.transform='none';var s=Math.min(1,window.innerHeight/r.scrollHeight,window.innerWidth/r.scrollWidth);r.style.transformOrigin='top center';r.style.transform='scale('+s+')';}window.addEventListener('load',fit);window.addEventListener('resize',fit);new ResizeObserver(fit).observe(r);fit();})();\n",
    "openingAnchor": "\n(function(){",
    "openingOccurrence": 0,
    "read": "({round:earlyPack(round),currentCue:earlyPack(currentCue),gameActive:earlyPack(gameActive),roundCompleted:earlyPack(roundCompleted),correctCount:earlyPack(correctCount)})",
    "write": "round=values.round;currentCue=values.currentCue;gameActive=values.gameActive;roundCompleted=values.roundCompleted;correctCount=values.correctCount;",
    "render": "updateRoundDisplay();",
    "cancel": "",
    "after": "",
    "stable": "!roundLocked",
    "validate": "if(!Number.isFinite(values.round)||Math.abs(values.round)>1e14)return false;if(typeof values.gameActive!=='boolean')return false;if(typeof values.roundCompleted!=='boolean')return false;if(!Number.isFinite(values.correctCount)||Math.abs(values.correctCount)>1e14)return false;",
    "edits": [
      [
        "function narrate(id) {",
        "function narrate(id) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 20,
    "tail": "})();\n    ",
    "openingAnchor": "\n        (function() {",
    "openingOccurrence": 0,
    "read": "({cards:earlyPack(cards),placedCount:earlyPack(placedCount),currentCueId:earlyPack(currentCueId),gameStarted:earlyPack(gameStarted)})",
    "write": "cards=values.cards;placedCount=values.placedCount;currentCueId=values.currentCueId;gameStarted=values.gameStarted;",
    "render": "updateScore();",
    "cancel": "",
    "after": "placedHand.replaceChildren();placedFoot.replaceChildren();for(const card of cards){if(card.classList.contains('correct-placed')||!card.isConnected){const mini=document.createElement('div');mini.className='mini-card';const image=document.createElement('img');image.src=CARD_IMAGES[card.dataset.item];image.draggable=false;mini.appendChild(image);(card.dataset.category==='hand'?placedHand:placedFoot).appendChild(mini);}}updateScore();",
    "stable": "true",
    "validate": "if(!Number.isFinite(values.placedCount)||Math.abs(values.placedCount)>1e14)return false;if(typeof values.gameStarted!=='boolean')return false;if(!Array.isArray(values.cards)||values.cards.length!==6||new Set(values.cards).size!==6||!values.cards.every(card=>card instanceof HTMLElement)||!Number.isInteger(values.placedCount)||values.placedCount<0||values.placedCount>6||!['start','ask-hand','ask-foot','right-hand','right-foot','wrong'].includes(values.currentCueId))return false;const cardRefs=packet.domain.cards.map(card=>packet.references.find(ref=>ref.id===card.earlyRef));if(cardRefs.some(ref=>!ref||!Object.hasOwn(CARD_IMAGES,ref.attrs['data-item'])||ref.attrs['data-category']!==(HAND_ITEMS.includes(ref.attrs['data-item'])?'hand':'foot'))||new Set(cardRefs.map(ref=>ref.attrs['data-item'])).size!==6||cardRefs.filter(ref=>ref.parent===null).length!==values.placedCount)return false;",
    "edits": [
      [
        "function narrateCue(cueId) {",
        "function narrateCue(cueId) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 21,
    "tail": "})();\n",
    "openingAnchor": "\n(function() {",
    "openingOccurrence": 0,
    "read": "({currentRound:earlyPack(currentRound),score:earlyPack(score),gameActive:earlyPack(gameActive),roundAnswered:earlyPack(roundAnswered),currentCueId:earlyPack(currentCueId)})",
    "write": "currentRound=values.currentRound;score=values.score;gameActive=values.gameActive;roundAnswered=values.roundAnswered;currentCueId=values.currentCueId;",
    "render": "renderCards();updateUI();",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(!Number.isFinite(values.currentRound)||Math.abs(values.currentRound)>1e14)return false;if(!Number.isFinite(values.score)||Math.abs(values.score)>1e14)return false;if(typeof values.gameActive!=='boolean')return false;if(typeof values.roundAnswered!=='boolean')return false;",
    "edits": [
      [
        "function narrate(cueId) {",
        "function narrate(cueId) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 22,
    "tail": "})();\n",
    "openingAnchor": "\n(function(){",
    "openingOccurrence": 0,
    "read": "({standDone:earlyPack(standDone),sitDone:earlyPack(sitDone),phase:earlyPack(phase),round2:earlyPack(round2),choiceOrder:Array.from(document.querySelectorAll('#cards2 [data-kind]'),node=>node.dataset.kind)})",
    "write": "standDone=values.standDone;sitDone=values.sitDone;phase=values.phase;round2=values.round2;earlyChoiceOrder=values.choiceOrder;",
    "render": "if(phase===2&&round2<=2){const box=document.getElementById('cards2');box.replaceChildren();const correct=round2===1?'standStraight':'sitStraight';for(const kind of earlyChoiceOrder||[]){const b=document.createElement('button');b.className='qc';b.dataset.kind=kind;const image=document.createElement('img');image.src=SRC[kind];image.alt='姿势图';image.draggable=false;b.appendChild(image);b.onclick=()=>onPick(b,kind,correct);box.appendChild(b);}}",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(typeof values.standDone!=='boolean')return false;if(typeof values.sitDone!=='boolean')return false;if(!Number.isFinite(values.phase)||Math.abs(values.phase)>1e14)return false;if(!Number.isFinite(values.round2)||Math.abs(values.round2)>1e14)return false;if(!Array.isArray(values.choiceOrder)||values.choiceOrder.some(value=>!Object.hasOwn(SRC,value)))return false;",
    "edits": [
      [
        "function narrate(id){",
        "function narrate(id){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 23,
    "tail": "})();\n",
    "openingAnchor": "\n(function(){",
    "openingOccurrence": 0,
    "read": "({round:earlyPack(round),score:earlyPack(score),answered:earlyPack(answered)})",
    "write": "round=values.round;score=values.score;answered=values.answered;",
    "render": "setDots();",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(!Number.isFinite(values.round)||Math.abs(values.round)>1e14)return false;if(!Number.isFinite(values.score)||Math.abs(values.score)>1e14)return false;if(typeof values.answered!=='boolean')return false;",
    "edits": [
      [
        "function narrate(id){",
        "function narrate(id){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 24,
    "tail": "})();\n",
    "openingAnchor": "\n(()=>{",
    "openingOccurrence": 0,
    "read": "({index:earlyPack(index),counts:earlyPack(counts),started:earlyPack(started),admitted:earlyPack(admitted),attempts:earlyPack(attempts),helpUsed:earlyPack(helpUsed)})",
    "write": "index=values.index;counts=values.counts;started=values.started;admitted=values.admitted;attempts=values.attempts;helpUsed=values.helpUsed;error=false;busy=false;pending=null;",
    "render": "paint();",
    "cancel": "cancel(false);stopDemo();",
    "after": "",
    "stable": "!pending&&!busy&&!error&&!pointer",
    "validate": "if(!Number.isFinite(values.index)||Math.abs(values.index)>1e14)return false;if(typeof values.started!=='boolean')return false;if(typeof values.admitted!=='boolean')return false;if(!Number.isFinite(values.attempts)||Math.abs(values.attempts)>1e14)return false;if(typeof values.helpUsed!=='boolean')return false;",
    "edits": [
      [
        "function request(cue,after,showDemo=false){",
        "function request(cue,after,showDemo=false){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 25,
    "tail": "})();\n",
    "openingAnchor": "\n(function(){",
    "openingOccurrence": 0,
    "read": "({placedCount:earlyPack(placedCount)})",
    "write": "placedCount=values.placedCount;",
    "render": "",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(!Number.isFinite(values.placedCount)||Math.abs(values.placedCount)>1e14)return false;",
    "edits": [
      [
        "function narrate(id){",
        "function narrate(id){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 26,
    "tail": "",
    "openingAnchor": "",
    "openingOccurrence": 0,
    "read": "({observations:earlyObservedCues,lastObserved:earlyLastObserved})",
    "write": "earlyObservedCues=values.observations;earlyLastObserved=values.lastObserved;",
    "render": "",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(!(values.observations instanceof Set)||[...values.observations].some(cue=>typeof cue!=='string'||cue.length>150)||values.lastObserved!==null&&typeof values.lastObserved!=='string')return false;",
    "edits": []
  },
  {
    "family": 27,
    "tail": "})();",
    "openingAnchor": "(function(){",
    "openingOccurrence": 0,
    "read": "({cur:earlyPack(cur),locked:earlyPack(locked)})",
    "write": "cur=values.cur;locked=values.locked;",
    "render": "if(cur<rounds.length)render();",
    "cancel": "",
    "after": "",
    "stable": "!locked||cur>=rounds.length",
    "validate": "if(!Number.isFinite(values.cur)||Math.abs(values.cur)>1e14)return false;if(typeof values.locked!=='boolean')return false;",
    "edits": [
      [
        "function say(id){",
        "function say(id){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 28,
    "tail": "})();",
    "openingAnchor": "(function(){",
    "openingOccurrence": 0,
    "read": "({cur:earlyPack(cur),locked:earlyPack(locked)})",
    "write": "cur=values.cur;locked=values.locked;",
    "render": "if(cur<rounds.length)render();",
    "cancel": "",
    "after": "",
    "stable": "!locked||cur>=rounds.length",
    "validate": "if(!Number.isFinite(values.cur)||Math.abs(values.cur)>1e14)return false;if(typeof values.locked!=='boolean')return false;",
    "edits": [
      [
        "function say(id){",
        "function say(id){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 29,
    "tail": "})();",
    "openingAnchor": "(function(){",
    "openingOccurrence": 0,
    "read": "({started:earlyPack(started),phase:earlyPack(phase),model:world&&bird&&rabbit?{world:[world.rotation.x,world.rotation.y,world.rotation.z],bird:[bird.position.x,bird.position.y,bird.position.z],rabbit:[rabbit.position.x,rabbit.position.y,rabbit.position.z],active:active===rabbit?\"rabbit\":\"bird\"}:earlyPendingModel})",
    "write": "started=values.started;phase=values.phase;earlyPendingModel=values.model;",
    "render": "if(earlyPendingModel&&world&&bird&&rabbit){world.rotation.set(...earlyPendingModel.world);bird.position.set(...earlyPendingModel.bird);rabbit.position.set(...earlyPendingModel.rabbit);active=earlyPendingModel.active===\"rabbit\"?rabbit:bird;renderer.render(scene,camera);}",
    "cancel": "dragging=false;rotating=false;",
    "after": "",
    "stable": "true",
    "validate": "if(typeof values.started!=='boolean')return false;if(!Number.isFinite(values.phase)||Math.abs(values.phase)>1e14)return false;if(values.model!==null&&(!checkpointExact(values.model,['world','bird','rabbit','active'])||!['world','bird','rabbit'].every(key=>Array.isArray(values.model[key])&&values.model[key].length===3&&values.model[key].every(v=>Number.isFinite(v)&&Math.abs(v)<100))||!['bird','rabbit'].includes(values.model.active)))return false;",
    "edits": [
      [
        "function say(id){",
        "function say(id){if(earlyWasRestored)return false;",
        1
      ]
    ],
    "setup": "const earlyOriginalInit=init;init=function(){earlyOriginalInit();if(earlyWasRestored){for(const id of earlyTimers)earlyNativeClear(id);earlyTimers.clear();if(earlyPendingModel&&world&&bird&&rabbit){world.rotation.set(...earlyPendingModel.world);bird.position.set(...earlyPendingModel.bird);rabbit.position.set(...earlyPendingModel.rabbit);active=earlyPendingModel.active===\"rabbit\"?rabbit:bird;renderer.render(scene,camera);}}};"
  },
  {
    "family": 30,
    "tail": "})();",
    "openingAnchor": "(function(){",
    "openingOccurrence": 0,
    "read": "({isDay:earlyPack(isDay)})",
    "write": "isDay=values.isDay;",
    "render": "render();",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(typeof values.isDay!=='boolean')return false;",
    "edits": [
      [
        "function say(id){",
        "function say(id){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 31,
    "tail": "})();",
    "openingAnchor": "(function(){",
    "openingOccurrence": 0,
    "read": "({cur:earlyPack(cur),locked:earlyPack(locked)})",
    "write": "cur=values.cur;locked=values.locked;",
    "render": "if(cur<rounds.length)render();",
    "cancel": "",
    "after": "",
    "stable": "!locked||cur>=rounds.length",
    "validate": "if(!Number.isFinite(values.cur)||Math.abs(values.cur)>1e14)return false;if(typeof values.locked!=='boolean')return false;",
    "edits": [
      [
        "function say(id){",
        "function say(id){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 32,
    "tail": "})();\n",
    "openingAnchor": "\n  (function() {",
    "openingOccurrence": 0,
    "read": "({currentRound:earlyPack(currentRound),shuffledCards:earlyPack(shuffledCards),gameActive:earlyPack(gameActive),currentTargetId:earlyPack(currentTargetId)})",
    "write": "currentRound=values.currentRound;shuffledCards=values.shuffledCards;gameActive=values.gameActive;currentTargetId=values.currentTargetId;",
    "render": "if(shuffledCards.length)renderCards();",
    "cancel": "",
    "after": "",
    "stable": "!isTransitioning",
    "validate": "if(!Number.isFinite(values.currentRound)||Math.abs(values.currentRound)>1e14)return false;if(typeof values.gameActive!=='boolean')return false;",
    "edits": [
      [
        "function narrate(cueId) {",
        "function narrate(cueId) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 33,
    "tail": "})();\n",
    "openingAnchor": "\n    (function() {",
    "openingOccurrence": 0,
    "read": "({state:earlyPack({\"currentMode\":state[\"currentMode\"],\"running\":state[\"running\"],\"ended\":state[\"ended\"],\"followIndex\":state[\"followIndex\"],\"qaStage\":state[\"qaStage\"],\"actIndex\":state[\"actIndex\"],\"currentCue\":state[\"currentCue\"],\"lastRequestedCue\":state[\"lastRequestedCue\"]})})",
    "write": "Object.assign(state,values.state);",
    "render": "",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(!checkpointExact(values.state,[\"currentMode\",\"running\",\"ended\",\"followIndex\",\"qaStage\",\"actIndex\",\"currentCue\",\"lastRequestedCue\"]))return false;",
    "edits": [
      [
        "function requestNarration(cueId) {",
        "function requestNarration(cueId) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 34,
    "tail": "});\n    ",
    "openingAnchor": "tentLoaded', function() {",
    "openingOccurrence": 0,
    "read": "({gameActive:earlyPack(gameActive),placedCount:earlyPack(placedCount),placedSet:earlyPack(placedSet)})",
    "write": "gameActive=values.gameActive;placedCount=values.placedCount;placedSet=values.placedSet;",
    "render": "updateScoreAndProgress();",
    "cancel": "",
    "after": "for(const basket of [basketGood,basketBad])basket.querySelector('.basket-tray').replaceChildren();for(const id of placedSet){const card=cardsArea.querySelector('[data-id=\"'+id+'\"]');if(card){const image=document.createElement('img');image.src=cardData[id].img;(card.dataset.type==='good'?basketGood:basketBad).querySelector('.basket-tray').appendChild(image);card.classList.add('placed');card.style.visibility='hidden';}}updateScoreAndProgress();",
    "stable": "true",
    "validate": "if(typeof values.gameActive!=='boolean')return false;if(!Number.isFinite(values.placedCount)||Math.abs(values.placedCount)>1e14)return false;",
    "edits": [
      [
        "function narrateCue(cueId) {",
        "function narrateCue(cueId) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 35,
    "tail": "})();\n    ",
    "openingAnchor": "\n        (function() {",
    "openingOccurrence": 0,
    "read": "({currentPage:earlyPack(currentPage),lastCueId:earlyPack(lastCueId),narrationInitiated:earlyPack(narrationInitiated)})",
    "write": "currentPage=values.currentPage;lastCueId=values.lastCueId;narrationInitiated=values.narrationInitiated;",
    "render": "updatePageVisuals();",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(!Number.isFinite(values.currentPage)||Math.abs(values.currentPage)>1e14)return false;if(typeof values.narrationInitiated!=='boolean')return false;",
    "edits": [
      [
        "function narrate(cueId) {",
        "function narrate(cueId) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 36,
    "tail": "})();\n",
    "openingAnchor": "\n    (function() {",
    "openingOccurrence": 0,
    "read": "({currentRound:earlyPack(currentRound)})",
    "write": "currentRound=values.currentRound;",
    "render": "if(currentRound>=0&&currentRound<roundConfigs.length)renderRound(currentRound);",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(!Number.isFinite(values.currentRound)||Math.abs(values.currentRound)>1e14)return false;",
    "edits": [
      [
        "function speakCue(cueId) {",
        "function speakCue(cueId) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 37,
    "tail": "})();\n",
    "openingAnchor": "} }\n  ]\n};\n\n(function() {",
    "openingOccurrence": 0,
    "read": "({currentStep:earlyPack(currentStep),selectedByStep:earlyPack(selectedByStep),planCompleted:earlyPack(planCompleted),initDone:earlyPack(initDone)})",
    "write": "currentStep=values.currentStep;selectedByStep=values.selectedByStep;planCompleted=values.planCompleted;initDone=values.initDone;",
    "render": "updateStepDots();renderCurrentStepCards();updatePlanCardDisplay();",
    "cancel": "",
    "after": "mainActionBtn.disabled=!planCompleted&&!selectedByStep[currentStep];mainActionBtn.setAttribute(\"aria-disabled\",String(mainActionBtn.disabled));",
    "stable": "planExpectedCue===null",
    "validate": "if(!Number.isFinite(values.currentStep)||Math.abs(values.currentStep)>1e14)return false;if(typeof values.planCompleted!=='boolean')return false;if(typeof values.initDone!=='boolean')return false;",
    "edits": [
      [
        "function narrate(cueId) {",
        "function narrate(cueId) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 38,
    "tail": "})();\n",
    "openingAnchor": "\n    (function() {",
    "openingOccurrence": 0,
    "read": "({currentLine:earlyPack(currentLine),guessVisible:earlyPack(guessVisible),snowflakeCount:earlyPack(snowflakeCount)})",
    "write": "currentLine=values.currentLine;guessVisible=values.guessVisible;snowflakeCount=values.snowflakeCount;",
    "render": "generateSnowflakes(snowflakeCount);if(guessVisible)showGuessArea();",
    "cancel": "",
    "after": "",
    "stable": "!isTransitioning",
    "validate": "if(!Number.isFinite(values.currentLine)||Math.abs(values.currentLine)>1e14)return false;if(typeof values.guessVisible!=='boolean')return false;if(!Number.isFinite(values.snowflakeCount)||Math.abs(values.snowflakeCount)>1e14)return false;",
    "edits": []
  },
  {
    "family": 39,
    "tail": "})();\n    ",
    "openingAnchor": "\n        (function() {",
    "openingOccurrence": 0,
    "read": "({currentRound:earlyPack(currentRound),gameActive:earlyPack(gameActive),correctCardsIndex:earlyPack(correctCardsIndex),currentCardsData:earlyPack(currentCardsData),canClick:earlyPack(canClick),score:earlyPack(score),startTime:earlyPack(startTime),roundStartTime:earlyPack(roundStartTime)})",
    "write": "currentRound=values.currentRound;gameActive=values.gameActive;correctCardsIndex=values.correctCardsIndex;currentCardsData=values.currentCardsData;canClick=values.canClick;score=values.score;startTime=values.startTime;roundStartTime=values.roundStartTime;",
    "render": "renderCards();",
    "cancel": "",
    "after": "",
    "stable": "canClick",
    "validate": "if(!Number.isFinite(values.currentRound)||Math.abs(values.currentRound)>1e14)return false;if(typeof values.gameActive!=='boolean')return false;if(!Number.isFinite(values.correctCardsIndex)||Math.abs(values.correctCardsIndex)>1e14)return false;if(typeof values.canClick!=='boolean')return false;if(!Number.isFinite(values.score)||Math.abs(values.score)>1e14)return false;if(!Number.isFinite(values.startTime)||Math.abs(values.startTime)>1e14)return false;if(!Number.isFinite(values.roundStartTime)||Math.abs(values.roundStartTime)>1e14)return false;",
    "edits": []
  },
  {
    "family": 40,
    "tail": "})();\n",
    "openingAnchor": "\n    (function() {",
    "openingOccurrence": 0,
    "read": "({foundExtras:earlyPack(foundExtras),currentRound:earlyPack(currentRound),gameActive:earlyPack(gameActive),roundCleared:earlyPack(roundCleared),wrongAttempts:earlyPack(wrongAttempts)})",
    "write": "foundExtras=values.foundExtras;currentRound=values.currentRound;gameActive=values.gameActive;roundCleared=values.roundCleared;wrongAttempts=values.wrongAttempts;",
    "render": "renderLeftChar(rounds[currentRound].leftChar);renderRightChar(rounds[currentRound].rightChar,rounds[currentRound].extraIds);",
    "cancel": "",
    "after": "for(const id of foundExtras){const node=document.getElementById(id);if(node)node.classList.add('found');}",
    "stable": "true",
    "validate": "if(!Number.isFinite(values.currentRound)||Math.abs(values.currentRound)>1e14)return false;if(typeof values.gameActive!=='boolean')return false;if(typeof values.roundCleared!=='boolean')return false;if(!Number.isFinite(values.wrongAttempts)||Math.abs(values.wrongAttempts)>1e14)return false;",
    "edits": []
  },
  {
    "family": 41,
    "tail": "})();\n  ",
    "openingAnchor": "  })();\n\n    (function(){",
    "openingOccurrence": 0,
    "read": "({currentRound:earlyPack(currentRound),roundCompleted:earlyPack(roundCompleted)})",
    "write": "currentRound=values.currentRound;roundCompleted=values.roundCompleted;",
    "render": "loadRound(currentRound);if(roundCompleted)showNewCharDisplay(rounds[currentRound]);",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(!Number.isFinite(values.currentRound)||Math.abs(values.currentRound)>1e14)return false;if(typeof values.roundCompleted!=='boolean')return false;",
    "edits": []
  },
  {
    "family": 42,
    "tail": "})();\n    ",
    "openingAnchor": "\n        (function() {",
    "openingOccurrence": 0,
    "read": "({currentWord:earlyPack(currentWord),currentStrokeIndex:earlyPack(currentStrokeIndex)})",
    "write": "currentWord=values.currentWord;currentStrokeIndex=values.currentStrokeIndex;",
    "render": "if(currentWord)showStrokesUpTo(currentWord,currentStrokeIndex);",
    "cancel": "stopAnimation();",
    "after": "",
    "stable": "true",
    "validate": "if(!Number.isFinite(values.currentStrokeIndex)||Math.abs(values.currentStrokeIndex)>1e14)return false;",
    "edits": []
  },
  {
    "family": 43,
    "tail": "})();\n",
    "openingAnchor": "\n(function() {",
    "openingOccurrence": 0,
    "read": "({currentCharIndex:earlyPack(currentCharIndex),demoStrokeIndex:earlyPack(demoStrokeIndex),isDemoComplete:earlyPack(isDemoComplete),isTracingMode:earlyPack(isTracingMode),tracingProgress:earlyPack(tracingProgress),traceStrokeIndex:earlyPack(traceStrokeIndex),starsLit:earlyPack(starsLit),currentMsg:earlyPack(currentMsg),isHookOpen:earlyPack(isHookOpen)})",
    "write": "currentCharIndex=values.currentCharIndex;demoStrokeIndex=values.demoStrokeIndex;isDemoComplete=values.isDemoComplete;isTracingMode=values.isTracingMode;tracingProgress=values.tracingProgress;traceStrokeIndex=values.traceStrokeIndex;starsLit=values.starsLit;currentMsg=values.currentMsg;isHookOpen=values.isHookOpen;",
    "render": "renderStrokes();updateStars();updateMessage(currentMsg);",
    "cancel": "if(demoTimeout)clearTimeout(demoTimeout);if(demoInterval)clearInterval(demoInterval);demoTimeout=null;demoInterval=null;tracePointer=null;traceSession=null;",
    "after": "document.getElementById(\"prev-btn\").disabled=currentCharIndex===0;document.getElementById(\"next-btn\").disabled=currentCharIndex===CHARS.length-1;",
    "stable": "!traceSession&&!demoInterval",
    "validate": "if(!Number.isFinite(values.currentCharIndex)||Math.abs(values.currentCharIndex)>1e14)return false;if(!Number.isFinite(values.demoStrokeIndex)||Math.abs(values.demoStrokeIndex)>1e14)return false;if(typeof values.isDemoComplete!=='boolean')return false;if(typeof values.isTracingMode!=='boolean')return false;if(!Number.isFinite(values.traceStrokeIndex)||Math.abs(values.traceStrokeIndex)>1e14)return false;if(typeof values.isHookOpen!=='boolean')return false;",
    "edits": [
      [
        "function speak(cueId) {",
        "function speak(cueId) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 44,
    "tail": "})();\n    ",
    "openingAnchor": "\n        (function() {",
    "openingOccurrence": 0,
    "read": "({activeLine:earlyPack(activeLine),allMode:earlyPack(allMode),currentAllIndex:earlyPack(currentAllIndex)})",
    "write": "activeLine=values.activeLine;allMode=values.allMode;currentAllIndex=values.currentAllIndex;",
    "render": "clearAllAnimations();if(activeLine){setActiveVerse(activeLine);applyAnimation(activeLine);}",
    "cancel": "if(allTimer)clearTimeout(allTimer);",
    "after": "",
    "stable": "!allMode",
    "validate": "if(typeof values.allMode!=='boolean')return false;if(!Number.isFinite(values.currentAllIndex)||Math.abs(values.currentAllIndex)>1e14)return false;",
    "edits": [
      [
        "function speakLine(lineId) {",
        "function speakLine(lineId) {if(earlyWasRestored)return false;",
        1
      ],
      [
        "function speakSpeech(text) {",
        "function speakSpeech(text) {if(earlyWasRestored)return false;",
        1
      ],
      [
        "function speakExplain(text) {",
        "function speakExplain(text) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 45,
    "tail": "})();\n",
    "openingAnchor": "\n    (function() {",
    "openingOccurrence": 0,
    "read": "({speechIndex:earlyPack(speechIndex),game:earlyPack(window.gameState)})",
    "write": "speechIndex=values.speechIndex;Object.assign(window.gameState,values.game);",
    "render": "if(window.gameState.active&&window.gameState.round<window.gameState.totalRounds)renderRound();",
    "cancel": "feedbackPending=null;",
    "after": "",
    "stable": "!feedbackPending",
    "validate": "if(!Number.isFinite(values.speechIndex)||Math.abs(values.speechIndex)>1e14)return false;if(!checkpointPlain(values.game)||!Number.isInteger(values.game.round)||values.game.round<0||values.game.round>5||!Number.isInteger(values.game.sequenceStep)||values.game.sequenceStep<0||values.game.sequenceStep>3)return false;",
    "edits": [
      [
        "let step = 0;",
        "let step = state.sequenceStep;",
        1
      ],
      [
        "step++;",
        "step++;state.sequenceStep=step;",
        1
      ],
      [
        "step = 0;",
        "step = 0;state.sequenceStep=0;",
        1
      ],
      [
        "state.round++;",
        "state.round++;state.sequenceStep=0;",
        1
      ],
      [
        "state.round = 0;",
        "state.round = 0;state.sequenceStep=0;",
        2
      ],
      [
        "function narrate(cueId) {",
        "function narrate(cueId) {if(earlyWasRestored)return false;",
        1
      ],
      [
        "function speakText(text) {",
        "function speakText(text) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 46,
    "tail": "})();\n",
    "openingAnchor": "\n    (function(){",
    "openingOccurrence": 0,
    "read": "({state:earlyPack({\"dayActivated\":state[\"dayActivated\"],\"nightActivated\":state[\"nightActivated\"],\"running\":state[\"running\"],\"ended\":state[\"ended\"],\"paused\":state[\"paused\"]}),currentCue:earlyPack(currentCue),doneTriggered:earlyPack(doneTriggered)})",
    "write": "Object.assign(state,values.state);currentCue=values.currentCue;doneTriggered=values.doneTriggered;",
    "render": "updateButtonState();",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(!checkpointExact(values.state,[\"dayActivated\",\"nightActivated\",\"running\",\"ended\",\"paused\"]))return false;if(typeof values.doneTriggered!=='boolean')return false;",
    "edits": [
      [
        "function speak(cueId) {",
        "function speak(cueId) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 47,
    "tail": "})();\n    ",
    "openingAnchor": "\n        (function() {",
    "openingOccurrence": 0,
    "read": "({riCurrentStep:earlyPack(riCurrentStep),yueCurrentStep:earlyPack(yueCurrentStep)})",
    "write": "riCurrentStep=values.riCurrentStep;yueCurrentStep=values.yueCurrentStep;",
    "render": "displayStep(\"ri\",riCurrentStep);displayStep(\"yue\",yueCurrentStep);",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(!Number.isFinite(values.riCurrentStep)||Math.abs(values.riCurrentStep)>1e14)return false;if(!Number.isFinite(values.yueCurrentStep)||Math.abs(values.yueCurrentStep)>1e14)return false;",
    "edits": [
      [
        "function narrate(cueId) {",
        "function narrate(cueId) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 48,
    "tail": "})();\n",
    "openingAnchor": "\n    (function() {",
    "openingOccurrence": 0,
    "read": "({score:earlyPack(score),currentRoundIndex:earlyPack(currentRoundIndex),selectedImageCard:earlyPack(selectedImageCard),selectedTextCard:earlyPack(selectedTextCard),matchedPairs:earlyPack(matchedPairs),matchPrevent:earlyPack(matchPrevent),gameActive:earlyPack(gameActive)})",
    "write": "score=values.score;currentRoundIndex=values.currentRoundIndex;selectedImageCard=values.selectedImageCard;selectedTextCard=values.selectedTextCard;matchedPairs=values.matchedPairs;matchPrevent=values.matchPrevent;gameActive=values.gameActive;",
    "render": "updateScoreDisplay();updateRoundDisplay();drawConnectionLines();",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(!Number.isFinite(values.score)||Math.abs(values.score)>1e14)return false;if(!Number.isFinite(values.currentRoundIndex)||Math.abs(values.currentRoundIndex)>1e14)return false;if(typeof values.matchPrevent!=='boolean')return false;if(typeof values.gameActive!=='boolean')return false;",
    "edits": [
      [
        "function playCue(cueId) {",
        "function playCue(cueId) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 49,
    "tail": "})();\n",
    "openingAnchor": "\n(function(){",
    "openingOccurrence": 0,
    "read": "({currentRound:earlyPack(currentRound),placedCount:earlyPack(placedCount),completedRound:earlyPack(completedRound)})",
    "write": "currentRound=values.currentRound;placedCount=values.placedCount;completedRound=values.completedRound;",
    "render": "setupRound(currentRound);",
    "cancel": "draggedCard=null;if(ghostEl){ghostEl.remove();ghostEl=null;}",
    "after": "document.querySelectorAll('.drop-slot.placed').forEach(slot=>{slot.innerHTML=getStrokeSVG(slot.dataset.shape,false);});",
    "stable": "true",
    "validate": "if(!Number.isFinite(values.placedCount)||Math.abs(values.placedCount)>1e14)return false;if(typeof values.completedRound!=='boolean')return false;",
    "edits": [
      [
        "function narrate(cueId){",
        "function narrate(cueId){if(earlyWasRestored)return false;",
        1
      ]
    ],
    "setup": "// The exact reviewed program owns these image-error fallbacks; register them before any returning snapshot is validated.\nfor(const source of ['data:image/svg+xml;utf8,<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 140 100\"><rect width=\"140\" height=\"100\" fill=\"%23b89b6b\"/><text x=\"70\" y=\"55\" font-size=\"16\" fill=\"%23553c1f\" text-anchor=\"middle\">山</text></svg>','data:image/svg+xml;utf8,<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 140 100\"><rect width=\"140\" height=\"100\" fill=\"%238db09a\"/><text x=\"70\" y=\"55\" font-size=\"16\" fill=\"%232d4730\" text-anchor=\"middle\">川</text></svg>'])earlyAssetKey(source);"
  },
  {
    "family": 50,
    "tail": "})();\n",
    "openingAnchor": "\n(function() {",
    "openingOccurrence": 0,
    "read": "({cards:earlyPack(cards),flippedIndices:earlyPack(flippedIndices),matchedIndices:Array.from(document.querySelectorAll('#gameBoard .card-slot.matched'),node=>Number(node.dataset.index)),lockBoard:earlyPack(lockBoard),matchedCount:earlyPack(matchedCount),score:earlyPack(score),currentCueId:earlyPack(currentCueId),celebrateVisible:earlyPack(celebrateVisible),gameActive:earlyPack(gameActive)})",
    "write": "cards=values.cards;flippedIndices=values.flippedIndices;lockBoard=values.lockBoard;matchedCount=values.matchedCount;score=values.score;currentCueId=values.currentCueId;celebrateVisible=values.celebrateVisible;gameActive=values.gameActive;",
    "render": "earlySavedCards=cards;setupBoard();earlySavedCards=null;",
    "cancel": "",
    "after": "for(let index=0;index<cards.length;index++){const node=document.getElementById('card-'+index);const matched=packet.domain.matchedIndices.includes(index);node.classList.toggle('matched',matched);node.classList.toggle('flipped',matched||flippedIndices.includes(index));node.querySelector('.matched-overlay')?.classList.toggle('hidden',!matched);}document.getElementById('scoreDisplay').textContent=String(score);document.getElementById('celebrateOverlay').classList.toggle('hidden',!celebrateVisible);",
    "stable": "!lockBoard",
    "validate": "const definitions={water:['水','流水',IMG.water],fire:['火','火苗',IMG.fire],field:['田','田地',IMG.field],seedling:['禾','禾苗',IMG.seedling]};\nif(!Array.isArray(values.cards)||values.cards.length!==8||!values.cards.every(card=>checkpointExact(card,['type','char','img','matchId','label'])&&Object.hasOwn(definitions,card.matchId)&&['img','char'].includes(card.type)&&card.char===definitions[card.matchId][0]&&card.img===(card.type==='img'?definitions[card.matchId][2]:null)&&card.label===definitions[card.matchId][card.type==='img'?1:0])||new Set(values.cards.map(card=>card.matchId+':'+card.type)).size!==8)return false;\nconst indices=items=>Array.isArray(items)&&new Set(items).size===items.length&&items.every(index=>Number.isInteger(index)&&index>=0&&index<8);\nif(!indices(values.flippedIndices)||values.flippedIndices.length>1||!indices(values.matchedIndices)||values.matchedIndices.length%2!==0||values.matchedIndices.some(index=>values.flippedIndices.includes(index)))return false;\nfor(const id of Object.keys(definitions)){const pair=values.matchedIndices.filter(index=>values.cards[index].matchId===id);if(pair.length!==0&&pair.length!==2)return false;}\nif(values.lockBoard!==false||!Number.isInteger(values.matchedCount)||values.matchedCount!==values.matchedIndices.length/2||!Number.isInteger(values.score)||values.score<0||values.score>1000000||typeof values.celebrateVisible!=='boolean'||typeof values.gameActive!=='boolean'||values.gameActive!==(values.matchedCount<4)||values.celebrateVisible&&values.matchedCount!==4||!['go','wrong','match-water','match-fire','match-field','match-seedling'].includes(values.currentCueId))return false;",
    "edits": [
      [
        "cards = buildCardData();",
        "cards = earlySavedCards || buildCardData();",
        1
      ],
      [
        "document.addEventListener('DOMContentLoaded', function() {\n        setupBoard();",
        "document.addEventListener('DOMContentLoaded', function() {\n        if(!cards.length)setupBoard();",
        1
      ]
    ],
    "rendererOwnsView": true,
    "setup": "if(!cards.length)setupBoard();"
  },
  {
    "family": 51,
    "tail": "})();\n    ",
    "openingAnchor": "\n        (function() {",
    "openingOccurrence": 0,
    "read": "({gameActive:earlyPack(gameActive),cards:earlyPack(cards),baskets:earlyPack(baskets),correctCount:earlyPack(correctCount),roundMessage:earlyPack(roundMessage)})",
    "write": "gameActive=values.gameActive;cards=values.cards;baskets=values.baskets;correctCount=values.correctCount;roundMessage=values.roundMessage;",
    "render": "drawGame();",
    "cancel": "draggingCard=null;",
    "after": "drawGame();",
    "stable": "true",
    "validate": "if(typeof values.gameActive!=='boolean')return false;if(!Number.isFinite(values.correctCount)||Math.abs(values.correctCount)>1e14)return false;",
    "edits": [
      [
        "function narrateCue(cueId) {",
        "function narrateCue(cueId) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 52,
    "tail": "})();\n",
    "openingAnchor": "\n(function() {",
    "openingOccurrence": 0,
    "read": "({state:earlyPack({\"currentCharIndex\":state[\"currentCharIndex\"],\"starLit\":state[\"starLit\"],\"drawn\":state[\"drawn\"],\"pathInProgress\":state[\"pathInProgress\"],\"currentStrokeIndex\":state[\"currentStrokeIndex\"]})})",
    "write": "Object.assign(state,values.state);",
    "render": "drawTianGrid();redrawIllustration();redrawStrokes();updateStar();",
    "cancel": "stopDemo();cancelTrace();",
    "after": "",
    "stable": "true",
    "validate": "if(!checkpointExact(values.state,[\"currentCharIndex\",\"starLit\",\"drawn\",\"pathInProgress\",\"currentStrokeIndex\"]))return false;",
    "edits": [],
    "archive": true
  },
  {
    "family": 53,
    "tail": "})();\n",
    "openingAnchor": "\n(function(){",
    "openingOccurrence": 0,
    "read": "({round:earlyPack(round),score:earlyPack(score),active:earlyPack(active)})",
    "write": "round=values.round;score=values.score;active=values.active;",
    "render": "if(round<items.length)buildRound();",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(!Number.isFinite(values.round)||Math.abs(values.round)>1e14)return false;if(!Number.isFinite(values.score)||Math.abs(values.score)>1e14)return false;if(typeof values.active!=='boolean')return false;",
    "edits": [
      [
        "function narrate(id){",
        "function narrate(id){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 54,
    "tail": "})();\n",
    "openingAnchor": "\n(function() {",
    "openingOccurrence": 0,
    "read": "({gameActive:earlyPack(gameActive),currentRound:earlyPack(currentRound),score:earlyPack(score),cards:earlyPack(cards),currentCueId:earlyPack(currentCueId),roundStarted:earlyPack(roundStarted)})",
    "write": "gameActive=values.gameActive;currentRound=values.currentRound;score=values.score;cards=values.cards;currentCueId=values.currentCueId;roundStarted=values.roundStarted;",
    "render": "updateProgress();",
    "cancel": "",
    "after": "",
    "stable": "true",
    "validate": "if(typeof values.gameActive!=='boolean')return false;if(!Number.isFinite(values.currentRound)||Math.abs(values.currentRound)>1e14)return false;if(!Number.isFinite(values.score)||Math.abs(values.score)>1e14)return false;if(typeof values.roundStarted!=='boolean')return false;",
    "edits": [
      [
        "function narrate(cueId) {",
        "function narrate(cueId) {if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 55,
    "tail": "",
    "openingAnchor": "",
    "openingOccurrence": 0,
    "read": "({speaker:earlyPack(speaker),index:earlyPack(index),solved:earlyPack(solved),audioReady:!audioLocked&&!audioError,choices:Object.fromEntries(Array.from(document.querySelectorAll('.person'),node=>[node.dataset.person,node.dataset.result||null]))})",
    "write": "speaker=values.speaker;index=values.index;solved=values.solved;audioLocked=!values.audioReady;audioError=false;audioPlaying=false;",
    "render": "render();updateAudioGate();",
    "cancel": "cancelAudio();",
    "after": "for(const node of document.querySelectorAll('.person')){const result=packet.domain.choices[node.dataset.person];if(result===null)delete node.dataset.result;else node.dataset.result=result;}updateAudioGate();",
    "stable": "!audioLocked&&!audioError",
    "validate": "if(!Object.hasOwn(roleMap,values.speaker)||!Number.isInteger(values.index)||values.index<0||values.index>=roles.length||typeof values.solved!=='boolean'||typeof values.audioReady!=='boolean'||!checkpointExact(values.choices,['teal','coral','yellow'])||!Object.values(values.choices).every(value=>[null,'correct','retry'].includes(value)))return false;const expected=roleMap[values.speaker][roles[values.index]];if(Object.entries(values.choices).some(([person,result])=>result==='correct'&&(!values.solved||person!==expected))||values.solved&&values.choices[expected]!=='correct')return false;",
    "edits": [
      [
        "function play(files){",
        "function play(files){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 56,
    "rendererOwnsView": true,
    "tail": "})();\n",
    "openingAnchor": "\n(()=>{",
    "openingOccurrence": 0,
    "read": "({phase:earlyPack(phase),step:earlyPack(step),heard:earlyPack(heard),selected:earlyPack(selected),placed:earlyPack(placed),solved:earlyPack(solved),slots:earlyPack(slots)})",
    "write": "phase=values.phase;step=values.step;heard=values.heard;selected=values.selected;placed=values.placed;solved=values.solved;slots=values.slots;",
    "render": "render();",
    "cancel": "cancel(false);",
    "after": "",
    "stable": "!pending&&!busy&&!error",
    "validate": "if(!['intro','work','try','done'].includes(values.phase)||!Number.isInteger(values.step)||values.step<0||values.step>=cfg.steps.length||typeof values.solved!=='boolean'||!Array.isArray(values.heard)||values.heard.length!==cfg.steps.length||!values.heard.every(value=>typeof value==='boolean'))return false;const index=value=>value===null||Number.isInteger(value)&&value>=0&&value<cfg.steps.length;if(!index(values.selected)||!index(values.placed)||!Array.isArray(values.slots)||values.slots.length!==3||!values.slots.every(index)||new Set(values.slots.filter(value=>value!==null)).size!==values.slots.filter(value=>value!==null).length)return false;if(cfg.mode==='match'&&values.solved&&(values.placed!==values.step||!values.heard[values.step]))return false;if(cfg.mode==='sort'&&values.phase==='done'&&!values.slots.every((value,i)=>value===i))return false;if(cfg.mode==='choice'&&values.phase==='done'&&!values.heard.every(Boolean))return false;",
    "edits": [
      [
        "function request(cue,opts={}){",
        "function request(cue,opts={}){if(earlyWasRestored)return false;",
        1
      ],
      [
        "function play(){",
        "function play(){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 57,
    "tail": "})();",
    "openingAnchor": "(function(){",
    "openingOccurrence": 0,
    "read": "({idx:earlyPack(idx),traced:earlyPack(traced),completed:earlyPack(completed),starLit:earlyPack(starLit),childPath:earlyPack(childPath),demoStroke:earlyPack(demoStroke),tracingEnabled:earlyPack(tracingEnabled)})",
    "write": "idx=values.idx;traced=values.traced;completed=values.completed;starLit=values.starLit;childPath=values.childPath;demoStroke=values.demoStroke;tracingEnabled=values.tracingEnabled;",
    "render": "draw();",
    "cancel": "drawing=false;demoing=false;",
    "after": "lightStars();",
    "stable": "!drawing&&!demoing",
    "validate": "if(!Number.isFinite(values.idx)||Math.abs(values.idx)>1e14)return false;if(typeof values.starLit!=='boolean')return false;if(!Number.isFinite(values.demoStroke)||Math.abs(values.demoStroke)>1e14)return false;if(typeof values.tracingEnabled!=='boolean')return false;",
    "edits": [
      [
        "function say(id){",
        "function say(id){if(earlyWasRestored)return false;",
        1
      ]
    ],
    "archive": true
  },
  {
    "family": 58,
    "tail": "})();\n",
    "openingAnchor": "\n(function(){",
    "openingOccurrence": 0,
    "read": "({state:earlyPack({\"step\":state[\"step\"],\"completed\":state[\"completed\"],\"active\":state[\"active\"],\"locked\":state[\"locked\"],\"lastCue\":state[\"lastCue\"]})})",
    "write": "Object.assign(state,values.state);",
    "render": "sync();",
    "cancel": "invalidate();",
    "after": "sync();",
    "stable": "state.expected===null",
    "validate": "if(!checkpointExact(values.state,[\"step\",\"completed\",\"active\",\"locked\",\"lastCue\"]))return false;",
    "edits": [
      [
        "function requestNarration(cue){",
        "function requestNarration(cue){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 59,
    "tail": "})();",
    "openingAnchor": "(()=>{",
    "openingOccurrence": 0,
    "read": "({currentCue:earlyPack(currentCue),placed:earlyPack(placed),filled:earlyPack(filled),selected:earlyPack(selected),count:earlyPack(count),album:Array.from({length:2},(_,i)=>{const image=document.getElementById(\"slot-\"+i).querySelector(\"img\");return image?earlyPack(image.getAttribute(\"src\")||image.src):null;})})",
    "write": "currentCue=values.currentCue;placed=values.placed;filled=values.filled;selected=values.selected;count=values.count;earlyAlbumSlots=values.album;",
    "render": "",
    "cancel": "cancelVoice();",
    "after": "unlockControls();if(earlyAlbumSlots)earlyAlbumSlots.forEach((url,index)=>{const slot=document.getElementById(\"slot-\"+index);slot.replaceChildren();if(url){const image=document.createElement(\"img\");image.src=url;image.draggable=false;slot.appendChild(image);}else slot.innerHTML=placeholder;});",
    "stable": "expectedCue===null",
    "validate": "if(!Number.isFinite(values.count)||Math.abs(values.count)>1e14)return false;if(!Array.isArray(values.album)||values.album.length!==2||values.album.some(value=>value!==null&&typeof value!==\"string\"))return false;",
    "edits": [
      [
        "function request(id,picture,visual){",
        "function request(id,picture,visual){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 60,
    "tail": "})();\n",
    "openingAnchor": "\n(function() {",
    "openingOccurrence": 0,
    "read": "({currentCharIndex:earlyPack(currentCharIndex),starsEarned:earlyPack(starsEarned),userDrawnPoints:earlyPack(userDrawnPoints),demoStrokeIndex:earlyPack(demoStrokeIndex),currentCue:earlyPack(currentCue)})",
    "write": "currentCharIndex=values.currentCharIndex;starsEarned=values.starsEarned;userDrawnPoints=values.userDrawnPoints;demoStrokeIndex=values.demoStrokeIndex;currentCue=values.currentCue;",
    "render": "drawCanvas();updateCharLabel();updateStars();",
    "cancel": "isDrawing=false;demoRunning=false;",
    "after": "",
    "stable": "!isDrawing&&!demoRunning",
    "validate": "if(!Number.isFinite(values.currentCharIndex)||Math.abs(values.currentCharIndex)>1e14)return false;if(!Number.isFinite(values.starsEarned)||Math.abs(values.starsEarned)>1e14)return false;if(!Number.isFinite(values.demoStrokeIndex)||Math.abs(values.demoStrokeIndex)>1e14)return false;",
    "edits": [
      [
        "function narrate(cueId) {",
        "function narrate(cueId) {if(earlyWasRestored)return false;",
        1
      ]
    ],
    "archive": true
  },
  {
    "family": 61,
    "tail": "",
    "openingAnchor": "",
    "openingOccurrence": 0,
    "read": "({speaker:earlyPack(speaker),index:earlyPack(index),solved:earlyPack(solved)})",
    "write": "speaker=values.speaker;index=values.index;solved=values.solved;",
    "render": "render();",
    "cancel": "player.pause();queue=[];",
    "after": "document.getElementById(\"next\").disabled=!solved;",
    "stable": "true",
    "validate": "if(!Number.isFinite(values.index)||Math.abs(values.index)>1e14)return false;if(typeof values.solved!=='boolean')return false;",
    "edits": [
      [
        "function play(files){",
        "function play(files){if(earlyWasRestored)return false;",
        1
      ]
    ]
  },
  {
    "family": 62,
    "tail": "})();\n",
    "openingAnchor": "\n(function() {",
    "openingOccurrence": 0,
    "read": "({state:earlyPack({\"currentCharIndex\":state[\"currentCharIndex\"],\"starLit\":state[\"starLit\"],\"drawn\":state[\"drawn\"],\"pathInProgress\":state[\"pathInProgress\"],\"currentStrokeIndex\":state[\"currentStrokeIndex\"]})})",
    "write": "Object.assign(state,values.state);",
    "render": "drawTianGrid();redrawIllustration();redrawStrokes();updateStar();",
    "cancel": "state.drawing=false;",
    "after": "",
    "stable": "true",
    "validate": "if(!checkpointExact(values.state,[\"currentCharIndex\",\"starLit\",\"drawn\",\"pathInProgress\",\"currentStrokeIndex\"]))return false;",
    "edits": [],
    "archive": true
  }
];
const REVIEWED_EARLY_PROGRAMS: Record<string, number> = {
  "2680:930e1f54:53243b44": 0,
  "2506:ce3ca8e7:9d614a7f": 0,
  "3199:25112f9b:ed235591": 1,
  "3230:a54e2852:333d239e": 2,
  "5582:306576dd:ed0228ff": 3,
  "6402:9ae81ad3:869ab9cb": 4,
  "2798:28aed5e2:80fd40b2": 5,
  "2771:fe1f2c0:6629d4b2": 6,
  "2958:8bd94870:e8453b24": 7,
  "5502:941079a1:fc03024b": 8,
  "5387:b5df65d1:e562cf9": 9,
  "7013:986c1962:739efe20": 10,
  "6343:977f5273:6b0c3fd9": 11,
  "9973:336c2819:93678edf": 12,
  "4215:592ba1b8:a5abb4b8": 13,
  "4223:2bf38830:a71bd684": 14,
  "5978:f02fec6d:fe32c01b": 15,
  "4217:eff65706:f5015c8e": 16,
  "6221:6415e027:27c88ecb": 17,
  "1279:48dfbcc:e6554d90": 18,
  "1752:7b467ed0:5bf53832": 19,
  "5371:481f846e:734608ce": 20,
  "11368:10fe2c71:687b51c9": 21,
  "7777:7a68f31e:7f275ab2": 22,
  "2822:54bde82b:cc2f5691": 23,
  "1526:2e702822:bb917e56": 24,
  "9890:8ef00d95:5c472a9": 25,
  "2408:c03f9621:d0fec28b": 26,
  "387:4885146f:a20bdb5f": 27,
  "543:4d183bcc:14354fee": 27,
  "3652:5ffa5d17:a7673195": 28,
  "1986:23c8d903:6751199f": 29,
  "2132:e33e4e55:2a2c79b7": 29,
  "1703241:133a2188:7ce74eb4": 30,
  "731:e0c2d392:ac490b80": 31,
  "2689:a6eb38ba:d490312e": 32,
  "5099:ff0a8324:de24b8fa": 33,
  "9459:e8219848:50652d76": 34,
  "10610:f1434c32:bc1e7e3c": 35,
  "7086:eeebbd24:f6ddc77a": 36,
  "11419:d05e30eb:a889eb91": 37,
  "9775:9fbe9cbc:de9b8c6c": 38,
  "10317:a672e08f:640f09cf": 38,
  "13011:aac0e940:1a379bce": 39,
  "11192:f355549f:44b98299": 40,
  "14503:724f8ab0:3103ab0": 41,
  "15007:cf060886:67a713a0": 42,
  "11187:2cd7a1ae:a13e1270": 43,
  "17053:b45b524:9b070514": 44,
  "16790:f884cd3e:a6b712a0": 44,
  "12573:b37ab42c:ea0fada": 45,
  "17471:f7e2aeb4:7ede6028": 46,
  "10133:7413bf4b:145153df": 47,
  "8367:c40ecae1:83e2f331": 48,
  "14922:6294f50b:99112ccb": 49,
  "12369:3f8f5ad8:482d8792": 50,
  "11031:dd82fc39:f0b2410f": 51,
  "10975:9fa8738b:54cbad33": 51,
  "13536:fc19d7ae:b5d9a0ba": 52,
  "13833:af44210f:dcb1136d": 53,
  "3039:faf5be3c:137f4c8c": 54,
  "6463:3658f9b:15284c79": 55,
  "3833:79f6d06a:c659fd36": 56,
  "10800:53696331:ec19536f": 57,
  "10908:2484e4a3:8747aa07": 57,
  "10830:e0a3b6c8:2fc57b2a": 57,
  "10975:ed440197:39a51733": 57,
  "10811:2be27af6:eddab98e": 57,
  "10958:764f20bf:48186f05": 57,
  "10908:a29831f0:5a0cd464": 57,
  "4412:360320f1:e5c2aee5": 58,
  "4745:a19fbe4e:a53d80e8": 59,
  "6041:3c0ee472:a48b90d6": 60,
  "12935:3fa6c691:bfeee73b": 61,
  "2521:d3dff7db:c2ffa695": 62,
  "11363:8fe74eb4:730a776": 63
};

/** The original initialization keeps its actual callbacks and cue ids. Only
 * fresh, hydrated, visible documents release those original requests. A return
 * cancels this document's initialization, never invents a ready/play event. */
function prefix(assets: Record<string, string>, profile: EarlyProfile): string {
  return String.raw`
    ${CHECKPOINT_VALUE_CODEC}
    const earlyNativeTimeout=window.setTimeout.bind(window),earlyNativeClear=window.clearTimeout.bind(window);
    const earlyTimers=new Set();
    const setTimeout=(fn,delay,...args)=>{const id=earlyNativeTimeout(()=>{earlyTimers.delete(id);fn(...args);},delay);earlyTimers.add(id);return id;};
    const clearTimeout=id=>{earlyTimers.delete(id);earlyNativeClear(id);};
    const earlyOriginalNarrate=window.miraNarrate;
    const earlyPointers=new Set();
    document.addEventListener('pointerdown',event=>{window.miraActivityCheckpoint?.capture();earlyPointers.add(event.pointerId);},true);
    for(const type of ['pointerup','pointercancel'])document.addEventListener(type,event=>{earlyPointers.delete(event.pointerId);queueMicrotask(()=>window.miraActivityCheckpoint?.capture());},true);
    let earlyNarrationOpen=false,earlyNarrationQueue=[],earlyGeneration=0,earlyAfterCuePending=0,earlyAfterCueTicket=0,earlyWasRestored=false;
    let earlyObservedCues=new Set(),earlyLastObserved=null;
    const earlyPlayingCues=new Set(),earlyRequestedCues=new Map();
    window.addEventListener('mira-narration-state',event=>{const d=event.detail||{};
      if(typeof d.cueId!=='string'||earlyRequestedCues.get(d.cueId)!==earlyGeneration)return;
      if(d.status==='playing')earlyPlayingCues.add(d.cueId);
      if(d.status==='ready'&&earlyPlayingCues.delete(d.cueId)){earlyObservedCues.add(d.cueId);earlyLastObserved=d.cueId;}
      if(['error','missing','cancelled','hidden'].includes(d.status))earlyPlayingCues.delete(d.cueId);});
    const earlyOriginalAfterCue=window.miraAfterCue;
    const earlyOriginalCancelCue=window.miraCancelPendingCue;
    if(typeof earlyOriginalCancelCue==='function')window.miraCancelPendingCue=function(...args){earlyAfterCueTicket++;earlyAfterCuePending=0;return earlyOriginalCancelCue.apply(window,args);};
    if(typeof earlyOriginalAfterCue==='function')window.miraAfterCue=function(cue,callback,...args){
      const generation=earlyGeneration,ticket=++earlyAfterCueTicket;earlyAfterCuePending=1;
      return earlyOriginalAfterCue.call(window,cue,(...values)=>{if(generation!==earlyGeneration||ticket!==earlyAfterCueTicket)return;
        earlyAfterCuePending=0;return callback(...values);},...args);
    };
    window.miraNarrate=function(...args){
      if(earlyNarrationOpen){if(typeof args[0]==='string')earlyRequestedCues.set(args[0],earlyGeneration);return typeof earlyOriginalNarrate==='function'?earlyOriginalNarrate.apply(window,args):false;}
      return new Promise(resolve=>earlyNarrationQueue.push({args,resolve}));
    };
    function earlyBegin(){earlyNarrationOpen=true;const pending=earlyNarrationQueue;earlyNarrationQueue=[];
      for(const item of pending){try{if(typeof item.args[0]==='string')earlyRequestedCues.set(item.args[0],earlyGeneration);item.resolve(typeof earlyOriginalNarrate==='function'?earlyOriginalNarrate.apply(window,item.args):false);}catch(_){item.resolve(false);}}}
    function earlyCancel(){earlyGeneration++;earlyAfterCuePending=0;
      earlyPlayingCues.clear();earlyRequestedCues.clear();earlyPointers.clear();
      if(typeof window.miraCancelPendingCue==='function')window.miraCancelPendingCue();
      for(const id of earlyTimers)earlyNativeClear(id);earlyTimers.clear();
      // Unsent old initialization continuations must never resume after a
      // successful restore. Their original epochs/gates have just been cancelled.
      earlyNarrationOpen=true;earlyNarrationQueue=[];}
    const earlyAssets=${JSON.stringify(assets)};
    function earlyAssetKey(value){for(const[key,url]of Object.entries(earlyAssets))if(value===url)return key;
      if(typeof value==='string'&&value.includes('/api/classroom-media/')){const relative=value.slice(value.indexOf('/api/classroom-media/'));for(const[key,url]of Object.entries(earlyAssets))if(url===relative)return key;}
      if(typeof value==='string'&&value.startsWith('data:image/')){let hash=2166136261;for(let i=0;i<value.length;i++)hash=Math.imul(hash^value.charCodeAt(i),16777619)>>>0;
        const key='inline-'+value.length+'-'+hash.toString(16);earlyAssets[key]=value;return key;}return null;}
    const earlyNodes=new Map();
    function earlyIndexNodes(){for(const node of document.body?.querySelectorAll('*')||[]){
      if(['SCRIPT','STYLE','LINK','META'].includes(node.tagName))continue;
      if(!node.id||node.id.startsWith('mira-checkpoint-domain-')&&earlyNodes.has(node.id)&&earlyNodes.get(node.id)!==node&&earlyNodes.get(node.id).isConnected){const route=[];let current=node;while(current&&current!==document.body){route.push(Array.prototype.indexOf.call(current.parentElement?.children||[],current));current=current.parentElement;}
        let id='mira-checkpoint-domain-'+route.reverse().join('-');
        while(earlyNodes.has(id)&&earlyNodes.get(id)!==node&&earlyNodes.get(id).isConnected)id+='-999';
        node.id=id;}
      earlyNodes.set(node.id,node);
      if(node instanceof HTMLImageElement)earlyAssetKey(node.getAttribute('src')||node.src);
    }}
    earlyIndexNodes();
    const earlyTransientKeys=new Set(['epoch','expected','seenPlaying','advanceUsed','pending','pendingRound','drag','ghost','playingCard',
      'pointer','timer','animationFrame','renderTimeout','feedbackTimeout','hintTimeout','demoTimers','demoTimeout','demoInterval']);
    let earlyReferences=new Map(),earlyChoiceOrder=null,earlyPendingModel=null,earlySavedCards=null,earlyAlbumSlots=null;
    function earlyPack(value,depth=0){
      if(depth>10)throw new Error('checkpoint_depth');
      if(value instanceof HTMLImageElement&&!value.isConnected){const key=earlyAssetKey(value.getAttribute('src')||value.src);if(!key)throw new Error('checkpoint_image');return {earlyImage:key};}
      if(value instanceof Element){earlyIndexNodes();if(!value.id||!earlyNodes.has(value.id))throw new Error('checkpoint_reference');
        if(!earlyReferences.has(value.id)){
          const attrs={};for(const name of ['class','data-id','data-item','data-match','data-shape','data-slot-type','data-correct','data-index','data-pair','data-type','data-category','data-hanzi','data-cue','data-cue-id','data-value','data-kind','data-part','data-target','data-zone','data-var','aria-pressed']){
            let v=value.getAttribute(name);if(v!==null&&name==='class')v=v.split(/\s+/).filter(x=>!['dragging','speaking','playing','listening','busy'].includes(x)).join(' ');if(v!==null)attrs[name]=v;}
          const style={};for(const name of ['left','top','position','width','height','transform','opacity','display','visibility'])if(value.style?.[name])style[name]=value.style[name];
          const images=Array.from(value.querySelectorAll('img'),node=>earlyAssetKey(node.getAttribute('src')||node.src));
          const labels=Array.from(value.querySelectorAll('span,.hanzi,.label,.char-label,.sub-label'),node=>node.childElementCount===0?(node.textContent||'').slice(0,150):null);
          earlyReferences.set(value.id,{id:value.id,tag:value.tagName,parent:value.parentElement?.id||null,index:value.parentElement?Array.prototype.indexOf.call(value.parentElement.children,value):-1,attrs,style,images,labels});
        }
        return {earlyRef:value.id};}
      if(value instanceof Set)return new Set(Array.from(value,item=>earlyPack(item,depth+1)));
      if(value instanceof Map)return new Map(Array.from(value,([key,item])=>[key,earlyPack(item,depth+1)]));
      if(value instanceof NodeList||value instanceof HTMLCollection)return Array.from(value,item=>earlyPack(item,depth+1));
      if(Array.isArray(value))return value.map(item=>earlyPack(item,depth+1));
      if(value&&typeof value==='object'){
        const result={};for(const key of Object.keys(value)){if(earlyTransientKeys.has(key))continue;
          if(typeof value[key]==='function')throw new Error('checkpoint_callback');result[key]=earlyPack(value[key],depth+1);}return result;}
      if(typeof value==='string'){const asset=earlyAssetKey(value);if(asset)return {earlyAsset:asset};}
      return value;
    }
    function earlyUnpack(value){
      if(value&&typeof value==='object'){
        if(Object.hasOwn(value,'earlyRef')){if(!checkpointExact(value,['earlyRef'])||!earlyNodes.has(value.earlyRef))throw new Error('checkpoint_reference');return earlyNodes.get(value.earlyRef);}
        if(Object.hasOwn(value,'earlyAsset')){if(!checkpointExact(value,['earlyAsset'])||!Object.hasOwn(earlyAssets,value.earlyAsset))throw new Error('checkpoint_asset');return earlyAssets[value.earlyAsset];}
        if(Object.hasOwn(value,'earlyImage')){if(!checkpointExact(value,['earlyImage'])||!Object.hasOwn(earlyAssets,value.earlyImage))throw new Error('checkpoint_image');const image=new Image();image.src=earlyAssets[value.earlyImage];return image;}
        if(value instanceof Set)return new Set(Array.from(value,earlyUnpack));
        if(value instanceof Map)return new Map(Array.from(value,([key,item])=>[key,earlyUnpack(item)]));
        if(Array.isArray(value))return value.map(earlyUnpack);
        return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,earlyUnpack(item)]));
      }return value;
    }
    const earlyFutureIds=new Set(['item-pencil','item-eraser','item-ruler','item-book','pencilcase','pencilcase-seq','book-card','person-liftLeg','person-sitStraight','person-stand','card-slot-0','card-slot-1','card-slot-2']);
    const earlyKnownId=id=>typeof id==='string'&&(earlyNodes.has(id)||earlyFutureIds.has(id)||/^mira-checkpoint-domain-(?:\d{1,3}-){0,18}\d{1,3}$/.test(id));
    function earlyValidReferences(refs,resolved=false){
      if(!Array.isArray(refs))return false;
      const parents=new Map(refs.map(ref=>[ref?.id,ref?.parent]));
      for(const ref of refs){const visited=new Set([ref?.id]);let parent=ref?.parent;
        while(parent!==null&&parents.has(parent)){if(visited.has(parent))return false;visited.add(parent);parent=parents.get(parent);}}
      return Array.isArray(refs)&&refs.length<=128&&new Set(refs.map(ref=>ref.id)).size===refs.length&&refs.every(ref=>
        checkpointExact(ref,['id','tag','parent','index','attrs','style','images','labels'])&&Number.isInteger(ref.index)&&ref.index>=-1&&ref.index<=2000&&earlyKnownId(ref.id)&&['BUTTON','DIV','SPAN'].includes(ref.tag)
        &&(!resolved||earlyNodes.has(ref.id))&&(!earlyNodes.has(ref.id)||ref.tag===earlyNodes.get(ref.id).tagName)
        &&(ref.parent===null||earlyKnownId(ref.parent)&&ref.parent!==ref.id&&(!resolved||earlyNodes.has(ref.parent))
          &&(!earlyNodes.has(ref.id)||!earlyNodes.has(ref.parent)||!earlyNodes.get(ref.id).contains(earlyNodes.get(ref.parent))))&&checkpointPlain(ref.attrs)&&checkpointPlain(ref.style)
        &&Object.entries(ref.attrs).every(([key,value])=>['class','data-id','data-item','data-match','data-shape','data-slot-type','data-correct','data-index','data-pair','data-type','data-category','data-hanzi','data-cue','data-cue-id','data-value','data-kind','data-part','data-target','data-zone','data-var','aria-pressed'].includes(key)&&typeof value==='string'&&value.length<500)
        &&Object.entries(ref.style).every(([key,value])=>['left','top','position','width','height','transform','opacity','display','visibility'].includes(key)&&typeof value==='string'&&value.length<150)
        &&Array.isArray(ref.images)&&ref.images.length<=32&&ref.images.every(key=>key===null||Object.hasOwn(earlyAssets,key))
        &&Array.isArray(ref.labels)&&ref.labels.length<=12&&ref.labels.every(text=>text===null||typeof text==='string'&&text.length<=150));
    }
    // These inventories contain typed heterogeneous card records and tuples.
    // The profile validates references/assets separately; domain values retain
    // their exact named fields and scalar kinds without sample[0] inference.
    const earlyShapeArrayLimit=${profile.archive ? 30000 : 512};
    function earlyDomainShape(value,sample){
      if(sample===null)return value===null||['string','number','boolean'].includes(typeof value)
        ||checkpointPlain(value)&&(Object.keys(value).length===1&&['earlyRef','earlyAsset','earlyImage'].some(key=>Object.hasOwn(value,key))
          ||checkpointExact(value,['world','bird','rabbit','active']));
      if(sample instanceof Set)return value instanceof Set;
      if(sample instanceof Map)return value instanceof Map;
      if(Array.isArray(sample))return Array.isArray(value)&&value.length<=earlyShapeArrayLimit
        &&(!sample.length||value.every(item=>sample.some(example=>earlyDomainShape(item,example))));
      if(checkpointPlain(sample)){if(Object.keys(sample).length===0)return checkpointPlain(value)&&Object.keys(value).length<=128
        &&Object.values(value).every(item=>item===null||['string','number','boolean'].includes(typeof item));
        return checkpointExact(value,Object.keys(sample))&&Object.keys(sample).every(key=>earlyDomainShape(value[key],sample[key]));}
      return typeof value===typeof sample;
    }
    function earlyApplyReferences(refs){for(const ref of refs.slice().sort((a,b)=>String(a.parent).localeCompare(String(b.parent))||a.index-b.index)){const node=earlyNodes.get(ref.id);if(!node)continue;
      for(const[key,value]of Object.entries(ref.attrs))node.setAttribute(key,value);
      for(const key of ['left','top','position','width','height','transform','opacity','display','visibility'])if(node.style)node.style[key]=ref.style[key]||'';
      const images=Array.from(node.querySelectorAll('img'));ref.images.forEach((key,index)=>{if(key&&images[index])images[index].src=earlyAssets[key];});
      const labels=Array.from(node.querySelectorAll('span,.hanzi,.label,.char-label,.sub-label'));ref.labels.forEach((text,index)=>{if(text!==null&&labels[index]?.childElementCount===0)labels[index].textContent=text;});
      if(ref.parent===null){if(node.isConnected)node.remove();}else{const parent=earlyNodes.get(ref.parent);if(parent&&parent.children[ref.index]!==node)parent.insertBefore(node,parent.children[ref.index]||null);}
    }}
  `;
}

function contract(profile: EarlyProfile, program: string): string {
  return `\n/* mira-activity-checkpoint-adapter:early-chinese:v1 */\n(function(){
    ${PROFILE_CHECKPOINT_RUNTIME.replace(CHECKPOINT_VALUE_CODEC, '')}
    function installAfterAuthoredLoad(){
    earlyIndexNodes();${profile.setup ?? ''}
    const readDomain=()=>{earlyIndexNodes();earlyReferences=new Map();const domain=${profile.read};
      ${profile.rendererOwnsView ? 'const images=[];' : `for(const node of document.querySelectorAll('.card,.card-slot,.option-card,.stroke-card,.drop-slot,.item-card,.nature-card,.draggable-card,.drag-card,.drag-item,.word-card,.choice-card,.person,[data-slot],[data-kind]'))earlyPack(node);
      const images=Array.from(document.querySelectorAll('img[id]')).filter(node=>!node.id.startsWith('mira-checkpoint-domain-')).map(node=>[node.id,earlyAssetKey(node.getAttribute('src')||node.src)]).filter(pair=>pair[1]!==null);`}
      return {domain,references:Array.from(earlyReferences.values()),images,gate:window.miraPageCheckpointGate?.capture()??null};};
    const initialDomain=readDomain();
    const writeDomain=packet=>{earlyIndexNodes();const values=earlyUnpack(packet.domain);${profile.write}earlyApplyReferences(packet.references);
      for(const[id,key]of packet.images){const node=earlyNodes.get(id);if(node instanceof HTMLImageElement)node.src=earlyAssets[key];}};
    installCheckpointProfile({schema:${JSON.stringify('mira.activity-checkpoint.early-chinese.' + program + '.v1')},
      archive:${profile.archive === true},
      ids:${profile.rendererOwnsView ? '[]' : "Array.from(earlyNodes.keys()).filter(id=>!id.startsWith('mira-checkpoint-domain-')||/BUTTON|INPUT/.test(earlyNodes.get(id)?.tagName)).slice(0,80)"},
      read:readDomain,write:writeDomain,
      shape:packet=>earlyDomainShape(packet.domain,initialDomain.domain),
      validate:packet=>{earlyIndexNodes();if(!checkpointExact(packet,['domain','references','images','gate'])||!earlyValidReferences(packet.references)
        ||!Array.isArray(packet.images)||packet.images.length>128||!packet.images.every(pair=>Array.isArray(pair)&&pair.length===2&&earlyKnownId(pair[0])&&(!earlyNodes.has(pair[0])||pair[0].startsWith('mira-checkpoint-domain-')||earlyNodes.get(pair[0]) instanceof HTMLImageElement)&&Object.hasOwn(earlyAssets,pair[1]))
        ||!checkpointExact(packet.domain,Object.keys(initialDomain.domain)))return false;
        if(packet.gate!==null&&(!window.miraPageCheckpointGate||!checkpointExact(packet.gate,['admitted','last'])||typeof packet.gate.admitted!=='boolean'
          ||!(packet.gate.last===null||typeof packet.gate.last==='string'&&packet.gate.last.length<200)))return false;
        if((packet.gate===null)!==(initialDomain.gate===null))return false;
        let values;try{values=earlyUnpack(packet.domain);}catch(_){return false;}${profile.validate}return true;},
      render:()=>{${profile.render}},after:packet=>{earlyIndexNodes();if(!earlyValidReferences(packet.references,true))throw new Error('checkpoint_unresolved_reference');
        for(const id of earlyTimers)earlyNativeClear(id);earlyTimers.clear();
        if(packet.gate!==null)window.miraPageCheckpointGate.restore(packet.gate);earlyWasRestored=true;${profile.after}},
      cancel:()=>{earlyCancel();${profile.cancel}},
      quiet:value=>{earlyWasRestored=value;window.miraPageCheckpointGate?.quiet(value);},
      stable:()=>earlyPointers.size===0&&earlyAfterCuePending===0&&earlyTimers.size===0&&(window.miraPageCheckpointGate?.stable()??true)&&(${profile.stable}),begin:()=>earlyBegin()
    });
    }
    // Original DOMContentLoaded/load initializers build the legal first world.
    // Seed the settled snapshot after them; returning snapshots then cannot be
    // overwritten by a late initializer or inherit an empty reference table.
    if(document.readyState==='complete')installAfterAuthoredLoad();
    else window.addEventListener('load',installAfterAuthoredLoad,{once:true});
  })();\n`;
}

export function patchEarlyChineseActivityCheckpointAdapters(html: string): string {
  if (html.includes('window.miraActivityCheckpoint')) return html;
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
    .filter(match => !/\bsrc\s*=/.test(match[1]) && !/application\/json/.test(match[1]));
  for (const script of scripts) {
    const program = signature(script[2]), profile = EARLY_PROFILES[REVIEWED_EARLY_PROGRAMS[program]];
    if (!profile || !script[2].endsWith(profile.tail)) continue;
    const assets: Record<string, string> = {};
    for (const value of html.matchAll(/\/api\/classroom-media\/[A-Za-z0-9_./-]+/g)) assets[signature(value[0])] = value[0];
    let authored = script[2], validEdits = true;
    for (const [before, after, count] of profile.edits ?? []) {
      if (authored.split(before).length !== count + 1) { validEdits = false; break; }
      authored = authored.split(before).join(after);
    }
    if (!validEdits) continue;
    const insertion = authored.length - profile.tail.length;
    let opening = 0;
    if (profile.openingAnchor) {
      let index = -1;
      for (let count = 0; count <= profile.openingOccurrence; count++) index = authored.indexOf(profile.openingAnchor, index + 1);
      if (index < 0) continue;
      opening = index + profile.openingAnchor.length;
    }
    // Registry recipes identify the exact original lexical block. No source,
    // callbacks, HTML or constructor is read from a learner snapshot.
    const content = authored.slice(0, opening) + prefix(assets, profile) + authored.slice(opening, insertion)
      + contract(profile, program) + authored.slice(insertion);
    let result = html.slice(0, script.index) + script[0].replace(script[2], () => content)
      + html.slice(script.index! + script[0].length);
    const gates = scripts.filter(match => /\bid=["']mira-page-narration-gate["']/.test(match[1]));
    for (const gate of gates) {
      const patched = patchEarlyPageGate(gate[2]);
      if (patched === null) return html;
      result = result.replace(gate[0], () => gate[0].replace(gate[2], () => patched));
    }
    return result;
  }
  return html;
}
