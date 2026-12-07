import { PROFILE_CHECKPOINT_RUNTIME } from './activity-checkpoint-profile';

type Profile = {
  signature: string;
  anchor: string;
  read: string;
  write: string;
  cancel: string;
  render: string;
  validate: string;
  begin?: string;
  after?: string;
  stable?: string;
  setup?: string;
  quiet?: string;
  archive?: boolean;
  ids: string[];
};

const COMPOSITION_STATE = `Object.fromEntries(Object.entries(state).filter(([key])=>!['active','failed','sequence','epoch','audioUnsafe','orphanCue'].includes(key)))`;
const COMPOSITION_CANCEL = `cancel('checkpoint-restore');state.active=null;state.failed=null;state.sequence=null;state.audioUnsafe=false;state.orphanCue=null;`;
const integer = `const integer=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;`;
const quietFunction=(name:string)=>({setup:`let checkpointQuiet=false;const checkpointOriginalQuietFunction=${name};${name}=function(...args){if(checkpointQuiet)return false;return checkpointOriginalQuietFunction(...args);};`,quiet:'checkpointQuiet=value;'});

/** This exact greeting program allocates monotonically increasing callback
 * tickets and has only one active narration epoch. A watermark keeps every old
 * settled ticket idempotent without retaining an unbounded Set of integers. */
export const CHECKPOINT_GREETING_BOUNDS = String.raw`
  let checkpointCommittedHigh=0,checkpointAppliedHigh=0;
  function checkpointBoundTickets(set,readHigh,writeHigh){
    const has=Set.prototype.has,add=Set.prototype.add,clear=Set.prototype.clear;
    set.has=function(id){return Number.isSafeInteger(id)&&id>0&&id<=readHigh()||has.call(this,id);};
    set.add=function(id){if(Number.isSafeInteger(id)&&id>readHigh())writeHigh(id);
      add.call(this,id);while(this.size>128)this.delete(this.values().next().value);return this;};
    set.clear=function(){writeHigh(0);return clear.call(this);};
    for(const id of set)if(Number.isSafeInteger(id)&&id>readHigh())writeHigh(id);
    while(set.size>128)set.delete(set.values().next().value);
  }
  checkpointBoundTickets(committed,()=>checkpointCommittedHigh,value=>checkpointCommittedHigh=value);
  checkpointBoundTickets(appliedOperations,()=>checkpointAppliedHigh,value=>checkpointAppliedHigh=value);
  const checkpointGreetingRender=render;
  render=function(...args){if(history.length>64)history.splice(0,history.length-64);return checkpointGreetingRender(...args);};
`;

/** The five composition/creation programs have separate, fully validated
 * teacher-assistance APIs. Continuity restores their original child-owned
 * drafts instead of invoking those assistance APIs or invalidating the work. */
