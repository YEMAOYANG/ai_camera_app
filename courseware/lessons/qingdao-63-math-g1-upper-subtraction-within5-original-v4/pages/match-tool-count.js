const stories={
  'five-take-two':[5,2], 'four-take-one':[4,1],
  'three-take-two':[3,2], 'five-take-three':[5,3],
  'four-take-two':[4,2], 'three-take-one':[3,1],
};
const rounds=[
  {queue:['five-take-two'],values:[2,3,4],speed:455},
  {queue:['three-take-two','five-take-three'],values:[2,1,3],speed:472},
  {queue:['four-take-two','four-take-one'],values:[1,3,2],speed:489},
];
const levels=rounds.map(({queue,values,speed})=>({
  queue,
  targets:values.map((value,i)=>({value,x:[414,640,866][i]})),
  pairs:queue.map(key=>[key,stories[key][0]-stories[key][1]]),
  speed,drift:0,targetWidth:178,targetHeight:128,symbol:'−',
  hints:['有斜线的是已经去掉的。','只把没有划线的留在这一次计数里。'],
}));
const config={
  title:'找出减完的剩余数',sub:'逐个点没划线的，发射到相同数量。',
  levels,voiceLead:true,stepVoiceLead:true,
  cues:levels.map(level=>({goal:'goal',steps:level.queue.map(()=>'goal'),hint:'hint',hint2:'help',praise:'praise'})),
  art:{backdrop:'__IMG:pack-wood-stage__'},
};
function reading(data) {
  const {w,level,progress}=data;
  if(!w || !level) return null;
  const confirmed=w.i>0 && w.i===progress && !!w.locked?.used && (w.delay>0 || w.i===level.queue.length);
  const key=level.queue[confirmed?w.i-1:w.i];
  if(!key) return null;
  const [total,taken]=stories[key];
  return {total,taken,remaining:confirmed?w.locked.value:null};
}
if(typeof module!=='undefined') module.exports={config,reading};
if(typeof K!=='undefined'){
  K.ready({title:config.title,sub:config.sub});
  const activity=K.gameTemplates.magnetMarbles(config);
  const game=K.game(activity);
  game.follow('#game-goal',()=>({x:22,y:235,w:300,h:267}));
  activity.drawTop=(state,canvas)=>{
    const view=reading(state.data??{});
    if(!view||!['play','between'].includes(state.state))return;
    canvas.save();
    canvas.fillStyle='#fff2d6';
    K.draw.rr(canvas,22,253,287,246,24);canvas.fill();
    for(let i=0;i<view.total;i++){
      const x=76+(i%3)*85, y=313+Math.floor(i/3)*74;
      canvas.fillStyle='#3d6885';
      K.draw.circle(canvas,x,y,27);
      if(i>=view.total-view.taken){
        canvas.strokeStyle='#a13822';canvas.lineWidth=13;
        canvas.beginPath();canvas.moveTo(x-26,y-29);canvas.lineTo(x+26,y+29);canvas.stroke();
      }
    }
    if(view.remaining!==null)K.draw.text(canvas,view.total+'−'+view.taken+'='+view.remaining,166,455,80,'#294836');
    canvas.restore();
  };
}
