import { patchCommonActivityCheckpointAdapters } from './activity-checkpoint-common-adapters';
import { patchPinyinActivityCheckpointAdapters } from './activity-checkpoint-pinyin-adapters';
import { patchCustomActivityCheckpointAdapters } from './activity-checkpoint-custom-adapters';
import { patchFormalActivityCheckpointAdapters } from './activity-checkpoint-formal-adapters';
import { patchClassroomGameCheckpointAdapters } from './activity-checkpoint-classroom-game-adapters';
import { patchEarlyChineseActivityCheckpointAdapters } from './activity-checkpoint-early-chinese-adapters';

/** Runtime-only compatibility for reviewed legacy state machines. Authored
 * HTML and their existing widget APIs stay intact. This checksum is a fail-closed
 * compatibility check, not authentication: the release/content digest and the
 * authenticated checkpoint transport provide that boundary. */
function modelSignature(source: string): string {
  const normalized = source.replace(
    /(['"])(?:\/api\/classroom-media\/|data:(?:image|audio)\/|blob:)[^'"\r\n]*\1/g,
    '"MIRA_MEDIA"',
  ).replace(/\r\n/g, '\n').trim();
  let first = 2166136261, second = 2246822507;
  for (let index = 0; index < normalized.length; index++) {
    first = Math.imul(first ^ normalized.charCodeAt(index), 16777619) >>> 0;
    second = Math.imul(second ^ normalized.charCodeAt(index), 3266489917) >>> 0;
  }
  return `${normalized.length}:${first.toString(16)}:${second.toString(16)}`;
}

const VALIDATION = String.raw`
  const checkpointObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const checkpointKeys = (value, names) => checkpointObject(value)
    && Object.keys(value).sort().join(',') === names.split(',').sort().join(',');
  const checkpointClone = value => JSON.parse(JSON.stringify(value));
  const checkpointBooleans = value => checkpointKeys(value, 'brown,white')
    && typeof value.brown === 'boolean' && typeof value.white === 'boolean';
  const checkpointUnique = (value, allowed) => Array.isArray(value) && value.length <= allowed.length
    && new Set(value).size === value.length && value.every(item => allowed.includes(item));
`;

const CONDITION_MOTION = String.raw`
  /* mira-activity-checkpoint-adapter:condition-motion:v1 */
  (function () {
    ${VALIDATION}
    const schemaVersion = 'mira.activity-checkpoint.condition-motion.v1';
    let testVisible = false;
    let checkpointStarted = false, checkpointRestored = false;
    const originalRenderWorld = renderWorld, originalAnimateActor = animateActor;
    renderWorld = function () { testVisible = false; return originalRenderWorld(); };
    animateActor = function (kind, duration) { testVisible = true; return originalAnimateActor(kind, duration); };
    const environment = value => value === null || Object.prototype.hasOwnProperty.call(ENV_IMGS, value);
    const motion = value => value === null || REQUEST_NAMES.includes(value);
    const test = value => checkpointKeys(value, 'requestId,env,motion')
      && REQUEST_NAMES.includes(value.requestId) && value.env !== null && environment(value.env)
      && value.motion !== null && motion(value.motion);
    function historyItem(value) {
      if (!checkpointObject(value)) return false;
      if (value.type === 'request-change') return checkpointKeys(value, 'type,requestId,env,motion')
        && REQUEST_NAMES.includes(value.requestId) && environment(value.env) && motion(value.motion);
      if (value.type === 'env-change') return checkpointKeys(value, 'type,before,after,motion')
        && environment(value.before) && value.after !== null && environment(value.after) && motion(value.motion);
      if (value.type === 'motion-change') return checkpointKeys(value, 'type,before,after,env')
        && motion(value.before) && value.after !== null && motion(value.after) && environment(value.env);
      return value.type === 'test'
        && checkpointKeys(value, 'type,requestId,env,motion,validPhysics,matchesRequest,revisedAfterTest')
        && test({requestId:value.requestId,env:value.env,motion:value.motion})
        && value.validPhysics === (SUPPORT_MAP[value.motion] === value.env)
        && value.matchesRequest === (SUPPORT_MAP[value.motion] === value.env && value.requestId === value.motion)
        && typeof value.revisedAfterTest === 'boolean';
    }
    function valid(value) {
      if (!checkpointKeys(value, 'schemaVersion,environmentId,motionKitId,requestId,history,usedHelp,hasTested,hasRevised,lastTest,consecutiveDifficulty,externalAssisted,paused,testVisible')
        || value.schemaVersion !== schemaVersion || !environment(value.environmentId)
        || !motion(value.motionKitId) || !motion(value.requestId)
        || !Array.isArray(value.history) || value.history.length > 64 || !value.history.every(historyItem)
        || !checkpointUnique(value.usedHelp, ['general', ...REQUEST_NAMES])
        || !['hasTested','hasRevised','externalAssisted','paused','testVisible'].every(key => typeof value[key] === 'boolean')
        || !Number.isSafeInteger(value.consecutiveDifficulty) || value.consecutiveDifficulty < 0 || value.consecutiveDifficulty > 1000000
        || (value.hasRevised && !value.hasTested)
        || (value.lastTest !== null && !test(value.lastTest))
        || value.hasTested !== (value.lastTest !== null)
        || (value.lastTest && value.lastTest.requestId !== value.requestId)) return false;
      const tests = value.history.filter(item => item.type === 'test');
      const last = tests[tests.length - 1];
      if (last && (!value.lastTest || ['requestId','env','motion'].some(key => last[key] !== value.lastTest[key]))) return false;
      if (value.history.some(item => item.requestId && item.requestId !== value.requestId)) return false;
      if (value.testVisible && (!last || last.env !== value.environmentId || last.motion !== value.motionKitId)) return false;
      if (!value.requestId && (value.lastTest || value.history.length || value.testVisible)) return false;
      return true;
    }
    window.miraActivityCheckpoint = Object.freeze({version:1,
      begin() {
        if (checkpointStarted || checkpointRestored || state.requestId || state.history.length) return false;
        const cue = Object.keys(CUE_TEXT).find(key => key.endsWith('-intro'));
        if (!cue) return false;
        checkpointStarted = true;
        playCue(cue);
        return true;
      },
      capture() {
        return checkpointClone({schemaVersion, environmentId:state.environmentId, motionKitId:state.motionKitId,
          requestId:state.requestId, history:state.history.slice(-64), usedHelp:Array.from(state.usedHelp),
          hasTested:state.hasTested, hasRevised:state.hasRevised, lastTest:state.lastTest,
          consecutiveDifficulty:state.consecutiveDifficulty, externalAssisted:state.externalAssisted,
          paused:state.paused, testVisible});
      },
      restore(value) {
        try {
          if (!valid(value)) return false;
          const next = checkpointClone(value);
          checkpointRestored = true;
          const assistance = new Set([...state.usedHelp, ...next.usedHelp]);
          const externalAssisted = state.externalAssisted || next.externalAssisted;
          cancelLocalAudio();
          Object.assign(state, {environmentId:next.environmentId, motionKitId:next.motionKitId,
            requestId:next.requestId, history:next.history, usedHelp:assistance, hasTested:next.hasTested,
            hasRevised:next.hasRevised, lastTest:next.lastTest, consecutiveDifficulty:next.consecutiveDifficulty,
            externalAssisted, paused:next.paused, requestAudioReady:false, requestMatchedDerived:false,
            currentCueId:null, currentTicket:null});
          renderWorld();
          testVisible = next.testVisible;
          const last = next.history.filter(item => item.type === 'test').at(-1);
          if (testVisible) {
            const physical = SUPPORT_MAP[state.motionKitId] === state.environmentId;
            els.actorLayer.dataset.feedback = physical ? 'settled-moving' : 'settled-stuck';
            // Recompute the authored comparison from the retained actual test;
            // readiness is deliberately still false until explicit real replay.
            state.requestMatchedDerived = !!(physical && state.motionKitId === state.requestId && last.revisedAfterTest);
          }
          els.helpBanner.classList.toggle('hidden', !assistance.size);
          if (assistance.size) {
            const lastHelp = Array.from(assistance).at(-1);
            const cue = Object.keys(CUE_TEXT).find(key => key.endsWith('-help-' + (lastHelp === 'general' ? 'empty' : lastHelp)));
            els.helpBanner.textContent = cue ? CUE_TEXT[cue] : '';
          }
          els.exitRetryRow.hidden = false;
          enableAnswerControls(false);
          return true;
        } catch (_) { return false; }
      }
    });
  })();
`;

const BRIDGE_CROSSING = String.raw`
  /* mira-activity-checkpoint-adapter:bridge-crossing:v1 */
  (function () {
    ${VALIDATION}
    const schemaVersion = 'mira.activity-checkpoint.bridge-crossing.v1';
    let checkpointStarted = false, checkpointRestored = false;
    const helpIds = Object.keys(CUES).filter(key => key.includes('-help-'));
    const originalReplay = replayPendingSpeech;
    replayPendingSpeech = function () {
      if (!pendingSpeech && !lastCueStarted) {
        const cue = Object.keys(CUES).find(key => key.endsWith(state.completedRound ? '-complete' : '-intro'));
        if (cue) { requestSpeech(cue); return; }
      }
      originalReplay();
    };
    function world(value, layout) {
      if (!checkpointKeys(value, 'positions,origins,arrived,waiting,selectedSheep,completedRound')
        || !checkpointKeys(value.positions, 'brown,white') || !checkpointKeys(value.origins, 'brown,white')
        || !checkpointBooleans(value.arrived) || !checkpointBooleans(value.waiting)
        || ![null,'brown','white'].includes(value.selectedSheep) || typeof value.completedRound !== 'boolean') return false;
      const expected = layout === 'standard' ? {brown:0,white:4} : {brown:4,white:0};
      for (const key of ['brown','white']) {
        if (value.origins[key] !== expected[key] || ![0,1,2,3,4].includes(value.positions[key])
          || value.arrived[key] !== (value.positions[key] === 4 - value.origins[key])) return false;
      }
      return !(value.positions.brown === value.positions.white && INTERIOR.includes(value.positions.brown))
        && value.completedRound === (value.arrived.brown && value.arrived.white);
    }
    const worldFields = value => ({positions:value.positions,origins:value.origins,arrived:value.arrived,
      waiting:value.waiting,selectedSheep:value.selectedSheep,completedRound:value.completedRound});
    function valid(value) {
      return checkpointKeys(value, 'schemaVersion,positions,origins,arrived,waiting,selectedSheep,completedRound,roundLayout,history,usedHelp,consecutiveBlocked')
        && value.schemaVersion === schemaVersion && ['standard','swapped'].includes(value.roundLayout)
        && world(worldFields(value), value.roundLayout)
        && Array.isArray(value.history) && value.history.length <= TRUE_MAX_HISTORY
        && value.history.every(item => world(item, value.roundLayout))
        && checkpointUnique(value.usedHelp, helpIds)
        && Number.isSafeInteger(value.consecutiveBlocked) && value.consecutiveBlocked >= 0 && value.consecutiveBlocked < 3;
    }
    window.miraActivityCheckpoint = Object.freeze({version:1,
      begin() {
        if (checkpointStarted || checkpointRestored || state.history.length || state.selectedSheep !== null) return false;
        const cue = Object.keys(CUES).find(key => key.endsWith('-intro'));
        if (!cue) return false;
        checkpointStarted = true;
        requestSpeech(cue);
        return true;
      },
      capture() {
        return checkpointClone({schemaVersion,...worldFields(state),roundLayout:state.roundLayout,
          history:state.history,usedHelp:Array.from(state.usedHelp),consecutiveBlocked:state.consecutiveBlocked});
      },
      restore(value) {
        try {
          if (!valid(value)) return false;
          const next = checkpointClone(value);
          checkpointRestored = true;
          const assistance = new Set([...state.usedHelp, ...next.usedHelp]);
          cancelNarrationLocal(); invalidateTicket();
          state = {...worldFields(next),roundLayout:next.roundLayout,history:next.history,
            usedHelp:assistance,consecutiveBlocked:next.consecutiveBlocked};
          // These flags are derived from actual legal positions, never a saved claim.
          for (const key of ['brown','white']) state.arrived[key] = state.positions[key] === 4 - state.origins[key];
          state.completedRound = state.arrived.brown && state.arrived.white;
          worldRevision++;
          pendingSpeech = null; lastCueStarted = null; audioLocked = false;
          currentNarrationStatus = 'idle';
          audioErrorBox.classList.add('hidden');
          updateUI();
          const completeCue = Object.keys(CUES).find(key => key.endsWith('-complete'));
          narrationStatus.textContent = state.completedRound && completeCue
            ? CUES[completeCue] : '已恢复刚才的位置，可以继续。';
          return true;
        } catch (_) { return false; }
      }
    });
  })();
`;

const EMBEDDED_DOCUMENT_PREFIX = /^<!doctype html><html><head><meta charset="utf-8">(?:<meta name="mira-responsive-activity" content="low-reading-v1">)?<\/head><body><script>\(function\(\)\{const assets=/;
const EMBEDDED_DOCUMENT_SUFFIX = ';for(const asset of assets){const binary=atob(asset.base64);const bytes=new Uint8Array(binary.length);'
  + 'for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);'
  + 'const url=URL.createObjectURL(new Blob([bytes],{type:asset.mimeType}));page=page.split(asset.path).join(url);}'
  + 'document.open();document.write(page);document.close();})();</script></body></html>';

/** Locate a JSON array or string without executing JavaScript. JSON.parse below
 * validates the complete literal; this scanner only finds its exact boundary. */
function jsonLiteralEnd(source: string, start: number): number | null {
  if (!['[', '"'].includes(source[start])) return null;
  let quoted = false, escaped = false, depth = 0;
  for (let index = start; index < source.length; index++) {
    const char = source[index];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') { quoted = false; if (!depth) return index + 1; }
    } else if (char === '"') quoted = true;
    else if (char === '[' || char === '{') depth++;
    else if (char === ']' || char === '}') { depth--; if (!depth) return index + 1; }
  }
  return null;
}

/** Map the real document carried by the exact Gateway media wrapper. Returning
 * null means unsupported wrapper, not a successfully patched page. Preserve
 * assets and outer bytes verbatim; only re-encode the transformed JSON literal.
 * Unknown code is never evaluated or treated as the known wrapper contract. */
export function mapEmbeddedActivityDocument(html: string, transform: (document: string) => string): string | null {
  const prefix = EMBEDDED_DOCUMENT_PREFIX.exec(html);
  if (!prefix) return null;
  const assetsEnd = jsonLiteralEnd(html, prefix[0].length);
  if (assetsEnd === null || html.slice(assetsEnd, assetsEnd + 10) !== ';let page=') return null;
  const pageStart = assetsEnd + 10, pageEnd = jsonLiteralEnd(html, pageStart);
  if (pageEnd === null || html.slice(pageEnd) !== EMBEDDED_DOCUMENT_SUFFIX) return null;
  let document: unknown;
  try {
    const assets: unknown = JSON.parse(html.slice(prefix[0].length, assetsEnd));
    if (!Array.isArray(assets) || !assets.every(value => value && typeof value === 'object'
      && Object.keys(value).sort().join(',') === 'base64,mimeType,path'
      && ['path','mimeType','base64'].every(key => typeof value[key] === 'string'))) return null;
    document = JSON.parse(html.slice(pageStart, pageEnd));
  } catch { return null; }
  if (typeof document !== 'string') return null;
  return html.slice(0, pageStart) + JSON.stringify(transform(document)).replace(/</g, '\\u003c') + html.slice(pageEnd);
}

/** Unknown models retain their original behavior. Match the complete legacy
 * program (except delivery-only media URLs), not an author-supplied marker or a
 * classroom/scene identity. New authoring should implement the API directly. */
/** This exact reviewed program restores its world but historically returned
 * undefined. Normalize only its return contract; unknown programs, source HTML,
 * publication identity and independently computed interaction evidence stay intact. */
function patchKnownAuthoredRestoreResult(html: string): string {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].filter(match =>
    !/\b(?:src|type)\s*=/.test(match[1]) && match[2].includes('window.miraActivityCheckpoint = {'));
  if (scripts.length !== 1 || modelSignature(scripts[0][2]) !== '20703:5984d986:e705a356') return html;
  const before = 'render();updateStatusForPhase();maybeAutoAdvance();\n                    } catch (e) {}';
  if (scripts[0][2].split(before).length !== 2) return html;
  const script = scripts[0];
  const revised = script[0].replace(before,
    'render();updateStatusForPhase();maybeAutoAdvance();return true;\n                    } catch (e) { return false; }');
  return html.slice(0, script.index) + revised + html.slice(script.index! + script[0].length);
}

export function patchActivityCheckpointAdapters(html: string): string {
  // Patch only the exact known wrapper. The caller can use the exported mapper
  // to put all iframe shims in the inner document that survives document.write.
  if (html.includes('document.open();document.write(page);document.close();')) {
    return mapEmbeddedActivityDocument(html, patchActivityCheckpointAdapters) ?? html;
  }
  if (html.includes('window.miraActivityCheckpoint')) return patchKnownAuthoredRestoreResult(html);
  if (html.includes('mira-activity-checkpoint-adapter:')) return html;
  for (const patch of [patchCommonActivityCheckpointAdapters, patchPinyinActivityCheckpointAdapters,
    patchCustomActivityCheckpointAdapters, patchFormalActivityCheckpointAdapters,patchClassroomGameCheckpointAdapters,
    patchEarlyChineseActivityCheckpointAdapters]) {
    const revised = patch(html);
    if (revised !== html) return revised;
  }
  const matches = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].filter(match =>
    !/\b(?:src|type)\s*=/.test(match[1]) && /const (?:SUPPORT_MAP|TRUE_MAX_HISTORY)\s*=/.test(match[2]));
  if (matches.length !== 1) return html;
  const script = matches[0], signature = modelSignature(script[2]);
  const contract = signature === '25271:81c15376:252ec508'
    ? { anchor:'        function bindUI() {', adapter:CONDITION_MOTION }
    : signature === '24180:855cb384:b0a04236'
      ? { anchor:'    window.getState = function() {', adapter:BRIDGE_CROSSING } : null;
  if (!contract || script[2].split(contract.anchor).length !== 2) return html;
  const revised = script[0].replace(contract.anchor, contract.adapter + '\n' + contract.anchor);
  return html.slice(0, script.index) + revised + html.slice(script.index! + script[0].length);
}