const COMPOSITION: Omit<Profile, 'signature' | 'anchor'>[] = [
  {
    read: `({state:${COMPOSITION_STATE},drafts})`,
    write: `Object.assign(state,values.state);for(const word of WORDS)drafts[word]=values.drafts[word];`,
    cancel: COMPOSITION_CANCEL, render: 'render();',
    ids: ['feedback-area', 'feedback-picture'],
    begin: `cancel('checkpoint-fresh');state.audioUnsafe=false;state.orphanCue=null;request(cue('intro'),'instructions');`,
    validate: `${integer}
      const s=values.state;
      if(!keys(s,['word','selected','selectedSlot','mode','swapFrom','breakpoint','refOpen','inspected','origin'])
        ||!WORDS.includes(s.word)||!(s.selected===null||PIECES.includes(s.selected))
        ||![null,'takeback','swap'].includes(s.mode)||typeof s.refOpen!=='boolean'
        ||!['selectedSlot','swapFrom','breakpoint'].every(k=>s[k]===null||integer(s[k],0,2))
        ||!(s.inspected===null||PIECES.includes(s.inspected))||!['child-editable','external-assisted'].includes(s.origin)
        ||!keys(values.drafts,WORDS))return false;
      for(const word of WORDS){const d=values.drafts[word];
        if(!keys(d,['slots','history','helpSources','listened','revision','saved'])||!validSlots(d.slots)
          ||!Array.isArray(d.history)||d.history.length>12||!d.history.every(validSlots)
          ||!validSources(d.helpSources)||typeof d.listened!=='boolean'||!integer(d.revision,0,1000000000)||!validSaved(d.saved))return false;
        if(d.saved?.verified&&!d.saved.slots.every((p,i)=>p===TARGETS[WORDS.indexOf(word)].components[i]))return false;
      }return true;`,
  },
  {
    read: `({state:{...${COMPOSITION_STATE},cursor:null}})`, write: 'Object.assign(state,values.state);',
    cancel: COMPOSITION_CANCEL, render: 'render();', ids: ['statusMessage'],
    begin: `cancel();state.audioUnsafe=false;state.orphanCue=null;begin({ids:[cue('intro'),cue('how'),cue('replay-how')],index:0,purpose:'instructions'});`,
    validate: `${integer}const s=values.state;
      if(!keys(s,['rows','held','selection','group','nextId','history','help','saved','heard','revision','cursor','inspected','showHelp','origin'])
        ||!integer(s.group,0,GROUPS.length-1)||!validRows(s.rows,s.held)||!integer(s.nextId,1,1000000000)
        ||!validFlags(s.help)||!integer(s.revision,0,1000000000)||typeof s.showHelp!=='boolean'
        ||!['child-editable','external-assisted'].includes(s.origin)
        ||!Array.isArray(s.history)||s.history.length>12||!s.history.every(h=>keys(h,['rows','held'])&&validRows(h.rows,h.held))
        ||!Array.isArray(s.saved)||s.saved.length!==2||!s.saved.every(validVersion)
        ||!Array.isArray(s.heard)||s.heard.length!==2||!s.heard.every(x=>x===null||typeof x==='string'&&x.length<1000))return false;
      const items=[...s.rows.flat(),s.held,...s.history.flatMap(h=>[...h.rows.flat(),h.held]),...s.saved.flatMap(v=>v?v.row:[])].filter(Boolean);
      if(items.some(item=>item.id>=s.nextId))return false;
      if(s.selection!==null&&(!keys(s.selection,['syllable','heard'])||!WORDS.includes(s.selection.syllable)||typeof s.selection.heard!=='boolean'))return false;
      if(s.cursor!==null||!(s.inspected===null||WORDS.includes(s.inspected)))return false;
      return true;`,
  },
  {
    read: `({state:${COMPOSITION_STATE}})`, write: 'Object.assign(state,values.state);',
    cancel: COMPOSITION_CANCEL, render: 'render();', ids: ['feedback-area', 'feedback-picture'],
    begin: `cancel();state.audioUnsafe=false;state.orphanCue=null;request(cue('intro'),'instructions');`,
    validate: `${integer}const s=values.state;return keys(s,['pieces','history','selected','problem','reason','revision','helpSources','referenceOpen','heard','verified','feedbackComplete'])
      &&validPieces(s.pieces)&&Array.isArray(s.history)&&s.history.length<=12&&s.history.every(validPieces)
      &&validSources(s.helpSources)&&integer(s.revision,0,1000000000)&&[null,0,1].includes(s.selected)
      &&['referenceOpen','heard','verified','feedbackComplete'].every(key=>typeof s[key]==='boolean')
      &&(s.problem===null||integer(s.problem,0,1))&&(s.reason===null||typeof s.reason==='string'&&s.reason.length<100);`,
  },
  {
    read: `({state:${COMPOSITION_STATE}})`, write: 'Object.assign(state,values.state);',
    cancel: COMPOSITION_CANCEL, render: 'render();', ids: ['p14Status'],
    begin: `cancel();state.audioUnsafe=false;state.orphanCue=null;begin({ids:[cue('intro'),cue('how'),cue('versions-how'),cue('replay-how')],index:0,purpose:'instructions'});`,
    validate: `${integer}const s=values.state;
      if(!keys(s,['world','selected','nextId','history','versions','help','revision','versionHowHeard','origin'])
        ||!validWorld(s.world)||!validVersions(s.versions)||!validHelp(s.help)
        ||!integer(s.nextId,1,1000000000)||!integer(s.revision,0,1000000000)||typeof s.versionHowHeard!=='boolean'
        ||!['child-editable','external-assisted'].includes(s.origin)
        ||!(s.selected===null||s.world.objects.some(o=>o.id===s.selected))
        ||!Array.isArray(s.history)||s.history.length>12||!s.history.every(h=>keys(h,['world','versions'])&&validWorld(h.world)&&validVersions(h.versions)))return false;
      return [...s.world.objects,...s.versions.flatMap(v=>v?v.world.objects:[]),...s.history.flatMap(h=>[...h.world.objects,...h.versions.flatMap(v=>v?v.world.objects:[])])].every(o=>o.id<s.nextId);`,
  },
  {
    read: `({state:${COMPOSITION_STATE}})`, write: 'Object.assign(state,values.state);',
    cancel: COMPOSITION_CANCEL, render: 'render();', ids: ['p17Status'],
    begin: `cancel();state.audioUnsafe=false;state.orphanCue=null;begin([cue('intro'),cue('how'),cue('replay-how')],'instructions');`,
    validate: `${integer}const s=values.state;return keys(s,['positions','selected','history','helpSources','revision','verified','breakpoint','lastCue'])
      &&validPositions(s.positions)&&(s.selected===null||IDS.includes(s.selected))
      &&Array.isArray(s.history)&&s.history.length<=24&&s.history.every(validPositions)
      &&keys(s.helpSources,['help','external'])&&Object.values(s.helpSources).every(v=>typeof v==='boolean')
      &&integer(s.revision,0,1000000000)&&typeof s.verified==='boolean'
      &&(s.breakpoint===null||IDS.includes(s.breakpoint))&&Object.hasOwn(TEXT,s.lastCue);`,
  },
];

// Program seals and lexical insertion anchors are filled from immutable source
// variants below; no course title/id or untrusted author assertion opts in.
const REVIEWED_PROFILES: Profile[] = [
  {...COMPOSITION[0],stable:"state.active===null",signature:"22378:e28f5a99:29784787",anchor:"})();"},
  {...COMPOSITION[1],stable:"state.active===null",signature:"19912:cb0caab1:31134daf",anchor:"})();"},
  {...COMPOSITION[2],stable:"state.active===null",signature:"13928:361b9bc6:a89f1b14",anchor:"})();"},
  {...COMPOSITION[3],stable:"state.active===null",signature:"19899:503d3e23:79b8a601",anchor:"})();"},
  {...COMPOSITION[4],stable:"state.active===null",signature:"14787:a13dfdc1:b4fbf0cf",anchor:"})();"}
];

