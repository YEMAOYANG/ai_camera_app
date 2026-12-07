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
function drawComparison(canvas, state) {
  const {fixed,start,added}=state;
  const counts=[start+added,fixed];
  const x0=143,y0=330,step=52,row=44;
  canvas.fillStyle='#f5ecdb';
  K.draw.rr(canvas,72,278,310,176,18);
  canvas.fill();
  K.draw.text(canvas,added ? start+' ＋ '+added+' ＝ '+fixed : '逐个配一配',227,309,36,'#314738');
  for(let i=0;i<fixed;i++){
    const x=x0+i*step;
    if(i<counts[0]) {
      canvas.fillStyle='#816d50';
      canvas.fillRect(x-2,y0+12,4,row);
    }
    for(let j=0;j<2;j++){
      const y=y0+j*row;
      const fill=j===1?'#bb6541':i<start?'#436c8b':i<counts[0]?'#3d825e':'#ded6c6';
      canvas.fillStyle=fill;
      K.draw.circle(canvas,x,y,15);
    }
  }
}
if(typeof module!=='undefined') module.exports={config,comparisonState};
if(typeof K!=='undefined'){
  K.ready({title:config.title,sub:config.sub});
  const activity=K.gameTemplates.magnetMarbles(config);
  const game=K.game(activity);
  game.follow('#game-goal',()=>({x:72,y:278,w:310,h:176}));
  activity.drawTop=(state,canvas)=>{
    if(!['play','between'].includes(state.state)) return;
    const fig=comparisonState(state.data??{});
    if(fig)drawComparison(canvas,fig);
  };
}
