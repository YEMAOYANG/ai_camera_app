import { CHECKPOINT_VALUE_CODEC } from './activity-checkpoint-common-adapters';
import { ACTIVITY_CHECKPOINT_ARCHIVE_RUNTIME } from './activity-checkpoint-archive';
import { INTERACTIVE_AUDIO_EXPLICIT_PLAY_EVENT } from './interactive-audio-controls';

/** Shared implementation for explicit, reviewed lexical-state profiles. It
 * never enumerates window bindings, clones HTML, replays input or grants credit.
 * Presentation is supplementary: the profile must restore the real domain and
 * rebuild event-bound objects with its own pure renderer first. */
export const PROFILE_CHECKPOINT_RUNTIME = String.raw`
${CHECKPOINT_VALUE_CODEC}
${ACTIVITY_CHECKPOINT_ARCHIVE_RUNTIME}
function checkpointShape(value, sample) {
  if(sample===null)return true;
  if(sample instanceof Set)return value instanceof Set;
  if(sample instanceof Map)return value instanceof Map;
  if(Array.isArray(sample))return Array.isArray(value)
    &&(!sample.length||value.every(item=>checkpointShape(item,sample[0])));
  if(checkpointPlain(sample))return checkpointPlain(value)
    &&Object.keys(sample).every(key=>Object.hasOwn(value,key)&&checkpointShape(value[key],sample[key]));
  return typeof value===typeof sample;
}
function installCheckpointProfile(profile) {
  // Only an exact reviewed profile may opt into a lossless large-domain
  // archive. Validators, pure renderers and alias reconnection always receive
  // original values, never an envelope or a partially decoded game world.
  const archived=profile.archive===true;
  const copyDomain=value=>archived?checkpointArchiveDecode(checkpointArchiveEncode(value)):checkpointDecode(checkpointEncode(value));
  const encodeDomain=value=>checkpointEncode(archived?{checkpointArchive:checkpointArchiveEncode(value)}:value);
  const decodeDomain=encoded=>{
    const value=checkpointDecode(encoded);
    if(!archived)return value;
    if(!checkpointExact(value,['checkpointArchive']))throw Error('checkpoint_archive_identity');
    return checkpointArchiveDecode(value.checkpointArchive);
  };
  const initial=copyDomain(profile.read());
  const names=Object.keys(initial);
  const kinds=Object.fromEntries(names.map(key=>{
    const v=initial[key];return [key,v instanceof Set?'set':v instanceof Map?'map':Array.isArray(v)?'array':v===null?'nullable':typeof v];
  }));
  const ids=new Set(profile.ids||[]);
  const attrs=['class','hidden','aria-pressed','aria-expanded','aria-selected','aria-current',
    'data-mode','data-phase','data-pose','data-state','data-feedback','data-selected',
    'data-round','data-done','data-completed','data-context','data-speaker','data-listener',
    'data-outcome','data-person','data-flipped','transform','d','cx','cy','x','y','x1','y1','x2','y2','r'];
  const styleKeys=['left','top','right','bottom','width','height','transform','opacity','display','visibility'];
  const transient=new Set(['playing','speaking','listening','moving','dragging','busy','queued']);
  let restored=false, begun=false, quietAfterRestore=false, pendingNarration=null;
  const originalTransport=window.miraNarrate;
  if(typeof originalTransport==='function')window.miraNarrate=function(...args){
    if(quietAfterRestore)return false;
    pendingNarration=args[0];
    const result=originalTransport.apply(this,args);
    if(result===false)pendingNarration=null;
    return result;
  };
  // Some historical programs automatically retry when the parent becomes
  // visible. A returning checkpoint stays quiet until a genuine child action;
  // starting narration is still delegated to the original audio transport.
  for(const type of ['pointerdown','keydown'])document.addEventListener(type,event=>{
    if(event.isTrusted){quietAfterRestore=false;profile.quiet?.(false);}
  },true);
  window.addEventListener('${INTERACTIVE_AUDIO_EXPLICIT_PLAY_EVENT}',()=>{
    quietAfterRestore=false;profile.quiet?.(false);
  });
  function view() {
    const result=[];
    for(const id of ids){const node=document.getElementById(id);if(!node)continue;
      const values={};
      for(const key of attrs){let value=node.getAttribute(key);
        if(value!==null&&key==='class')value=value.split(/\s+/).filter(token=>!transient.has(token)).join(' ');
        if(value!==null)values[key]=value;}
      const style={};for(const key of styleKeys){const value=node.style?.[key];if(value)style[key]=value;}
      const text=node.childElementCount===0&&node.namespaceURI==='http://www.w3.org/1999/xhtml'
        ? (node.textContent||'').slice(0,1500):null;
      result.push({id,attrs:values,style,text});
    }
    return result;
  }
  function validView(items){
    return Array.isArray(items)&&items.length<=ids.size&&new Set(items.map(item=>item.id)).size===items.length
      &&items.every(item=>checkpointExact(item,['id','attrs','style','text'])&&ids.has(item.id)
        &&checkpointPlain(item.attrs)&&Object.keys(item.attrs).every(key=>attrs.includes(key)&&typeof item.attrs[key]==='string'&&item.attrs[key].length<=4096)
        &&checkpointPlain(item.style)&&Object.keys(item.style).every(key=>styleKeys.includes(key)&&typeof item.style[key]==='string'&&item.style[key].length<=200)
        &&(item.text===null||typeof item.text==='string'&&item.text.length<=1500));
  }
  function applyView(items){
    for(const item of items){const node=document.getElementById(item.id);if(!node)continue;
      for(const key of attrs){if(Object.hasOwn(item.attrs,key))node.setAttribute(key,item.attrs[key]);else node.removeAttribute(key);}
      for(const key of styleKeys)if(node.style)node.style[key]=item.style[key]||'';
      if(item.text!==null&&node.childElementCount===0)node.textContent=item.text;
    }
  }
  function validDomain(values){
    if(!checkpointExact(values,names))return false;
    for(const key of names){const value=values[key],kind=kinds[key];
      if(kind==='set'&&!(value instanceof Set)||kind==='map'&&!(value instanceof Map)
        ||kind==='array'&&!Array.isArray(value)
        ||!['set','map','array','nullable'].includes(kind)&&typeof value!==kind)return false;
      if(typeof profile.shape!=='function'&&!checkpointShape(value,initial[key]))return false;
    }
    if(typeof profile.shape==='function'&&profile.shape(values,initial)!==true)return false;
    return profile.validate(values)===true;
  }
  const readSnapshot=()=>({schemaVersion:profile.schema,bindings:encodeDomain(profile.read()),view:view()});
  // An unfinished audio callback is not serializable progress or evidence.
  // Profiles with such callbacks retain the last legal settled world; a real
  // ended event commits the new world before the next browser input can run.
  let settled=readSnapshot();
  function rememberSettled(){if(typeof profile.stable!=='function'||profile.stable(pendingNarration===null))settled=readSnapshot();}
  window.addEventListener('mira-narration-state',event=>{
    const d=event.detail||{};
    if(d.status==='hidden'||d.cueId===pendingNarration&&['ready','error','missing','cancelled'].includes(d.status))pendingNarration=null;
    queueMicrotask(()=>queueMicrotask(rememberSettled));
  });
  const capture=()=>{rememberSettled();return JSON.parse(JSON.stringify(settled));};
  const restore=snapshot=>{
    try{
      if(!checkpointExact(snapshot,['schemaVersion','bindings','view'])||snapshot.schemaVersion!==profile.schema||!validView(snapshot.view))return false;
      const values=decodeDomain(snapshot.bindings);if(!validDomain(values))return false;
      const previous=copyDomain(profile.read()),previousView=view();
      const originalNarrate=window.miraNarrate;
      try{
        if(typeof window.miraCancelNarration==='function')window.miraCancelNarration();
        profile.cancel();
        pendingNarration=null;
        window.miraNarrate=()=>false;
        profile.write(values);profile.render();profile.write(values);applyView(snapshot.view);
        profile.after?.(values);
        restored=true;quietAfterRestore=true;profile.quiet?.(true);settled=JSON.parse(JSON.stringify(snapshot));
        return true;
      }catch(_){
        try{profile.write(previous);profile.render();profile.write(previous);applyView(previousView);profile.after?.(previous);}catch(_){}
        return false;
      }finally{window.miraNarrate=originalNarrate;}
    }catch(_){return false;}
  };
  window.miraActivityCheckpoint=Object.freeze({version:1,capture,restore,
    begin(){if(restored||begun||typeof profile.begin!=='function')return false;begun=true;quietAfterRestore=false;profile.quiet?.(false);profile.begin();return true;}
  });
}
`;