type Program = { signature: string; anchor: string; constants: string[] };
const PROGRAMS: Record<number, Program> = {
  57:{"signature": "1716661:cde44e5e:e7b0d566", "anchor": "frame();\n}catch", "constants": ["state"]},
  "19": {
    "signature": "23963:8a750a25:79191f9d",
    "anchor": "",
    "constants": [
      "cueText",
      "rounds",
      "art",
      "state",
      "$",
      "safe",
      "round"
    ]
  },
  "20": {
    "signature": "3020:8bc08392:ccfac7d6",
    "anchor": "",
    "constants": [
      "cueText",
      "state"
    ]
  },
  "21": {
    "signature": "9137:5ebb6d86:d56ba5a4",
    "anchor": "})();",
    "constants": [
      "$",
      "media",
      "cast",
      "lines",
      "orders"
    ]
  },
  "22": {
    "signature": "13974:54a56627:9eac8771",
    "anchor": "})();",
    "constants": [
      "$",
      "media",
      "cast",
      "lines",
      "wrong",
      "props"
    ]
  },
  "23": {
    "signature": "8526:5ddb5607:2f7e36ab",
    "anchor": "})();",
    "constants": [
      "world",
      "flower",
      "status",
      "bubble",
      "line",
      "loop",
      "ring",
      "passTray",
      "responseTray",
      "nextTray",
      "actors",
      "names",
      "labels",
      "positions",
      "cue",
      "pose",
      "pct"
    ]
  },
  "24": {
    "signature": "13603:9bfc5699:fdaf8629",
    "anchor": "})();",
    "constants": [
      "world",
      "status",
      "bubble",
      "gaze",
      "nameLine",
      "breakMark",
      "tag",
      "tray",
      "actors",
      "phaseOrder",
      "newChoiceOrder",
      "cue",
      "narrate",
      "pose",
      "pct",
      "ICON",
      "LABEL",
      "SOUND_ICON",
      "ACTION_CUE"
    ]
  },
  "25": {
    "signature": "5003:72921f75:a270c39d",
    "anchor": "})();",
    "constants": [
      "narrate",
      "mix",
      "world",
      "alex",
      "lily",
      "ab",
      "lb",
      "status",
      "sayButton",
      "choices",
      "phrases",
      "pose"
    ]
  },
  "26": {
    "signature": "4667:c383888a:aa3205a0",
    "anchor": "})();",
    "constants": [
      "narrate",
      "mix",
      "people",
      "emitters",
      "status",
      "line",
      "bubble",
      "text",
      "pose",
      "lock"
    ]
  },
  "27": {
    "signature": "7448:582a2e8:8637be86",
    "anchor": "})();",
    "constants": [
      "narrate",
      "mix",
      "world",
      "alex",
      "lily",
      "status",
      "layer",
      "choices",
      "add",
      "phrases",
      "actor",
      "pose",
      "speak",
      "save"
    ]
  },
  "28": {
    "signature": "9885:a4adff10:657215e2",
    "anchor": "})();",
    "constants": [
      "$",
      "people",
      "questions",
      "portraits",
      "outcomes",
      "questionOrders",
      "gate"
    ]
  },
  "29": {
    "signature": "10843:d1c2aefa:1299910e",
    "anchor": "})();",
    "constants": [
      "$",
      "people",
      "times",
      "greetingOrders",
      "portraits",
      "world",
      "gate"
    ]
  },
  "30": {
    "signature": "183963:a08899b9:6ed6865b",
    "anchor": "})();",
    "constants": [
      "SRC",
      "el",
      "cues",
      "can",
      "narrationGate",
      "maskProvenance",
      "plantBits"
    ]
  },
  "31": {
    "signature": "9635:2f96c7a4:2596e0f8",
    "anchor": "})();",
    "constants": [
      "PLANTS",
      "cueList",
      "rounds",
      "features",
      "shapeOf",
      "shapeCue",
      "el",
      "can",
      "narrationGate"
    ]
  },
  "32": {
    "signature": "11800:7ca9cdd:1fe227bb",
    "anchor": "})();",
    "constants": [
      "SRC",
      "el",
      "copy",
      "cues",
      "can",
      "narrationGate"
    ]
  },
  "33": {
    "signature": "9320:afbaed67:301e050f",
    "anchor": "})();",
    "constants": [
      "PLANTS",
      "FEATURES",
      "el",
      "cues",
      "can",
      "narrationGate"
    ]
  },
  "34": {
    "signature": "15502:e7f28e0f:ce31b001",
    "anchor": "})();",
    "constants": [
      "$",
      "world",
      "tools",
      "cues",
      "text",
      "blank",
      "save",
      "ellipse",
      "shapes",
      "footprint",
      "icon"
    ]
  },
  "35": {
    "signature": "11661:62ae4c3c:18e8d022",
    "anchor": "})();",
    "constants": [
      "$",
      "svg",
      "cues",
      "save",
      "remember",
      "speaker"
    ]
  },
  "36": {
    "signature": "13682:3d1d7be0:edfb587a",
    "anchor": "})();",
    "constants": [
      "$",
      "svg",
      "cues",
      "FACE",
      "save",
      "remember"
    ]
  },
  "37": {
    "signature": "11100:e0c49e01:555a2cb9",
    "anchor": "})();",
    "constants": [
      "MODE",
      "cueMap",
      "$",
      "svg",
      "tools",
      "choices",
      "status",
      "snapshots",
      "icon",
      "START",
      "domain"
    ]
  },
  "38": {
    "signature": "12971:a0509a8f:36a69fb9",
    "anchor": "})();",
    "constants": [
      "MODE",
      "cueMap",
      "$",
      "svg",
      "tools",
      "choices",
      "status",
      "snapshots",
      "icon",
      "START",
      "domain"
    ]
  },
  "39": {
    "signature": "6197:6523bdc8:5b5d2b4",
    "anchor": "})();",
    "constants": [
      "TASK",
      "ASSETS",
      "$",
      "icons",
      "fish",
      "positions"
    ]
  },
  "40": {
    "signature": "5518:1a80d0ef:1c43225d",
    "anchor": "})();",
    "constants": [
      "TASK",
      "ASSETS",
      "$",
      "icons",
      "parts"
    ]
  },
  "41": {
    "signature": "6062:65e8d59e:58782aa4",
    "anchor": "})();",
    "constants": [
      "TASK",
      "ASSETS",
      "$",
      "icons"
    ]
  },
  "42": {
    "signature": "8481:dd254a87:d3489221",
    "anchor": "})();",
    "constants": [
      "world",
      "flower",
      "status",
      "bubble",
      "line",
      "loop",
      "ring",
      "passTray",
      "responseTray",
      "nextTray",
      "actors",
      "names",
      "labels",
      "positions",
      "cue",
      "pose",
      "pct"
    ]
  },
  "43": {
    "signature": "13361:ee84f351:3392b8f9",
    "anchor": "})();",
    "constants": [
      "world",
      "status",
      "bubble",
      "gaze",
      "nameLine",
      "breakMark",
      "tag",
      "tray",
      "actors",
      "phaseOrder",
      "newChoiceOrder",
      "cue",
      "narrate",
      "pose",
      "pct",
      "ICON",
      "LABEL",
      "SOUND_ICON",
      "ACTION_CUE"
    ]
  },
  "44": {
    "signature": "5880:320047a7:8c4f0b1f",
    "anchor": "})();",
    "constants": [
      "TASK",
      "ASSETS",
      "$",
      "icons",
      "fish",
      "positions"
    ]
  },
  "45": {
    "signature": "5518:1a80d0ef:1c43225d",
    "anchor": "})();",
    "constants": [
      "TASK",
      "ASSETS",
      "$",
      "icons",
      "parts"
    ]
  },
  "46": {
    "signature": "6062:65e8d59e:58782aa4",
    "anchor": "})();",
    "constants": [
      "TASK",
      "ASSETS",
      "$",
      "icons"
    ]
  },
  "47": {
    "signature": "12464:95d9e658:719e3a2",
    "anchor": "})();",
    "constants": [
      "ids",
      "cues",
      "cueText",
      "cards",
      "pics",
      "$",
      "initial"
    ]
  },
  "48": {
    "signature": "12467:f6f8cea:f99672b0",
    "anchor": "})();",
    "constants": [
      "$",
      "segmentIds",
      "segmentData",
      "cueText",
      "pictures",
      "emptyDomain"
    ]
  },
  "49": {
    "signature": "12132:c10a54e9:f8a5c87",
    "anchor": "})();",
    "constants": [
      "$",
      "root",
      "PHRASES",
      "phraseById",
      "appliedOperations",
      "narrationGate"
    ]
  },
  "50": {
    "signature": "8308:c8d4a791:cea31023",
    "anchor": "",
    "constants": [
      "people",
      "state",
      "cards",
      "status",
      "narrationGate"
    ]
  },
  "51": {
    "signature": "12316:58df8f62:cc63f81e",
    "anchor": "",
    "constants": [
      "media",
      "people",
      "phrases",
      "state",
      "sequence",
      "narrationGate"
    ]
  }
};

