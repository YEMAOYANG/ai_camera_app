const layout=(start,values,route,speed)=>({
  route,speed,prompt:null,startLabel:`base-${start}`,
  platforms:[[72,477,128,'start'],...values.map((n,i)=>[265+i*191,477,127,n])]
});
const levels=[layout(14,[15,16,17,18],[15,16,17],278),layout(16,[17,18,19],[17,18,19],294),
  layout(15,[16,17,18,19],[16,17,18,19],308)];
const playerLevel=levels[0];
const teacherLevel=layout(11,[12,13,14,15],[12,13,14],278);
const icons = {
  11:'__IMG:digit-11__',
  12:'__IMG:digit-12__',
  13:'__IMG:digit-13__',
  14:'__IMG:digit-14__',
  15:'__IMG:digit-15__',
  16:'__IMG:digit-16__',
  17:'__IMG:digit-17__',
  18:'__IMG:digit-18__',
  19:'__IMG:digit-19__'
};
for (const [n,image] of Object.entries(icons)) icons[`base-${n}`]=image;
const cues=[14,16,15].map(n=>({goal:`base-${n}`,hint:'hint',hint2:'retry',praise:'praise'}));
const config={levels,art:{icons,backdrop:'__IMG:trail__',frames:['__IMG:traveler__','__IMG:traveler__','__IMG:traveler__'],sticker:'__IMG:token-award__'},cues,voiceLead:true};
K.ready({title:'向右跳，接着数',img:config.art.backdrop});
const game=K.gameTemplates.platformHop(config);
const drawBoard=game.draw;
game.draw=(g,ctx)=>{
  drawBoard(g,ctx);
  const level=g.data.level;
  if(!level || !g.data.w)return;
  ctx.save();
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.font='bold 69px system-ui';
  ctx.lineWidth=5;
  ctx.strokeStyle='#183b39';
  for(const [left,floor,width,id] of level.platforms){
    const x=left+width/2,y=floor-116;
    const value=id==='start'?level.startLabel.slice(5):id;
    ctx.fillStyle='#fff3d9';
    ctx.fillRect(x-62,y-40,124,80);
    ctx.strokeRect(x-62,y-40,124,80);
    ctx.beginPath();
    ctx.moveTo(x,y+40);
    ctx.lineTo(x,floor-7);
    ctx.stroke();
    ctx.fillStyle='#183b39';
    ctx.fillText(String(value),x,y);
  }
  ctx.restore();
};
K.game(game);
const prepare=K.onState;
K.onState=state=>{
  if(state.demo===true)levels[0]=teacherLevel;
  if(state.demo===false)levels[0]=playerLevel;
  prepare(state);
};
