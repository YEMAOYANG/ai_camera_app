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
function tileReading(data) {
  const {w,level}=data;
  if(!w?.board || !level) return null;
  return {bottom:w.board.at(-1), column:w.x, total:level.total,
    active:w.delay<=0 && w.i<level.pieces.length ? level.pieces[w.i] : null,
    pair:landedPair(data)};
}
function drawReading(canvas,row) {
  const {active,pair,bottom,total}=row;
  canvas.save();
  canvas.fillStyle='#fff3d7';
  K.draw.rr(canvas,62,183,308,300,28);
  canvas.fill();
  K.draw.text(canvas,'落块',216,231,61,'#274139');
  if(active!==null) {
    canvas.fillStyle='#3b6986';
    for(let i=0;i<active;i++) K.draw.circle(canvas,216+(i-(active-1)/2)*66,305,27);
  }
  if(pair) K.draw.text(canvas,pair.first+'+'+pair.second+'='+pair.total,216,410,84,'#274139');
  canvas.fillStyle='#fff3d7';
  K.draw.rr(canvas,904,337,175,118,26);
  canvas.fill();
  K.draw.text(canvas,String(total),991,395,94,'#274139');
  // Each numeral sits directly below the real occupied column.
  for(const [i,value] of bottom.entries()) {
    if(!Number.isInteger(value)) continue;
    const middle=430+(i+.5)*70;
    canvas.fillStyle='#fff3d7';
    K.draw.rr(canvas,middle-25,610,50,82,14);
    canvas.fill();
    K.draw.text(canvas,String(value),middle,650,71,'#274139');
  }
  canvas.restore();
}
if(typeof module!=='undefined') module.exports={config,drawReading,tileReading};
if(typeof K!=='undefined') {
  K.ready({title:config.title,sub:config.sub});
  const activity=K.gameTemplates.fallingTiles(config);
  const game=K.game(activity);
  game.follow('#addition-goal-readout',()=>({x:904,y:337,w:175,h:118}));
  activity.drawTop=(state,canvas)=>{
    const row=tileReading(state.data??{});
    if(row && ['play','between'].includes(state.state)) drawReading(canvas,row);
  };
}