function bindingWriter(index: number, fields: string[]) {
  const program = PROGRAMS[index];
  if (!program) throw new Error('Missing reviewed checkpoint program');
  return fields.map(name => program.constants.includes(name)
    ? `if(${name} instanceof Set){${name}.clear();for(const item of values.${name})${name}.add(item);}
       else if(${name} instanceof Map){${name}.clear();for(const pair of values.${name})${name}.set(pair[0],pair[1]);}
       else if(Array.isArray(${name})){${name}.splice(0,${name}.length,...values.${name});}
       else{for(const key of Object.keys(${name}))delete ${name}[key];Object.assign(${name},values.${name});}`
    : `${name}=values.${name};`).join('\n');
}

function bindingsProfile(index: number, fields: string[], options: Partial<Profile> & { render: string; cancel: string }) {
  const program = PROGRAMS[index];
  const write = bindingWriter(index, fields);
  REVIEWED_PROFILES.push({ signature: program.signature, anchor: program.anchor,
    read: `({${fields.join(',')}})`, write, ids: [], validate: 'return true;',
    archive: [21,22,24,28,29,30,31,32,33,39,40,43,44,45,47,48].includes(index), ...options });
}

/** Gate callbacks remain private and ephemeral. A settled snapshot records the
 * cue identity for explicit, read-only replay, never the original callback. */
function gateProfile(index: number, fields: string[], options: Partial<Profile> & { render: string }, gateName = 'narrationGate') {
  bindingsProfile(index, fields, {
    cancel: 'checkpointProfileGate.cancel(false);', stable: '!checkpointProfileGate.snapshot().busy', ...options,
    setup: `const checkpointProfileGate=${gateName};let checkpointReplayCue=checkpointProfileGate.snapshot().pendingCue||null;
      const checkpointCueIds=new Set(JSON.parse(document.getElementById('mira-narration-cues').textContent).cues.map(item=>item.id));
      const checkpointOriginalRequest=checkpointProfileGate.request;
      checkpointProfileGate.request=function(cue,...args){checkpointReplayCue=cue;return checkpointOriginalRequest(cue,...args);};
      ${options.setup ?? ''}`,
    read: options.read ? options.read.replace(/\}\)$/, ',checkpointReplayCue})') : `({${fields.join(',')},checkpointReplayCue})`,
    write: (options.write ?? bindingWriter(index, fields)) + '\ncheckpointReplayCue=values.checkpointReplayCue;',
    validate: `if(values.checkpointReplayCue!==null&&!checkpointCueIds.has(values.checkpointReplayCue))return false;${options.validate ?? 'return true;'}`,
    after: `const replay=document.getElementById('replay');if(replay&&checkpointReplayCue){replay.disabled=false;replay.onclick=()=>checkpointProfileGate.request(checkpointReplayCue,{});}${options.after ?? ''}`,
  });
}

