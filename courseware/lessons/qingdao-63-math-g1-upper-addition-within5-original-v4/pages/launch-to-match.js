const comparisons = [
  {fixed:3, start:[2,1], cards:[2,1,3], xs:[412,640,867], speed:437},
  {fixed:4, start:[1,2], cards:[3,1,2], xs:[412,640,867], speed:452},
  {fixed:5, start:[1,2,3], cards:[3,4,2,1], xs:[350,546,737,932], speed:468},
];
const levels=comparisons.map(({fixed,start,cards,xs,speed})=>({
  targets:cards.map((value,i)=>({value,x:xs[i]})),
  queue:start,total:fixed,speed,drift:0,targetWidth:166,targetHeight:124,
  hints:['比较两排，先找上面空几个。','数靶上的点，够补齐而且不多放才对。'],
}));
const config={
  title:'补到两边一样多',sub:'逐个比两排，发射到能把上排补齐的数量。',
  art:{
    backdrop:'__IMG:workshop-game-backdrop__',
    sticker:'__IMG:pair-game-sticker__',
    icons:{
      1:'__IMG:count-token-1__',2:'__IMG:count-token-2__',
      3:'__IMG:count-token-3__',4:'__IMG:count-token-4__',
    },
  },
  levels,voiceLead:true,stepVoiceLead:true,
  cues:levels.map(level=>({goal:'fill-goal',steps:level.queue.map(()=>'fill-goal'),hint:'fill-hint',hint2:'fill-help',praise:'fill-praise'})),
};
function comparisonState(data) {
  const {w,level,progress} = data;
  if (!w || !level) return null;
  const hit=w.i>0 && w.i===progress && w.locked?.used && w.delay>0;
  if (hit) {
    return {fixed:level.total,start:level.queue[w.i-1],added:w.locked.value};
  }
  if (w.i<level.queue.length) return {fixed:level.total,start:level.queue[w.i],added:0};
  if (w.i>0 && w.i===progress && w.locked?.used)
    return {fixed:level.total,start:level.queue[w.i-1],added:w.locked.value};
  return null;
}
function marbleReading(data) {
  const fig=comparisonState(data);
  if(!fig) return null;
  return {...fig,targets:data.w.targets.map(target=>({value:target.value,used:target.used}))};
}
function drawReading(canvas,view) {
  const {fixed,start,added}=view;
  canvas.save();
  // The two rows are above the target lane. They never cover the launcher or a target.
  canvas.fillStyle='#fff3d7';
  K.draw.rr(canvas,181,25,374,140,26);
  canvas.fill();
  for(let i=0;i<fixed;i++){
    const x=225+i*71;
    if(i<start+added) {
      canvas.fillStyle='#826f56';
      canvas.fillRect(x-4,66,8,59);
    }
    canvas.fillStyle=i<start?'#376583':i<start+added?'#347454':'#d5c6a9';
    K.draw.circle(canvas,x,60,25);
    canvas.fillStyle='#ab4c27';
    K.draw.circle(canvas,x,129,25);
  }
  if(added) {
    canvas.fillStyle='#fff3d7';
    K.draw.rr(canvas,25,320,176,200,24);
    canvas.fill();
    K.draw.text(canvas,start+'+'+added,113,373,84,'#274139');
    K.draw.text(canvas,'='+fixed,113,462,88,'#274139');
  }
  canvas.restore();
}
if(typeof module!=='undefined') module.exports={config,comparisonState,marbleReading,drawReading};
if(typeof K!=='undefined'){
  K.ready({title:config.title,sub:config.sub});
  const activity=K.gameTemplates.magnetMarbles(config);
  const game=K.game(activity);
  game.follow('#addition-goal-readout',()=>({x:181,y:25,w:374,h:140}));
  activity.drawTop=(state,canvas)=>{
    const view=marbleReading(state.data??{});
    if(view && ['play','between'].includes(state.state)) drawReading(canvas,view);
  };
}
