/** Compatibility for immutable, reviewed classroom programs. The registry below
 * is a full program fingerprint, never a classroom id or authored opt-in flag. */
export const CHECKPOINT_VALUE_CODEC = String.raw`
  function checkpointPlain(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value)
      && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
  }
  function checkpointExact(value, keys) {
    return checkpointPlain(value) && Object.keys(value).sort().join(',') === keys.slice().sort().join(',');
  }
  function checkpointEncode(value, depth = 0, budget = {count:0}) {
    if (++budget.count > 3500 || depth > 12) throw new Error('checkpoint_size');
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number') {
      if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) throw new Error('checkpoint_number');
      return value;
    }
    if (typeof value === 'string') {
      if (value.length > 12000) throw new Error('checkpoint_string');
      return value;
    }
    const next = item => checkpointEncode(item, depth + 1, budget);
    if (value instanceof Set) {
      if (value.size > 512) throw new Error('checkpoint_collection');
      if ((budget.count += 2) > 3500 || depth + 1 > 12) throw new Error('checkpoint_size');
      return {checkpointType:'set', values:Array.from(value, item => checkpointEncode(item, depth + 2, budget))};
    }
    if (value instanceof Map) {
      if (value.size > 512 || !Array.from(value.keys()).every(key => ['string','number'].includes(typeof key))) throw new Error('checkpoint_map');
      if ((budget.count += 2 + value.size) > 3500 || depth + 1 > 12) throw new Error('checkpoint_size');
      return {checkpointType:'map', values:Array.from(value, pair => pair.map(item => checkpointEncode(item, depth + 3, budget)))};
    }
    if (Array.isArray(value)) {
      if (value.length > 2000) throw new Error('checkpoint_array');
      return value.map(next);
    }
    if (!checkpointPlain(value)) throw new Error('checkpoint_type');
    const result = {};
    for (const key of Object.keys(value)) {
      if (!key || key.length > 128 || ['__proto__','prototype','constructor','checkpointType'].includes(key)) throw new Error('checkpoint_key');
      result[key] = next(value[key]);
    }
    return result;
  }
  function checkpointDecode(value, depth = 0, budget = {count:0}) {
    if (++budget.count > 3500 || depth > 12) throw new Error('checkpoint_size');
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number') {
      if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) throw new Error('checkpoint_number');
      return value;
    }
    if (typeof value === 'string') {
      if (value.length > 12000) throw new Error('checkpoint_string');
      return value;
    }
    const next = item => checkpointDecode(item, depth + 1, budget);
    if (Array.isArray(value)) {
      if (value.length > 2000) throw new Error('checkpoint_array');
      return value.map(next);
    }
    if (!checkpointPlain(value)) throw new Error('checkpoint_type');
    if (Object.prototype.hasOwnProperty.call(value, 'checkpointType')) {
      if (!checkpointExact(value, ['checkpointType','values']) || !Array.isArray(value.values) || value.values.length > 512) throw new Error('checkpoint_collection');
      if (value.checkpointType === 'set') {
        if ((budget.count += 2) > 3500 || depth + 1 > 12) throw new Error('checkpoint_size');
        const items = value.values.map(item => checkpointDecode(item, depth + 2, budget)), result = new Set(items);
        if (result.size !== items.length) throw new Error('checkpoint_duplicate');
        return result;
      }
      if (value.checkpointType === 'map') {
        if (!value.values.every(pair => Array.isArray(pair) && pair.length === 2 && ['string','number'].includes(typeof pair[0]))) throw new Error('checkpoint_map');
        if ((budget.count += 2 + value.values.length) > 3500 || depth + 1 > 12) throw new Error('checkpoint_size');
        const pairs = value.values.map(pair => pair.map(item => checkpointDecode(item, depth + 3, budget))), result = new Map(pairs);
        if (result.size !== pairs.length) throw new Error('checkpoint_duplicate');
        return result;
      }
      throw new Error('checkpoint_collection');
    }
    const result = {};
    for (const key of Object.keys(value)) {
      if (!key || key.length > 128 || ['__proto__','prototype','constructor'].includes(key)) throw new Error('checkpoint_key');
      result[key] = next(value[key]);
    }
    return result;
  }
`;

type CommonProfile = {
  fields: string[];
  constants: string[];
  render: string;
  validate: string;
};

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