bindingsProfile(19, ['state', 'currentCue'], {
  cancel: 'drag?.clone?.remove();drag=null;', render: 'render();renderCollection();', ids: ['note'],
  validate: `const s=values.state;return Number.isInteger(s.roundIndex)&&s.roundIndex>=0&&s.roundIndex<rounds.length
    &&['tap','tapMatched','drag','placed','complete'].includes(s.phase)&&typeof s.armed==='boolean'
    &&s.revealedCollection.every(id=>Object.hasOwn(art,id))&&(!values.currentCue||Object.hasOwn(cueText,values.currentCue));`,
});
bindingsProfile(20, ['state', 'currentCue'], {
  cancel: '', ids: ['note'],
  render: `document.querySelectorAll('[data-shape]').forEach(node=>node.classList.toggle('selected',state.observedShapeIds.includes(node.dataset.shape)));showCue(currentCue);`,
  validate: `return ['observe_life','finished'].includes(values.state.sceneStateId)&&typeof values.state.finished==='boolean'
    &&values.state.observedShapeIds.every(id=>['sphere','cube','cylinder','cuboid'].includes(id))
    &&(!values.currentCue||Object.hasOwn(cueText,values.currentCue));`,
});
for (const index of [21, 22]) bindingsProfile(index, ['state'], {
  ...quietFunction('narrate'),
  read: '({state,viewData:{line:view.line,showWorks:view.showWorks,role:view.role||null}})',
  write: 'state=values.state;Object.assign(view,values.viewData);everVisible=true;resumeWhenVisible=false;',
  cancel: 'cancel(false);lastOperation=null;view.waiting=!parentVisible||document.hidden;', render: 'render();',
  after: `view.busy=false;view.error=false;view.speaking=false;view.waiting=!parentVisible||document.hidden;
    lastOperation=()=>narrate(${index === 21 ? "'p3-intro'" : 'prompt()'});render();`,
  stable: '!view.busy',
  begin: 'if(parentVisible&&!pending){everVisible=true;resumeWhenVisible=false;view.error=false;view.waiting=false;lastOperation?.();}',
  validate: `const s=values.state;return Number.isInteger(s.voiceRound)&&s.voiceRound>=0&&s.voiceRound<=1000000000
    &&(values.viewData.line===null||typeof values.viewData.line==='string')&&typeof values.viewData.showWorks==='boolean'
    &&${index === 21 ? `(s.actorId===null||Object.hasOwn(cast,s.actorId))&&(s.recordingId===null||Object.hasOwn(lines,s.recordingId))`
      : `(s.speakerId===null||Object.hasOwn(cast,s.speakerId))&&(s.listenerId===null||Object.hasOwn(cast,s.listenerId))
        &&[null,'morning','afternoon'].includes(s.context)&&['context','speaker','listener','greeting','self'].includes(s.phase)`};`,
});

for (const index of [23, 42]) bindingsProfile(index,
  ['speaker','listener','phase','armed','round','currentCue','responseChoice'], {
  cancel: 'responseCue=null;responsePending=null;responsePlaying=false;drag=null;',
  render: `world.dataset.phase=phase;world.dataset.speaker=speaker||'';world.dataset.listener=listener||'';`,
  after: 'updateResponseControls();flower.classList.toggle("armed",armed);',
  stable: 'narrationIdle', begin: 'startInitial();',
  ids: ['world','flower','status','speakerBubble','speakerLine','selfLoop','roleRing','passTray','responseTray','nextTray','alex','lily','ben'],
  validate: `return [null,...names].includes(values.speaker)&&[null,...names].includes(values.listener)
    &&['speaker','choose','response','done'].includes(values.phase)&&typeof values.armed==='boolean'
    &&Number.isSafeInteger(values.round)&&values.round>=0&&typeof values.currentCue==='string'
    &&[null,'fine','thanks'].includes(values.responseChoice);`,
});
for (const index of [24,43]) bindingsProfile(index,
  ['phase','answer','lastWrong','history','attempts','currentCue','selectedAction','choiceOrderMask'], {
  cancel: 'narrationQueue=[];sequenceCue=null;sequencePlaying=false;previewCue=null;previewPlaying=false;pendingAction=null;',
  render: 'render();', after: 'updateChoiceControls();', stable: 'narrationIdle', ids: ['status'],
  validate: `return [...phaseOrder,'transfer_question','transfer_complete'].includes(values.phase)
    &&Number.isSafeInteger(values.attempts)&&values.attempts>=0
    &&Number.isInteger(values.choiceOrderMask)&&values.choiceOrderMask>=1&&values.choiceOrderMask<=6
    &&[null,...Object.keys(ACTION_CUE),'transfer'].includes(values.selectedAction)&&values.history.length<=1000;`,
});

