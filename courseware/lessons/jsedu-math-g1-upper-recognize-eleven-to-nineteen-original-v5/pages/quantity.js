const layout = (values, queue, drift=0) => ({
  queue, targets:values.map((value,i)=>({value,x:[400,640,880][i]})),
  matches:(spoken,shown)=>spoken===shown, listenOnly:true, speed:480, drift,
  targetWidth:200, targetHeight:126
});
const levels = [layout([12,14,16],[14,12]), layout([15,18,17],[17,15],6), layout([13,19,16],[19,16,13],10)];
const playerLevel = levels[0];
const teacherLevel = layout([16,13,15],[13,16]);
const icons = {
  11:'__IMG:quantity-11__',
  12:'__IMG:quantity-12__',
  13:'__IMG:quantity-13__',
  14:'__IMG:quantity-14__',
  15:'__IMG:quantity-15__',
  16:'__IMG:quantity-16__',
  17:'__IMG:quantity-17__',
  18:'__IMG:quantity-18__',
  19:'__IMG:quantity-19__'
};
const cues = levels.map(({queue})=>({
  goal:`heard-${queue[0]}`,steps:queue.map(n=>`heard-${n}`),hint:'hint',hint2:'retry',praise:'praise'
}));
const config = {levels,art:{icons,backdrop:'__IMG:market__',sticker:'__IMG:token-award__'},cues,voiceLead:true,stepVoiceLead:true};
K.ready({title:'听数找一个十和几个一',img:config.art.backdrop});
const game=K.gameTemplates.magnetMarbles(config);
const drawBoard=game.draw;
game.draw=(g,ctx)=>{
  drawBoard(g,ctx);
  const world=g.data.w, level=g.data.level;
  if(!world || !level)return;
  ctx.save();
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  for(const target of world.targets){
    if(target.used)continue;
    const x=target.x+Math.sin(world.time*2.4+target.x*.019)*level.drift;
    const y=229;
    ctx.fillStyle='#fff3d9';
    ctx.fillRect(x-97,y-51,194,102);
    ctx.strokeStyle='#183b39';
    ctx.lineWidth=4;
    ctx.strokeRect(x-96,y-50,192,100);
    ctx.fillStyle='#26746b';
    ctx.fillRect(x-86,y-36,66,72);
    ctx.fillStyle='#fff3d9';
    ctx.font='bold 41px system-ui';
    ctx.fillText('10',x-53,y);
    ctx.fillStyle='#a93928';
    for(let i=0;i<target.value-10;i++){
      ctx.beginPath();
      ctx.arc(x-5+(i%5)*20,y-18+Math.floor(i/5)*33,8.5,0,2*Math.PI);
      ctx.fill();
    }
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