// Filled from the reviewed complete program variants, with explicit domain
// bindings and pure render hooks. Delivery-only media rewriting is normalized.
const COMMON_PROFILES: CommonProfile[] = [
  {
    "fields": [
      "assisted",
      "lastCue",
      "observed"
    ],
    "constants": [],
    "render": "",
    "validate": ""
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "pageIndex",
      "heard",
      "finished"
    ],
    "constants": [],
    "render": "showPage();",
    "validate": "if(!Number.isInteger(values.pageIndex)||values.pageIndex<0||typeof reading!==\"undefined\"&&Array.isArray(reading.pages)&&values.pageIndex>=reading.pages.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue"
    ],
    "constants": [],
    "render": "",
    "validate": ""
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "round",
      "started",
      "matched",
      "feedbackReady"
    ],
    "constants": [],
    "render": "renderRound();",
    "validate": "if(!Number.isInteger(values.round)||values.round<0||typeof config!==\"undefined\"&&Array.isArray(config.rounds)&&values.round>=config.rounds.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "round",
      "matched",
      "feedbackReady",
      "armed",
      "started"
    ],
    "constants": [],
    "render": "renderRound();",
    "validate": "if(!Number.isInteger(values.round)||values.round<0||typeof config!==\"undefined\"&&Array.isArray(config.rounds)&&values.round>=config.rounds.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "current",
      "started",
      "ready"
    ],
    "constants": [],
    "render": "show();",
    "validate": "if(!Number.isInteger(values.current)||values.current<0||typeof config!==\"undefined\"&&Array.isArray(config.cards)&&values.current>=config.cards.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "item",
      "shown",
      "started",
      "poses"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();show();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(!Number.isInteger(values.item)||values.item<0||typeof config!==\"undefined\"&&Array.isArray(config.characters)&&values.item>=config.characters.length)return false;if(!Number.isInteger(values.shown)||values.shown<0||values.shown>config.characters[values.item].strokes.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "round",
      "started",
      "matched",
      "feedbackReady"
    ],
    "constants": [],
    "render": "renderRound();",
    "validate": "if(!Number.isInteger(values.round)||values.round<0||typeof config!==\"undefined\"&&Array.isArray(config.rounds)&&values.round>=config.rounds.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "round",
      "matched",
      "feedbackReady",
      "armed",
      "started"
    ],
    "constants": [],
    "render": "renderRound();",
    "validate": "if(!Number.isInteger(values.round)||values.round<0||typeof config!==\"undefined\"&&Array.isArray(config.rounds)&&values.round>=config.rounds.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "observed"
    ],
    "constants": [],
    "render": "",
    "validate": ""
  },
  {
    "fields": [
      "assisted",
      "lastCue"
    ],
    "constants": [],
    "render": "",
    "validate": ""
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "round",
      "matched",
      "feedbackReady",
      "armed",
      "started"
    ],
    "constants": [],
    "render": "renderRound();",
    "validate": "if(!Number.isInteger(values.round)||values.round<0||typeof config!==\"undefined\"&&Array.isArray(config.rounds)&&values.round>=config.rounds.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "poses",
      "teachingState",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "round",
      "matched",
      "feedbackReady",
      "armed",
      "started"
    ],
    "constants": [],
    "render": "renderRound();",
    "validate": "if(!Number.isInteger(values.round)||values.round<0||typeof config!==\"undefined\"&&Array.isArray(config.rounds)&&values.round>=config.rounds.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "opening",
      "wingAngle",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "bladeAngle",
      "wingAngle",
      "wheelSpin",
      "pathProgress",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "recallIndex",
      "promptReady",
      "recallFinished"
    ],
    "constants": [],
    "render": "showRecall();",
    "validate": "if(!Number.isInteger(values.recallIndex)||values.recallIndex<0||typeof recall!==\"undefined\"&&Array.isArray(recall.pages)&&values.recallIndex>=recall.pages.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "separated",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "bucketY",
      "filled",
      "started",
      "state",
      "poses"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();show();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(![\"high_empty\",\"low_full\",\"high_full\"].includes(values.state))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "poses",
      "rhythmIndex",
      "taps",
      "ready",
      "complete"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();refreshBeats();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(!Number.isInteger(values.rhythmIndex)||values.rhythmIndex<0||typeof rhythm!==\"undefined\"&&Array.isArray(rhythm.patterns)&&values.rhythmIndex>=rhythm.patterns.length)return false;if(!Number.isInteger(values.taps)||values.taps<0||values.taps>10000)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "showPair",
      "showPrevious",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "journey",
      "selected",
      "modelState",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "active",
      "stateNumber",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;if(!Number.isInteger(values.stateNumber)||values.stateNumber<0||values.stateNumber>10000)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "active",
      "separated",
      "selected",
      "modelState",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue"
    ],
    "constants": [],
    "render": "",
    "validate": ""
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "frontAngle",
      "sideAngle",
      "lidAngle",
      "itemsInside",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "active",
      "manualX",
      "manualAngle",
      "motionRunning",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "target",
      "ten",
      "one",
      "started",
      "matched",
      "ready"
    ],
    "constants": [],
    "render": "renderCounter();",
    "validate": "if(!Number.isInteger(values.target)||values.target<0||typeof config!==\"undefined\"&&Array.isArray(config.targets)&&values.target>=config.targets.length)return false;if(!Number.isInteger(values.ten)||values.ten<0||values.ten>10000)return false;if(!Number.isInteger(values.one)||values.one<0||values.one>10000)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "round",
      "moved",
      "started",
      "ready",
      "stepReady",
      "armed"
    ],
    "constants": [],
    "render": "renderCounters();",
    "validate": "if(!Number.isInteger(values.round)||values.round<0||typeof config!==\"undefined\"&&Array.isArray(config.rounds)&&values.round>=config.rounds.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "moved",
      "selected",
      "modelState",
      "poses",
      "started",
      "ready",
      "stepReady"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;if(!Number.isInteger(values.moved)||values.moved<0||values.moved>10000)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "started",
      "steps",
      "jumps",
      "ready",
      "matched"
    ],
    "constants": [],
    "render": "renderLine();",
    "validate": "if(!Number.isInteger(values.steps)||values.steps<0||values.steps>10000)return false;if(!Number.isInteger(values.jumps)||values.jumps<0||values.jumps>10000)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "round",
      "started",
      "moved",
      "ready"
    ],
    "constants": [],
    "render": "renderMove();",
    "validate": "if(!Number.isInteger(values.round)||values.round<0||typeof config!==\"undefined\"&&Array.isArray(config.rounds)&&values.round>=config.rounds.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "example",
      "step",
      "started",
      "ready"
    ],
    "constants": [],
    "render": "renderWalk();",
    "validate": "if(!Number.isInteger(values.example)||values.example<0||typeof config!==\"undefined\"&&Array.isArray(config.examples)&&values.example>=config.examples.length)return false;if(!Number.isInteger(values.step)||values.step<0||values.step>10000)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "placed",
      "armed",
      "banded",
      "tenReady",
      "started"
    ],
    "constants": [],
    "render": "renderRods();",
    "validate": ""
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "total",
      "angle",
      "observedCounts"
    ],
    "constants": [],
    "render": "rebuildRods();drawModel();",
    "validate": "if(!Number.isInteger(values.total)||values.total<0||values.total>10000)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "active",
      "manualX",
      "manualAngle",
      "motionRunning",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "started",
      "stateHeard",
      "actionMode",
      "ballX",
      "ballY",
      "footX",
      "footLift",
      "handY",
      "currentCue",
      "seen",
      "poses"
    ],
    "constants": [
      "seen",
      "poses"
    ],
    "render": "meshes.length=0;createScene();show();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(![\"dribble\",\"kick\"].includes(values.actionMode))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "started",
      "stateHeard",
      "state",
      "antX",
      "foodX",
      "foodY",
      "gait",
      "poses"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();show();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(![\"ready\",\"loaded\",\"arrived\",\"delivered\"].includes(values.state))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "openAmount",
      "started",
      "state",
      "poses"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();show();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(![\"wrapped\",\"open\",\"rewrapped\"].includes(values.state))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "entryIndex",
      "stepIndex",
      "ready",
      "matched",
      "finished",
      "completed"
    ],
    "constants": [
      "completed"
    ],
    "render": "show();",
    "validate": "if(!Number.isInteger(values.entryIndex)||values.entryIndex<0||typeof lookup!==\"undefined\"&&Array.isArray(lookup.entries)&&values.entryIndex>=lookup.entries.length)return false;if(!Number.isInteger(values.stepIndex)||values.stepIndex<0||values.stepIndex>10000)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selectedState",
      "angle",
      "offset",
      "visited"
    ],
    "constants": [],
    "render": "if(renderer){applyShape(selectedState);tree.position.x=offset;tree.rotation.y=angle;snow.position.x=offset;}drawModel();",
    "validate": "if(![\"buds\"].includes(values.selectedState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "armAngle",
      "leanAngle",
      "showReference",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "activeCount",
      "poses",
      "visited",
      "arrangement"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;if(!Number.isInteger(values.activeCount)||values.activeCount<0||values.activeCount>10000)return false;if(!Number.isInteger(values.arrangement)||values.arrangement<0||values.arrangement>10000)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "binCount",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;if(!Number.isInteger(values.binCount)||values.binCount<0||values.binCount>10000)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "openAngle",
      "armLength",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "openAngle",
      "armLength",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "route",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "poses",
      "hipAngle",
      "kneeAngle",
      "shoulderAngle",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "round",
      "matched",
      "feedbackReady",
      "armed",
      "started"
    ],
    "constants": [],
    "render": "renderRound();",
    "validate": "if(!Number.isInteger(values.round)||values.round<0||typeof config!==\"undefined\"&&Array.isArray(config.rounds)&&values.round>=config.rounds.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "opening",
      "wingAngle",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "selectedHour",
      "poses",
      "target",
      "started",
      "matched",
      "ready"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();targetPicture();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;if(!Number.isInteger(values.target)||values.target<0||typeof config!==\"undefined\"&&Array.isArray(config.targets)&&values.target>=config.targets.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "target",
      "placed",
      "armed",
      "started",
      "ready"
    ],
    "constants": [],
    "render": "renderDay();",
    "validate": "if(!Number.isInteger(values.target)||values.target<0||typeof config!==\"undefined\"&&Array.isArray(config.targets)&&values.target>=config.targets.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "active",
      "selected",
      "modelState",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "target",
      "started",
      "armed",
      "matched",
      "ready"
    ],
    "constants": [],
    "render": "renderPlace();",
    "validate": "if(!Number.isInteger(values.target)||values.target<0||typeof config!==\"undefined\"&&Array.isArray(config.targets)&&values.target>=config.targets.length)return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "cheeseLift",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "bodyFold",
      "sleeveFold",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "active",
      "holeWidth",
      "sieved",
      "sieveVisited",
      "selected",
      "modelState",
      "poses",
      "visited"
    ],
    "constants": [
      "sieveVisited",
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "criterion",
      "placed",
      "armed",
      "started",
      "ready"
    ],
    "constants": [],
    "render": "renderSort();",
    "validate": "if(![\"color\",\"size\"].includes(values.criterion))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "poses",
      "teachingState",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "wingAngle",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue",
      "selected",
      "modelState",
      "lastOptics",
      "poses",
      "visited"
    ],
    "constants": [
      "poses"
    ],
    "render": "meshes.length=0;createScene();drawModel();",
    "validate": "if(!checkpointPlain(values.poses)||Object.keys(values.poses).sort().join(\",\")!==Object.keys(initialDomain.poses).sort().join(\",\"))return false;for(const[key,pose]of Object.entries(values.poses)){if(!checkpointPlain(pose)||Object.keys(pose).some(k=>![\"x\",\"y\",\"z\",\"angle\",\"tilt\"].includes(k))||![\"x\",\"z\",\"angle\"].every(k=>Number.isFinite(pose[k]))||!Object.values(pose).every(Number.isFinite))return false;}if(typeof config!==\"undefined\"&&Array.isArray(config.states)&&![\"initial\",...config.states.map(s=>s.sceneStateId)].includes(values.modelState))return false;"
  },
  {
    "fields": [
      "assisted",
      "lastCue"
    ],
    "constants": [],
    "render": "",
    "validate": ""
  }
];
const REVIEWED_COMMON_PROGRAMS: Record<string, number> = {
  "6980:c9464ee9:abd27e25": 0,
  "6978:3c4759d0:bc336af4": 0,
  "7037:11716a06:eb000cfe": 0,
  "7007:62620d88:966e3cee": 0,
  "7219:79c9d5ff:9bf283bd": 0,
  "6721:b7b99803:3675fb35": 71,
  "6985:ffb4a7c2:e82184ca": 0,
  "7156:5506a4b2:b6bacc18": 0,
  "6996:a5a9ae61:1e2152af": 0,
  "6982:2d8a1d6c:6e4ec574": 0,
  "6991:d43c30a9:708a90d7": 0,
  "6989:c8fe6acc:e5c06c5a": 0,
  "7136:3958cf61:6fd059c7": 0,
  "6985:3667b330:2439f66c": 0,
  "7099:96657748:f6690c04": 0,
  "6987:aea50eb2:95da8a8": 0,
  "7171:5ff808c8:ceb363fa": 0,
  "7164:560c4227:26ff299": 0,
  "7130:aa10717f:140a0ce1": 0,
  "7113:2c5656fd:93d4d807": 0,
  "7115:80f56143:9c9e17a3": 0,
  "7113:b3c68269:b3e71bb5": 0,
  "7112:a0a867c:a28c308": 0,
  "7284:c3a8bd21:1bb526b5": 0,
  "7971:3700aafb:b812d79f": 0,
  "7254:47f0e172:ed4b294c": 0,
  "7202:7372607d:8b26b71f": 0,
  "7193:65e0b067:e3f369f7": 0,
  "7212:4b9e774f:71764c83": 0,
  "7131:dcf0d9be:2291e83e": 0,
  "7137:be61918a:715a9c7e": 0,
  "7176:3703aeb6:85ba73f0": 0,
  "7206:4f695ed8:8dfdfa6": 0,
  "7186:8fd212b8:899bc2e2": 0,
  "7231:d79eea1b:1bc8571": 0,
  "7188:4c4f0d26:72133c3e": 0,
  "7173:46aeeff2:bb46840c": 0,
  "7224:378035df:3e08261f": 0,
  "7132:af5c07f0:c0f523a6": 0,
  "7134:a71073f0:4547a8e8": 0,
  "7000:f9aacc73:7399804d": 0,
  "7150:378c0c4c:54e2a4bc": 0,
  "7148:1d5e790b:adf71435": 0,
  "6980:9e4bd5b3:5d6f8119": 0,
  "6990:42540219:e9999e5f": 0,
  "7096:60f919b1:aabbff7": 0,
  "6980:ecbe7287:c2504fd1": 0,
  "6982:b108b46f:3cb6c10f": 0,
  "6984:663ae3f5:bacebf67": 0,
  "6985:28a9c242:61726f14": 0,
  "6985:b7a3c7d6:45039664": 0,
  "6979:4c7a703b:be4ccabf": 0,
  "6992:bbf9fe24:5a046888": 0,
  "7010:f88a1e01:452d192f": 0,
  "7001:d859c407:dbb876cb": 0,
  "6991:f0c3a85f:e4fd3de3": 0,
  "6998:744b3ca1:c81831c5": 0,
  "6995:790993cc:eb5192ce": 0,
  "6986:17ad36f8:594bc366": 0,
  "6997:e7dba06b:f6cf0e7b": 0,
  "7147:425b5db4:a841a9fa": 0,
  "6994:9d06aaa4:55c940e": 0,
  "7089:72eb0ea4:191b9aae": 0,
  "7089:da8b71c:ef2f6dde": 0,
  "7045:6714a545:80356a21": 0,
  "7006:19e2d4f7:ec2e15d9": 0,
  "7146:c92e5c74:becee18a": 0,
  "6989:56c1f5ac:ed797778": 0,
  "6991:12225917:40947191": 0,
  "7105:f66a9408:45d29874": 0,
  "7105:6711d12e:727577a0": 0,
  "7134:353857e:423371b4": 0,
  "7104:f6e93001:a7eec98b": 0,
  "7018:a628e281:e3cfebe3": 0,
  "7060:4fc8a524:9334d44c": 0,
  "7128:22ae3b11:e7674cd7": 0,
  "6979:f7623f9:ef25e709": 0,
  "6992:7cd79889:191e98df": 0,
  "6979:aa096c40:87657358": 0,
  "6988:221a7276:45c2997e": 0,
  "6992:21178df4:932b7d46": 0,
  "6984:37579e77:c939cd5d": 0,
  "6978:39c0848:6fe3951a": 0,
  "6986:94bbd765:d69c3961": 0,
  "7104:b1571efd:41d3419b": 0,
  "6994:e1a9d476:4e988f58": 0,
  "6995:bf16fc92:237b1cfc": 0,
  "6982:92691e7f:c583e2af": 0,
  "6989:cb43dbb5:3c28c46b": 0,
  "7001:49681e98:b5ce36a8": 0,
  "6981:e7dff866:37ccaa56": 0,
  "6995:2a4b982a:86c79672": 0,
  "6992:574685e5:afa80df5": 0,
  "6988:f089448:a077f6e0": 0,
  "6980:838fcc61:cd52427": 0,
  "7113:788d3e99:6868426d": 0,
  "7862:b5f4dec0:3ab4a9c0": 0,
  "7175:17ac15fa:bb9987da": 0,
  "7119:38deb7df:692a843b": 1,
  "6738:77afd9fe:9c4ca5ce": 1,
  "6722:248118b2:37483042": 1,
  "7047:171817e4:273a0954": 1,
  "6747:4de39d03:68be9c4b": 1,
  "6814:b394341f:9967a3dd": 1,
  "7094:40d27e16:df0a7c98": 1,
  "6734:a37fea70:ec8f50e": 1,
  "6709:87b59883:8ae3c6b5": 1,
  "7024:3ea231c6:4615bfb4": 1,
  "6693:dfe476e0:971f09ac": 1,
  "7040:eca77383:38df14bf": 1,
  "6884:41bf55c2:cb696eb2": 1,
  "6667:e1bdf7b4:189040e": 1,
  "7004:8cb8a38e:d5c8c2d2": 1,
  "6766:ecb01d5b:385230d": 1,
  "6753:b7b4eb03:fc9b4fc7": 1,
  "6839:ecbcf1a0:31e503d0": 1,
  "6609:bb4a733c:ee2c2574": 1,
  "7134:7fb8a345:34b99d43": 1,
  "6298:38a943c6:3f6e3940": 1,
  "7025:31178965:9f31119b": 1,
  "6634:79ac0c85:bffdfc95": 1,
  "6608:51e47c71:33fe226b": 1,
  "7048:11354924:ae7b43a4": 1,
  "6817:1211de0f:27b1d6f7": 1,
  "6913:86fbc943:a2c75413": 1,
  "6855:2eff8a77:6c8b6395": 1,
  "6965:a3534016:96d93f70": 1,
  "7122:5680217c:925074ac": 1,
  "6704:5df2b181:5c4a0f1": 1,
  "6691:246a038e:ee0eb626": 1,
  "6764:c668ed78:84a939b6": 1,
  "6711:4ea6d299:d8af0019": 1,
  "6759:30759ff7:b5059f2b": 1,
  "6669:41821e17:b8f3bfe3": 1,
  "6518:523ff395:d62a54f7": 1,
  "6755:cf32c5de:9a361af4": 1,
  "6693:af428aeb:88583801": 1,
  "6711:dba51805:497dc935": 1,
  "6699:dfeecafd:fedf16cb": 1,
  "6669:673ca5d3:84dd8ba3": 1,
  "6691:2a6a750b:8f804cbd": 1,
  "6377:cabf4009:95bd6b3b": 1,
  "6365:dc3020ff:bfd8048f": 1,
  "7137:4a37ae82:de66c512": 1,
  "6730:e4cf6715:2f072c17": 1,
  "6698:8da97139:e7a0650d": 1,
  "6333:19a4bfa9:6270e5d7": 1,
  "7132:e3bb87f4:a78e3a30": 1,
  "6799:bac8d041:d3c90b09": 1,
  "6729:41698f57:5639ab": 1,
  "6724:86b8bd6f:d905fead": 1,
  "7141:fc263bf0:d62221e0": 1,
  "7133:4ff55e65:833b5507": 1,
  "7201:35cdd6fd:37c3a543": 1,
  "7214:456891f6:4e818912": 1,
  "6867:1fd37d38:25538896": 1,
  "6844:6a000aaa:4cdd9d7c": 1,
  "6172:d5d0dba4:702cba2c": 1,
  "6673:93f7859b:d9612c45": 1,
  "6380:50a1e4d2:c6112682": 1,
  "6651:287b0bb1:ca1fe0e5": 1,
  "6923:a4b83b5e:e2240ae0": 1,
  "6701:478b4611:9a1c3c1f": 1,
  "6166:6552989e:e7fc8fe4": 1,
  "6733:1af64f98:4bd1dc0c": 1,
  "6031:d079d1b7:586e9c2f": 1,
  "6515:63261021:3468e5e3": 1,
  "6110:8c9d5e79:1a463a5": 1,
  "6372:583b0bee:24aa08ca": 1,
  "6909:4126cd06:11ae42e2": 1,
  "6064:b278eb60:126849f4": 1,
  "6555:dde4253f:e18091d1": 1,
  "6510:9222fb5:5e6ff5b9": 1,
  "6558:6a62f3ed:afd4edab": 1,
  "6537:930764f7:6edefdd1": 1,
  "6591:e8e45e70:8e458f9a": 1,
  "6453:d6f463eb:aaa6b689": 1,
  "6674:d2102737:65460a8b": 1,
  "6518:3d56fe40:8ddbecc8": 1,
  "6520:655e1441:25308167": 1,
  "6657:51d42197:edf021af": 1,
  "6631:a6e5c209:4d07ccd5": 1,
  "6715:142b1e1b:12bf1563": 1,
  "6738:96789266:d1bb77b2": 1,
  "6213:f52a3579:b37a4cb3": 1,
  "6082:c61422b5:ccc2c347": 1,
  "6669:c753c626:35cd7de0": 1,
  "6647:748ca842:33d5ed0e": 1,
  "6276:5b831727:71313a41": 1,
  "6077:5a1f5514:64b70892": 1,
  "6172:9c7109fd:5d1ada5": 1,
  "6258:96d7189c:aaeb8844": 1,
  "8430:cd3c83db:b7feddef": 2,
  "8449:43e6fc4e:5c9a9e8e": 2,
  "8943:8e7b21d9:4e9a0ced": 2,
  "7228:9fd84470:ad4c6904": 2,
  "8337:283fdddc:cf57a03c": 2,
  "9879:21362aaa:5fe32c62": 2,
  "9020:928942a2:2b4aa166": 2,
  "8970:aa52f17b:1dadb8d1": 2,
  "10096:d74b11f7:bc343c17": 2,
  "10778:8715adf1:9c9becc9": 2,
  "7541:53fb0eea:a6c8b048": 2,
  "8936:2fe7e74b:a59241cf": 2,
  "6063:f96215c5:ee11af65": 2,
  "6064:662efae6:342a7c22": 2,
  "9020:ed3fd4b6:5f6b9fb4": 2,
  "7952:3bace8fd:7841086d": 2,
  "9389:1924b651:5507424d": 2,
  "8351:b7ea953a:d259733e": 2,
  "8494:8f518df:baf18771": 2,
  "7546:a2c9c0d:f550b25b": 2,
  "9047:68852901:346acab5": 2,
  "9038:18182e57:a8f1c35b": 2,
  "9714:d5efc96b:9f1a92c1": 2,
  "8352:e80c336a:12ab0642": 2,
  "10406:b4ee69:5d3f23b9": 2,
  "6971:986f974f:1c112b47": 2,
  "6982:30563d30:436ac046": 2,
  "9718:3ba3717d:74b80d91": 2,
  "8330:329124aa:70e2ccf6": 2,
  "8951:75ae5b75:1e17e81d": 2,
  "6289:e9fdb0e3:93450245": 2,
  "10388:67210037:802de469": 2,
  "8489:56c5b6c1:cbedee99": 2,
  "7669:6ba84926:65016d1a": 2,
  "7237:6e33ea:bf807c22": 2,
  "5593:1c52f8e0:1e3ca0ea": 2,
  "6485:60d17bcf:10bdcea1": 2,
  "6788:392e1b08:77499d52": 2,
  "8013:e1155746:9756ac0": 2,
  "11035:9d4317d9:c580a1b": 2,
  "8364:a821f516:40a14c4": 2,
  "6001:97c1fa1b:9e22c273": 2,
  "5544:608de01c:c95dad04": 2,
  "6471:3dc4c179:2c229f3d": 2,
  "5490:947b51dd:e47397d1": 2,
  "7237:a7c4ed05:98703375": 2,
  "6893:8c4a9f1b:663118f7": 2,
  "5868:44754313:ade8da73": 2,
  "6746:c8ea61d7:69d06e2f": 2,
  "8209:f30c787e:f4070d20": 2,
  "6977:f6b91ed7:835930bb": 2,
  "7174:7b01cebe:2e149e42": 2,
  "8862:eb840fb8:2d395c6e": 2,
  "6273:903d1b01:658d3c35": 2,
  "6101:ab11f923:a3c83c2d": 2,
  "8211:7603c3f6:59e99d0c": 2,
  "7554:a38c7ea9:139240c5": 2,
  "7645:35fb13ae:5b177bc6": 2,
  "7551:71321912:52714230": 2,
  "8874:af1f20ae:953842": 2,
  "7648:b4688c1b:a96e5dd1": 2,
  "7560:af222006:b6ef55a2": 2,
  "8215:436a8cbf:c1ed6e25": 2,
  "7264:658076c9:95ab3fab": 2,
  "7016:3521fc0b:4d7a9fa5": 2,
  "13417:529c0318:4ac17b6a": 3,
  "12583:51a7a757:27ce4207": 3,
  "13422:d02b1927:4021eec5": 3,
  "12755:964c7c68:75191c80": 3,
  "13172:10876ab8:cfdb605c": 3,
  "12466:6639be8:36bceb30": 3,
  "10912:3393585:4f74ae01": 3,
  "12458:111c10d9:e7ba566b": 3,
  "12388:ffd00c6f:302a9df9": 3,
  "11792:1b35531d:2142d35d": 3,
  "10751:e15617f2:9fd48b66": 3,
  "9732:1276f79d:ddac39eb": 3,
  "13920:5acdd89a:e87354c0": 3,
  "10230:e72f6652:46c33116": 3,
  "13982:1ed36464:8114f990": 3,
  "9919:fffbab8b:eaf4ec1f": 3,
  "12214:30eb0129:6f172ae3": 3,
  "12613:ca7853c0:37ebbd82": 3,
  "12704:6c1fcd98:be6d47f0": 3,
  "11188:249e89d9:e684a759": 3,
  "11545:63cad9b1:36c55dd7": 3,
  "10207:e2db0612:b19ce8ba": 3,
  "10171:bbbc7146:23473234": 3,
  "10235:2e4e6bd3:a7cebdf": 3,
  "10586:9c327327:93cb485f": 3,
  "9143:f9798bd:b33ae93": 3,
  "8917:4d3c07ba:eb1b54cc": 3,
  "10888:c9d34f63:2434a7ab": 3,
  "11018:bcf54bd5:81278585": 3,
  "10133:f5777e9e:10e88e5c": 3,
  "10248:9878f362:b2726468": 3,
  "10141:57b2f4e2:f6838336": 3,
  "10112:2091182b:bfa56741": 3,
  "10258:c3bc6746:b9333caa": 3,
  "8897:28e620d9:3394cc25": 3,
  "11841:362a5cf2:e53f69a6": 3,
  "11492:f3f5f8b:43eb1b8d": 3,
  "10122:9863b392:49e0a936": 3,
  "9842:e5493980:39ba6fd8": 3,
  "9842:2e3a9bd8:68d02cc0": 3,
  "10118:3a143cd6:b4765ece": 3,
  "10098:bfa2211f:9aae8893": 3,
  "9029:ff33469d:c28958c3": 3,
  "9597:39591597:a759ee75": 3,
  "10096:75526777:7ca89d": 3,
  "9192:5a28acaa:5366edf0": 3,
  "9995:edf61480:f629f8ee": 3,
  "9219:ab2fa098:f1be343a": 3,
  "8872:c2e22232:a46c39fe": 3,
  "8830:c1d778e1:d82d15d9": 3,
  "8816:16d94f64:f53b2f58": 3,
  "18159:15afcf2d:f7ee061b": 4,
  "17674:d9017e72:625266f8": 4,
  "16024:d95d5a34:9042c658": 4,
  "16699:f08c32f1:9a2b0751": 4,
  "14803:490f3547:bb634b": 4,
  "17169:920e3851:9ace1b3b": 4,
  "14011:19876ea5:9c533d87": 4,
  "13991:8bc7851d:30a638fd": 4,
  "14379:6e95a18c:1064ac24": 4,
  "14361:773686f6:ece3d982": 4,
  "14068:e928c90a:a7f12a22": 4,
  "13870:473c6e98:53f4c70e": 4,
  "13310:f1d34d36:3ec886ac": 4,
  "13519:8b2bbf27:6961a601": 4,
  "13713:a90d65c4:460b1ac6": 4,
  "18061:2f8085de:2c8b8e2c": 4,
  "14671:6d34170e:550216e0": 4,
  "14336:37171a8:1eb29306": 4,
  "16296:91305aaf:d7a4bf57": 4,
  "13988:3415beb1:48162d69": 4,
  "13908:f136337b:5c7b24cf": 4,
  "13872:4f27f820:1cd196b0": 4,
  "14430:6aca6ad8:839789b2": 4,
  "15613:5904f424:1817f500": 4,
  "14519:7716d481:6439980b": 4,
  "14360:7ed3b25e:b1295cdc": 4,
  "14409:cdafbe2d:d0f181b": 4,
  "14180:f3e2b026:eb2e4566": 4,
  "14349:6eaf07b6:a9766a6e": 4,
  "14386:96bec321:d19f1db3": 4,
  "13947:2030486e:d2a4339a": 4,
  "14536:5690545f:99c3a2f7": 4,
  "14094:7a6ba543:470aa4f": 4,
  "13906:a813230c:3ece87cc": 4,
  "13984:ec9e094a:1fab608a": 4,
  "13907:1289c3cd:3cbf7649": 4,
  "8252:2e7919d8:7be35bfc": 5,
  "8425:3fdb8167:774fb91": 5,
  "8323:2746184:5fc4e93e": 5,
  "8108:2740e650:899089c": 5,
  "8248:23ec77a9:65c0f5cf": 5,
  "8086:8d170802:a2e928a8": 5,
  "7990:c06cd1ab:e360d4e1": 5,
  "7641:b5158016:6d3ba1f2": 5,
  "8629:a3e94558:2f1b454e": 5,
  "8348:e4b482b4:8236b2e8": 5,
  "8476:35e27035:c7ca20d9": 5,
  "8527:fa4a3677:14a40531": 5,
  "7822:25be20bf:51651c47": 5,
  "8425:384ba31f:bbfd4bbb": 5,
  "8348:ab39c0d4:5f93307c": 5,
  "7602:89ab3cc1:a7b8953b": 5,
  "7853:dac1d27f:48ffe667": 5,
  "8476:4926ea44:53460caa": 5,
  "8425:7d894d16:52779126": 5,
  "8578:d97489d0:b26cbdc8": 5,
  "7494:931eac93:8f561ab7": 5,
  "20258:26e1af5b:bbe3f039": 6,
  "19421:646f8cca:f797b85e": 6,
  "20205:89f3859:550a4f1d": 6,
  "19577:6628ce75:1a8b6fc1": 6,
  "20441:d8233b5:8e1a3cf1": 6,
  "24256:4cb69de:4e6807ce": 6,
  "20103:b3f375f6:9dd3af6a": 6,
  "20007:1afa30fa:801d37d2": 6,
  "20219:19af412:3da16b36": 6,
  "21354:51e57e4a:6942f1e8": 6,
  "20906:c7031355:360ab679": 6,
  "21982:3c4430f3:d7c1647d": 6,
  "21823:d117e7c7:476ddedb": 6,
  "19889:3a81bee2:dac25794": 6,
  "21917:200b7e7b:a7ca4ad": 6,
  "21462:3b79e92a:193af8f8": 6,
  "17929:40240f8:9e214d9c": 6,
  "19930:76770ee1:aa9de8c3": 6,
  "19374:c2d99582:35c31b3e": 6,
  "20880:c67784a3:8cd811cb": 6,
  "14847:35a04829:833be727": 6,
  "20258:178a968e:6400e346": 6,
  "19421:192b622b:2c07bf9": 6,
  "20205:d570d420:53d4edfa": 6,
  "15854:8a24b829:bd88c33": 6,
  "24414:ebb91c18:9382d23e": 7,
  "25042:d9991113:4a647f73": 7,
  "25003:d3af10d2:a6ae2534": 7,
  "25028:8df81a99:764e9629": 7,
  "24977:3d54e2e1:8bc2e3b1": 7,
  "24983:dab5eba4:87957976": 7,
  "25052:ad2316b2:f557398a": 7,
  "25001:aba2a8a4:17df4716": 7,
  "24523:6c794874:7faf34c0": 7,
  "24523:915d24f4:5b1453e4": 7,
  "25151:4e9520e4:dbc1e570": 7,
  "25151:51aaf99d:7dac9491": 7,
  "25161:c5d147fb:ab30eac1": 7,
  "25018:48ad741d:a6501c69": 7,
  "24979:6eb2ed80:e175aefe": 7,
  "25161:bd41d899:86875413": 7,
  "25052:cfaf3d7d:683bebc9": 7,
  "25001:3ed52e08:5b540dea": 7,
  "25064:4ad4d02b:ee283105": 7,
  "25031:d8512c86:316e4aba": 7,
  "25006:e4e7a589:98eee175": 7,
  "24976:e6f62895:d5425e01": 7,
  "24414:bd0243:793744af": 7,
  "8940:3c62db0e:efb55340": 8,
  "8932:29fcb50:b14a918c": 8,
  "8045:93e30f3b:479a6c3f": 8,
  "7799:9939c7db:7cee46e1": 8,
  "8996:bf3a2114:6cffce0c": 8,
  "9317:2043ef6d:8fe28401": 8,
  "8969:afa66815:7a2aea97": 8,
  "7967:791a310e:9a050eaa": 8,
  "7585:9bffd8ce:39d5fd38": 8,
  "8174:a6f7ba85:b8acaa17": 8,
  "8940:19cb9f5c:3d8f7d1c": 8,
  "10214:a137eb1d:4d9f744f": 8,
  "8324:a60541c0:78ae6aee": 8,
  "8252:43abfe12:b579ac4a": 8,
  "18954:51e45f71:fb380231": 9,
  "19428:5c55aa21:6759e71": 9,
  "14698:990f1954:c272f074": 9,
  "24415:b2bf688f:fb9eb261": 9,
  "22526:4960c317:a1cca97": 9,
  "23218:c38f43b0:1a7d683c": 9,
  "15076:99ac897a:b571d306": 9,
  "17938:33b5cd6a:36440d94": 9,
  "17938:66cd3c7b:18120345": 9,
  "17014:3647d9e2:e8424ce": 9,
  "14616:7cfe3cb:55359109": 9,
  "15220:5238d2f4:b54cb100": 9,
  "15259:a6450422:a3e5a2a4": 9,
  "14616:ddbfec85:f40293fb": 9,
  "7253:d99b24d5:d055211": 10,
  "7249:dd0a0191:dc6cf4d7": 10,
  "7257:f5bf70b:cd6daba7": 10,
  "7688:4be5f3fa:4e1bd634": 10,
  "7250:d2d1c7d6:71eeb4a6": 10,
  "7674:78608407:440ba80d": 10,
  "7673:cf6db107:43a1eb37": 10,
  "7688:a91d9811:3d4c1a45": 10,
  "7681:c189c888:2223d244": 10,
  "7266:83466eba:6e340256": 10,
  "11903:b830a428:dcee2760": 11,
  "11920:fcbec166:3f4bbfc6": 11,
  "15601:9d9cbe99:c26c3f4f": 11,
  "7326:69917d35:6b75b3f9": 11,
  "10957:34e49179:fb66be6d": 11,
  "7337:ffc41ba0:c5acc040": 11,
  "8016:5c9cecf2:406499fe": 11,
  "8015:e22790d7:68682795": 11,
  "8025:a95fa994:5bd1db2": 11,
  "14460:39f0e960:3d76c828": 11,
  "15729:6c8e308b:a607c10b": 12,
  "16719:46b4c502:9c420d4": 12,
  "14615:66d8890a:41b0ce14": 12,
  "14889:aade84b:888f0939": 12,
  "15134:56557e2a:bb7d66f8": 12,
  "13950:740ae6e4:daeacb62": 12,
  "16195:4a87a0f:ba734b41": 12,
  "14457:dc0e4131:80aee9bf": 12,
  "16090:1534df34:a5553a2a": 12,
  "28398:1f1e988e:ce8c5c10": 13,
  "28257:e4acebd3:ed653823": 13,
  "28361:bbb92705:190c8c4b": 13,
  "28349:37d317e9:f8a25f1": 13,
  "28345:add27f2:d64dbed8": 13,
  "28339:78f67406:a5f912ec": 13,
  "28251:d83ffa69:349039e7": 13,
  "28210:c93be08d:57ff1057": 13,
  "14378:6d36deca:f5b57108": 14,
  "18391:2ae34a90:5d6d0ac0": 14,
  "13690:ff41d13d:30c35361": 14,
  "14005:e661088d:7a7c6cf9": 14,
  "14450:2a4fe192:bafc3fe6": 14,
  "13998:d630381a:c7a4b186": 14,
  "20655:cc542954:5f00ea28": 15,
  "20518:502de95d:e13e83f": 15,
  "20546:1a5730c7:de509df5": 15,
  "20627:a076f71:7036f795": 15,
  "20515:f9586b9e:c861e1fe": 15,
  "25253:f32bbe33:c4b4aa37": 16,
  "25263:41eed845:ceb8df3f": 16,
  "25257:55c05002:f9c08ce4": 16,
  "25253:36711c0c:af66453a": 16,
  "19854:9dd1a269:c5a1fd5b": 17,
  "19897:8091c8b0:819f66a2": 17,
  "19840:b24daf92:6062b6b2": 17,
  "19885:6d251617:cbe3e857": 17,
  "8904:dab2ef0f:278c8437": 18,
  "8861:d90ea22f:c68b7a51": 18,
  "7786:7344bec:456f0eca": 18,
  "9023:6d0af8ac:edcf7a5c": 18,
  "51821:94deaaf:4d610a75": 19,
  "46042:95bf37e4:4a371e20": 19,
  "14206:ba96d3f:90dd4b03": 20,
  "14164:b41bee41:8bc8291f": 20,
  "14268:9a2740c1:308c4605": 21,
  "14304:3965e7c5:53d65871": 21,
  "21649:ac08bf6a:474f6d96": 22,
  "21750:c26f151d:dff66f57": 22,
  "21668:8fc94627:28a98dc9": 22,
  "19318:4bf13eeb:4d72008b": 23,
  "19360:caed55b8:b200db8a": 23,
  "16252:ae1eedc8:ba0a1294": 24,
  "16575:b09c9338:a61a9b5a": 24,
  "33207:9a852056:4e8a7082": 25,
  "33098:9a87974b:9bdda329": 25,
  "5771:f788a6d7:a080777": 26,
  "5662:97063dc6:f770cff4": 26,
  "15836:de05348b:1b0e17d5": 27,
  "15882:ad739312:fb514da6": 27,
  "17253:c0028344:65fceea6": 28,
  "16998:dd9cee80:7d388a0c": 28,
  "26108:7238aa4b:4812475d": 29,
  "37365:e52f4a4:b4a5b598": 30,
  "13883:447aacdd:76f7d6db": 31,
  "8152:82b5ae57:c733662f": 32,
  "12951:553ef4ec:5c6181a6": 33,
  "10663:e537d5c7:c57691d5": 34,
  "8512:65bfa061:9d52bde1": 35,
  "12549:e94d9853:f38837dd": 36,
  "15570:fde6712f:4c65f883": 37,
  "15366:c21bd919:e89c301d": 38,
  "15679:cd194cb2:fbbde7d6": 39,
  "13958:6b64c3bd:8ff76d9": 40,
  "25219:7e5693aa:6246df2e": 41,
  "1708882:197f38bf:57309295": 42,
  "14973:b15b7b1d:51a12ef3": 43,
  "15654:4815c544:4b4c6982": 44,
  "14956:ee2b3bc5:7215de99": 45,
  "15595:a56f0c5d:4b80f279": 46,
  "15282:492ead75:b79e7cf9": 47,
  "17625:95b7c84b:6b41853b": 48,
  "17979:ceada5d4:5374a986": 49,
  "15644:ec319c04:bc8108a6": 50,
  "16666:bad2fedf:d0727bf5": 51,
  "14728:dd832cbe:4eaa4e00": 52,
  "20767:d48488f:f0b19823": 53,
  "15299:2584e4c0:57604bc8": 54,
  "24526:9c4d4dbc:ba7e42": 55,
  "17403:466d3558:dc790836": 56,
  "14691:f116453d:17ad2307": 57,
  "11258:87f584a3:11828599": 58,
  "15555:ba6f7819:18e1b3cd": 59,
  "15950:d2622cc5:8c1aba9d": 60,
  "16365:313ad36a:698e0a8a": 61,
  "16212:219d46d:c4d7b643": 62,
  "15167:2e494fd2:e90f9c0e": 63,
  "13989:96cac8e3:595a2e21": 64,
  "16529:f4b623ba:7f82bb30": 65,
  "28361:6f9fc53c:3574be72": 66,
  "14568:175fa1fe:a9edea9a": 67,
  "16224:df9c81aa:25e9daae": 68,
  "14923:13e046ea:ba5c9d0": 69,
  "16339:82a6c6d:c07f7f2f": 70
};