const CHOICE_ORDER = `Array.from(choices.querySelectorAll('[data-sound]'),node=>node.dataset.sound)`;
const ORDER_CHOICES = `for(const id of values.choiceOrder){const node=Array.from(choices.querySelectorAll('[data-sound]')).find(n=>n.dataset.sound===id);if(node)choices.appendChild(node);}`;
const VALID_CHOICES = `Array.isArray(values.choiceOrder)&&values.choiceOrder.length===Object.keys(phrases).length&&new Set(values.choiceOrder).size===values.choiceOrder.length&&values.choiceOrder.every(id=>Object.hasOwn(phrases,id))`;
bindingsProfile(25,['mode','selected'],{
  read:`({mode,selected,choiceOrder:${CHOICE_ORDER}})`, write:'mode=values.mode;selected=values.selected;',
  cancel:'ticket++;sequence++;',render:'world.dataset.mode=mode;resetChoice();', stable:'narrationIdle',
  ids:['world','alex','lily','alexBubble','lilyBubble','status'],
  after:`${ORDER_CHOICES}choices.querySelectorAll('[data-sound]').forEach(n=>n.classList.toggle('heard',n.dataset.sound===selected));sayButton.disabled=selected===null;`,
  validate:`return ['apart','meeting','leaving'].includes(values.mode)&&[null,...Object.keys(phrases)].includes(values.selected)&&${VALID_CHOICES};`,
});
bindingsProfile(26,['matched','lastWrong','linkPerson','linkWrong','ready'],{
  read:`({matched,lastWrong,linkPerson,linkWrong,ready,activeIndex:active?emitters.indexOf(active):null,linkFromIndex:linkFrom?emitters.indexOf(linkFrom):null,emitterPeople:emitters.map(e=>e.dataset.person)})`,
  write:`matched=values.matched;lastWrong=values.lastWrong;linkPerson=values.linkPerson;linkWrong=values.linkWrong;ready=values.ready;active=values.activeIndex===null?null:emitters[values.activeIndex];linkFrom=values.linkFromIndex===null?null:emitters[values.linkFromIndex];emitters.forEach((e,i)=>e.dataset.person=values.emitterPeople[i]);`,
  cancel:'ticket++;ready=false;', stable:'narrationIdle',
  render:`emitters.forEach(e=>{e.classList.toggle('completed',matched.has(e.dataset.person));e.classList.toggle('active',e===active);});lock();if(linkFrom&&linkPerson)point(linkFrom,people[linkPerson],linkWrong);`,
  ids:['status','voiceLine','personBubble','alex','lily','ben'],
  validate:`const ids=Object.keys(people);return values.matched instanceof Set&&[...values.matched].every(id=>ids.includes(id))
    &&[null,...ids].includes(values.lastWrong)&&[null,...ids].includes(values.linkPerson)&&typeof values.linkWrong==='boolean'&&typeof values.ready==='boolean'
    &&[null,0,1,2].includes(values.activeIndex)&&[null,0,1,2].includes(values.linkFromIndex)
    &&Array.isArray(values.emitterPeople)&&values.emitterPeople.length===3&&new Set(values.emitterPeople).size===3&&values.emitterPeople.every(id=>ids.includes(id));`,
});
bindingsProfile(27,['context','speaker','turns','selected','history','heard'],{
  read:`({context,speaker,turns,selected,history,heard,choiceOrder:${CHOICE_ORDER}})`,
  cancel:'ticket++;run++;',render:'render();',stable:'narrationIdle', ids:['status','alex','lily'],
  after:`${ORDER_CHOICES}choices.querySelectorAll('[data-sound]').forEach(n=>n.classList.toggle('heard',n.dataset.sound===heard));add.disabled=!heard;`,
  validate:`return ['meeting','leaving'].includes(values.context)&&['alex','lily'].includes(values.speaker)
    &&[null,...Object.keys(phrases)].includes(values.heard)&&values.turns.length<=100
    &&values.turns.every(t=>['alex','lily'].includes(t.speaker)&&Object.hasOwn(phrases,t.id))
    &&(values.selected===null||Number.isInteger(values.selected)&&values.selected>=0&&values.selected<values.turns.length)
    &&values.history.length<=20&&${VALID_CHOICES};`,
});
for(const index of [28,29]) gateProfile(index,['state'],{
  cancel:`gate.cancel(false,true);${index===28?'retryExchange':'retryTrial'}=null;`,render:'render();',
  begin:`gate.request(${index===28?"'cue-welcome'":"'act-p5-welcome'"});`,
  validate:index===28?`const s=values.state;return [null,...people].includes(s.selectedPersonId)&&[null,...questions].includes(s.selectedQuestionId)
    &&[null,0,1,2].includes(s.selectedQuestionSlot)&&Number.isInteger(s.questionOrderIndex)&&s.questionOrderIndex>=0
    &&s.pendingExchange===null&&Object.keys(s.identityKnownByPerson).length===3&&people.every(id=>typeof s.identityKnownByPerson[id]==='boolean');`
    :`const s=values.state;return times.includes(s.dayPhase)&&[null,'hello','goodmorning'].includes(s.greetingId)
      &&[null,0,1].includes(s.selectedGreetingSlot)&&Number.isInteger(s.greetingOrderIndex)&&s.greetingOrderIndex>=0
      &&Number.isInteger(s.chainStep)&&s.chainStep>=0&&s.chainStep<=3&&typeof s.revisionRequired==='boolean'&&s.pendingTrial===null;`,
},'gate');

