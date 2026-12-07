const levels = [
  {total:3, bottom:[1,null,null,2,null,null], pieces:[1,2], interval:1.35},
  {total:4, bottom:[3,null,null,2,null,null], pieces:[2,1], interval:1.20},
  {total:5, bottom:[3,null,null,4,null,null], pieces:[1,2], interval:1.05},
];
const config = {
  title:'落块配出指定总数',
  sub:'把下落点块落到能配成目标数的底块旁边。',
  art:{
    backdrop:'__IMG:workshop-game-backdrop__',
    sticker:'__IMG:pair-game-sticker__',
    icons:{
      1:'__IMG:count-token-1__',2:'__IMG:count-token-2__',
      3:'__IMG:count-token-3__',4:'__IMG:count-token-4__',
    },
  },
  levels:levels.map(level=>({...level,hints:['看这关要合到几。','先数落块，再数想配的底块。']})),
  voiceLead:true,
  cues:levels.map(()=>({goal:'pair-goal',hint:'pair-hint',hint2:'pair-help',praise:'pair-praise'})),
};
function landedPair(data) {
  const {w,level,progress} = data;
  if (!w?.i || w.i !== progress) return null;
  const first = level.pieces[w.i-1];
  return {first,second:level.total-first,total:level.total};
}
if(typeof module!=='undefined') module.exports={config,landedPair};
if(typeof K!=='undefined') {
  K.ready({title:config.title,sub:config.sub});
  const activity=K.gameTemplates.fallingTiles(config);
  const game=K.game(activity);
  game.follow('#game-goal',()=>({x:906,y:165,w:168,h:140}));
  activity.drawTop=(state,canvas)=>{
    const pair=landedPair(state.data??{});
    if(!pair || !['play','between'].includes(state.state)) return;
    canvas.fillStyle='#294736';
    K.draw.rr(canvas,62,278,310,111,16);
    canvas.fill();
    K.draw.text(canvas,pair.first+' ＋ '+pair.second+' ＝ '+pair.total,217,335,49,'#fff4cf');
  };
}