export function patchCommonActivityCheckpointAdapters(html: string): string {
  if (html.includes('window.miraActivityCheckpoint')) return html;
  // This frozen historical page labels its first, actual bird picture as grass
  // three times. Its config still correctly requests bird/grass/boat, so the
  // original initial render dereferences a missing option-bird. Preserve all
  // image, question, narration and answer bytes; repair only that exact element.
  const mislabeledBird = '<button type="button" id="option-grass" data-mira-picture-choice="grass" aria-label="鸟的翅膀和长尾" data-option="grass">';
  if (programSignature(html) === '23410:75c367e5:e1d6f0d9'
      && html.split(mislabeledBird).length === 2) {
    html = html.replace(mislabeledBird, '<button type="button" id="option-bird" data-mira-picture-choice="bird" aria-label="鸟的翅膀和长尾" data-option="bird">');
  }
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
    .filter(match => !/\bsrc\s*=/.test(match[1]) && (!/\btype\s*=/.test(match[1]) || /\btype\s*=\s*["']module["']/.test(match[1])) && match[2].includes("const root=document.getElementById('activity-root'), note=document.getElementById('student-note')"));
  if (scripts.length !== 1) return html;
  const script = scripts[0], signature = programSignature(script[2]);
  const profile = COMMON_PROFILES[REVIEWED_COMMON_PROGRAMS[signature]];
  if (!profile) return html;
  const content = script[2] + commonContract(profile, signature);
  return html.slice(0, script.index) + script[0].replace(script[2], () => content) + html.slice(script.index! + script[0].length);
}

function commonContract(profile: CommonProfile, signature: string): string {
  const read = `({${profile.fields.join(',')}})`;
  const write = profile.fields.map(name => profile.constants.includes(name)
    ? `if (${name} instanceof Set) {${name}.clear(); for (const item of values.${name}) ${name}.add(item);}
       else if (${name} instanceof Map) {${name}.clear(); for (const pair of values.${name}) ${name}.set(pair[0],pair[1]);}
       else {for(const key of Object.keys(${name})) delete ${name}[key]; Object.assign(${name},values.${name});}`
    : `${name}=values.${name};`).join('\n');
  return `\n/* mira-activity-checkpoint-adapter:common:v1 */\n(function(){
    ${CHECKPOINT_VALUE_CODEC}
    const checkpointSchema=${JSON.stringify('mira.activity-checkpoint.common.' + signature + '.v1')};
    const readDomain=()=>${read};
    const writeDomain=values=>{${write}};
    const renderDomain=()=>{${profile.render}};
    const initialDomain=checkpointDecode(checkpointEncode(readDomain()));
    const initialKinds=Object.fromEntries(Object.entries(initialDomain).map(([key,value])=>[key,
      value instanceof Set?'set':value instanceof Map?'map':Array.isArray(value)?'array':value===null?'nullable':typeof value]));
    const flags=['selected','armed','paired','wrong-pair','wrong-picture','done','teacher-hint'];
    const knownIds=new Set(Array.from(document.querySelectorAll('[id]'),node=>node.id));
    const initialView=new Map(Array.from(document.querySelectorAll('[id]'),node=>[node.id,
      [!!node.hidden,...flags.map(flag=>node.classList.contains(flag))]]));
    let lastChoice=null, choiceRound=null, pendingVideoTime=null;
    if(typeof choose==='function') {
      const originalChoose=choose;
      choose=function(key,...args){const before=operation,result=originalChoose(key,...args);
        if(operation!==before){lastChoice=key;choiceRound=typeof round==='number'?round:null;}return result;};
    }
    function captureView(){
      const view=[];
      for(const [id,baseline] of initialView){const node=document.getElementById(id);if(!node)continue;
        const state=[!!node.hidden,...flags.map(flag=>node.classList.contains(flag))];
        if(state.some((value,index)=>value!==baseline[index]))view.push([id,...state]);}
      const notes=['teacher-note','student-note','observation-help'].flatMap(id=>{
        const node=document.getElementById(id);return node?[[id,(node.textContent||'').slice(0,500)]]:[];});
      return {flags:view,notes,lastChoice:choiceRound===(typeof round==='number'?round:null)?lastChoice:null,
        videoTime:typeof video!=='undefined'&&video instanceof HTMLVideoElement?pendingVideoTime??video.currentTime:null};
    }
    function validView(view){
      if(!checkpointExact(view,['flags','notes','lastChoice','videoTime'])||!Array.isArray(view.flags)||view.flags.length>512
        ||!Array.isArray(view.notes)||view.notes.length>3
        ||!(view.lastChoice===null||typeof view.lastChoice==='string'||typeof view.lastChoice==='number')
        ||!(view.videoTime===null||Number.isFinite(view.videoTime)&&view.videoTime>=0&&view.videoTime<=86400))return false;
      if(new Set(view.flags.map(row=>row[0])).size!==view.flags.length||new Set(view.notes.map(row=>row[0])).size!==view.notes.length)return false;
      return view.flags.every(row=>Array.isArray(row)&&row.length===flags.length+2&&knownIds.has(row[0])&&row.slice(1).every(value=>typeof value==='boolean'))
        &&view.notes.every(row=>Array.isArray(row)&&row.length===2&&['teacher-note','student-note','observation-help'].includes(row[0])&&typeof row[1]==='string'&&row[1].length<=500);
    }
    function applyView(view){
      for(const [id,baseline] of initialView){const node=document.getElementById(id);if(!node)continue;
        const row=view.flags.find(item=>item[0]===id);const values=row?row.slice(1):baseline;
        node.hidden=values[0];flags.forEach((flag,index)=>node.classList.toggle(flag,values[index+1]));}
      for(const [id,text]of view.notes){const node=document.getElementById(id);if(node)node.textContent=text;}
      lastChoice=view.lastChoice;choiceRound=typeof round==='number'?round:null;
      if(typeof video!=='undefined'&&video instanceof HTMLVideoElement&&view.videoTime!==null){
        pendingVideoTime=view.videoTime;video.pause();const seek=()=>{try{video.currentTime=pendingVideoTime??view.videoTime;pendingVideoTime=null;}catch{}};
        if(video.readyState>=1)seek();else video.addEventListener('loadedmetadata',seek,{once:true});}
    }
    function restoreMatching(view){
      if(typeof matched==='boolean'&&matched&&typeof showPictureFeedback==='function'){
        for(const row of view.flags){if(row[2]===true){const button=document.getElementById(row[0]);
          if(button&&button.hasAttribute('data-dictionary-choice')&&!button.querySelector('.feedback-mark'))showPictureFeedback(button);}}
      }
      if(typeof round!=='number'||typeof config==='undefined'||!Array.isArray(config.rounds))return;
      const current=config.rounds[round];
      const key=typeof matched==='boolean'&&matched?current.targetAssetId:view.lastChoice;
      if(key!==null&&!current.optionAssetIds.includes(key))throw new Error('checkpoint_choice');
      if(typeof source!=='undefined'&&typeof pair!=='undefined'&&config.crops&&key!==null){
        pair.innerHTML=config.crops[current.targetAssetId]+config.assets[key];
        pair.className=matched?'pair paired':'pair wrong-pair';
      }
      if(typeof source!=='undefined'&&typeof detail!=='undefined'){
        const row=view.flags.find(item=>item[0]===detail.id);
        if(row&&row[1]===false)detail.innerHTML=source.innerHTML;
      }
      if(typeof matched==='boolean'&&matched){
        const button=document.querySelector('[data-answer="'+CSS.escape(current.targetAssetId)+'"]')
          ||document.querySelector('[data-option="'+CSS.escape(current.targetAssetId)+'"]');
        const target=typeof pair!=='undefined'?pair:button;
        if(target&&!target.querySelector('.feedback-mark'))target.insertAdjacentHTML('beforeend',
          '<svg class="feedback-mark" viewBox="0 0 64 64" aria-label="图片已经配好"><circle cx="32" cy="32" r="28" fill="#588b79"/><path d="m16 32 11 11 22-24" fill="none" stroke="#fffdf5" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>');
      }
    }
    function validDomain(values){
      if(!checkpointExact(values,${JSON.stringify(profile.fields)}))return false;
      for(const [key,kind]of Object.entries(initialKinds)){
        const value=values[key];if(kind==='set'&&!(value instanceof Set)||kind==='map'&&!(value instanceof Map)
          ||kind==='array'&&!Array.isArray(value)||!['set','map','array','nullable'].includes(kind)&&typeof value!==kind)return false;
      }
      if(values.lastCue!==null){const cues=JSON.parse(document.getElementById('mira-narration-cues').textContent).cues;
        if(typeof values.lastCue!=='string'||!cues.some(cue=>cue.id===values.lastCue))return false;}
      ${profile.validate}
      return true;
    }
    const readSnapshot=()=>({schemaVersion:checkpointSchema,bindings:checkpointEncode(readDomain()),view:captureView()});
    let settled=readSnapshot();
    const rememberSettled=()=>{if(!interactionBusy)settled=readSnapshot();};
    const originalSetBusy=setInteractionBusy;
    setInteractionBusy=function(...args){const result=originalSetBusy(...args);queueMicrotask(rememberSettled);return result;};
    window.addEventListener('mira-narration-state',()=>queueMicrotask(()=>queueMicrotask(rememberSettled)));
    window.miraActivityCheckpoint=Object.freeze({version:1,
      capture(){rememberSettled();return JSON.parse(JSON.stringify(settled));},
      restore(snapshot){
        try{
          if(!checkpointExact(snapshot,['schemaVersion','bindings','view'])||snapshot.schemaVersion!==checkpointSchema||!validView(snapshot.view))return false;
          const values=checkpointDecode(snapshot.bindings);if(!validDomain(values))return false;
          if(typeof round==='number'&&typeof config!=='undefined'&&Array.isArray(config.rounds)
            &&snapshot.view.lastChoice!==null&&!config.rounds[values.round].optionAssetIds.includes(snapshot.view.lastChoice))return false;
          const previous=checkpointDecode(checkpointEncode(readDomain())), previousView=captureView();
          cancelOperation();if(typeof clearGhost==='function')clearGhost();if(typeof clearDragGhost==='function')clearDragGhost();
          if(typeof clearDrag==='function')clearDrag();
          try{writeDomain(values);renderDomain();writeDomain(values);restoreMatching(snapshot.view);applyView(snapshot.view);
            if(typeof refreshControls==='function')refreshControls();settled=JSON.parse(JSON.stringify(snapshot));return true;}
          catch(error){writeDomain(previous);renderDomain();writeDomain(previous);restoreMatching(previousView);applyView(previousView);refreshControls();return false;}
        }catch(error){return false;}
      }
    });
  })();\n`;
}