for (const index of [30, 31, 32, 33]) gateProfile(index, ['state', 'feedback'], {
  render: 'render();', cancel: 'narrationGate.cancel(false);cancelPageInteraction();',
  ids: ['notice', 'feedback'],
  validate: `return typeof values.feedback==='string'&&typeof values.state.admitted==='boolean'&&typeof values.state.helped==='boolean';`,
});
bindingsProfile(34, ['state', 'started','ready'], {
  ...quietFunction('say'),
  cancel: 'pause();pressAnimating=false;pressed=null;', render: 'render();',
  stable: 'ready&&!pressAnimating',
  validate: 'return Number.isInteger(values.state.step)&&values.state.step>=0&&values.state.step<=4&&Object.hasOwn(text,values.state.activeCue);',
});
bindingsProfile(35, ['s', 'history', 'current', 'started','ready'], {
  ...quietFunction('say'),
  cancel: 'ready=false;playing=null;drag=null;', render: 'draw();', stable: 'ready',
  validate: 'return Number.isInteger(values.s.q)&&values.s.q>=0&&values.s.q<3&&[null,"mag","ruler","book"].includes(values.s.tool)&&(values.current===null||Object.hasOwn(cues,values.current));',
});
bindingsProfile(36, ['s', 'history', 'current', 'started','ready'], {
  ...quietFunction('say'),
  cancel: 'ready=false;playing=null;if(washRaf)cancelAnimationFrame(washRaf);washRaf=0;washMotion=null;',
  render: 'draw();', stable: 'ready&&!washMotion',
  validate: 'return [0,1].includes(values.s.observer)&&Array.isArray(values.s.dirty)&&values.s.dirty.length===2&&values.s.dirty.every(v=>typeof v==="boolean")&&(values.current===null||Object.hasOwn(cues,values.current));',
});
for (const index of [37, 38]) bindingsProfile(index, ['domain', 'snapshots', 'currentCueId', 'started','readyForAction','interrupted'], {
  ...quietFunction('say'),
  cancel: 'pauseScene();animation=null;readyForAction=false;playingCue=null;', render: 'draw();',
  stable: 'readyForAction&&!animation',
  validate: 'return typeof values.interrupted==="boolean"&&(values.currentCueId===null||Object.hasOwn(cueMap,values.currentCueId));',
});
for (const index of [39, 40, 41, 44, 45, 46]) {
  const field = [39, 44].includes(index) ? 'state' : 's';
  bindingsProfile(index, [field], {
    read: `({${field},gateLocked:gate.locked,replayCues:gate.last.slice()})`,
    write: bindingWriter(index, [field]) + '\ngate.last=values.replayCues.slice();gate.locked=values.gateLocked;',
    cancel: `cancelAudio();${[41,46].includes(index) ? 'cancelPointer();' : ''}gate.queue=[];gate.cue=null;gate.saw=false;gate.end=null;gate.error=false;gate.locked=true;`,
    render: 'render();', stable: '!gate.locked', begin: 'request([TASK]);',
    validate: `const cueIds=new Set(JSON.parse(document.getElementById('mira-narration-cues').textContent).cues.map(c=>c.id));
      return typeof values.gateLocked==='boolean'&&Array.isArray(values.replayCues)&&values.replayCues.length<=16&&values.replayCues.every(id=>cueIds.has(id));`,
  });
}

bindingsProfile(47,['state','undoStack','currentCue','locked'],{
  ...quietFunction('narrate'),
  cancel:'locked=true;audioStatus="hidden";pendingReady=null;playbackObserved=false;',
  render:'audioStatus=locked?"hidden":"ready";render();',stable:'!locked',begin:'narrate("act_p2_s1");', ids:['teacherNote'],
  validate:`return [null,...ids].includes(values.state.speakerId)&&[null,...ids].includes(values.state.listenerId)
    &&typeof values.locked==='boolean'&&Object.hasOwn(cueText,values.currentCue)&&Array.isArray(values.undoStack)&&values.undoStack.length<=1000;`,
});
bindingsProfile(48,['sequence','selectedSegment','selectedIndex','history','evidence','assisted','domain','breakpoint','result','currentCue','locked'],{
  ...quietFunction('narrate'),
  cancel:'running=false;playhead=-1;locked=true;audioStatus="hidden";playbackObserved=false;pending=null;',
  render:'audioStatus=locked?"hidden":"ready";render();',stable:'!locked&&!running',begin:'narrate("act_p5_g2");',ids:['teacherNote'],
  validate:`return values.sequence.length<=5&&values.sequence.every(id=>segmentIds.includes(id))
    &&[null,...segmentIds].includes(values.selectedSegment)&&Number.isInteger(values.selectedIndex)
    &&values.selectedIndex>=-1&&values.selectedIndex<values.sequence.length&&typeof values.assisted==='boolean'
    &&typeof values.locked==='boolean'&&Object.hasOwn(cueText,values.currentCue);`,
});
const GREETING_FIELDS=['model','history','selectedPhrase','selectedActor','started','admitted','result','voiceRole','voicePhrase','attemptSerial','observed','committed','completionSpoken','operation','appliedOperations'];
gateProfile(49,GREETING_FIELDS,{
  setup:CHECKPOINT_GREETING_BOUNDS,
  read:`({${GREETING_FIELDS.join(',')},checkpointCommittedHigh,checkpointAppliedHigh})`,
  write:bindingWriter(49,GREETING_FIELDS).replace('committed=values.committed;',
    'committed.clear();for(const id of values.committed)committed.add(id);')
    +'\ncheckpointCommittedHigh=values.checkpointCommittedHigh;checkpointAppliedHigh=values.checkpointAppliedHigh;',
  cancel:'narrationGate.cancel(false);stopDrag();',render:'render();',
  validate:`return Number.isFinite(values.model.x)&&values.model.x>=.12&&values.model.x<=.64&&[-1,1].includes(values.model.heading)
    &&[null,...Object.keys(phraseById)].includes(values.selectedPhrase)&&[null,...Object.keys(phraseById)].includes(values.voicePhrase)
    &&typeof values.started==='boolean'&&typeof values.admitted==='boolean'&&typeof values.selectedActor==='boolean'
    &&values.observed instanceof Set&&values.committed instanceof Set&&values.appliedOperations instanceof Set
    &&values.history.length<=64&&values.committed.size<=128&&values.appliedOperations.size<=128
    &&Number.isSafeInteger(values.checkpointCommittedHigh)&&values.checkpointCommittedHigh>=0&&values.checkpointCommittedHigh<=values.attemptSerial
    &&Number.isSafeInteger(values.checkpointAppliedHigh)&&values.checkpointAppliedHigh>=0&&values.checkpointAppliedHigh<=values.operation
    &&[...values.committed].every(id=>Number.isSafeInteger(id)&&id>0&&id<=values.checkpointCommittedHigh)
    &&[...values.appliedOperations].every(id=>Number.isSafeInteger(id)&&id>0&&id<=values.checkpointAppliedHigh);`,
});
gateProfile(50,['state'],{
  read:'({state:{...state,speaking:null}})',cancel:'narrationGate.cancel(false);state.speaking=null;',
  render:'mountCards();renderCards();',
  validate:`const s=values.state;return s.deck.length===6&&s.deck.every(id=>people.some(p=>p.id===(typeof id==='string'?id:id.person)))
    &&s.open.every(i=>Number.isInteger(i)&&i>=0&&i<6)&&s.matched.every(i=>Number.isInteger(i)&&i>=0&&i<6)&&s.heard instanceof Set;`,
});
gateProfile(51,['state'],{
  read:'({state:{...state,speaking:null,playingTurn:null}})',
  cancel:'narrationGate.cancel(false);state.speaking=null;state.playingTurn=null;',render:'render();',
  after:'document.getElementById("replay").onclick=replay;',
  validate:`const s=values.state;return ['meeting','leaving'].includes(s.scene)&&Object.hasOwn(people,s.speaker)
    &&[null,...Object.keys(phrases)].includes(s.phrase)&&[null,...Object.keys(phrases)].includes(s.heard)
    &&s.sequence.length<=4&&s.history.length<=30&&Number.isSafeInteger(s.nextId)&&s.nextId>=1;`,
});

