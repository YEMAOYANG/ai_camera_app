import { CHECKPOINT_VALUE_CODEC } from './activity-checkpoint-common-adapters';
import { patchReviewedCustomProfiles } from './activity-checkpoint-custom-profiles';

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

/** One reviewed engine powers ten released mathematics/science activities.
 * Its state includes accepted objects, matching pairs, the current route,
 * observation card and geometric placement. Audio tickets/pointer captures are
 * deliberately cancelled rather than represented as completed playback. */
export const DISCOVERY_CHECKPOINT_CONTRACT = String.raw`
/* mira-activity-checkpoint-adapter:discovery:v1 */
(function () {
  ${CHECKPOINT_VALUE_CODEC}
  const schemaVersion='mira.activity-checkpoint.discovery.v1';
  const fields=['admitted','done','heard','accepted','selected','round','phase','flipped','matched',
    'floor','route','layout','plant','detail','stamped','position','answer'];
  // This author's route is a visual trail, never undo or assessment evidence.
  // Keep recent positions and the exact total while children continue walking.
  const checkpointRouteLimit=256;
  let checkpointRouteReference=state.route,checkpointWritingRoute=false;
  if(!Object.hasOwn(state,'routeOmittedSteps'))state.routeOmittedSteps=0;
  function checkpointBoundRoute(){
    if(state.route!==checkpointRouteReference&&!checkpointWritingRoute)state.routeOmittedSteps=0;
    checkpointRouteReference=state.route;
    if(state.route.length>checkpointRouteLimit){
      const removed=state.route.length-checkpointRouteLimit;
      state.route.splice(0,removed);state.routeOmittedSteps+=removed;
    }
  }
  const checkpointOriginalRender=render;
  render=function(...args){
    checkpointBoundRoute();const result=checkpointOriginalRender(...args);
    const trail=document.querySelector('.step-dots');
    if(trail){
      const steps=state.routeOmittedSteps+state.route.length-1;
      const text='已移动'+steps+'步，显示最近'+state.route.length+'个楼层位置';
      trail.setAttribute('aria-label',text);trail.dataset.totalSteps=String(steps);
      const summary=document.createElement('span');summary.className='route-summary';
      summary.textContent='已移动'+steps+'步';trail.before(summary);
    }
    return result;
  };
  let replayCue=null;
  const originalSpeak=speak;
  speak=function(index,commit){replayCue=index;return originalSpeak(index,commit);};
  const originalGate=renderGate;
  renderGate=function(value){
    originalGate(value);
    const replay=document.querySelector('#replay');
    if(replay&&replayCue!==null&&!value.busy){
      replay.disabled=false;
      replay.onclick=()=>narrationGate.request(PAGE.cues[replayCue].id,{end:()=>render()});
    }
  };
  const unique=(value,allowed)=>Array.isArray(value)&&value.length<=128
    &&new Set(value).size===value.length&&value.every(x=>allowed.includes(x));
  const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
  function valid(value){
    if(!checkpointExact(value,['schemaVersion','domain','replayCue'])||value.schemaVersion!==schemaVersion
      ||!(value.replayCue===null||integer(value.replayCue,0,PAGE.cues.length-1)))return false;
    const s=value.domain;
    if(!checkpointPlain(s)||!fields.every(key=>Object.hasOwn(s,key))
      ||Object.keys(s).some(key=>!fields.includes(key)&&!['lens','routeOmittedSteps'].includes(key)))return false;
    const assets=Object.keys(PAGE.assets),objects=[...assets,'flower','leaf',...Array.from({length:5},(_,i)=>'cone-'+i),
      ...Array.from({length:4},(_,i)=>'pot-'+i)];
    if(!['admitted','done','stamped'].every(key=>typeof s[key]==='boolean')
      ||!unique(s.heard,PAGE.cues.map(c=>c.id))||!unique(s.accepted,objects)
      ||!(s.selected===null||objects.includes(s.selected))
      ||!integer(s.round,-2,128)||!integer(s.phase,0,PAGE.cues.length-1)
      ||!unique(s.flipped,[0,1,2,3])||s.flipped.length>2||!unique(s.matched,[0,1,2,3])
      ||!integer(s.floor,1,3)||!Array.isArray(s.route)||s.route.length<1||s.route.length>2048
      ||(Object.hasOwn(s,'routeOmittedSteps')&&!integer(s.routeOmittedSteps,0,Number.MAX_SAFE_INTEGER-s.route.length))
      ||!s.route.every(x=>integer(x,1,3))||!integer(s.layout,0,1)
      ||!(s.plant===null||['sunflower','willow','bamboo'].includes(s.plant))
      ||!(s.detail===null||integer(s.detail,0,1))
      ||!(s.answer===null||(PAGE.options||[]).some(option=>option.value===s.answer))
      ||!checkpointExact(s.position,['x','y','angle','shape'])
      ||!['x','y','angle'].every(key=>typeof s.position[key]==='number'&&Number.isFinite(s.position[key])&&Math.abs(s.position[key])<100000)
      ||!['rectangle','circle','triangle'].includes(s.position.shape))return false;
    return !Object.hasOwn(s,'lens')||s.lens===null||checkpointExact(s.lens,['x','y'])
      &&['x','y'].every(k=>typeof s.lens[k]==='number'&&s.lens[k]>=0&&s.lens[k]<=1);
  }
  window.miraActivityCheckpoint=Object.freeze({version:1,
    capture(){checkpointBoundRoute();return {schemaVersion,domain:checkpointEncode(state),replayCue};},
    restore(value){
      try{
        if(!valid(value))return false;
        const next=checkpointDecode(value.domain);
        narrationGate.cancel(false);
        for(const key of Object.keys(state))delete state[key];
        Object.assign(state,next);replayCue=value.replayCue;
        if(!Object.hasOwn(state,'routeOmittedSteps'))state.routeOmittedSteps=0;
        checkpointWritingRoute=true;
        try{render();renderGate(narrationGate.snapshot());}finally{checkpointWritingRoute=false;}
        return true;
      }catch(_){return false;}
    }
  });
})();
`;

export function patchCustomActivityCheckpointAdapters(html: string): string {
  if (html.includes('window.miraActivityCheckpoint')) return html;
  const profiled = patchReviewedCustomProfiles(html);
  if (profiled !== html) return profiled;
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
    .filter(match => !/\b(?:src|type)\s*=/.test(match[1]));
  for (const script of scripts) {
    if (signature(script[2]) !== '28606:f2f1f8d6:6d00a5ca') continue;
    const content = script[2] + DISCOVERY_CHECKPOINT_CONTRACT;
    return html.slice(0, script.index) + script[0].replace(script[2], () => content)
      + html.slice(script.index! + script[0].length);
  }
  return html;
}
