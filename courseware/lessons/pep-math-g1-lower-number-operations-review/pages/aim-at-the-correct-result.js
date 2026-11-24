K.ready({title:'把运算配给结果图',sub:'先按单位算清，再瞄准结果图。'});
const operations={
  'demo-add':'__IMG:op-38-20__',
  'add-tens':'__IMG:op-52-30__','subtract-ones':'__IMG:op-67-4__',
  'carry-one':'__IMG:op-27-16__','borrow-one':'__IMG:op-64-7__',
  'carry-zero':'__IMG:op-49-21__','borrow-two':'__IMG:op-85-37__'
};
const pictures={
  52:'__IMG:value-52__',82:'__IMG:value-82__',63:'__IMG:value-63__',67:'__IMG:value-67__',
  43:'__IMG:value-43__',53:'__IMG:value-53__',57:'__IMG:value-57__',47:'__IMG:value-47__',
  70:'__IMG:value-70__',60:'__IMG:value-60__',48:'__IMG:value-48__',58:'__IMG:value-58__',
  38:'__IMG:value-38__',68:'__IMG:value-68__'
};
const levels=[
 {listenOnly:true,targetWidth:168,targetHeight:122,speed:388,drift:0,
  queue:['add-tens','subtract-ones'],
  targets:[{x:341,value:52},{x:530,value:82},{x:727,value:63},{x:914,value:67}],
  pairs:[['add-tens',82],['subtract-ones',63]]},
 {listenOnly:true,targetWidth:168,targetHeight:122,speed:460,drift:7,
  queue:['carry-one','borrow-one'],
  targets:[{x:341,value:43},{x:530,value:53},{x:727,value:57},{x:914,value:47}],
  pairs:[['carry-one',43],['borrow-one',57]]},
 {listenOnly:true,targetWidth:148,targetHeight:118,speed:515,drift:10,
  queue:['carry-zero','borrow-two'],
  targets:[{x:315,value:70},{x:476,value:60},{x:640,value:48},{x:804,value:58}],
  pairs:[['carry-zero',70],['borrow-two',48]]},
];
levels.forEach(level=>{level.hints=['先看一和十，哪种单位在变化？','换十以后，把十条和散块再数一遍。'];});
const cue={hint:'marble-hint',hint2:'marble-help',praise:'marble-praise'};
const childFirstLevel=levels[0];
const demoFirstLevel={
  listenOnly:true,targetWidth:168,targetHeight:122,speed:388,drift:0,
  queue:['demo-add'],targets:[{x:341,value:38},{x:530,value:58},{x:727,value:68}],
  pairs:[['demo-add',58]],hints:['先看这次添了几个十。','散块数量没有变化。']
};
const cues=[{...cue,steps:['marble-one','marble-two']},
  {...cue,steps:['marble-three','marble-four']},
  {...cue,steps:['marble-five','marble-six']}];
const childFirstCues=cues[0];
const matcher=K.game(K.gameTemplates.magnetMarbles({
  voiceLead:true,stepVoiceLead:true,
  art:{backdrop:'__IMG:marble-backdrop__',frames:['__IMG:cube__'],sticker:'__IMG:sticker__',icons:pictures},
  cues,
  levels,doneText:'每一张算式都配好了数量图。'
}));
// The teacher's worked example and the child's first round have different inputs.
const applyState=K.onState;
K.onState=state=>{
  if(state.demo===true){
    levels[0]=demoFirstLevel;
    cues[0]={...cue,steps:['marble-demo']};
  }else if(state.demo===false){
    levels[0]=childFirstLevel;
    cues[0]=childFirstCues;
  }
  applyState(state);
};
const operation=K.$('#operation-picture'),result=K.$('#matched-result');
matcher.follow(operation,current=>{
  const world=current.data.w,queue=levels[current.level].queue;
  const index=(world?.i??0)-(world?.locked&&world.delay>0?1:0);
  const source=operations[queue[Math.min(index,queue.length-1)]];
  if(operation.getAttribute('src')!==source)operation.setAttribute('src',source);
  return {x:10,y:154,w:212,h:144};
});
matcher.follow(result,current=>{
  const value=current.data.w?.locked?.value;
  result.hidden=value===undefined;
  if(value!==undefined&&result.getAttribute('src')!==pictures[value])result.setAttribute('src',pictures[value]);
  return {x:16,y:329,w:194,h:135};
});
matcher.follow('#result-pictures',()=>({x:250,y:164,w:757,h:131}));