bindingsProfile(57,['state','currentCue'],{
  read:`({state,currentCue,cameraPose:{position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),up:camera.up.toArray()},emissive:Object.fromEntries(Object.entries(meshes).map(([id,m])=>[id,m.material.emissive.getHex()]))})`,
  write:`Object.assign(state,values.state);currentCue=values.currentCue;camera.position.fromArray(values.cameraPose.position);camera.quaternion.fromArray(values.cameraPose.quaternion);camera.up.fromArray(values.cameraPose.up);for(const [id,color]of Object.entries(values.emissive))meshes[id].material.emissive.setHex(color);`,
  cancel:'pointer=null;',stable:'pointer===null',ids:['note'],
  render:`const place=state.teachingStateId==='solid_place',compare=state.teachingStateId==='solid_compare';
    mat.visible=place||compare;mat.position.set(compare?-.9:2.5,.025,2);referenceBox.visible=compare;referenceBox.position.set(1.45,.6,2);
    document.getElementById('reference').innerHTML=ART[place?'cylinder':compare?'cuboid':'sphere'];
    for(const [id,m]of Object.entries(meshes)){const p=state.objectPosition[id],r=state.objectOrientation[id];m.position.set(p.x,p.y,p.z);m.rotation.set(r.x,r.y,r.z);m.quaternion.set(r.quaternion.x,r.quaternion.y,r.quaternion.z,r.quaternion.w);m.updateMatrixWorld(true);}
    handle.visible=state.sceneStateId==='cylinder_placed';handle.position.set(meshes.cylinder.position.x,meshes.cylinder.position.y+1.2,meshes.cylinder.position.z);
    showButtons();document.documentElement.dataset.miraState=JSON.stringify(state);renderer.render(scene,camera);`,
  validate:`const s=values.state,ids=Object.keys(meshes),finite=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
    return ['solid_select','solid_place','solid_compare'].includes(s.teachingStateId)
      &&['select_sphere','sphere_selected','place_cylinder','cylinder_placed','cylinder_turned','compare_select','compare_move','comparison_placed','complete'].includes(s.sceneStateId)
      &&[null,...ids].includes(s.selectedMeshId)&&typeof s.hintRequested==='boolean'&&typeof s.teacherDemoRequested==='boolean'
      &&ids.every(id=>finiteVector(s.objectPosition[id],['x','y','z'])&&finiteVector(s.objectOrientation[id],['x','y','z'])&&finiteVector(s.objectOrientation[id].quaternion,['x','y','z','w']))
      &&Object.hasOwn(cueText,values.currentCue)&&finite(values.cameraPose.position,3)&&finite(values.cameraPose.quaternion,4)&&finite(values.cameraPose.up,3)
      &&ids.every(id=>Number.isInteger(values.emissive[id])&&values.emissive[id]>=0&&values.emissive[id]<=0xffffff);`,
});

function programSignature(source: string): string {
  const text = source.replace(/(['"])(?:\/api\/classroom-media\/|data:(?:image|audio)\/|blob:)[^'"\r\n]*\1/g, '"MIRA_MEDIA"')
    .replace(/\r\n/g, '\n').trim();
  let a = 2166136261, b = 2246822507;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 16777619) >>> 0;
    b = Math.imul(b ^ text.charCodeAt(i), 3266489917) >>> 0;
  }
  return `${text.length}:${a.toString(16)}:${b.toString(16)}`;
}

export function patchReviewedCustomProfiles(html: string): string {
  if (html.includes('window.miraActivityCheckpoint')) return html;
  for (const script of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/.test(script[1])) continue;
    const profile = REVIEWED_PROFILES.find(item => item.signature === programSignature(script[2]));
    if (!profile) continue;
    const index = script[2].lastIndexOf(profile.anchor);
    if (index < 0) continue;
    const contract = `\n/* mira-activity-checkpoint-adapter:reviewed-profile:v1 */\n(function(){
      ${PROFILE_CHECKPOINT_RUNTIME}
      ${profile.setup ?? ''}
      installCheckpointProfile({schema:${JSON.stringify('mira.activity-checkpoint.profile.' + profile.signature + '.v1')},
        archive:${profile.archive===true},
        ids:${JSON.stringify(profile.ids)},read:()=>${profile.read},write:values=>{${profile.write}},
        cancel:()=>{${profile.cancel}},render:()=>{${profile.render}},validate:values=>{${profile.validate}},
        ${profile.begin ? `begin:()=>{${profile.begin}},` : ''}
        ${profile.after ? `after:values=>{${profile.after}},` : ''}
        ${profile.stable ? `stable:narrationIdle=>(${profile.stable}),` : ''}
        ${profile.quiet ? `quiet:value=>{${profile.quiet}},` : ''}
      });
    })();\n`;
    const source = script[2].slice(0, index) + contract + script[2].slice(index);
    return html.slice(0, script.index) + script[0].replace(script[2], () => source)
      + html.slice(script.index! + script[0].length);
  }
  return html;
}
